# Wellmora architecture

Wellmora is a portfolio demo of a clinic platform for the fictional Harborview Health Group.
**Demo clinic, fictional brand.** All clinicians, patients and data are invented.

## The pieces

```mermaid
flowchart LR
  subgraph Clients
    staff["Staff web app<br/>Next.js on Vercel<br/>front desk · doctors · admin"]
    patient["Patient app<br/>Expo / React Native<br/>Android APK + web preview"]
    site["Website<br/>Astro on Vercel"]
  end

  subgraph API["API (Vercel functions, or Docker for real-time video)"]
    rest["Express REST<br/>Zod validation · JWT + refresh rotation<br/>requireRole · audit middleware"]
    ws["WebSocket signalling<br/>/ws/signal"]
    jobs["Jobs<br/>reminders · no-show sweep · nightly reset"]
  end

  db[("PostgreSQL<br/>Neon")]
  redis[("Redis<br/>Upstash, optional")]
  push["Expo push service"]

  staff -- "/api/* rewrite (first-party cookie)" --> rest
  patient -- "HTTPS + bearer token" --> rest
  site -- "public clinicians · visit requests" --> rest
  staff <-. "SDP / ICE" .-> ws
  patient <-. "SDP / ICE" .-> ws
  staff <== "WebRTC media, peer to peer" ==> patient
  rest --> db
  jobs --> db
  rest --> redis
  jobs --> redis
  jobs --> push
```

| Part | Tech | Notes |
| --- | --- | --- |
| API | Express 5, Prisma 6, PostgreSQL, Zod, `ws` | One process: REST, WebSocket signalling and jobs. Runs TypeScript through `tsx`. |
| Staff app | Next.js 15, React 19, Tailwind 4, TanStack Query, Radix | Calls the API through `/api/*` rewrites, so the refresh cookie is first-party. |
| Patient app | Expo SDK 54, Expo Router 6, react-native-webrtc | Refresh token in SecureStore on device (localStorage in the web preview). |
| Website | Astro 7, Preact islands, Tailwind 4 | Static. About 30 KB of JavaScript for three islands. |
| Shared | `packages/shared` | Zod schemas, DTO types, time helpers, signalling protocol, the WebRTC session used by both apps. |

## Requests and access control

Every route runs `authenticate` → `requireRole(...)` → Zod validation → `audit(...)` where it touches a
patient record, visit, prescription, lab result or video room.

- **Roles:** `admin`, `doctor`, `front_desk`, `patient`. Front desk sees demographics, appointments and
  documents but not visit notes, medications or labs. Patients only ever see their own data
  (`assertPatientAccess`).
- **Reason for access:** staff reads of a patient record must send `x-access-reason`. The staff app asks for
  the reason in a dialog before it opens the record.
- **Audit log:** the audit middleware wraps `res.json` and writes the `AuditEvent` (user, action, entity, id,
  reason, IP) before the response leaves. Denied requests (403) are logged as `denied`.
- **Sessions:** 15-minute JWT access tokens; refresh tokens are random, stored hashed, and rotated on each use.
  The web app gets the refresh token as an httpOnly cookie; the mobile app (`x-client: mobile`) gets it in the
  body and keeps it in SecureStore.
- **Rate limits:** login attempts per IP and email, plus a general per-IP limit. Redis-backed when
  `REDIS_URL` is set, in memory otherwise.

Privacy-minded design: role-based access, audit log, encryption in transit and at rest. This is a demo and
makes no compliance claims.

## Scheduling

Slots are 30 minutes, 8 AM to 6 PM, Monday to Friday, in the clinic time zone (`America/New_York`).
All times are formatted with the helpers in `packages/shared/src/time.ts`, whatever the viewer's device says.

