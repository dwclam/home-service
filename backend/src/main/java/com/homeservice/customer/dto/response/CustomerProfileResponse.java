package com.homeservice.customer.dto.response;

import com.homeservice.account.entity.Account;
import lombok.Builder;
import lombok.Getter;

import java.time.Instant;

@Getter
@Builder
public class CustomerProfileResponse {
    private Long id;
    private String email;
    private String displayName;
    private String phone;
    private Instant emailVerifiedAt;
    private Instant createdAt;

    public static CustomerProfileResponse from(Account a) {
        return CustomerProfileResponse.builder()
                .id(a.getId())
                .email(a.getEmail())
                .displayName(a.getDisplayName())
                .phone(a.getPhone())
                .emailVerifiedAt(a.getEmailVerifiedAt())
                .createdAt(a.getCreatedAt())
                .build();
    }
}
