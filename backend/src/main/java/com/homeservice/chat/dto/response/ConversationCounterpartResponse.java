package com.homeservice.chat.dto.response;

import com.homeservice.account.enums.AccountStatus;
import com.homeservice.account.enums.AccountType;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * Thông tin công khai tối giản của đối phương trong cuộc hội thoại Chat Khách – NCC (UC 13 & UC 24).
 * Không bao giờ chứa thông tin ngân hàng hay hồ sơ xét duyệt nội bộ của NCC.
 */
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ConversationCounterpartResponse {

    private Long accountId;
    private AccountType accountType;
    private String displayName;
    private String businessName;
    private String logoUrl;
    private String city;
    private String phone;
    private AccountStatus accountStatus;
    private Boolean isVisible;
}
