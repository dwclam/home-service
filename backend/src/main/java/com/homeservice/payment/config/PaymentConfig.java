package com.homeservice.payment.config;

import org.springframework.beans.factory.SmartInitializingSingleton;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

import java.net.URI;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Set;

@Configuration(proxyBeanMethods = false)
@EnableConfigurationProperties(PaymentProperties.class)
public class PaymentConfig {

    private static final int MIN_SECRET_LENGTH = 16;
    private static final Set<String> KNOWN_LIVE_VNPAY_HOSTS = Set.of(
            "pay.vnpay.vn",
            "pay.vnpayment.vn",
            "merchant.vnpay.vn",
            "merchant.vnpayment.vn"
    );

    @Bean
    SmartInitializingSingleton paymentPropertiesValidator(PaymentProperties properties, Environment environment) {
        boolean prodProfileActive = Arrays.asList(environment.getActiveProfiles()).contains("prod");
        return () -> validateIfEnabled(properties, prodProfileActive);
    }

    @Bean("vnpayRestClient")
    RestClient vnpayRestClient(PaymentProperties properties) {
        PaymentProperties.Vnpay vnpay = properties.getVnpay();
        Duration connectTimeout = vnpay.getConnectTimeout() != null && !vnpay.getConnectTimeout().isNegative() && !vnpay.getConnectTimeout().isZero()
                ? vnpay.getConnectTimeout()
                : Duration.ofSeconds(5);
        Duration readTimeout = vnpay.getReadTimeout() != null && !vnpay.getReadTimeout().isNegative() && !vnpay.getReadTimeout().isZero()
                ? vnpay.getReadTimeout()
                : Duration.ofSeconds(10);

        HttpClient httpClient = HttpClient.newBuilder()
                .connectTimeout(connectTimeout)
                .build();
        JdkClientHttpRequestFactory requestFactory = new JdkClientHttpRequestFactory(httpClient);
        requestFactory.setReadTimeout(readTimeout);

        return RestClient.builder()
                .requestFactory(requestFactory)
                .build();
    }

    /**
     * Fails fast with actionable diagnostics when {@code app.payment.enabled=true} but required
     * VNPay settings are missing, placeholder values, malformed URLs, or mismatched with environment.
     * Never includes secret values in error messages.
     */
    public static void validateIfEnabled(PaymentProperties properties) {
        validateIfEnabled(properties, false);
    }

