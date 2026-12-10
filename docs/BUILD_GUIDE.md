# Wellmora Build Guide

Wellmora is a fictional clinic platform with three connected products: a staff web app, a patient
telehealth mobile app, and a public website, built as a portfolio demo with fictional data and a
fictional clinic, **Harborview Health Group**. It is an independent demo inspired by a hospital product
delivered with a team, and it is labelled that way everywhere.

| Product | Users | Stack | Skills it shows |
| --- | --- | --- | --- |
| Staff web app | Front desk, doctors, admins | Next.js, TypeScript, Tailwind | Admin dashboards, role-based access, scheduling UI |
| API | Both apps | Node.js, Express, Prisma, PostgreSQL, Redis | Backend design, queues, audit logging |
| Patient app | Patients | React Native (Expo), WebRTC video | Mobile, real-time video, push notifications |
| Website | Public | Astro on Cloudflare | Fast marketing sites, SEO, edge hosting |
| Infrastructure | Developer | Docker, GitHub Actions, free cloud hosting | Containers, cloud deploys, CI |

## Ground rules
- All people, doctors, results and medications are invented. Never use real patient data.
- Do not claim HIPAA or any other compliance. Say "privacy-minded design: role-based access, audit log,
  encryption in transit and at rest".
- Never name or link the real hospital. Label every page "Demo clinic, fictional brand".
- Attribution line: "Independent demo inspired by a hospital system I delivered with a team. I built the
  internal software, the website and all UI/UX of the original; the patient app was built by my agency
  colleagues."
- Check that "Wellmora" and "Harborview" are not used by a real clinic before you publish.

## Architecture
One monorepo, one API serving both apps. PostgreSQL is the source of truth; Redis runs the reminder
queue and short-lived video-room state; the API runs in Docker on a free host (Render).

```
wellmora/
  apps/
    api/       Node + Express + Prisma (REST, WebSocket signalling)
    staff/     Next.js staff web app
    patient/   React Native (Expo) patient app
    site/      Astro marketing site (Cloudflare Pages)
  packages/
    shared/    Zod schemas and TypeScript types used by every app
  infra/       Dockerfiles, deploy notes, GitHub Actions notes
  docs/        BUILD_GUIDE.md, ARCHITECTURE.md, case study
  CLAUDE.md
```

### Key decisions
- **Prisma + PostgreSQL** for relational clinic data: patients, clinicians, appointments, visits,
  prescriptions, lab results, audit events.
- **JWT access tokens + refresh cookies**, with a role claim (admin, doctor, front_desk, patient) checked
  by middleware on every route.
- **Audit log table** written by a middleware for every read or change of a patient record: who, what,
  when, and a reason on reads.
- **Redis + BullMQ** sends appointment reminders (24 hours and 1 hour before) and expires video waiting rooms.
- **Video visits** use WebRTC with the API as the signalling server over WebSocket. A free STUN server is
  used; a TURN server is needed for production reliability.
- **Shared Zod schemas** keep the API and both apps in agreement.
- **Not real compliance:** keep the privacy features, drop the claims.

## Phases

| Phase | Scope | Done when |
| --- | --- | --- |
| 0 | pnpm monorepo, TS/ESLint/Prettier, docker-compose (Postgres 16, Redis 7), `.env.example`, CLAUDE.md | Repo installs |
| 1 | Prisma model, indexes, seed (4 clinicians, 40 fictional patients, 3 weeks of appointments), reset-demo | Migration and seed run |
| 2 | Auth (bcrypt, JWT, refresh cookies), `requireRole`, audit middleware with reason header, login rate limit, Zod | Tests prove front desk cannot read notes, patients read only their own data, every read is audited |
| 3 | Clinic REST API: appointments, slots, patients, visits, prescriptions, refills, dashboard; OpenAPI | Double-booking and role tests pass |
| 4 | BullMQ reminders (24 h, 1 h), Expo push, SMS written to a log table, nightly no-show job, Redis rate limit, 15 s dashboard cache, `/admin/queues` | Jobs tested |
| 5 | Video: `/appointments/:id/join` room tokens, WebSocket signalling, waiting room and admit, status and duration, STUN + optional TURN, no recording | Two clients complete a handshake |
| 6 | Staff app (Next.js, Tailwind, TanStack Query): Today, Schedule, Patient record, search, login, Settings with audit log, video room | Matches the design |
| 7 | Patient app (Expo Router): Home, Book, Video, Records, Messages, Login; secure token storage; push; EAS APK | Runs in web preview and as APK |
| 8 | Website (Astro + Tailwind): hero, services, doctors filter island, how video works, FAQ, CTA, SEO, JSON-LD (demo) | Lighthouse > 95 performance and accessibility |
| 9 | Multi-stage Dockerfile, render.yaml, `/health`, free hosting (Render, Neon, Upstash, Vercel, Cloudflare Pages, EAS), CI | Deployed from main |
| 10 | Playwright e2e, Reset demo button, nightly reset, public demo login page, accessibility pass | Real test count reported |

Design tokens: teal `#0F766E`, deep teal `#0B3B38`, mint `#5EEAD4`, DM Sans.

## Honest-claims checklist
- [ ] Names Wellmora and Harborview checked for real-world conflicts
- [ ] No mention or link of the real hospital anywhere, including commit messages and screenshots
- [ ] Every page says Demo clinic, fictional brand
- [ ] No HIPAA or compliance claims; privacy features described as design choices
- [ ] Test count in README, portfolio and LinkedIn is the real number from the last run
- [ ] No claim of video quality or speed without measuring it
- [ ] Attribution line used exactly as above
- [ ] Seed data contains no real names, phone numbers or emails
- [ ] Everything runs on free tiers and no card is charged; no claim of AWS experience from this project
