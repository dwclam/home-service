package com.homeservice.payment;

import com.homeservice.account.repository.AccountRepository;
import com.homeservice.admin.repository.AdminDashboardRepository;
import com.homeservice.auth.service.JwtTokenService;
import com.homeservice.earnings.repository.ProviderEarningsRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.jdbc.Sql;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.nullValue;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@ActiveProfiles("test")
@SpringBootTest(properties = "spring.datasource.url=jdbc:h2:mem:pay11;MODE=PostgreSQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=10000")
@AutoConfigureMockMvc
@Sql("/pay09-refund-fixture.sql")
@Sql(statements = {"DELETE FROM payouts", "DELETE FROM complaints"}, executionPhase = Sql.ExecutionPhase.AFTER_TEST_METHOD)
class BookingSettlementIntegrationTests {
    private static final String BOOKING = "/api/v1/admin/bookings/10";
    private static final String PREVIEW = BOOKING + "/settlement";
    private static final String FINALIZE = BOOKING + "/finalize-settlement";
    private static final String REOPEN = BOOKING + "/reopen-settlement";
    private static final Instant NOW = Instant.parse("2026-12-12T10:00:00Z");
    private static final String REASON = "Kiểm tra lại chứng từ hoàn tiền";

    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired JwtTokenService tokens;
    @Autowired AccountRepository accounts;
    @Autowired ObjectMapper json;
    @Autowired ProviderEarningsRepository earnings;
    @Autowired AdminDashboardRepository dashboard;
    @MockitoBean Clock clock;
    private String admin;

    @BeforeEach
    void signIn() {
        when(clock.instant()).thenReturn(NOW);
        admin = bearer(3);
    }

    @ParameterizedTest
    @CsvSource({
            "COMPLETED, 300000, 700000,      0, 20, 1000000, 200000, 800000",
            "CANCELLED, 300000,      0, 150000, 20,  150000,  30000, 120000",
            "CANCELLED, 300000,      0,      0, 20,  300000,  60000, 240000",
            "CANCELLED, 300000,      0, 300000, 20,       0,      0,      0",
            "EXPIRED,        0,      0,      0, 20,       0,      0,      0",
            "COMPLETED,      3,      7,      0, 15,      10,      2,      8"
    })
    void closesAtActualNetAndRoundsFeeOnce(String state, long deposit, long balance, long refunded,
                                          int percent, long net, long fee, long due) throws Exception {
        bookingStatus(state);
        jdbc.update("update bookings set platform_fee_percent=? where id=10", percent);
        if (deposit == 0) {
            jdbc.update("delete from payment_transactions where id=10");
        } else {
            jdbc.update("update payment_transactions set expected_amount_vnd=?, received_amount_vnd=?, refund_due_vnd=? where id=10",
                    deposit, deposit, refunded);
        }
        if (balance > 0) {
            jdbc.update("update bookings set total_amount_vnd=?, deposit_amount_vnd=?, balance_amount_vnd=? where id=10",
                    deposit + balance, deposit, balance);
            addReceipt(30, "BALANCE", balance);
        }
        if (refunded > 0) {
            addRefund(10, "SUCCEEDED", refunded);
        }
        read(PREVIEW).andExpect(jsonPath("$.data.canFinalize").value(true))
                .andExpect(jsonPath("$.data.grossCollectedVnd").value(nullValue()))
                .andExpect(jsonPath("$.data.computedNetRetainedVnd").value(net));
        write(FINALIZE, null).andExpect(status().isOk());
        read(PREVIEW).andExpect(jsonPath("$.data.settlementStatus").value("FINALIZED"))
                .andExpect(jsonPath("$.data.grossCollectedVnd").value(deposit + balance))
                .andExpect(jsonPath("$.data.refundedVnd").value(refunded))
                .andExpect(jsonPath("$.data.netRetainedVnd").value(net))
                .andExpect(jsonPath("$.data.platformFeeVnd").value(fee))
                .andExpect(jsonPath("$.data.providerDueVnd").value(due));
    }

