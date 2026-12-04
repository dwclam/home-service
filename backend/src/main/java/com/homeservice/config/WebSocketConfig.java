package com.homeservice.config;

import com.homeservice.chat.websocket.StompJwtAuthChannelInterceptor;
import com.homeservice.config.properties.AppSecurityProperties;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Configuration;
import org.springframework.messaging.simp.config.ChannelRegistration;
import org.springframework.messaging.simp.config.MessageBrokerRegistry;
import org.springframework.web.socket.config.annotation.EnableWebSocketMessageBroker;
import org.springframework.web.socket.config.annotation.StompEndpointRegistry;
import org.springframework.web.socket.config.annotation.WebSocketMessageBrokerConfigurer;

/**
 * Cấu hình WebSocket / STOMP realtime dùng chung cho Chat Khách–NCC (UC13/UC24) và Chat Hỗ trợ (UC33/UC39).
 * Endpoint handshake: /ws (giới hạn origin theo app.security.allowed-origins).
 * Xác thực Bearer JWT nghiêm ngặt tại frame STOMP CONNECT qua StompJwtAuthChannelInterceptor.
 */
@Configuration
@EnableWebSocketMessageBroker
@RequiredArgsConstructor
public class WebSocketConfig implements WebSocketMessageBrokerConfigurer {

    private final AppSecurityProperties securityProperties;
    private final StompJwtAuthChannelInterceptor stompJwtAuthChannelInterceptor;

    @Override
    public void registerStompEndpoints(StompEndpointRegistry registry) {
        String[] allowedOrigins = securityProperties.allowedOrigins().toArray(String[]::new);
        registry.addEndpoint("/ws")
                .setAllowedOrigins(allowedOrigins);
    }

    @Override
    public void configureMessageBroker(MessageBrokerRegistry registry) {
        registry.enableSimpleBroker("/queue");
        registry.setUserDestinationPrefix("/user");
        registry.setApplicationDestinationPrefixes("/app");
    }

    @Override
    public void configureClientInboundChannel(ChannelRegistration registration) {
        registration.interceptors(stompJwtAuthChannelInterceptor);
    }
}
