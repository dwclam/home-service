package com.homeservice.auth.service;

import com.homeservice.account.entity.Account;
import com.homeservice.account.enums.AccountStatus;
import com.homeservice.account.enums.AccountType;
import com.homeservice.account.repository.AccountRepository;
import com.homeservice.auth.dto.request.RegisterCustomerRequest;
import com.homeservice.auth.dto.response.AccountResponse;
import com.homeservice.auth.dto.response.FirstPasswordChangeResponse;
import com.homeservice.auth.dto.response.ForgotPasswordResponse;
import com.homeservice.auth.dto.response.PasswordResetResponse;
import com.homeservice.auth.dto.response.RegistrationResponse;
import com.homeservice.auth.entity.EmailChallenge;
import com.homeservice.auth.entity.EmailIdentity;
import com.homeservice.auth.enums.EmailChallengePurpose;
import com.homeservice.auth.exception.AuthException;
import com.homeservice.auth.exception.InvalidOtpException;
import com.homeservice.auth.repository.EmailChallengeRepository;
import com.homeservice.auth.repository.EmailIdentityRepository;
import com.homeservice.common.exception.DataConflictException;
import com.homeservice.config.properties.AuthProperties;
import com.homeservice.integration.mail.EmailService;
import com.homeservice.provider.enums.ProviderApplicationStatus;
import com.homeservice.provider.repository.ProviderApplicationRepository;
import com.homeservice.provider.repository.ProviderProfileRepository;
import com.homeservice.security.LoginRateLimiter;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Clock;
import java.time.Instant;

@Service
public class CustomerAuthService {
    private static final String PASSWORD_RESET_SENT_MESSAGE =
            "Nếu email hợp lệ và thuộc tài khoản đang hoạt động, hệ thống đã gửi mã xác thực đặt lại mật khẩu.";
    private static final String PASSWORD_RESET_COMPLETED_MESSAGE =
            "Đặt lại mật khẩu thành công. Vui lòng đăng nhập bằng mật khẩu mới.";

    private final AccountRepository accounts;
    private final EmailIdentityRepository identities;
    private final EmailChallengeRepository challenges;
    private final RefreshTokenService refreshTokens;
    private final PasswordEncoder passwords;
    private final EmailService email;
    private final TokenService tokens;
    private final AuthProperties properties;
    private final Clock clock;
    private final PendingRegistrationCleanup cleanup;
    private final PendingRegistrationPolicy pendingPolicy;
    private final ProviderApplicationRepository applications;
    private final ProviderProfileRepository profiles;
    private final JwtTokenService jwt;
    private final LoginRateLimiter loginRateLimiter;
    private final String dummyPasswordHash;

    public CustomerAuthService(AccountRepository accounts, EmailIdentityRepository identities,
                               EmailChallengeRepository challenges, RefreshTokenService refreshTokens,
                               PasswordEncoder passwords, EmailService email, TokenService tokens,
                               AuthProperties properties, Clock clock, PendingRegistrationCleanup cleanup,
                               PendingRegistrationPolicy pendingPolicy, ProviderApplicationRepository applications,
                               ProviderProfileRepository profiles, JwtTokenService jwt, LoginRateLimiter loginRateLimiter) {
        this.accounts = accounts;
        this.identities = identities;
        this.challenges = challenges;
        this.refreshTokens = refreshTokens;
        this.passwords = passwords;
        this.email = email;
        this.tokens = tokens;
        this.properties = properties;
        this.clock = clock;
        this.cleanup = cleanup;
        this.pendingPolicy = pendingPolicy;
        this.applications = applications;
        this.profiles = profiles;
        this.jwt = jwt;
        this.loginRateLimiter = loginRateLimiter;
        this.dummyPasswordHash = passwords.encode(tokens.generateRandomValue());
    }

