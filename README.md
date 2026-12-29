# Sakhi

**A phone-first voice copilot for ASHA health workers: call a number, get a safe visit checklist, clear referral prompts, and a structured summary for the supervisor. No app.**

Built for **HackTheCure 2026**, Healthcare Access & Equity track. Event context: project brief (27 Dec 2026 - 2 Jan 2027).

> **Decision support for trained health workers. Not a medical device. Guidance and referral only, never diagnosis, never a dose.**

## The problem

India has about **1.03 million ASHA workers in position** as on 30 June 2025 [S1]. The national norm is **one ASHA per 1,000 population** [S2]. An ASHA is the frontline health worker who carries household visits, danger-sign checks and follow-up into the community.

That workload needs a tool that fits the job:

- A phone is already in the worker's hand. A new app is another login, another training and another thing to install.
- Danger-sign checks must be consistent. A missed sign can delay a referral.
- Follow-ups and past visit facts must not depend on memory or paper notes.

Sakhi does not replace the ASHA or the PHC. It gives the worker a short, spoken checklist, a fixed red-flag check, a reminder of the last visit, and a structured record that reaches the supervisor.

## What Sakhi does

1. **Three visit flows as conversational checklists** (one question at a time):
   - **Pregnancy check** (`pregnancy`): danger signs during pregnancy, with ANC follow-up.
   - **Child fever triage** (`child_fever`): age in months first, then danger signs and fast breathing.
   - **BP follow-up** (`bp_followup`): BP reading, danger signs, monthly follow-up.
2. **Deterministic red-flag rules**: **32 rules** (11 pregnancy, 11 child fever, 10 BP follow-up) in `src/redflags/rules.json`. The LLM does not decide a red flag. Each rule has a source key in [SOURCES.md](SOURCES.md). A hit returns a referral script: refer to PHC now/today, tell the family, arrange transport (108 or 102) if needed, give no medicine or dose. Guidance only.
3. **Household memory**:
   - Call-start recall: last visit summary, last-visit key facts and pending follow-ups.
   - `get_household_context`: household, members, history, open draft.
   - Ambiguous worker phone: one question that lists the households. Sakhi never guesses.
   - Conflicting dictated values: read-back question and confirmation before the note is final.
   - Dropped call: the draft visit is kept and can be resumed on the next call.
