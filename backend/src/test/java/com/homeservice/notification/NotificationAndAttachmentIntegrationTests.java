package com.homeservice.notification;

import com.homeservice.account.entity.Account;
import com.homeservice.account.enums.AccountStatus;
import com.homeservice.account.enums.AccountType;
import com.homeservice.account.repository.AccountRepository;
import com.homeservice.auth.entity.EmailIdentity;
import com.homeservice.auth.repository.EmailIdentityRepository;
import com.homeservice.auth.service.JwtTokenService;
import com.homeservice.chat.websocket.StompJwtAuthChannelInterceptor;
import com.homeservice.integration.storage.UploadedImageUrlValidator;
import com.homeservice.notification.enums.NotificationType;
import com.homeservice.notification.repository.NotificationRepository;
import com.homeservice.notification.service.NotificationService;
import com.homeservice.common.exception.BusinessException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class NotificationAndAttachmentIntegrationTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private AccountRepository accountRepository;

    @Autowired
    private EmailIdentityRepository emailIdentityRepository;

    @Autowired
    private NotificationRepository notificationRepository;

    @Autowired
    private NotificationService notificationService;

    @Autowired
    private JwtTokenService jwtTokenService;

    private Account customerA;
    private Account customerB;

    @BeforeEach
    void setUp() {
        notificationRepository.deleteAll();
        customerA = createActiveCustomer("notif-a-" + UUID.randomUUID() + "@test.local");
        customerB = createActiveCustomer("notif-b-" + UUID.randomUUID() + "@test.local");
    }

    @Test
    void notificationCenterFeedMarkReadAndOwnershipIsolation() throws Exception {
        var n1 = notificationService.notifyUser(
                customerA.getId(),
                NotificationType.BOOKING_ACCEPTED,
                "Nhà cung cấp đã nhận đơn",
                "Vui lòng đặt cọc 30% trong 15 phút.",
                "/customer/bookings/10#deposit",
                "BOOKING",
                10L
        );
        notificationService.notifyUser(
                customerA.getId(),
                NotificationType.COMPLAINT_REPLIED,
                "Hỗ trợ Nestify đã phản hồi",
                "Chúng tôi đã tiếp nhận thông tin của bạn.",
                "/customer/complaints/5",
                "COMPLAINT",
                5L
        );
        notificationService.notifyUser(
                customerB.getId(),
                NotificationType.REFUND_SETTLED,
                "Hoàn tiền thành công",
                "Hoàn tiền cho khách B",
                "/customer/payments",
                "REFUND",
                99L
        );

        String tokenA = "Bearer " + jwtTokenService.issueAccess(customerA).getTokenValue();
        String tokenB = "Bearer " + jwtTokenService.issueAccess(customerB).getTokenValue();

        // Customer A sees only their 2 notifications
        mockMvc.perform(get("/api/v1/notifications")
                        .header(HttpHeaders.AUTHORIZATION, tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.unreadCount").value(2))
                .andExpect(jsonPath("$.data.items.length()").value(2));

        // Customer B trying to mark Customer A's notification read does NOT mutate Customer A's row
        mockMvc.perform(post("/api/v1/notifications/{id}/read", n1.getId())
                        .header(HttpHeaders.AUTHORIZATION, tokenB))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.unreadCount").value(1));

        assertThat(notificationRepository.countByRecipientAccountIdAndReadAtIsNull(customerA.getId())).isEqualTo(2);

        // Customer A marks n1 read
        mockMvc.perform(post("/api/v1/notifications/{id}/read", n1.getId())
                        .header(HttpHeaders.AUTHORIZATION, tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.unreadCount").value(1));

        // Unread-only filter returns 1 item
        mockMvc.perform(get("/api/v1/notifications")
                        .param("unreadOnly", "true")
                        .header(HttpHeaders.AUTHORIZATION, tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items.length()").value(1));

        // Mark all read
        mockMvc.perform(post("/api/v1/notifications/read-all")
                        .header(HttpHeaders.AUTHORIZATION, tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.updatedCount").value(1))
                .andExpect(jsonPath("$.data.unreadCount").value(0));

        // Unauthenticated is rejected
        mockMvc.perform(get("/api/v1/notifications"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void authenticatedImageUploadAndUrlValidatorEnforceSecurity() throws Exception {
        String tokenA = "Bearer " + jwtTokenService.issueAccess(customerA).getTokenValue();

        // Valid minimal PNG header + bytes
        byte[] validPng = new byte[]{
                (byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A,
                0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52
        };
        MockMultipartFile pngFile = new MockMultipartFile("file", "ac-leak.png", "image/png", validPng);

        mockMvc.perform(multipart("/api/v1/uploads/images")
                        .file(pngFile)
                        .header(HttpHeaders.AUTHORIZATION, tokenA))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.url").value(org.hamcrest.Matchers.startsWith("/api/uploads/")))
                .andExpect(jsonPath("$.data.contentType").value("image/png"));

        // Invalid non-image payload rejected
        MockMultipartFile fakeFile = new MockMultipartFile("file", "script.png", "image/png", "not-an-image".getBytes());
        mockMvc.perform(multipart("/api/v1/uploads/images")
                        .file(fakeFile)
                        .header(HttpHeaders.AUTHORIZATION, tokenA))
                .andExpect(status().isBadRequest());

        // Validator accepts safe internal upload URLs and rejects external/XSS URLs
        String validUrl = "/api/v1/uploads/" + UUID.randomUUID() + ".jpg";
        assertThat(UploadedImageUrlValidator.normalizeOptional(validUrl)).startsWith("/api/uploads/");
        assertThatThrownBy(() -> UploadedImageUrlValidator.normalizeOptional("https://evil.example/a.png"))
                .isInstanceOf(BusinessException.class);
        assertThatThrownBy(() -> UploadedImageUrlValidator.normalizeOptional("javascript:alert(1)"))
                .isInstanceOf(BusinessException.class);
        assertThat(StompJwtAuthChannelInterceptor.USER_NOTIFICATIONS_QUEUE)
                .isEqualTo("/user/queue/notifications");
    }

    private Account createActiveCustomer(String email) {
        EmailIdentity identity = emailIdentityRepository.saveAndFlush(new EmailIdentity(email, AccountType.CUSTOMER));
        Account account = new Account();
        account.setEmail(email);
        account.setEmailIdentity(identity);
        account.setPasswordHash("test-hash");
        account.setDisplayName("Test Customer");
        account.setPhone("0901234567");
        account.setAccountType(AccountType.CUSTOMER);
        account.setStatus(AccountStatus.ACTIVE);
        account.setEmailVerifiedAt(Instant.now());
        account.setMustChangePassword(false);
        return accountRepository.saveAndFlush(account);
    }
}