    @Transactional
    public RegistrationResponse register(RegisterCustomerRequest request) {
        validatePasswordLength(request.getPassword());
        cleanup.cleanupLocked(request.getEmail());
        EmailIdentity identity = cleanup.reserve(request.getEmail(), AccountType.CUSTOMER);
        if (identity.getAccountType() != AccountType.CUSTOMER || applications.existsByEmail(request.getEmail())) {
            throw emailAlreadyUsed();
        }
        Account account = accounts.findByEmailForUpdate(request.getEmail()).orElse(null);
        EmailChallenge previous = null;
        if (account != null) {
            if (account.getAccountType() != AccountType.CUSTOMER
                    || account.getStatus() != AccountStatus.PENDING_EMAIL) {
                throw emailAlreadyUsed();
            }
            previous = latestChallenge(account);
            requireResendInterval(previous);
        } else {
            account = new Account();
            account.setCreatedAt(clock.instant());
            account.setEmail(identity.getEmail());
            account.setAccountType(AccountType.CUSTOMER);
            account.setEmailIdentity(identity);
            account.setStatus(AccountStatus.PENDING_EMAIL);
        }
        account.setPasswordHash(passwords.encode(request.getPassword()));
        account.setDisplayName(request.getDisplayName());
        account.setPhone(request.getPhone());
        account.setEmailVerifiedAt(null);
        accounts.saveAndFlush(account);
        return issueOtp(account, previous, tokens.generateRandomValue());
    }

    @Transactional
    public RegistrationResponse resendVerification(String emailAddress, String registrationToken) {
        Account account = pendingCustomer(emailAddress);
        EmailChallenge previous = latestChallenge(account);
        if (!matchesRegistrationToken(previous, registrationToken)) throw invalidRegistration();
        requireResendInterval(previous);
        // Resend belongs to the same registration; it must not give another client its token.
        return issueOtp(account, previous, registrationToken);
    }

    @Transactional(noRollbackFor = InvalidOtpException.class)
    public AccountResponse verifyEmail(String emailAddress, String code, String registrationToken) {
        // Serializes verify/resend for the same account, including concurrent wrong guesses.
        Account account = pendingCustomer(emailAddress);
        EmailChallenge challenge = latestChallenge(account);
        Instant now = clock.instant();
        if (challenge == null || !challenge.getEmail().equals(account.getEmail())
                || challenge.getSentAt() == null || challenge.getConsumedAt() != null
                || !challenge.getExpiresAt().isAfter(now)) {
            throw new InvalidOtpException(false);
        }
        // A correct OTP from a newer registration must not activate credentials in an older form.
        // Check before counting guesses so stale/foreign tokens cannot exhaust the current OTP.
        if (!matchesRegistrationToken(challenge, registrationToken)) throw invalidRegistration();
        if (challenge.getAttemptCount() >= properties.otpMaxAttempts()) {
            throw new InvalidOtpException(true);
        }
        if (challenge.getInvalidatedAt() != null) {
            throw new InvalidOtpException(false);
        }
        if (!passwords.matches(code, challenge.getCodeHash())) {
            int attempts = challenge.getAttemptCount() + 1;
            challenge.setAttemptCount(attempts);
            boolean exhausted = attempts >= properties.otpMaxAttempts();
            if (exhausted) {
                challenge.setInvalidatedAt(now);
            }
            // This exception commits only this transaction's attempt counter/invalidation.
            throw new InvalidOtpException(exhausted);
        }
        challenge.setConsumedAt(now);
        account.setEmailVerifiedAt(now);
        account.setStatus(AccountStatus.ACTIVE);
        return AccountResponse.from(account);
    }

    @Transactional
    public RefreshTokenService.TokenPair login(String emailAddress, String password, String previousToken) {
        return authenticate(emailAddress, password, previousToken, AccountType.CUSTOMER);
    }

    @Transactional
    public RefreshTokenService.TokenPair loginAdmin(String emailAddress, String password, String previousToken) {
        return authenticate(emailAddress, password, previousToken, AccountType.ADMIN);
    }

    @Transactional
    public ProviderLoginResult loginProvider(String emailAddress, String password, String previousToken) {
        Account account = authenticateCredentials(emailAddress, password, AccountType.PROVIDER);
        requireActiveVerified(account);
        requireApprovedProviderProfile(account);
        account.setLastLoginAt(clock.instant());
        if (Boolean.TRUE.equals(account.getMustChangePassword())) {
            Jwt token = jwt.issueFirstPasswordChange(account.getId());
            return new ProviderLoginResult(null,
                    new FirstPasswordChangeResponse(token.getTokenValue(), token.getExpiresAt()));
        }
        return new ProviderLoginResult(refreshTokens.issueOnLogin(account, previousToken), null);
    }

