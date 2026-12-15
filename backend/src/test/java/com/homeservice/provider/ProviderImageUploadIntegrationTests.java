package com.homeservice.provider;

import com.homeservice.account.entity.Account;
import com.homeservice.account.enums.AccountStatus;
import com.homeservice.account.enums.AccountType;
import com.homeservice.account.repository.AccountRepository;
import com.homeservice.auth.entity.EmailIdentity;
import com.homeservice.auth.repository.EmailIdentityRepository;
import com.homeservice.auth.service.JwtTokenService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.nio.charset.StandardCharsets;
import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:nestify-provider-upload;MODE=PostgreSQL;DB_CLOSE_DELAY=-1"
})
@AutoConfigureMockMvc
@ActiveProfiles("test")
class ProviderImageUploadIntegrationTests {

    private static final byte[] VALID_PNG_BYTES = new byte[]{
            (byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A,
            0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52
    };

    @Autowired
    private MockMvc mvc;

    @Autowired
    private AccountRepository accountRepository;

    @Autowired
    private EmailIdentityRepository emailIdentityRepository;

    @Autowired
    private JwtTokenService jwtTokenService;

    @Autowired
    private ObjectMapper objectMapper;

    private Account activeProvider;
    private Account activeCustomer;

    @BeforeEach
    void setUp() {
        accountRepository.deleteAll();
        emailIdentityRepository.deleteAll();

        activeProvider = createActiveAccount("upload-provider@example.test", AccountType.PROVIDER);
        activeCustomer = createActiveAccount("upload-customer@example.test", AccountType.CUSTOMER);
    }

    @Test
    void activeProviderCanUploadImageAndAnyoneCanFetchItPublicly() throws Exception {
        String providerJwt = jwtTokenService.issueAccess(activeProvider).getTokenValue();
        MockMultipartFile pngFile = new MockMultipartFile(
                "file",
                "may-giat.png",
                MediaType.IMAGE_PNG_VALUE,
                VALID_PNG_BYTES
        );

        MvcResult uploadResult = mvc.perform(multipart("/api/v1/provider/uploads/images")
                        .file(pngFile)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + providerJwt))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.contentType").value("image/png"))
                .andExpect(jsonPath("$.data.size").value(VALID_PNG_BYTES.length))
                .andReturn();

        JsonNode root = objectMapper.readTree(uploadResult.getResponse().getContentAsString());
        String uploadedUrl = root.path("data").path("url").asText();
        assertThat(uploadedUrl).matches("^/api/uploads/[a-fA-F0-9-]{36}\\.png$");

        mvc.perform(get(uploadedUrl))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.IMAGE_PNG))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(content().bytes(VALID_PNG_BYTES));
    }

    @Test
    void unauthenticatedAndCustomerRequestsAreRejected() throws Exception {
        MockMultipartFile pngFile = new MockMultipartFile(
                "file",
                "sample.png",
                MediaType.IMAGE_PNG_VALUE,
                VALID_PNG_BYTES
        );

        // Without Bearer token and without CSRF token -> rejected by CSRF filter (403)
        mvc.perform(multipart("/api/v1/provider/uploads/images").file(pngFile))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("CSRF_INVALID"));

        // With valid CSRF token but without Bearer token -> rejected by auth filter (401)
        MvcResult csrfRes = mvc.perform(get("/api/auth/csrf")).andExpect(status().isOk()).andReturn();
        JsonNode csrfJson = objectMapper.readTree(csrfRes.getResponse().getContentAsString());
        mvc.perform(multipart("/api/v1/provider/uploads/images")
                        .file(pngFile)
                        .cookie(csrfRes.getResponse().getCookie("XSRF-TOKEN"))
                        .header(csrfJson.get("headerName").asText(), csrfJson.get("token").asText()))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("AUTHENTICATION_REQUIRED"));

        String customerJwt = jwtTokenService.issueAccess(activeCustomer).getTokenValue();
        mvc.perform(multipart("/api/v1/provider/uploads/images")
                        .file(pngFile)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + customerJwt))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("ACCESS_DENIED"));
    }

    @Test
    void disguisedNonImageFileIsRejectedByMagicBytesCheck() throws Exception {
        String providerJwt = jwtTokenService.issueAccess(activeProvider).getTokenValue();
        MockMultipartFile fakeImage = new MockMultipartFile(
                "file",
                "evil.jpg",
                MediaType.IMAGE_JPEG_VALUE,
                "<svg><script>alert(1)</script></svg>".getBytes(StandardCharsets.UTF_8)
        );

        mvc.perform(multipart("/api/v1/provider/uploads/images")
                        .file(fakeImage)
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + providerJwt))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("BUSINESS_ERROR"));
    }

    @Test
    void invalidFileNameOnPublicServeReturnsNotFound() throws Exception {
        mvc.perform(get("/api/uploads/not-a-valid-uuid.png"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("NOT_FOUND"));
    }

    private Account createActiveAccount(String email, AccountType type) {
        EmailIdentity identity = new EmailIdentity();
        identity.setEmail(email);
        identity.setAccountType(type);
        emailIdentityRepository.save(identity);

        Account account = new Account();
        account.setEmail(email);
        account.setAccountType(type);
        account.setPasswordHash("hashed-password");
        account.setDisplayName("Test " + type.name());
        account.setStatus(AccountStatus.ACTIVE);
        account.setEmailVerifiedAt(Instant.now());
        account.setMustChangePassword(false);
        return accountRepository.save(account);
    }
}
