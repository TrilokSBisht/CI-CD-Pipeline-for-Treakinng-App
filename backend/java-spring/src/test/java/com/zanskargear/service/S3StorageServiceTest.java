package com.zanskargear.service;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import software.amazon.awssdk.services.s3.presigner.model.PresignedPutObjectRequest;
import software.amazon.awssdk.services.s3.presigner.model.PutObjectPresignRequest;

import java.net.URI;
import java.time.Duration;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class S3StorageServiceTest {

    @Mock
    private S3Presigner s3Presigner;

    @Test
    @DisplayName("Uses CloudFront domain and sanitizes object key when configured")
    void generatesPresignedUrlWithCloudFront() throws Exception {
        PresignedPutObjectRequest presigned = mock(PresignedPutObjectRequest.class);
        when(presigned.url()).thenReturn(URI.create("https://signed.example.com/upload").toURL());
        when(s3Presigner.presignPutObject(any(PutObjectPresignRequest.class))).thenReturn(presigned);

        S3StorageService service = new S3StorageService(
                s3Presigner, "zanskar-gear-media", "ap-south-1", "cdn.zanskargear.in");

        Map<String, String> result = service.generatePresignedUploadUrl("trek pack (1)@.jpg", "image/jpeg");

        assertTrue(result.get("key").startsWith("products/"));
        assertTrue(result.get("key").endsWith("trek-pack--1--.jpg"));
        assertEquals("https://signed.example.com/upload", result.get("uploadUrl"));
        assertEquals("https://cdn.zanskargear.in/" + result.get("key"), result.get("publicUrl"));

        ArgumentCaptor<PutObjectPresignRequest> captor = ArgumentCaptor.forClass(PutObjectPresignRequest.class);
        verify(s3Presigner).presignPutObject(captor.capture());
        assertEquals(Duration.ofMinutes(10), captor.getValue().signatureDuration());
        assertEquals("zanskar-gear-media", captor.getValue().putObjectRequest().bucket());
        assertEquals("image/jpeg", captor.getValue().putObjectRequest().contentType());
    }

    @Test
    @DisplayName("Falls back to regional S3 endpoint when CloudFront domain is blank")
    void fallsBackToS3RegionalHost() throws Exception {
        PresignedPutObjectRequest presigned = mock(PresignedPutObjectRequest.class);
        when(presigned.url()).thenReturn(URI.create("https://signed.example.com/s3").toURL());
        when(s3Presigner.presignPutObject(any(PutObjectPresignRequest.class))).thenReturn(presigned);

        S3StorageService service = new S3StorageService(
                s3Presigner, "zanskar-gear-media", "ap-south-1", "   ");

        Map<String, String> result = service.generatePresignedUploadUrl("boots.webp", "image/webp");

        assertEquals(
                "https://zanskar-gear-media.s3.ap-south-1.amazonaws.com/" + result.get("key"),
                result.get("publicUrl"));
    }
}