    @Transactional
    public RefreshTokenService.TokenPair changeFirstPassword(Long accountId, String currentPassword,
                                                              String newPassword, String clientIp) {
        validatePasswordLength(currentPassword);
        validatePasswordLength(newPassword);
        // ADM-06 takes this same account lock before replacing its hash or revoking tokens.
        Account account = accounts.findByIdForUpdate(accountId)
                .filter(candidate -> candidate.getAccountType() == AccountType.PROVIDER)
                .orElseThrow(() -> new AuthException(HttpStatus.UNAUTHORIZED, "PASSWORD_CHANGE_TOKEN_INVALID",
                        "Mã đổi mật khẩu không hợp lệ hoặc đã hết hạn."));
        requireActiveVerified(account);
        requireApprovedProviderProfile(account);
        if (!Boolean.TRUE.equals(account.getMustChangePassword())) {
            throw new AuthException(HttpStatus.CONFLICT, "PASSWORD_CHANGE_NOT_REQUIRED",
                    "Tài khoản đã đổi mật khẩu lần đầu.");
        }
        loginRateLimiter.check(account.getEmail(), clientIp);
        if (!passwords.matches(currentPassword, account.getPasswordHash())) {
            throw invalidCredentials();
        }
        if (passwords.matches(newPassword, account.getPasswordHash())) {
            throw new AuthException(HttpStatus.BAD_REQUEST, "PASSWORD_UNCHANGED",
                    "Mật khẩu mới phải khác mật khẩu hiện tại.");
        }
        account.setPasswordHash(passwords.encode(newPassword));
        account.setMustChangePassword(false);
        return refreshTokens.issueAfterPasswordChange(account);
    }

    @Transactional
    public ForgotPasswordResponse requestPasswordReset(String emailAddress) {
        Instant now = clock.instant();
        ForgotPasswordResponse genericResponse = new ForgotPasswordResponse(
                PASSWORD_RESET_SENT_MESSAGE,
                now.plus(properties.otpResendInterval()));

        Account account = accounts.findByEmailForUpdate(emailAddress).orElse(null);
        if (!isEligibleForPasswordReset(account)) {
            return genericResponse;
        }

        EmailChallenge previous = latestResetChallenge(account);
        if (previous != null && previous.getSentAt() != null
                && now.isBefore(previous.getSentAt().plus(properties.otpResendInterval()))) {
            // Suppress duplicate sends silently inside the cooldown window to avoid email enumeration.
            return genericResponse;
        }

        String code;
        do {
            code = tokens.generateOtp();
        } while (previous != null && passwords.matches(code, previous.getCodeHash()));

        EmailChallenge challenge = new EmailChallenge();
        challenge.setEmail(account.getEmail());
        challenge.setAccount(account);
        challenge.setPurpose(EmailChallengePurpose.RESET_PASSWORD);
        challenge.setCodeHash(passwords.encode(code));
        challenge.setRegistrationTokenHash(null);

        // Delivery is synchronous; SMTP failure rolls back without invalidating an active previous OTP.
        email.sendPasswordResetEmail(account.getEmail(), code);
        Instant sentAt = clock.instant();
        if (previous != null && previous.getConsumedAt() == null && previous.getInvalidatedAt() == null) {
            previous.setInvalidatedAt(sentAt);
        }
        challenge.setSentAt(sentAt);
        challenge.setExpiresAt(sentAt.plus(properties.otpTtl()));
        challenges.save(challenge);

        return new ForgotPasswordResponse(PASSWORD_RESET_SENT_MESSAGE, sentAt.plus(properties.otpResendInterval()));
    }

