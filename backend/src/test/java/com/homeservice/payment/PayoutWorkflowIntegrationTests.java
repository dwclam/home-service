package com.homeservice.payment;

import com.homeservice.account.repository.AccountRepository;
import com.homeservice.auth.service.JwtTokenService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.jdbc.Sql;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@ActiveProfiles("test")
@SpringBootTest(properties = "spring.datasource.url=jdbc:h2:mem:pay12;MODE=PostgreSQL;DB_CLOSE_DELAY=-1;LOCK_TIMEOUT=10000")
@AutoConfigureMockMvc
@Sql("/pay09-refund-fixture.sql")
@Sql(statements = {"DELETE FROM payouts", "DELETE FROM complaints"}, executionPhase = Sql.ExecutionPhase.AFTER_TEST_METHOD)
class PayoutWorkflowIntegrationTests {
    private static final String ADMIN = "/api/v1/admin";
    private static final String PAYOUTS = ADMIN + "/payouts";
    private static final String BOOKING = ADMIN + "/bookings/10";
    private static final String CREATE = BOOKING + "/payouts";
    private static final String MINE = "/api/v1/provider/payouts";
    private static final String EARNINGS = "/api/v1/provider/earnings/summary";
    private static final String NUMBER = "0AB7654321";
    private static final String MASKED = "******4321";
    private static final String REF = "BANK-TEST-771";
    private static final String RECEIPT = "https://bank.example/receipts/771";

    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired AccountRepository accounts;
    @Autowired JwtTokenService tokens;
    @Autowired ObjectMapper json;
    private String admin;
    private String provider;

    @BeforeEach
    void signIn() {
        admin = bearer(3);
        provider = bearer(5);
    }

    @Test
    void verifiedBankAndFinalizedBookingFlowThroughEarningsDashboardAndReport() throws Exception {
        verifyBank();
        jdbc.update("update bookings set status='COMPLETED', completed_at=now() where id=10");
        jdbc.update("""
                insert into payment_transactions(booking_id,kind,processor,merchant_reference,client_request_key,
                  status,allocation_status,expected_amount_vnd,received_amount_vnd,refund_due_vnd,succeeded_at,created_at,updated_at)
                values(10,'BALANCE','VNPAY','BALANCE-10',random_uuid(),'SUCCEEDED','APPLIED',700000,700000,0,now(),now(),now())
                """);
        write(BOOKING + "/finalize-settlement", null).andExpect(status().isOk()).andExpect(jsonPath("$.data.providerDueVnd").value(800000));
        long id = created(10).get("id").asLong();
        earnings(800000, 0, 800000);
        dashboard(800000, 0);
        var confirmed = data(write(confirmPath(id), Map.of("externalTransferReference", " " + REF + " ",
                        "receiptUrl", " " + RECEIPT + " ", "processingFeeVnd", 5500))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.status").value("SUCCEEDED"))
                .andExpect(jsonPath("$.data.settledAmountVnd").value(800000))
                .andExpect(jsonPath("$.data.processingFeeVnd").value(5500))
                .andExpect(jsonPath("$.data.reconciliationKey").value("MANUAL_BANK_TRANSFER:" + REF))
                .andExpect(jsonPath("$.data.receiptUrl").value(RECEIPT))
                .andExpect(jsonPath("$.data.verifiedByAdminId").value(3)).andExpect(jsonPath("$.data.settledAt").isString()));
        earnings(0, 800000, 0);
        dashboard(0, 800000);
        String report = ADMIN + "/reports/money-transactions";
        read(report + "?type=PAYOUT", admin).andExpect(status().isOk()).andExpect(jsonPath("$.data.rows.totalElements").value(1))
                .andExpect(jsonPath("$.data.rows.items[0].type").value("PAYOUT"))
                .andExpect(jsonPath("$.data.rows.items[0].id").value(id)).andExpect(jsonPath("$.data.rows.items[0].amountVnd").value(800000));
        read(report + "/export?type=PAYOUT", admin).andExpect(status().isOk())
                .andExpect(content().string(containsString("PAYOUT,PAYOUT," + id + ",10,800000,")));
        assertThat(jdbc.queryForObject("select note from booking_status_history where booking_id=10 and reason_code='PAYOUT_SUCCEEDED'", String.class))
                .isEqualTo("Đã hoàn tất chi trả NCC (" + confirmed.get("merchantTransferReference").asString() + ")");
        assertThat(jdbc.queryForList("select action from admin_audit_logs where entity_type='PAYOUT' order by id", String.class))
                .containsExactly("ADMIN_CREATE_PAYOUT", "ADMIN_CONFIRM_PAYOUT_SUCCEEDED");
        String changes = jdbc.queryForObject("select changes from admin_audit_logs where action='ADMIN_CONFIRM_PAYOUT_SUCCEEDED'", String.class);
        assertThat(json.readTree(changes)).isEqualTo(json.valueToTree(Map.of("maskedAccountNumberSnapshot", MASKED)));
    }

