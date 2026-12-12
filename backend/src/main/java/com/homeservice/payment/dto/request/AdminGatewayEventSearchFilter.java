package com.homeservice.payment.dto.request;

import com.homeservice.payment.enums.GatewayEventProcessingStatus;
import com.homeservice.payment.enums.GatewayEventType;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.springframework.format.annotation.DateTimeFormat;

import java.time.Instant;

@Getter
@Setter
@NoArgsConstructor
public class AdminGatewayEventSearchFilter {

    private GatewayEventProcessingStatus processingStatus;
    private GatewayEventType eventType;
    private Long paymentTransactionId;
    private Boolean orphanOnly;
    private String keyword;

    @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME)
    private Instant receivedFrom;

    @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME)
    private Instant receivedTo;

    private Integer page = 0;
    private Integer size = 20;

    public Integer getPage() {
        return page == null ? 0 : Math.max(0, page);
    }

    public Integer getSize() {
        return size == null ? 20 : Math.max(1, Math.min(100, size));
    }
}
