package com.homeservice.payment.gateway.vnpay;

import com.homeservice.payment.config.PaymentConfig;
import com.homeservice.payment.config.PaymentProperties;
import com.homeservice.payment.exception.PaymentException;
import com.homeservice.payment.gateway.GatewayNotificationResult;
import com.homeservice.payment.enums.PaymentStatus;
import com.homeservice.payment.gateway.GatewayOutcome;
import com.homeservice.payment.gateway.GatewayPaymentUrlRequest;
import com.homeservice.payment.gateway.GatewayPaymentUrlResult;
import com.homeservice.payment.gateway.GatewayQueryRequest;
import com.homeservice.payment.gateway.GatewayVerificationFailure;
import com.homeservice.payment.util.GatewayPayloadSanitizer;
import com.homeservice.payment.util.PaymentLogSanitizer;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.http.HttpStatus;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.URLDecoder;
import java.net.http.HttpClient;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * PAY-03 verification suite (offline, zero real credentials or external network):
 * - PaymentProperties & PaymentConfig validation (disabled vs enabled, sandbox vs live guards, secret redaction)
 * - VnpayMoneyUtil overflow and fractional-VND protection
 * - VnpayTimeUtil strict GMT+7 yyyyMMddHHmmss conversion & VnpayTextUtil ASCII/IP normalization
 * - VnpaySigner & VnpayGatewayAdapter PAY URL creation and IPN verification
 * - VnpayGatewayAdapter QueryDR real HTTP JSON roundtrip, signature verification, status mapping, and read timeout
 */
class VnpayGatewayAdapterTests {

    private static final String SAMPLE_TMN_CODE = "TESTTMN1";
    private static final String SAMPLE_SECRET = "SAMPLETESTSECRETKEY1234567890ABCDEF";
    private static final ObjectMapper OBJECT_MAPPER = new ObjectMapper();
    private static final Instant FIXED_NOW = Instant.parse("2026-12-04T10:00:00Z"); // 2026-12-04 17:00:00 GMT+7
    private static final Clock FIXED_CLOCK = Clock.fixed(FIXED_NOW, ZoneOffset.UTC);

    // =========================================================================
    // 1. Configuration validation & sandbox/live separation
    // =========================================================================

    @Test
    void configAllowsDisabledWithoutCredentialsAndFailsFastWhenEnabledWithBadConfig() {
        // Disabled with empty credentials -> valid (auth & booking keep running)
        PaymentProperties disabled = new PaymentProperties();
        disabled.setEnabled(false);
        PaymentConfig.validateIfEnabled(disabled);

        // Enabled with missing credentials -> fails clearly without leaking secret
        PaymentProperties missingCreds = new PaymentProperties();
        missingCreds.setEnabled(true);
        assertThatThrownBy(() -> PaymentConfig.validateIfEnabled(missingCreds))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("VNPAY_TMN_CODE")
                .hasMessageContaining("VNPAY_HASH_SECRET");

        // Placeholder secret rejected and never echoed
        PaymentProperties placeholder = validSandboxProperties();
        placeholder.getVnpay().setHashSecret("YOUR_VNPAY_HASH_SECRET_HERE");
        assertThatThrownBy(() -> PaymentConfig.validateIfEnabled(placeholder))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("VNPAY_HASH_SECRET")
                .hasMessageNotContaining("YOUR_VNPAY_HASH_SECRET_HERE");

        // Short secret rejected without leaking secret value
        PaymentProperties shortSecret = validSandboxProperties();
        shortSecret.getVnpay().setHashSecret("short-key");
        assertThatThrownBy(() -> PaymentConfig.validateIfEnabled(shortSecret))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("quá ngắn")
                .hasMessageNotContaining("short-key");

        // Sandbox pointing at live host rejected
        PaymentProperties sandboxToLive = validSandboxProperties();
        sandboxToLive.getVnpay().setPayUrl("https://pay.vnpayment.vn/vpcpay.html");
        assertThatThrownBy(() -> PaymentConfig.validateIfEnabled(sandboxToLive))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("host live");

        // Live pointing at sandbox host or missing HTTPS IPN rejected
        PaymentProperties liveToSandbox = validSandboxProperties();
        liveToSandbox.getVnpay().setEnvironment("live");
        assertThatThrownBy(() -> PaymentConfig.validateIfEnabled(liveToSandbox))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("host sandbox")
                .hasMessageContaining("VNPAY_IPN_URL");

        // Public IPN URL cannot be localhost or http
        PaymentProperties localhostIpn = validSandboxProperties();
        localhostIpn.getVnpay().setIpnUrl("https://localhost:8080/api/payments/vnpay/ipn");
        assertThatThrownBy(() -> PaymentConfig.validateIfEnabled(localhostIpn))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("localhost");

        // Return URL or frontend result URL with pre-existing query string rejected
        PaymentProperties badReturn = validSandboxProperties();
        badReturn.getVnpay().setReturnUrl("https://api.nestify.example/api/payments/vnpay/return?foo=1");
        assertThatThrownBy(() -> PaymentConfig.validateIfEnabled(badReturn))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("query string");

        PaymentProperties badFrontend = validSandboxProperties();
        badFrontend.getVnpay().setFrontendResultUrl("https://nestify.example/payments/result?tab=1");
        assertThatThrownBy(() -> PaymentConfig.validateIfEnabled(badFrontend))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("query string");

        // Valid sandbox for local dev (without IPN URL) and deployed demo (with HTTPS IPN + domain URLs)
        PaymentProperties localSandbox = validSandboxProperties();
        PaymentConfig.validateIfEnabled(localSandbox);

        PaymentProperties deployedSandbox = validSandboxProperties();
        deployedSandbox.getVnpay().setReturnUrl("https://api.nestify.example/api/payments/vnpay/return");
        deployedSandbox.getVnpay().setIpnUrl("https://api.nestify.example/api/payments/vnpay/ipn");
        deployedSandbox.getVnpay().setFrontendResultUrl("https://nestify.example/payments/result");
        PaymentConfig.validateIfEnabled(deployedSandbox);

        // toString redacts hashSecret
        assertThat(deployedSandbox.getVnpay().toString())
                .contains("[REDACTED]")
                .doesNotContain(SAMPLE_SECRET);
    }

