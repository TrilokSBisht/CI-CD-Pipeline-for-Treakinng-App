# AWS Deployment Guide — Zanskar Gear

Target region: **`ap-south-1` (Mumbai)** for lowest latency across India.

## Architecture Overview
- **Frontend (`dist/`)**: Hosted on **Amazon S3** (private bucket with Origin Access Control) + served globally via **Amazon CloudFront**.
- **Backend (`backend-java/`)**: Containerized **Java 21 Spring Boot 3** API stored in **Amazon ECR** and deployed to **Amazon ECS Fargate** behind an Application Load Balancer (ALB).
- **Database**: **Amazon RDS for PostgreSQL 16** (Multi-AZ in private subnets).
- **Media Storage**: **Amazon S3** bucket (`zanskar-gear-media`) fronted by **CloudFront** using IAM task role permissions (zero static AWS keys in containers).
- **Secrets**: **AWS Secrets Manager** injecting `DB_PASSWORD`, `JWT_SECRET`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` into the ECS task definition.

## Step 1: Provision RDS PostgreSQL
1. Create a PostgreSQL 16 RDS instance inside private VPC subnets.
2. Restrict inbound port `5432` to the **ECS Fargate task security group** only.
3. Database migrations run automatically on backend boot via **Flyway** (`V1__init_schema.sql`).

## Step 2: Create S3 Buckets & CloudFront
1. `zanskar-gear-web`: Static React build (`npm run build` -> upload `dist/`). Enable CloudFront OAC and map `403/404` -> `/index.html` (`200`) for SPA routing.
2. `zanskar-gear-media`: Product images uploaded via backend presigned URLs (`S3StorageService`). Attach CloudFront distribution and set `AWS_CLOUDFRONT_DOMAIN`.

## Step 3: Push Images to Amazon ECR
```bash
aws ecr create-repository --repository-name zanskar-gear-backend --region ap-south-1
aws ecr get-login-password --region ap-south-1 | docker login --username AWS --password-stdin <ACCOUNT_ID>.dkr.ecr.ap-south-1.amazonaws.com
docker build -t <ACCOUNT_ID>.dkr.ecr.ap-south-1.amazonaws.com/zanskar-gear-backend:1.0.0 ./backend-java
docker push <ACCOUNT_ID>.dkr.ecr.ap-south-1.amazonaws.com/zanskar-gear-backend:1.0.0
```

## Step 4: Deploy on ECS Fargate
1. Create ECS cluster `zanskar-gear-prod`.
2. Attach an IAM **Task Role** allowing `s3:PutObject` and `s3:GetObject` on `arn:aws:s3:::zanskar-gear-media/*`.
3. Configure ALB target group health check path to **`/api/health`** (port `8080`, HTTP `200`).
4. Map `api.zanskargear.in` via Route 53 + ACM TLS certificate to the ALB.

## Step 5: Razorpay Production Switchover
1. Replace test keys in AWS Secrets Manager with live `rzp_live_*` credentials.
2. Configure Razorpay webhook pointing to `https://api.zanskargear.in/api/payments/razorpay/webhook` using `RAZORPAY_WEBHOOK_SECRET`.
