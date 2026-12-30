# EDMO 360 – Campaign Planner

A full-stack prototype for **Connected University** (fictional institution) demonstrating human-in-the-loop admissions marketing: enter an event brief, generate channel recommendations, approve a marketing plan, generate and validate marketing assets, and confirm a simulated campaign launch with full audit history.

> **Simulation Notice:** This is a functional prototype using fictional `example.edu` accounts and illustrative planning assumptions. No real advertisements are published, no money is spent, no emails are sent, and no real student data is collected or transmitted.

---

## Run the assignment locally

From the project root, run `npm install` once, then `npm start`. Open http://localhost:4000 after the build completes. This serves the UI and API together. The demo needs no .env file. Select Marketing User and click Sign in.

## Development with hot reload

```bash
git clone https://github.com/prince5489/EDMO-360.git && cd EDMO-360
cp .env.example .env
npm install
npm run dev
```

- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:4000` (health check: `http://localhost:4000/api/health`)

By default (`MONGODB_URI` left blank), the backend uses a durable atomic JSON file store at `server/data/edmo360.json` so you can run and verify persistence across page reloads and server restarts immediately with zero cloud setup. Setting `MONGODB_URI` automatically switches persistence to **MongoDB Atlas via Mongoose**.

---

## Demo Accounts & Seed Data

Passwords are hashed with `crypto.scryptSync` and a unique 16-byte random salt per user (verified in constant time via `crypto.timingSafeEqual`).

| Role | Email | Password | Access |
| :--- | :--- | :--- | :--- |
| **Marketing** (`marketing`) | `marketing@example.edu` | `Password123!` | Full planner access (create, edit, approve, launch) |
| **Admissions Advisor** (`advisor`) | `advisor@example.edu` | `Password123!` | **No access** (Access Denied UI + HTTP `403` from API) |

### Seeded Example Campaign

All budgets and costs use INR. Legacy USD amounts use a fixed ₹92.84 per dollar (Federal Reserve H.10, December 24, 2026). The demo works offline.

- **Institution:** Connected University
- **Event:** Online MBA Live Information Webinar (`webinar`)
- **Program:** Online MBA
- **Date / Time:** January 14, 2027, 6:00 PM ET (`America/New_York`)
- **Target Audience:** Working professionals seeking flexible graduate business education
- **Registration Goal:** 200
- **Total Paid Budget:** `₹3,71,360`

### Step-by-Step Walkthrough
1. Sign in as **`marketing@example.edu`**. Open the seeded **Online MBA Live Information Webinar** (or click **Create Campaign** — you can also try the optional Quick Brief Assistant).
2. Review **Event Brief** (editable; changing it after approval invalidates prior approval and marks downstream assets stale).
3. Review **Plan & Approval**: toggle channels, edit paid budgets, inspect live totals/goal progress and illustrative CPR notes, then click **Approve Marketing Plan**.
4. Click **Generate Assets** to create channel ad copy (one per selected channel), a **Landing Page Draft**, and a **Registration Form Draft**.
5. Edit, preview, regenerate, and approve each asset. Try testing server validation guards:
   - Enter >30 chars in Google Search headline or >90 chars in description.
   - Insert `"Guaranteed admission"` or `"100% acceptance"` into landing-page copy.
   - Remove or pre-check the email-consent checkbox in the registration form.
6. Once all required assets are valid and approved, open **Launch Review**, click **Launch Simulated Campaign**, and confirm inside the modal to view the simulated launch snapshot.
7. Open **Audit History** to verify the backend-generated append-only trail.
8. Sign out and sign in as **`advisor@example.edu`** to verify the Access Denied screen (and HTTP `403` on direct API calls).

---

## Architecture Overview

```mermaid
flowchart LR
  subgraph Client["React + Vite + Tailwind (Vercel)"]
    UI["Login / Dashboard / Stepper Workspace"]
    API["Typed API Client (Bearer + Cookie)"]
    UI --> API
  end

  subgraph Server["Express + TypeScript (Render)"]
    Auth["JWT Auth + Role Middleware (401 / 403)"]
    Routes["REST Routes (/api/*)"]
    CS["CampaignService State Machine"]
    VS["ValidationService (Limits, Claims, Consent)"]
    TG["TextGenerator (Template default / Optional LLM)"]
    AS["AuditService (Append-only)"]
    API --> Auth --> Routes --> CS
    CS --> VS
    CS --> TG
    CS --> AS
  end

  subgraph DB["Persistence Layer (Repository Interface)"]
    Mongo["MongoDB Atlas (Mongoose)"]
    File["Durable JSON File Store (Zero-config dev)"]
  end

  CS --> Mongo
  CS --> File
```

---

## Channel Assumptions & Centralized Copy Limits

All channel limits, CPR estimates, and prohibited-claim rules live in a **single source of truth**: `server/src/config/channelConfig.ts`, served to the UI via `GET /api/config`.

