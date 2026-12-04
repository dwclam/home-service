package com.homeservice.chat.websocket;

import com.homeservice.account.entity.Account;
import com.homeservice.account.enums.AccountStatus;
import com.homeservice.account.enums.AccountType;
import com.homeservice.account.repository.AccountRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.MessageBuilder;
import org.springframework.messaging.support.MessageHeaderAccessor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.oauth2.jwt.BadJwtException;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;

import java.time.Instant;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
@DisplayName("UC 13 - Kiểm thử Unit StompJwtAuthChannelInterceptor (Bảo mật STOMP CONNECT/SUBSCRIBE/SEND)")
class StompJwtAuthChannelInterceptorTest {

    @Mock
    private JwtDecoder accessJwtDecoder;

    @Mock
    private AccountRepository accountRepository;

    @Mock
    private MessageChannel channel;

    private StompJwtAuthChannelInterceptor interceptor;

    @BeforeEach
    void setUp() {
        interceptor = new StompJwtAuthChannelInterceptor(accessJwtDecoder, accountRepository);
    }

    @Test
    @DisplayName("CONNECT - Xác thực thành công JWT hợp lệ của CUSTOMER/PROVIDER/ADMIN và gán StompAccountPrincipal")
    void shouldAuthenticateValidCustomerProviderAndAdminConnectFrames() {
        Account customer = buildAccount(5L, AccountType.CUSTOMER, AccountStatus.ACTIVE, false);
        Account provider = buildAccount(2L, AccountType.PROVIDER, AccountStatus.ACTIVE, false);
        Account admin = buildAccount(1L, AccountType.ADMIN, AccountStatus.ACTIVE, false);

        when(accessJwtDecoder.decode("customer-jwt")).thenReturn(buildJwt("5", "CUSTOMER"));
        when(accessJwtDecoder.decode("provider-jwt")).thenReturn(buildJwt("2", "PROVIDER"));
        when(accessJwtDecoder.decode("admin-jwt")).thenReturn(buildJwt("1", "ADMIN"));
        when(accountRepository.findById(5L)).thenReturn(Optional.of(customer));
        when(accountRepository.findById(2L)).thenReturn(Optional.of(provider));
        when(accountRepository.findById(1L)).thenReturn(Optional.of(admin));

        // 1. CUSTOMER với header Authorization chuẩn
        Message<?> custMsg = buildConnectMessage("Authorization", "Bearer customer-jwt");
        Message<?> custResult = interceptor.preSend(custMsg, channel);
        StompHeaderAccessor custAccessor = MessageHeaderAccessor.getAccessor(custResult, StompHeaderAccessor.class);
        assertThat(custAccessor).isNotNull();
        assertThat(custAccessor.getUser()).isInstanceOf(StompAccountPrincipal.class);
        assertThat(custAccessor.getUser().getName()).isEqualTo("5");
        assertThat(((StompAccountPrincipal) custAccessor.getUser()).accountType()).isEqualTo(AccountType.CUSTOMER);

        // 2. PROVIDER đã đổi mật khẩu lần đầu với header authorization chữ thường
        Message<?> provMsg = buildConnectMessage("authorization", "bearer provider-jwt");
        Message<?> provResult = interceptor.preSend(provMsg, channel);
        StompHeaderAccessor provAccessor = MessageHeaderAccessor.getAccessor(provResult, StompHeaderAccessor.class);
        assertThat(provAccessor.getUser().getName()).isEqualTo("2");

        // 3. ADMIN cho Chat Hỗ trợ (UC 33)
        Message<?> adminMsg = buildConnectMessage("Authorization", "Bearer admin-jwt");
        Message<?> adminResult = interceptor.preSend(adminMsg, channel);
        StompHeaderAccessor adminAccessor = MessageHeaderAccessor.getAccessor(adminResult, StompHeaderAccessor.class);
        assertThat(adminAccessor.getUser().getName()).isEqualTo("1");
    }

