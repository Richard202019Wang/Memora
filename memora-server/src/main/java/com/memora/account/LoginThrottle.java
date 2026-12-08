package com.memora.account;

import java.io.IOException;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.web.filter.OncePerRequestFilter;

class LoginThrottle extends OncePerRequestFilter {
    private final VerificationCodes limits;

    LoginThrottle(VerificationCodes limits) { this.limits = limits; }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
                                    FilterChain chain) throws ServletException, IOException {
        if ("POST".equals(request.getMethod()) && "/api/v1/login".equals(request.getServletPath())
                && !limits.allow("login:" + request.getRemoteAddr(), 15, 60)) {
            response.setStatus(429);
            return;
        }
        chain.doFilter(request, response);
    }
}
