package com.homeservice.address.dto.response;

import com.homeservice.account.entity.CustomerAddress;
import lombok.Builder;
import lombok.Getter;

import java.time.Instant;

@Getter
@Builder
public class AddressResponse {
    private Long id;
    private String label;
    private String recipientName;
    private String recipientPhone;
    private String addressLine;
    private String ward;
    private String city;
    private String instructions;
    private Boolean isDefault;
    private Instant createdAt;
    private Instant updatedAt;

    public static AddressResponse from(CustomerAddress a) {
        return AddressResponse.builder()
                .id(a.getId())
                .label(a.getLabel())
                .recipientName(a.getRecipientName())
                .recipientPhone(a.getRecipientPhone())
                .addressLine(a.getAddressLine())
                .ward(a.getWard())
                .city(a.getCity())
                .instructions(a.getInstructions())
                .isDefault(a.getIsDefault())
                .createdAt(a.getCreatedAt())
                .updatedAt(a.getUpdatedAt())
                .build();
    }
}
