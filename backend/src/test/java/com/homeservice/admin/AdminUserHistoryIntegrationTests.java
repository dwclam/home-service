package com.homeservice.admin;

import com.homeservice.account.entity.Account;
import com.homeservice.account.enums.AccountStatus;
import com.homeservice.account.enums.AccountType;
import com.homeservice.account.repository.AccountRepository;
import com.homeservice.audit.service.AdminAuditLogService;
import com.homeservice.auth.entity.EmailIdentity;
import com.homeservice.auth.repository.EmailIdentityRepository;
import com.homeservice.auth.service.JwtTokenService;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.ObjectMapper;

import java.time.Instant;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = "spring.datasource.url=jdbc:h2:mem:nestify-user-history;DB_CLOSE_DELAY=-1")
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class AdminUserHistoryIntegrationTests {
    private static final String USERS = "/api/v1/admin/users";
    private static final String HISTORY = "?includeSuspensionHistory=true";

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired EntityManager entityManager;
    @Autowired AccountRepository accounts;
    @Autowired EmailIdentityRepository identities;
    @Autowired JwtTokenService tokens;
    @Autowired AdminAuditLogService audit;

    @Test
    void detailIdentifiesEachAdminAndKeepsEarlierLocksAfterUnlock() throws Exception {
        var first = account("first", AccountType.ADMIN);
        var second = account("second", AccountType.ADMIN);
        var customer = account("customer", AccountType.CUSTOMER);
        var path = USERS + "/" + customer.getId();

        change(first, path + "/suspend", Map.of("reason", "Khóa lần đầu"));
        change(second, path + "/unsuspend", Map.of());
        mvc.perform(get(path + HISTORY).header(HttpHeaders.AUTHORIZATION, bearer(first)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("ACTIVE"))
                .andExpect(jsonPath("$.data.suspensionHistory[0].action").value("ACCOUNT_UNSUSPEND"))
                .andExpect(jsonPath("$.data.suspensionHistory[0].adminId").value(second.getId()))
                .andExpect(jsonPath("$.data.suspensionHistory[1].adminEmail").value(first.getEmail()))
                .andExpect(jsonPath("$.data.suspensionHistory[1].reason").value("Khóa lần đầu"));

        change(second, path + "/suspend", Map.of("reason", "Khóa lần hai"));
        entityManager.flush();
        entityManager.clear();
        var response = mvc.perform(get(path + HISTORY).header(HttpHeaders.AUTHORIZATION, bearer(first)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.suspensionHistory.length()").value(3))
                .andExpect(jsonPath("$.data.suspensionHistory[0].action").value("ACCOUNT_SUSPEND"))
                .andExpect(jsonPath("$.data.suspensionHistory[0].adminDisplayName").value(second.getDisplayName()))
                .andExpect(jsonPath("$.data.suspensionHistory[0].adminEmail").value(second.getEmail()))
                .andExpect(jsonPath("$.data.suspensionHistory[0].createdAt").isNotEmpty())
                .andExpect(jsonPath("$.data.suspensionHistory[0].changes").doesNotHaveJsonPath())
                .andReturn().getResponse();
        var data = json.readTree(response.getContentAsString()).get("data");
        assertThat(data.get("suspendedAt")).isEqualTo(data.get("suspensionHistory").get(0).get("createdAt"));
    }

    @Test
    void onlyAdminDetailExposesSuspensionHistoryForTheRequestedAccount() throws Exception {
        var admin = account("admin", AccountType.ADMIN);
        var customer = account("customer", AccountType.CUSTOMER);
        var provider = account("provider", AccountType.PROVIDER);
        String id = customer.getId().toString();
        audit.record(admin, "ACCOUNT_SUSPEND", "ACCOUNT", provider.getId().toString(), null, Map.of(), Instant.now());
        audit.record(admin, "ACCOUNT_SUSPEND", "OTHER", id, null, Map.of(), Instant.now());
        audit.record(admin, "OTHER", "ACCOUNT", id, null, Map.of(), Instant.now());

        mvc.perform(get(USERS + "/" + id).header(HttpHeaders.AUTHORIZATION, bearer(admin)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.suspensionHistory").doesNotHaveJsonPath());
        mvc.perform(get(USERS + "/" + id + HISTORY).header(HttpHeaders.AUTHORIZATION, bearer(admin)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.suspensionHistory").isEmpty());
        mvc.perform(get(USERS).header(HttpHeaders.AUTHORIZATION, bearer(admin)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.data.items[0].suspensionHistory").doesNotHaveJsonPath());
        for (var actor : new Account[]{customer, provider}) {
            mvc.perform(get(USERS + "/" + id + HISTORY).header(HttpHeaders.AUTHORIZATION, bearer(actor)))
                    .andExpect(status().isForbidden());
        }
    }

    private void change(Account admin, String path, Map<String, String> payload) throws Exception {
        var csrf = mvc.perform(get("/api/auth/csrf")).andExpect(status().isOk()).andReturn().getResponse();
        mvc.perform(post(path).header(HttpHeaders.AUTHORIZATION, bearer(admin))
                        .cookie(csrf.getCookie("XSRF-TOKEN"))
                        .header("X-XSRF-TOKEN", json.readTree(csrf.getContentAsString()).get("token").asString())
                        .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(payload)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.suspensionHistory").doesNotHaveJsonPath());
    }

    private String bearer(Account account) {
        return "Bearer " + tokens.issueAccess(account).getTokenValue();
    }

    private Account account(String name, AccountType type) {
        String email = name + "@example.test";
        var account = new Account();
        account.setEmailIdentity(identities.saveAndFlush(new EmailIdentity(email, type)));
        account.setEmail(email);
        account.setAccountType(type);
        account.setDisplayName(name);
        account.setPasswordHash("unused-test-fixture");
        account.setEmailVerifiedAt(Instant.now());
        account.setStatus(AccountStatus.ACTIVE);
        return accounts.saveAndFlush(account);
    }
}
