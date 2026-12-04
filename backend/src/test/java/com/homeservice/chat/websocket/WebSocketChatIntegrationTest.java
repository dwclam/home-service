package com.homeservice.chat.websocket;

import com.homeservice.account.entity.Account;
import com.homeservice.account.enums.AccountStatus;
import com.homeservice.account.enums.AccountType;
import com.homeservice.account.repository.AccountRepository;
import com.homeservice.auth.entity.EmailIdentity;
import com.homeservice.auth.repository.EmailIdentityRepository;
import com.homeservice.auth.service.JwtTokenService;
import com.homeservice.booking.entity.Booking;
import com.homeservice.booking.enums.BookingStatus;
import com.homeservice.booking.enums.SettlementStatus;
import com.homeservice.booking.repository.BookingRepository;
import com.homeservice.catalog.entity.Category;
import com.homeservice.catalog.entity.ServiceOffering;
import com.homeservice.catalog.enums.ServiceStatus;
import com.homeservice.catalog.repository.CategoryRepository;
import com.homeservice.catalog.repository.ServiceOfferingRepository;
import com.homeservice.chat.dto.request.OpenCustomerConversationRequest;
import com.homeservice.chat.dto.request.SendMessageRequest;
import com.homeservice.chat.dto.response.ConversationDetailResponse;
import com.homeservice.chat.entity.Conversation;
import com.homeservice.chat.entity.Message;
import com.homeservice.chat.repository.ConversationRepository;
import com.homeservice.chat.repository.MessageRepository;
import com.homeservice.chat.service.ProviderChatService;
import com.homeservice.provider.entity.ProviderApplication;
import com.homeservice.provider.entity.ProviderProfile;
import com.homeservice.provider.enums.ProviderApplicationStatus;
import com.homeservice.provider.repository.ProviderApplicationRepository;
import com.homeservice.provider.repository.ProviderProfileRepository;
import com.homeservice.support.dto.request.AdminAssignComplaintRequest;
import com.homeservice.support.dto.request.CreateComplaintRequest;
import com.homeservice.support.dto.response.CustomerComplaintDetailResponse;
import com.homeservice.support.enums.ComplaintCategory;
import com.homeservice.support.service.ComplaintService;
import com.homeservice.support.service.SupportChatService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.messaging.converter.SimpleMessageConverter;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompFrameHandler;
import org.springframework.messaging.simp.stomp.StompHeaders;
import org.springframework.messaging.simp.stomp.StompSession;
import org.springframework.messaging.simp.stomp.StompSessionHandlerAdapter;
import org.springframework.messaging.simp.user.SimpUser;
import org.springframework.messaging.simp.user.SimpUserRegistry;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.web.socket.WebSocketHttpHeaders;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.messaging.WebSocketStompClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.lang.reflect.Type;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertThrows;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("test")
@DisplayName("UC 13 - Kiểm thử tích hợp WebSocket/STOMP Realtime dùng chung PROVIDER & SUPPORT")
class WebSocketChatIntegrationTest {

    private static final String ALLOWED_ORIGIN = "http://localhost:5173";

    @LocalServerPort
    private int port;

    @Autowired
    private JwtTokenService jwtTokenService;

    @Autowired
    private ProviderChatService providerChatService;

    @Autowired
    private ComplaintService complaintService;

    @Autowired
    private SupportChatService supportChatService;

    @Autowired
    private SimpUserRegistry simpUserRegistry;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private AccountRepository accountRepository;

    @Autowired
    private EmailIdentityRepository emailIdentityRepository;

    @Autowired
    private ProviderApplicationRepository providerApplicationRepository;

    @Autowired
    private ProviderProfileRepository providerProfileRepository;

    @Autowired
    private CategoryRepository categoryRepository;

    @Autowired
    private ServiceOfferingRepository serviceOfferingRepository;

    @Autowired
    private BookingRepository bookingRepository;

    @Autowired
    private ConversationRepository conversationRepository;

    @Autowired
    private MessageRepository messageRepository;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    private final List<StompSession> openSessions = new ArrayList<>();
    private final List<WebSocketStompClient> clients = new ArrayList<>();