    @Test
    @DisplayName("CONNECT - Từ chối thiếu header, sai định dạng Bearer, JWT hết hạn/giả, sai role, SUSPENDED hoặc PROVIDER chưa đổi MK")
    void shouldRejectInvalidConnectFrames() {
        // 1. Thiếu Authorization header
        StompHeaderAccessor noAuthAccessor = StompHeaderAccessor.create(StompCommand.CONNECT);
        noAuthAccessor.setLeaveMutable(true);
        Message<?> noAuthMsg = MessageBuilder.createMessage(new byte[0], noAuthAccessor.getMessageHeaders());
        assertThrows(AccessDeniedException.class, () -> interceptor.preSend(noAuthMsg, channel));

        // 2. Không có tiền tố Bearer hoặc token rỗng
        assertThrows(AccessDeniedException.class,
                () -> interceptor.preSend(buildConnectMessage("Authorization", "Basic abc"), channel));
        assertThrows(AccessDeniedException.class,
                () -> interceptor.preSend(buildConnectMessage("Authorization", "Bearer    "), channel));

        // 3. JWT không hợp lệ / hết hạn
        when(accessJwtDecoder.decode("expired-jwt")).thenThrow(new BadJwtException("Expired"));
        assertThrows(AccessDeniedException.class,
                () -> interceptor.preSend(buildConnectMessage("Authorization", "Bearer expired-jwt"), channel));

        // 4. Subject không phải số
        when(accessJwtDecoder.decode("bad-sub")).thenReturn(buildJwt("not-a-number", "CUSTOMER"));
        assertThrows(AccessDeniedException.class,
                () -> interceptor.preSend(buildConnectMessage("Authorization", "Bearer bad-sub"), channel));

        // 5. Không tìm thấy tài khoản trong DB
        when(accessJwtDecoder.decode("missing-acc")).thenReturn(buildJwt("999", "CUSTOMER"));
        when(accountRepository.findById(999L)).thenReturn(Optional.empty());
        assertThrows(AccessDeniedException.class,
                () -> interceptor.preSend(buildConnectMessage("Authorization", "Bearer missing-acc"), channel));

        // 6. Vai trò trong JWT không khớp DB
        Account customer = buildAccount(5L, AccountType.CUSTOMER, AccountStatus.ACTIVE, false);
        when(accessJwtDecoder.decode("role-mismatch")).thenReturn(buildJwt("5", "ADMIN"));
        when(accountRepository.findById(5L)).thenReturn(Optional.of(customer));
        assertThrows(AccessDeniedException.class,
                () -> interceptor.preSend(buildConnectMessage("Authorization", "Bearer role-mismatch"), channel));

        // 7. Tài khoản bị SUSPENDED
        Account suspended = buildAccount(6L, AccountType.CUSTOMER, AccountStatus.SUSPENDED, false);
        when(accessJwtDecoder.decode("suspended-jwt")).thenReturn(buildJwt("6", "CUSTOMER"));
        when(accountRepository.findById(6L)).thenReturn(Optional.of(suspended));
        assertThrows(AccessDeniedException.class,
                () -> interceptor.preSend(buildConnectMessage("Authorization", "Bearer suspended-jwt"), channel));

        // 8. PROVIDER chưa đổi mật khẩu lần đầu (mustChangePassword = true)
        Account unactivatedProvider = buildAccount(7L, AccountType.PROVIDER, AccountStatus.ACTIVE, true);
        when(accessJwtDecoder.decode("must-change-pwd")).thenReturn(buildJwt("7", "PROVIDER"));
        when(accountRepository.findById(7L)).thenReturn(Optional.of(unactivatedProvider));
        assertThrows(AccessDeniedException.class,
                () -> interceptor.preSend(buildConnectMessage("Authorization", "Bearer must-change-pwd"), channel));
    }

    @Test
    @DisplayName("SUBSCRIBE & SEND - Chỉ cho phép đăng ký 2 user queue riêng tư và chặn mọi lệnh SEND từ client")
    void shouldEnforceSubscribeWhitelistAndBlockClientSend() {
        StompAccountPrincipal principal = new StompAccountPrincipal(5L, AccountType.CUSTOMER);

        // Hợp lệ: /user/queue/messages & /user/queue/read-receipts
        assertThat(interceptor.preSend(buildSubscribeMessage(principal, "/user/queue/messages"), channel)).isNotNull();
        assertThat(interceptor.preSend(buildSubscribeMessage(principal, "/user/queue/read-receipts"), channel)).isNotNull();

        // Từ chối khi chưa xác thực
        assertThrows(AccessDeniedException.class,
                () -> interceptor.preSend(buildSubscribeMessage(null, "/user/queue/messages"), channel));

        // Từ chối các destination không nằm trong whitelist (nghe trộm kênh người khác hoặc topic chung)
        assertThrows(AccessDeniedException.class,
                () -> interceptor.preSend(buildSubscribeMessage(principal, "/user/2/queue/messages"), channel));
        assertThrows(AccessDeniedException.class,
                () -> interceptor.preSend(buildSubscribeMessage(principal, "/queue/messages"), channel));
        assertThrows(AccessDeniedException.class,
                () -> interceptor.preSend(buildSubscribeMessage(principal, "/topic/chat"), channel));
        assertThrows(AccessDeniedException.class,
                () -> interceptor.preSend(buildSubscribeMessage(principal, null), channel));

        // Chặn client gửi trực tiếp frame SEND (mọi thao tác ghi bắt buộc đi qua REST API)
        StompHeaderAccessor sendAccessor = StompHeaderAccessor.create(StompCommand.SEND);
        sendAccessor.setUser(principal);
        sendAccessor.setDestination("/app/chat.send");
        Message<?> sendMsg = MessageBuilder.createMessage("hello".getBytes(), sendAccessor.getMessageHeaders());
        assertThrows(AccessDeniedException.class, () -> interceptor.preSend(sendMsg, channel));
    }

    private Message<?> buildConnectMessage(String headerName, String headerValue) {
        StompHeaderAccessor accessor = StompHeaderAccessor.create(StompCommand.CONNECT);
        accessor.addNativeHeader(headerName, headerValue);
        accessor.setLeaveMutable(true);
        return MessageBuilder.createMessage(new byte[0], accessor.getMessageHeaders());
    }

    private Message<?> buildSubscribeMessage(StompAccountPrincipal principal, String destination) {
        StompHeaderAccessor accessor = StompHeaderAccessor.create(StompCommand.SUBSCRIBE);
        accessor.setUser(principal);
        if (destination != null) {
            accessor.setDestination(destination);
        }
        return MessageBuilder.createMessage(new byte[0], accessor.getMessageHeaders());
    }

    private Jwt buildJwt(String subject, String role) {
        Instant now = Instant.now();
        return new Jwt(
                "raw-token",
                now,
                now.plusSeconds(900),
                Map.of("alg", "HS256"),
                Map.of("sub", subject, "role", role)
        );
    }

    private Account buildAccount(Long id, AccountType type, AccountStatus status, boolean mustChangePassword) {
        Account acc = new Account();
        acc.setId(id);
        acc.setAccountType(type);
        acc.setStatus(status);
        acc.setMustChangePassword(mustChangePassword);
        return acc;
    }
}
