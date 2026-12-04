package com.homeservice.chat.controller;

import com.homeservice.account.entity.Account;
import com.homeservice.account.enums.AccountStatus;
import com.homeservice.account.enums.AccountType;
import com.homeservice.auth.service.JwtTokenService;
import com.homeservice.chat.dto.request.ConversationSearchFilter;
import com.homeservice.chat.dto.request.OpenProviderConversationRequest;
import com.homeservice.chat.dto.request.SendMessageRequest;
import com.homeservice.chat.dto.response.ConversationCounterpartResponse;
import com.homeservice.chat.dto.response.ConversationDetailResponse;
import com.homeservice.chat.dto.response.ConversationSummaryResponse;
import com.homeservice.chat.dto.response.MarkConversationReadResponse;
import com.homeservice.chat.dto.response.MessagePageResponse;
import com.homeservice.chat.dto.response.MessageResponse;
import com.homeservice.chat.enums.ConversationType;
import com.homeservice.chat.service.ProviderChatService;
import com.homeservice.common.dto.PageResponse;
import com.homeservice.common.exception.BusinessException;
import com.homeservice.common.exception.ResourceNotFoundException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@DisplayName("UC 24 - Kiểm thử phân quyền, validation & routing ProviderConversationController (Trọn bộ API #7–#12)")
class ProviderConversationControllerAuthTest {

    @Autowired
    private MockMvc mvc;

    @Autowired
    private JwtTokenService jwtTokens;

    @MockitoBean
    private ProviderChatService providerChatService;

    private String providerToken;
    private String customerToken;
    private String adminToken;

    @BeforeEach
    void setUp() {
        Account provider = new Account();
        provider.setId(2L);
        provider.setEmail("provider@nestify.vn");
        provider.setAccountType(AccountType.PROVIDER);
        provider.setStatus(AccountStatus.ACTIVE);
        providerToken = jwtTokens.issueAccess(provider).getTokenValue();

        Account customer = new Account();
        customer.setId(5L);
        customer.setEmail("customer@nestify.vn");
        customer.setAccountType(AccountType.CUSTOMER);
        customer.setStatus(AccountStatus.ACTIVE);
        customerToken = jwtTokens.issueAccess(customer).getTokenValue();

        Account admin = new Account();
        admin.setId(1L);
        admin.setEmail("admin@nestify.vn");
        admin.setAccountType(AccountType.ADMIN);
        admin.setStatus(AccountStatus.ACTIVE);
        adminToken = jwtTokens.issueAccess(admin).getTokenValue();
    }

    @Test
    @DisplayName("POST /api/v1/provider/conversations - 401 chưa đăng nhập, 403 khi CUSTOMER/ADMIN gọi, 400 khi thiếu cả customerId & bookingId")
    void shouldEnforceAuthAndBusinessValidationOnOpenProviderConversation() throws Exception {
        mvc.perform(post("/api/v1/provider/conversations")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"customerId\":5}"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("AUTHENTICATION_REQUIRED"));

        mvc.perform(post("/api/v1/provider/conversations")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + customerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"customerId\":5}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ACCESS_DENIED"));

        mvc.perform(post("/api/v1/provider/conversations")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"customerId\":5}"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ACCESS_DENIED"));

        when(providerChatService.openProviderConversation(eq(2L), any()))
                .thenThrow(new BusinessException("Vui lòng cung cấp ID khách hàng hoặc ID đơn đặt lịch để mở cuộc trò chuyện."));

        mvc.perform(post("/api/v1/provider/conversations")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + providerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("BUSINESS_ERROR"));
    }

    @Test
    @DisplayName("POST /api/v1/provider/conversations (& alias) - 200 OK cho cả mở bằng customerId (created=true) và bookingId (created=false) không cần CSRF")
    void shouldOpenOrGetProviderConversationWithoutCsrf() throws Exception {
        ConversationDetailResponse createdResp = ConversationDetailResponse.builder()
                .id(50L)
                .type(ConversationType.PROVIDER)
                .created(true)
                .counterpart(ConversationCounterpartResponse.builder()
                        .accountId(5L)
                        .accountType(AccountType.CUSTOMER)
                        .displayName("Trần Thị Mai")
                        .phone("0933445566")
                        .accountStatus(AccountStatus.ACTIVE)
                        .build())
                .unreadCount(0L)
                .canSendMessage(true)
                .lastMessageAt(Instant.parse("2026-12-04T13:00:00Z"))
                .createdAt(Instant.parse("2026-12-04T13:00:00Z"))
                .updatedAt(Instant.parse("2026-12-04T13:00:00Z"))
                .build();

        when(providerChatService.openProviderConversation(eq(2L), any(OpenProviderConversationRequest.class)))
                .thenReturn(createdResp);

        mvc.perform(post("/api/v1/provider/conversations")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + providerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"customerId\":5}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.message").value("Tạo cuộc trò chuyện với khách hàng thành công"))
                .andExpect(jsonPath("$.data.id").value(50))
                .andExpect(jsonPath("$.data.created").value(true))
                .andExpect(jsonPath("$.data.counterpart.accountType").value("CUSTOMER"))
                .andExpect(jsonPath("$.data.counterpart.displayName").value("Trần Thị Mai"));