    /**
     * Fails fast with actionable diagnostics when {@code app.payment.enabled=true}.
     * When running in public deployment mode ({@code live} environment, {@code prod} Spring profile,
     * or any non-loopback callback URL), {@code returnUrl}, {@code frontendResultUrl}, and {@code ipnUrl}
     * must all be public HTTPS URLs (no loopback/localhost fallback allowed).
     */
    public static void validateIfEnabled(PaymentProperties properties, boolean prodProfileActive) {
        if (properties == null || !properties.isEnabled()) {
            return;
        }

        PaymentProperties.Vnpay vnpay = properties.getVnpay();
        List<String> errors = new ArrayList<>();

        String env = vnpay.getNormalizedEnvironment();
        boolean isSandbox = PaymentProperties.ENV_SANDBOX.equals(env);
        boolean isLive = PaymentProperties.ENV_LIVE.equals(env);
        if (!isSandbox && !isLive) {
            errors.add("app.payment.vnpay.environment phải là 'sandbox' hoặc 'live'.");
        }

        if (isBlankOrPlaceholder(vnpay.getTmnCode())) {
            errors.add("app.payment.vnpay.tmn-code (VNPAY_TMN_CODE) bị thiếu hoặc đang để placeholder.");
        }

        if (isBlankOrPlaceholder(vnpay.getHashSecret())) {
            errors.add("app.payment.vnpay.hash-secret (VNPAY_HASH_SECRET) bị thiếu hoặc đang để placeholder.");
        } else if (vnpay.getHashSecret().trim().length() < MIN_SECRET_LENGTH) {
            errors.add("app.payment.vnpay.hash-secret quá ngắn (tối thiểu " + MIN_SECRET_LENGTH + " ký tự).");
        }

        boolean publicDeployment = isLive
                || prodProfileActive
                || isNonLoopbackUri(vnpay.getReturnUrl())
                || isNonLoopbackUri(vnpay.getFrontendResultUrl());
        boolean allowLocalHttp = isSandbox && !publicDeployment;

        validateGatewayUrl("app.payment.vnpay.pay-url", vnpay.getPayUrl(), isSandbox, isLive, errors);
        validateGatewayUrl("app.payment.vnpay.query-url", vnpay.getQueryUrl(), isSandbox, isLive, errors);
        validateCallbackUrl("app.payment.vnpay.return-url", vnpay.getReturnUrl(), allowLocalHttp, publicDeployment, true, errors);
        validateCallbackUrl("app.payment.vnpay.frontend-result-url", vnpay.getFrontendResultUrl(), allowLocalHttp, publicDeployment, true, errors);

        if (vnpay.getIpnUrl() == null || vnpay.getIpnUrl().isBlank()) {
            if (publicDeployment) {
                errors.add("app.payment.vnpay.ipn-url (VNPAY_IPN_URL) bắt buộc phải có HTTPS công khai khi chạy profile prod, môi trường live hoặc domain công khai.");
            }
        } else {
            validatePublicHttpsUrl("app.payment.vnpay.ipn-url", vnpay.getIpnUrl(), errors);
        }

        if (vnpay.getVersion() == null || vnpay.getVersion().isBlank()) {
            errors.add("app.payment.vnpay.version không được để trống.");
        }
        validatePositiveDuration("app.payment.vnpay.payment-timeout", vnpay.getPaymentTimeout(), errors);
        validatePositiveDuration("app.payment.vnpay.connect-timeout", vnpay.getConnectTimeout(), errors);
        validatePositiveDuration("app.payment.vnpay.read-timeout", vnpay.getReadTimeout(), errors);
        validatePositiveDuration("app.payment.vnpay.sync-min-interval", vnpay.getSyncMinInterval(), errors);
        if (vnpay.getNotFoundExpireGrace() == null || vnpay.getNotFoundExpireGrace().isNegative()) {
            errors.add("app.payment.vnpay.not-found-expire-grace không được null hoặc âm.");
        }

        if (!errors.isEmpty()) {
            throw new IllegalStateException("Cấu hình VNPay không hợp lệ khi bật app.payment.enabled=true: "
                    + String.join(" ", errors));
        }
    }

    private static void validateGatewayUrl(
            String propName,
            String rawUrl,
            boolean isSandbox,
            boolean isLive,
            List<String> errors
    ) {
        URI uri = parseAbsoluteUri(propName, rawUrl, errors);
        if (uri == null) {
            return;
        }
        String scheme = uri.getScheme().toLowerCase(Locale.ROOT);
        String host = uri.getHost().toLowerCase(Locale.ROOT);
        boolean isLoopback = isLoopbackHost(host);

        if (!"https".equals(scheme) && !(isSandbox && "http".equals(scheme) && isLoopback)) {
            errors.add(propName + " phải dùng giao thức https.");
        }
        if (isSandbox && KNOWN_LIVE_VNPAY_HOSTS.contains(host)) {
            errors.add(propName + " không được trỏ sang host live (" + host + ") khi environment=sandbox.");
        }
        if (isLive && (host.contains("sandbox") || host.contains("vnpaytest") || isLoopback)) {
            errors.add(propName + " không được trỏ sang host sandbox/local (" + host + ") khi environment=live.");
        }
    }

