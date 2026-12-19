package com.homeservice.payment;

import com.homeservice.account.repository.AccountRepository;
import com.homeservice.admin.repository.AdminDashboardRepository;
import com.homeservice.audit.repository.AdminAuditLogRepository;
import com.homeservice.audit.service.AdminAuditLogService;
import com.homeservice.auth.service.JwtTokenService;
import com.homeservice.booking.repository.BookingRepository;
import com.homeservice.payment.enums.RefundFailureCode;
import com.homeservice.payment.enums.RefundStatus;
import com.homeservice.payment.repository.BookingRefundAccountRepository;
import com.homeservice.payment.repository.RefundRepository;
import com.homeservice.report.repository.ReportRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.context.jdbc.Sql;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.time.Instant;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.*;
import static org.hamcrest.Matchers.nullValue;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.doThrow;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@ActiveProfiles("test")
@SpringBootTest(properties = "spring.datasource.url=jdbc:h2:mem:pay09;MODE=PostgreSQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=10000")
@AutoConfigureMockMvc
@Sql("/pay09-refund-fixture.sql")
class RefundWorkflowIntegrationTests {
    private static final String ADMIN = "/api/v1/admin";
    private static final String REFUNDS = ADMIN + "/refunds/";
    private static final String CUSTOMER = "/api/v1/customer/bookings/";
    private static final String NUMBER = "0987654321";

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired AccountRepository accounts;
    @Autowired JwtTokenService tokens;
    @Autowired RefundRepository refunds;
    @Autowired BookingRefundAccountRepository bankAccounts;
    @Autowired BookingRepository bookings;
    @Autowired AdminAuditLogRepository audits;
    @Autowired AdminDashboardRepository dashboard;
    @Autowired ReportRepository reports;
    @Autowired JdbcTemplate jdbc;
    @Autowired PlatformTransactionManager transactionManager;
    @MockitoSpyBean AdminAuditLogService auditService;

    private String customer;
    private String admin;
    private jakarta.servlet.http.Cookie csrfCookie;
    private String csrfHeader;
    private String csrfToken;

    @BeforeEach
    void signIn() throws Exception {
        customer = bearer(1);
        admin = bearer(3);
        var response = mvc.perform(get("/api/auth/csrf")).andExpect(status().isOk()).andReturn().getResponse();
        csrfCookie = response.getCookie("XSRF-TOKEN");
        var payload = json.readTree(response.getContentAsByteArray());
        csrfHeader = payload.get("headerName").asString();
        csrfToken = payload.get("token").asString();
    }

    @ParameterizedTest
    @ValueSource(strings = {"customer", "provider", "duplicate"})
    void settlesExactObligationAndUpdatesHistoryDashboardAndReport(String source) throws Exception {
        int expectedAmount = source.equals("customer") ? 150_000 : 300_000;
        if (source.equals("duplicate")) {
            jdbc.update("update payment_transactions set allocation_status='RETURN_REQUIRED', refund_reason='DUPLICATE', refund_due_vnd=received_amount_vnd where id=10");
        } else {
            mvc.perform(post("/api/v1/" + source + "/bookings/10/cancel")
                            .header("Authorization", source.equals("customer") ? customer : bearer(5))
                            .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(Map.of("reason", "Hủy trước giờ hẹn", "version", 0))))
                    .andExpect(status().isOk());
        }
        history().andExpect(jsonPath("$.data.totalRefundDueVnd").value(expectedAmount))
                .andExpect(jsonPath("$.data.remainingRefundVnd").value(expectedAmount))
                .andExpect(jsonPath("$.data.canSubmitRefundBankAccount").value(true))
                .andExpect(jsonPath("$.data.refundBankAccount").value(nullValue()));
        conflict(write(createPath(10), Map.of()), "REFUND_BANK_ACCOUNT_MISSING");
        var submitted = data(submit(10, " 0987 654 321 ").andExpect(status().isOk()));
        assertThat(submitted.get("maskedAccountNumber").asString()).isEqualTo("******4321");
        assertThat(submitted.get("accountHolderName").asString()).isEqualTo("NGUYEN VAN DAT");
        assertThat(submitted.has("accountNumber")).isFalse();
        String encrypted = bankAccounts.findById(10L).orElseThrow().getAccountNumberEncrypted();
        assertThat(encrypted).startsWith("v1:").doesNotContain(NUMBER);