    private Account customerA;
    private Account admin1;
    private Account suspendedCustomer;
    private ProviderProfile provider1;
    private Booking bookingOfAWithProv1;

    @BeforeEach
    void setUp() {
        jdbcTemplate.execute("DELETE FROM admin_audit_logs");
        jdbcTemplate.execute("DELETE FROM messages");
        jdbcTemplate.execute("DELETE FROM conversations");
        jdbcTemplate.execute("DELETE FROM complaints");
        jdbcTemplate.execute("DELETE FROM booking_status_history");
        jdbcTemplate.execute("DELETE FROM payment_transactions");
        jdbcTemplate.execute("DELETE FROM bookings");

        customerA = createAccount("ws.custA." + UUID.randomUUID() + "@nestify.vn", AccountType.CUSTOMER, "Trần Thị Mai", AccountStatus.ACTIVE);
        admin1 = createAccount("ws.admin1." + UUID.randomUUID() + "@nestify.vn", AccountType.ADMIN, "Admin Hỗ Trợ", AccountStatus.ACTIVE);
        suspendedCustomer = createAccount("ws.susp." + UUID.randomUUID() + "@nestify.vn", AccountType.CUSTOMER, "Tài Khoản Khóa", AccountStatus.SUSPENDED);
        provider1 = createProvider("ws.prov1." + UUID.randomUUID() + "@nestify.vn", "Điện Lạnh Bách Khoa");

        Category category = new Category();
        category.setName("Điện Lạnh WS");
        category.setSlug("dien-lanh-ws-" + UUID.randomUUID());
        category.setIsActive(true);
        category = categoryRepository.save(category);

        ServiceOffering svc = createService(provider1, category, "Bảo dưỡng điều hòa");
        bookingOfAWithProv1 = createBooking("BK-WS-" + UUID.randomUUID().toString().substring(0, 6), customerA, provider1, svc);
    }

    @AfterEach
    void tearDown() {
        for (StompSession session : openSessions) {
            try {
                if (session.isConnected()) {
                    session.disconnect();
                }
            } catch (Exception ignored) {
            }
        }
        openSessions.clear();
        for (WebSocketStompClient client : clients) {
            try {
                client.stop();
            } catch (Exception ignored) {
            }
        }
        clients.clear();
    }