    @Transactional(noRollbackFor = InvalidOtpException.class)
    public PasswordResetResponse resetPassword(String emailAddress, String code, String newPassword) {
        validatePasswordLength(newPassword);
        Account account = accounts.findByEmailForUpdate(emailAddress).orElse(null);
        if (!isEligibleForPasswordReset(account)) {
            passwords.matches(code, dummyPasswordHash);
            throw new InvalidOtpException(false);
        }

        EmailChallenge challenge = latestResetChallenge(account);
        Instant now = clock.instant();
        if (challenge == null || !challenge.getEmail().equals(account.getEmail())
                || challenge.getSentAt() == null || challenge.getConsumedAt() != null
                || !challenge.getExpiresAt().isAfter(now)) {
            throw new InvalidOtpException(false);
        }
        if (challenge.getAttemptCount() >= properties.otpMaxAttempts()) {
            throw new InvalidOtpException(true);
        }
        if (challenge.getInvalidatedAt() != null) {
            throw new InvalidOtpException(false);
        }
        if (!passwords.matches(code, challenge.getCodeHash())) {
            int attempts = challenge.getAttemptCount() + 1;
            challenge.setAttemptCount(attempts);
            boolean exhausted = attempts >= properties.otpMaxAttempts();
            if (exhausted) {
                challenge.setInvalidatedAt(now);
            }
            // Commits attempt increment and exhaustion invalidation even though the request fails.
            throw new InvalidOtpException(exhausted);
        }
        if (passwords.matches(newPassword, account.getPasswordHash())) {
            throw new AuthException(HttpStatus.BAD_REQUEST, "PASSWORD_UNCHANGED",
                    "Mật khẩu mới phải khác mật khẩu hiện tại.");
        }

        challenge.setConsumedAt(now);
        account.setPasswordHash(passwords.encode(newPassword));
        if (Boolean.TRUE.equals(account.getMustChangePassword())) {
            account.setMustChangePassword(false);
        }
        refreshTokens.revokeAllForAccount(account.getId());
        return new PasswordResetResponse(PASSWORD_RESET_COMPLETED_MESSAGE);
    }

    // The endpoint chooses the expected role; clients never supply it in the login body.
    private RefreshTokenService.TokenPair authenticate(String emailAddress, String password, String previousToken,
                                                       AccountType expectedType) {
        Account account = authenticateCredentials(emailAddress, password, expectedType);
        requireActiveVerified(account);
        requirePasswordChanged(account);
        account.setLastLoginAt(clock.instant());
        return refreshTokens.issueOnLogin(account, previousToken);
    }

    private Account authenticateCredentials(String emailAddress, String password, AccountType expectedType) {
        validatePasswordLength(password);
        Account account = accounts.findByEmailForUpdate(emailAddress).orElse(null);
        boolean matches = passwords.matches(password,
                account == null ? dummyPasswordHash : account.getPasswordHash());
        if (account == null || !matches || account.getAccountType() != expectedType) {
            throw invalidCredentials();
        }
        return account;
    }

    private AuthException invalidCredentials() {
        return new AuthException(HttpStatus.UNAUTHORIZED, "INVALID_CREDENTIALS", "Email hoặc mật khẩu không đúng.");
    }

    private void requireActiveVerified(Account account) {
        if (account.getStatus() == AccountStatus.SUSPENDED) {
            throw new AuthException(HttpStatus.FORBIDDEN, "ACCOUNT_SUSPENDED", "Tài khoản đang bị khóa.");
        }
        if (account.getStatus() != AccountStatus.ACTIVE || account.getEmailVerifiedAt() == null) {
            throw new AuthException(HttpStatus.FORBIDDEN, "EMAIL_NOT_VERIFIED", "Vui lòng xác thực email trước khi đăng nhập.");
        }
    }

    private void requirePasswordChanged(Account account) {
        if (Boolean.TRUE.equals(account.getMustChangePassword())) {
            throw new AuthException(HttpStatus.FORBIDDEN, "PASSWORD_CHANGE_REQUIRED", "Tài khoản cần đổi mật khẩu.");
        }
    }

    private void requireApprovedProviderProfile(Account account) {
        if (!profiles.existsByAccountIdAndApplication_StatusAndApplication_Email(
                account.getId(), ProviderApplicationStatus.APPROVED, account.getEmail())) {
            throw new DataConflictException("Dữ liệu hồ sơ và tài khoản nhà cung cấp không nhất quán.");
        }
    }

    @Transactional(readOnly = true)
    public AccountResponse currentAccount(Long accountId) {
        Account account = accounts.findById(accountId).orElseThrow(() ->
                new AuthException(HttpStatus.UNAUTHORIZED, "AUTHENTICATION_REQUIRED", "Vui lòng đăng nhập."));
        if (account.getAccountType() == AccountType.PROVIDER) {
            requireActiveVerified(account);
            requirePasswordChanged(account);
            requireApprovedProviderProfile(account);
        }
        return AccountResponse.from(account);
    }

    private Account pendingCustomer(String emailAddress) {
        EmailIdentity identity = identities.findByEmailForUpdate(emailAddress).orElseThrow(this::notPending);
        Account account = accounts.findByEmailForUpdate(emailAddress).orElseThrow(this::notPending);
        if (identity.getAccountType() != AccountType.CUSTOMER || account.getAccountType() != AccountType.CUSTOMER
                || account.getStatus() != AccountStatus.PENDING_EMAIL || pendingPolicy.expired(account.getCreatedAt())) {
            throw notPending();
        }
        return account;
    }

