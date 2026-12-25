package com.badminton.repository;

import com.badminton.entity.match.Match;
import com.badminton.entity.user.User;
import com.badminton.repository.match.MatchRepository;
import com.badminton.repository.user.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.jdbc.AutoConfigureTestDatabase;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.data.domain.PageRequest;

import static org.assertj.core.api.Assertions.assertThat;

/** Searches find Vietnamese names however the accents and capitals are typed. */
@DataJpaTest(properties = "spring.datasource.url=jdbc:h2:mem:accent_test;MODE=PostgreSQL;DB_CLOSE_DELAY=-1")
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
class AccentSearchTest {

    private static final PageRequest PAGE = PageRequest.of(0, 10);

    @Autowired private MatchRepository matches;
    @Autowired private UserRepository users;

    @BeforeEach
    void setUp() {
        User owner = users.save(User.builder().email("dat@badminton.vn").passwordHash("x").fullName("Đặng Tấn Đạt")
                .role("ROLE_USER").status("ACTIVE").build());
        matches.save(Match.builder().owner(owner).playerAName("Nguyễn Thùy Linh").playerBName("An Se Young")
                .title("ZZ Kiểm thử 100%").status("PUBLISHED").build());
    }

    @ParameterizedTest
    @ValueSource(strings = {"zz kiem thu", "ZZ Kiểm", "THUY LINH", "thùy", "dang tan dat", "100%", ""})
    void adminFindsTheMatch(String search) {
        assertThat(matches.adminList(search, null, true, false, false, PAGE)).hasSize(1);
    }

    @Test
    void publicLibraryAndAccountsUseTheSameRule() {
        assertThat(matches.searchPublicMatches("nguyen thuy", PAGE)).hasSize(1);
        assertThat(users.adminList("dang tan", null, false, PAGE)).hasSize(1);
        // Still a plain text search: % is not a wildcard, and other words find nothing.
        assertThat(matches.adminList("z%u", null, true, false, false, PAGE)).isEmpty();
        assertThat(users.adminList("momota", null, false, PAGE)).isEmpty();
    }
}
