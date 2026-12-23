# Required Maven Dependencies (`backend/java-spring/pom.xml`)

Java version: **21 (LTS)** · Spring Boot parent: **4.2.1**

| Dependency (`groupId:artifactId`) | Version | Purpose |
| :--- | :--- | :--- |
| `org.springframework.boot:spring-boot-starter-web` | 3.4.2 (managed) | REST API controllers, Jackson JSON, embedded Tomcat |
| `org.springframework.boot:spring-boot-starter-security` | 3.4.2 (managed) | Stateless JWT authentication, RBAC (`CUSTOMER` / `ADMIN`), BCrypt |
| `org.springframework.boot:spring-boot-starter-data-jpa` | 3.4.2 (managed) | Hibernate ORM & Spring Data JPA repositories |
| `org.springframework.boot:spring-boot-starter-validation` | 3.4.2 (managed) | Jakarta Bean Validation (`@Valid`, `@NotBlank`, `@Min`, `@Pattern`) |
| `org.springframework.boot:spring-boot-starter-actuator` | 3.4.2 (managed) | `/actuator/health/liveness` & `/readiness` probes for ECS Fargate |
| `org.postgresql:postgresql` | managed (`runtime`) | PostgreSQL JDBC driver |
| `org.flywaydb:flyway-core` | managed | Versioned SQL database migrations (`V1__init_schema.sql`) |
| `org.flywaydb:flyway-database-postgresql` | managed | PostgreSQL dialect module required by Flyway 10+ |
| `io.jsonwebtoken:jjwt-api` | `0.12.6` | JWT generation & parsing API |
| `io.jsonwebtoken:jjwt-impl` | `0.12.6` (`runtime`) | JJWT runtime implementation |
| `io.jsonwebtoken:jjwt-jackson` | `0.12.6` (`runtime`) | JJWT JSON claims serialization |
| `com.razorpay:razorpay-java` | `1.4.10` | Official Razorpay Java SDK (orders, payments, test/live mode) |
| `com.squareup.okhttp3:okhttp` and `com.squareup.okhttp3:logging-interceptor` | `4.12.0` (`dependencyManagement`) | Overrides vulnerable transitive OkHttp dependencies from Razorpay SDK (Trivy fix) |
| `software.amazon.awssdk:s3` | `2.29.51` (via BOM) | AWS S3 uploads & presigned PUT URLs for product imagery |
| `org.springdoc:springdoc-openapi-starter-webmvc-ui` | `3.3.0` | OpenAPI 3 specification & Swagger UI |
| `org.projectlombok:lombok` | `1.18.36` (`optional`) | Reduces entity/DTO boilerplate (`@Getter`, `@Setter`, `@Builder`) |
| `org.mapstruct:mapstruct` | `1.6.3` | Type-safe compile-time entity ↔ DTO mapping |
| `com.fasterxml.jackson.datatype:jackson-datatype-jsr310` | managed | `Instant` / `LocalDateTime` JSON serialization |
| `org.springframework.boot:spring-boot-starter-test` | managed (`test`) | JUnit 5, Mockito, MockMvc |
| `org.springframework.security:spring-security-test` | managed (`test`) | Security context helpers for RBAC tests |
| `org.testcontainers:junit-jupiter` | `1.20.4` (`test`) | Ephemeral container integration testing |
| `org.testcontainers:postgresql` | `1.20.4` (`test`) | Real PostgreSQL 16 integration tests in CI |
| `org.apache.maven.plugins:maven-surefire-plugin` | managed (`plugin`) | Executes JUnit 5 `*Test.java` suites and emits Surefire XML reports |
| `org.jacoco:jacoco-maven-plugin` | `0.8.12` (`plugin`) | JaCoCo code coverage agent, HTML/XML reports, and 60% line-coverage check |