    @Test
    @DisplayName("WS Test 1: Chat PROVIDER (UC 13) - Khách gửi tin và đánh dấu đã đọc đẩy realtime tới cả Khách & NCC qua /ws")
    void shouldPushProviderMessageAndReadReceiptOverLiveWebSocket() throws Exception {
        BlockingQueue<String> customerMsgQueue = new LinkedBlockingQueue<>();
        BlockingQueue<String> providerMsgQueue = new LinkedBlockingQueue<>();
        BlockingQueue<String> customerReadQueue = new LinkedBlockingQueue<>();
        BlockingQueue<String> providerReadQueue = new LinkedBlockingQueue<>();

        StompSession customerSession = connectAuthenticated(customerA);
        StompSession providerSession = connectAuthenticated(provider1.getAccount());

        subscribeString(customerSession, StompJwtAuthChannelInterceptor.USER_MESSAGES_QUEUE, customerMsgQueue);
        subscribeString(customerSession, StompJwtAuthChannelInterceptor.USER_READ_RECEIPTS_QUEUE, customerReadQueue);
        subscribeString(providerSession, StompJwtAuthChannelInterceptor.USER_MESSAGES_QUEUE, providerMsgQueue);
        subscribeString(providerSession, StompJwtAuthChannelInterceptor.USER_READ_RECEIPTS_QUEUE, providerReadQueue);

        awaitUserSubscriptions(customerA.getId(), 2);
        awaitUserSubscriptions(provider1.getAccountId(), 2);

        // 1. Mở hội thoại & Khách gửi tin nhắn đính kèm booking
        ConversationDetailResponse conv = providerChatService.openCustomerConversation(
                customerA.getId(),
                OpenCustomerConversationRequest.builder()
                        .providerId(provider1.getAccountId())
                        .bookingId(bookingOfAWithProv1.getId())
                        .build()
        );

        providerChatService.sendCustomerMessage(
                customerA.getId(),
                conv.getId(),
                SendMessageRequest.builder()
                        .body("Sáng mai 9h anh mang thang qua giúp em nhé!")
                        .bookingId(bookingOfAWithProv1.getId())
                        .build()
        );

        // 2. Xác nhận CẢ Nhà cung cấp và Khách hàng đều nhận được JSON sự kiện MESSAGE_CREATED realtime
        String providerRaw = providerMsgQueue.poll(5, TimeUnit.SECONDS);
        String customerRaw = customerMsgQueue.poll(5, TimeUnit.SECONDS);
        assertThat(providerRaw).as("NCC phải nhận tin nhắn mới realtime").isNotNull();
        assertThat(customerRaw).as("Khách hàng (đồng bộ đa tab) phải nhận tin nhắn mới realtime").isNotNull();

        JsonNode provJson = objectMapper.readTree(providerRaw);
        assertThat(provJson.path("eventType").asText()).isEqualTo("MESSAGE_CREATED");
        assertThat(provJson.path("conversationType").asText()).isEqualTo("PROVIDER");
        assertThat(provJson.path("conversationId").asLong()).isEqualTo(conv.getId());
        assertThat(provJson.path("complaintId").isNull()).isTrue();
        assertThat(provJson.path("message").path("body").asText())
                .isEqualTo("Sáng mai 9h anh mang thang qua giúp em nhé!");
        assertThat(provJson.path("message").path("senderId").asLong()).isEqualTo(customerA.getId());
        assertThat(provJson.path("message").path("senderType").asText()).isEqualTo("CUSTOMER");
        assertThat(provJson.path("message").path("bookingId").asLong()).isEqualTo(bookingOfAWithProv1.getId());
        assertThat(provJson.path("message").path("bookingCode").asText()).isEqualTo(bookingOfAWithProv1.getBookingCode());

        // 3. NCC đánh dấu đã đọc tin nhắn vừa rồi của Khách (UC 24 API #12) -> đẩy MESSAGES_READ (readerType = PROVIDER) tới cả hai phía
        providerChatService.markProviderConversationRead(provider1.getAccountId(), conv.getId());

        String custSawProvReadRaw = customerReadQueue.poll(5, TimeUnit.SECONDS);
        String provTabSyncReadRaw = providerReadQueue.poll(5, TimeUnit.SECONDS);
        assertThat(custSawProvReadRaw).as("Khách hàng phải nhận read-receipt 'Đã xem' từ NCC realtime").isNotNull();
        assertThat(provTabSyncReadRaw).as("NCC phải nhận read-receipt đồng bộ đa tab").isNotNull();

        JsonNode provReadJson = objectMapper.readTree(custSawProvReadRaw);
        assertThat(provReadJson.path("eventType").asText()).isEqualTo("MESSAGES_READ");
        assertThat(provReadJson.path("conversationType").asText()).isEqualTo("PROVIDER");
        assertThat(provReadJson.path("conversationId").asLong()).isEqualTo(conv.getId());
        assertThat(provReadJson.path("readerAccountId").asLong()).isEqualTo(provider1.getAccountId());
        assertThat(provReadJson.path("readerType").asText()).isEqualTo("PROVIDER");
        assertThat(provReadJson.path("markedCount").asInt()).isEqualTo(1);

        // 4. NCC gửi tin nhắn phản hồi thật qua sendProviderMessage (UC 24 API #11) -> đẩy MESSAGE_CREATED tới cả Khách & NCC
        providerChatService.sendProviderMessage(
                provider1.getAccountId(),
                conv.getId(),
                SendMessageRequest.builder()
                        .body("Ok em, sáng mai 9h anh có mặt đúng giờ!")
                        .bookingId(bookingOfAWithProv1.getId())
                        .build()
        );

        String custRecvProvMsgRaw = customerMsgQueue.poll(5, TimeUnit.SECONDS);
        String provEchoMsgRaw = providerMsgQueue.poll(5, TimeUnit.SECONDS);
        assertThat(custRecvProvMsgRaw).as("Khách hàng phải nhận tin phản hồi từ NCC realtime").isNotNull();
        assertThat(provEchoMsgRaw).as("NCC phải nhận tin nhắn của mình đồng bộ đa tab").isNotNull();

        JsonNode custRecvProvJson = objectMapper.readTree(custRecvProvMsgRaw);
        assertThat(custRecvProvJson.path("eventType").asText()).isEqualTo("MESSAGE_CREATED");
        assertThat(custRecvProvJson.path("conversationType").asText()).isEqualTo("PROVIDER");
        assertThat(custRecvProvJson.path("message").path("senderId").asLong()).isEqualTo(provider1.getAccountId());
        assertThat(custRecvProvJson.path("message").path("senderType").asText()).isEqualTo("PROVIDER");
        assertThat(custRecvProvJson.path("message").path("bookingCode").asText()).isEqualTo(bookingOfAWithProv1.getBookingCode());
        assertThat(custRecvProvJson.path("message").path("body").asText()).isEqualTo("Ok em, sáng mai 9h anh có mặt đúng giờ!");

        // 5. Khách đánh dấu đã đọc tin phản hồi của NCC (UC 13 API #6) -> đẩy MESSAGES_READ (readerType = CUSTOMER) tới cả hai phía
        providerChatService.markCustomerConversationRead(customerA.getId(), conv.getId());

        String providerReceiptRaw = providerReadQueue.poll(5, TimeUnit.SECONDS);
        String customerReceiptRaw = customerReadQueue.poll(5, TimeUnit.SECONDS);
        assertThat(providerReceiptRaw).as("NCC phải nhận sự kiện read-receipt realtime").isNotNull();
        assertThat(customerReceiptRaw).as("Khách hàng phải nhận sự kiện read-receipt đồng bộ đa tab").isNotNull();

        JsonNode receiptJson = objectMapper.readTree(providerReceiptRaw);
        assertThat(receiptJson.path("eventType").asText()).isEqualTo("MESSAGES_READ");
        assertThat(receiptJson.path("conversationType").asText()).isEqualTo("PROVIDER");
        assertThat(receiptJson.path("conversationId").asLong()).isEqualTo(conv.getId());
        assertThat(receiptJson.path("readerAccountId").asLong()).isEqualTo(customerA.getId());
        assertThat(receiptJson.path("readerType").asText()).isEqualTo("CUSTOMER");
        assertThat(receiptJson.path("markedCount").asInt()).isEqualTo(1);
        assertThat(receiptJson.path("readAt").asText()).isNotBlank();
    }

