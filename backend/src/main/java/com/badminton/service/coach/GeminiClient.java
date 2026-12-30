package com.badminton.service.coach;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Consumer;
import java.util.stream.Stream;

/**
 * The Gemini REST API (generativelanguage.googleapis.com), called directly so the backend needs no extra SDK.
 * The keys come from GEMINI_API_KEY in .env (comma separated) and travel in a header, never in the URL. Calls take
 * the keys in turn; a key that is refused or out of quota is skipped for the next one.
 */
@Slf4j
@Component
public class GeminiClient {

    /** 400 is here because Gemini answers it, not 401, for an invalid or expired key. */
    private static final Set<Integer> TRY_NEXT_KEY = Set.of(400, 401, 403, 429);

    private final ObjectMapper objectMapper;
    private final String baseUrl;
    private final List<String> apiKeys;
    private final AtomicInteger nextKey = new AtomicInteger();
    private final List<String> chatModels;
    private final String embeddingModel;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();

    public GeminiClient(ObjectMapper objectMapper,
                        @Value("${coach.gemini.base-url:https://generativelanguage.googleapis.com/v1beta/models/}") String baseUrl,
                        @Value("${coach.gemini.api-key:}") List<String> apiKeys,
                        @Value("${coach.gemini.chat-models:gemini-3.5-flash-lite,gemini-3.8-flash}") List<String> chatModels,
                        @Value("${coach.gemini.embedding-model:gemini-embedding-001}") String embeddingModel) {
        this.objectMapper = objectMapper;
        this.baseUrl = baseUrl;
        this.apiKeys = apiKeys.stream().filter(StringUtils::hasText).toList();
        this.chatModels = chatModels;
        this.embeddingModel = embeddingModel;
    }

    /** Thrown when Gemini cannot be reached or refuses the call; the detail is for the log only. */
    public static class GeminiException extends RuntimeException {
        public GeminiException(String message) {
            super(message);
        }

        public GeminiException(String message, Throwable cause) {
            super(message, cause);
        }
    }

    public boolean isConfigured() {
        return !apiKeys.isEmpty();
    }

    /** Models to try in order: the first one that answers is used. */
    public List<String> chatModels() {
        return chatModels;
    }

    /** The 768-value embedding of a text, comparable with knowledge_embeddings. */
    public List<Double> embed(String text) {
        ObjectNode body = objectMapper.createObjectNode();
        body.putObject("content").putArray("parts").addObject().put("text", text);
        body.put("outputDimensionality", 768);
        JsonNode response = post(embeddingModel + ":embedContent", body, Duration.ofSeconds(20));
        List<Double> values = new ArrayList<>();
        response.path("embedding").path("values").forEach(v -> values.add(v.asDouble()));
        if (values.isEmpty()) {
            throw new GeminiException("Embedding response without values");
        }
        return values;
    }

    /**
     * Streams one generateContent call: each server-sent chunk (a GenerateContentResponse) goes to onChunk as it
     * arrives. Returns when the answer is complete. An overloaded model can fail after HTTP 200, part way through
     * the answer: that throws too, so half an answer is never taken for a whole one.
     */
    public void streamGenerate(String model, JsonNode body, Consumer<JsonNode> onChunk) {
        try (Stream<String> lines = send(model + ":streamGenerateContent?alt=sse", body, Duration.ofSeconds(120))) {
            boolean finished = false;
            Iterator<String> it = lines.iterator();
            while (it.hasNext()) {
                String line = it.next();
                if (line.startsWith("data:")) {
                    JsonNode chunk = read(line.substring(5).trim());
                    if (chunk.has("error")) {
                        throw new GeminiException(model + " failed mid-answer: " + truncate(chunk.get("error").toString()));
                    }
                    finished |= chunk.path("candidates").path(0).hasNonNull("finishReason")
                            || chunk.path("promptFeedback").hasNonNull("blockReason");
                    onChunk.accept(chunk);
                }
            }
            if (!finished) {
                throw new GeminiException(model + " ended the stream before finishing the answer");
            }
        } catch (UncheckedIOException e) {
            throw new GeminiException(model + " connection lost mid-answer: " + e.getMessage(), e);
        }
    }

    private JsonNode post(String path, JsonNode body, Duration timeout) {
        try (Stream<String> lines = send(path, body, timeout)) {
            return read(String.join("\n", lines.toList()));
        } catch (UncheckedIOException e) {
            throw new GeminiException(path + " connection lost: " + e.getMessage(), e);
        }
    }

    /** The lines of a successful answer; the caller closes them. */
    private Stream<String> send(String path, JsonNode body, Duration timeout) {
        requireKey();
        String json = write(body);
        int first = Math.floorMod(nextKey.getAndIncrement(), apiKeys.size());
        for (int i = 0; ; i++) {
            int key = (first + i) % apiKeys.size();
            HttpRequest request = HttpRequest.newBuilder(URI.create(baseUrl + path))
                    .timeout(timeout)
                    .header("Content-Type", "application/json")
                    .header("x-goog-api-key", apiKeys.get(key))
                    .POST(HttpRequest.BodyPublishers.ofString(json, StandardCharsets.UTF_8))
                    .build();
            HttpResponse<Stream<String>> response;
            try {
                response = http.send(request, HttpResponse.BodyHandlers.ofLines());
            } catch (IOException e) {
                throw new GeminiException(path + " unreachable: " + e.getMessage(), e);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new GeminiException(path + " call interrupted", e);
            }
            int status = response.statusCode();
            if (status == 200) {
                return response.body();
            }
            String error;
            try (Stream<String> lines = response.body()) {
                error = truncate(String.join("\n", lines.toList()));
            } catch (UncheckedIOException e) {
                error = "unreadable error body";
            }
            if (!TRY_NEXT_KEY.contains(status) || i == apiKeys.size() - 1) {
                throw new GeminiException(path + " HTTP " + status + ": " + error);
            }
            log.warn("Gemini key #{} got HTTP {}, trying the next key", key + 1, status);
        }
    }

    private void requireKey() {
        if (!isConfigured()) {
            throw new GeminiException("GEMINI_API_KEY is not set");
        }
    }

    private String write(JsonNode node) {
        try {
            return objectMapper.writeValueAsString(node);
        } catch (IOException e) {
            throw new GeminiException("Cannot serialise the request", e);
        }
    }

    private JsonNode read(String json) {
        try {
            return objectMapper.readTree(json);
        } catch (IOException e) {
            throw new GeminiException("Unreadable Gemini response: " + truncate(json), e);
        }
    }

    private static String truncate(String s) {
        return s == null ? "" : s.length() > 500 ? s.substring(0, 500) + "..." : s;
    }
}
