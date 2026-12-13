package com.homeservice.provider;

import com.homeservice.account.entity.Account;
import com.homeservice.account.enums.AccountStatus;
import com.homeservice.account.enums.AccountType;
import com.homeservice.account.repository.AccountRepository;
import com.homeservice.audit.entity.AdminAuditLog;
import com.homeservice.audit.repository.AdminAuditLogRepository;
import com.homeservice.auth.entity.EmailIdentity;
import com.homeservice.auth.service.JwtTokenService;
import com.homeservice.provider.entity.ProviderApplication;
import com.homeservice.provider.entity.ProviderProfile;
import com.homeservice.provider.enums.ProviderApplicationStatus;
import com.homeservice.provider.repository.ProviderProfileRepository;
import jakarta.persistence.EntityManager;
import org.hibernate.SessionFactory;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.ObjectMapper;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.nullValue;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@ActiveProfiles("test")
@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:pay10;MODE=PostgreSQL;DB_CLOSE_DELAY=-1",
        "spring.jpa.properties.hibernate.generate_statistics=true",
        "spring.jpa.properties.hibernate.session.events.log=false"
})
@AutoConfigureMockMvc
class ProviderBankAccountIntegrationTests {
    private static final String MINE = "/api/v1/provider/bank-account";
    private static final String LIST = "/api/v1/admin/provider-bank-accounts";
    private static final String NUMBER = "0AB7654321";
    private static final String MASKED = "******4321";
    private static final Instant NOW = Instant.parse("2026-12-12T08:00:00Z");

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired EntityManager em;
    @Autowired TransactionTemplate tx;
    @Autowired JdbcTemplate jdbc;
    @Autowired AccountRepository accounts;
    @Autowired ProviderProfileRepository profiles;
    @Autowired AdminAuditLogRepository audits;
    @Autowired JwtTokenService tokens;
    @MockitoBean Clock clock;

    private Account provider;
    private Account admin;
    private String providerJwt;
    private String adminJwt;
    private String detail;

    @BeforeEach
    void prepareAccounts() {
        when(clock.instant()).thenReturn(NOW);
        tx.executeWithoutResult(ignored -> {
            for (String entity : List.of("AdminAuditLog", "ProviderProfile", "ProviderApplication", "Account", "EmailIdentity")) {
                em.createQuery("delete from " + entity).executeUpdate();
            }
            provider = createProvider("rep", "Điện lạnh");
            admin = createAccount("admin", AccountType.ADMIN);
        });
        providerJwt = bearer(provider);
        adminJwt = bearer(admin);
        detail = LIST + "/" + provider.getId();
    }

    @Test
    void newlyApprovedProviderSeesEmptyBankFields() throws Exception {
        var response = read("/api/provider/bank-account", providerJwt)
                .andExpect(status().isOk()).andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.providerId").value(provider.getId()))
                .andExpect(jsonPath("$.data.bankVerificationStatus").value("NOT_PROVIDED"))
                .andExpect(jsonPath("$.data.accountNumber").doesNotHaveJsonPath());
        for (String field : List.of("bankCode", "maskedAccountNumber", "accountHolderName", "bankVerifiedAt")) {
            response.andExpect(jsonPath("$.data." + field).value(nullValue()));
        }
    }

    @Test
    void firstSubmissionNormalizesEncryptsAndReturnsOnlyMaskedNumber() throws Exception {
        submit().andExpect(status().isOk()).andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.data.bankCode").value("VCB"))
                .andExpect(jsonPath("$.data.bankVerificationStatus").value("PENDING"))
                .andExpect(jsonPath("$.data.accountHolderName").value("NGUYEN VAN DAT"))
                .andExpect(jsonPath("$.data.maskedAccountNumber").value(MASKED))
                .andExpect(jsonPath("$.data.accountNumber").doesNotHaveJsonPath());
        String encrypted = jdbc.queryForObject(
                "select bank_account_number_encrypted from provider_profiles where account_id = ?",
                String.class, provider.getId());
        assertThat(encrypted).startsWith("v1:").doesNotContain(NUMBER);
        read(MINE, providerJwt).andExpect(jsonPath("$.data.maskedAccountNumber").value(MASKED))
                .andExpect(jsonPath("$.data.accountNumber").doesNotHaveJsonPath());
        assertThat(audits.count()).isZero();
    }

