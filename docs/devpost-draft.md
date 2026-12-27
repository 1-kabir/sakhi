# Devpost submission draft

**Draft only. Nothing submitted. Do not publish until the human gate is done and the claims still match the evidence.**

Status note for the team: the real Sarvam call and the Sarvam simulated-call run are **not yet proven**. Keep the honest wording below until they are done.

---

## Title

**Sakhi — a phone-first voice copilot for ASHA health workers**

## Tagline

She calls a number. Sakhi guides the visit checklist, flags danger signs, remembers the household, and gives supervisors a structured summary — no app to install.

## Track

HackTheCure 2026 — Healthcare Access & Equity

## Inspiration

India has about **1.03 million ASHA workers in position** (30 June 2025) [S1]. The national norm is **one ASHA per 1,000 population** [S2]. ASHAs are the frontline workers who take preventive care, danger-sign checks and follow-up into homes.

We started from a simple constraint: **the worker already has a phone**. A new app adds another login, another training and another thing to install. A phone call needs none of that. So we built Sakhi as a voice agent that answers a normal phone call, runs one visit checklist, checks red flags with a fixed rule table, and writes the visit into a structured record.

The goal is not to diagnose. It is to make the visit checklist, referral prompt and follow-up more consistent for a trained frontline worker.

## What it does

- **Three spoken visit flows**, one question at a time:
  - Pregnancy check (danger signs + ANC follow-up).
  - Child fever triage (age in months first, then danger signs and fast breathing).
  - BP follow-up (BP reading, danger signs, monthly follow-up).
- **32 deterministic red-flag rules** with source citations (11 pregnancy, 11 child fever, 10 BP follow-up). The LLM does not decide red flags. A hit returns a referral script: refer to PHC now or today, tell the family, arrange transport (108/102) if needed, give no medicine and no dose.
- **Household memory**:
  - On the next call, Sakhi recalls the last visit summary, key facts and pending follow-ups.
  - If a worker phone maps to more than one household, Sakhi asks one question and never guesses.
  - If two dictated answers conflict, Sakhi reads the conflict back and asks the worker to confirm.
  - If a call drops, the draft visit is kept and can be resumed on the next call.
- **Structured summary with a safe failure mode**: 10 output variables are extracted after the call. If extraction is missing or malformed, the summary is stored as `pending`, the raw transcript is kept, and the call record is not lost.
- **Supervisor API**: today's visits with red-flag flags, visit detail (summary, transcript, history) and follow-ups due or overdue.
- **Languages**: English, Hindi and Bengali, including Hinglish and Banglish code-switching. No other languages in this batch.
- **Guardrails**: guidance only, not a medical device, never a diagnosis, never a medicine name or dose; licence is not assumed. A red flag always means refer to PHC.

## How we built it

**Call platform: Sarvam Voice Agents (Samvaad)** [S11]. The platform runs **Saaras v4** (speech to text), **sarvam-105b-conversations** (LLM) and **Bulbul** (text to speech), self-hosted by Sarvam [S11]. We did not build speech, TTS or telephony orchestration.

**Backend: Node.js + Express + SQLite** (`node:sqlite`, Node 22.9+).

- `POST /hooks/call-start`: on-start hook that returns worker identity, household recall, pending follow-ups, an optional one-question disambiguation and any open draft visit.
- Three mid-call API tools with bearer auth: `get_household_context`, `check_red_flags`, `save_visit_note`.
- `POST /hooks/call-end`: signed saved webhook. It verifies `Sarvam-Signature` and `Sarvam-Timestamp` over the raw body, rejects timestamps older than 5 minutes, is idempotent on `interaction_id`, and writes the visit, summary and follow-up in one transaction.
- Dashboard API: `/api/visits`, `/api/visits/:id`, `/api/follow-ups`.

**Agent configuration (`agent/`)**: the exact files a human enters in the Sarvam console: instruction, greeting, 19 input variables, 10 output variables with extraction prompts, 3 API tool definitions, hook and webhook wiring, 7 knowledge-base docs and a 10-case simulated-call suite in the Sarvam Tests API shape.

**Testing and evidence**:

- **154 backend and agent-config tests pass** locally (`npm test`): hooks, auth, red-flag rules, signature/timestamp/idempotency, malformed extraction, household memory, draft resume, conflicts, follow-up rules, dashboard API and config consistency.
- Every red-flag rule, threshold, follow-up interval and statistic is cited in [SOURCES.md](../SOURCES.md).
- A **console runbook** gives the exact steps to enter the config, rent a number, create an inbound deployment, run the simulated suite and make the first real call.

## Challenges