    @Test
    void returnedDuplicateReceiptDoesNotIncreaseEitherShare() throws Exception {
        bookingStatus("COMPLETED");
        addReceipt(30, "BALANCE", 700000);
        addReceipt(31, "DEPOSIT", 300000);
        jdbc.update("update payment_transactions set allocation_status='RETURN_REQUIRED', refund_due_vnd=300000, refund_reason='DUPLICATE' where id=31");
        addRefund(10, "SUCCEEDED", 300000);
        read(PREVIEW).andExpect(jsonPath("$.data.computedRemainingRefundVnd").value(0))
                .andExpect(jsonPath("$.data.canFinalize").value(false));
        conflict(FINALIZE, null, "Giao dịch thu 10");
        jdbc.update("update refunds set payment_transaction_id=31 where payment_transaction_id=10");
        write(FINALIZE, Map.of()).andExpect(status().isOk()).andExpect(jsonPath("$.data.grossCollectedVnd").value(1300000))
                .andExpect(jsonPath("$.data.refundedVnd").value(300000)).andExpect(jsonPath("$.data.netRetainedVnd").value(1000000))
                .andExpect(jsonPath("$.data.platformFeeVnd").value(200000)).andExpect(jsonPath("$.data.providerDueVnd").value(800000));
    }

    @Test
    void completedBookingNeedsBothAppliedPaymentsAndExactContractTotal() throws Exception {
        bookingStatus("COMPLETED");
        read(PREVIEW).andExpect(jsonPath("$.data.canFinalize").value(false))
                .andExpect(jsonPath("$.data.blockingReasons", hasItem(containsString("BALANCE APPLIED"))))
                .andExpect(jsonPath("$.data.blockingReasons", hasItem(containsString("giá trị hợp đồng"))));
        conflict(FINALIZE, null, "BALANCE APPLIED");
        addReceipt(30, "BALANCE", 690000);
        conflict(FINALIZE, null, "giá trị hợp đồng");
        jdbc.update("delete from payment_transactions where id=10");
        conflict(FINALIZE, null, "DEPOSIT APPLIED");
    }

    @Test
    void reportsOpenPaymentsUnresolvedAllocationOutstandingAndExcessRefunds() throws Exception {
        bookingStatus("CANCELLED");
        for (String status : List.of("CREATED", "PENDING", "UNKNOWN")) {
            jdbc.update("update payment_transactions set status=?, allocation_status=null, received_amount_vnd=null, succeeded_at=null where id=10", status);
            read(PREVIEW).andExpect(jsonPath("$.data.computedRemainingRefundVnd").value(nullValue()));
            conflict(FINALIZE, null, "CREATED/PENDING/UNKNOWN");
        }
        jdbc.update("update payment_transactions set status='SUCCEEDED', allocation_status='UNRESOLVED', received_amount_vnd=300000, succeeded_at=now(), refund_due_vnd=null where id=10");
        conflict(FINALIZE, null, "UNRESOLVED");
        jdbc.update("update payment_transactions set allocation_status='APPLIED', refund_due_vnd=150000 where id=10");
        addRefund(10, "PENDING", 150000);
        for (String status : List.of("PENDING", "UNKNOWN")) {
            jdbc.update("update refunds set status=?", status);
            read(PREVIEW).andExpect(jsonPath("$.data.computedRemainingRefundVnd").value(150000))
                    .andExpect(jsonPath("$.data.blockingReasons", hasItem(containsString("PENDING/UNKNOWN"))))
                    .andExpect(jsonPath("$.data.blockingReasons", hasItem(containsString("150000 VND"))));
            conflict(FINALIZE, null, "150000 VND");
        }
        jdbc.update("update refunds set status='FAILED'");
        addRefund(10, "SUCCEEDED", 310000);
        read(PREVIEW).andExpect(status().isOk()).andExpect(jsonPath("$.data.computedNetRetainedVnd").value(-10000))
                .andExpect(jsonPath("$.data.computedPlatformFeeVnd").value(nullValue()));
        conflict(FINALIZE, null, "vượt quá");
    }

    @ParameterizedTest
    @CsvSource({"OPEN,RESOLVED", "IN_REVIEW,REJECTED"})
    void waitsUntilBookingComplaintIsClosed(String open, String closed) throws Exception {
        bookingStatus("CANCELLED");
        jdbc.update("""
                insert into complaints(customer_id,booking_id,category,subject,description,status,created_at,updated_at)
                values(1,10,'PAYMENT','Tiền cọc','Kiểm tra cọc',?,now(),now())
                """, open);
        read(PREVIEW).andExpect(jsonPath("$.data.unresolvedComplaintCount").value(1));
        conflict(FINALIZE, null, "1 khiếu nại");
        jdbc.update("update complaints set status=? where booking_id=10", closed);
        read(PREVIEW).andExpect(jsonPath("$.data.canFinalize").value(true));
        write(FINALIZE, null).andExpect(status().isOk());
    }