    private static void validateCallbackUrl(
            String propName,
            String rawUrl,
            boolean allowLocalHttp,
            boolean forbidLoopback,
            boolean forbidQuery,
            List<String> errors
    ) {
        URI uri = parseAbsoluteUri(propName, rawUrl, errors);
        if (uri == null) {
            return;
        }
        String scheme = uri.getScheme().toLowerCase(Locale.ROOT);
        String host = uri.getHost().toLowerCase(Locale.ROOT);
        boolean isLoopback = isLoopbackHost(host);

        if (forbidLoopback && isLoopback) {
            errors.add(propName + " không được dùng localhost/127.0.0.1 khi chạy profile prod, môi trường live hoặc domain công khai.");
        }
        if (!"https".equals(scheme) && !(allowLocalHttp && "http".equals(scheme) && isLoopback)) {
            errors.add(propName + " phải dùng https (chỉ cho phép http://localhost hoặc 127.0.0.1 khi chạy sandbox cục bộ).");
        }
        if (uri.getFragment() != null) {
            errors.add(propName + " không được chứa fragment (#).");
        }
        if (forbidQuery && uri.getQuery() != null) {
            errors.add(propName + " không được chứa query string sẵn.");
        }
    }

    private static void validatePublicHttpsUrl(String propName, String rawUrl, List<String> errors) {
        URI uri = parseAbsoluteUri(propName, rawUrl, errors);
        if (uri == null) {
            return;
        }
        String scheme = uri.getScheme().toLowerCase(Locale.ROOT);
        String host = uri.getHost().toLowerCase(Locale.ROOT);
        if (!"https".equals(scheme)) {
            errors.add(propName + " phải dùng https công khai.");
        }
        if (isLoopbackHost(host)) {
            errors.add(propName + " không được dùng localhost/127.0.0.1 vì máy chủ VNPay không gọi vào được.");
        }
        if (uri.getQuery() != null || uri.getFragment() != null) {
            errors.add(propName + " không được chứa query string hoặc fragment.");
        }
    }

    private static URI parseAbsoluteUri(String propName, String rawUrl, List<String> errors) {
        if (rawUrl == null || rawUrl.isBlank()) {
            errors.add(propName + " không được để trống.");
            return null;
        }
        try {
            URI uri = URI.create(rawUrl.trim());
            if (!uri.isAbsolute() || uri.getScheme() == null || uri.getHost() == null || uri.getHost().isBlank()) {
                errors.add(propName + " phải là URL tuyệt đối hợp lệ.");
                return null;
            }
            return uri;
        } catch (IllegalArgumentException ex) {
            errors.add(propName + " không phải URL hợp lệ.");
            return null;
        }
    }

    private static void validatePositiveDuration(String propName, Duration duration, List<String> errors) {
        if (duration == null || duration.isZero() || duration.isNegative()) {
            errors.add(propName + " phải là khoảng thời gian dương.");
        }
    }

    private static boolean isNonLoopbackUri(String rawUrl) {
        if (rawUrl == null || rawUrl.isBlank()) {
            return false;
        }
        try {
            URI uri = URI.create(rawUrl.trim());
            if (!uri.isAbsolute() || uri.getHost() == null || uri.getHost().isBlank()) {
                return false;
            }
            return !isLoopbackHost(uri.getHost().toLowerCase(Locale.ROOT));
        } catch (IllegalArgumentException ex) {
            return false;
        }
    }

    private static boolean isLoopbackHost(String host) {
        return "localhost".equals(host) || "127.0.0.1".equals(host) || "::1".equals(host) || "[::1]".equals(host);
    }

    private static boolean isBlankOrPlaceholder(String value) {
        if (value == null || value.isBlank()) {
            return true;
        }
        String upper = value.trim().toUpperCase(Locale.ROOT);
        return upper.startsWith("YOUR_")
                || upper.startsWith("CHANGE_ME")
                || upper.startsWith("REPLACE_")
                || (upper.startsWith("<") && upper.endsWith(">"));
    }
}
