package com.homeservice.payment.dto.response;

import com.fasterxml.jackson.annotation.JsonProperty;

/**
 * Raw JSON acknowledgement required by VNPay IPN specification:
 * {"RspCode":"00","Message":"Confirm Success"}.
 * Must NOT be wrapped in StandardResponse.
 */
public class VnpayIpnResponse {

    @JsonProperty("RspCode")
    private String rspCode;

    @JsonProperty("Message")
    private String message;

    public VnpayIpnResponse() {
    }

    public VnpayIpnResponse(String rspCode, String message) {
        this.rspCode = rspCode;
        this.message = message;
    }

    public static VnpayIpnResponse confirmSuccess() {
        return new VnpayIpnResponse("00", "Confirm Success");
    }

    public static VnpayIpnResponse orderNotFound() {
        return new VnpayIpnResponse("01", "Order not Found");
    }

    public static VnpayIpnResponse orderAlreadyConfirmed() {
        return new VnpayIpnResponse("02", "Order already confirmed");
    }

    public static VnpayIpnResponse invalidAmount() {
        return new VnpayIpnResponse("04", "Invalid amount");
    }

    public static VnpayIpnResponse invalidChecksum() {
        return new VnpayIpnResponse("97", "Invalid Checksum");
    }

    public static VnpayIpnResponse unknownError() {
        return new VnpayIpnResponse("99", "Unknown error");
    }

    public String getRspCode() {
        return rspCode;
    }

    public void setRspCode(String rspCode) {
        this.rspCode = rspCode;
    }

    public String getMessage() {
        return message;
    }

    public void setMessage(String message) {
        this.message = message;
    }
}
