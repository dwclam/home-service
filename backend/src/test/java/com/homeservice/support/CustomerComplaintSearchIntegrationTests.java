package com.homeservice.support;

import com.homeservice.account.entity.Account;
import com.homeservice.account.enums.AccountStatus;
import com.homeservice.account.enums.AccountType;
import com.homeservice.account.repository.AccountRepository;
import com.homeservice.auth.entity.EmailIdentity;
import com.homeservice.auth.repository.EmailIdentityRepository;
import com.homeservice.auth.service.JwtTokenService;
import com.homeservice.chat.dto.request.SendMessageRequest;
import com.homeservice.support.dto.request.CreateComplaintRequest;
import com.homeservice.support.enums.ComplaintCategory;
import com.homeservice.support.service.ComplaintService;
import com.homeservice.support.service.SupportChatService;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class CustomerComplaintSearchIntegrationTests {
    @Autowired private MockMvc mvc;
    @Autowired private EntityManager entityManager;
    @Autowired private JwtTokenService tokens;
    @Autowired private AccountRepository accounts;
    @Autowired private EmailIdentityRepository identities;
    @Autowired private ComplaintService complaints;
    @Autowired private SupportChatService chat;

    @Test
    void searchesBeforePagingWithoutDuplicatesOrOtherCustomersMessages() throws Exception {
        Account owner = customer("owner@test.local");
        String authorization = "Bearer " + tokens.issueAccess(owner).getTokenValue();
        Long first = create(owner, "Kiểm tra giao dịch");
        for (String body : new String[]{"Mã GD_20%", "Xác nhận GD_20%", "Cảm ơn"}) {
            chat.sendCustomerMessage(owner.getId(), first, SendMessageRequest.builder().body(body).build());
        }
        entityManager.flush();
        Long second = create(owner, "Hỗ trợ GD_20%");
        create(owner, "Hỗ trợ GDx200");
        create(customer("another@test.local"), "Hỗ trợ GD_20%");

        for (int page = 0; page < 2; page++) {
            mvc.perform(get("/api/v1/customer/complaints").header("Authorization", authorization)
                            .param("keyword", " gd_20% ").param("status", "OPEN").param("category", "OTHER")
                            .param("size", "1").param("page", String.valueOf(page)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.data.totalElements").value(2))
                    .andExpect(jsonPath("$.data.items[0].id").value(page == 0 ? second : first));
        }
        mvc.perform(get("/api/v1/customer/complaints").header("Authorization", authorization)
                        .param("keyword", "GD_20%").param("category", "SERVICE"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totalElements").value(0));
    }

    private Long create(Account customer, String subject) {
        return complaints.createComplaintByCustomer(customer.getId(), CreateComplaintRequest.builder()
                .category(ComplaintCategory.OTHER).subject(subject).description("Nội dung cần hỗ trợ").build()).getId();
    }

    private Account customer(String email) {
        Account account = new Account();
        account.setEmailIdentity(identities.save(new EmailIdentity(email, AccountType.CUSTOMER)));
        account.setEmail(email);
        account.setDisplayName("Customer");
        account.setPhone("0901234567");
        account.setPasswordHash("test-hash");
        account.setEmailVerifiedAt(Instant.now());
        account.setAccountType(AccountType.CUSTOMER);
        account.setStatus(AccountStatus.ACTIVE);
        account.setMustChangePassword(false);
        return accounts.saveAndFlush(account);
    }
}