    @Test
    void heldOrActiveBookingIsBlockedAndOnlyWriteExpiresOverdueDeposit() throws Exception {
        for (String state : List.of("CONFIRMED", "IN_PROGRESS")) {
            bookingStatus(state);
            conflict(FINALIZE, null, state);
        }
        bookingStatus("CANCELLED");
        write(BOOKING + "/hold-settlement", Map.of("reason", REASON)).andExpect(status().isOk());
        conflict(FINALIZE, null, "ON_HOLD");
        conflict(REOPEN, Map.of("reason", REASON), "chưa được chốt");
        write(BOOKING + "/release-settlement", Map.of("reason", REASON)).andExpect(status().isOk());
        jdbc.update("delete from payment_transactions where id=10");
        jdbc.update("update bookings set status='PENDING_DEPOSIT', deposit_due_at=? where id=10", Timestamp.from(NOW.minusSeconds(1)));
        read(PREVIEW).andExpect(jsonPath("$.data.bookingStatus").value("PENDING_DEPOSIT"))
                .andExpect(jsonPath("$.data.canFinalize").value(false));
        write(FINALIZE, null).andExpect(status().isOk()).andExpect(jsonPath("$.data.bookingStatus").value("EXPIRED"))
                .andExpect(jsonPath("$.data.settlementStatus").value("FINALIZED")).andExpect(jsonPath("$.data.providerDueVnd").value(0));
        assertThat(jdbc.queryForList("select reason_code from booking_status_history where booking_id=10 order by id", String.class))
                .endsWith("DEPOSIT_TIMEOUT", "FINALIZE_SETTLEMENT");
    }

    @Test
    void concurrentFinalizationsAndRetryKeepOneSnapshotAndOneAuditPair() throws Exception {
        bookingStatus("CANCELLED");
        var start = new CountDownLatch(1);
        Callable<String> finalize = () -> {
            start.await();
            return body(write(FINALIZE, null).andExpect(status().isOk())).get("message").asString();
        };
        try (var pool = Executors.newFixedThreadPool(2)) {
            var first = pool.submit(finalize);
            var second = pool.submit(finalize);
            start.countDown();
            assertThat(List.of(first.get(10, TimeUnit.SECONDS), second.get(10, TimeUnit.SECONDS)))
                    .containsExactlyInAnyOrder("Đã chốt đối soát đơn đặt lịch thành công", "Đơn đặt lịch đã được chốt đối soát");
        }
        when(clock.instant()).thenReturn(NOW.plusSeconds(30));
        admin = bearer(4);
        write(FINALIZE, Map.of("note", "Nội dung lần hai")).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.settledAt").value(NOW.toString()))
                .andExpect(jsonPath("$.data.settledByAdminId").value(3))
                .andExpect(jsonPath("$.data.settlementNote").value(nullValue()));
        read(BOOKING).andExpect(jsonPath("$.data.statusHistory.length()").value(1))
                .andExpect(jsonPath("$.data.statusHistory[0].reasonCode").value("FINALIZE_SETTLEMENT"))
                .andExpect(jsonPath("$.data.statusHistory[0].actorType").value("ADMIN"))
                .andExpect(jsonPath("$.data.statusHistory[0].actorAccountId").value(3))
                .andExpect(jsonPath("$.data.statusHistory[0].fromStatus").value("CANCELLED"))
                .andExpect(jsonPath("$.data.statusHistory[0].toStatus").value("CANCELLED"))
                .andExpect(jsonPath("$.data.adminAuditLogs.length()").value(1))
                .andExpect(jsonPath("$.data.adminAuditLogs[0].action").value("FINALIZE_SETTLEMENT"));
    }

