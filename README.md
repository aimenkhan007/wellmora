# Wellmora

**Demo clinic, fictional brand.** A clinic platform for the fictional Harborview Health Group: a staff web
app for the front desk and doctors, a patient app with video visits, a public website, and the API behind them.

> Independent demo inspired by a hospital system I delivered with a team. I built the internal software, the website and all UI/UX of the original; the patient app was built by my agency colleagues.

Every clinician, patient, result and medication here is invented. This is not a medical service.

## Live demo

| App | Link | Sign in as (password `wellmora-demo`) |
| --- | --- | --- |
| Website | https://wellmora-site.vercel.app | no sign-in |
| Staff web app | https://wellmora-staff.vercel.app | `frontdesk@wellmora.demo`, `dr.siddiqui@wellmora.demo` or `admin@wellmora.demo` |
| Patient app (web version) | https://wellmora-app.vercel.app | `maya@wellmora.demo` |
| API | https://wellmora-api.vercel.app/health | n/a |

The demo data resets daily. In the hosted demo, video visits are simulated on your device (the full call
screen with your own camera, but no second party), because the free serverless host cannot relay calls. Run
the project locally for real peer-to-peer video.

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

- **47 unit and API tests** (39 API tests in 5 files against a real PostgreSQL, 8 shared tests): roles and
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

1. **Database: Neon.** Create a free project and copy the direct connection string.
2. **Four Vercel projects from this repo (Hobby plan).** API (root `./`, env `DATABASE_URL`), staff app
   (`apps/staff`), website (`apps/site`) and patient app web version (`apps/patient`). Each `vercel.json` holds
   the install and build commands and defaults to the planned `*.vercel.app` URLs. The API build applies
   migrations and seeds the fictional clinic on an empty database.
3. **Patient app APK (optional): EAS.** `npx eas build -p android --profile preview` in `apps/patient`.

On Vercel the API runs as serverless functions. Video visits there are simulated on the device (no WebSocket
relay), and a daily Vercel Cron runs the no-show sweep and demo reset. For real calls, run the project
locally, or run `infra/api.Dockerfile` on a Docker host (`render.yaml` describes Render).

CI (`.github/workflows/ci.yml`) runs lint, type check, unit/API tests and the builds, then the Playwright suite.
Vercel deploys `main` through its Git integration.

### Honest limits

- In the hosted demo, video visits are simulated on the device (camera preview and the full call flow, no
  second party). Real peer-to-peer calls need the API running locally or in its Docker image.
- The hosted demo data resets once a day.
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
