package com.homeservice.payment.dto.response;

import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

@Getter
@Setter
@NoArgsConstructor
public class PaymentAuditLogResponse {

    private Long id;
    private Long adminId;
    private String adminDisplayName;
    private String action;
    private String reason;
    private Object changes;
    private Instant createdAt;
}
