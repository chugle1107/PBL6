package com.badminton.controller.admin;

import com.badminton.config.JwtTokenProvider;
import com.badminton.entity.match.Match;
import com.badminton.entity.user.User;
import com.badminton.repository.match.MatchRepository;
import com.badminton.repository.user.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.amqp.core.AmqpAdmin;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

import static org.assertj.core.api.Assertions.assertThat;

import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Custom roles: what a switch allows is allowed, nothing else, and it applies on the next request. */
@SpringBootTest
@AutoConfigureMockMvc
class RolePermissionTest {

    @Autowired private MockMvc mvc;
    @Autowired private JwtTokenProvider tokens;
    @Autowired private UserRepository users;
    @Autowired private MatchRepository matches;
    @MockBean private AmqpAdmin amqpAdmin;
    @Autowired private RequestMappingHandlerMapping handlerMapping;

    /** Changes that need no permission: signing in and out, and pointing the worker at where the viewer watches. */
    private static final Set<String> OPEN_CHANGES = Set.of("AuthController", "AnalysisController.focusAnalysis");

    private String admin;
    private User adminUser;
    private String tag;

    @BeforeEach
    void setUp() {
        adminUser = user("ROLE_ADMIN");
        admin = bearer(adminUser);
        tag = UUID.randomUUID().toString().substring(0, 8);
    }

    private User user(String role) {
        return users.save(User.builder().email(UUID.randomUUID() + "@t.vn").passwordHash("x").role(role).fullName("Người chơi").build());
    }

    private String bearer(User u) {
        // The role in the token is deliberately not trusted: the filter reads it from the database.
        return "Bearer " + tokens.generateAccessToken(u.getId(), u.getEmail(), "ROLE_ADMIN");
    }