    @Test
    void springBootContextFailsFastOnInvalidEnabledConfigAndBootsCleanlyWhenDisabledOrValid() {
        ApplicationContextRunner runner = new ApplicationContextRunner()
                .withUserConfiguration(PaymentConfig.class);

        runner.withPropertyValues("app.payment.enabled=false")
                .run(ctx -> {
                    assertThat(ctx).hasNotFailed();
                    assertThat(ctx).hasSingleBean(PaymentProperties.class);
                    assertThat(ctx.getBean(PaymentProperties.class).isEnabled()).isFalse();
                });

        runner.withPropertyValues(
                "app.payment.enabled=true",
                "app.payment.vnpay.environment=sandbox"
        ).run(ctx -> assertThat(ctx).hasFailed());

        runner.withPropertyValues(
                "app.payment.enabled=true",
                "app.payment.vnpay.environment=sandbox",
                "app.payment.vnpay.tmn-code=" + SAMPLE_TMN_CODE,
                "app.payment.vnpay.hash-secret=" + SAMPLE_SECRET,
                "app.payment.vnpay.pay-url=https://sandbox.vnpaytest.vn/paymentv2/vpcpay.html",
                "app.payment.vnpay.query-url=https://sandbox.vnpaytest.vn/merchant_webapi/api/transaction",
                "app.payment.vnpay.return-url=https://api.nestify.example/api/payments/vnpay/return",
                "app.payment.vnpay.ipn-url=https://api.nestify.example/api/payments/vnpay/ipn",
                "app.payment.vnpay.frontend-result-url=https://nestify.example/payments/result"
        ).run(ctx -> {
            assertThat(ctx).hasNotFailed();
            PaymentProperties props = ctx.getBean(PaymentProperties.class);
            assertThat(props.isEnabled()).isTrue();
            assertThat(props.getVnpay().getNormalizedEnvironment()).isEqualTo("sandbox");
        });
    }

    @Test
    void publicDeploymentConfigRejectsLocalhostAndMissingIpnEvenInSandbox() {
        // Local dev (sandbox + localhost + no prod profile + empty ipnUrl) -> still passes
        PaymentProperties localSandbox = validSandboxProperties();
        PaymentConfig.validateIfEnabled(localSandbox, false);

        // prod profile + enabled=true + sandbox + localhost URLs & missing ipnUrl -> fails fast
        assertThatThrownBy(() -> PaymentConfig.validateIfEnabled(localSandbox, true))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("app.payment.vnpay.return-url")
                .hasMessageContaining("app.payment.vnpay.frontend-result-url")
                .hasMessageContaining("VNPAY_IPN_URL");

        // Even https://localhost is rejected under prod profile
        PaymentProperties httpsLocalhostInProd = validSandboxProperties();
        httpsLocalhostInProd.getVnpay().setReturnUrl("https://localhost:8080/api/payments/vnpay/return");
        httpsLocalhostInProd.getVnpay().setFrontendResultUrl("https://127.0.0.1:5173/payments/result");
        httpsLocalhostInProd.getVnpay().setIpnUrl("https://api.nestify.example/api/payments/vnpay/ipn");
        assertThatThrownBy(() -> PaymentConfig.validateIfEnabled(httpsLocalhostInProd, true))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("app.payment.vnpay.return-url")
                .hasMessageContaining("app.payment.vnpay.frontend-result-url");

        // Public returnUrl combined with localhost frontendResultUrl or missing ipnUrl -> fails fast even without prod profile
        PaymentProperties mixedPublicReturn = validSandboxProperties();
        mixedPublicReturn.getVnpay().setReturnUrl("https://api.nestify.example/api/payments/vnpay/return");
        assertThatThrownBy(() -> PaymentConfig.validateIfEnabled(mixedPublicReturn, false))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("app.payment.vnpay.frontend-result-url")
                .hasMessageContaining("VNPAY_IPN_URL");

        // Public frontendResultUrl combined with localhost returnUrl -> fails fast even without prod profile
        PaymentProperties mixedPublicFrontend = validSandboxProperties();
        mixedPublicFrontend.getVnpay().setFrontendResultUrl("https://nestify.example/payments/result");
        assertThatThrownBy(() -> PaymentConfig.validateIfEnabled(mixedPublicFrontend, false))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("app.payment.vnpay.return-url")
                .hasMessageContaining("VNPAY_IPN_URL");

        // prod profile + sandbox + complete public HTTPS URLs -> passes
        PaymentProperties validProdSandbox = validSandboxProperties();
        validProdSandbox.getVnpay().setReturnUrl("https://api.nestify.example/api/payments/vnpay/return");
        validProdSandbox.getVnpay().setFrontendResultUrl("https://nestify.example/payments/result");
        validProdSandbox.getVnpay().setIpnUrl("https://api.nestify.example/api/payments/vnpay/ipn");
        PaymentConfig.validateIfEnabled(validProdSandbox, true);

        // Verify Spring Environment active profile "prod" is wired into paymentPropertiesValidator bean
        ApplicationContextRunner runner = new ApplicationContextRunner()
                .withUserConfiguration(PaymentConfig.class);

        runner.withPropertyValues(
                "spring.profiles.active=prod",
                "app.payment.enabled=true",
                "app.payment.vnpay.environment=sandbox",
                "app.payment.vnpay.tmn-code=" + SAMPLE_TMN_CODE,
                "app.payment.vnpay.hash-secret=" + SAMPLE_SECRET,
                "app.payment.vnpay.pay-url=https://sandbox.vnpaytest.vn/paymentv2/vpcpay.html",
                "app.payment.vnpay.query-url=https://sandbox.vnpaytest.vn/merchant_webapi/api/transaction",
                "app.payment.vnpay.return-url=http://localhost:8080/api/payments/vnpay/return",
                "app.payment.vnpay.frontend-result-url=http://localhost:5173/payments/result"
        ).run(ctx -> {
            assertThat(ctx).hasFailed();
            assertThat(ctx.getStartupFailure())
                    .hasMessageContaining("app.payment.vnpay.return-url")
                    .hasMessageContaining("VNPAY_IPN_URL");
        });

        runner.withPropertyValues(
                "spring.profiles.active=prod",
                "app.payment.enabled=true",
                "app.payment.vnpay.environment=sandbox",
                "app.payment.vnpay.tmn-code=" + SAMPLE_TMN_CODE,
                "app.payment.vnpay.hash-secret=" + SAMPLE_SECRET,
                "app.payment.vnpay.pay-url=https://sandbox.vnpaytest.vn/paymentv2/vpcpay.html",
                "app.payment.vnpay.query-url=https://sandbox.vnpaytest.vn/merchant_webapi/api/transaction",
                "app.payment.vnpay.return-url=https://api.nestify.example/api/payments/vnpay/return",
                "app.payment.vnpay.ipn-url=https://api.nestify.example/api/payments/vnpay/ipn",
                "app.payment.vnpay.frontend-result-url=https://nestify.example/payments/result"
        ).run(ctx -> assertThat(ctx).hasNotFailed());
    }

    // =========================================================================
    // 2. Money units, GMT+7 time, ASCII orderInfo, and IP normalization
    // =========================================================================

    @Test
    void moneyTimeAndTextUtilitiesEnforceExactConversionsAndRejectOverflowOrFractionalUnits() {
        assertThat(VnpayMoneyUtil.toVnpayAmount(300_000L)).isEqualTo("30000000");
        assertThat(VnpayMoneyUtil.fromVnpayAmount("30000000")).isEqualTo(300_000L);

        assertThatThrownBy(() -> VnpayMoneyUtil.toVnpayAmount(0L)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> VnpayMoneyUtil.toVnpayAmount(-50L)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> VnpayMoneyUtil.toVnpayAmount((Long.MAX_VALUE / 100L) + 1L))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("vượt giới hạn");

        assertThatThrownBy(() -> VnpayMoneyUtil.fromVnpayAmount("30000050"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("100");
        assertThatThrownBy(() -> VnpayMoneyUtil.fromVnpayAmount("0")).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> VnpayMoneyUtil.fromVnpayAmount("-100")).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> VnpayMoneyUtil.fromVnpayAmount("300.00")).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> VnpayMoneyUtil.fromVnpayAmount("99999999999999999999999"))
                .isInstanceOf(IllegalArgumentException.class);

