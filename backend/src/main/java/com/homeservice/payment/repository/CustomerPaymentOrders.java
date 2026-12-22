package com.homeservice.payment.repository;

import com.homeservice.payment.dto.request.CustomerPaymentSearchFilter;
import org.springframework.data.domain.Page;

public interface CustomerPaymentOrders {
    Page<Long> findPaymentBookingIds(Long customerId, CustomerPaymentSearchFilter filter);
}
