package com.homeservice.payment.service;

import com.homeservice.payment.dto.response.VnpayIpnResponse;
import com.homeservice.payment.gateway.GatewayNotificationResult;
import com.homeservice.payment.gateway.PaymentGateway;
import com.homeservice.payment.repository.PaymentTransactionRepository;
import com.homeservice.payment.util.PaymentLogSanitizer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.util.Map;

/**
 * Handles public VNPay callbacks ({@code GET /api/payments/vnpay/ipn} and {@code GET /api/payments/vnpay/return}).
 * <p>
 * Deliberately NOT annotated with {@code @Transactional}:
 * <ul>
 *     <li>IPN delegates DB writes to {@link PaymentReconciliationService} so the transaction commits
 *         completely BEFORE an ACK ({@code 00}/{@code 01}/{@code 02}/{@code 04}) is returned. Any DB
 *         error rolls back atomically and returns {@code 99 Unknown error}.</li>
 *     <li>Return URL is strictly read-only and NEVER mutates payment or booking state.</li>
 * </ul>
 */
@Service
public class VnpayCallbackService {

    private static final Logger log = LoggerFactory.getLogger(VnpayCallbackService.class);
    private static final int MAX_MERCHANT_REF_LOOKUP_LENGTH = 100;

    private final PaymentGateway paymentGateway;
    private final PaymentReconciliationService reconciliationService;
    private final PaymentTransactionRepository paymentRepository;

    public VnpayCallbackService(
            PaymentGateway paymentGateway,
            PaymentReconciliationService reconciliationService,
            PaymentTransactionRepository paymentRepository
    ) {
        this.paymentGateway = paymentGateway;
        this.reconciliationService = reconciliationService;
        this.paymentRepository = paymentRepository;
    }

    /**
     * Verifies and processes an incoming VNPay IPN request, returning raw VNPay {@code RspCode/Message}
     * strictly AFTER database commit (or {@code 99} if disabled/rolled back).
     */
    public VnpayIpnResponse handleIpn(Map<String, String> params) {
        if (!paymentGateway.isEnabled()) {
            return VnpayIpnResponse.unknownError();
        }

        final GatewayNotificationResult verified;
        try {
            verified = paymentGateway.verifyIpnNotification(params);
        } catch (RuntimeException ex) {
            log.warn("VNPay IPN verification failed unexpectedly: {}", ex.getClass().getSimpleName());
            return VnpayIpnResponse.unknownError();
        }

        if (verified == null || !verified.valid()) {
            if (verified == null || verified.failure() == null) {
                return VnpayIpnResponse.unknownError();
            }
            return switch (verified.failure()) {
                case INVALID_SIGNATURE, MERCHANT_MISMATCH -> VnpayIpnResponse.invalidChecksum();
                case INVALID_AMOUNT -> VnpayIpnResponse.invalidAmount();
                case INVALID_PAYLOAD, NONE -> VnpayIpnResponse.unknownError();
            };
        }

        final PaymentReconciliationService.ReconciliationResult result;
        try {
            result = reconciliationService.reconcileVerifiedNotification(verified);
        } catch (RuntimeException ex) {
            log.error("VNPay IPN reconciliation failed and rolled back (ref={}, error={})",
                    PaymentLogSanitizer.safeRef(verified.merchantReference()), ex.getClass().getSimpleName(), ex);
            return VnpayIpnResponse.unknownError();
        }

        return switch (result.status()) {
            case APPLIED, UNKNOWN_OUTCOME_RECORDED -> VnpayIpnResponse.confirmSuccess();
            case ALREADY_CONFIRMED -> VnpayIpnResponse.orderAlreadyConfirmed();
            case ORDER_NOT_FOUND -> VnpayIpnResponse.orderNotFound();
            case AMOUNT_MISMATCH_RECORDED, AMOUNT_MISMATCH_UNAPPLIED -> VnpayIpnResponse.invalidAmount();
            case CONFLICT_NEEDS_REVIEW -> VnpayIpnResponse.unknownError();
        };
    }

    /**
     * Builds a safe frontend result redirect URI for browser return from VNPay.
     * Verifies VNPay signature and merchant code before looking up internal {@code paymentId}
     * or deriving non-authoritative {@code returnStatus}. NEVER confirms payment or mutates DB state.
     */
    public URI buildReturnRedirectUri(Map<String, String> params) {
        String rawTxnRef = params != null ? params.get("vnp_TxnRef") : null;
        String merchantReference = rawTxnRef != null ? rawTxnRef.trim() : null;

        boolean verifiedReturn = paymentGateway.verifyReturnParameters(params);
        Long paymentId = null;
        String returnStatusHint = "unverified";

        if (verifiedReturn) {
            if (merchantReference != null && !merchantReference.isEmpty()
                    && merchantReference.length() <= MAX_MERCHANT_REF_LOOKUP_LENGTH) {
                paymentId = paymentRepository.findIdByMerchantReference(merchantReference).orElse(null);
            }
            String rawResponseCode = params != null ? params.get("vnp_ResponseCode") : null;
            returnStatusHint = mapNonAuthoritativeReturnHint(rawResponseCode);
        }

        return paymentGateway.buildFrontendResultRedirectUri(paymentId, merchantReference, returnStatusHint);
    }

    private static String mapNonAuthoritativeReturnHint(String rawResponseCode) {
        if (rawResponseCode == null || rawResponseCode.isBlank()) {
            return "pending_verification";
        }
        String code = rawResponseCode.trim();
        return switch (code) {
            case "00" -> "pending_verification";
            case "24" -> "cancelled";
            case "11" -> "expired";
            default -> "unverified";
        };
    }
}