    @Test
    @DisplayName("WS Test 2: Chat SUPPORT (UC 33/39) - Dùng chung kết nối /ws đẩy tin nhắn hai chiều Khách <-> Admin phụ trách")
    void shouldPushSupportChatMessagesBidirectionallyOverSharedWebSocket() throws Exception {
        BlockingQueue<String> customerMsgQueue = new LinkedBlockingQueue<>();
        BlockingQueue<String> adminMsgQueue = new LinkedBlockingQueue<>();

        StompSession customerSession = connectAuthenticated(customerA);
        StompSession adminSession = connectAuthenticated(admin1);

        subscribeString(customerSession, StompJwtAuthChannelInterceptor.USER_MESSAGES_QUEUE, customerMsgQueue);
        subscribeString(adminSession, StompJwtAuthChannelInterceptor.USER_MESSAGES_QUEUE, adminMsgQueue);

        awaitUserSubscriptions(customerA.getId(), 1);
        awaitUserSubscriptions(admin1.getId(), 1);

        // Khách tạo khiếu nại & Admin 1 tiếp nhận (OPEN -> IN_REVIEW)
        CustomerComplaintDetailResponse complaint = complaintService.createComplaintByCustomer(
                customerA.getId(),
                CreateComplaintRequest.builder()
                        .bookingId(bookingOfAWithProv1.getId())
                        .category(ComplaintCategory.SERVICE)
                        .subject("Thợ đến trễ giờ hẹn")
                        .description("Cần bộ phận CSKH kiểm tra lại lịch hẹn giúp tôi.")
                        .build()
        );
        complaintService.assignComplaintByAdmin(admin1.getId(), complaint.getId(), new AdminAssignComplaintRequest());

        // 1. Khách gửi tin hỗ trợ -> Admin phụ trách nhận realtime với conversationType = SUPPORT & complaintId
        supportChatService.sendCustomerMessage(
                customerA.getId(),
                complaint.getId(),
                SendMessageRequest.builder().body("Admin kiểm tra giúp em với ạ").build()
        );

        String adminReceived = adminMsgQueue.poll(5, TimeUnit.SECONDS);
        assertThat(adminReceived).as("Admin phụ trách phải nhận tin hỗ trợ realtime").isNotNull();
        JsonNode adminJson = objectMapper.readTree(adminReceived);
        assertThat(adminJson.path("eventType").asText()).isEqualTo("MESSAGE_CREATED");
        assertThat(adminJson.path("conversationType").asText()).isEqualTo("SUPPORT");
        assertThat(adminJson.path("complaintId").asLong()).isEqualTo(complaint.getId());
        assertThat(adminJson.path("message").path("senderType").asText()).isEqualTo("CUSTOMER");
        assertThat(adminJson.path("message").path("body").asText()).isEqualTo("Admin kiểm tra giúp em với ạ");

        // Xả tin đồng bộ của chính khách
        customerMsgQueue.poll(5, TimeUnit.SECONDS);

        // 2. Admin phản hồi -> Khách hàng nhận realtime ngay lập tức
        supportChatService.sendAdminMessage(
                admin1.getId(),
                complaint.getId(),
                SendMessageRequest.builder().body("Nestify đã tiếp nhận và đang liên hệ NCC chị nhé.").build()
        );

        String customerReceived = customerMsgQueue.poll(5, TimeUnit.SECONDS);
        assertThat(customerReceived).as("Khách hàng phải nhận phản hồi từ Admin realtime").isNotNull();
        JsonNode custJson = objectMapper.readTree(customerReceived);
        assertThat(custJson.path("conversationType").asText()).isEqualTo("SUPPORT");
        assertThat(custJson.path("complaintId").asLong()).isEqualTo(complaint.getId());
        assertThat(custJson.path("message").path("senderId").asLong()).isEqualTo(admin1.getId());
        assertThat(custJson.path("message").path("senderType").asText()).isEqualTo("ADMIN");
        assertThat(custJson.path("message").path("body").asText())
                .isEqualTo("Nestify đã tiếp nhận và đang liên hệ NCC chị nhé.");
    }