        pendingPayments().andExpect(jsonPath("$.data.totalElements").value(1))
                .andExpect(jsonPath("$.data.items[0].refundBankAccountSubmitted").value(true));
        adminGet(ADMIN + "/payments/10").andExpect(jsonPath("$.data.customerRefundBankAccount.accountNumber").value(NUMBER));
        adminGet(ADMIN + "/bookings/10")
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.data.customerRefundBankAccount.accountNumber").value(NUMBER))
                .andExpect(jsonPath("$.data.customerRefundBankAccount.maskedAccountNumber").value("******4321"))
                .andExpect(jsonPath("$.data.customerRefundBankAccount.accountHolderName").value("NGUYEN VAN DAT"));
        var pending = data(write(createPath(10), Map.of("note", "Đã đối chiếu " + NUMBER))
                .andExpect(status().isCreated()).andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.data.amountVnd").value(expectedAmount))
                .andExpect(jsonPath("$.data.status").value("PENDING")));
        long id = pending.get("id").asLong();
        assertThat(refunds.findById(id).orElseThrow().getBankAccountNumberEncryptedSnapshot()).isEqualTo(encrypted);
        adminGet("/api/admin/refunds/" + id).andExpect(jsonPath("$.data.accountNumberSnapshot").value(NUMBER));
        history().andExpect(jsonPath("$.data.hasPendingRefund").value(true))
                .andExpect(jsonPath("$.data.canSubmitRefundBankAccount").value(false));
        pendingPayments().andExpect(jsonPath("$.data.totalElements").value(1))
                .andExpect(jsonPath("$.data.items[0].hasPendingRefund").value(true));
        conflict(submit(10, "12345678"), "REFUND_IN_PROGRESS");
        conflict(mvc.perform(adminPost(createPath(10), bearer(4), Map.of())), "REFUND_IN_PROGRESS");

