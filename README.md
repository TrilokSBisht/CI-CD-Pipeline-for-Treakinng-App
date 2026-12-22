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
├── public/images/             # Standard Vite static hero & product photography (/images/*.jpg)
├── src/                       # Thin AI Studio runtime bridges & source image backups
│   ├── assets/images/         # Original generated product & hero photography
│   ├── db/drizzle.config.ts   # Drizzle Kit config pointing to ./database/schema.ts
│   └── main.tsx               # Boots ../frontend/src/App.tsx
├── server.ts                  # Thin entrypoint booting ./backend/node-express/app.ts
├── docker-compose.yml         # Local stack (PostgreSQL 16, LocalStack S3, Java API, Nginx Frontend)
└── Jenkinsfile                # CI/CD pipeline (Maven verify, Vite build, ECR push, ECS deploy)
```

## Running on Localhost

### Option A — Full-Stack Node/Express + React (recommended for Google Sign-In & Admin)
1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and fill in your local PostgreSQL credentials:
   ```env
   SQL_HOST=localhost
   SQL_PORT=5432
   SQL_DB_NAME=zanskar_gear
   SQL_USER=postgres
   SQL_PASSWORD=your_password
   ADMIN_EMAIL=you@example.com
   ```
3. Push the 11-table schema to PostgreSQL:
   ```bash
   npx drizzle-kit push --config=src/db/drizzle.config.ts
   ```
4. Start the app on `http://localhost:3000`:
   ```bash
   npm run dev
   ```
   Categories, products, inventory, and reviews seed automatically on first request, and all hero/product images serve directly from `/public/images/`.

### Fix Google Sign-In on Localhost
- Always open **`http://localhost:3000`** (avoid raw IP addresses or `127.0.0.1` unless added as an authorized domain).
- In **Firebase Console → Authentication → Settings → Authorized domains**, ensure `localhost` (and any custom local host you use) is listed.
- In **Firebase Console → Authentication → Sign-in method**, confirm **Google** is enabled.
- Ensure your local PostgreSQL database is running and `.env` matches it, otherwise `/api/me` returns `503` right after Google login succeeds.

### Option B — Docker Compose (PostgreSQL + Java Spring Boot + Nginx Frontend)
```bash
docker compose up --build
```
PostgreSQL automatically applies `database/migrations/V1__init_schema.sql` and `V2__seed_data.sql` on initial volume creation, and `CatalogController` serves `/api/categories`, `/api/products`, `/api/reviews/featured`, and `/api/coupons/validate` on port `8080`.

