package com.zanskargear.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.util.HexFormat;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class RazorpayPaymentServiceTest {

    private static final String TEST_KEY_ID = "rzp_test_unit_key";
    private static final String TEST_KEY_SECRET = "unit_test_razorpay_secret";

    private RazorpayPaymentService service;

    @BeforeEach
    void setUp() {
        service = new RazorpayPaymentService(TEST_KEY_ID, TEST_KEY_SECRET);
    }

    private String computeHmac(String orderId, String paymentId, String secret) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        return HexFormat.of().formatHex(mac.doFinal((orderId + "|" + paymentId).getBytes(StandardCharsets.UTF_8)));
    }

    @Test
    @DisplayName("Accepts valid HMAC-SHA256 Razorpay payment signature")
    void verifyValidSignature() throws Exception {
        String orderId = "order_Zanskar1001";
        String paymentId = "pay_Zanskar9001";
        String signature = computeHmac(orderId, paymentId, TEST_KEY_SECRET);

        assertTrue(service.verifyPaymentSignature(orderId, paymentId, signature));
    }

    @Test
    @DisplayName("Rejects tampered payment signature")
    void rejectTamperedSignature() throws Exception {
        String orderId = "order_Zanskar1001";
        String paymentId = "pay_Zanskar9001";
        String wrongSignature = computeHmac(orderId, "pay_Tampered9999", TEST_KEY_SECRET);

        assertFalse(service.verifyPaymentSignature(orderId, paymentId, wrongSignature));
    }

    @Test
    @DisplayName("Rejects signature signed with a different secret")
    void rejectWrongSecretSignature() throws Exception {
        String orderId = "order_Zanskar1001";
        String paymentId = "pay_Zanskar9001";
        String wrongSecretSignature = computeHmac(orderId, paymentId, "attacker_secret");

        assertFalse(service.verifyPaymentSignature(orderId, paymentId, wrongSecretSignature));
    }

    @Test
    @DisplayName("Rejects null orderId, paymentId, or signature")
    void rejectNullInputs() {
        assertFalse(service.verifyPaymentSignature(null, "pay_1", "sig"));
        assertFalse(service.verifyPaymentSignature("order_1", null, "sig"));
        assertFalse(service.verifyPaymentSignature("order_1", "pay_1", null));
    }
}
