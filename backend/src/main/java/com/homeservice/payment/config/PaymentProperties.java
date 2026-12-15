package com.homeservice.payment.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.time.Duration;
import java.util.Locale;

/**
 * Payment gateway configuration (VNPay only).
 * <p>
 * {@code app.payment.enabled} defaults to {@code false} so auth/booking/catalog/chat work even
 * without payment credentials. {@code app.payment.vnpay.environment} is completely independent
 * of Spring profiles ({@code dev}/{@code prod}): a deployed demo can run Spring profile {@code prod}
 * with {@code VNPAY_ENVIRONMENT=sandbox}.
 */
@ConfigurationProperties(prefix = "app.payment")
public class PaymentProperties {

    public static final String ENV_SANDBOX = "sandbox";
    public static final String ENV_LIVE = "live";

    public static final String DEV_BANK_KEY = "bmVzdGlmeS1kZXYtdGVzdC1vbmx5LWJhbmstYWVzLWtleS0zMmJ5dGVz";
    private String bankEncryptionKey;

    public String getBankEncryptionKey() {
        return bankEncryptionKey;
    }

    public void setBankEncryptionKey(String bankEncryptionKey) {
        this.bankEncryptionKey = bankEncryptionKey;
    }

    private boolean enabled = false;
    private Vnpay vnpay = new Vnpay();
    private Expiration expiration = new Expiration();

    public boolean isEnabled() {
        return enabled;
    }

    public void setEnabled(boolean enabled) {
        this.enabled = enabled;
    }

    public Vnpay getVnpay() {
        return vnpay;
    }

    public void setVnpay(Vnpay vnpay) {
        this.vnpay = vnpay != null ? vnpay : new Vnpay();
    }

    public Expiration getExpiration() {
        return expiration;
    }

    public void setExpiration(Expiration expiration) {
        this.expiration = expiration != null ? expiration : new Expiration();
    }

    public static class Expiration {
        private boolean enabled = true;
        private String cron = "0 * * * * *";
        private int batchSize = 50;

        public boolean isEnabled() {
            return enabled;
        }

        public void setEnabled(boolean enabled) {
            this.enabled = enabled;
        }

        public String getCron() {
            return cron;
        }

        public void setCron(String cron) {
            this.cron = cron;
        }

        public int getBatchSize() {
            return batchSize;
        }

        public void setBatchSize(int batchSize) {
            this.batchSize = batchSize;
        }
    }

    public static class Vnpay {

        private String environment = ENV_SANDBOX;
        private String tmnCode = "";
        private String hashSecret = "";
        private String payUrl = "https://sandbox.vnpaytest.vn/paymentv2/vpcpay.html";
        private String queryUrl = "https://sandbox.vnpaytest.vn/merchant_webapi/api/transaction";
        private String returnUrl = "http://localhost:8080/api/payments/vnpay/return";
        private String ipnUrl = "";
        private String frontendResultUrl = "http://localhost:5173/payments/result";
        private String version = "2.1.0";
        private String orderType = "other";
        private String locale = "vn";
        private Duration paymentTimeout = Duration.ofMinutes(10);
        private Duration connectTimeout = Duration.ofSeconds(5);
        private Duration readTimeout = Duration.ofSeconds(10);
        private Duration syncMinInterval = Duration.ofSeconds(10);
        private Duration notFoundExpireGrace = Duration.ofSeconds(60);

        public String getNormalizedEnvironment() {
            return environment == null ? "" : environment.trim().toLowerCase(Locale.ROOT);
        }

        public String getEnvironment() {
            return environment;
        }

        public void setEnvironment(String environment) {
            this.environment = environment;
        }

        public String getTmnCode() {
            return tmnCode;
        }

        public void setTmnCode(String tmnCode) {
            this.tmnCode = tmnCode;
        }

        public String getHashSecret() {
            return hashSecret;
        }

        public void setHashSecret(String hashSecret) {
            this.hashSecret = hashSecret;
        }

        public String getPayUrl() {
            return payUrl;
        }

        public void setPayUrl(String payUrl) {
            this.payUrl = payUrl;
        }

        public String getQueryUrl() {
            return queryUrl;
        }

        public void setQueryUrl(String queryUrl) {
            this.queryUrl = queryUrl;
        }

        public String getReturnUrl() {
            return returnUrl;
        }

        public void setReturnUrl(String returnUrl) {
            this.returnUrl = returnUrl;
        }

        public String getIpnUrl() {
            return ipnUrl;
        }

        public void setIpnUrl(String ipnUrl) {
            this.ipnUrl = ipnUrl;
        }

        public String getFrontendResultUrl() {
            return frontendResultUrl;
        }

        public void setFrontendResultUrl(String frontendResultUrl) {
            this.frontendResultUrl = frontendResultUrl;
        }

        public String getVersion() {
            return version;
        }

        public void setVersion(String version) {
            this.version = version;
        }

        public String getOrderType() {
            return orderType;
        }

        public void setOrderType(String orderType) {
            this.orderType = orderType;
        }

        public String getLocale() {
            return locale;
        }

        public void setLocale(String locale) {
            this.locale = locale;
        }

        public Duration getPaymentTimeout() {
            return paymentTimeout;
        }

        public void setPaymentTimeout(Duration paymentTimeout) {
            this.paymentTimeout = paymentTimeout;
        }

        public Duration getConnectTimeout() {
            return connectTimeout;
        }

        public void setConnectTimeout(Duration connectTimeout) {
            this.connectTimeout = connectTimeout;
        }

        public Duration getReadTimeout() {
            return readTimeout;
        }

        public void setReadTimeout(Duration readTimeout) {
            this.readTimeout = readTimeout;
        }

        public Duration getSyncMinInterval() {
            return syncMinInterval;
        }

        public void setSyncMinInterval(Duration syncMinInterval) {
            this.syncMinInterval = syncMinInterval;
        }

        public Duration getNotFoundExpireGrace() {
            return notFoundExpireGrace;
        }

        public void setNotFoundExpireGrace(Duration notFoundExpireGrace) {
            this.notFoundExpireGrace = notFoundExpireGrace;
        }

        @Override
        public String toString() {
            return "Vnpay{"
                    + "environment='" + environment + '\''
                    + ", tmnCode='" + (tmnCode != null && !tmnCode.isBlank() ? "[CONFIGURED]" : "") + '\''
                    + ", hashSecret='" + (hashSecret != null && !hashSecret.isBlank() ? "[REDACTED]" : "") + '\''
                    + ", payUrl='" + payUrl + '\''
                    + ", queryUrl='" + queryUrl + '\''
                    + ", returnUrl='" + returnUrl + '\''
                    + ", ipnUrl='" + ipnUrl + '\''
                    + ", frontendResultUrl='" + frontendResultUrl + '\''
                    + ", version='" + version + '\''
                    + '}';
        }
    }
}