| Channel | Category | Illustrative CPR | Paid Formula | Copy Limits |
| :--- | :--- | :--- | :--- | :--- |
| Meta Ads | Paid | `₹2,599.52` | `floor(budget / 2599.52)` | Primary text ≤ 125, Headline ≤ 40, Description ≤ 30, CTA ≤ 25 |
| LinkedIn Ads | Paid | `₹4,177.80` | `floor(budget / 4177.80)` | Intro text ≤ 150, Headline ≤ 70, Description ≤ 100, CTA ≤ 25 |
| Google Search | Paid | `₹3,249.40` | `floor(budget / 3249.40)` | **Headline ≤ 30**, **Description ≤ 90**, Display path ≤ 15, CTA ≤ 25 |
| Retargeting | Paid | `₹1,671.12` | `floor(budget / 1671.12)` | Headline ≤ 40, Body ≤ 125, CTA ≤ 25 |
| Organic Social | Owned (`₹0`) | N/A | **No division by zero** (`0` paid est.) | Post caption ≤ 280, Hashtags ≤ 80, CTA ≤ 40 |
| Email Marketing | Owned (`₹0`) | N/A | **No division by zero** (`0` paid est.) | Subject ≤ 60, Preview ≤ 90, Body ≤ 600, CTA ≤ 30 |

### Prohibited Claims Checker (Rule-Based)
- Case-insensitive regex checks scan all text fields (ads, landing page, registration form copy) for guaranteed admission, `100% acceptance`, guaranteed job/placement/career, and guaranteed salary/ROI promises.
- Returns actionable errors with neutral wording suggestions (e.g., *"Learn about the admissions process and eligibility criteria."*).
- **Honest limitations:** Rule-based matching detects common English guarantee phrases, not subtle paraphrasing, implied claims, sarcasm, or text embedded in images. It is a deterministic guardrail, not a claim of perfect AI moderation.

---

## Data Model & API Overview

### Entities
- **`User`**: `id`, `email`, `name`, `role` (`marketing` | `advisor`), `title`, `passwordHash`
- **`Campaign`**: `id`, `brief`, `briefVersion`, `status`, `recommendations[]`, `planVersion`, `planApproval`, `assetsGeneratedForPlanVersion`, `lastInvalidationReason`
- **`Asset`**: `id`, `campaignId`, `type` (`ad_copy` | `landing_page` | `registration_form`), `channel`, `title`, `content`, `version`, `planVersion`, `variantIndex`, `status` (`draft` | `needs_changes` | `approved`), `isStale`, `validationErrors[]`, `approval`, `generatorSource`
- **`LaunchRecord`**: `id`, `campaignId` (**unique index for idempotency**), `idempotencyKey` (unique), `status` (`simulated_live`), `confirmed`, `launchedBy*`, `launchedAt`, `eventSnapshot`, `selectedChannels[]`, `assetsSnapshot[]`
- **`AuditLog`**: append-only `actorId`, `actorEmail`, `actorRole`, `action`, `entityType`, `entityId`, `summary`, `version`, `beforeState`, `afterState`, `timestamp`

### API Endpoints
| Method | Path | Protection | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Service health, storage mode, active generator |
| `POST` | `/api/auth/login` | Public | Verify credentials, issue signed JWT cookie + token |
| `POST` | `/api/auth/logout` | Public | Clear session cookie |
| `GET` | `/api/auth/me` | Authenticated | Return current user derived from verified token + DB |
| `GET` | `/api/config` | `marketing` | Channel limits, CPR assumptions, prohibited-claim disclaimer |
| `GET` | `/api/campaigns` | `marketing` | List saved campaigns with live summary stats |
| `POST` | `/api/campaigns` | `marketing` | Validate brief & create campaign |
| `POST` | `/api/campaigns/parse-brief` | `marketing` | Optional NL prompt → editable draft brief (never auto-saves) |
| `GET` | `/api/campaigns/:id` | `marketing` | Full campaign detail, assets, launch record & readiness |
| `PATCH` | `/api/campaigns/:id/brief` | `marketing` | Update brief (invalidates prior approval & marks assets stale) |
| `POST` | `/api/campaigns/:id/recommendations` | `marketing` | Generate 6 channel options via `TextGenerator` |
| `PATCH` | `/api/campaigns/:id/plan` | `marketing` | Update channel selections & budgets (invalidates approval if changed) |
| `POST` | `/api/campaigns/:id/plan/approve` | `marketing` | Explicitly approve plan (rejects empty/over-budget plans) |
| `POST` | `/api/campaigns/:id/assets/generate` | `marketing` | Generate assets (blocked with `409` until plan approved) |
| `PATCH` | `/api/campaigns/:id/assets/:assetId` | `marketing` | Edit asset (revokes approval, re-runs validation) |
| `POST` | `/api/campaigns/:id/assets/:assetId/regenerate` | `marketing` | Regenerate alternate copy variant (revokes approval) |
| `POST` | `/api/campaigns/:id/assets/:assetId/approve` | `marketing` | Server-validated individual approval (`400` on any violation) |
| `POST` | `/api/campaigns/:id/launch` | `marketing` | Explicit simulated launch (`confirmed: true`, unique idempotency guard) |
| `GET` | `/api/campaigns/:id/audit` | `marketing` | Read-only backend audit history |