    @Test
    @DisplayName("WS Test 3: Bảo mật /ws - Chặn thiếu JWT, tài khoản SUSPENDED, Origin lạ và lệnh SUBSCRIBE/SEND trái phép")
    void shouldRejectUnauthorizedConnectionsBadOriginAndDisallowedFrames() throws Exception {
        // 1. Origin lạ không thuộc allowed-origins -> bị chặn ngay bước HTTP handshake
        WebSocketHttpHeaders badOriginHeaders = new WebSocketHttpHeaders();
        badOriginHeaders.add("Origin", "http://evil.example.com");
        StompHeaders validConnectHeaders = new StompHeaders();
        validConnectHeaders.add("Authorization", "Bearer " + jwtTokenService.issueAccess(customerA).getTokenValue());
        assertThrows(ExecutionException.class, () -> connectRaw(badOriginHeaders, validConnectHeaders, new StompSessionHandlerAdapter() {}));

        // 2. Thiếu Authorization header tại STOMP CONNECT -> bị từ chối
        WebSocketHttpHeaders okOriginHeaders = new WebSocketHttpHeaders();
        okOriginHeaders.add("Origin", ALLOWED_ORIGIN);
        assertThrows(ExecutionException.class, () -> connectRaw(okOriginHeaders, new StompHeaders(), new StompSessionHandlerAdapter() {}));

        // 3. Tài khoản bị SUSPENDED dùng JWT -> bị từ chối tại STOMP CONNECT
        StompHeaders suspendedConnectHeaders = new StompHeaders();
        suspendedConnectHeaders.add("Authorization", "Bearer " + jwtTokenService.issueAccess(suspendedCustomer).getTokenValue());
        assertThrows(ExecutionException.class, () -> connectRaw(okOriginHeaders, suspendedConnectHeaders, new StompSessionHandlerAdapter() {}));

        // 4. Client hợp lệ nhưng cố SUBSCRIBE kênh người khác -> server gửi STOMP ERROR frame
        CompletableFuture<String> errorFrameFuture = new CompletableFuture<>();
        StompSessionHandlerAdapter errorCaptureHandler = new StompSessionHandlerAdapter() {
            @Override
            public void handleException(StompSession session, StompCommand command, StompHeaders headers, byte[] payload, Throwable exception) {
                errorFrameFuture.complete("EXCEPTION:" + exception.getMessage());
            }

            @Override
            public void handleTransportError(StompSession session, Throwable exception) {
                errorFrameFuture.complete("TRANSPORT:" + exception.getMessage());
            }
        };
        StompSession session = connectRaw(okOriginHeaders, validConnectHeaders, errorCaptureHandler);
        session.subscribe("/user/" + provider1.getAccountId() + "/queue/messages", new StompFrameHandler() {
            @Override
            public Type getPayloadType(StompHeaders headers) {
                return String.class;
            }

            @Override
            public void handleFrame(StompHeaders headers, Object payload) {
            }
        });

        String errorSignal = errorFrameFuture.get(5, TimeUnit.SECONDS);
        assertThat(errorSignal).isNotBlank();
    }

