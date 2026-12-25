# JobPilot AI — Architecture & Design

```
ONE PROFILE → MULTIPLE JOB SOURCES → AI MATCHING → APPLICATION ASSISTANCE → APPLICATION TRACKING
```

## Monorepo Layout

| Directory | Stack | Responsibility |
| --- | --- | --- |
| `frontend/` | React 18, TypeScript, Vite, Tailwind, TanStack Query, Zod | Responsive SaaS UI, light/dark themes, candidate & admin consoles |
| `backend/` | Node.js, Express, TypeScript, Mongoose, BullMQ, JWT | REST APIs, auth, RBAC, 15 DB schemas, job connectors, ingestion, hybrid matcher |
| `ai-service/` | Python 3.12, FastAPI, Pydantic, httpx | LLM provider abstraction (OpenAI / Gemini / Anthropic / fallback), 6 AI endpoints |
| `browser-extension/` | Chrome Extension Manifest V3 | Safe label-based form detection, preview, autofill (no auto-submit, no passwords) |
| `docs/` | Markdown | Architecture & deployment guides |
| `scripts/` | Node.js | Local dev launcher & Manifest V3 validator |

## Database Collections (15)

1. `users`
2. `candidate_profiles`
3. `resumes`
4. `job_preferences`
5. `jobs`
6. `job_sources`
7. `job_matches`
8. `saved_jobs`
9. `applications`
10. `application_answers`
11. `automation_rules`
12. `notifications`
13. `interviews`
14. `audit_logs`
15. `ingestion_logs`

### Key Indexes
- `users.email` (unique)
- `jobs.(sourceName, sourceJobId)` (unique) + `jobs.fingerprint` (cross-source dedup)
- `jobs.(status, postedDate desc)` and `(city, workMode, employmentType)`
- `applications.(userId, jobId)` (unique — prevents duplicate applications)
- `job_matches.(userId, score desc)`

## Hybrid Job Matching (100% Weight)

- Technical Skills: **30%**
- Education & Degree Family: **20%**
- Fresher & Batch Eligibility: **20%**
- Role Relevance: **15%**
- City & Work Mode: **10%**
- Other Preferences (Employment Type / Salary): **5%**

**Strict Rule:** Eligibility is computed independently from relevance score. A 95% skill match never overrides a mandatory batch or minimum-experience failure.

## Ethical & Security Boundaries

- Connects only to authorized public job APIs (Greenhouse, Lever, Ashby, SmartRecruiters, custom JSON feeds).
- Zero scraping, zero CAPTCHA/OTP bypass, zero third-party job portal password storage.
- Uploaded resumes are encrypted with AES-256-GCM when using local storage fallback.
- Automated applications require explicit user opt-in, authorized integrations only, mandatory eligibility pass, daily cap, and unknown-question pause.
