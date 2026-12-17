package com.homeservice.chat.websocket;

import com.homeservice.account.entity.Account;
import com.homeservice.account.enums.AccountStatus;
import com.homeservice.account.enums.AccountType;
import com.homeservice.account.repository.AccountRepository;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.ChannelInterceptor;
import org.springframework.messaging.support.MessageHeaderAccessor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.stereotype.Component;

import java.util.Set;

/**
 * Interceptor bảo mật cho kết nối STOMP WebSocket dùng chung (Chat PROVIDER & Chat SUPPORT):
 * - CONNECT: Bắt buộc xác thực Bearer JWT trong STOMP native header Authorization (không đưa token lên URL),
 *   kiểm tra tài khoản tồn tại, khớp vai trò, đang ACTIVE (và đã đổi mật khẩu lần đầu nếu là PROVIDER).
 * - SUBSCRIBE: Chỉ cho phép đăng ký 2 user queue riêng tư (/user/queue/messages, /user/queue/read-receipts).
 * - SEND: Chặn gửi trực tiếp qua STOMP (mọi thao tác ghi đi qua REST API để bảo toàn validation & locking).
 */
@Component
public class StompJwtAuthChannelInterceptor implements ChannelInterceptor {

    public static final String USER_MESSAGES_QUEUE = "/user/queue/messages";
    public static final String USER_READ_RECEIPTS_QUEUE = "/user/queue/read-receipts";
    public static final String USER_NOTIFICATIONS_QUEUE = "/user/queue/notifications";

    private static final Set<String> ALLOWED_SUBSCRIBE_DESTINATIONS = Set.of(
            USER_MESSAGES_QUEUE,
            USER_READ_RECEIPTS_QUEUE,
            USER_NOTIFICATIONS_QUEUE
    );

    private final JwtDecoder accessJwtDecoder;
    private final AccountRepository accountRepository;

    public StompJwtAuthChannelInterceptor(
            @Qualifier("accessJwtDecoder") JwtDecoder accessJwtDecoder,
            AccountRepository accountRepository
    ) {
        this.accessJwtDecoder = accessJwtDecoder;
        this.accountRepository = accountRepository;
    }

    @Override
    public Message<?> preSend(Message<?> message, MessageChannel channel) {
        StompHeaderAccessor accessor = MessageHeaderAccessor.getAccessor(message, StompHeaderAccessor.class);
        if (accessor == null || accessor.getCommand() == null) {
            return message;
        }

        StompCommand command = accessor.getCommand();
        if (StompCommand.CONNECT.equals(command)) {
            authenticateConnect(accessor);
        } else if (StompCommand.SUBSCRIBE.equals(command)) {
            authorizeSubscribe(accessor);
        } else if (StompCommand.SEND.equals(command)) {
            throw new AccessDeniedException("Vui lòng gửi tin nhắn thông qua REST API.");
        }

        return message;
    }

    private void authenticateConnect(StompHeaderAccessor accessor) {
        String authHeader = accessor.getFirstNativeHeader("Authorization");
        if (authHeader == null) {
            authHeader = accessor.getFirstNativeHeader("authorization");
        }
        if (authHeader == null || !authHeader.regionMatches(true, 0, "Bearer ", 0, 7)) {
            throw new AccessDeniedException("Thiếu Bearer Access JWT trong header Authorization của STOMP CONNECT.");
        }

        String rawToken = authHeader.substring(7).trim();
        if (rawToken.isEmpty()) {
            throw new AccessDeniedException("Access JWT rỗng không hợp lệ.");
        }

        Jwt jwt;
        try {
            jwt = accessJwtDecoder.decode(rawToken);
        } catch (JwtException ex) {
            throw new AccessDeniedException("Access JWT không hợp lệ hoặc đã hết hạn.", ex);
        }

        Long accountId;
        try {
            accountId = Long.valueOf(jwt.getSubject());
        } catch (NumberFormatException ex) {
            throw new AccessDeniedException("Subject trong Access JWT không hợp lệ.", ex);
        }

        String roleClaim = jwt.getClaimAsString("role");
        Account account = accountRepository.findById(accountId)
                .orElseThrow(() -> new AccessDeniedException("Không tìm thấy tài khoản người dùng."));

        if (roleClaim == null || !account.getAccountType().name().equalsIgnoreCase(roleClaim)) {
            throw new AccessDeniedException("Vai trò tài khoản trong JWT không khớp.");
        }
        if (account.getStatus() != AccountStatus.ACTIVE) {
            throw new AccessDeniedException("Tài khoản chưa kích hoạt hoặc đã bị khóa.");
        }
        if (account.getAccountType() == AccountType.PROVIDER && Boolean.TRUE.equals(account.getMustChangePassword())) {
            throw new AccessDeniedException("Tài khoản nhà cung cấp cần đổi mật khẩu lần đầu trước khi kết nối chat.");
        }

        accessor.setUser(new StompAccountPrincipal(account.getId(), account.getAccountType()));
    }

    private void authorizeSubscribe(StompHeaderAccessor accessor) {
        if (accessor.getUser() == null) {
            throw new AccessDeniedException("Kết nối WebSocket chưa được xác thực.");
        }
        String destination = accessor.getDestination();
        if (destination == null || !ALLOWED_SUBSCRIBE_DESTINATIONS.contains(destination)) {
            throw new AccessDeniedException("Không có quyền đăng ký kênh WebSocket: " + destination);
        }
    }
}
