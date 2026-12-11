# Deploying Wellmora on free tiers

Everything runs on two free accounts, neither of which asks for a card: **Neon** (Postgres) and **Vercel**
(Hobby plan). The repo is imported into Vercel four times, once per app. Each app's `vercel.json` holds its
install and build commands, so the only value you type is the Neon connection string.

## What ends up where

| Piece | Vercel project name | Root Directory | Planned URL |
| --- | --- | --- | --- |
| API (serverless functions) | `wellmora-api` | `./` (repo root) | `https://wellmora-api.vercel.app` |
| Staff web app | `wellmora-staff` | `apps/staff` | `https://wellmora-staff.vercel.app` |
| Website | `wellmora-site` | `apps/site` | `https://wellmora-site.vercel.app` |
| Patient app (browser version) | `wellmora-app` | `apps/patient` | `https://wellmora-app.vercel.app` |
| Database | Neon | n/a | connection string only |

Vercel names a project's URL after the project. If a name is already taken somewhere on Vercel, you get a
different URL (for example `wellmora-api-abc123.vercel.app`); Step 6 covers that case. `wellmora.vercel.app`
belongs to an unrelated site, which is why the website uses `wellmora-site`. A free `*.vercel.app` name can
also be added to a project under **Settings → Domains**.

### What the hosted demo does differently

Vercel runs the API as serverless functions, so two things work differently from running the project
locally:

- **Video visits are simulated.** Serverless functions cannot hold the WebSocket that relays a call, so on
  the hosted API (`VIDEO_PREVIEW=true`) joining a visit runs the full call screen on your own device: camera
  preview, waiting room, Admit, timer, shared notes and End visit. A notice on the screen says it is
  simulated. Run the project locally (`pnpm dev:*`) for a real peer-to-peer call.
- **Scheduled jobs run once a day.** Vercel Cron calls `/cron/daily` at 09:00 UTC (4 AM clinic time), which
  marks missed visits and resets the demo data. Reminders are not scheduled in between.

---

## Step 1: Database on Neon

1. Sign up at neon.tech and create a project called `wellmora` in **AWS US East (N. Virginia)**.
2. Open **Connect** and turn **off** "Connection pooling" so you get the direct connection string (host
   without `-pooler`). Prisma migrations need the direct connection.
3. Copy the string and keep it private. It goes only into Vercel (Step 3).

The API's build creates the tables and loads the fictional clinic the first time it runs.

---

## Step 2: Vercel account

1. Go to vercel.com → **Sign Up** → **Hobby** → **Continue with GitHub**.
2. When GitHub asks which repositories Vercel may access, choose **Only select repositories** →
   `wellmora` → **Install**.

---

## Step 3: API (project 1 of 4)

1. Vercel dashboard → **Add New… → Project** → next to `wellmora`, **Import**.
2. On the "Configure Project" screen:

   | Setting | Value |
   | --- | --- |
   | Project Name | `wellmora-api` |
   | Framework Preset | **Other** |
   | Root Directory | leave as `./` |
   | Build and Output Settings | leave as they are (`vercel.json` sets them) |
   | Environment Variables | `DATABASE_URL` = the Neon string from Step 1 |

3. **Deploy.** The build log should show `All migrations have been successfully applied`, then
   `[seed] empty database: seeded … appointments`.
4. Check it: open `https://wellmora-api.vercel.app/health` (use your real URL). You should get
   `{"status":"ok","db":"ok",...}`. `/public/clinicians` should list four fictional clinicians.

Everything else has a default in `apps/api/src/vercel-env.ts`, and any of it can be overridden under
**Settings → Environment Variables**:

| Setting | Default |
| --- | --- |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | derived from `DATABASE_URL` (stable across instances); set your own with `openssl rand -hex 32` if you like |
| `CORS_ORIGINS` | `https://wellmora-site.vercel.app,https://wellmora-app.vercel.app,https://wellmora-staff.vercel.app` |
| `VIDEO_PREVIEW`, `DEMO_MODE`, `DEMO_NIGHTLY_RESET`, `COOKIE_SECURE` | `true` |
| `RUN_JOBS` | `false` (Vercel Cron does the daily run) |
| `LOGIN_RATE_LIMIT` | `100` attempts per window |
| `DASHBOARD_CACHE_SEC` | `0` (no shared cache across serverless instances; `15` when `REDIS_URL` is set) |
| `CRON_SECRET` | unset: `/cron/daily` then accepts only Vercel's cron user agent. Set it to require a secret instead. |

---

## Step 4: Staff web app (project 2 of 4)

**Add New… → Project → Import `wellmora`** again:

| Setting | Value |
| --- | --- |
| Project Name | `wellmora-staff` |
| Root Directory | **Edit** → `apps/staff` |
| Framework Preset | Next.js (detected) |
| Environment Variables | none, if your API URL is `https://wellmora-api.vercel.app`; otherwise `API_URL` = your API URL |

Deploy, then open `/login`. The demo accounts are listed; sign in as front desk.

---

## Step 5: Website and patient app (projects 3 and 4)

Import `wellmora` twice more:

| Setting | Website | Patient app |
| --- | --- | --- |
| Project Name | `wellmora-site` | `wellmora-app` |
| Root Directory | `apps/site` | `apps/patient` |
| Framework Preset | Astro (detected) | Other |
| Environment Variables | none if all URLs match the plan | none if the API URL matches the plan |

Sign in to the patient app as `maya@wellmora.demo` / `wellmora-demo`.

---

## Step 6: Only if a URL differs from the plan

Add these under the project's **Settings → Environment Variables**, then **Deployments → ⋯ → Redeploy**:

| If this URL differs | Set this | In project |
| --- | --- | --- |
| API | `API_URL` | `wellmora-staff` |
| API | `PUBLIC_API_URL` | `wellmora-site` |
| API | `EXPO_PUBLIC_API_URL` | `wellmora-app` (and in `apps/patient/eas.json` for the APK) |
| Website | `PUBLIC_SITE_URL` | `wellmora-site` |
| Patient app | `PUBLIC_PATIENT_APP_URL` | `wellmora-site` |
| Website or patient app | `CORS_ORIGINS` = the website, patient app and staff URLs, comma-separated | `wellmora-api` |

URLs use `https://` and have no trailing slash.

---

## After that

Every push to `main` redeploys all four projects. GitHub Actions still runs lint, type check, tests and the
Playwright suite on every push.

### Optional: Android APK with EAS

```bash
npm install -g eas-cli
cd apps/patient
eas login            # free Expo account
eas init             # links the project, writes the projectId into app.json (commit it)
eas build -p android --profile preview
```

The APK uses the hosted API, so its video visits are simulated as well.

---

## Checking it is live

| Check | Expect |
| --- | --- |
| `https://<api>/health` | `"status":"ok","db":"ok"` |
| Staff login page | demo accounts listed; sign in as front desk works |
| Website | live next openings in the doctors section; request form replies |
| Patient app | Maya's home shows today's medicines and next visit |
| Video | Maya taps **Join waiting room**; after a few seconds the simulated call goes live. In the staff app, Dr. Siddiqui opens a video visit and clicks **Admit**. |

## Things to expect

- The first request after a quiet spell is slower (a cold start for the function, and Neon waking up):
  usually a second or two.
- SMS reminders are written to a log (Settings → SMS log), not sent.

## Running the API as a container instead

`infra/api.Dockerfile` builds the full API, including real video signalling, for any Docker host;
`render.yaml` describes it for Render. Those hosts ask for a card even on free plans, which is why the hosted
demo uses Vercel.
