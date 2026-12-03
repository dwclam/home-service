package com.homeservice.chat.controller;

import com.homeservice.account.entity.Account;
import com.homeservice.account.enums.AccountStatus;
import com.homeservice.account.enums.AccountType;
import com.homeservice.auth.service.JwtTokenService;
import com.homeservice.chat.dto.request.ConversationSearchFilter;
import com.homeservice.chat.dto.request.OpenCustomerConversationRequest;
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
@DisplayName("UC 13 - Kiểm thử phân quyền, validation & routing CustomerConversationController")
class CustomerConversationControllerAuthTest {

    @Autowired
    private MockMvc mvc;

    @Autowired
    private JwtTokenService jwtTokens;

    @MockitoBean
    private ProviderChatService providerChatService;

    private String customerToken;
    private String providerToken;
    private String adminToken;

    @BeforeEach
    void setUp() {
        Account customer = new Account();
        customer.setId(5L);
        customer.setEmail("customer@nestify.vn");
        customer.setAccountType(AccountType.CUSTOMER);
        customer.setStatus(AccountStatus.ACTIVE);
        customerToken = jwtTokens.issueAccess(customer).getTokenValue();

        Account provider = new Account();
        provider.setId(2L);
        provider.setEmail("provider@nestify.vn");
        provider.setAccountType(AccountType.PROVIDER);
        provider.setStatus(AccountStatus.ACTIVE);
        providerToken = jwtTokens.issueAccess(provider).getTokenValue();

        Account admin = new Account();
        admin.setId(1L);
        admin.setEmail("admin@nestify.vn");
        admin.setAccountType(AccountType.ADMIN);
        admin.setStatus(AccountStatus.ACTIVE);
        adminToken = jwtTokens.issueAccess(admin).getTokenValue();
    }

    @Test
    @DisplayName("POST /api/v1/customer/conversations - 401 chưa đăng nhập, 403 khi PROVIDER/ADMIN gọi, 400 khi thiếu providerId")
    void shouldEnforceAuthAndValidationOnOpenCustomerConversation() throws Exception {
        mvc.perform(post("/api/v1/customer/conversations")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"providerId\":2}"))
                .andExpect(status().isUnauthorized());