    @ParameterizedTest
    @ValueSource(booleans = {false, true})
    void reopensFinalizedOrPreviouslyFinalizedHoldPreservingBothAuditSnapshots(boolean hold) throws Exception {
        bookingStatus("CANCELLED");
        jdbc.update("update payment_transactions set refund_due_vnd=150000 where id=10");
        addRefund(10, "SUCCEEDED", 150000);
        write(FINALIZE, Map.of("note", "  Đã kiểm tra  ")).andExpect(status().isOk());
        if (hold) {
            write(BOOKING + "/hold-settlement", Map.of("reason", "Giữ để đối chiếu")).andExpect(status().isOk());
        }
        read(PREVIEW).andExpect(jsonPath("$.data.canReopen").value(true));
        for (var invalid : List.of(Map.of(), Map.of("reason", "   abc  "), Map.of("reason", " "))) {
            write(REOPEN, invalid).andExpect(status().isBadRequest());
        }
        when(clock.instant()).thenReturn(NOW.plusSeconds(10));
        var data = body(write(REOPEN, Map.of("reason", " " + REASON + " ")).andExpect(status().isOk())).get("data");
        assertThat(data.get("settlementStatus").asString()).isEqualTo("DRAFT");
        assertThat(data.get("settlementNote").asString()).isEqualTo(REASON);
        assertThat(data.get("refundedVnd").asLong()).isEqualTo(150000);
        for (String key : List.of("settledAt", "settledByAdminId", "grossCollectedVnd", "netRetainedVnd", "platformFeeVnd", "providerDueVnd")) {
            assertThat(data.get(key).isNull()).as(key).isTrue();
        }
        var detail = body(read(BOOKING)).get("data");
        var entry = detail.get("adminAuditLogs").get(0);
        assertThat(entry.get("action").asString()).isEqualTo("REOPEN_SETTLEMENT");
        assertThat(entry.get("reason").asString()).isEqualTo(REASON);
        var changes = entry.get("changes");
        assertThat(changes.get("before")).isEqualTo(json.valueToTree(Map.of(
                "settlementStatus", hold ? "ON_HOLD" : "FINALIZED", "settlementNote", hold ? "Giữ để đối chiếu" : "Đã kiểm tra",
                "settledByAdminId", 3, "settledAt", NOW.toString(), "grossCollectedVnd", 300000, "refundedVnd", 150000,
                "netRetainedVnd", 150000, "platformFeeVnd", 30000, "providerDueVnd", 120000)));
        assertThat(changes.get("after").size()).isEqualTo(9);
        for (var field : changes.get("after").properties()) {
            assertThat(field.getValue()).isEqualTo(data.get(field.getKey()));
        }
        assertThat(detail.get("statusHistory").get(hold ? 2 : 1).get("reasonCode").asString()).isEqualTo("REOPEN_SETTLEMENT");
        conflict(REOPEN, Map.of("reason", REASON), "chưa được chốt");
        write(FINALIZE, null).andExpect(status().isOk()).andExpect(jsonPath("$.data.settledAt").value(NOW.plusSeconds(10).toString()));
    }

    @Test
    void anyPayoutAttemptPreventsReopening() throws Exception {
        bookingStatus("CANCELLED");
        write(FINALIZE, null).andExpect(status().isOk());
        jdbc.update("""
                insert into payouts(booking_id,provider_id,merchant_transfer_reference,transfer_channel_key,
                  bank_code_snapshot,bank_account_number_encrypted_snapshot,bank_account_holder_name_snapshot,amount_vnd,
                  status,approved_by_admin_id,approved_at,requested_at,created_at,updated_at)
                values(10,5,'TEST-PAYOUT','MANUAL','VCB','fixture','TEST',240000,'FAILED',3,now(),now(),now(),now())
                """);
        read(PREVIEW).andExpect(jsonPath("$.data.hasPayout").value(true)).andExpect(jsonPath("$.data.canReopen").value(false));
        conflict(REOPEN, Map.of("reason", REASON), "đã phát sinh lệnh chi trả");
        read(PREVIEW).andExpect(jsonPath("$.data.settlementStatus").value("FINALIZED"))
                .andExpect(jsonPath("$.data.providerDueVnd").value(240000));
    }

