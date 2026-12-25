package com.badminton.repository.user;

import com.badminton.entity.user.User;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import static com.badminton.repository.SearchText.END;
import static com.badminton.repository.SearchText.FOLD;

import java.util.Optional;

@Repository
public interface UserRepository extends JpaRepository<User, Long> {

    Optional<User> findByEmail(String email);

    boolean existsByEmail(String email);

    /**
     * The admin account list: a search over email and name ("" matches all), optionally one status, and test
     * accounts (email starting with e2e, or test before the @) left out when hideTest.
     */
    @Query("SELECT u FROM User u WHERE (:status IS NULL OR u.status = :status) " +
            "AND (LOCATE(" + FOLD + ":search" + END + ", " + FOLD + "u.email" + END + ") > 0 " +
            "OR LOCATE(" + FOLD + ":search" + END + ", " + FOLD + "COALESCE(u.fullName, '')" + END + ") > 0) " +
            "AND (:hideTest = false OR (LOWER(u.email) NOT LIKE 'e2e%' AND LOWER(u.email) NOT LIKE '%test%@%'))")
    Page<User> adminList(
            @Param("search") String search,
            @Param("status") String status,
            @Param("hideTest") boolean hideTest,
            Pageable pageable
    );

    long countByStatus(String status);

    long countByRole(String role);

    /** How many accounts carry each role, for the role list. Rows of [role, count]. */
    @Query("SELECT u.role, COUNT(u) FROM User u GROUP BY u.role")
    java.util.List<Object[]> countPerRole();
}
