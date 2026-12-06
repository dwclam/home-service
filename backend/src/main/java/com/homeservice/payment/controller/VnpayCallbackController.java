package com.homeservice.payment.controller;

import com.homeservice.payment.dto.response.VnpayIpnResponse;
import com.homeservice.payment.service.VnpayCallbackService;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.net.URI;
import java.util.Map;

/**
 * Public VNPay gateway callback endpoints (UC49 / PAY-05):
 * <ul>
 *     <li>{@code GET /api/payments/vnpay/ipn}: server-to-server signed callback returning raw VNPay {@code RspCode/Message}.</li>
 *     <li>{@code GET /api/payments/vnpay/return}: browser redirect back to configured frontend result URL (read-only).</li>
 * </ul>
 */
@RestController
@RequestMapping("/api/payments/vnpay")
public class VnpayCallbackController {

    private final VnpayCallbackService vnpayCallbackService;

    public VnpayCallbackController(VnpayCallbackService vnpayCallbackService) {
        this.vnpayCallbackService = vnpayCallbackService;
    }

    @GetMapping("/ipn")
    public ResponseEntity<VnpayIpnResponse> handleIpn(@RequestParam Map<String, String> params) {
        VnpayIpnResponse response = vnpayCallbackService.handleIpn(params);
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(response);
    }

    @GetMapping("/return")
    public ResponseEntity<Void> handleReturn(@RequestParam Map<String, String> params) {
        URI redirectUri = vnpayCallbackService.buildReturnRedirectUri(params);
        return ResponseEntity.status(HttpStatus.FOUND)
                .cacheControl(CacheControl.noStore())
                .location(redirectUri)
                .build();
    }
}
