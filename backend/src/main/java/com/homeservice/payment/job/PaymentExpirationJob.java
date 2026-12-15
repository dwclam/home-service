package com.homeservice.payment.job;

import com.homeservice.payment.config.PaymentProperties;
import com.homeservice.payment.service.PaymentExpirationService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Tác vụ nền định kỳ tự động chuyển các lượt thanh toán VNPay đang CREATED/PENDING quá hạn (mặc định 10 phút)
 * sang trạng thái EXPIRED để giải phóng khách hàng tạo lượt thanh toán mới khi bỏ dở tab thanh toán.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class PaymentExpirationJob {

    private final PaymentExpirationService paymentExpirationService;
    private final PaymentProperties paymentProperties;

    @Scheduled(cron = "${app.payment.expiration.cron:0 * * * * *}")
    public void run() {
        if (paymentProperties != null
                && paymentProperties.getExpiration() != null
                && !paymentProperties.getExpiration().isEnabled()) {
            log.trace("Payment expiration job is disabled, skipping execution");
            return;
        }

        try {
            int expiredCount = paymentExpirationService.expireOverduePayments();
            if (expiredCount > 0) {
                log.info("Payment expiration job completed: {} overdue payment(s) expired", expiredCount);
            }
        } catch (Throwable ex) {
            log.error("Lỗi ngoài dự kiến khi thực thi PaymentExpirationJob", ex);
        }
    }
}