        assertThat(VnpayTimeUtil.formatTimestamp(FIXED_NOW)).isEqualTo("20261204170000");
        assertThat(VnpayTimeUtil.parseTimestamp("20261204170000")).isEqualTo(FIXED_NOW);
        // Sub-second nanos near next second boundary must truncate down (never round up +1s in PostgreSQL TIMESTAMPTZ)
        Instant nearBoundary = Instant.parse("2026-12-04T10:15:59.999999700Z");
        assertThat(VnpayTimeUtil.truncateToSeconds(nearBoundary))
                .isEqualTo(Instant.parse("2026-12-04T10:15:59Z"));
        assertThat(VnpayTimeUtil.formatTimestamp(nearBoundary)).isEqualTo("20261204171559");
        assertThatThrownBy(() -> VnpayTimeUtil.parseTimestamp("20260230120000"))
                .isInstanceOf(IllegalArgumentException.class);

        assertThat(VnpayTextUtil.sanitizeOrderInfo("Thanh toán cọc đơn #BK-20261204!"))
                .isEqualTo("Thanh toan coc don BK-20261204");
        assertThat(VnpayTextUtil.normalizeIpAddress("0:0:0:0:0:0:0:1")).isEqualTo("127.0.0.1");
        assertThat(VnpayTextUtil.normalizeIpAddress("::1")).isEqualTo("127.0.0.1");
        assertThat(VnpayTextUtil.normalizeIpAddress("14.232.100.5, 10.0.0.1")).isEqualTo("14.232.100.5");
        assertThat(VnpayTextUtil.normalizeIpAddress("invalid-ip")).isEqualTo("127.0.0.1");
    }

    // =========================================================================
    // 3. Disabled gateway, PAY URL generation, and IPN verification
    // =========================================================================

    @Test
    void disabledGatewayThrows503GatewayDisabled() {
        PaymentProperties disabled = new PaymentProperties();
        disabled.setEnabled(false);
        VnpayGatewayAdapter adapter = new VnpayGatewayAdapter(disabled, RestClient.create(), OBJECT_MAPPER, FIXED_CLOCK);

        assertThatThrownBy(() -> adapter.createPaymentUrl(new GatewayPaymentUrlRequest(
                "NP-DISABLED-1", 300_000L, "Coc", FIXED_NOW, FIXED_NOW.plus(Duration.ofMinutes(15)), "127.0.0.1"
        )))
                .isInstanceOf(PaymentException.class)
                .satisfies(ex -> {
                    PaymentException pe = (PaymentException) ex;
                    assertThat(pe.getStatus()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
                    assertThat(pe.getCode()).isEqualTo(PaymentException.CODE_PAYMENT_GATEWAY_DISABLED);
                });

        assertThatThrownBy(() -> adapter.verifyIpnNotification(Map.of("vnp_TxnRef", "NP-1")))
                .isInstanceOf(PaymentException.class)
                .extracting(ex -> ((PaymentException) ex).getCode())
                .isEqualTo(PaymentException.CODE_PAYMENT_GATEWAY_DISABLED);

        assertThatThrownBy(() -> adapter.queryTransaction(new GatewayQueryRequest(
                "req1", "NP-1", FIXED_NOW, "Query", "127.0.0.1"
        )))
                .isInstanceOf(PaymentException.class)
                .extracting(ex -> ((PaymentException) ex).getCode())
                .isEqualTo(PaymentException.CODE_PAYMENT_GATEWAY_DISABLED);
    }

    @Test
    void createPaymentUrlProducesValidSignedVnpayUrlUsingConfiguredReturnUrl() {
        PaymentProperties props = validSandboxProperties();
        VnpayGatewayAdapter adapter = new VnpayGatewayAdapter(props, RestClient.create(), OBJECT_MAPPER, FIXED_CLOCK);

        Instant expiresAt = FIXED_NOW.plus(Duration.ofMinutes(15));
        GatewayPaymentUrlResult result = adapter.createPaymentUrl(new GatewayPaymentUrlRequest(
                "NP202612040001", 300_000L, "Thanh toán cọc 30% đơn BK-01", FIXED_NOW, expiresAt, "::1"
        ));

        assertThat(result.processor()).isEqualTo("VNPAY");
        assertThat(result.environment()).isEqualTo("sandbox");
        assertThat(result.expiresAt()).isEqualTo(expiresAt);
        assertThat(result.paymentUrl()).startsWith("https://sandbox.vnpaytest.vn/paymentv2/vpcpay.html?");

        Map<String, String> parsed = parseQueryParams(result.paymentUrl());
        assertThat(parsed.get("vnp_Version")).isEqualTo("2.1.0");
        assertThat(parsed.get("vnp_Command")).isEqualTo("pay");
        assertThat(parsed.get("vnp_TmnCode")).isEqualTo(SAMPLE_TMN_CODE);
        assertThat(parsed.get("vnp_Amount")).isEqualTo("30000000");
        assertThat(parsed.get("vnp_CurrCode")).isEqualTo("VND");
        assertThat(parsed.get("vnp_TxnRef")).isEqualTo("NP202612040001");
        assertThat(parsed.get("vnp_OrderInfo")).isEqualTo("Thanh toan coc 30 don BK-01");
        assertThat(parsed.get("vnp_ReturnUrl")).isEqualTo("http://localhost:8080/api/payments/vnpay/return");
        assertThat(parsed.get("vnp_IpAddr")).isEqualTo("127.0.0.1");
        assertThat(parsed.get("vnp_CreateDate")).isEqualTo("20261204170000");
        assertThat(parsed.get("vnp_ExpireDate")).isEqualTo("20261204171500");
        assertThat(parsed.get("vnp_SecureHash")).hasSize(128);
        assertThat(VnpaySigner.verifyPayParams(parsed, SAMPLE_SECRET)).isTrue();

        // Frontend redirect helper always targets configured frontendResultUrl (no open redirect)
        URI redirect = adapter.buildFrontendResultRedirectUri(77L, "NP202612040001", "pending_verification");
        assertThat(redirect.toString())
                .startsWith("http://localhost:5173/payments/result?")
                .contains("paymentId=77")
                .contains("merchantReference=NP202612040001")
                .contains("returnStatus=pending_verification");

        // Unsafe characters in merchantReference or returnStatusHint must be dropped cleanly (never throw 500)
        URI unsafeRefRedirect = adapter.buildFrontendResultRedirectUri(
                77L, "NP 01%20&evil=1#frag tiếng Việt", "đang kiểm tra & chờ%100#hash"
        );
        assertThat(unsafeRefRedirect.toString())
                .startsWith("http://localhost:5173/payments/result?")
                .contains("paymentId=77")
                .doesNotContain("merchantReference=")
                .doesNotContain("evil=1")
                .doesNotContain("returnStatus=");
        assertThat(unsafeRefRedirect.getFragment()).isNull();

        // Overlong returnStatusHint (> 40 chars) is also dropped while valid whitelisted hints pass
        URI overlongHintRedirect = adapter.buildFrontendResultRedirectUri(77L, "NP202612040001", "a".repeat(41));
        assertThat(overlongHintRedirect.toString())
                .contains("merchantReference=NP202612040001")
                .doesNotContain("returnStatus=");

        // Nanosecond timestamps near second boundary truncate down consistently on URL creation
        Instant subSecondCreated = Instant.parse("2026-12-04T10:15:59.999999700Z");
        Instant subSecondExpires = Instant.parse("2026-12-04T10:30:59.999999700Z");
        GatewayPaymentUrlResult truncatedResult = adapter.createPaymentUrl(new GatewayPaymentUrlRequest(
                "NP202612040002", 300_000L, "Coc", subSecondCreated, subSecondExpires, "127.0.0.1"
        ));
        assertThat(truncatedResult.expiresAt()).isEqualTo(Instant.parse("2026-12-04T10:30:59Z"));
        Map<String, String> truncatedParams = parseQueryParams(truncatedResult.paymentUrl());
        assertThat(truncatedParams.get("vnp_CreateDate")).isEqualTo("20261204171559");
        assertThat(truncatedParams.get("vnp_ExpireDate")).isEqualTo("20261204173059");
    }

    @Test
    void verifyIpnValidatesSignatureMerchantAmountAndMapsAllOutcomesSafely() throws Exception {
        PaymentProperties props = validSandboxProperties();
        VnpayGatewayAdapter adapter = new VnpayGatewayAdapter(props, RestClient.create(), OBJECT_MAPPER, FIXED_CLOCK);

        // 1. Valid SUCCEEDED IPN
        Map<String, String> paidIpn = signedIpn(Map.of(
                "vnp_TmnCode", SAMPLE_TMN_CODE,
                "vnp_Amount", "30000000",
                "vnp_BankCode", "NCB",
                "vnp_CardType", "ATM",
                "vnp_OrderInfo", "Thanh toan coc don BK-01",
                "vnp_PayDate", "20261204170500",
                "vnp_ResponseCode", "00",
                "vnp_TransactionNo", "14567890",
                "vnp_TransactionStatus", "00",
                "vnp_TxnRef", "NP202612040001"
        ));
        GatewayNotificationResult ok = adapter.verifyIpnNotification(paidIpn);
        assertThat(ok.valid()).isTrue();
        assertThat(ok.outcome()).isEqualTo(GatewayOutcome.SUCCEEDED);
        assertThat(ok.receivedAmountVnd()).isEqualTo(300_000L);
        assertThat(ok.externalTransactionId()).isEqualTo("14567890");
        assertThat(ok.gatewayPaidAt()).isEqualTo(Instant.parse("2026-12-04T10:05:00Z"));
        assertThat(ok.eventKey()).startsWith("src=IPN|ref=NP202612040001|ext=14567890|rc=00|ts=00|amt=300000|");
        JsonNode sanitized = OBJECT_MAPPER.readTree(ok.sanitizedPayloadJson());
        assertThat(sanitized.has("vnp_SecureHash")).isFalse();
        assertThat(sanitized.has("vnp_SecureHashType")).isFalse();
        assertThat(sanitized.get("vnp_TxnRef").asText()).isEqualTo("NP202612040001");

        // 2. Tampered amount -> INVALID_SIGNATURE
        Map<String, String> tampered = new LinkedHashMap<>(paidIpn);
        tampered.put("vnp_Amount", "10000000");
        GatewayNotificationResult badSig = adapter.verifyIpnNotification(tampered);
        assertThat(badSig.valid()).isFalse();
        assertThat(badSig.failure()).isEqualTo(GatewayVerificationFailure.INVALID_SIGNATURE);

        // 3. Wrong merchant code -> MERCHANT_MISMATCH
        Map<String, String> wrongMerchant = signedIpn(Map.of(
                "vnp_TmnCode", "OTHER_MERCHANT",
                "vnp_Amount", "30000000",
                "vnp_ResponseCode", "00",
                "vnp_TransactionStatus", "00",
                "vnp_TxnRef", "NP202612040001"
        ));
        GatewayNotificationResult merchantMismatch = adapter.verifyIpnNotification(wrongMerchant);
        assertThat(merchantMismatch.valid()).isFalse();
        assertThat(merchantMismatch.failure()).isEqualTo(GatewayVerificationFailure.MERCHANT_MISMATCH);

        // 4. Fractional amount (not divisible by 100) -> INVALID_AMOUNT
        Map<String, String> fractionalAmount = signedIpn(Map.of(
                "vnp_TmnCode", SAMPLE_TMN_CODE,
                "vnp_Amount", "30000050",
                "vnp_ResponseCode", "00",
                "vnp_TransactionStatus", "00",
                "vnp_TxnRef", "NP202612040001"
        ));
        GatewayNotificationResult invalidAmount = adapter.verifyIpnNotification(fractionalAmount);
        assertThat(invalidAmount.valid()).isFalse();
        assertThat(invalidAmount.failure()).isEqualTo(GatewayVerificationFailure.INVALID_AMOUNT);

        // 5. Customer cancelled (rc=24, ts=02, vnp_TransactionNo=0) -> FAILED & externalTransactionId=null
        Map<String, String> cancelledIpn = signedIpn(Map.of(
                "vnp_TmnCode", SAMPLE_TMN_CODE,
                "vnp_Amount", "30000000",
                "vnp_ResponseCode", "24",
                "vnp_TransactionNo", "0",
                "vnp_TransactionStatus", "02",
                "vnp_TxnRef", "NP202612040002"
        ));
        GatewayNotificationResult failed = adapter.verifyIpnNotification(cancelledIpn);
        assertThat(failed.valid()).isTrue();
        assertThat(failed.outcome()).isEqualTo(GatewayOutcome.FAILED);
        assertThat(failed.externalTransactionId()).isNull();

        // 6. Payment timeout (rc=11) -> EXPIRED
        Map<String, String> expiredIpn = signedIpn(Map.of(
                "vnp_TmnCode", SAMPLE_TMN_CODE,
                "vnp_Amount", "30000000",
                "vnp_ResponseCode", "11",
                "vnp_TransactionNo", "0",
                "vnp_TransactionStatus", "02",
                "vnp_TxnRef", "NP202612040003"
        ));
        assertThat(adapter.verifyIpnNotification(expiredIpn).outcome()).isEqualTo(GatewayOutcome.EXPIRED);

        // 7. Suspected fraud (rc=07) or reversal (ts=04) -> UNKNOWN (NEVER FAILED or SUCCEEDED)
        Map<String, String> fraudIpn = signedIpn(Map.of(
                "vnp_TmnCode", SAMPLE_TMN_CODE,
                "vnp_Amount", "30000000",
                "vnp_ResponseCode", "07",
                "vnp_TransactionNo", "14567891",
                "vnp_TransactionStatus", "07",
                "vnp_TxnRef", "NP202612040004"
        ));
        assertThat(adapter.verifyIpnNotification(fraudIpn).outcome()).isEqualTo(GatewayOutcome.UNKNOWN);

        // 8. rc=00 but ts=01 -> PENDING (NEVER SUCCEEDED)
        Map<String, String> pendingIpn = signedIpn(Map.of(
                "vnp_TmnCode", SAMPLE_TMN_CODE,
                "vnp_Amount", "30000000",
                "vnp_ResponseCode", "00",
                "vnp_TransactionStatus", "01",
                "vnp_TxnRef", "NP202612040005"
        ));
        assertThat(adapter.verifyIpnNotification(pendingIpn).outcome()).isEqualTo(GatewayOutcome.PENDING);
    }

    // =========================================================================
    // 4. QueryDR HTTP roundtrip, checksum, status mapping, and timeout
    // =========================================================================

    @Test
    void queryDrSendsSignedJsonVerifiesResponseAndDistinguishesApiSuccessFromPaidStatus() throws Exception {
        AtomicReference<String> capturedRequestBody = new AtomicReference<>();
        AtomicReference<String> nextResponseBody = new AtomicReference<>();
        AtomicReference<Integer> nextStatusCode = new AtomicReference<>(200);
        AtomicReference<Long> responseDelayMs = new AtomicReference<>(0L);

        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/merchant_webapi/api/transaction", exchange -> {
            byte[] reqBytes = exchange.getRequestBody().readAllBytes();
            capturedRequestBody.set(new String(reqBytes, StandardCharsets.UTF_8));
            long delay = responseDelayMs.get();
            if (delay > 0) {
                try {
                    Thread.sleep(delay);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
            }
            byte[] respBytes = nextResponseBody.get().getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(nextStatusCode.get(), respBytes.length);
            try (OutputStream os = exchange.getResponseBody()) {
                os.write(respBytes);
            }
        });
        server.start();

        try {
            String localQueryUrl = "http://127.0.0.1:" + server.getAddress().getPort() + "/merchant_webapi/api/transaction";
            PaymentProperties props = validSandboxProperties();
            props.getVnpay().setQueryUrl(localQueryUrl);
            props.getVnpay().setConnectTimeout(Duration.ofSeconds(2));
            props.getVnpay().setReadTimeout(Duration.ofMillis(250));
            PaymentConfig.validateIfEnabled(props);

            HttpClient httpClient = HttpClient.newBuilder()
                    .connectTimeout(props.getVnpay().getConnectTimeout())
                    .build();
            JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(httpClient);
            factory.setReadTimeout(props.getVnpay().getReadTimeout());
            RestClient restClient = RestClient.builder().requestFactory(factory).build();

            VnpayGatewayAdapter adapter = new VnpayGatewayAdapter(props, restClient, OBJECT_MAPPER, FIXED_CLOCK);
            GatewayQueryRequest queryReq = new GatewayQueryRequest(
                    "REQ20261204001", "NP202612040099", FIXED_NOW.minusSeconds(120),
                    "Kiểm tra đơn #99", "127.0.0.1"
            );

            // Case A: QueryDR API succeeded (rc=00) AND transaction succeeded (ts=00) -> SUCCEEDED
            nextResponseBody.set(signedQueryDrJson15(Map.ofEntries(
                    Map.entry("vnp_ResponseId", "RESP001"),
                    Map.entry("vnp_Command", "querydr"),
                    Map.entry("vnp_ResponseCode", "00"),
                    Map.entry("vnp_Message", "QueryDR Success"),
                    Map.entry("vnp_TmnCode", SAMPLE_TMN_CODE),
                    Map.entry("vnp_TxnRef", "NP202612040099"),
                    Map.entry("vnp_Amount", "30000000"),
                    Map.entry("vnp_BankCode", "NCB"),
                    Map.entry("vnp_PayDate", "20261204165900"),
                    Map.entry("vnp_TransactionNo", "14900001"),
                    Map.entry("vnp_TransactionType", "01"),
                    Map.entry("vnp_TransactionStatus", "00"),
                    Map.entry("vnp_OrderInfo", "Kiem tra don 99")
            )));
            GatewayNotificationResult resPaid = adapter.queryTransaction(queryReq);
            assertThat(resPaid.valid()).isTrue();
            assertThat(resPaid.outcome()).isEqualTo(GatewayOutcome.SUCCEEDED);
            assertThat(resPaid.receivedAmountVnd()).isEqualTo(300_000L);
            assertThat(resPaid.externalTransactionId()).isEqualTo("14900001");
            assertThat(resPaid.eventKey()).startsWith("src=QUERYDR|ref=NP202612040099|");
            assertThat(OBJECT_MAPPER.readTree(resPaid.sanitizedPayloadJson()).has("vnp_SecureHash")).isFalse();

            // Verify outgoing QueryDR request signature matched VNPay v2.1.0 9-field pipe format
            JsonNode sentJson = OBJECT_MAPPER.readTree(capturedRequestBody.get());
            String expectedReqHash = VnpaySigner.signQueryDrRequest(
                    sentJson.get("vnp_RequestId").asText(),
                    sentJson.get("vnp_Version").asText(),
                    sentJson.get("vnp_Command").asText(),
                    sentJson.get("vnp_TmnCode").asText(),
                    sentJson.get("vnp_TxnRef").asText(),
                    sentJson.get("vnp_TransactionDate").asText(),
                    sentJson.get("vnp_CreateDate").asText(),
                    sentJson.get("vnp_IpAddr").asText(),
                    sentJson.get("vnp_OrderInfo").asText(),
                    SAMPLE_SECRET
            );
            assertThat(sentJson.get("vnp_SecureHash").asText()).isEqualTo(expectedReqHash);
            assertThat(sentJson.get("vnp_TransactionDate").asText()).isEqualTo("20261204165800");
            assertThat(sentJson.get("vnp_CreateDate").asText()).isEqualTo("20261204170000");

            // Case A2: Numeric JSON vnp_Amount (without quotes) is also parsed cleanly
            String numericAmountJson = signedQueryDrJson15(Map.ofEntries(
                    Map.entry("vnp_ResponseId", "RESP001B"),
                    Map.entry("vnp_Command", "querydr"),
                    Map.entry("vnp_ResponseCode", "00"),
                    Map.entry("vnp_Message", "QueryDR Success"),
                    Map.entry("vnp_TmnCode", SAMPLE_TMN_CODE),
                    Map.entry("vnp_TxnRef", "NP202612040099"),
                    Map.entry("vnp_Amount", "30000000"),
                    Map.entry("vnp_BankCode", "NCB"),
                    Map.entry("vnp_PayDate", "20261204165900"),
                    Map.entry("vnp_TransactionNo", "14900001"),
                    Map.entry("vnp_TransactionType", "01"),
                    Map.entry("vnp_TransactionStatus", "00"),
                    Map.entry("vnp_OrderInfo", "Kiem tra don 99")
            )).replace("\"30000000\"", "30000000");
            nextResponseBody.set(numericAmountJson);
            GatewayNotificationResult resNumeric = adapter.queryTransaction(queryReq);
            assertThat(resNumeric.valid()).isTrue();
            assertThat(resNumeric.outcome()).isEqualTo(GatewayOutcome.SUCCEEDED);
            assertThat(resNumeric.receivedAmountVnd()).isEqualTo(300_000L);

            // Case B (CRITICAL): QueryDR API returned vnp_ResponseCode=00, BUT vnp_TransactionStatus=01 -> PENDING, NOT SUCCEEDED
            nextResponseBody.set(signedQueryDrJson15(Map.ofEntries(
                    Map.entry("vnp_ResponseId", "RESP002"),
                    Map.entry("vnp_Command", "querydr"),
                    Map.entry("vnp_ResponseCode", "00"),
                    Map.entry("vnp_Message", "QueryDR Success"),
                    Map.entry("vnp_TmnCode", SAMPLE_TMN_CODE),
                    Map.entry("vnp_TxnRef", "NP202612040099"),
                    Map.entry("vnp_Amount", "30000000"),
                    Map.entry("vnp_TransactionNo", "0"),
                    Map.entry("vnp_TransactionType", "01"),
                    Map.entry("vnp_TransactionStatus", "01"),
                    Map.entry("vnp_OrderInfo", "Kiem tra don 99")
            )));
            GatewayNotificationResult resPending = adapter.queryTransaction(queryReq);
            assertThat(resPending.valid()).isTrue();
            assertThat(resPending.outcome()).isEqualTo(GatewayOutcome.PENDING);

            // Case C: QueryDR API returned rc=00 and ts=02 -> FAILED
            nextResponseBody.set(signedQueryDrJson15(Map.ofEntries(
                    Map.entry("vnp_ResponseId", "RESP003"),
                    Map.entry("vnp_Command", "querydr"),
                    Map.entry("vnp_ResponseCode", "00"),
                    Map.entry("vnp_Message", "QueryDR Success"),
                    Map.entry("vnp_TmnCode", SAMPLE_TMN_CODE),
                    Map.entry("vnp_TxnRef", "NP202612040099"),
                    Map.entry("vnp_Amount", "30000000"),
                    Map.entry("vnp_TransactionNo", "0"),
                    Map.entry("vnp_TransactionType", "01"),
                    Map.entry("vnp_TransactionStatus", "02"),
                    Map.entry("vnp_OrderInfo", "Kiem tra don 99")
            )));
            assertThat(adapter.queryTransaction(queryReq).outcome()).isEqualTo(GatewayOutcome.FAILED);

            // Case D: QueryDR API returned rc=00 and ts=04 (reversal) -> UNKNOWN
            nextResponseBody.set(signedQueryDrJson15(Map.ofEntries(
                    Map.entry("vnp_ResponseId", "RESP004"),
                    Map.entry("vnp_Command", "querydr"),
                    Map.entry("vnp_ResponseCode", "00"),
                    Map.entry("vnp_Message", "QueryDR Success"),
                    Map.entry("vnp_TmnCode", SAMPLE_TMN_CODE),
                    Map.entry("vnp_TxnRef", "NP202612040099"),
                    Map.entry("vnp_Amount", "30000000"),
                    Map.entry("vnp_TransactionNo", "14900002"),
                    Map.entry("vnp_TransactionType", "01"),
                    Map.entry("vnp_TransactionStatus", "04"),
                    Map.entry("vnp_OrderInfo", "Kiem tra don 99")
            )));
            assertThat(adapter.queryTransaction(queryReq).outcome()).isEqualTo(GatewayOutcome.UNKNOWN);

            // Case E: QueryDR returned rc=91 (not found) signed with 13-field pipe format -> NOT_FOUND
            Map<String, String> notFoundMap = new LinkedHashMap<>();
            notFoundMap.put("vnp_ResponseId", "RESP005");
            notFoundMap.put("vnp_Command", "querydr");
            notFoundMap.put("vnp_ResponseCode", "91");
            notFoundMap.put("vnp_Message", "Transaction not found");
            notFoundMap.put("vnp_TmnCode", SAMPLE_TMN_CODE);
            notFoundMap.put("vnp_TxnRef", "NP202612040099");
            String core13 = String.join("|",
                    "RESP005", "querydr", "91", "Transaction not found", SAMPLE_TMN_CODE,
                    "NP202612040099", "", "", "", "", "", "", ""
            );
            notFoundMap.put("vnp_SecureHash", VnpaySigner.hmacSha512Hex(SAMPLE_SECRET, core13));
            nextResponseBody.set(OBJECT_MAPPER.writeValueAsString(notFoundMap));
            GatewayNotificationResult resNotFound = adapter.queryTransaction(queryReq);
            assertThat(resNotFound.valid()).isTrue();
            assertThat(resNotFound.outcome()).isEqualTo(GatewayOutcome.NOT_FOUND);

            // Case F: Tampered QueryDR signature -> valid=false, INVALID_SIGNATURE
            Map<String, String> badQueryMap = new LinkedHashMap<>(notFoundMap);
            badQueryMap.put("vnp_SecureHash", "0".repeat(128));
            nextResponseBody.set(OBJECT_MAPPER.writeValueAsString(badQueryMap));
            GatewayNotificationResult resBadSig = adapter.queryTransaction(queryReq);
            assertThat(resBadSig.valid()).isFalse();
            assertThat(resBadSig.failure()).isEqualTo(GatewayVerificationFailure.INVALID_SIGNATURE);

            // Case F2: Unsigned QueryDR error response (e.g. VNPay sandbox rc=99 without vnp_SecureHash)
            nextResponseBody.set("{\"vnp_ResponseCode\":\"99\",\"vnp_Message\":\"Unexpected error\"}");
            GatewayNotificationResult resUnsignedErr = adapter.queryTransaction(queryReq);
            assertThat(resUnsignedErr.valid()).isFalse();
            assertThat(resUnsignedErr.failure()).isEqualTo(GatewayVerificationFailure.INVALID_SIGNATURE);
            assertThat(resUnsignedErr.failureDetail()).contains("mã 99").doesNotContain("Unexpected error");

            // Case G: Read timeout -> throws 503 PAYMENT_GATEWAY_UNAVAILABLE (NEVER fakes FAILED/SUCCEEDED)
            responseDelayMs.set(600L);
            nextResponseBody.set(OBJECT_MAPPER.writeValueAsString(notFoundMap));
            assertThatThrownBy(() -> adapter.queryTransaction(queryReq))
                    .isInstanceOf(PaymentException.class)
                    .satisfies(ex -> {
                        PaymentException pe = (PaymentException) ex;
                        assertThat(pe.getStatus()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
                        assertThat(pe.getCode()).isEqualTo(PaymentException.CODE_PAYMENT_GATEWAY_UNAVAILABLE);
                    });

            // Case H: HTTP 500 from VNPay -> throws 503 PAYMENT_GATEWAY_UNAVAILABLE
            responseDelayMs.set(0L);
            nextStatusCode.set(500);
            nextResponseBody.set("Internal Error");
            assertThatThrownBy(() -> adapter.queryTransaction(queryReq))
                    .isInstanceOf(PaymentException.class)
                    .extracting(ex -> ((PaymentException) ex).getCode())
                    .isEqualTo(PaymentException.CODE_PAYMENT_GATEWAY_UNAVAILABLE);
        } finally {
            server.stop(0);
        }
    }

    @Test
    void vnpayProtocolEdgeCasesHandleNonSucceededZeroAmountTokenSanitizationAndCaseInsensitiveSigner() {
        PaymentProperties props = validSandboxProperties();
        VnpayGatewayAdapter adapter = new VnpayGatewayAdapter(props, RestClient.create(), OBJECT_MAPPER, FIXED_CLOCK);

        // 1. QueryDR rc=91 (NOT_FOUND) with vnp_Amount="00" -> valid=true, amountVnd=null
        Map<String, String> notFoundZeroAmount = new LinkedHashMap<>();
        notFoundZeroAmount.put("vnp_ResponseId", "RESP91");
        notFoundZeroAmount.put("vnp_Command", "querydr");
        notFoundZeroAmount.put("vnp_ResponseCode", "91");
        notFoundZeroAmount.put("vnp_Message", "Transaction not found");
        notFoundZeroAmount.put("vnp_TmnCode", SAMPLE_TMN_CODE);
        notFoundZeroAmount.put("vnp_TxnRef", "NP-EDGE-01");
        notFoundZeroAmount.put("vnp_Amount", "00");
        notFoundZeroAmount.put("vnp_SecureHash", VnpaySigner.signQueryDrResponse15(notFoundZeroAmount, SAMPLE_SECRET));

        GatewayNotificationResult resNotFound = adapter.verifyQueryDrResponseFields(notFoundZeroAmount, "NP-EDGE-01");
        assertThat(resNotFound.valid()).isTrue();
        assertThat(resNotFound.outcome()).isEqualTo(GatewayOutcome.NOT_FOUND);
        assertThat(resNotFound.receivedAmountVnd()).isNull();

        // 2. QueryDR rc=00, ts=02 (FAILED) with vnp_Amount="00" -> valid=true, amountVnd=null
        Map<String, String> failedZeroAmount = new LinkedHashMap<>();
        failedZeroAmount.put("vnp_ResponseId", "RESP02");
        failedZeroAmount.put("vnp_Command", "querydr");
        failedZeroAmount.put("vnp_ResponseCode", "00");
        failedZeroAmount.put("vnp_Message", "QueryDR Success");
        failedZeroAmount.put("vnp_TmnCode", SAMPLE_TMN_CODE);
        failedZeroAmount.put("vnp_TxnRef", "NP-EDGE-02");
        failedZeroAmount.put("vnp_Amount", "00");
        failedZeroAmount.put("vnp_TransactionStatus", "02");
        failedZeroAmount.put("vnp_SecureHash", VnpaySigner.signQueryDrResponse15(failedZeroAmount, SAMPLE_SECRET));

        GatewayNotificationResult resFailed = adapter.verifyQueryDrResponseFields(failedZeroAmount, "NP-EDGE-02");
        assertThat(resFailed.valid()).isTrue();
        assertThat(resFailed.outcome()).isEqualTo(GatewayOutcome.FAILED);
        assertThat(resFailed.receivedAmountVnd()).isNull();

        // A valid signature alone does not bind the response to our pending query.
        assertThat(adapter.verifyQueryDrResponseFields(failedZeroAmount, "OTHER-REFERENCE").failure())
                .isEqualTo(GatewayVerificationFailure.INVALID_PAYLOAD);
        Map<String, String> missingReference = new LinkedHashMap<>(failedZeroAmount);
        missingReference.remove("vnp_TxnRef");
        missingReference.put("vnp_TransactionStatus", "00");
        missingReference.put("vnp_Amount", "30000000");
        missingReference.put("vnp_SecureHash", VnpaySigner.signQueryDrResponse15(missingReference, SAMPLE_SECRET));
        assertThat(adapter.verifyQueryDrResponseFields(missingReference, "NP-EDGE-02").failure())
                .isEqualTo(GatewayVerificationFailure.INVALID_PAYLOAD);

        // 3. QueryDR SUCCEEDED with vnp_Amount="00" or fractional "30000050" -> valid=false, INVALID_AMOUNT
        for (String invalidSucceededAmount : new String[]{"00", "30000050"}) {
            Map<String, String> succeededBadAmount = new LinkedHashMap<>();
            succeededBadAmount.put("vnp_ResponseId", "RESP00BAD");
            succeededBadAmount.put("vnp_Command", "querydr");
            succeededBadAmount.put("vnp_ResponseCode", "00");
            succeededBadAmount.put("vnp_Message", "QueryDR Success");
            succeededBadAmount.put("vnp_TmnCode", SAMPLE_TMN_CODE);
            succeededBadAmount.put("vnp_TxnRef", "NP-EDGE-03");
            succeededBadAmount.put("vnp_Amount", invalidSucceededAmount);
            succeededBadAmount.put("vnp_TransactionStatus", "00");
            succeededBadAmount.put("vnp_SecureHash", VnpaySigner.signQueryDrResponse15(succeededBadAmount, SAMPLE_SECRET));

            GatewayNotificationResult resBad = adapter.verifyQueryDrResponseFields(succeededBadAmount, "NP-EDGE-03");
            assertThat(resBad.valid()).isFalse();
            assertThat(resBad.failure()).isEqualTo(GatewayVerificationFailure.INVALID_AMOUNT);
        }

        // 4. GatewayPayloadSanitizer strips vnp_Token / vnp_token completely
        Map<String, Object> payloadWithToken = new LinkedHashMap<>();
        payloadWithToken.put("vnp_TxnRef", "NP-EDGE-04");
        payloadWithToken.put("vnp_Token", "CARD-TOKEN-UPPER");
        payloadWithToken.put("vnp_token", "CARD-TOKEN-LOWER");
        Map<String, Object> sanitized = GatewayPayloadSanitizer.sanitize(payloadWithToken);
        assertThat(sanitized).containsKey("vnp_TxnRef");
        assertThat(sanitized).doesNotContainKeys("vnp_Token", "vnp_token");

        // 5. VnpaySigner.buildSortedEncodedQuery ignores vnp_SecureHash / vnp_SecureHashType case-insensitively
        Map<String, String> baseParams = Map.of(
                "vnp_Amount", "30000000",
                "vnp_TxnRef", "NP-EDGE-05"
        );
        Map<String, String> withMixedCaseHashes = new LinkedHashMap<>(baseParams);
        withMixedCaseHashes.put("VNP_SECUREHASH", "abcdef");
        withMixedCaseHashes.put("vnp_securehash", "123456");
        withMixedCaseHashes.put("VNP_SECUREHASHTYPE", "SHA512");
        withMixedCaseHashes.put("vnp_securehashtype", "HMACSHA512");
        assertThat(VnpaySigner.buildSortedEncodedQuery(withMixedCaseHashes))
                .isEqualTo(VnpaySigner.buildSortedEncodedQuery(baseParams));

        // 6. PaymentConfig validates notFoundExpireGrace (allows >= 0, rejects negative/null)
        PaymentProperties negativeGrace = validSandboxProperties();
        negativeGrace.getVnpay().setNotFoundExpireGrace(Duration.ofSeconds(-1));
        assertThatThrownBy(() -> PaymentConfig.validateIfEnabled(negativeGrace))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("not-found-expire-grace");

        PaymentProperties zeroGrace = validSandboxProperties();
        zeroGrace.getVnpay().setNotFoundExpireGrace(Duration.ZERO);
        PaymentConfig.validateIfEnabled(zeroGrace);

        // 7. PaymentLogSanitizer strips CRLF/control chars and caps length
        assertThat(PaymentLogSanitizer.safeRef(null)).isEqualTo("<empty>");
        assertThat(PaymentLogSanitizer.safeRef("   ")).isEqualTo("<empty>");
        assertThat(PaymentLogSanitizer.safeRef("\r\n\t!@#$")).isEqualTo("<invalid>");
        assertThat(PaymentLogSanitizer.safeRef("NP-01\r\nFAKE LOG")).isEqualTo("NP-01FAKELOG");
        assertThat(PaymentLogSanitizer.safeRef("A".repeat(100))).hasSize(64);
    }

    // =========================================================================
    // Helpers
    // =========================================================================

    @Test
    void responseCatalogProducesSpecificVietnameseMessagesForCardErrorsAndUnknownStatuses() {
        assertThat(VnpayResponseCatalog.describeFailureReason(
                VnpayGatewayAdapter.SOURCE_IPN, GatewayOutcome.FAILED, "51", "02"))
                .contains("không đủ số dư")
                .contains("(rc=51, ts=02)");
        assertThat(VnpayResponseCatalog.describeFailureReason(
                VnpayGatewayAdapter.SOURCE_IPN, GatewayOutcome.FAILED, "12", "02"))
                .contains("đang bị khóa")
                .contains("(rc=12, ts=02)");
        assertThat(VnpayResponseCatalog.describeFailureReason(
                VnpayGatewayAdapter.SOURCE_IPN, GatewayOutcome.FAILED, "99", "02"))
                .contains("thẻ hết hạn")
                .contains("(rc=99, ts=02)");
        assertThat(VnpayResponseCatalog.describeFailureReason(
                VnpayGatewayAdapter.SOURCE_IPN, GatewayOutcome.FAILED, "13", "02"))
                .contains("OTP")
                .contains("(rc=13, ts=02)");
        assertThat(VnpayResponseCatalog.describeFailureReason(
                VnpayGatewayAdapter.SOURCE_IPN, GatewayOutcome.FAILED, "24", "02"))
                .contains("đã hủy giao dịch")
                .contains("(rc=24, ts=02)");
        assertThat(VnpayResponseCatalog.describeFailureReason(
                VnpayGatewayAdapter.SOURCE_IPN, GatewayOutcome.EXPIRED, "11", "02"))
                .contains("hết hạn chờ thanh toán")
                .contains("(rc=11, ts=02)");
        assertThat(VnpayResponseCatalog.describeFailureReason(
                VnpayGatewayAdapter.SOURCE_IPN, GatewayOutcome.FAILED, "09", "02"))
                .contains("InternetBanking");
        assertThat(VnpayResponseCatalog.describeFailureReason(
                VnpayGatewayAdapter.SOURCE_IPN, GatewayOutcome.FAILED, "65", "02"))
                .contains("hạn mức giao dịch");
        assertThat(VnpayResponseCatalog.describeFailureReason(
                VnpayGatewayAdapter.SOURCE_QUERYDR, GatewayOutcome.FAILED, "00", "02"))
                .contains("không thành công")
                .contains("(rc=00, ts=02)");

        assertThat(VnpayResponseCatalog.describeUnknownReason(
                VnpayGatewayAdapter.SOURCE_IPN, "07", "07"))
                .contains("nghi ngờ gian lận")
                .contains("UNKNOWN")
                .contains("(rc=07, ts=07)");
        assertThat(VnpayResponseCatalog.describeUnknownReason(
                VnpayGatewayAdapter.SOURCE_QUERYDR, "00", "04"))
                .contains("Giao dịch đảo")
                .contains("UNKNOWN")
                .contains("(rc=00, ts=04)");
    }

    @Test
    void customerMessagesKeepCatalogReasonsButNeverIncludeOperatorText() {
        VnpayGatewayAdapter gateway = new VnpayGatewayAdapter(validSandboxProperties(), RestClient.create(), OBJECT_MAPPER, FIXED_CLOCK);
        String reason = VnpayResponseCatalog.describeFailureReason("IPN", GatewayOutcome.FAILED, "51", "102");
        assertThat(gateway.toCustomerFailureMessage(PaymentStatus.FAILED, reason)).isEqualTo(reason);
        assertThat(gateway.toCustomerFailureMessage(PaymentStatus.FAILED, "Ghi chú đối soát. " + reason))
                .isEqualTo("Giao dịch thanh toán không thành công.");
    }

    private static PaymentProperties validSandboxProperties() {
        PaymentProperties props = new PaymentProperties();
        props.setEnabled(true);
        props.getVnpay().setEnvironment("sandbox");
        props.getVnpay().setTmnCode(SAMPLE_TMN_CODE);
        props.getVnpay().setHashSecret(SAMPLE_SECRET);
        props.getVnpay().setPayUrl("https://sandbox.vnpaytest.vn/paymentv2/vpcpay.html");
        props.getVnpay().setQueryUrl("https://sandbox.vnpaytest.vn/merchant_webapi/api/transaction");
        props.getVnpay().setReturnUrl("http://localhost:8080/api/payments/vnpay/return");
        props.getVnpay().setFrontendResultUrl("http://localhost:5173/payments/result");
        return props;
    }

    private static Map<String, String> signedIpn(Map<String, String> fields) {
        Map<String, String> copy = new LinkedHashMap<>(fields);
        copy.put("vnp_SecureHash", VnpaySigner.signPayParams(copy, SAMPLE_SECRET));
        return copy;
    }

    private static String signedQueryDrJson15(Map<String, String> fields) {
        Map<String, String> copy = new LinkedHashMap<>(fields);
        copy.put("vnp_SecureHash", VnpaySigner.signQueryDrResponse15(copy, SAMPLE_SECRET));
        return OBJECT_MAPPER.writeValueAsString(copy);
    }

    private static Map<String, String> parseQueryParams(String url) {
        String query = URI.create(url).getRawQuery();
        Map<String, String> result = new LinkedHashMap<>();
        if (query == null || query.isEmpty()) {
            return result;
        }
        for (String pair : query.split("&")) {
            int idx = pair.indexOf('=');
            if (idx > 0) {
                String key = URLDecoder.decode(pair.substring(0, idx), StandardCharsets.UTF_8);
                String val = URLDecoder.decode(pair.substring(idx + 1), StandardCharsets.UTF_8);
                result.put(key, val);
            }
        }
        return result;
    }
}