---

## Automated Tests

Run the Vitest + Supertest integration suite:

```bash
npm test
```

Covers 15 end-to-end API/service tests:
1. Unauthenticated requests rejected (`401`).
2. Admissions advisor rejected (`403`), including attempts to spoof `X-Role` / body `role`.
3. Asset generation blocked before plan approval (`409`).
4. Google Search headline > 30 chars blocked (`400`).
5. Google Search description > 90 chars blocked (`400`).
6. Prohibited admission/outcome guarantee claims blocked with suggestions (`400`).
7. Registration form missing explicit email-consent schema field blocked (`400`).
8. Registration form with pre-checked consent checkbox blocked (`400`).
9. Launch blocked when any required asset is unapproved (`409`).
10. Launch rejected without explicit `confirmed: true` (`400`).
11. Valid approved plan + assets + confirmation creates simulated launch, audit trail, and blocks duplicate launches (`409`).
12. Editing or regenerating an approved asset revokes its approval and increments version.
13. Over-budget plan rejected; zero-cost organic/email channels avoid divide-by-zero.
14. Editing brief after approval invalidates plan approval and marks downstream assets stale.
15. Persistence verified across full backend restart (`FileRepository` reload).

---

## Deployment (Vercel + Render + MongoDB Atlas)

### 1. Database (MongoDB Atlas)
Create a free M0 cluster, add a database user, allow network access (`0.0.0.0/0` for Render), and copy the connection string into `MONGODB_URI`.

### 2. Backend (Render)
Use the included `render.yaml` blueprint (or create a Web Service pointing to `server/`):
- **Build Command:** `npm install && npm run build`
- **Start Command:** `npm start`
- **Env Vars:** `NODE_ENV=production`, `MONGODB_URI=<atlas-uri>`, `JWT_SECRET=<random-secret>`, `CLIENT_ORIGIN=https://<your-vercel-app>.vercel.app`, `GENERATOR_PROVIDER=template`

### 3. Frontend (Vercel)
Import the repository with Root Directory set to `client/` (SPA rewrite included in `client/vercel.json`):
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **Env Var:** `VITE_API_URL=https://<your-render-service>.onrender.com`

---

## Key Engineering Decisions & Trade-Offs

- **Single source of truth for validation:** `server/src/config/channelConfig.ts` feeds both backend Zod/rule checks and frontend counters via `GET /api/config`.
- **Dual-repository persistence:** `MongoRepository` (Mongoose with unique `campaignId` / `idempotencyKey` constraints) runs when `MONGODB_URI` is set; `FileRepository` provides atomic JSON persistence for zero-config local runs and fast isolated tests without native binary deps.
- **Role & identity derivation:** Every `/api/campaigns/*` and `/api/config` route verifies the signed JWT and reloads the user from the repository — client-supplied role/user IDs are ignored.
- **Cross-origin auth support:** Login sets an `HttpOnly` cookie and also returns a signed Bearer token (stored in `sessionStorage` on the client) so auth works seamlessly both locally and across Vercel ↔ Render domains where third-party cookies may be restricted.
- **Offline-first `TextGenerator`:** `TemplateGenerator` is the default (`GENERATOR_PROVIDER=template`) with deterministic variant cycling for regeneration; `LLMGenerator` conforms to the same interface, validates JSON via Zod, and falls back gracefully if no key is configured.
- **Accessible confirmation modal:** Launch confirmation uses a native `<dialog>` opened via `.showModal()` with `closedby="any"` and a pointer-coordinate fallback for browsers without native light-dismiss support.

## Production Next Steps
- Add multi-tenant university/organization scoping and RBAC permissions matrix.
- Add refresh tokens / server-side session revocation and password-reset flows.
- Expand prohibited-claims moderation with LLM-assisted semantic review + human escalation queue (still retaining deterministic rules).
- Wire real ad-platform OAuth adapters (Meta, LinkedIn, Google Ads) behind feature flags and staging sandboxes.
- Add Playwright E2E tests and CI GitHub Actions pipelines for lint, typecheck, test, and preview deploys.
- Store uploaded creative media assets in object storage with audit checksums.

## AI Tooling Disclosure
This prototype was built with assistance from an AI coding agent (**Antigravity**), which generated the initial monorepo scaffold, TypeScript services, Mongoose schemas, React components, automated test suite, and documentation. All requirements, security boundaries, and test runs were executed and verified in the local environment; see the repository walkthrough and test output for exact verified behavior.
