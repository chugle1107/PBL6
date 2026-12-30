package com.badminton.controller.match;

import com.badminton.config.JwtTokenProvider;
import com.badminton.entity.match.Match;
import com.badminton.entity.user.User;
import com.badminton.entity.video.Video;
import com.badminton.repository.match.MatchRepository;
import com.badminton.repository.user.UserRepository;
import com.badminton.repository.video.VideoRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.util.UUID;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** The whole way through: HTTP, security, service and database (H2). */
@SpringBootTest
@AutoConfigureMockMvc
class MatchNoteControllerTest {

    @Autowired private MockMvc mvc;
    @Autowired private ObjectMapper json;
    @Autowired private JwtTokenProvider tokens;
    @Autowired private UserRepository users;
    @Autowired private MatchRepository matches;
    @Autowired private VideoRepository videos;

    private String coach;
    private String stranger;
    private Match match;
    private String notesUrl;

    @BeforeEach
    void setUp() {
        User owner = user();
        coach = "Bearer " + tokens.generateAccessToken(owner.getId(), owner.getEmail(), "ROLE_USER");
        User other = user();
        stranger = "Bearer " + tokens.generateAccessToken(other.getId(), other.getEmail(), "ROLE_USER");
        match = matches.save(Match.builder().owner(owner).playerAName("An").playerBName("Binh").status("ANALYZED").build());
        videos.save(Video.builder().match(match).fileName("v.mp4").storagePath("youtube/abc").status("READY")
                .videoSourceType("YOUTUBE").youtubeUrl("https://youtu.be/abc").youtubeVideoId("abc").build());
        notesUrl = "/api/matches/" + match.getId() + "/notes";
    }

    private User user() {
        return users.save(User.builder().email(UUID.randomUUID() + "@t.vn").passwordHash("x").fullName("HLV Minh").build());
    }

    private static MockHttpServletRequestBuilder note(String url, String token, String time, String body) {
        return post(url).header("Authorization", token).contentType(MediaType.APPLICATION_JSON)
                .content("{\"timeSeconds\":" + time + ",\"body\":\"" + body + "\"}");
    }

    private JsonNode read(MockHttpServletRequestBuilder request) throws Exception {
        return json.readTree(mvc.perform(request).andReturn().getResponse().getContentAsByteArray());
    }

    @Test
    void aCoachWritesSharesAndTurnsOffTheLink() throws Exception {
        mvc.perform(note(notesUrl, coach, "616.5", "lùi chân chậm")).andExpect(status().isCreated());
        long early = read(note(notesUrl, coach, "30", "giao cầu cao")).get("id").asLong();

        mvc.perform(get(notesUrl).header("Authorization", coach)).andExpect(status().isOk())
                .andExpect(jsonPath("$.notes[0].body").value("giao cầu cao"))
                .andExpect(jsonPath("$.notes[1].timeSeconds").value(616.5))
                .andExpect(jsonPath("$.shareToken").doesNotExist());

        String token = read(post(notesUrl + "/share").header("Authorization", coach)).get("shareToken").asText();
        String shared = "/api/shared-notes/" + token;
        // No account needed, although the match is not published.
        mvc.perform(get(shared)).andExpect(status().isOk())
                .andExpect(jsonPath("$.authorName").value("HLV Minh"))
                .andExpect(jsonPath("$.youtubeVideoId").value("abc"))
                .andExpect(jsonPath("$.notes.length()").value(2));

        mvc.perform(delete(notesUrl + "/" + early).header("Authorization", coach)).andExpect(status().isNoContent());
        mvc.perform(get(shared)).andExpect(jsonPath("$.notes.length()").value(1));

        mvc.perform(delete(notesUrl + "/share").header("Authorization", coach)).andExpect(status().isNoContent());
        mvc.perform(get(shared)).andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("ERR_NOTES_LINK_NOT_FOUND"));
    }

    private static MockHttpServletRequestBuilder rewrite(String url, String token, String body) {
        return put(url).header("Authorization", token).contentType(MediaType.APPLICATION_JSON)
                .content("{\"body\":\"" + body + "\"}");
    }

    @Test
    void theAuthorCorrectsTheTextOfANote() throws Exception {
        String url = notesUrl + "/" + read(note(notesUrl, coach, "616.5", "lui chan")).get("id").asLong();

        mvc.perform(rewrite(url, coach, " lùi chân chậm ")).andExpect(status().isOk())
                .andExpect(jsonPath("$.body").value("lùi chân chậm"));
        mvc.perform(rewrite(url, coach, "  ")).andExpect(status().isBadRequest());
        mvc.perform(rewrite(url, coach, "x".repeat(501))).andExpect(status().isBadRequest());
        match.setStatus("PUBLISHED");
        matches.save(match);
        mvc.perform(rewrite(url, stranger, "y")).andExpect(status().isNotFound());

        mvc.perform(get(notesUrl).header("Authorization", coach))
                .andExpect(jsonPath("$.notes[0].body").value("lùi chân chậm"))
                .andExpect(jsonPath("$.notes[0].timeSeconds").value(616.5));
    }

    @Test
    void othersCannotReadWriteOrDeleteTheNotes() throws Exception {
        long id = read(note(notesUrl, coach, "10", "x")).get("id").asLong();

        mvc.perform(get(notesUrl)).andExpect(status().isUnauthorized());
        mvc.perform(get(notesUrl).header("Authorization", stranger)).andExpect(status().isForbidden());
        mvc.perform(note(notesUrl, stranger, "10", "y")).andExpect(status().isForbidden());
        mvc.perform(delete(notesUrl + "/" + id).header("Authorization", stranger)).andExpect(status().isNotFound());

        // On a published match everyone signed in has their own notes and sees only those.
        match.setStatus("PUBLISHED");
        matches.save(match);
        mvc.perform(get(notesUrl).header("Authorization", stranger)).andExpect(status().isOk())
                .andExpect(jsonPath("$.notes.length()").value(0));
    }

    @Test
    void badNotesAreRejected() throws Exception {
        mvc.perform(note(notesUrl, coach, "10", "   ")).andExpect(status().isBadRequest());
        mvc.perform(note(notesUrl, coach, "-1", "x")).andExpect(status().isBadRequest());
        mvc.perform(note(notesUrl, coach, "1", "x".repeat(501))).andExpect(status().isBadRequest());
    }
}
