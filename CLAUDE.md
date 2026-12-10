# Wellmora: rules for working in this repo

Wellmora is a portfolio demo: a fictional clinic platform (staff web app, patient app, website, API)
for the fictional **Harborview Health Group**. Read `docs/BUILD_GUIDE.md` for the phase plan.

## Non-negotiable
- **Fictional data only.** Every patient, clinician, result and medication is invented. Phone numbers use the
  555-01xx range; emails use example.com / example.org / wellmora.demo. Never add real patient data.
- **No compliance claims.** Do not write "HIPAA compliant" or claim any certification. Say:
  "Privacy-minded design: role-based access, audit log, encryption in transit and at rest."
- **Never mention or link any real hospital**, in code, docs, commit messages or screenshots.
- **Every page says "Demo clinic, fictional brand"** (patient app: "Demo clinic, fictional data").
- Attribution line, used exactly: "Independent demo inspired by a hospital system I delivered with a team.
  I built the internal software, the website and all UI/UX of the original; the patient app was built by my
  agency colleagues."
- Only state test counts from the latest real run. No claims about video quality or speed without measuring.

## How to work
- One phase at a time. Run lint, type check and tests before calling a phase finished.
- Shared request/response shapes live in `packages/shared` (Zod). Change them there, not per app.
- Every API route uses `authenticate` + `requireRole`, Zod validation, and the `audit` middleware where it
  touches a patient record, visit, prescription or lab result. Staff reads send `x-access-reason`.
- Times are shown in the clinic time zone (`CLINIC_TZ`) using the helpers in `packages/shared/src/time.ts`.
- Free tiers only for hosting. Secrets live in host settings, never in git.

## Commands
```bash
pnpm install
pnpm dev:db            # local Postgres without Docker (or: docker compose up db redis)
pnpm --filter @wellmora/api db:migrate && pnpm --filter @wellmora/api seed
pnpm dev:api           # :4000
pnpm dev:staff         # :3001
pnpm dev:patient       # Expo web preview :8081
pnpm dev:site          # :4321
pnpm lint && pnpm typecheck && pnpm test
pnpm test:e2e          # Playwright, needs the API, staff app and patient web preview running
```