    private StompSession connectAuthenticated(Account account) throws Exception {
        WebSocketHttpHeaders httpHeaders = new WebSocketHttpHeaders();
        httpHeaders.add("Origin", ALLOWED_ORIGIN);
        StompHeaders connectHeaders = new StompHeaders();
        connectHeaders.add("Authorization", "Bearer " + jwtTokenService.issueAccess(account).getTokenValue());
        return connectRaw(httpHeaders, connectHeaders, new StompSessionHandlerAdapter() {
            @Override
            public void handleException(StompSession session, StompCommand command, StompHeaders headers, byte[] payload, Throwable exception) {
                throw new RuntimeException("STOMP frame exception for account " + account.getId(), exception);
            }
        });
    }

    private StompSession connectRaw(
            WebSocketHttpHeaders httpHeaders,
            StompHeaders connectHeaders,
            StompSessionHandlerAdapter handler
    ) throws Exception {
        WebSocketStompClient stompClient = new WebSocketStompClient(new StandardWebSocketClient());
        stompClient.setMessageConverter(new SimpleMessageConverter());
        clients.add(stompClient);

        String url = "ws://localhost:" + port + "/ws";
        StompSession session = stompClient.connectAsync(url, httpHeaders, connectHeaders, handler)
                .get(5, TimeUnit.SECONDS);
        openSessions.add(session);
        return session;
    }

    private void subscribeString(StompSession session, String destination, BlockingQueue<String> queue) {
        session.subscribe(destination, new StompFrameHandler() {
            @Override
            public Type getPayloadType(StompHeaders headers) {
                return byte[].class;
            }

            @Override
            public void handleFrame(StompHeaders headers, Object payload) {
                if (payload instanceof byte[] bytes) {
                    queue.offer(new String(bytes, StandardCharsets.UTF_8));
                } else if (payload != null) {
                    queue.offer(String.valueOf(payload));
                }
            }
        });
    }

    private void awaitUserSubscriptions(Long accountId, int expectedSubscriptions) throws InterruptedException {
        String userName = String.valueOf(accountId);
        long deadline = System.currentTimeMillis() + 5_000L;
        while (System.currentTimeMillis() < deadline) {
            SimpUser user = simpUserRegistry.getUser(userName);
            if (user != null) {
                int count = user.getSessions().stream()
                        .mapToInt(s -> s.getSubscriptions().size())
                        .sum();
                if (count >= expectedSubscriptions) {
                    return;
                }
            }
            Thread.sleep(25);
        }
        throw new AssertionError("Hết thời gian chờ user " + userName + " đăng ký đủ " + expectedSubscriptions + " kênh STOMP.");
    }