4. **Tuned extraction**: 10 output variables (including `member`, `actions_advised`, `conflict_confirmed`) and 19 input variables. Missing or malformed extraction stores a **pending** summary, keeps the raw transcript and payload, and never loses the call record.
5. **Supervisor dashboard and landing page**: a web UI served by the same Express app on `/`, `/login` and `/dashboard/*`, backed by the dashboard API. Overview (red-flag referrals first, follow-ups due sorted by due date, today's visits), all households and ASHA workers (follow-ups due, memory, history and transcripts per household), household detail (visit count, who visited, what was learned, structured summary, Sakhi call transcript, history and memory). The dashboard polls every 3 seconds with no manual refresh, shows an honest backend-down error state, and accepts any login (no real backend auth in this batch).
6. **Language**: English (en-IN), Hindi (hi-IN), Bengali (bn-IN), including Hinglish and Banglish code-switching. No other languages in this batch.

## Architecture

```mermaid
flowchart TD
  W["ASHA worker on phone"] -->|"inbound call"| S["Sarvam Voice Agents (Samvaad)<br/>Saaras v4 ASR -> sarvam-105b-conversations -> Bulbul TTS<br/>inbound number, models self-hosted by Sarvam"]
  S -->|"on-start hook: POST /hooks/call-start"| B["Sakhi backend<br/>Express + Node + SQLite"]
  S -->|"mid-call API tools: POST /tools/... (bearer token)"| B
  S -->|"saved webhook: POST /hooks/call-end (HMAC signed)"| B
  B --> DB[("SQLite<br/>households, members, visits,<br/>summaries, follow_ups")]
  D["Dashboard API consumers"] -->|"GET /api/... (optional bearer token)"| B
```

Text view of the same flow:

```
ASHA phone call
  -> Sarvam Voice Agents (Samvaad): Saaras v4 ASR -> sarvam-105b-conversations -> Bulbul TTS
     -> on-start hook    POST /hooks/call-start   (before the greeting)
     -> mid-call tools   POST /tools/get_household_context
                         POST /tools/check_red_flags
                         POST /tools/save_visit_note
     -> signed webhook   POST /hooks/call-end      (after the call ends)
  -> Sakhi backend (Express + Node, SQLite, this repo)
  -> dashboard API      GET /api/visits, /api/visits/:id, /api/follow-ups
```

### Sarvam stack named accurately

Sarvam Voice Agents (Samvaad) is the call platform. It runs:

- **Saaras v4** for speech to text.
- **sarvam-105b-conversations** for reasoning (LLM).
- **Bulbul** for text to speech.
- The models are self-hosted by Sarvam [S11].

This repo does not implement speech, TTS or call orchestration. It implements the backend that Sarvam calls, plus the exact `agent/` folder a human enters into the Sarvam console.

Request flow:

1. The caller dials the inbound number. Sarvam fires **on-start** `POST /hooks/call-start` with the caller phone. The backend returns worker identity, household recall, pending follow-ups and any open draft visit. The response maps into input variables before the agent speaks.
2. During the call, the LLM calls the three **API tools** by name with a bearer token.
3. `check_red_flags` reads the fixed rule table. It returns an escalation instruction and script from `src/flows/flows.json`. No LLM is used for the decision.
4. `save_visit_note` writes a **draft visit** keyed by Interaction ID. It detects conflicting values, asks for a read-back and resumes a dropped-call draft when asked.
5. After the call, Sarvam sends a **signed saved webhook** to `POST /hooks/call-end`. The backend verifies the HMAC over the raw body, rejects timestamps older than 5 minutes, is idempotent on `interaction_id`, and writes the visit, summary and follow-up.
6. The **dashboard API** returns visits and follow-ups.

Full contracts: [docs/specs/api.md](docs/specs/api.md), [docs/specs/data-model.md](docs/specs/data-model.md), [docs/specs/agent-config.md](docs/specs/agent-config.md).

## Run locally

Requirements: **Node.js 22.9 or newer** (uses the built-in `node:sqlite` module). No external database.

```bash
npm install && npm start
```

- On start, the SQLite schema and 3 fictional demo households are created at `./data/sakhi.db` (or `DB_PATH`).
- `npm start` loads `.env` if present (`.env.example` shows every variable). Without `.env`, local dev placeholder tokens are used and a warning is printed.
- Health check:
  ```bash
  curl http://localhost:3000/health
  ```
- Quick local checks with the seeded demo data:
  ```bash
  curl -s -X POST http://localhost:3000/hooks/call-start \
    -H 'content-type: application/json' \
    -d '{"user_phone_number":"+919900000001"}'
  curl -s 'http://localhost:3000/api/visits?date=today'
  curl -s http://localhost:3000/api/follow-ups
  ```
- Run the test suite:
  ```bash
  npm test
  ```

### Environment variables

Secrets come from env only and are never committed. See [.env.example](.env.example).

| Variable | Purpose |
| --- | --- |
| `PORT` | HTTP port (default 3000). |
| `DB_PATH` | SQLite file path (default `./data/sakhi.db`). |
| `SAKHI_TOOL_TOKEN` | Bearer token that the Sarvam API tools send. Required in production. |
| `SARVAM_WEBHOOK_SECRET` | Saved webhook signing secret from Sarvam, including the `whsec_` prefix. Required in production. |
| `DASHBOARD_TOKEN` | Optional bearer token for `/api/*`. If unset, `/api/*` is open (local dev only). |
| `WEBHOOK_TOLERANCE_SECONDS` | Max timestamp age for webhook deliveries (default 300). |

## Interfaces

| Method | Path | Auth | What it does |
| --- | --- | --- | --- |
| POST | `/hooks/call-start` | none | Sarvam on-start hook. Returns input-variable fields for known and unknown callers, including last-visit facts, pending follow-ups, one disambiguation question for an ambiguous phone, and any pending draft visit. Always 200. |
| POST | `/tools/get_household_context` | Bearer `SAKHI_TOOL_TOKEN` | Household, members, last visit, pending follow-ups, open draft, disambiguation question when ambiguous. |
| POST | `/tools/check_red_flags` | Bearer `SAKHI_TOOL_TOKEN` | Deterministic red-flag check for pregnancy, child fever, BP follow-up. Returns escalation instruction, escalation script, follow-up rule and source keys. |
| POST | `/tools/save_visit_note` | Bearer `SAKHI_TOOL_TOKEN` | Save or append a dictated note to a draft visit keyed by Interaction ID. Conflict read-back, confirmation and draft resume. |
| POST | `/hooks/call-end` | Sarvam HMAC headers | On-end hook and post-call saved webhook. Verifies `Sarvam-Signature` and `Sarvam-Timestamp` over the raw body, rejects stale (>5 min) or bad signatures, idempotent on `interaction_id`, writes visit + summary + follow-up. |
| GET | `/api/visits?date=today&red_flag=true` | optional `DASHBOARD_TOKEN` | Visits for a date (default today) with red-flag flags. |
| GET | `/api/visits/:id` | optional `DASHBOARD_TOKEN` | Visit detail: summary, transcript, household, members, history, follow-ups. |
| GET | `/api/follow-ups?due=today` | optional `DASHBOARD_TOKEN` | Pending follow-ups due on or before a date, marked due or overdue. |
| GET | `/api/households` | optional `DASHBOARD_TOKEN` | All households and ASHA workers with visit counts, follow-ups due and latest memory. |
| GET | `/api/households/:id` | optional `DASHBOARD_TOKEN` | Full household record: members, visits with summaries and transcripts, workers, follow-ups and memory. |
| GET | `/api/meta` | optional `DASHBOARD_TOKEN` | Flow labels, 32 red-flag rule labels and follow-up rules. |
| GET | `/`, `/landing`, `/login`, `/dashboard/*` | none | Landing page, login page and supervisor dashboard (same origin as the API). |
| GET | `/health` | none | Health check. |

## Supervisor dashboard and landing (Batch 3)

Start with `npm start` and open the URLs below on the same origin as the API.

| Page | URL | What it shows |
| --- | --- | --- |
| Landing | `/` | Problem with cited stats [S1][S2][S5], call → guidance → summary, real dashboard screenshots, reserved video slot. No voice control. |
| Login | `/login` | Accepts any name and password (no real backend auth); stores the display name in the browser. |
| Overview | `/dashboard/` | Red-flag referrals at the top, follow-ups due sorted by due date, today's visits, live status. |
| All households | `/dashboard/all` | Table of all households and ASHA workers: follow-ups due, memory, history and transcripts per household; search; expandable rows. |
| Household detail | `/dashboard/household/:id` | Visit count, who visited, what was learned, structured summary, Sakhi call transcript, history and memory. |

- **Live updates:** the dashboard polls the API every 3 seconds. Verified on the running dev server: a signed `call-end` webhook returned 200 and the new red-flag referral appeared in the overview after 924 ms with no refresh (`docs/screenshots/live-update-proof.png`).
- **Backend-down state:** when the API is unreachable, the dashboard shows an honest error state and retries automatically (`docs/screenshots/backend-down.png`).
- **Auth wiring:** if `DASHBOARD_TOKEN` is set, the same-origin page loads it from `/dashboard/config.js` and sends it as a bearer token on `/api/*` calls. Without `DASHBOARD_TOKEN`, local dev needs no token.
- **Theme:** light only, white background, black text and borders. Red is used only for red-flag alerts, errors and overdue/destructive states; green only for submit/success.
- **No internal seed labels in the UI:** seed rows keep their internal labels in the database; new API display fields and the UI clean them before rendering.
- **Screenshots:** the landing page uses real dashboard captures from `public/screenshots/`; the review set (including live-update proof and backend-down state) is in `docs/screenshots/`.

### Sarvam call context accepted by the tools

| Request body field | Sarvam call-context variable |
| --- | --- |
| `user_identifier` | User Identifier (caller phone number) |
| `call_transcript` | Call Transcript |
| `interaction_id` | Interaction ID |
| `call_length` | Call Length |

## Repo map

```
src/
  app.js, server.js, config.js     Express app, server start, env config
  db.js                            SQLite schema + column migration
  seed.js                          3 fictional [DEMO] households, visits, follow-ups
  store.js                         call-start, drafts, conflicts, resume, extraction, call-end
  redflags.js, redflags/rules.json 32 deterministic red-flag rules + sources
  flows.js, flows/flows.json       checklists, escalation scripts, follow-up rules
  webhook-signature.js             HMAC + timestamp verification
  routes/hooks.js                  /hooks/call-start, /hooks/call-end
  routes/tools.js                  /tools/*
  routes/dashboard.js              /api/* including /api/households and /api/meta
  display.js                       clean internal seed labels from UI display fields
public/                            landing, login, dashboard UI, self-hosted fonts, screenshots
agent/                             exact inputs for the Sarvam console
  instruction.md, greeting.md      agent prompt and opening
  agent.config.json                name, languages, model stack, file index
  variables.input.json (19), variables.output.json (10)
  tools/*.json                     API tool definitions (3)
  hooks.json                       on-start, on-end, saved webhook wiring
  knowledge-base/*.md              7 cited guidance docs
  tests/test-suite.json            10 simulated-call cases in Sarvam Tests API shape
  tests/test-cases.md              manual console checks + language checks
  README.md                        console setup guide
test/*.test.js                     backend, config and dashboard UI tests (Node test runner)
docs/
  specs/                           API, data model, agent config contracts
  screenshots/                     dashboard, landing, live-update and error-state screenshots
  cost-model.md                    labelled cost estimate from Sarvam pricing
  devpost-draft.md                 submission draft (not submitted)
  pilot-plan.md                    adoption and pilot plan
  sarvam-console-runbook.md        human steps to unblock the real-call gate
  video-script.md                  timed video script (<= 3:30)
SOURCES.md                         every stat, rule and interface source
```

## Tests

```bash
npm test
```

Latest local run: **166 tests, 166 pass, 0 fail** (Node v24.22.1; run `npm test` to reproduce). Tests cover hooks, bearer auth, red-flag triggers for all 3 flows, webhook signature/timestamp/idempotency, malformed extraction, household memory, draft resume, conflicts, the dashboard API, the household and meta APIs, served UI assets, flow/follow-up rules, agent-config consistency and knowledge-base citations.

## Status: what is proven, what is not

| Item | Status | Evidence |
| --- | --- | --- |
| Backend behavior (hooks, tools, rules, memory, extraction, dashboard and household APIs) | **Proven locally** | `npm test`: 166/166 pass |
| Local server starts and demo endpoints respond | **Proven locally** | `npm start` + `/health` + seeded demo calls |
| Cost model arithmetic | **Estimate** | Official Sarvam pricing page, checked 27 Dec 2026 [S20] |
| Real Sarvam phone call end to end | **Not proven** | Needs console setup. See [docs/sarvam-console-runbook.md](docs/sarvam-console-runbook.md) |
| Sarvam simulated-call suite run and AI-judge grades | **Not proven** | Suite file exists; not yet run on the Sarvam platform |
| Extraction quality on real speech | **Not proven** | Parser/validation is tested; real ASR + LLM output is untested |
| Field use with ASHA workers | **Not proven** | No pilot, no testimonials, no usage statistics |
| Supervisor dashboard and landing UI | **Built and verified locally** | `npm test`: 166/166 pass; screenshots in `docs/screenshots/`; live update after a signed webhook appeared in 924 ms; backend-down state and retry checked in the running UI |

No public deployment. No real patient data. All demo households are fictional and labelled `[DEMO]`.

## HackTheCure context

- Event: HackTheCure 2026, Healthcare Access & Equity track (event window 27 Dec 2026 - 2 Jan 2027, from the project brief).
- This is a work in progress during the event window.
- Batch history: Batch 1 backend core and agent config (`feat/backend-core`, `26a9c51`); Batch 2 flows, household memory, tuned extraction and simulated-call suite (`feat/flows-memory`, `98e656a`); Batch 4a submission docs (`feat/submission-package`, docs only); Batch 3 supervisor dashboard, household APIs and landing page (`feat/dashboard-landing`).
- Not merged to `main`. Not deployed publicly. Nothing submitted externally.

## Disclaimer

Sakhi is decision support for trained ASHA workers. **It is not a medical device and it does not diagnose.** It gives guidance and referral prompts only, and never a medicine name or dose. A red flag means refer to PHC. In an emergency, call 108 or 102 for ambulance transport [S8]. Health rules and statistics are cited in [SOURCES.md](SOURCES.md).
