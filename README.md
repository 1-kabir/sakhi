# Sakhi

Phone-first voice copilot for ASHA (frontline community health) workers in India. Built for HackTheCure 2026, Healthcare Access & Equity track.

An ASHA worker calls a real phone number, speaks her own dialect (Hinglish/Banglish code-switching supported), gets guided visit checks with red-flag escalation, dictates visit notes instead of filling paper registers, and Sakhi remembers the household on the next visit. Supervisors see structured visit summaries, red-flag referrals and pending follow-ups on a web dashboard. No app to install.

> **Decision support for trained health workers. Not a medical device. Guidance and referral only, never diagnosis, never a dose.**

Work in progress during the event window (27 Dec 2026 - 2 Jan 2027).

## Batch 1 scope

Batch 1 (`feat/backend-core`) is the backend core plus the Sarvam agent configuration. Batch 2 (`feat/flows-memory`) adds the three flow definitions as data (`src/flows/flows.json`: checklists, escalation scripts, follow-up interval rules), household memory (second-visit recall, ambiguous-household one question, draft resume, conflicting-value read-back), tuned extraction prompts (`member`, `actions_advised`, `conflict_confirmed`) and a Sarvam simulated-call test suite (`agent/tests/test-suite.json`).

- Express/Node + SQLite backend that Sarvam calls through hooks and API tools.
- A deterministic red-flag rule table for 3 flows: pregnancy, child fever, BP follow-up.
- An `agent/` folder with the exact config a human enters into the Sarvam Voice Agents console.
- No frontend, no dashboard UI, no Sarvam console access, no outbound calls.

The Sarvam Voice Agents (Samvaad) platform runs the call loop: Saaras v4 (speech to text), `sarvam-105b-conversations` (LLM) and Bulbul (text to speech), self-hosted in India. This repo does not implement speech, TTS or call orchestration.

## Architecture

```
 ASHA worker (phone)
        |
        v
 +-----------------------------------------------+
 |  Sarvam Voice Agents (Samvaad), managed        |
 |  Saaras v4 ASR -> sarvam-105b-conversations    |
 |  -> Bulbul TTS. Inbound deployment on a        |
 |  Sarvam phone number.                          |
 +-----------------------------------------------+
   |  on-start hook        |  mid-call tools        |  on-end hook / saved webhook
   |  (before greeting)    |  (LLM calls by name)   |  (after call ends, HMAC signed)
   v                       v                        v
 +---------------------------------------------------------------+
 |  Sakhi backend (Express + Node, SQLite)  <-- this repo         |
 |  POST /hooks/call-start                                       |
 |  POST /tools/get_household_context                            |
 |  POST /tools/check_red_flags   (fixed rule table, no LLM)     |
 |  POST /tools/save_visit_note   (draft visit mid-call)         |
 |  POST /hooks/call-end          (HMAC, idempotent)             |
 |  GET  /api/visits, /api/visits/:id, /api/follow-ups           |
 +---------------------------------------------------------------+
        ^
        |  JSON (frontend comes in a later batch)
   Dashboard API
```

Request flow:

1. The caller dials the Sarvam inbound number. Sarvam fires the **on-start hook** `POST /hooks/call-start` with the caller phone number. The backend returns worker identity, household recall (last visit summary, pending follow-ups) or defaults for an unknown caller. Sarvam maps the response fields into input variables before the agent speaks.
2. During the call, the LLM invokes the three **API tools** by name (`get_household_context`, `check_red_flags`, `save_visit_note`) with a bearer token. They accept the Sarvam call-context values User Identifier, Call Transcript, Interaction ID and Call Length.
3. `check_red_flags` is deterministic: it reads `src/redflags/rules.json`, not the LLM. A hit returns an escalation instruction ("Refer to PHC now..."). It is guidance only, never a diagnosis, never a dose.
4. `save_visit_note` stores a **draft visit** keyed by Interaction ID, so a dropped call loses nothing.
5. After the call, Sarvam sends the **post-call payload** to `POST /hooks/call-end`. The backend verifies the HMAC signature over the raw body, rejects timestamps older than 5 minutes, and writes the visit, structured summary and follow-up to SQLite. It is idempotent on `interaction_id`. If extracted fields are missing or malformed, the summary is stored as `pending`, the raw transcript and payload are always kept, and the call record is never lost.
6. The **dashboard API** returns today's visits (with red-flag flags), visit detail (summary + transcript + household history) and follow-ups due.

## Run locally (one command)

Requirements: Node.js 22.9 or newer (uses the built-in `node:sqlite` module).

```bash
npm install && npm start
```

- SQLite schema and the 3 fictional demo households are created automatically on start (`./data/sakhi.db` by default).
- `npm start` loads `.env` if present (`node --env-file-if-exists=.env`). Copy `.env.example` to `.env` for real values. Without `.env`, local dev placeholder tokens are used and a warning is printed.
- Health check: `curl http://localhost:3000/health`.
- Quick check with the demo data:
  ```bash
  curl -s -X POST http://localhost:3000/hooks/call-start -H 'content-type: application/json' -d '{"user_phone_number":"+919900000001"}'
  curl -s http://localhost:3000/api/visits?date=today
  curl -s http://localhost:3000/api/follow-ups
  ```

## Environment variables