    private Account createAccount(String email, AccountType type, String displayName, AccountStatus status) {
        EmailIdentity identity = emailIdentityRepository.save(new EmailIdentity(email, type));
        Account account = new Account();
        account.setEmail(email);
        account.setEmailIdentity(identity);
        account.setAccountType(type);
        account.setStatus(status);
        account.setPasswordHash("{noop}Password123!");
        account.setDisplayName(displayName);
        account.setPhone("09" + String.format("%08d", Math.abs(email.hashCode() % 100000000)));
        account.setEmailVerifiedAt(Instant.now());
        account.setMustChangePassword(false);
        if (status == AccountStatus.SUSPENDED) {
            account.setSuspendedAt(Instant.now());
            account.setSuspensionReason("Tạm khóa phục vụ kiểm thử WebSocket");
        }
        return accountRepository.saveAndFlush(account);
    }

    private ProviderProfile createProvider(String email, String businessName) {
        Account acc = createAccount(email, AccountType.PROVIDER, businessName, AccountStatus.ACTIVE);
        ProviderApplication app = new ProviderApplication();
        app.setEmail(email);
        app.setApplicantName(businessName);
        app.setPhone(acc.getPhone());
        app.setBusinessName(businessName);
        app.setCity("Hà Nội");
        app.setDescription("Dịch vụ chuyên nghiệp");
        app.setDocumentUrl("https://example.com/cert.pdf");
        app.setStatus(ProviderApplicationStatus.APPROVED);
        app = providerApplicationRepository.saveAndFlush(app);

        ProviderProfile profile = new ProviderProfile();
        profile.setAccount(acc);
        profile.setApplication(app);
        profile.setBusinessName(businessName);
        profile.setCity("Hà Nội");
        profile.setIsVisible(true);
        return providerProfileRepository.saveAndFlush(profile);
    }

    private ServiceOffering createService(ProviderProfile provider, Category category, String title) {
        ServiceOffering svc = new ServiceOffering();
        svc.setProvider(provider);
        svc.setCategory(category);
        svc.setTitle(title);
        svc.setDescription("Mô tả dịch vụ");
        svc.setStatus(ServiceStatus.PUBLISHED);
        svc.setBasePriceVnd(250000L);
        svc.setDurationMinutes(60);
        return serviceOfferingRepository.saveAndFlush(svc);
    }

    private Booking createBooking(String code, Account customer, ProviderProfile provider, ServiceOffering service) {
        Instant startsAt = Instant.now().plus(2, ChronoUnit.DAYS).truncatedTo(ChronoUnit.SECONDS);
        Booking b = new Booking();
        b.setBookingCode(code);
        b.setClientRequestKey(UUID.randomUUID());
        b.setCustomer(customer);
        b.setProvider(provider);
        b.setService(service);
        b.setServiceTitleSnapshot(service.getTitle());
        b.setDurationMinutesSnapshot(service.getDurationMinutes());
        b.setRecipientName(customer.getDisplayName());
        b.setRecipientPhone(customer.getPhone());
        b.setAddressLine("Số 1 Đại Cồ Việt");
        b.setCity("Hà Nội");
        b.setStartsAt(startsAt);
        b.setEndsAt(startsAt.plus(1, ChronoUnit.HOURS));
        b.setRequestExpiresAt(Instant.now().plus(1, ChronoUnit.HOURS));
        b.setStatus(BookingStatus.CONFIRMED);
        b.setSettlementStatus(SettlementStatus.DRAFT);
        b.setTotalAmountVnd(250000L);
        b.setDepositPercent(30);
        b.setDepositAmountVnd(75000L);
        b.setBalanceAmountVnd(175000L);
        b.setPlatformFeePercent(20);
        b.setCancelCutoffMinutes(30);
        b.setEarlyRefundPercent(50);
        b.setLateRefundPercent(0);
        b.setProviderRefundPercent(100);
        b.setSystemRefundPercent(100);
        return bookingRepository.saveAndFlush(b);
    }
}
