package com.zanskargear.service;

import com.razorpay.Order;
import com.razorpay.RazorpayClient;
import com.razorpay.RazorpayException;
import org.json.JSONObject;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;

@Service
public class RazorpayPaymentService {

    private final String keyId;
    private final String keySecret;

    public RazorpayPaymentService(
            @Value("${app.razorpay.key-id}") String keyId,
            @Value("${app.razorpay.key-secret}") String keySecret) {
        this.keyId = keyId;
        this.keySecret = keySecret;
    }

    public String createRazorpayOrder(long amountPaise, String receiptOrderNumber) throws RazorpayException {
        RazorpayClient client = new RazorpayClient(keyId, keySecret);
        JSONObject payload = new JSONObject();
        payload.put("amount", amountPaise);
        payload.put("currency", "INR");
        payload.put("receipt", receiptOrderNumber);
        Order order = client.orders.create(payload);
        return order.get("id");
    }

    /**
     * Constant-time HMAC-SHA256 verification.
     * Never trust payment success reported only by the frontend.
     */
    public boolean verifyPaymentSignature(String razorpayOrderId, String razorpayPaymentId, String providedSignature) {
        if (razorpayOrderId == null || razorpayPaymentId == null || providedSignature == null) {
            return false;
        }
        try {
            String message = razorpayOrderId + "|" + razorpayPaymentId;
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(keySecret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            String expectedHex = HexFormat.of().formatHex(mac.doFinal(message.getBytes(StandardCharsets.UTF_8)));
            return MessageDigest.isEqual(
                    expectedHex.getBytes(StandardCharsets.UTF_8),
                    providedSignature.getBytes(StandardCharsets.UTF_8));
        } catch (Exception ex) {
            return false;
        }
    }
}
