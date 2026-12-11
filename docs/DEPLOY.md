# Deploying Wellmora on free tiers

Step-by-step guide to putting the demo online. Everything uses free plans and none of them needs a card.
Secrets go into each host's settings, never into git.

## What ends up where

| Piece | Host | Planned URL (yours may differ, use what the host gives you) |
| --- | --- | --- |
| API + video signalling + database | Hugging Face Space (Docker, free CPU) | `https://<hf-user>-wellmora-api.hf.space` |
| Staff web app | Vercel (Hobby) | `https://wellmora-staff.vercel.app` |
| Website | Cloudflare Pages | `https://wellmora.pages.dev` |
| Patient app, browser version | Cloudflare Pages (second project) | `https://wellmora-app.pages.dev` |
| Patient app, Android | EAS Build (optional) | an APK download link |

`<hf-user>` is your Hugging Face username in lowercase, with `_` and `.` turned into `-`.

Order matters: API → the three front ends → line up the URLs → CI secret. Each front end needs the API URL,
and the API needs the front-end URLs in `CORS_ORIGINS`.

Each build below was rehearsed before this guide was written: the API's production install, migrations and
first-boot seeding on an empty database through the Space's boot script (`infra/hf-space/start.sh`), the
staff `next build`, the site build and the patient web export. The Space's Docker image itself has not been
built yet, so its first build on Hugging Face is the first real run of `infra/hf-space/Dockerfile`.

---

## Step 0: Push the code to GitHub

```bash
gh auth login --hostname github.com --git-protocol https --web
gh repo create wellmora --public --source=. --remote=origin \
  --description "Clinic platform demo (fictional brand): staff web app, patient app with video visits, website, API"
git push -u origin main
```

Before a public push, turn on "Keep my email addresses private" at github.com/settings/emails and use your
noreply address for commits (`git config user.email "<id>+<login>@users.noreply.github.com"`).

The first push starts the CI workflow. Its deploy job skips itself until `HF_TOKEN` and `HF_SPACE` exist
(Step 6).

---

## Step 1: Database (nothing to do)

The Space runs Postgres inside its own container, so no separate database account is needed. The data is
fictional and resets whenever the Space restarts or wakes from sleep; the API reseeds the demo on boot.

Optional: to keep data across restarts, put an external Postgres URL (for example Neon's direct connection
string) in the Space as the secret `DATABASE_URL`. Hugging Face has at times blocked outgoing connections on
port 5432, so if the Space log then shows a database timeout, delete that secret to go back to the built-in
database.

---

## Step 2: API on a Hugging Face Space

1. Sign up at huggingface.co (free, no card). Confirm your email address; Spaces need a confirmed email.
2. Top right, click your avatar → **New Space**:

   | Field | Value |
   | --- | --- |
   | Space name | `wellmora-api` |
   | License | `mit` (or leave empty) |
   | Space SDK | **Docker** → template **Blank** |
   | Space hardware | **CPU basic · 2 vCPU · 16 GB · FREE** |
   | Visibility | **Public** (a private Space cannot be reached by the apps) |

   Click **Create Space**.
