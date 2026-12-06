package com.homeservice.payment.util;

import java.math.BigDecimal;
import java.math.RoundingMode;

/**
 * Exact integer VND percentage calculation using ROUND_HALF_UP (database-design-final.md).
 */
public final class MoneyMath {

    private static final BigDecimal ONE_HUNDRED = BigDecimal.valueOf(100);

    private MoneyMath() {
    }

    public static long percentageHalfUp(long amountVnd, int percent) {
        if (amountVnd < 0) {
            throw new IllegalArgumentException("Số tiền VND không được âm.");
        }
        if (percent < 0 || percent > 100) {
            throw new IllegalArgumentException("Tỷ lệ phần trăm phải nằm trong khoảng 0..100.");
        }
        return BigDecimal.valueOf(amountVnd)
                .multiply(BigDecimal.valueOf(percent))
                .divide(ONE_HUNDRED, 0, RoundingMode.HALF_UP)
                .longValueExact();
    }
}
