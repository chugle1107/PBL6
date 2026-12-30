package com.badminton.service.coach;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class GeminiClientTest {

    private static final String CHUNK =
            "data: {\"candidates\":[{\"content\":{\"parts\":[{\"text\":\"ok\"}]},\"finishReason\":\"STOP\"}]}\n\n";

    private final ObjectMapper objectMapper = new ObjectMapper();
    private final List<String> keysUsed = new CopyOnWriteArrayList<>();
    private final Map<String, Integer> statusByKey = new ConcurrentHashMap<>();
    private HttpServer server;

    @BeforeEach
    void startServer() throws Exception {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.createContext("/", exchange -> {
            exchange.getRequestBody().readAllBytes();
            String key = exchange.getRequestHeaders().getFirst("x-goog-api-key");
            keysUsed.add(key);
            String body = exchange.getRequestURI().getPath().endsWith(":embedContent")
                    ? "{\"embedding\":{\"values\":[0.5]}}" : CHUNK;
            byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(statusByKey.getOrDefault(key, 200), bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        server.start();
    }

    @AfterEach
    void stopServer() {
        server.stop(0);
    }

    @Test
    void callsTakeTheKeysInTurn() {
        GeminiClient client = client("a", "b", "c");
        for (int i = 0; i < 4; i++) {
            ask(client);
        }
        assertThat(keysUsed).containsExactly("a", "b", "c", "a");
    }

    @Test
    void aKeyOutOfQuotaIsSkippedForTheNextOne() {
        statusByKey.putAll(Map.of("a", 429, "b", 400));
        GeminiClient client = client("a", "b", "c");
        assertThat(client.embed("smash")).containsExactly(0.5);
        assertThat(keysUsed).containsExactly("a", "b", "c");
    }

    @Test
    void failsWhenEveryKeyIsOutOfQuota() {
        statusByKey.putAll(Map.of("a", 429, "b", 429));
        assertThatThrownBy(() -> ask(client("a", "b")))
                .isInstanceOf(GeminiClient.GeminiException.class).hasMessageContaining("429");
        assertThat(keysUsed).containsExactly("a", "b");
    }

    @Test
    void anOverloadedModelIsNotRetriedOnOtherKeys() {
        statusByKey.put("a", 503);
        assertThatThrownBy(() -> ask(client("a", "b")))
                .isInstanceOf(GeminiClient.GeminiException.class).hasMessageContaining("503");
        assertThat(keysUsed).containsExactly("a");
    }

    private GeminiClient client(String... keys) {
        return new GeminiClient(objectMapper, "http://localhost:" + server.getAddress().getPort() + "/",
                List.of(keys), List.of("m"), "e");
    }

    private void ask(GeminiClient client) {
        client.streamGenerate("m", objectMapper.createObjectNode(), chunk -> { });
    }
}