        mvc.perform(post("/api/v1/customer/conversations")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + providerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"providerId\":2}"))
                .andExpect(status().isForbidden());

        mvc.perform(post("/api/v1/customer/conversations")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"providerId\":2}"))
                .andExpect(status().isForbidden());

        mvc.perform(post("/api/v1/customer/conversations")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + customerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.fieldErrors.providerId").exists());
    }

    @Test
    @DisplayName("POST /api/v1/customer/conversations - 200 OK khi CUSTOMER gọi (không cần CSRF, hỗ trợ cả route chính & alias)")
    void shouldOpenConversationForCustomerOnPrimaryAndAliasRoutes() throws Exception {
        ConversationDetailResponse detail = ConversationDetailResponse.builder()
                .id(50L)
                .type(ConversationType.PROVIDER)
                .created(true)
                .canSendMessage(true)
                .unreadCount(0L)
                .counterpart(ConversationCounterpartResponse.builder()
                        .accountId(2L)
                        .accountType(AccountType.PROVIDER)
                        .businessName("Trung Tâm Điện Lạnh Bách Khoa")
                        .build())
                .build();

        when(providerChatService.openCustomerConversation(eq(5L), any(OpenCustomerConversationRequest.class)))
                .thenReturn(detail);

        mvc.perform(post("/api/v1/customer/conversations")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + customerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"providerId\":2,\"bookingId\":10}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.id").value(50))
                .andExpect(jsonPath("$.data.created").value(true))
                .andExpect(jsonPath("$.data.counterpart.accountId").value(2));

        ArgumentCaptor<OpenCustomerConversationRequest> captor = ArgumentCaptor.forClass(OpenCustomerConversationRequest.class);
        verify(providerChatService).openCustomerConversation(eq(5L), captor.capture());
        assertThat(captor.getValue().getProviderId()).isEqualTo(2L);
        assertThat(captor.getValue().getBookingId()).isEqualTo(10L);

        // Route alias /api/customer/conversations
        mvc.perform(post("/api/customer/conversations")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + customerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"providerId\":2}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.id").value(50));
    }

    @Test
    @DisplayName("GET /api/v1/customer/conversations - Kiểm thử 401, 403 và 200 OK kèm binding filter keyword/unreadOnly/page/size")
    void shouldHandleGetCustomerConversationsEndpoint() throws Exception {
        mvc.perform(get("/api/v1/customer/conversations"))
                .andExpect(status().isUnauthorized());

        mvc.perform(get("/api/v1/customer/conversations")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + providerToken))
                .andExpect(status().isForbidden());

        ConversationSummaryResponse item = ConversationSummaryResponse.builder()
                .id(50L)
                .type(ConversationType.PROVIDER)
                .unreadCount(2L)
                .canSendMessage(true)
                .build();
        when(providerChatService.getCustomerConversations(eq(5L), any(ConversationSearchFilter.class)))
                .thenReturn(new PageResponse<>(List.of(item), 0, 10, 1, 1));

        mvc.perform(get("/api/v1/customer/conversations")
                        .param("keyword", "Bách Khoa")
                        .param("unreadOnly", "true")
                        .param("page", "0")
                        .param("size", "10")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + customerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.items[0].id").value(50))
                .andExpect(jsonPath("$.data.items[0].unreadCount").value(2));

        ArgumentCaptor<ConversationSearchFilter> filterCaptor = ArgumentCaptor.forClass(ConversationSearchFilter.class);
        verify(providerChatService).getCustomerConversations(eq(5L), filterCaptor.capture());
        assertThat(filterCaptor.getValue().getKeyword()).isEqualTo("Bách Khoa");
        assertThat(filterCaptor.getValue().getUnreadOnly()).isTrue();
        assertThat(filterCaptor.getValue().getSize()).isEqualTo(10);
    }

    @Test
    @DisplayName("GET /api/v1/customer/conversations/{id} - Kiểm thử 401, 403, 404 và 200 OK (route chính & alias)")
    void shouldHandleGetCustomerConversationDetailEndpoint() throws Exception {
        mvc.perform(get("/api/v1/customer/conversations/50"))
                .andExpect(status().isUnauthorized());

        mvc.perform(get("/api/v1/customer/conversations/50")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(status().isForbidden());

        ConversationDetailResponse detail = ConversationDetailResponse.builder()
                .id(50L)
                .type(ConversationType.PROVIDER)
                .canSendMessage(true)
                .unreadCount(1L)
                .build();
        when(providerChatService.getCustomerConversationDetail(5L, 50L)).thenReturn(detail);
        when(providerChatService.getCustomerConversationDetail(5L, 999L))
                .thenThrow(new ResourceNotFoundException("Không tìm thấy cuộc trò chuyện với ID: 999"));

        mvc.perform(get("/api/v1/customer/conversations/50")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + customerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.id").value(50))
                .andExpect(jsonPath("$.data.unreadCount").value(1));

        mvc.perform(get("/api/customer/conversations/50")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + customerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.id").value(50));

        mvc.perform(get("/api/v1/customer/conversations/999")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + customerToken))
                .andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("GET /api/v1/customer/conversations/{id}/messages - Kiểm thử 401, 403, 404 và 200 OK kèm beforeId/afterId/limit & route alias")
    void shouldHandleGetCustomerConversationMessagesEndpoint() throws Exception {
        mvc.perform(get("/api/v1/customer/conversations/50/messages"))
                .andExpect(status().isUnauthorized());

        mvc.perform(get("/api/v1/customer/conversations/50/messages")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + providerToken))
                .andExpect(status().isForbidden());

        MessageResponse msg = MessageResponse.builder()
                .id(701L)
                .conversationId(50L)
                .senderId(2L)
                .senderType(AccountType.PROVIDER)
                .senderDisplayName("Trung Tâm Điện Lạnh Bách Khoa")
                .bookingId(10L)
                .bookingCode("BK-202612-010")
                .body("Dạ em có mặt lúc 9h sáng mai ạ.")
                .build();
        MessagePageResponse page = MessagePageResponse.builder()
                .conversationId(50L)
                .complaintId(null)
                .canSendMessage(true)
                .hasMore(false)
                .lastMessageId(701L)
                .items(List.of(msg))
                .build();

        when(providerChatService.getCustomerMessages(5L, 50L, 710L, null, 20)).thenReturn(page);
        when(providerChatService.getCustomerMessages(5L, 50L, null, 700L, null)).thenReturn(page);
        when(providerChatService.getCustomerMessages(5L, 999L, null, null, null))
                .thenThrow(new ResourceNotFoundException("Không tìm thấy cuộc trò chuyện với ID: 999"));

        mvc.perform(get("/api/v1/customer/conversations/50/messages")
                        .param("beforeId", "710")
                        .param("limit", "20")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + customerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.items[0].id").value(701))
                .andExpect(jsonPath("$.data.items[0].bookingCode").value("BK-202612-010"))
                .andExpect(jsonPath("$.data.canSendMessage").value(true));

        mvc.perform(get("/api/customer/conversations/50/messages")
                        .param("afterId", "700")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + customerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.lastMessageId").value(701));

        mvc.perform(get("/api/v1/customer/conversations/999/messages")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + customerToken))
                .andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("POST /api/v1/customer/conversations/{id}/messages - Kiểm thử 401, 403, 400 VALIDATION_ERROR và 201 Created (route chính & alias)")
    void shouldHandleSendCustomerConversationMessageEndpoint() throws Exception {
        String validPayload = "{\"body\":\"Chào shop, bên mình còn lịch sáng mai không?\",\"bookingId\":10}";

        mvc.perform(post("/api/v1/customer/conversations/50/messages")
                        .with(csrf())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(validPayload))
                .andExpect(status().isUnauthorized());

        mvc.perform(post("/api/v1/customer/conversations/50/messages")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + providerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(validPayload))
                .andExpect(status().isForbidden());

        // Validation: body trống
        mvc.perform(post("/api/v1/customer/conversations/50/messages")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + customerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"body\":\"   \"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.fieldErrors.body").exists());

        // Validation: body > 2000 ký tự
        String tooLong = "x".repeat(2001);
        mvc.perform(post("/api/v1/customer/conversations/50/messages")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + customerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"body\":\"" + tooLong + "\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"))
                .andExpect(jsonPath("$.fieldErrors.body").exists());

        MessageResponse created = MessageResponse.builder()
                .id(705L)
                .conversationId(50L)
                .senderId(5L)
                .senderType(AccountType.CUSTOMER)
                .bookingId(10L)
                .bookingCode("BK-202612-010")
                .body("Chào shop, bên mình còn lịch sáng mai không?")
                .build();
        when(providerChatService.sendCustomerMessage(eq(5L), eq(50L), any(SendMessageRequest.class)))
                .thenReturn(created);

        mvc.perform(post("/api/v1/customer/conversations/50/messages")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + customerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(validPayload))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.id").value(705))
                .andExpect(jsonPath("$.data.bookingCode").value("BK-202612-010"));

        mvc.perform(post("/api/customer/conversations/50/messages")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + customerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(validPayload))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.id").value(705));
    }

    @Test
    @DisplayName("POST /api/v1/customer/conversations/{id}/read - Kiểm thử 401, 403 và 200 OK (route chính & alias)")
    void shouldHandleMarkCustomerConversationReadEndpoint() throws Exception {
        mvc.perform(post("/api/v1/customer/conversations/50/read").with(csrf()))
                .andExpect(status().isUnauthorized());

        mvc.perform(post("/api/v1/customer/conversations/50/read")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken))
                .andExpect(status().isForbidden());

        MarkConversationReadResponse readRes = MarkConversationReadResponse.builder()
                .conversationId(50L)
                .markedCount(2)
                .readAt(Instant.parse("2026-12-03T14:30:00Z"))
                .build();
        when(providerChatService.markCustomerConversationRead(5L, 50L)).thenReturn(readRes);

        mvc.perform(post("/api/v1/customer/conversations/50/read")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + customerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.conversationId").value(50))
                .andExpect(jsonPath("$.data.markedCount").value(2));

        mvc.perform(post("/api/customer/conversations/50/read")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + customerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.markedCount").value(2));
    }
}