    @Test
    void historyAndConfirmationUseTheOriginalBankSnapshotAfterBankChange() throws Exception {
        ready();
        long id = created(10).get("id").asLong();
        assertThat(jdbc.queryForObject("""
                select p.bank_account_number_encrypted_snapshot = v.bank_account_number_encrypted
                from payouts p join provider_profiles v on v.account_id=p.provider_id where p.id=?
                """, Boolean.class, id)).isTrue();
        bank("ACB", "7654321987", "TEN MOI").andExpect(jsonPath("$.data.bankVerificationStatus").value("PENDING"));
        confirm(id, REF).andExpect(status().isOk()).andExpect(jsonPath("$.data.accountNumberSnapshot").value(NUMBER));
        read(PAYOUTS + "/" + id, admin).andExpect(status().isOk()).andExpect(jsonPath("$.data.bankCodeSnapshot").value("VCB"))
                .andExpect(jsonPath("$.data.accountHolderNameSnapshot").value("NGUYEN VAN AN"))
                .andExpect(jsonPath("$.data.accountNumberSnapshot").value(NUMBER));
        read(MINE, provider).andExpect(status().isOk()).andExpect(jsonPath("$.data.items[0].bankCodeSnapshot").value("VCB"))
                .andExpect(jsonPath("$.data.items[0].accountHolderNameSnapshot").value("NGUYEN VAN AN"))
                .andExpect(jsonPath("$.data.items[0].maskedAccountNumberSnapshot").value(MASKED));
    }

    @Test
    void draftAndHeldSettlementBlockCreation() throws Exception {
        ready();
        for (String state : List.of("DRAFT", "ON_HOLD")) {
            jdbc.update("update bookings set settlement_status=? where id=10", state);
            conflict(write(CREATE, null));
        }
        assertNoPayout();
    }

    @Test
    void fullyRefundedProviderCancellationHasNoPayoutDue() throws Exception {
        verifyBank();
        jdbc.update("update bookings set status='CANCELLED', termination_kind='CANCEL', termination_actor_type='PROVIDER', refund_percent=100 where id=10");
        jdbc.update("update payment_transactions set refund_due_vnd=300000 where id=10");
        jdbc.update("""
                insert into refunds(payment_transaction_id,processor,merchant_refund_reference,amount_vnd,status,
                  settled_amount_vnd,settled_at,requested_at,created_at,updated_at)
                values(10,'MANUAL','RF-10',300000,'SUCCEEDED',300000,now(),now(),now(),now())
                """);
        write(BOOKING + "/finalize-settlement", null).andExpect(status().isOk()).andExpect(jsonPath("$.data.providerDueVnd").value(0));
        conflict(write(CREATE, null)).andExpect(jsonPath("$.message", containsString("0 VND")));
        assertNoPayout();
    }

    @Test
    void requiresVerifiedCompleteAndDecryptableBankAccount() throws Exception {
        finalizeFixture(10);
        conflict(write(CREATE, null)); // NOT_PROVIDED
        verifyBank();
        bank("ACB", "7654321987", "TEN MOI").andExpect(jsonPath("$.data.bankVerificationStatus").value("PENDING"));
        conflict(write(CREATE, null));
        verify().andExpect(status().isOk());
        jdbc.update("update provider_profiles set bank_code=' ' where account_id=5");
        conflict(write(CREATE, null));
        jdbc.update("update provider_profiles set bank_code='ACB', bank_account_number_encrypted='invalid' where account_id=5");
        conflict(write(CREATE, null));
        assertNoPayout();
    }

    @Test
    void openOrInReviewComplaintBlocksPayout() throws Exception {
        ready();
        jdbc.update("""
                insert into complaints(customer_id,booking_id,category,subject,description,status,created_at,updated_at)
                values(1,10,'PAYMENT','Chi trả','Cần kiểm tra','OPEN',now(),now())
                """);
        conflict(write(CREATE, null));
        jdbc.update("update complaints set status='IN_REVIEW' where booking_id=10");
        conflict(write(CREATE, null));
        assertNoPayout();
    }

