package com.badminton.config;

import com.badminton.repository.user.UserRepository;
import com.badminton.service.user.RoleService;
import jakarta.servlet.FilterChain;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.transaction.CannotCreateTransactionException;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class JwtAuthenticationFilterTest {

    private final JwtTokenProvider tokens = mock(JwtTokenProvider.class);
    private final UserRepository users = mock(UserRepository.class);
    private final JwtAuthenticationFilter filter = new JwtAuthenticationFilter(tokens, users, mock(RoleService.class));
    private final MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/v1/matches");
    private final MockHttpServletResponse response = new MockHttpServletResponse();
    private final FilterChain chain = mock(FilterChain.class);

    /** A 401 here would make the browser drop a session that is still valid. */
    @Test
    void databaseFailureIsNotAnswered401() throws Exception {
        request.addHeader("Authorization", "Bearer good");
        when(tokens.validateToken("good")).thenReturn(true);
        when(tokens.getEmailFromToken("good")).thenReturn("a@example.com");
        when(users.findByEmail("a@example.com")).thenThrow(new CannotCreateTransactionException("timeout"));

        filter.doFilter(request, response, chain);

        assertThat(response.getStatus()).isEqualTo(503);
        assertThat(response.getContentAsString()).contains("ERR_SERVICE_UNAVAILABLE", "\"errorType\":\"SYSTEM\"");
        verify(chain, never()).doFilter(any(), any());
    }

    @Test
    void anInvalidTokenGoesOnAsAGuest() throws Exception {
        request.addHeader("Authorization", "Bearer bad");
        when(tokens.validateToken("bad")).thenReturn(false);

        filter.doFilter(request, response, chain);

        verify(chain).doFilter(request, response);
    }
}