    @Test
    void earningsAndDashboardIncludeOnlyTheFinalizedSnapshot() throws Exception {
        bookingStatus("COMPLETED");
        addReceipt(30, "BALANCE", 700000);
        Instant end = NOW.plusSeconds(1);
        assertThat(earnings.sumDue(5L, NOW, end)).isZero();
        write(FINALIZE, null).andExpect(status().isOk());
        assertThat(earnings.sumDue(5L, NOW, end)).isEqualTo(800000);
        assertThat(dashboard.sumPlatformFee(NOW, end)).isEqualTo(200000);
        assertThat(dashboard.sumProviderDue(NOW, end)).isEqualTo(800000);
        write(REOPEN, Map.of("reason", REASON)).andExpect(status().isOk());
        assertThat(earnings.sumDue(5L, NOW, end)).isZero();
        assertThat(dashboard.sumPlatformFee(NOW, end)).isZero();
    }

    @Test
    void requiresActiveAdminAndCsrfOnBothAliasesAndDisablesCaching() throws Exception {
        bookingStatus("CANCELLED");
        for (String path : List.of(BOOKING, "/api/admin/bookings/10")) {
            read(path + "/settlement").andExpect(status().isOk()).andExpect(header().string("Cache-Control", "no-store"));
            for (String action : List.of("/finalize-settlement", "/reopen-settlement")) {
                mvc.perform(post(path + action).header("Authorization", admin)).andExpect(status().isForbidden())
                        .andExpect(jsonPath("$.code").value("CSRF_INVALID"))
                        .andExpect(header().string("Cache-Control", containsString("no-store")));
            }
        }
        write(FINALIZE, Map.of("note", "x".repeat(501))).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.note").exists());
        read("/api/admin/bookings/no-id/settlement").andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));
        read("/api/admin/bookings/0/settlement").andExpect(status().isNotFound());
        write("/api/admin/bookings/9999/finalize-settlement", null).andExpect(status().isNotFound());
        for (int id : List.of(1, 5)) {
            admin = bearer(id);
            assertForbidden();
        }
        admin = bearer(3);
        jdbc.update("update accounts set status='SUSPENDED', suspended_at=now(), suspension_reason='test' where id=3");
        assertForbidden();
    }

    private void assertForbidden() throws Exception {
        read(PREVIEW).andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("ACCESS_DENIED"));
        write(FINALIZE, null).andExpect(status().isForbidden());
        write(REOPEN, Map.of("reason", REASON)).andExpect(status().isForbidden());
    }

    private void bookingStatus(String status) {
        jdbc.update("update bookings set status=? where id=10", status);
    }

    private void addReceipt(int id, String kind, long amount) {
        jdbc.update("""
                insert into payment_transactions(id,booking_id,kind,processor,merchant_reference,client_request_key,
                  status,allocation_status,expected_amount_vnd,received_amount_vnd,refund_due_vnd,succeeded_at,created_at,updated_at)
                values(?,10,?,'VNPAY',?,random_uuid(),'SUCCEEDED','APPLIED',?,?,0,now(),now(),now())
                """, id, kind, "TEST-" + id, amount, amount);
    }

    private void addRefund(int paymentId, String status, long amount) {
        boolean succeeded = status.equals("SUCCEEDED");
        jdbc.update("""
                insert into refunds(payment_transaction_id,processor,merchant_refund_reference,amount_vnd,status,
                  settled_amount_vnd,settled_at,requested_at,created_at,updated_at)
                values(?,'MANUAL',?,?,?,?,?,now(),now(),now())
                """, paymentId, UUID.randomUUID().toString(), amount, status, succeeded ? amount : null,
                succeeded ? Timestamp.from(NOW) : null);
    }

    private String bearer(int id) {
        return "Bearer " + tokens.issueAccess(accounts.findById((long) id).orElseThrow()).getTokenValue();
    }

    private ResultActions read(String path) throws Exception {
        return mvc.perform(get(path).header("Authorization", admin));
    }

    private ResultActions write(String path, Map<?, ?> payload) throws Exception {
        var request = post(path).header("Authorization", admin).with(csrf());
        if (payload != null) {
            request.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(payload));
        }
        return mvc.perform(request);
    }

    private void conflict(String path, Map<?, ?> payload, String message) throws Exception {
        write(path, payload).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("DATA_CONFLICT"))
                .andExpect(jsonPath("$.message", containsString(message)))
                .andExpect(header().string("Cache-Control", containsString("no-store")));
    }

    private JsonNode body(ResultActions result) throws Exception {
        return json.readTree(result.andReturn().getResponse().getContentAsByteArray());
    }
}