    @Test
    void rejectsInvalidFieldsAndNumbersPastedInEitherName() throws Exception {
        for (var fields : List.of(
                bank("VCB", "12345", "Anh"), bank("VCB", "123/456", "Anh"),
                bank("VCB", "1".repeat(31), "Anh"), bank("VCB", NUMBER, "Anh 2"),
                bank("VCB", "ABCDEF", "Tên abc def"), bank("VCB 0Ab7\u00a0654321", NUMBER, "Anh"),
                bank(" V ", NUMBER, "Anh"), bank("VC\nB", NUMBER, "Anh"))) {
            submit(fields).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("BUSINESS_ERROR"));
        }
        submit(bank("V".repeat(51), NUMBER, "Anh")).andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.bankCode").exists());
        assertThat(profile().getBankAccountNumberEncrypted()).isNull();
    }

    @Test
    void adminFiltersPagesWithMaskedNumbersAndReadsDetailWithFullNumber() throws Exception {
        submit(bank("VCB%_\\", NUMBER, "Đạt")).andExpect(status().isOk());
        tx.executeWithoutResult(ignored -> createProvider("other", "Điện lạnh"));
        var stats = em.getEntityManagerFactory().unwrap(SessionFactory.class).getStatistics();
        stats.clear();
        read(LIST + "?status=PENDING", adminJwt).andExpect(jsonPath("$.data.totalElements").value(1));
        long oneRowQueries = stats.getPrepareStatementCount();
        stats.clear();
        read(LIST, adminJwt).andExpect(jsonPath("$.data.totalElements").value(2));
        assertThat(stats.getPrepareStatementCount()).isEqualTo(oneRowQueries);
        for (String keyword : List.of("điỆn", "rep@pay10", "đại DIỆN", "%", "_", "\\")) {
            mvc.perform(get(LIST).header("Authorization", adminJwt).param("status", "PENDING")
                            .param("keyword", keyword))
                    .andExpect(status().isOk()).andExpect(header().string("Cache-Control", "no-store"))
                    .andExpect(jsonPath("$.data.totalElements").value(1))
                    .andExpect(jsonPath("$.data.items[0].providerId").value(provider.getId()))
                    .andExpect(jsonPath("$.data.items[0].maskedAccountNumber").value(MASKED))
                    .andExpect(jsonPath("$.data.items[0].accountNumber").value(nullValue()));
        }
        mvc.perform(get(LIST).header("Authorization", adminJwt).param("keyword", "%_\\"))
                .andExpect(jsonPath("$.data.totalElements").value(1));
        read(LIST + "?size=1&page=1", adminJwt).andExpect(jsonPath("$.data.totalPages").value(2))
                .andExpect(jsonPath("$.data.page").value(1)).andExpect(jsonPath("$.data.size").value(1));
        read(LIST + "?status=VERIFIED", adminJwt).andExpect(jsonPath("$.data.totalElements").value(0));
        read("/api/admin/provider-bank-accounts/" + provider.getId(), adminJwt).andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.data.accountNumber").value(NUMBER))
                .andExpect(jsonPath("$.data.accountStatus").value("ACTIVE"));
        for (String invalid : List.of("?size=0", "?size=51", "?page=-1")) {
            read(LIST + invalid, adminJwt).andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("BUSINESS_ERROR"));
        }
        for (String invalid : List.of("?status=INVALID", "/invalid")) {
            read(LIST + invalid, adminJwt).andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));
        }
        read(LIST + "/0", adminJwt).andExpect(status().isNotFound()).andExpect(jsonPath("$.code").value("NOT_FOUND"));
    }

    @Test
    void verifyUsesClockAndWritesOnlyOneMaskedAuditEntry() throws Exception {
        submit().andExpect(status().isOk());
        verify().andExpect(status().isOk()).andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.data.bankVerificationStatus").value("VERIFIED"))
                .andExpect(jsonPath("$.data.accountNumber").value(NUMBER))
                .andExpect(jsonPath("$.data.bankVerifiedByAdminId").value(admin.getId()))
                .andExpect(jsonPath("$.data.bankVerifiedAt").value(NOW.toString()));
        var verified = profile();
        when(clock.instant()).thenReturn(NOW.plusSeconds(5));
        verify().andExpect(status().isOk()).andExpect(jsonPath("$.data.bankVerificationStatus").value("VERIFIED"))
                .andExpect(jsonPath("$.data.bankVerifiedAt").value(NOW.toString()));
        assertThat(profile().getUpdatedAt()).isEqualTo(verified.getUpdatedAt());
        assertThat(verified.getBankVerifiedByAdmin().getId()).isEqualTo(admin.getId());
        assertThat(verified.getBankVerifiedAt()).isEqualTo(NOW);
        assertThat(auditEntries()).singleElement().satisfies(entry -> {
            assertThat(entry.getAction()).isEqualTo("PROVIDER_BANK_ACCOUNT_VERIFIED");
            assertThat(entry.getAdmin().getId()).isEqualTo(admin.getId());
            assertThat(entry.getCreatedAt()).isEqualTo(NOW);
            assertThat(entry.getReason()).isNull();
            assertThat(entry.getChanges()).doesNotContain(NUMBER, "v1:");
            assertThat(json.readTree(entry.getChanges())).isEqualTo(json.valueToTree(Map.of(
                    "bankVerificationStatus", Map.of("from", "PENDING", "to", "VERIFIED"),
                    "bankCode", "VCB", "maskedAccountNumber", MASKED, "accountHolderName", "NGUYEN VAN DAT")));
        });
    }

    @Test
    void cannotVerifyMissingOrIncompleteBankAccount() throws Exception {
        verify().andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("DATA_CONFLICT"));
        submit().andExpect(status().isOk());
        var incomplete = profile();
        incomplete.setBankAccountHolderName(null);
        profiles.saveAndFlush(incomplete);
        verify().andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("DATA_CONFLICT"));
        assertThat(audits.count()).isZero();
    }

    @Test
    void equivalentSubmissionRetainsVerificationButNewNumberClearsIt() throws Exception {
        submit().andExpect(status().isOk());
        verify().andExpect(status().isOk());
        var before = profile();
        submit(bank("VCB", NUMBER, "nguyen VAN dat")).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.bankVerificationStatus").value("VERIFIED"))
                .andExpect(jsonPath("$.data.bankVerifiedAt").value(NOW.toString()));
        var same = profile();
        assertThat(same.getBankAccountNumberEncrypted()).isEqualTo(before.getBankAccountNumberEncrypted());
        assertThat(same.getUpdatedAt()).isEqualTo(before.getUpdatedAt());
        assertThat(same.getBankVerifiedByAdmin().getId()).isEqualTo(admin.getId());
        submit(bank("VCB", "0AB7654322", "NGUYEN VAN DAT")).andExpect(status().isOk())
                .andExpect(jsonPath("$.data.bankVerificationStatus").value("PENDING"))
                .andExpect(jsonPath("$.data.maskedAccountNumber").value("******4322"))
                .andExpect(jsonPath("$.data.bankVerifiedAt").value(nullValue()));
        assertThat(profile().getBankVerifiedByAdmin()).isNull();
        assertThat(audits.count()).isOne();
    }

    @Test
    void unverifyRequiresReasonClearsVerificationAndMasksAudit() throws Exception {
        submit().andExpect(status().isOk());
        verify().andExpect(status().isOk());
        for (var body : List.of(Map.of(), Map.of("reason", "     "), Map.of("reason", "abc"),
                Map.of("reason", "   abc  "), Map.of("reason", "x".repeat(501)))) {
            unverify(body).andExpect(status().isBadRequest());
        }
        when(clock.instant()).thenReturn(NOW.plusSeconds(10));
        unverify(Map.of("reason", "  Sai tên của 0ab7 654321  ")).andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.data.bankVerificationStatus").value("PENDING"))
                .andExpect(jsonPath("$.data.accountNumber").value(NUMBER))
                .andExpect(jsonPath("$.data.bankVerifiedAt").value(nullValue()))
                .andExpect(jsonPath("$.data.bankVerifiedByAdminId").value(nullValue()));
        unverify(Map.of("reason", "Gỡ lần hai")).andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("DATA_CONFLICT"));
        assertThat(profile().getBankVerifiedAt()).isNull();
        assertThat(profile().getBankVerifiedByAdmin()).isNull();
        assertThat(auditEntries()).hasSize(2).first().satisfies(entry -> {
            assertThat(entry.getAction()).isEqualTo("PROVIDER_BANK_ACCOUNT_UNVERIFIED");
            assertThat(entry.getCreatedAt()).isEqualTo(NOW.plusSeconds(10));
            assertThat(entry.getReason()).isEqualTo("Sai tên của " + MASKED);
            assertThat(json.readTree(entry.getChanges())).isEqualTo(json.valueToTree(Map.of(
                    "bankVerificationStatus", Map.of("from", "VERIFIED", "to", "PENDING"),
                    "bankCode", "VCB", "maskedAccountNumber", MASKED)));
        });
    }

    @Test
    void rejectsMissingCsrfWrongRolesAndStaleTokens() throws Exception {
        submit().andExpect(status().isOk());
        mvc.perform(post(detail + "/verify").header("Authorization", adminJwt))
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("CSRF_INVALID"));
        Account customer = tx.execute(ignored -> createAccount("customer", AccountType.CUSTOMER));
        for (String token : List.of(bearer(customer), providerJwt)) {
            read(detail, token).andExpect(status().isForbidden());
            mvc.perform(post(detail + "/verify").header("Authorization", token).with(csrf()))
                    .andExpect(status().isForbidden());
        }
        suspend(admin);
        read(LIST, adminJwt).andExpect(status().isForbidden());
        read(detail, adminJwt).andExpect(status().isForbidden());
        verify().andExpect(status().isForbidden());
        unverify(Map.of("reason", "Sai thông tin")).andExpect(status().isForbidden());
        provider.setMustChangePassword(true);
        accounts.saveAndFlush(provider);
        read(MINE, providerJwt).andExpect(status().isForbidden());
        submit().andExpect(status().isForbidden());
        provider.setMustChangePassword(false);
        suspend(provider);
        read(MINE, providerJwt).andExpect(status().isForbidden());
        submit().andExpect(status().isForbidden());
        assertThat(audits.count()).isZero();
    }

    @Test
    void uc18CanStillEditPublicProfileAfterBankVerification() throws Exception {
        submit().andExpect(status().isOk());
        verify().andExpect(status().isOk());
        String publicProfile = "/api/provider/profile";
        read(publicProfile, providerJwt).andExpect(status().isOk()).andExpect(jsonPath("$.data.businessName").value("Điện lạnh"));
        mvc.perform(put(publicProfile).header("Authorization", providerJwt).contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("businessName", "Điện lạnh mới", "city", "Hà Nội"))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.accountNumber").doesNotHaveJsonPath())
                .andExpect(jsonPath("$.data.bankVerificationStatus").doesNotHaveJsonPath());
        read(publicProfile, providerJwt).andExpect(jsonPath("$.data.businessName").value("Điện lạnh mới"));
        read(detail, adminJwt).andExpect(jsonPath("$.data.accountNumber").value(NUMBER))
                .andExpect(jsonPath("$.data.bankVerificationStatus").value("VERIFIED"));
    }

    private Account createProvider(String login, String businessName) {
        Account account = createAccount(login, AccountType.PROVIDER);
        var application = new ProviderApplication();
        application.setEmail(account.getEmail());
        application.setApplicantName(account.getDisplayName());
        application.setBusinessName(businessName);
        application.setCity("Hà Nội");
        application.setDescription("Sửa chữa");
        application.setDocumentUrl("test.pdf");
        application.setPhone("0900000000");
        application.setStatus(ProviderApplicationStatus.APPROVED);
        em.persist(application);
        var profile = new ProviderProfile();
        profile.setAccount(account);
        profile.setApplication(application);
        profile.setBusinessName(businessName);
        profile.setCity(application.getCity());
        em.persist(profile);
        return account;
    }

    private Account createAccount(String login, AccountType type) {
        String email = login + "@pay10.test";
        var identity = new EmailIdentity(email, type);
        em.persist(identity);
        var account = new Account();
        account.setEmailIdentity(identity);
        account.setEmail(email);
        account.setPasswordHash("test");
        account.setDisplayName("Đại diện " + login);
        account.setAccountType(type);
        account.setStatus(AccountStatus.ACTIVE);
        account.setEmailVerifiedAt(NOW);
        em.persist(account);
        return account;
    }

    private void suspend(Account account) {
        account.setStatus(AccountStatus.SUSPENDED);
        account.setSuspendedAt(NOW);
        account.setSuspensionReason("Tạm khóa");
        accounts.saveAndFlush(account);
    }

    private String bearer(Account account) {
        return "Bearer " + tokens.issueAccess(account).getTokenValue();
    }

    private ProviderProfile profile() {
        return profiles.findById(provider.getId()).orElseThrow();
    }

    private List<AdminAuditLog> auditEntries() {
        return audits.findByEntityTypeAndEntityIdOrderByCreatedAtDesc("PROVIDER_PROFILE", provider.getId().toString());
    }

    private ResultActions read(String path, String jwt) throws Exception {
        return mvc.perform(get(path).header("Authorization", jwt));
    }

    private Map<String, String> bank(String bank, String number, String holder) {
        return Map.of("bankCode", bank, "accountNumber", number, "accountHolderName", holder);
    }

    private ResultActions submit() throws Exception {
        return submit(bank(" VCB ", " 0ab7\u00a0654 321 ", " Nguyễn  Văn Đạt "));
    }

    private ResultActions submit(Map<String, String> body) throws Exception {
        return sendJson(put(MINE).header("Authorization", providerJwt), body);
    }

    private ResultActions verify() throws Exception {
        return mvc.perform(post(detail + "/verify").header("Authorization", adminJwt).with(csrf()));
    }

    private ResultActions unverify(Map<?, ?> body) throws Exception {
        return sendJson(post(detail + "/unverify").header("Authorization", adminJwt).with(csrf()), body);
    }

    private ResultActions sendJson(MockHttpServletRequestBuilder request, Map<?, ?> body) throws Exception {
        return mvc.perform(request.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body)));
    }
}
