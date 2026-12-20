package com.homeservice.admin.dto.response;

import lombok.AllArgsConstructor;
import lombok.Getter;

import java.time.Instant;

@Getter
@AllArgsConstructor
public class AdminUserSuspensionEvent {
    private final Long id;
    private final String action;
    private final Long adminId;
    private final String adminDisplayName;
    private final String adminEmail;
    private final String reason;
    private final Instant createdAt;
}