        ConversationDetailResponse existingResp = ConversationDetailResponse.builder()
                .id(50L)
                .type(ConversationType.PROVIDER)
                .created(false)
                .unreadCount(3L)
                .canSendMessage(true)
                .build();
        when(providerChatService.openProviderConversation(eq(2L), any(OpenProviderConversationRequest.class)))
                .thenReturn(existingResp);

        mvc.perform(post("/api/provider/conversations")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + providerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"bookingId\":10}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.message").value("Lấy cuộc trò chuyện với khách hàng thành công"))
                .andExpect(jsonPath("$.data.created").value(false))
                .andExpect(jsonPath("$.data.unreadCount").value(3));
    }

    @Test
    @DisplayName("GET /api/v1/provider/conversations (& alias) - Chặn 401/403 và bind đúng keyword, unreadOnly, page, size")
    void shouldGetProviderConversationsAndEnforceRoles() throws Exception {
        mvc.perform(get("/api/v1/provider/conversations"))
                .andExpect(status().isUnauthorized());

        mvc.perform(get("/api/v1/provider/conversations")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + customerToken))
                .andExpect(status().isForbidden());

        ConversationSummaryResponse item = ConversationSummaryResponse.builder()
                .id(50L)
                .type(ConversationType.PROVIDER)
                .counterpart(ConversationCounterpartResponse.builder()
                        .accountId(5L)
                        .accountType(AccountType.CUSTOMER)
                        .displayName("Trần Thị Mai")
                        .phone("0933445566")
                        .build())
                .lastMessagePreview("Chị muốn hỏi thêm về lịch bảo dưỡng")
                .unreadCount(1L)
                .canSendMessage(true)
                .build();

        when(providerChatService.getProviderConversations(eq(2L), any(ConversationSearchFilter.class)))
                .thenReturn(new PageResponse<>(List.of(item), 0, 15, 1, 1));

        mvc.perform(get("/api/provider/conversations")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + providerToken)
                        .param("keyword", "093344")
                        .param("unreadOnly", "true")
                        .param("page", "0")
                        .param("size", "15"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.items[0].id").value(50))
                .andExpect(jsonPath("$.data.items[0].counterpart.phone").value("0933445566"))
                .andExpect(jsonPath("$.data.items[0].unreadCount").value(1));

        ArgumentCaptor<ConversationSearchFilter> filterCaptor = ArgumentCaptor.forClass(ConversationSearchFilter.class);
        verify(providerChatService).getProviderConversations(eq(2L), filterCaptor.capture());
        assertThat(filterCaptor.getValue().getKeyword()).isEqualTo("093344");
        assertThat(filterCaptor.getValue().getUnreadOnly()).isTrue();
        assertThat(filterCaptor.getValue().getPage()).isZero();
        assertThat(filterCaptor.getValue().getSize()).isEqualTo(15);
    }

    @Test
    @DisplayName("GET /api/v1/provider/conversations/{id} (& alias) - 200 OK đúng NCC, 403 khi IDOR/NCC bị khóa, 404 khi không thấy")
    void shouldGetProviderConversationDetailAndMapErrors() throws Exception {
        mvc.perform(get("/api/v1/provider/conversations/50"))
                .andExpect(status().isUnauthorized());

        mvc.perform(get("/api/v1/provider/conversations/50")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + customerToken))
                .andExpect(status().isForbidden());

        ConversationDetailResponse detail = ConversationDetailResponse.builder()
                .id(50L)
                .type(ConversationType.PROVIDER)
                .created(false)
                .unreadCount(0L)
                .canSendMessage(true)
                .build();
        when(providerChatService.getProviderConversationDetail(2L, 50L)).thenReturn(detail);

        mvc.perform(get("/api/provider/conversations/50")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + providerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.id").value(50));

        when(providerChatService.getProviderConversationDetail(2L, 77L))
                .thenThrow(new AccessDeniedException("Bạn không có quyền truy cập cuộc trò chuyện của nhà cung cấp khác."));
        mvc.perform(get("/api/v1/provider/conversations/77")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + providerToken))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ACCESS_DENIED"));

        when(providerChatService.getProviderConversationDetail(2L, 999L))
                .thenThrow(new ResourceNotFoundException("Không tìm thấy cuộc trò chuyện với ID: 999"));
        mvc.perform(get("/api/v1/provider/conversations/999")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + providerToken))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
    }

    @Test
    @DisplayName("GET /api/v1/provider/conversations/{id}/messages (& alias) - Chặn 401/403 và bind đúng beforeId, afterId, limit")
    void shouldGetProviderConversationMessagesAndEnforceRoles() throws Exception {
        mvc.perform(get("/api/v1/provider/conversations/50/messages"))
                .andExpect(status().isUnauthorized());

        mvc.perform(get("/api/v1/provider/conversations/50/messages")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + customerToken))
                .andExpect(status().isForbidden());

        mvc.perform(get("/api/v1/provider/conversations/50/messages")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(status().isForbidden());

        MessageResponse msg = MessageResponse.builder()
                .id(201L)
                .conversationId(50L)
                .senderId(5L)
                .senderType(AccountType.CUSTOMER)
                .senderDisplayName("Trần Thị Mai")
                .bookingId(10L)
                .bookingCode("BK-202612-010")
                .body("Anh đến sớm giúp em 15 phút nhé")
                .createdAt(Instant.parse("2026-12-04T13:10:00Z"))
                .build();

        MessagePageResponse page = MessagePageResponse.builder()
                .conversationId(50L)
                .complaintId(null)
                .canSendMessage(true)
                .hasMore(true)
                .nextBeforeId(201L)
                .lastMessageId(201L)
                .items(List.of(msg))
                .build();

        when(providerChatService.getProviderMessages(2L, 50L, 250L, null, 25)).thenReturn(page);

        mvc.perform(get("/api/provider/conversations/50/messages")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + providerToken)
                        .param("beforeId", "250")
                        .param("limit", "25"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.conversationId").value(50))
                .andExpect(jsonPath("$.data.hasMore").value(true))
                .andExpect(jsonPath("$.data.nextBeforeId").value(201))
                .andExpect(jsonPath("$.data.items[0].bookingCode").value("BK-202612-010"));
    }

    @Test
    @DisplayName("POST /api/v1/provider/conversations/{id}/messages (& alias) - 401/403, 400 validation body rỗng, 201 Created không cần CSRF")
    void shouldSendProviderConversationMessageAndValidateBody() throws Exception {
        mvc.perform(post("/api/v1/provider/conversations/50/messages")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"body\":\"Xin chào\"}"))
                .andExpect(status().isUnauthorized());

        mvc.perform(post("/api/v1/provider/conversations/50/messages")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + customerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"body\":\"Xin chào\"}"))
                .andExpect(status().isForbidden());

        // Validation: body rỗng -> 400 VALIDATION_ERROR
        mvc.perform(post("/api/v1/provider/conversations/50/messages")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + providerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"body\":\"   \"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.fieldErrors.body").exists());

        MessageResponse sent = MessageResponse.builder()
                .id(301L)
                .conversationId(50L)
                .senderId(2L)
                .senderType(AccountType.PROVIDER)
                .senderDisplayName("Trung Tâm Điện Lạnh Bách Khoa")
                .bookingId(10L)
                .bookingCode("BK-202612-010")
                .body("Dạ vâng chị, em chuẩn bị xuất phát ạ!")
                .createdAt(Instant.parse("2026-12-04T13:15:00Z"))
                .build();

        when(providerChatService.sendProviderMessage(eq(2L), eq(50L), any(SendMessageRequest.class)))
                .thenReturn(sent);

        mvc.perform(post("/api/provider/conversations/50/messages")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + providerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"body\":\"Dạ vâng chị, em chuẩn bị xuất phát ạ!\",\"bookingId\":10}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.message").value("Gửi tin nhắn thành công"))
                .andExpect(jsonPath("$.data.id").value(301))
                .andExpect(jsonPath("$.data.senderType").value("PROVIDER"))
                .andExpect(jsonPath("$.data.bookingCode").value("BK-202612-010"));
    }

    @Test
    @DisplayName("POST /api/v1/provider/conversations/{id}/read (& alias) - 401/403 và 200 OK trả markedCount không cần CSRF")
    void shouldMarkProviderConversationReadWithoutCsrf() throws Exception {
        mvc.perform(post("/api/v1/provider/conversations/50/read").with(csrf()))
                .andExpect(status().isUnauthorized());

        mvc.perform(post("/api/v1/provider/conversations/50/read")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + customerToken))
                .andExpect(status().isForbidden());

        MarkConversationReadResponse readResp = MarkConversationReadResponse.builder()
                .conversationId(50L)
                .markedCount(4)
                .readAt(Instant.parse("2026-12-04T13:20:00Z"))
                .build();

        when(providerChatService.markProviderConversationRead(2L, 50L)).thenReturn(readResp);

        mvc.perform(post("/api/provider/conversations/50/read")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + providerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.conversationId").value(50))
                .andExpect(jsonPath("$.data.markedCount").value(4));
    }
}
