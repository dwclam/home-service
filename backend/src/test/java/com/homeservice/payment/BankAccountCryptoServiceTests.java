package com.homeservice.payment;

import com.homeservice.payment.config.PaymentProperties;
import com.homeservice.payment.util.BankAccountCryptoService;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;

import java.util.Base64;

import static org.assertj.core.api.Assertions.*;

class BankAccountCryptoServiceTests {
    @Test
    void usesFreshIvAndAuthenticatesCiphertextAndTag() {
        var crypto = new BankAccountCryptoService(new PaymentProperties(), new MockEnvironment());
        String first = crypto.encrypt("0987654321");
        String second = crypto.encrypt("0987654321");
        assertThat(first).startsWith("v1:").isNotEqualTo(second);
        assertThat(crypto.decrypt(first)).isEqualTo("0987654321");
        assertThat(crypto.decrypt(second)).isEqualTo("0987654321");
        byte[] bytes = Base64.getDecoder().decode(first.substring(3));
        bytes[bytes.length - 1] ^= 1;
        String tampered = "v1:" + Base64.getEncoder().encodeToString(bytes);
        for (String invalid : new String[]{tampered, "v2:" + first.substring(3), "v1:??", "v1:AA=="}) {
            assertThatIllegalStateException().isThrownBy(() -> crypto.decrypt(invalid))
                    .withMessageNotContaining(invalid);
        }
    }

    @Test
    void masksShortAndLongAccountNumbers() {
        assertThat(BankAccountCryptoService.mask(" 0987654321 ")).isEqualTo("******4321");
        assertThat(BankAccountCryptoService.mask("12345")).isEqualTo("****2345");
        assertThat(BankAccountCryptoService.mask("1234")).isEqualTo("****");
        assertThat(BankAccountCryptoService.mask(" ")).isNull();
        assertThat(BankAccountCryptoService.mask(null)).isNull();
    }

    @Test
    void productionRequiresIndependent256BitKeyEvenWhenGatewayDisabled() {
        var env = new MockEnvironment();
        env.setActiveProfiles("prod");
        var props = new PaymentProperties();
        for (String badKey : new String[]{null, " ", "invalid!", "AA==", PaymentProperties.DEV_BANK_KEY}) {
            props.setBankEncryptionKey(badKey);
            assertThatIllegalStateException().isThrownBy(() -> new BankAccountCryptoService(props, env));
        }
        props.setBankEncryptionKey(Base64.getEncoder().encodeToString(new byte[32]));
        var crypto = new BankAccountCryptoService(props, env);
        assertThat(crypto.decrypt(crypto.encrypt("ABC123"))).isEqualTo("ABC123");
    }
}
