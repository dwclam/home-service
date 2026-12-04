package com.homeservice.chat.websocket;

import com.homeservice.account.enums.AccountType;

import java.security.Principal;

/**
 * Principal đại diện cho tài khoản đã xác thực JWT trong phiên WebSocket/STOMP.
 * getName() trả về String.valueOf(accountId) để SimpMessagingTemplate.convertAndSendToUser
 * định tuyến chính xác tới từng người dùng mà không lộ dữ liệu giữa các tài khoản.
 */
public record StompAccountPrincipal(Long accountId, AccountType accountType) implements Principal {

    @Override
    public String getName() {
        return String.valueOf(accountId);
    }
}
