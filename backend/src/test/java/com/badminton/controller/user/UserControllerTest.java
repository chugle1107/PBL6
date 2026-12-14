package com.badminton.controller.user;

import com.badminton.config.JwtTokenProvider;
import com.badminton.entity.user.User;
import com.badminton.repository.user.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

import java.nio.charset.StandardCharsets;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class UserControllerTest {

    @Autowired private MockMvc mvc;
    @Autowired private JwtTokenProvider tokens;
    @Autowired private UserRepository users;

    private User user;

    @BeforeEach
    void setUp() {
        user = users.save(User.builder().email(UUID.randomUUID() + "@t.vn").passwordHash("x").fullName("HLV Minh").build());
    }

    private ResultActions update(String body) throws Exception {
        String token = tokens.generateAccessToken(user.getId(), user.getEmail(), "ROLE_USER");
        return mvc.perform(put("/api/users/me").header("Authorization", "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON).characterEncoding("UTF-8").content(body));
    }

    private String savedName() {
        return users.findById(user.getId()).orElseThrow().getFullName();
    }

    @Test
    void aNameOfOnlySpacesIsRefusedAndKeepsTheOldOne() throws Exception {
        byte[] answer = update("{\"fullName\":\"   \"}").andExpect(status().isBadRequest())
                .andReturn().getResponse().getContentAsByteArray();
        assertThat(new String(answer, StandardCharsets.UTF_8)).contains("Họ và tên không được để trống");
        assertThat(savedName()).isEqualTo("HLV Minh");
    }

    @Test
    void aRealNameIsSavedAndAMissingOneIsLeftAlone() throws Exception {
        update("{\"fullName\":\"Nguyễn An\"}").andExpect(status().isOk());
        assertThat(savedName()).isEqualTo("Nguyễn An");
        update("{\"age\":30}").andExpect(status().isOk());
        assertThat(savedName()).isEqualTo("Nguyễn An");
    }
}
