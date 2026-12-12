package com.homeservice.auth.dto.response;

import java.time.Instant;

public record ForgotPasswordResponse(String message, Instant resendAvailableAt) {
}
