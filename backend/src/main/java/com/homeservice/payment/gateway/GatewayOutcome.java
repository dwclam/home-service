package com.homeservice.payment.gateway;

/**
 * Normalized gateway payment outcome derived from verified IPN or QueryDR evidence.
 */
public enum GatewayOutcome {
    /** Verified collected payment (e.g. VNPay vnp_ResponseCode=00 AND vnp_TransactionStatus=00). */
    SUCCEEDED,
    /** Gateway confirms transaction is still in progress / incomplete. */
    PENDING,
    /** Gateway confirms transaction failed / was cancelled without collecting funds. */
    FAILED,
    /** Gateway confirms payment attempt expired without collecting funds. */
    EXPIRED,
    /** QueryDR confirms gateway has no record of this merchant reference (e.g. VNPay 91). */
    NOT_FOUND,
    /** Inconclusive, reversal/fraud-review, or unrecognized status — must NOT be treated as FAILED or SUCCEEDED. */
    UNKNOWN
}