    @Test
    void oneOpenPayoutBlocksReopenAndOnlyUnpaidRemainderCanBeRequested() throws Exception {
        ready();
        Callable<Integer> create = () -> write(CREATE, null).andReturn().getResponse().getStatus();
        assertThat(race(create, create)).containsExactlyInAnyOrder(201, 409);
        long id = jdbc.queryForObject("select id from payouts", Long.class);
        conflict(write(CREATE, null));
        conflict(write(BOOKING + "/reopen-settlement", Map.of("reason", "Đối chiếu lại số tiền")));
        jdbc.update("update payouts set status='UNKNOWN' where id=?", id);
        conflict(write(CREATE, null));
        confirm(id, REF).andExpect(status().isOk());
        conflict(write(CREATE, null));
        // Historical partial payment: the new order covers only the unpaid part.
        jdbc.update("update payouts set settled_amount_vnd=300000 where id=?", id);
        assertThat(created(10).get("amountVnd").asLong()).isEqualTo(500000);
    }

    @Test
    void failedAttemptPreservesObligationAndCanBeRetriedWithNewVoucher() throws Exception {
        ready();
        var first = created(10);
        long id = first.get("id").asLong();
        write(failPath(id), Map.of("reason", "Ngân hàng từ chối")).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("FAILED")).andExpect(jsonPath("$.data.verifiedByAdminId").value(3))
                .andExpect(jsonPath("$.data.settledAmountVnd").value(nullValue())).andExpect(jsonPath("$.data.settledAt").value(nullValue()));
        conflict(confirm(id, REF));
        conflict(write(failPath(id), Map.of("reason", "Gửi lại yêu cầu")));
        earnings(0, 0, 800000);
        var second = created(10);
        assertThat(second.get("merchantTransferReference")).isNotEqualTo(first.get("merchantTransferReference"));
        long secondId = second.get("id").asLong();
        confirm(secondId, REF).andExpect(status().isOk()).andExpect(jsonPath("$.data.settledAmountVnd").value(800000));
        conflict(write(failPath(secondId), Map.of("reason", "Gửi lại yêu cầu")));
        read(MINE + "?status=FAILED", provider).andExpect(jsonPath("$.data.totalElements").value(1))
                .andExpect(jsonPath("$.data.items[0].id").value(id));
    }

    @Test
    void oneBankReferenceIdentifiesOnePayoutAndRetryDoesNotRewriteEvidence() throws Exception {
        ready();
        long first = created(10).get("id").asLong();
        finalizeFixture(20);
        long second = created(20).get("id").asLong();
        List<Integer> results = race(() -> confirm(first, REF).andReturn().getResponse().getStatus(),
                () -> confirm(second, REF).andReturn().getResponse().getStatus());
        assertThat(results).containsExactlyInAnyOrder(200, 409);
        long winner = results.getFirst() == 200 ? first : second;
        long other = winner == first ? second : first;
        var original = data(read(PAYOUTS + "/" + winner, admin).andExpect(status().isOk()));
        var retry = data(write(confirmPath(winner), Map.of("externalTransferReference", " " + REF + " ",
                "processingFeeVnd", 123, "receiptUrl", RECEIPT)).andExpect(status().isOk()));
        assertThat(retry).isEqualTo(original);
        conflict(confirm(winner, "NEW-REF"));
        conflict(confirm(other, REF));
        // Older evidence may carry only one of the two references.
        jdbc.update("update payouts set external_transfer_reference=null where id=?", winner);
        conflict(confirm(other, REF));
        jdbc.update("update payouts set external_transfer_reference=?, reconciliation_key=null where id=?", REF, winner);
        conflict(confirm(other, REF));
        assertThat(jdbc.queryForObject("select count(*) from admin_audit_logs where action='ADMIN_CONFIRM_PAYOUT_SUCCEEDED'", Long.class)).isOne();
        assertThat(jdbc.queryForObject("select count(*) from booking_status_history where reason_code='PAYOUT_SUCCEEDED'", Long.class)).isOne();
        read(PAYOUTS + "/" + other, admin).andExpect(jsonPath("$.data.status").value("PENDING"));
    }

    @Test
    void masksAccountAcrossListsEvidenceAndAuditsAndScopesHistoryToProvider() throws Exception {
        ready();
        long id = created(10).get("id").asLong();
        read("/api/admin/payouts?bookingId=10&providerId=5&keyword=PAY09-10&status=PENDING", admin)
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.totalElements").value(1))
                .andExpect(jsonPath("$.data.items[0].accountNumberSnapshot").hasJsonPath())
                .andExpect(jsonPath("$.data.items[0].accountNumberSnapshot").value(nullValue()))
                .andExpect(jsonPath("$.data.items[0].maskedAccountNumberSnapshot").value(MASKED))
                .andExpect(content().string(not(containsString(NUMBER))));
        read(PAYOUTS + "?keyword=_", admin).andExpect(jsonPath("$.data.totalElements").value(0));
        read(PAYOUTS + "/" + id, admin).andExpect(jsonPath("$.data.accountNumberSnapshot").value(NUMBER));
        confirm(id, REF + NUMBER).andExpect(status().isBadRequest());
        write(confirmPath(id), Map.of("externalTransferReference", REF, "receiptUrl", RECEIPT + NUMBER)).andExpect(status().isBadRequest());
        jdbc.update("update payouts set status='UNKNOWN' where id=?", id);
        String reason = "Sai STK " + NUMBER + " / 0ab7 654321";
        String expected = "Sai STK " + MASKED + " / " + MASKED;
        write(failPath(id), Map.of("reason", reason)).andExpect(status().isOk()).andExpect(jsonPath("$.data.failureReason").value(expected));
        var item = data(read("/api/provider/payouts", provider).andExpect(status().isOk())).get("items").get(0);
        assertThat(item.get("maskedAccountNumberSnapshot").asString()).isEqualTo(MASKED);
        for (String field : List.of("accountNumberSnapshot", "failureReason", "processingFeeVnd", "approvedByAdminId", "verifiedByAdminId")) {
            assertThat(item.has(field)).as(field).isFalse();
        }
        assertThat(item.toString()).doesNotContain(NUMBER);
        // A second authenticated NCC cannot obtain the first NCC's voucher through a query parameter.
        jdbc.update("insert into email_identities(email,account_type,created_at,updated_at) values('ncc2@pay12.test','PROVIDER',now(),now())");
        jdbc.update("""
                insert into accounts(id,email,account_type,password_hash,display_name,status,email_verified_at,must_change_password,created_at,updated_at)
                values(6,'ncc2@pay12.test','PROVIDER','test','NCC 2','ACTIVE',now(),false,now(),now())
                """);
        read(MINE + "?providerId=5", bearer(6)).andExpect(status().isOk()).andExpect(jsonPath("$.data.totalElements").value(0));
        var logs = jdbc.queryForList("select reason,changes from admin_audit_logs");
        assertThat(logs.toString()).contains(MASKED).doesNotContain(NUMBER, "0ab7 654321");
        assertThat(jdbc.queryForObject("select reason from admin_audit_logs where action='ADMIN_MARK_PAYOUT_FAILED'", String.class)).isEqualTo(expected);
    }

    @Test
    void rejectsInvalidEvidencePaginationIdsAndReasonsWithoutChangingPayout() throws Exception {
        ready();
        long id = created(10).get("id").asLong();
        for (Map<?, ?> input : List.of(Map.of("externalTransferReference", " ab "), Map.of("externalTransferReference", "a\nb"),
                Map.of("externalTransferReference", REF, "receiptUrl", "ftp://bank.example/doc"),
                Map.of("externalTransferReference", REF, "processingFeeVnd", -1), Map.of("externalTransferReference", "x".repeat(151)))) {
            write(confirmPath(id), input).andExpect(status().isBadRequest());
        }
        for (String reason : List.of("abc", "   abc  ", "x".repeat(501))) {
            write(failPath(id), Map.of("reason", reason)).andExpect(status().isBadRequest());
        }
        read(PAYOUTS + "/0", admin).andExpect(status().isNotFound()).andExpect(jsonPath("$.code").value("NOT_FOUND"));
        read(PAYOUTS + "/bad", admin).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));
        read(PAYOUTS + "?size=51", admin).andExpect(status().isBadRequest());
        read(MINE + "?page=-1", provider).andExpect(status().isBadRequest());
        read(MINE + "?status=bad", provider).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));
        read(PAYOUTS + "/" + id, admin).andExpect(jsonPath("$.data.status").value("PENDING"));
    }

    @Test
    void requiresCsrfCorrectRoleAndCurrentlyActiveAccounts() throws Exception {
        ready();
        long id = created(10).get("id").asLong();
        for (String path : List.of(CREATE, confirmPath(id), failPath(id))) {
            mvc.perform(post(path).header("Authorization", admin)).andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("CSRF_INVALID"));
        }
        for (String token : List.of(bearer(1), provider)) {
            read(PAYOUTS, token).andExpect(status().isForbidden());
            mvc.perform(post(CREATE).with(csrf()).header("Authorization", token)).andExpect(status().isForbidden());
        }
        suspend(3);
        read(PAYOUTS, admin).andExpect(status().isForbidden());
        read(PAYOUTS + "/" + id, admin).andExpect(status().isForbidden());
        write(CREATE, null).andExpect(status().isForbidden());
        confirm(id, REF).andExpect(status().isForbidden());
        write(failPath(id), Map.of("reason", "Không thể chi trả")).andExpect(status().isForbidden());
        jdbc.update("update accounts set must_change_password=true where id=5");
        read(MINE, provider).andExpect(status().isForbidden());
        jdbc.update("update accounts set must_change_password=false where id=5");
        suspend(5);
        read(MINE, provider).andExpect(status().isForbidden());
    }

    private List<Integer> race(Callable<Integer> first, Callable<Integer> second) throws Exception {
        var start = new CountDownLatch(1);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var a = pool.submit(() -> {
                start.await();
                return first.call();
            });
            var b = pool.submit(() -> {
                start.await();
                return second.call();
            });
            start.countDown();
            return List.of(a.get(10, TimeUnit.SECONDS), b.get(10, TimeUnit.SECONDS));
        }
    }

    private void finalizeFixture(long bookingId) {
        jdbc.update("update bookings set status='COMPLETED', settlement_status='FINALIZED', provider_due_vnd=800000, settled_at=now() where id=?", bookingId);
    }

    private void ready() throws Exception {
        verifyBank();
        finalizeFixture(10);
    }

    private void verifyBank() throws Exception {
        bank("VCB", NUMBER, "NGUYEN VAN AN").andExpect(jsonPath("$.data.bankVerificationStatus").value("PENDING"));
        verify().andExpect(status().isOk()).andExpect(jsonPath("$.data.bankVerificationStatus").value("VERIFIED"));
    }

    private ResultActions bank(String code, String number, String holder) throws Exception {
        return mvc.perform(put("/api/v1/provider/bank-account").header("Authorization", provider).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(Map.of(
                                "bankCode", code, "accountNumber", number, "accountHolderName", holder))))
                .andExpect(status().isOk());
    }

    private ResultActions verify() throws Exception {
        return write(ADMIN + "/provider-bank-accounts/5/verify", null);
    }

    private JsonNode created(long bookingId) throws Exception {
        return data(write(ADMIN + "/bookings/" + bookingId + "/payouts", null).andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.status").value("PENDING")).andExpect(jsonPath("$.data.approvedByAdminId").value(3)));
    }

    private void earnings(long inTransit, long paid, long outstanding) throws Exception {
        read(EARNINGS, provider).andExpect(status().isOk()).andExpect(jsonPath("$.data.inTransitVnd").value(inTransit))
                .andExpect(jsonPath("$.data.paidVnd").value(paid)).andExpect(jsonPath("$.data.outstandingVnd").value(outstanding));
    }

    private void dashboard(long inTransit, long paid) throws Exception {
        read(ADMIN + "/dashboard", admin).andExpect(status().isOk()).andExpect(jsonPath("$.data.providerInTransitVnd").value(inTransit))
                .andExpect(jsonPath("$.data.providerPaidVnd").value(paid));
    }

    private String bearer(long id) {
        return "Bearer " + tokens.issueAccess(accounts.findById(id).orElseThrow()).getTokenValue();
    }

    private void suspend(long id) {
        jdbc.update("update accounts set status='SUSPENDED', suspension_reason='Tạm khóa', suspended_at=now() where id=?", id);
    }

    private String confirmPath(long id) {
        return PAYOUTS + "/" + id + "/confirm-succeeded";
    }

    private String failPath(long id) {
        return PAYOUTS + "/" + id + "/mark-failed";
    }

    private ResultActions confirm(long id, String ref) throws Exception {
        return write(confirmPath(id), Map.of("externalTransferReference", ref));
    }

    private void assertNoPayout() {
        assertThat(jdbc.queryForObject("select count(*) from payouts", Long.class)).isZero();
    }

    private ResultActions conflict(ResultActions result) throws Exception {
        return result.andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("DATA_CONFLICT"));
    }

    private ResultActions read(String path, String token) throws Exception {
        return mvc.perform(get(path).header("Authorization", token)).andExpect(header().string("Cache-Control", containsString("no-store")));
    }

    private ResultActions write(String path, Map<?, ?> payload) throws Exception {
        var request = post(path).header("Authorization", admin).with(csrf());
        if (payload != null) {
            request.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(payload));
        }
        return mvc.perform(request).andExpect(header().string("Cache-Control", containsString("no-store")));
    }

    private JsonNode data(ResultActions actions) throws Exception {
        return json.readTree(actions.andReturn().getResponse().getContentAsByteArray()).get("data");
    }
}
