# Zanskar Gear — Trekking & Mountaineering E-Commerce

Structured monorepo organized into dedicated `frontend/`, `backend/`, and `database/` directories.

## Project Structure

```text
├── frontend/                  # React 19 + TypeScript + Tailwind CSS storefront & admin UI
│   ├── src/
│   │   ├── components/        # ProductCard, CartDrawer, CheckoutModal, AccountView (Settings + Theme), AdminDashboard
│   │   ├── lib/               # Firebase client auth, INR formatting, Light/Dark/System theme manager
│   │   ├── types/             # Shared TypeScript DTO interfaces
│   │   ├── App.tsx            # Storefront root component
│   │   └── index.css          # Tailwind v4 theme tokens & @custom-variant dark
│   ├── Dockerfile             # Multi-stage Vite -> Nginx container
│   └── nginx.conf             # SPA routing + /api proxy config
├── backend/
│   ├── node-express/          # Live Express REST API (Cloud SQL + Firebase Admin + Razorpay HMAC verification)
│   └── java-spring/           # Production Java 21 / Spring Boot 3.4.2 Maven API (pom.xml, Razorpay SDK, AWS S3 SDK)
├── database/
│   ├── schema.ts              # 11-table PostgreSQL schema (Drizzle ORM)
│   ├── index.ts               # Cloud SQL pg.Pool configuration
│   ├── seed-data.ts           # Realistic Indian trekking catalog & reviews
│   ├── ensure-seed.ts         # Idempotent lazy seeder
│   └── migrations/
│       └── V1__init_schema.sql# Canonical PostgreSQL DDL migration
├── docs/
│   ├── AWS_DEPLOYMENT.md      # ECS Fargate, ECR, RDS, S3 & CloudFront guide
│   └── MAVEN_DEPENDENCIES.md  # Exact annotated Maven dependencies table
├── src/                       # Thin AI Studio runtime bridges & generated images
│   ├── assets/images/         # Generated studio product & hero photography
│   ├── db/drizzle.config.ts   # Drizzle Kit config pointing to ./database/schema.ts
│   └── main.tsx               # Boots ../frontend/src/App.tsx
├── server.ts                  # Thin entrypoint booting ./backend/node-express/app.ts
├── docker-compose.yml         # Local stack (PostgreSQL 16, LocalStack S3, Java API, Nginx Frontend)
└── Jenkinsfile                # CI/CD pipeline (Maven verify, Vite build, ECR push, ECS deploy)
```
