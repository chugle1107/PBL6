package com.badminton.common.exception;

import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;

import static org.assertj.core.api.Assertions.assertThat;

class GlobalExceptionHandlerTest {

    /** A PostgreSQL constraint error quotes the statement and the whole row. */
    @Test
    void anUnexpectedErrorDoesNotLeakItsMessage() {
        var response = new GlobalExceptionHandler().handleGeneralException(new DataIntegrityViolationException(
                "Failing row contains (7, a@t.vn, $2a$10$hash) [update users set role=? where id=?]"));

        assertThat(response.getStatusCode().value()).isEqualTo(500);
        assertThat(response.getBody().getCode()).isEqualTo("ERR_INTERNAL_SERVER");
        assertThat(response.getBody().getMessage()).doesNotContain("a@t.vn", "$2a$10$hash", "update users");
    }
}
