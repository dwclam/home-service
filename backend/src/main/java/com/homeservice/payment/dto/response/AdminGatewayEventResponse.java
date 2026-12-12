package com.homeservice.payment.dto.response;

import com.homeservice.payment.enums.GatewayEventProcessingStatus;
import com.homeservice.payment.enums.GatewayEventType;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;

@Getter
@Setter
@NoArgsConstructor
public class AdminGatewayEventResponse {

    private Long id;
    private String processor;
    private String eventKey;
    private GatewayEventType eventType;
    private Long paymentTransactionId;
    private Long refundId;
    private String merchantReference;
    private String externalReference;
    private GatewayEventProcessingStatus processingStatus;
    private Instant receivedAt;
    private Instant processedAt;
    private String processingError;
    private String verifiedPayload;
    private Instant createdAt;
    private Instant updatedAt;
}