Double-booking is prevented in the database transaction, not in the UI: booking takes a row lock on the
clinician (`SELECT ... FOR UPDATE`), checks for overlaps for both the clinician and the patient, then inserts.
Two concurrent bookings for the same slot serialise on the lock and exactly one wins; the other gets
`409 DOUBLE_BOOKED`. Both the API tests and a Playwright test cover the race.

## Jobs

`REDIS_URL` set → BullMQ queues. Not set → an in-memory queue with `croner` (fine for one instance).

| Job | When | What |
| --- | --- | --- |
| Reminder | 24 h and 1 h before each visit | Expo push to the patient's device, and the SMS text written to `NotificationLog` (no SMS is sent). |
| No-show sweep | 2:00 AM clinic time | Marks visits still `scheduled` after their end time as no-show. |
| Room expiry | 30 minutes after a video visit ends | Closes the room and its tokens. |
| Demo reset | 4:00 AM clinic time, if `DEMO_NIGHTLY_RESET=true` | Wipes and reseeds the fictional clinic. Also available as a button in Settings (admin). |

The dashboard ("Today") is cached for 15 seconds and invalidated by writes.

## Video visits

```mermaid
sequenceDiagram
  participant P as Patient app
  participant A as API
  participant D as Doctor (staff app)
  P->>A: POST /appointments/:id/join
  A-->>P: room token, wsUrl, ICE servers
  P->>A: WS connect (token)
  A-->>P: welcome (waiting room)
  D->>A: POST /appointments/:id/join, WS connect
  A-->>D: waiting: patient is here
  D->>A: admit
  A-->>P: admitted
  A-->>D: ready (initiator)
  D->>A: offer (SDP)
  A->>P: offer
  P->>A: answer
  A->>D: answer
  P-->>D: ICE candidates, both ways via A
  P<<->>D: media, peer to peer
  D->>A: end
  A-->>P: ended (duration recorded)
```

- The API only relays signalling messages. Media goes peer to peer; nothing is recorded.
- STUN is configured by default. Strict NATs need a TURN relay (`TURN_URL`, `TURN_USERNAME`,
  `TURN_CREDENTIAL`); without one some calls will not connect.
- The waiting room opens 10 minutes before the start. With `DEMO_MODE=true` it opens any time on the visit
  day, so the demo works at any hour.
- `createVideoSession` in `packages/shared` is the same state machine for the browser and for
  react-native-webrtc; each platform passes in its own `RTCPeerConnection`, `WebSocket` and camera access.

## Data model (main tables)

`Clinic`, `User`, `RefreshToken`, `Clinician`, `Patient`, `Appointment`, `Visit`, `Prescription`,
`RefillRequest`, `DoseLog`, `LabResult`, `Vital`, `Document`, `Message`, `WaitlistEntry`, `AuditEvent`,
`NotificationLog`, `VisitRequest`. See `apps/api/prisma/schema.prisma`. Appointments are indexed on
`startsAt`, `(clinicianId, startsAt)` and `(patientId, startsAt)`.

## Hosting (free tiers)

| Piece | Host | Notes |
| --- | --- | --- |
| API | Vercel Hobby, serverless functions (`/vercel.json`, `api/index.mjs`) | No WebSockets, so video visits run in preview mode (simulated on the device). Vercel Cron calls `/cron/daily` for the no-show sweep and demo reset. `infra/api.Dockerfile` runs the full API, including signalling, on a Docker host. |
| Database | Neon free Postgres | `DATABASE_URL` in the API project; migrations and the first seed run during the Vercel build. |
| Redis | Upstash free (optional) | BullMQ polls Redis, which can use up a free command quota. Leaving `REDIS_URL` unset uses the in-memory queue. |
| Staff app | Vercel Hobby | `API_URL` = the API URL (proxied through `/api`). |
| Website | Vercel Hobby | Static Astro build from `apps/site`. |
| Patient app | Vercel Hobby (web version) and EAS Build | Static web export from `apps/patient`; the `preview` EAS profile builds an Android APK. |

Secrets live in each host's settings, never in git.