        write(REFUNDS + id + "/confirm-succeeded", Map.of("externalRefundId", " FT2634700001 ", "processingFeeVnd", 0))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("SUCCEEDED"))
                .andExpect(jsonPath("$.data.settledAmountVnd").value(expectedAmount))
                .andExpect(jsonPath("$.data.externalRefundId").value("FT2634700001"))
                .andExpect(jsonPath("$.data.auditLogs.length()").value(2));
        assertThat(bookings.findById(10L).orElseThrow().getRefundedVnd()).isEqualTo((long) expectedAmount);
        Instant from = Instant.now().minusSeconds(600), to = Instant.now().plusSeconds(600);
        assertThat(dashboard.sumRefunded(from, to)).isEqualTo((long) expectedAmount);
        assertThat(reports.searchMoney(from, to, "REFUND", 10, 0)).singleElement().satisfies(row -> {
            assertThat(row[0]).isEqualTo("REFUND");
            assertThat(((Number) row[4]).longValue()).isEqualTo(expectedAmount);
        });
        history().andExpect(jsonPath("$.data.totalRefundedVnd").value(expectedAmount))
                .andExpect(jsonPath("$.data.remainingRefundVnd").value(0))
                .andExpect(jsonPath("$.data.canSubmitRefundBankAccount").value(false))
                .andExpect(jsonPath("$.data.payments[0].refunds[0].externalRefundId").value("FT2634700001"))
                .andExpect(jsonPath("$.data.payments[0].refunds[0].maskedAccountNumberSnapshot").value("******4321"));
        pendingPayments().andExpect(jsonPath("$.data.totalElements").value(0));
        adminGet(ADMIN + "/payments?needsAttention=true").andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totalElements").value(0));
        conflict(write(createPath(10), Map.of()), "REFUND_NOT_REQUIRED");
        verifyAuditPrivacy();
    }

    @Test
    void failedTransferUnlocksCorrectionAndRetainsBothSnapshots() throws Exception {
        long first = open(10, "0000111122");
        String reason = "Ghi chu noi bo: App VCB bao sai ten chu TK ho so #99";
        write(REFUNDS + first + "/mark-failed", Map.of("failureCode", "HOLDER_NAME_MISMATCH", "reason", reason))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.failureReason").value(reason));
        var visible = data(history().andExpect(jsonPath("$.data.canSubmitRefundBankAccount").value(true))
                .andExpect(jsonPath("$.data.payments[0].refunds[0].failureReason")
                        .value(RefundFailureCode.HOLDER_NAME_MISMATCH.getCustomerMessage())));
        assertThat(visible.toString()).doesNotContain("ho so #99", "0000111122");
        submit(10, "8888999900").andExpect(status().isOk());
        long second = data(write(createPath(10), Map.of()).andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.maskedAccountNumberSnapshot").value("******9900"))).get("id").asLong();
        adminGet(REFUNDS + first).andExpect(jsonPath("$.data.maskedAccountNumberSnapshot").value("******1122"))
                .andExpect(jsonPath("$.data.status").value("FAILED"));
        confirm(second, "FT-RETRY").andExpect(status().isOk());
        verifyAuditPrivacy();
    }

    @Test
    void missingZeroOrUnresolvedObligationIsNotSubmittable() throws Exception {
        jdbc.update("update bookings set starts_at=dateadd('minute', 5, now()) where id=10");
        mvc.perform(post(CUSTOMER + "10/cancel").header("Authorization", customer)
                .contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"Hủy sát giờ\",\"version\":0}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.refundPercent").value(0));
        conflict(submit(10, NUMBER), "REFUND_NOT_REQUIRED");
        conflict(submit(20, NUMBER), "REFUND_NOT_REQUIRED");
        jdbc.update("update payment_transactions set allocation_status='UNRESOLVED', refund_due_vnd=null where id=10");
        conflict(submit(10, NUMBER), "REFUND_OBLIGATION_UNRESOLVED");
        history().andExpect(jsonPath("$.data.canSubmitRefundBankAccount").value(false));
        assertThat(bankAccounts.count()).isZero();
    }

    @Test
    void requiresVerifiedActiveBookingOwnerAndValidBankData() throws Exception {
        setDue(10);
        mvc.perform(bankRequest(10, NUMBER)).andExpect(status().isForbidden());
        mvc.perform(bankRequest(10, NUMBER).cookie(csrfCookie).header(csrfHeader, csrfToken))
                .andExpect(status().isUnauthorized());
        mvc.perform(bankRequest(10, NUMBER).header("Authorization", bearer(2))).andExpect(status().isForbidden());
        submit(10, "ab-123456").andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));
        mvc.perform(bankRequest(10, NUMBER).header("Authorization", customer).content(json.writeValueAsString(
                        Map.of("bankName", "MB 0987 654 321", "accountNumber", NUMBER, "accountHolderName", "NGUYEN VAN DAT"))))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));
        suspend(1);
        submit(10, NUMBER).andExpect(status().isForbidden());
        assertThat(bankAccounts.count()).isZero();
    }

    @Test
    void adminWritesRequireCsrfAndActiveAdminOnBothPrefixes() throws Exception {
        for (String prefix : new String[]{ADMIN, "/api/admin"}) {
            for (String path : new String[]{"/payments/10/refunds", "/refunds/1/confirm-succeeded", "/refunds/1/mark-failed"}) {
                mvc.perform(post(prefix + path).header("Authorization", admin)
                                .contentType(MediaType.APPLICATION_JSON).content("{}"))
                        .andExpect(status().isForbidden());
            }
        }
        mvc.perform(adminPost(createPath(10), customer, Map.of())).andExpect(status().isForbidden());
        mvc.perform(post(createPath(10)).cookie(csrfCookie).header(csrfHeader, csrfToken)).andExpect(status().isUnauthorized());
        suspend(3);
        write(createPath(10), Map.of()).andExpect(status().isForbidden());
        adminGet(ADMIN + "/refunds").andExpect(status().isForbidden());
    }

    @Test
    void validatesAmountsReferencesAndAllowsOnlyOneTerminalDecision() throws Exception {
        setDue(10);
        submit(10, NUMBER).andExpect(status().isOk());
        write(createPath(10), Map.of("amountVnd", 1)).andExpect(status().isBadRequest());
        long id = data(write(createPath(10), Map.of()).andExpect(status().isCreated())).get("id").asLong();
        confirm(id, " a ").andExpect(status().isBadRequest());
        write(REFUNDS + id + "/confirm-succeeded", Map.of("externalRefundId", "FT-OK", "processingFeeVnd", -1))
                .andExpect(status().isBadRequest());
        write(REFUNDS + id + "/mark-failed", Map.of("failureCode", "BANK_REJECTED", "reason", "  too short  "))
                .andExpect(status().isBadRequest());
        confirm(id, "FT-OK").andExpect(status().isOk());
        conflict(confirm(id, "FT-AGAIN"), "REFUND_STATUS_CONFLICT");
        conflict(write(REFUNDS + id + "/mark-failed", Map.of("failureCode", "BANK_REJECTED", "reason", "Đối soát lần hai")),
                "REFUND_STATUS_CONFLICT");
        long other = open(20, NUMBER);
        conflict(confirm(other, "FT-OK"), "REFUND_EXTERNAL_ID_CONFLICT");
        assertThat(refunds.findById(other).orElseThrow().getStatus()).isEqualTo(RefundStatus.PENDING);
    }

    @Test
    void auditFailureRollsBackSettlementAndBookingTotal() throws Exception {
        long id = open(10, NUMBER);
        new TransactionTemplate(transactionManager).executeWithoutResult(tx ->
                doThrow(new IllegalStateException("audit unavailable")).when(auditService)
                        .record(any(), eq("ADMIN_CONFIRM_REFUND_SUCCEEDED"), anyString(), anyString(), any(), any(), any()));
        assertThatThrownBy(() -> confirm(id, "FT-ROLLBACK")).hasRootCauseMessage("audit unavailable");
        var refund = refunds.findById(id).orElseThrow();
        assertThat(refund.getStatus()).isEqualTo(RefundStatus.PENDING);
        assertThat(refund.getSettledAt()).isNull();
        assertThat(refund.getExternalRefundId()).isNull();
        assertThat(bookings.findById(10L).orElseThrow().getRefundedVnd()).isNull();
        assertThat(audits.count()).isOne();
    }

    @Test
    void searchCombinesFiltersEscapesWildcardsAndMasksListRows() throws Exception {
        long first = open(10, NUMBER);
        long second = open(20, "8888999900");
        confirm(first, "FT_Quer%y").andExpect(status().isOk());
        var list = data(mvc.perform(get(ADMIN + "/refunds").header("Authorization", admin)
                        .param("status", "SUCCEEDED").param("bookingId", "10").param("customerId", "1")
                        .param("paymentTransactionId", "10").param("keyword", "_qUER%")
                        .param("requestedFrom", Instant.now().minusSeconds(600).toString())
                        .param("requestedTo", Instant.now().plusSeconds(600).toString()).param("size", "150"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.size").value(100))
                .andExpect(jsonPath("$.data.totalElements").value(1)));
        assertThat(list.toString()).doesNotContain(NUMBER, "8888999900", "\"accountNumberSnapshot\"");
        assertThat(list.get("items").get(0).get("id").asLong()).isEqualTo(first);
        adminGet(ADMIN + "/refunds?size=1").andExpect(jsonPath("$.data.items[0].id").value(second));
        adminGet(ADMIN + "/refunds?keyword=FTXQuer").andExpect(jsonPath("$.data.totalElements").value(0));
        mvc.perform(get(ADMIN + "/refunds").param("keyword", "%").header("Authorization", admin))
                .andExpect(jsonPath("$.data.totalElements").value(1));
        adminGet(ADMIN + "/refunds?requestedFrom=2026-12-01T00:00:00Z&requestedTo=2026-11-01T00:00:00Z")
                .andExpect(status().isBadRequest());
        adminGet(REFUNDS + 999999).andExpect(status().isNotFound()).andExpect(jsonPath("$.code").value("REFUND_NOT_FOUND"));
    }

    @Test
    void adminSearchDistinguishesCustomersWithTheSameNameByEmailBeforePaging() throws Exception {
        jdbc.update("update accounts set display_name='Nguyễn Đức Lâm' where id in (1, 2)");
        jdbc.update("update bookings set customer_id=2 where id=20");
        setDue(10);
        setDue(20);

        mvc.perform(get(ADMIN + "/payments").header("Authorization", admin)
                        .param("pendingRefundObligation", "true").param("size", "1")
                        .param("keyword", "  StOmEr@PAY09  "))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totalElements").value(1))
                .andExpect(jsonPath("$.data.items[0].bookingId").value(10))
                .andExpect(jsonPath("$.data.items[0].customerEmail").value("customer@pay09.test"));

        submit(10, NUMBER).andExpect(status().isOk());
        write(createPath(10), Map.of()).andExpect(status().isCreated());
        mvc.perform(bankRequest(20, "8888999900").header("Authorization", bearer(2))).andExpect(status().isOk());
        write(createPath(20), Map.of()).andExpect(status().isCreated());

        mvc.perform(get(ADMIN + "/refunds").header("Authorization", admin)
                        .param("status", "PENDING").param("size", "1")
                        .param("keyword", "  CUSTOMER@pay09.test  "))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totalElements").value(1))
                .andExpect(jsonPath("$.data.items[0].bookingId").value(10))
                .andExpect(jsonPath("$.data.items[0].customerEmail").value("customer@pay09.test"));
        adminGet(ADMIN + "/refunds?keyword=other@pay09.test&status=SUCCEEDED")
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.totalElements").value(0));
        adminGet(ADMIN + "/payments?keyword=oth_r@pay09.test&pendingRefundObligation=true")
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.totalElements").value(0));
    }

    @Test
    void legacyUnknownBlocksAccountChangesAndOnlyUnsettledRemainderIsRetried() throws Exception {
        long first = open(10, NUMBER);
        jdbc.update("update refunds set status='UNKNOWN', bank_account_number_encrypted_snapshot=null where id=?", first);
        conflict(submit(10, "12345678"), "REFUND_IN_PROGRESS");
        confirm(first, "FT-LEGACY").andExpect(status().isOk()).andExpect(jsonPath("$.data.accountNumberSnapshot").value(nullValue()));
        jdbc.update("update payment_transactions set refund_due_vnd=200000 where id=10");
        long second = data(write(createPath(10), Map.of()).andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.amountVnd").value(50_000))).get("id").asLong();
        confirm(second, "FT-PARTIAL").andExpect(status().isOk());
        assertThat(bookings.findById(10L).orElseThrow().getRefundedVnd()).isEqualTo(200_000L);
    }

    @Test
    void bookingRemainsLockedUntilBothPaymentsSettleAndBookingTotalSumsBoth() throws Exception {
        long first = open(10, NUMBER);
        jdbc.update("update payment_transactions set booking_id=10, kind='BALANCE', refund_due_vnd=80000 where id=20");
        long second = data(write(createPath(20), Map.of()).andExpect(status().isCreated())).get("id").asLong();
        confirm(first, "FT-DEPOSIT").andExpect(status().isOk());
        conflict(submit(10, NUMBER), "REFUND_IN_PROGRESS");
        history().andExpect(jsonPath("$.data.remainingRefundVnd").value(80_000));
        confirm(second, "FT-BALANCE").andExpect(status().isOk());
        assertThat(bookings.findById(10L).orElseThrow().getRefundedVnd()).isEqualTo(230_000L);
        history().andExpect(jsonPath("$.data.remainingRefundVnd").value(0));
    }

    @Test
    void simultaneousCreatesProduceOnePendingRefund() throws Exception {
        setDue(10);
        submit(10, NUMBER).andExpect(status().isOk());
        race(adminPost(createPath(10), admin, Map.of()), adminPost(createPath(10), bearer(4), Map.of()),
                201, "REFUND_IN_PROGRESS");
        assertThat(refunds.count()).isOne();
        assertThat(audits.count()).isOne();
    }

    @Test
    void concurrentConfirmationsCannotReuseTransferReferenceAcrossBookings() throws Exception {
        long first = open(10, NUMBER), second = open(20, NUMBER);
        var body = Map.of("externalRefundId", "FT-CONCURRENT");
        race(adminPost(REFUNDS + first + "/confirm-succeeded", admin, body),
                adminPost(REFUNDS + second + "/confirm-succeeded", bearer(4), body), 200, "REFUND_EXTERNAL_ID_CONFLICT");
        assertThat(refunds.findAll()).filteredOn(r -> r.getStatus() == RefundStatus.SUCCEEDED).hasSize(1);
        assertThat(audits.count()).isEqualTo(3);
    }

    private void race(MockHttpServletRequestBuilder a, MockHttpServletRequestBuilder b,
                      int successStatus, String conflictCode) throws Exception {
        var start = new CountDownLatch(1);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var first = pool.submit(() -> { start.await(); return mvc.perform(a).andReturn().getResponse(); });
            var second = pool.submit(() -> { start.await(); return mvc.perform(b).andReturn().getResponse(); });
            start.countDown();
            var left = first.get(20, TimeUnit.SECONDS);
            var right = second.get(20, TimeUnit.SECONDS);
            assertThat(new int[]{left.getStatus(), right.getStatus()}).containsExactlyInAnyOrder(successStatus, 409);
            var conflict = left.getStatus() == 409 ? left : right;
            assertThat(json.readTree(conflict.getContentAsByteArray()).get("code").asString()).isEqualTo(conflictCode);
        }
    }

    private String bearer(long id) {
        return "Bearer " + tokens.issueAccess(accounts.findById(id).orElseThrow()).getTokenValue();
    }

    private String createPath(long payment) {
        return ADMIN + "/payments/" + payment + "/refunds";
    }

    private MockHttpServletRequestBuilder bankRequest(long booking, String number) {
        return put(CUSTOMER + booking + "/refund-bank-account").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("bankName", " MB Bank ", "accountNumber", number,
                        "accountHolderName", " nguyễn   văn đẠt ")));
    }

    private ResultActions submit(long booking, String number) throws Exception {
        return mvc.perform(bankRequest(booking, number).header("Authorization", customer));
    }

    private MockHttpServletRequestBuilder adminPost(String url, String bearer, Map<String, ?> body) {
        return post(url).header("Authorization", bearer).cookie(csrfCookie).header(csrfHeader, csrfToken)
                .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body));
    }

    private ResultActions write(String url, Map<String, ?> body) throws Exception {
        return mvc.perform(adminPost(url, admin, body));
    }

    private ResultActions confirm(long id, String externalId) throws Exception {
        return write(REFUNDS + id + "/confirm-succeeded", Map.of("externalRefundId", externalId));
    }

    private ResultActions adminGet(String url) throws Exception {
        return mvc.perform(get(url).header("Authorization", admin));
    }

    private ResultActions pendingPayments() throws Exception {
        return adminGet(ADMIN + "/payments?pendingRefundObligation=true").andExpect(status().isOk());
    }

    private ResultActions history() throws Exception {
        return mvc.perform(get(CUSTOMER + "10/payments").header("Authorization", customer)).andExpect(status().isOk());
    }

    private void setDue(long payment) {
        jdbc.update("update payment_transactions set refund_due_vnd=150000, refund_reason='CANCEL_POLICY' where id=?", payment);
    }

    private long open(long payment, String number) throws Exception {
        setDue(payment);
        submit(payment, number).andExpect(status().isOk());
        return data(write(createPath(payment), Map.of()).andExpect(status().isCreated())).get("id").asLong();
    }

    private void conflict(ResultActions response, String code) throws Exception {
        response.andExpect(status().isConflict()).andExpect(jsonPath("$.code").value(code));
    }

    private JsonNode data(ResultActions result) throws Exception {
        return json.readTree(result.andReturn().getResponse().getContentAsByteArray()).get("data");
    }

    private void suspend(long account) {
        jdbc.update("update accounts set status='SUSPENDED', suspended_at=now(), suspension_reason='test' where id=?", account);
    }

    private void verifyAuditPrivacy() {
        assertThat(audits.findAll()).allSatisfy(entry -> {
            assertThat(entry.getChanges()).doesNotContain(NUMBER, "8888999900", "0000111122", "v1:");
            assertThat(entry.getReason() == null ? "" : entry.getReason()).doesNotContain(NUMBER, "8888999900", "0000111122");
        });
    }
}
