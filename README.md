# Wellmora

**Demo clinic, fictional brand.** A clinic platform for the fictional Harborview Health Group: a staff web
app for the front desk and doctors, a patient app with video visits, a public website, and the API behind them.

> Independent demo inspired by a hospital system I delivered with a team. I built the internal software, the website and all UI/UX of the original; the patient app was built by my agency colleagues.

Every clinician, patient, result and medication here is invented. This is not a medical service.

| Staff: Today | Staff: Schedule | Patient app | Video visit |
| --- | --- | --- | --- |
| ![Today](docs/screenshots/today.png) | ![Schedule](docs/screenshots/schedule.png) | ![Patient home](docs/screenshots/patient-home.png) | ![Video visit](docs/screenshots/patient-video.png) |

## What it does

- **Staff web app** (Next.js): Today dashboard with the waiting room, schedule by clinician, patient search
  (⌘K), patient records with a reason-for-access prompt, labs review, refills, telehealth room, reports, and
  Settings with the audit log, queue health, the SMS log and a Reset demo button.
- **Patient app** (Expo): home with the next visit and today's medicines, booking, video visits, visit notes,
  labs, refill requests and messages. Runs as an Android APK or in the browser.
- **Website** (Astro): services, a clinician filter with live next openings, how video visits work, FAQ and a
  request form. Static, with JSON-LD marked as a fictional demo.
- **API** (Express + Prisma + PostgreSQL): role-based access, an audit log of record reads (with the reason),
  double-booking protection in a locked transaction, reminders at 24 h and 1 h, a no-show sweep, and WebRTC
  signalling with a waiting room.

Privacy-minded design: role-based access, audit log, encryption in transit and at rest.

How it fits together: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Build plan: [docs/BUILD_GUIDE.md](docs/BUILD_GUIDE.md).
API reference: [docs/openapi.json](docs/openapi.json).

## Try it locally

Needs Node 22+ and pnpm (`corepack enable`). Docker is optional.

```bash
pnpm install
cp .env.example apps/api/.env          # then edit DATABASE_URL (see below)

# Database: either Docker...
docker compose up -d db redis          # DATABASE_URL=postgresql://wellmora:wellmora@localhost:5432/wellmora
# ...or a local Postgres without Docker (keeps running in this terminal)
pnpm dev:db                            # DATABASE_URL=postgresql://wellmora:wellmora@localhost:54329/wellmora

pnpm --filter @wellmora/api db:migrate
pnpm dev:api        # http://localhost:4000  (seeds the fictional clinic on first start)
pnpm dev:staff      # http://localhost:3001
pnpm dev:patient    # http://localhost:8081  (Expo web preview)
pnpm dev:site       # http://localhost:4321
```

Demo accounts (password `wellmora-demo`, also listed on the staff login page):

| Role | Email |
| --- | --- |
| Admin | admin@wellmora.demo |
| Front desk | frontdesk@wellmora.demo |
| Doctor | dr.siddiqui@wellmora.demo (also dr.raman, dr.hoffmann, dr.abbas) |
| Patient (app) | maya@wellmora.demo |

To try a video visit: sign in to the patient app as Maya and tap **Join waiting room**, then in another
browser window sign in to the staff app as Dr. Siddiqui, open the visit from Today and press **Admit**.

## Tests

```bash
pnpm lint && pnpm typecheck && pnpm test   # unit and API tests
pnpm test:e2e                              # Playwright; needs the API, staff app, patient preview (and site) running
```

Last run:

- **44 unit and API tests** (38 API tests in 5 files against a real PostgreSQL, 6 shared tests): roles and
  access, audit events including denied requests, login rate limit, refresh token rotation, double-booking
  including a concurrent race, slots, dashboard, jobs, demo reset, and a two-client WebSocket handshake.
- **8 Playwright end-to-end tests**: front desk books an appointment; a double booking is rejected when two
  people pick the same slot; a doctor opens a record and the audit log shows it; a patient books a video visit
  in the app; a clinician and a patient complete a real WebRTC handshake in two browsers (fake camera); and axe
  accessibility checks (WCAG 2.1 A/AA rules) on the staff app, patient app and website.

Lighthouse on the local production build of the website (mobile emulation): 100 performance, 100
accessibility, 100 best practices, 100 SEO. Hosted numbers will differ.

The API tests use `TEST_DATABASE_URL` when set (CI uses a Postgres service); otherwise they start a throwaway
embedded PostgreSQL, so they run without Docker.

## Deploying on free tiers

Nothing here needs a paid plan. Secrets go in each host's settings, never in git.
The full step-by-step guide, with every setting, is in [docs/DEPLOY.md](docs/DEPLOY.md); this is the short version.

1. **API: Hugging Face Space (Docker, free CPU, no card).** Create a public Docker Space named `wellmora-api`
   and upload `infra/hf-space/Dockerfile` and `infra/hf-space/README.md`. The image clones this repo, runs
   Postgres inside the container, applies migrations and seeds the fictional clinic on boot. No variables are
   required; `DATABASE_URL` (external Postgres), JWT secrets, `CORS_ORIGINS` and TURN credentials can be set
   in the Space's settings. The API URL is `https://<hf-user>-wellmora-api.hf.space`.
2. **Staff app: Vercel.** Import the repo, root directory `apps/staff`, env `API_URL=<the Space URL>`.
3. **Website: Cloudflare Pages.** Build command `pnpm --filter @wellmora/site build`, output `apps/site/dist`,
   env `PUBLIC_API_URL`, `PUBLIC_PATIENT_APP_URL`, `PUBLIC_SITE_URL`.
4. **Patient app.** The web version is a second Pages project (`expo export --platform web`). For an Android
   APK, set `EXPO_PUBLIC_API_URL` in `eas.json` (preview profile), then
   `npx eas build -p android --profile preview`.

`render.yaml` and `infra/api.Dockerfile` remain as an alternative (Render plus an external Postgres such as
Neon); Render asks for a verified card before it creates services.

CI (`.github/workflows/ci.yml`) runs lint, type check, unit/API tests and the builds, then the Playwright suite,
and on `main` asks Hugging Face to rebuild the Space (secret `HF_TOKEN`, variable `HF_SPACE`). Vercel and
Cloudflare Pages deploy from `main` through their own Git integrations.

### Honest limits

- The free Space sleeps after about 48 hours without visitors; waking it takes a minute or two. The built-in
  database resets on every restart, so the demo data starts fresh (and everyone is signed out) after a wake,
  a rebuild or a settings change.
- SMS reminders are written to a log table (visible in Settings), not sent.
- Push notifications need the APK build and an Expo project; they do not work in Expo Go or the web preview.
- Video uses public STUN only unless you add a TURN relay, so some networks will not connect.
- Video is peer to peer where possible and is not recorded.

## Repo layout

```
apps/api       Express API, Prisma schema and migrations, jobs, WebRTC signalling, tests
apps/staff     Next.js staff web app
apps/patient   Expo patient app
apps/site      Astro website
packages/shared  Zod schemas, DTOs, time helpers, signalling protocol, video session
e2e            Playwright tests
infra          API Dockerfile
docs           Architecture, build guide, OpenAPI, screenshots
```

---

Demo clinic, fictional brand, built by Aimen Khan.
