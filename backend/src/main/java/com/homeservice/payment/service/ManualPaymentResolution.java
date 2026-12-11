package com.homeservice.payment.service;

import com.homeservice.audit.repository.AdminAuditLogRepository;
import com.homeservice.payment.entity.GatewayEvent;
import com.homeservice.payment.entity.PaymentTransaction;
import com.homeservice.payment.enums.GatewayEventProcessingStatus;
import com.homeservice.payment.gateway.GatewayNotificationResult;
import com.homeservice.payment.gateway.GatewayOutcome;
import com.homeservice.payment.gateway.PaymentGateway;
import com.homeservice.payment.repository.GatewayEventRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;

/** Accessed under the booking and payment locks. Audit event IDs identify what the admin actually reviewed. */
@Component
@RequiredArgsConstructor
class ManualPaymentResolution {
    static final String ACTION = "ADMIN_RESOLVE_UNKNOWN_PAYMENT_FAILED";
    static final String ENTITY_TYPE = "PAYMENT_TRANSACTION";
    static final String EVENT_IDS = "resolvedEventIds";

    private final GatewayEventRepository events;
    private final AdminAuditLogRepository audits;
    private final PaymentGateway gateway;
    private final ObjectMapper json;

    List<Long> closeReviewedEvents(PaymentTransaction payment, Instant now) {
        List<Long> resolved = new ArrayList<>();
        for (GatewayEvent event : events.findPaymentEventsNeedingReviewForUpdate(payment.getId())) {
            GatewayNotificationResult evidence = gateway.parseStoredVerifiedPayload(null, event.getEventKey(),
                    event.getMerchantReference(), event.getExternalReference(), event.getVerifiedPayload());
            if (evidence.verifiedFor(payment.getMerchantReference()) && evidence.outcome() == GatewayOutcome.UNKNOWN
                    && event.getProcessor().equals(evidence.processor()) && payment.getProcessor().equals(evidence.processor())
                    && Objects.equals(payment.getExternalTransactionId(), evidence.externalTransactionId())
                    && (event.getExternalReference() == null || event.getExternalReference().equals(evidence.externalTransactionId()))) {
                event.setExternalReference(evidence.externalTransactionId());
                event.setProcessingStatus(GatewayEventProcessingStatus.APPLIED);
                event.setProcessedAt(now);
                event.setProcessingError("Admin đã đóng giao dịch sau đối soát.");
                resolved.add(event.getId());
            }
        }
        return resolved;
    }

    boolean coversUnknown(PaymentTransaction payment, GatewayNotificationResult evidence) {
        List<String> decisions = audits.findChanges(ENTITY_TYPE, payment.getId().toString(), ACTION);
        if (decisions.isEmpty()) {
            return false;
        }
        Set<Long> matchingEvents = new HashSet<>(events.findAppliedPaymentEventIds(payment.getId(),
                evidence.processor(), evidence.merchantReference(), evidence.externalTransactionId()));
        for (String decision : decisions) {
            JsonNode changes = json.readTree(decision);
            JsonNode before = changes.path("before");
            // Older audits have event IDs but no external ID snapshot. Never treat a missing ID as a wildcard.
            String closedExternalId = before.has("externalTransactionId")
                    ? before.path("externalTransactionId").asString(null) : payment.getExternalTransactionId();
            if (!Objects.equals(closedExternalId, evidence.externalTransactionId())) {
                continue;
            }
            JsonNode reviewedIds = changes.path(EVENT_IDS);
            if (reviewedIds.isArray()) {
                for (JsonNode id : reviewedIds) {
                    if (id.isIntegralNumber() && matchingEvents.contains(id.longValue())) {
                        return true;
                    }
                }
            }
        }
        return false;
    }
}