    private AuthException notPending() {
        return new AuthException(HttpStatus.BAD_REQUEST, "VERIFICATION_NOT_AVAILABLE",
                "Không có tài khoản khách hàng đang chờ xác thực với email này.");
    }

    private EmailChallenge latestChallenge(Account account) {
        return challenges.findFirstByAccountIdAndPurposeOrderByIdDesc(account.getId(),
                EmailChallengePurpose.REGISTER_CUSTOMER).orElse(null);
    }

    private EmailChallenge latestResetChallenge(Account account) {
        return challenges.findFirstByAccountIdAndPurposeOrderByIdDesc(account.getId(),
                EmailChallengePurpose.RESET_PASSWORD).orElse(null);
    }

    private boolean isEligibleForPasswordReset(Account account) {
        if (account == null || account.getStatus() != AccountStatus.ACTIVE || account.getEmailVerifiedAt() == null) {
            return false;
        }
        return switch (account.getAccountType()) {
            case CUSTOMER -> true;
            case PROVIDER -> profiles.existsByAccountIdAndApplication_StatusAndApplication_Email(
                    account.getId(), ProviderApplicationStatus.APPROVED, account.getEmail());
            case ADMIN -> false;
        };
    }

    private void requireResendInterval(EmailChallenge previous) {
        if (previous != null && previous.getSentAt() != null
                && clock.instant().isBefore(previous.getSentAt().plus(properties.otpResendInterval()))) {
            throw new AuthException(HttpStatus.TOO_MANY_REQUESTS, "OTP_RESEND_TOO_SOON",
                    "Vui lòng chờ trước khi yêu cầu mã xác thực mới.");
        }
    }

    private boolean matchesRegistrationToken(EmailChallenge challenge, String rawToken) {
        if (challenge == null || challenge.getRegistrationTokenHash() == null
                || rawToken == null || rawToken.length() != 43) return false;
        return MessageDigest.isEqual(
                challenge.getRegistrationTokenHash().getBytes(StandardCharsets.US_ASCII),
                tokens.hashToken(rawToken).getBytes(StandardCharsets.US_ASCII));
    }

    private AuthException invalidRegistration() {
        return new AuthException(HttpStatus.BAD_REQUEST, "REGISTRATION_INVALID",
                "Lần đăng ký không còn hợp lệ. Vui lòng đăng ký lại.");
    }

    private AuthException emailAlreadyUsed() {
        return new AuthException(HttpStatus.CONFLICT, "EMAIL_ALREADY_USED", "Email đã được đăng ký.");
    }

    private RegistrationResponse issueOtp(Account account, EmailChallenge previous, String registrationToken) {
        String code;
        do {
            code = tokens.generateOtp();
        } while (previous != null && passwords.matches(code, previous.getCodeHash()));
        EmailChallenge challenge = new EmailChallenge();
        challenge.setEmail(account.getEmail());
        challenge.setAccount(account);
        challenge.setPurpose(EmailChallengePurpose.REGISTER_CUSTOMER);
        challenge.setCodeHash(passwords.encode(code));
        challenge.setRegistrationTokenHash(tokens.hashToken(registrationToken));
        // Sending is synchronous; a delivery failure rolls back the account/challenge changes.
        email.sendVerificationEmail(account.getEmail(), code);
        Instant sentAt = clock.instant();
        if (previous != null && previous.getConsumedAt() == null && previous.getInvalidatedAt() == null) {
            previous.setInvalidatedAt(sentAt);
        }
        challenge.setSentAt(sentAt);
        challenge.setExpiresAt(pendingPolicy.otpExpiry(sentAt, account.getCreatedAt()));
        challenges.save(challenge);
        return new RegistrationResponse(account.getEmail(), registrationToken, challenge.getExpiresAt(),
                sentAt.plus(properties.otpResendInterval()));
    }

    private void validatePasswordLength(String password) {
        if (password.getBytes(StandardCharsets.UTF_8).length > 72) {
            throw new AuthException(HttpStatus.BAD_REQUEST, "PASSWORD_TOO_LONG", "Mật khẩu được phép tối đa 72 byte UTF-8.");
        }
    }

    public record ProviderLoginResult(RefreshTokenService.TokenPair tokenPair,
                                      FirstPasswordChangeResponse passwordChange) {}
}