3. Add the two files from this repo's `infra/hf-space/` folder. In the Space, open **Files** →
   **+ Add file** → **Upload files**, drag in both, then **Commit changes to main**:
   - `infra/hf-space/Dockerfile`
   - `infra/hf-space/README.md` (replaces the Space's own README; it sets `app_port: 7860`)

   Only these two go into the Space. The Dockerfile clones the rest of the code from GitHub while building.
4. The Space starts **Building**. Open the **Logs** button at the top of the Space and wait (about 5 to 10
   minutes the first time). The container log should end with:
   ```
   [start] using the Postgres inside this container (demo data resets when the Space restarts)
   All migrations have been successfully applied.
   [seed] empty database, seeding demo data
   Wellmora API on :7860 (Demo clinic, fictional brand). Cache/queue: memory. Demo mode: true
   ```
   The status badge turns **Running**.
5. Check it: open `https://<hf-user>-wellmora-api.hf.space/health`. You should get
   `{"status":"ok","db":"ok",...}`. Then `/public/clinicians` should list four fictional clinicians.

You do not need to set any variables. The image already sets `NODE_ENV`, `PORT=7860`, `COOKIE_SECURE`,
`DEMO_MODE`, `DEMO_NIGHTLY_RESET`, `STUN_URLS` and `CORS_ORIGINS` (the three planned front-end URLs). The boot
script fills in the rest:

| Setting | Default from the boot script | Override in **Settings → Variables and secrets** |
| --- | --- | --- |
| `DATABASE_URL` | Postgres inside the container | secret, optional (see Step 1) |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | random per boot (users sign in again after a restart) | secrets, optional: `openssl rand -hex 32` each |
| `PUBLIC_WS_URL` | `wss://<the Space's own host>/ws/signal` | not needed |
| `CORS_ORIGINS` | the three planned front-end URLs | variable, if your URLs differ (Step 5) |

Changing a variable or secret restarts the Space by itself.

Why `PUBLIC_WS_URL`: the staff app reaches the API through Vercel's proxy, and Vercel cannot proxy
WebSockets. The video call socket therefore goes straight to the Space.

Updating the API later: **Settings → Factory rebuild** re-clones `main` and rebuilds. Step 6 makes CI do this
for you after every green push.

---

## Step 3: Staff web app on Vercel

1. Sign up at vercel.com with GitHub. **Add New → Project**, import `wellmora`.
2. Settings on the import screen:

   | Setting | Value |
   | --- | --- |
   | Project name | `wellmora-staff` |
   | Framework preset | Next.js |
   | Root Directory | `apps/staff` |
   | Install Command (override) | `npm install -g pnpm@12.28.0 && pnpm install --frozen-lockfile --filter @wellmora/staff...` |
   | Build Command | `pnpm build` (default `next build` also works) |
   | Environment variable | `API_URL` = `https://<hf-user>-wellmora-api.hf.space` (no trailing slash) |

3. After the project is created, open **Settings → General → Node.js Version** and pick **22.x**, then
   redeploy if the first build used another version.
4. Deploy. Open `https://wellmora-staff.vercel.app/login`. The demo accounts list appears once the API
   answers (the page says "Waking the demo API…" while the Space wakes). Sign in as front desk.

`API_URL` is read at build time (it goes into the `/api/*` rewrite), so redeploy after changing it.

---

## Step 4: Website on Cloudflare Pages

1. Sign up at dash.cloudflare.com. **Workers & Pages → Create → Pages → Connect to Git**, pick `wellmora`.
2. Build settings:

   | Setting | Value |
   | --- | --- |
   | Project name | `wellmora` |
   | Production branch | `main` |
   | Framework preset | None |
   | Build command | `npm install -g pnpm@12.28.0 && pnpm install --frozen-lockfile --filter @wellmora/site... && pnpm --filter @wellmora/site build` |
   | Build output directory | `apps/site/dist` |
   | Root directory | (leave empty) |

3. Environment variables (Production):

   | Key | Value |
   | --- | --- |
   | `NODE_VERSION` | `22` |
   | `SKIP_DEPENDENCY_INSTALL` | `true` (the build command installs with the right pnpm) |
   | `PUBLIC_API_URL` | `https://<hf-user>-wellmora-api.hf.space` |
   | `PUBLIC_PATIENT_APP_URL` | `https://wellmora-app.pages.dev` |
   | `PUBLIC_SITE_URL` | `https://wellmora.pages.dev` |

4. Deploy, then open the site. The doctors section shows live next openings once the API answers, and the
   request form should reply "Thanks. This is a portfolio demo…".

### Patient app (browser version): a second Pages project

Same flow, another **Create → Pages → Connect to Git** with the same repo:

| Setting | Value |
| --- | --- |
| Project name | `wellmora-app` |
| Build command | `npm install -g pnpm@12.28.0 && pnpm install --frozen-lockfile --filter @wellmora/patient... && cd apps/patient && npx expo export --platform web` |
| Build output directory | `apps/patient/dist` |
| `NODE_VERSION` | `22` |
| `SKIP_DEPENDENCY_INSTALL` | `true` |
| `EXPO_PUBLIC_API_URL` | `https://<hf-user>-wellmora-api.hf.space` |
| `CI` | `1` |

The export is a single-page app with no `404.html`, so Pages serves `index.html` for deep links such as
`/book`. Sign in as `maya@wellmora.demo` / `wellmora-demo`.

---

## Step 5: Line up the URLs

Once all three front ends have their real URLs:

1. If any differ from `wellmora-staff.vercel.app`, `wellmora.pages.dev` or `wellmora-app.pages.dev`: in the
   Space, **Settings → Variables and secrets → New variable** `CORS_ORIGINS` = the three real origins
   (comma-separated, `https://`, no trailing slash). The Space restarts.
2. If the website or patient app URLs differ from the plan, update `PUBLIC_PATIENT_APP_URL` /
   `PUBLIC_SITE_URL` in the website project and redeploy it.
3. In `apps/patient/eas.json`, set `EXPO_PUBLIC_API_URL` under `build.preview.env` to the real API URL and
   commit (only matters for the APK).

---

## Step 6: Deploy from CI

After lint, type check, tests and the Playwright suite pass on `main`, CI asks Hugging Face for a factory
rebuild of the Space. It needs two settings in GitHub:

1. Hugging Face → avatar → **Settings → Access Tokens → Create new token**. Type **Fine-grained**, under
   **Repositories permissions** pick the `wellmora-api` Space and tick **Write access**. Copy the token (treat
   it like a password).
2. GitHub → repo → **Settings → Secrets and variables → Actions**:
   - **Secrets** tab → **New repository secret**: `HF_TOKEN` = the token. Or `gh secret set HF_TOKEN`.
   - **Variables** tab → **New repository variable**: `HF_SPACE` = `<your HF username>/wellmora-api`. Or
     `gh variable set HF_SPACE --body "<your HF username>/wellmora-api"`.

Vercel and Cloudflare Pages deploy `main` on their own.

---

## Step 7 (optional): TURN relay for video

With STUN only, calls between people on strict networks (many offices, some mobile carriers) will not
connect. A TURN relay fixes that. Several providers have a free allowance; create an app there and add its
TURN URL, username and credential to the Space as the secrets `TURN_URL`, `TURN_USERNAME`, `TURN_CREDENTIAL`.

---

## Step 8 (optional): Android APK with EAS

```bash
npm install -g eas-cli
cd apps/patient
eas login            # free Expo account
eas init             # links the project, writes the projectId into app.json (commit it)
eas build -p android --profile preview
```

The build runs on Expo's servers and ends with a link to download and install the APK. Push notifications
work only in this build, not in the browser version. The free plan has a monthly build allowance and can
queue for a while.

---

## Checking it is live

| Check | Expect |
| --- | --- |
| `https://<api>/health` | `"status":"ok","db":"ok"` |
| Staff login page | demo accounts listed; sign in as front desk works |
| Website | live next openings in the doctors section; request form replies |
| Patient app | Maya's home shows today's medicines and next visit |
| Video | Maya taps **Join waiting room**; Dr. Siddiqui (staff app, another browser) opens the visit and **Admit**; both show Connected |

To run the Playwright suite against the live URLs (it resets the demo data first):

```bash
E2E_API_URL=https://<api> E2E_STAFF_URL=https://<staff> E2E_PATIENT_URL=https://<app> \
E2E_SITE_URL=https://<site> pnpm test:e2e
```

## Things to expect

- A free Space sleeps after about 48 hours without visitors. The next visit wakes it, which takes a minute
  or two, and the demo data starts fresh.
- Restarts (waking, factory rebuilds, changing a variable) also reset the demo data and sign everyone out.
- SMS reminders are written to a log (Settings → SMS log), not sent.

## Alternative: Render

`render.yaml` and `infra/api.Dockerfile` still describe a Render deployment (New → Blueprint, with an external
Postgres such as Neon in `DATABASE_URL`). Render asks for a verified card before it creates services, which is
why this guide uses Hugging Face. If you go that way, the CI deploy job also calls a `RENDER_DEPLOY_HOOK_URL`
secret when it is set.
