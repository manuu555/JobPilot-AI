# JobPilot AI

> **Find Jobs. Match Skills. Apply Smarter.**
> Full-stack AI-powered job discovery, skill matching, and application assistance platform built for **Indian freshers & internship seekers** (2026 / 2027 / 2028 batches).

---

## Key Features Built

- **Modern SaaS Frontend (`frontend/`)**: React 18, TypeScript, Vite, Tailwind CSS, Radix/shadcn-style UI, TanStack Query, React Router, light & dark themes, mobile-responsive navigation.
- **Full Backend API (`backend/`)**: Node.js, Express, TypeScript, JWT auth, RBAC, bcrypt password hashing, AES-256-GCM resume encryption, rate limiting, Helmet, CORS, Zod validation, and **15 MongoDB/Mongoose collections**.
- **Dual-Mode Dev Experience**: Works out of the box locally even without external MongoDB/Redis/Python installed (uses a clearly labelled `local-dev-store` JSON fallback, in-process ingestion scheduler, and deterministic local resume parser/answer engine). Automatically upgrades to **MongoDB Atlas**, **BullMQ + Redis**, and **FastAPI + LLM** once env vars are provided.
- **Modular Authorized Job Connectors**:
  - Greenhouse Public Job Board API
  - Lever Public Postings API
  - Ashby Public Job Board API
  - SmartRecruiters Public Postings API
  - Custom Authorized JSON Feed
  - Clearly labelled Sample Dev/Test Mock Connector (`isDemo: true`) for local preview & automated testing
- **Hybrid Explainable AI Matching (30/20/20/15/10/5)**: Technical Skills (30%), Education (20%), Fresher Eligibility (20%), Role Relevance (15%), Location & Work Mode (10%), Other Preferences (5%). **Eligibility failures are strictly separated from relevance score.**
- **Resume Intelligence**: Upload PDF/DOCX, extract real text (`pdf-parse` / `mammoth`), run structured extraction, view quality score & recommendations, edit every field, and approve before merging into profile.
- **Application Workflows & Tracker**:
  - Mode 1: Review & Apply package with mapped fields, truthful draft answers, and confirmation ID recording.
  - Mode 2: Opt-in Authorised Automatic Applications with strict guardrails (daily limits, eligibility gate, authorized sources only, pause on unknown questions).
  - Full tracker (`saved`, `ready_to_apply`, `pending_review`, `applied`, `assessment`, `interview`, `selected`, `rejected`, `withdrawn`) with duplicate prevention.
- **Python FastAPI AI Service (`ai-service/`)**: All 6 endpoints (`/resume-parser`, `/job-description-analyzer`, `/job-matcher`, `/application-answer-generator`, `/resume-optimizer`, `/interview-generator`), Pydantic validation, retries, timeouts, and OpenAI / Gemini / Anthropic provider abstraction.
- **Manifest V3 Chrome Extension (`browser-extension/`)**: Label-based form detector, field preview, safe autofill, audit logging, never auto-submits, never stores external portal passwords.
- **Interview Prep, Notifications & Protected Admin Console**: Prep kits, checklists, alerts, source management, ingestion logs, system health, and privacy-minimal user directory.

---

## Quick Start (Local Development)

### 1. Start Backend & Frontend
```bash
npm run dev
```
Or run separately:
```bash
npm run dev:backend   # http://localhost:5000
npm run dev:frontend  # http://localhost:5173
```

### 2. Local Dev Quick Credentials (only active when `ALLOW_DEMO_SEED=true` and `NODE_ENV!=production`)
- **Candidate**: `candidate.demo@jobpilot.ai` / `DemoPass@2026`
- **Admin**: `admin@jobpilot.ai` / `ChangeMeAdmin@2026`

### 3. Start Optional Python FastAPI AI Service
```bash
cd ai-service
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

### 4. Load the Chrome Extension (Manifest V3)
1. Open `chrome://extensions`
2. Enable **Developer mode**
3. Click **Load unpacked** → select `browser-extension/`
4. Paste your API URL and session token from **Dashboard → Chrome Extension**

---

## Testing & Verification

```bash
npm run build         # Compile backend TS & frontend Vite production bundle
npm test              # Run backend & frontend Vitest suites
npm run lint:ext      # Validate Chrome Extension Manifest V3 files
```

---

## Environment Variables Needed for Full Production Mode

Copy `.env.example` into `backend/.env` and `ai-service/.env` and fill:

| Variable | Purpose |
| --- | --- |
| `MONGODB_URI` | MongoDB Atlas connection string (falls back to `local-dev-store` in dev) |
| `REDIS_URL` | Redis URL for BullMQ background workers |
| `OPENAI_API_KEY` / `GEMINI_API_KEY` / `ANTHROPIC_API_KEY` | Live LLM for `ai-service` |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Private object storage for resumes |
| `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` | Email notifications |
| `GREENHOUSE_BOARDS`, `LEVER_COMPANIES`, `ASHBY_BOARDS`, `SMARTRECRUITERS_COMPANIES` | Authorized public job board slugs |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Optional Google OAuth |

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for full details.