- **Keeping the LLM out of the safety decision.** Red flags are a deterministic rule table. The agent gets an escalation instruction and script from the tool, not from its own reasoning.
- **Conflicting speech.** A worker can say "yes, fits" early and "no fits" later. We store both, return a read-back question, and mark the summary pending at call end if the conflict was not confirmed.
- **Ambiguous households.** A worker phone can map to more than one household. The backend returns one question with the household names and never picks silently.
- **Dropped calls.** Mid-call notes are already draft visits. On the next call, the draft is surfaced and can be resumed into the new visit.
- **Signed post-call delivery.** The backend verifies HMAC over the raw request bytes. The Sarvam docs state that stored webhook config deliveries are signed, while an inline deployment URL is not [S23][S24]. The runbook positions the stored webhook as the post-call path.
- **Malformed extraction must not lose a call.** Missing or bad fields create a pending summary with a reason code, while the transcript and payload are always kept.

## Accomplishments

- A complete backend for 3 visit flows with 32 sourced red-flag rules, household memory, conflict read-back, draft resume and pending-safe extraction.
- **154/154 local tests pass**.
- A full agent configuration for Sarvam Voice Agents, including **19 input variables**, **10 output variables**, **3 API tools**, **7 cited knowledge-base docs** and a **10-case simulated-call suite**.
- A labelled cost estimate from official Sarvam pricing: a 3-minute visit call is about **₹11.70** in variable cost on pay as you go, or about **₹14.65** loaded with a dedicated number at 20 calls per month (excluding GST, estimate) [S20]; see [cost-model.md](cost-model.md).
- A foolproof console runbook and an honest status page of what is proven and what is not.

## What we learned

- A phone-first flow needs short turns, one question at a time, and clear read-backs.
- Safety rules should be data with sources, not prompt text. Every rule can be traced to NHM/IHCI guidance.
- The failure path matters as much as the happy path. A pending summary with the raw transcript is safer than a lost call or a made-up field.
- Signed webhooks must be checked over the raw body before JSON parsing.
- Code-switching is normal speech, not an edge case. English, Hindi and Bengali must work in the same conversation.

## What is not proven yet (honest status)

- **A real Sarvam phone call has not been made yet.** The console setup is still a human gate. The runbook exists to unblock it.
- **The 10-case simulated suite has not been run on Sarvam yet.** The file is ready; the AI-judge results are pending.
- **Extraction quality on real speech is untested.** The parser and validation are tested; real ASR and LLM output are not.
- **No pilot, no user quotes and no outcome statistics.** We will not invent them.
- **No dashboard UI in this repo.** The dashboard API exists; a UI is future work.

## What's next

1. Follow the [console runbook](sarvam-console-runbook.md) to enter the agent config, create the saved webhook, rent a number, create an inbound deployment, run the 10-case simulated suite and place the first real test call.
2. Record one real, uncut call and check the dashboard section shows the summary and follow-up (see [video-script.md](video-script.md)).
3. Review the simulated grades and transcripts; fix prompt or tool wording where the judge fails.
4. Move to a supervised pilot with ASHA supervisors and a PHC, using fictional data first and then consented data under privacy review. See [pilot-plan.md](pilot-plan.md).

## Built with

- Node.js
- Express.js
- SQLite (`node:sqlite`)
- Sarvam AI
- Sarvam Voice Agents (Samvaad)
- Saaras v4
- sarvam-105b-conversations
- Bulbul
- GitHub

---

## Rubric map (internal checklist, not part of the Devpost body)

| Rubric lens | Where it appears | Evidence / honesty note |
| --- | --- | --- |
| **Impact chain** | Problem → 1.03M ASHAs and 1-per-1,000 norm [S1][S2] → phone-first visit support → 3 flows + referral + follow-up → supervisor summary | Chain is explicit. No outcome impact claimed without a pilot. |
| **Evidence** | Every rule and stat cites [SOURCES.md](../SOURCES.md); 154/154 tests; 10 simulated cases; cost model cites Sarvam pricing [S20] | Local test evidence is real. Real call, simulated run and field results are marked unproven. |
| **Originality** | Frontline worker as the caller, not the patient; Hinglish/Banglish code-switching; household memory; one-question disambiguation and conflict read-back; anti-app, phone-first; deterministic red-flag rules | No comparable-product claim is made. |
| **Execution** | Working backend, SQLite schema, signed webhook, idempotency, pending state, draft resume, complete console runbook, agent config, simulated suite, cost model | Claim "working" only for what local tests prove. Console run and real call are pending. |
| **Safety / responsibility** | Decision support, not a medical device; no diagnosis; no medicine/dose; referral script; source citations; fictional demo data; secrets in env only | Wording is consistent across README, Devpost draft and video script. |

## Pre-submit checklist (human)

- [ ] Re-read [README.md](../README.md) proven/unproven table.
- [ ] Run `npm test` and paste the exact count (currently 154/154).
- [ ] If the real call is done, replace "not yet" wording with the exact evidence date and link.
- [ ] If the simulated suite is done, add the real pass count; do not round up.
- [ ] Keep out any patient data, caller recordings without consent, or fake testimonials.
- [ ] Check every number still matches [SOURCES.md](../SOURCES.md) and [cost-model.md](cost-model.md).
- [ ] Submit only when the user explicitly asks. This draft submits nothing.