    private String createRole(String name, String permissionsJson) throws Exception {
        String body = mvc.perform(post("/api/admin/roles").header("Authorization", admin).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"" + name + "\",\"permissions\":" + permissionsJson + "}"))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return body.replaceAll(".*\"code\":\"([^\"]+)\".*", "$1");
    }

    /** A new endpoint cannot be forgotten: every admin endpoint and every change elsewhere names its permission. */
    @Test
    void everyAdminEndpointAndEveryChangeIsGuarded() {
        List<String> unguarded = new ArrayList<>();
        handlerMapping.getHandlerMethods().forEach((info, method) -> {
            String owner = method.getBeanType().getSimpleName();
            boolean admin = method.getBeanType().getPackageName().endsWith(".admin");
            boolean change = info.getMethodsCondition().getMethods().stream().anyMatch(m -> m != RequestMethod.GET);
            boolean open = OPEN_CHANGES.contains(owner) || OPEN_CHANGES.contains(owner + "." + method.getMethod().getName());
            if (!owner.startsWith("Admin") && !owner.endsWith("Controller")) return; // Spring's own error controller
            if ((admin || (change && !open)) && !method.hasMethodAnnotation(PreAuthorize.class)
                    && method.getMethod().getDeclaringClass().getPackageName().startsWith("com.badminton")
                    && !owner.equals("PublicMatchController")) {
                unguarded.add(owner + "." + method.getMethod().getName());
            }
        });
        assertThat(unguarded).isEmpty();
    }

    @Test
    void aRoleAllowsWhatIsSwitchedOnAndNothingElse() throws Exception {
        String code = createRole("Duyệt trận " + tag, "[\"ADMIN_MATCH_PUBLISH\"]");
        User moderator = user(code);
        String token = bearer(moderator);
        User owner = user("ROLE_USER");
        Match match = matches.save(Match.builder().owner(owner).playerAName("A").playerBName("B").status("ANALYZED").build());

        // Publishing needs seeing the matches and the console: both were added when the role was saved.
        mvc.perform(get("/api/admin/roles").header("Authorization", admin))
                .andExpect(jsonPath("$[?(@.code=='" + code + "')].permissions[*]", hasItem("ADMIN_MATCH_VIEW")))
                .andExpect(jsonPath("$[?(@.code=='" + code + "')].permissions[*]", hasItem("ADMIN_ACCESS")));
        mvc.perform(get("/api/admin/matches").header("Authorization", token)).andExpect(status().isOk());
        mvc.perform(get("/api/admin/dashboard").header("Authorization", token)).andExpect(status().isOk());

        // Not switched on: deleting matches, the user list, the roles, and the site features of a normal account.
        mvc.perform(delete("/api/admin/matches/" + match.getId()).header("Authorization", token)).andExpect(status().isForbidden());
        mvc.perform(get("/api/admin/users").header("Authorization", token)).andExpect(status().isForbidden());
        mvc.perform(get("/api/admin/roles").header("Authorization", token)).andExpect(status().isForbidden());
        mvc.perform(post("/api/matches").header("Authorization", token).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"playerAName\":\"X\",\"playerBName\":\"Y\",\"matchDate\":\"2026-12-01\"}"))
                .andExpect(status().isForbidden());
        // Reading one's own things needs no permission.
        mvc.perform(get("/api/users/me").header("Authorization", token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.roleName").value("Duyệt trận " + tag))
                .andExpect(jsonPath("$.permissions", hasItem("ADMIN_MATCH_PUBLISH")));

        // Allowed past the permission check; the match itself (no rallies yet) is the service's business.
        mvc.perform(post("/api/admin/matches/" + match.getId() + "/publish").header("Authorization", token))
                .andExpect(status().is(not(403)));
    }

    @Test
    void switchingAPermissionOffAppliesOnTheNextRequest() throws Exception {
        String code = createRole("Hỗ trợ " + tag, "[\"ADMIN_USER_VIEW\",\"PROFILE_EDIT\"]");
        String token = bearer(user(code));
        mvc.perform(get("/api/admin/users").header("Authorization", token)).andExpect(status().isOk());

        mvc.perform(put("/api/admin/roles/" + code).header("Authorization", admin).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Hỗ trợ " + tag + "\",\"permissions\":[\"PROFILE_EDIT\"]}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.permissions", not(hasItem("ADMIN_ACCESS"))));

        mvc.perform(get("/api/admin/users").header("Authorization", token)).andExpect(status().isForbidden());
        mvc.perform(get("/api/admin/audit-log").header("Authorization", admin).param("targetType", "ROLE"))
                .andExpect(jsonPath("$.data[*].action", hasItem("ROLE_UPDATE")));
    }

    @Test
    void aDemotedAdminLosesAccessWithTheTokenTheyStillHold() throws Exception {
        User other = user("ROLE_ADMIN");
        String token = bearer(other);
        mvc.perform(get("/api/admin/dashboard").header("Authorization", token)).andExpect(status().isOk());

        mvc.perform(put("/api/admin/users/" + other.getId() + "/role").header("Authorization", admin)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"role\":\"ROLE_USER\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("ROLE_USER"));

        mvc.perform(get("/api/admin/dashboard").header("Authorization", token)).andExpect(status().isForbidden());
        mvc.perform(get("/api/admin/audit-log").header("Authorization", admin).param("targetType", "USER"))
                .andExpect(jsonPath("$.data[*].detail", hasItem("Quản trị viên → Người dùng")));
    }

    @Test
    void nobodyLocksThemselvesOutOrClimbsAboveTheirRole() throws Exception {
        // Not one's own role.
        mvc.perform(put("/api/admin/users/" + adminUser.getId() + "/role").header("Authorization", admin)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"role\":\"ROLE_USER\"}"))
                .andExpect(status().isBadRequest());
        // The admin role keeps every permission and stays.
        mvc.perform(put("/api/admin/roles/ROLE_ADMIN").header("Authorization", admin).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Quản trị viên\",\"permissions\":[]}"))
                .andExpect(status().isBadRequest());
        mvc.perform(delete("/api/admin/roles/ROLE_USER").header("Authorization", admin)).andExpect(status().isBadRequest());

        // A role manager who is not an admin cannot make anyone an admin, or touch an admin account.
        String code = createRole("Quản lý vai trò " + tag, "[\"ADMIN_ROLE_MANAGE\",\"ADMIN_USER_LOCK\"]");
        String manager = bearer(user(code));
        User plain = user("ROLE_USER");
        mvc.perform(put("/api/admin/users/" + plain.getId() + "/role").header("Authorization", manager)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"role\":\"ROLE_ADMIN\"}"))
                .andExpect(status().isForbidden());
        mvc.perform(put("/api/admin/users/" + adminUser.getId() + "/status").header("Authorization", manager)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"status\":\"LOCKED\"}"))
                .andExpect(status().isForbidden());

        // A role somebody holds is not deleted.
        mvc.perform(delete("/api/admin/roles/" + code).header("Authorization", admin)).andExpect(status().isConflict());
    }

    @Test
    void theCoachAsksForAnAccount() throws Exception {
        String question = "{\"message\":\"Cách đập cầu?\",\"browser_key\":\"browser-1\"}";
        mvc.perform(post("/api/coach/chat/stream").contentType(MediaType.APPLICATION_JSON).content(question))
                .andExpect(status().isUnauthorized());
        mvc.perform(get("/api/coach/sessions?browser_key=browser-1")).andExpect(status().isUnauthorized());
    }

    @Test
    void aSignedInUserWithoutTheSwitchesIsTurnedAway() throws Exception {
        String code = createRole("Không chat " + tag, "[]");
        String token = bearer(user(code));
        String question = "{\"message\":\"Cách đập cầu?\"}";
        mvc.perform(post("/api/coach/chat/stream").header("Authorization", token).contentType(MediaType.APPLICATION_JSON).content(question))
                .andExpect(status().isForbidden());
        mvc.perform(put("/api/users/me").header("Authorization", token).contentType(MediaType.APPLICATION_JSON).content("{\"fullName\":\"Z\"}"))
                .andExpect(status().isForbidden());
    }
}