See [.env.example](.env.example). Secrets come from env only and are never committed.

| Variable | Purpose |
| --- | --- |
| `PORT` | HTTP port (default 3000). |
| `DB_PATH` | SQLite file path (default `./data/sakhi.db`). |
| `SAKHI_TOOL_TOKEN` | Bearer token that the Sarvam API tools send in `Authorization: Bearer <token>`. Required in production. |
| `SARVAM_WEBHOOK_SECRET` | Saved webhook signing secret from Sarvam (full value, including `whsec_` prefix). Required in production. |
| `DASHBOARD_TOKEN` | Optional bearer token for `/api/*`. If unset, `/api/*` is open (local dev only). |
| `WEBHOOK_TOLERANCE_SECONDS` | Max timestamp age for webhook deliveries (default 300). |

## Interfaces

| Method | Path | Auth | What it does |
| --- | --- | --- | --- |
| POST | `/hooks/call-start` | none | Sarvam on-start hook. Returns input-variable fields for known and unknown callers, including last-visit key facts, pending follow-ups, one disambiguation question for an ambiguous worker phone, and any pending draft visit. Always 200. |
| POST | `/tools/get_household_context` | Bearer `SAKHI_TOOL_TOKEN` | Household details, members, last visit summary, pending follow-ups, open draft, and a disambiguation question when ambiguous. |
| POST | `/tools/check_red_flags` | Bearer `SAKHI_TOOL_TOKEN` | Deterministic red-flag check for pregnancy, child fever, BP follow-up. Returns escalation instruction or clear. |
| POST | `/tools/save_visit_note` | Bearer `SAKHI_TOOL_TOKEN` | Save/append a dictated note to a draft visit for the Interaction ID. Detects conflicting dictated values and returns a read-back question; resumes a dropped-call draft with `resume_draft_interaction_id`. |
| POST | `/hooks/call-end` | Sarvam HMAC headers | On-end hook + post-call webhook. Verifies `Sarvam-Signature` and `Sarvam-Timestamp` over the raw body, rejects stale (>5 min) or bad signatures, idempotent on `interaction_id`, writes visit + summary + follow-up. |
| GET | `/api/visits?date=today&red_flag=true` | optional `DASHBOARD_TOKEN` | Visits for a date (default today), with red-flag flag. |
| GET | `/api/visits/:id` | optional `DASHBOARD_TOKEN` | Visit detail: summary, transcript, household, members, history, follow-ups. |
| GET | `/api/follow-ups?due=today` | optional `DASHBOARD_TOKEN` | Pending follow-ups due on or before a date (default today), marked due or overdue. |
| GET | `/health` | none | Health check. |

Full request/response contracts: [docs/specs/api.md](docs/specs/api.md). Data model: [docs/specs/data-model.md](docs/specs/data-model.md). Agent config: [docs/specs/agent-config.md](docs/specs/agent-config.md).

### Where the tools accept Sarvam call context

`check_red_flags`, `save_visit_note` and `get_household_context` accept these optional fields from Sarvam call-context variables:

| Field in request body | Sarvam call-context variable |
| --- | --- |
| `user_identifier` | User Identifier (caller phone number) |
| `call_transcript` | Call Transcript |
| `interaction_id` | Interaction ID |
| `call_length` | Call Length |

## Data and demo seed

SQLite tables: `households`, `members`, `visits`, `summaries`, `follow_ups`.

Three fictional demo households are seeded (each labelled `[DEMO]`, `is_demo = 1`), one per flow:

| Household ID | Flow | Worker phone (demo) |
| --- | --- | --- |
| `hh-demo-pregnancy` | pregnancy | `+919900000001` |
| `hh-demo-child-fever` | child_fever | `+919900000002` |
| `hh-demo-bp` | bp_followup | `+919900000003` |

Each has one seeded completed visit, summary and follow-up. All names, phone numbers and addresses are fictional. No real patient data. The webhook secret and bearer tokens are read from env only.

## Agent configuration folder

`agent/` contains everything a human enters into the Sarvam console:

- `agent/instruction.md` and `agent/greeting.md` (persona, objective, guardrails, language rules, disclaimer).
- `agent/variables.input.json` and `agent/variables.output.json` (names, defaults, types, extraction prompts).
- `agent/tools/*.json` (tool schemas matching the implemented endpoints).
- `agent/hooks.json` (on-start, on-end, saved webhook wiring).
- `agent/knowledge-base/*.md` (NHM/ASHA guidance and red-flag rules for the 3 flows).
- `agent/tests/test-cases.md` (manual console test cases) and `agent/tests/test-suite.json` (simulated-call suite in the Sarvam Tests API shape).
- `agent/README.md` (step-by-step console setup).

## Tests

```bash
npm test
```

Uses the built-in Node test runner (`node --test`). Tests cover the hooks, bearer auth on tools, red-flag triggers for all 3 flows, webhook signature/timestamp/idempotency, malformed extraction, the dashboard API and consistency between `agent/` and the implemented endpoints.

## Disclaimer

Sakhi is decision support for trained ASHA workers. It is not a medical device and it does not diagnose. It gives guidance and referral prompts only, and never a medicine name or dose. A red flag means refer to PHC. In an emergency, call 108 or 102 for ambulance transport. All sources for health rules and statistics are in [SOURCES.md](SOURCES.md).
