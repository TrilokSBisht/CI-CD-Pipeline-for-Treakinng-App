package com.zanskargear.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import software.amazon.awssdk.services.s3.presigner.model.PutObjectPresignRequest;

import java.time.Duration;
import java.util.Map;

@Service
public class S3StorageService {

    private final S3Presigner s3Presigner;
    private final String bucket;
    private final String region;
    private final String cloudFrontDomain;

    public S3StorageService(
            S3Presigner s3Presigner,
            @Value("${app.aws.s3-bucket}") String bucket,
            @Value("${app.aws.region}") String region,
            @Value("${app.aws.cloudfront-domain:}") String cloudFrontDomain) {
        this.s3Presigner = s3Presigner;
        this.bucket = bucket;
        this.region = region;
        this.cloudFrontDomain = cloudFrontDomain;
    }

    public Map<String, String> generatePresignedUploadUrl(String originalFilename, String contentType) {
        String safeName = originalFilename.replaceAll("[^a-zA-Z0-9._-]", "-");
        String objectKey = "products/" + System.currentTimeMillis() + "-" + safeName;

        PutObjectRequest putObjectRequest = PutObjectRequest.builder()
                .bucket(bucket)
                .key(objectKey)
                .contentType(contentType)
                .build();

        PutObjectPresignRequest presignRequest = PutObjectPresignRequest.builder()
                .signatureDuration(Duration.ofMinutes(10))
                .putObjectRequest(putObjectRequest)
                .build();

        String uploadUrl = s3Presigner.presignPutObject(presignRequest).url().toString();
        String publicHost = (cloudFrontDomain != null && !cloudFrontDomain.isBlank())
                ? cloudFrontDomain
                : bucket + ".s3." + region + ".amazonaws.com";

        return Map.of(
                "key", objectKey,
                "uploadUrl", uploadUrl,
                "publicUrl", "https://" + publicHost + "/" + objectKey
        );
    }
}
