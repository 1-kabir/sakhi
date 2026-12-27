# API specification (Batch 2)

Batch 2 adds fields; every Batch 1 field and status code is unchanged. New call-start fields: `last_visit_key_facts`, `disambiguation_question`, `draft_visit_pending`, `draft_interaction_id`, `draft_notes_summary`, `draft_saved_at`. New tool fields: `resume_draft_interaction_id`, `confirm_conflict` on `save_visit_note`; `open_draft` and `disambiguation_question` on `get_household_context`; `escalation_script`, `follow_up_rule`, `sources` on `check_red_flags`. New call-end output variables: `member`, `actions_advised`, `conflict_confirmed`. New pending issue: `conflict_unconfirmed`.

All endpoints return JSON. Base URL is the backend origin. Health rules come from `src/redflags/rules.json`; sources are in `SOURCES.md`.

## 1. POST /hooks/call-start

Sarvam on-start hook, fired before the agent speaks. No auth (the endpoint only reads data for the caller's own phone number and never writes).

Request body (tolerant; unknown fields are ignored):

```json
{ "user_phone_number": "+919900000001", "interaction_id": "20261227/abc-123", "agent_phone_number": "+918000000000" }
```

Accepted phone field names: `user_phone_number`, `caller_phone_number`, `phone`, `User Identifier`, `user_identifier`, `from`. Optional `household_id` hint.

Response: always HTTP 200. Every field maps to an input variable in `agent/variables.input.json`.

```json
{
  "worker_known": "yes",
  "worker_name": "Meera (demo ASHA)",
  "worker_phone": "+919900000001",
  "worker_household_count": "1",
  "household_known": "yes",
  "household_id": "hh-demo-pregnancy",
  "household_name": "[DEMO] Sunita Devi household (pregnancy)",
  "household_case_type": "pregnancy",
  "household_address": "[DEMO] House 1, Demo Village, Demo District",
  "last_visit_date": "2026-12-27T08:30:00.000Z",
  "last_visit_summary": "[DEMO] ANC visit ...",
  "pending_follow_ups": "2026-12-30: [DEMO] ANC visit ...",
  "last_visit_key_facts": "2026-12-27: [DEMO] ANC visit ... | Red flags: none | Disposition: follow_up_scheduled | Follow-up: 2026-12-30",
  "disambiguation_question": "",
  "draft_visit_pending": "no",
  "draft_interaction_id": "",
  "draft_notes_summary": "",
  "draft_saved_at": "",
  "recall_context": "Meera (demo ASHA) is a registered ASHA worker. Household on file: ..."
}
```

- Second visit: `last_visit_summary`, `last_visit_key_facts` and `pending_follow_ups` carry prior visit facts and pending follow-ups for a seeded household.
- Ambiguous worker phone (more than one household and no `household_id`): `household_known: "no"`, `household_id: ""` and a non-empty `disambiguation_question` listing the household names. The backend never picks one silently.
- Dropped call: when an open draft visit exists for the household or worker phone (not the current interaction), `draft_visit_pending: "yes"`, with `draft_interaction_id`, `draft_notes_summary`, `draft_saved_at`; `recall_context` asks one resume question.
- `household_known` is `no` and `disambiguation_question` is empty for an unknown caller.

- Unknown caller: `worker_known: "no"`, `household_known: "no"`, empty strings, `pending_follow_ups: "none"`, `recall_context` asks the agent to greet and collect details. HTTP 200.
- Unknown caller on an internal error: HTTP 200 with the same default shape.

## 2. API tools (bearer auth)

Header: `Authorization: Bearer <SAKHI_TOOL_TOKEN>`. Missing or wrong token: HTTP 401 `{ "ok": false, "error": "unauthorized", "speak": "..." }`.

Tool failures are graceful: HTTP 200 with `{ "ok": false, "error": "...", "speak": "..." }`, where `speak` is a short sentence the agent can say. Documented `max_wait_seconds` in the agent config is 6.

All three tools accept the Sarvam call-context fields: `interaction_id` (Interaction ID), `user_identifier` (User Identifier, the caller phone number), `call_transcript` (Call Transcript), `call_length` (Call Length).

### 2.1 POST /tools/get_household_context

Request: `{ "household_id": "hh-demo-pregnancy", "user_identifier": "+919900000001", "household_name": "", "interaction_id": "...", "call_transcript": [], "call_length": 12 }`

Lookup order: `household_id` -> `household_phone` / `phone` / `user_identifier` (household contact phone, else ASHA worker phone when it maps to exactly one household) -> `household_name` exact (case-insensitive).

Response (found):

```json
{
  "ok": true,
  "found": true,
  "household": { "id": "hh-demo-pregnancy", "name": "...", "address": "...", "phone": "...", "worker_phone": "...", "worker_name": "...", "case_type": "pregnancy", "is_demo": true, "notes": "..." },
  "members": [{ "id": "...", "name": "...", "relation": "self", "age_years": 26, "sex": "female", "is_pregnant": 1, "notes": "..." }],
  "last_visit": { "id": 1, "interaction_id": "...", "case_type": "pregnancy", "started_at": "...", "summary_text": "...", "observations": {}, "red_flags_hit": [], "disposition": "follow_up_scheduled", "follow_up_date": "2026-12-30", "summary_status": "final", "pending_reason": null },
  "last_visit_summary": "...",
  "pending_follow_ups": [{ "id": 1, "due_date": "2026-12-30", "reason": "...", "status": "pending", "overdue": false }],
  "recent_visits": [],
  "speak": "Household ... Members: ... Last visit: ... Pending follow-ups: ..."
}
```

Found response also includes `last_visit_key_facts` and `open_draft` (`{ interaction_id, saved_at, notes_count, notes_summary, observations, unresolved_conflicts }` or `null`).

Not found: `{ "ok": true, "found": false, "needs_household": true, "ambiguous_households": [], "disambiguation_question": "", "speak": "..." }`. When a worker phone maps to more than one household, `ambiguous_households` lists their IDs, `disambiguation_question` is one question listing the household names, and `speak` equals it.

### 2.2 POST /tools/check_red_flags

Deterministic check on the fixed rule table (`src/redflags/rules.json`, version `2026-12-27`). No LLM is used. It never diagnoses and never gives a medicine or dose.

Request:

```json
{
  "case_type": "pregnancy",
  "observations": { "convulsions": true, "vaginal_bleeding": false, "bp_systolic": 142, "bp_diastolic": 92 },
  "interaction_id": "...", "user_identifier": "...", "call_transcript": [], "call_length": 40
}
```

- `case_type`: `pregnancy` | `child_fever` | `bp_followup`. Aliases accepted: `anc`, `prenatal`, `maternal`; `child`, `fever`, `paediatric`; `bp`, `blood_pressure`, `hypertension`.
- `observations`: JSON object. Booleans also accepted as `"yes"/"no"`, `"true"/"false"`, `"haan"/"nahi"`. Numeric strings are converted to numbers.
- `observations` can be sent as a JSON string (`observations_json` is also accepted).

Response when a rule fires:

```json
{
  "ok": true,
  "flow": "pregnancy",
  "flow_label": "Pregnancy danger signs (ANC / postnatal)",
  "red_flag": true,
  "severity": "urgent",
  "red_flags_hit": [{ "id": "preg_convulsions", "label": "Fits or convulsions", "severity": "urgent", "field": "convulsions", "value": true }],
  "checks_skipped": [],
  "ignored_fields": [],
  "escalation_instruction": "RED FLAG: Fits or convulsions. Refer to PHC now. Help the family arrange transport (108/102) if needed. Do not give any medicine or dose. Guidance only, not a diagnosis.",
  "speak": "Red flag found: Fits or convulsions. Tell the worker to refer the patient to PHC now ...",
  "disclaimer": "Guidance only for trained health workers. Not a diagnosis. Never give medicine names or doses.",
  "rules_version": "2026-12-27"
}
```

- `severity: "urgent"` -> `Refer to PHC now`; `severity: "refer"` -> `Refer to PHC today`.
- New Batch 2 fields on the result: each hit in `red_flags_hit` has `sources` (SOURCES.md keys); `escalation_script` (`{ refer_to_phc, what_to_tell_family, sources }`, null when clear) from `src/flows/flows.json`; `follow_up_rule` (`{ rule_id, interval_days, due, due_date, interval_text, severity, sources }`); top-level `sources` (unique source keys for the result).
- Clear: `red_flag: false`, `severity: "none"`, `red_flags_hit: []`, escalation starts with `No red flag found in the reported signs.`
- Unknown flow: `ok: false, error: "unknown_flow", red_flag: null`, with `speak`.
- No observations / no recognised fields: `ok: false, error: "no_observations"` or `"no_recognised_observations"`, `red_flag: null`. It never returns a false "clear".
- Missing age for child fever: the fast-breathing rules appear in `checks_skipped` (ask the age and call again).

Observation keys by flow:

| Flow | Keys |
| --- | --- |
| pregnancy | `convulsions`, `vaginal_bleeding`, `severe_headache_blurred_vision`, `swelling_face_hands`, `reduced_fetal_movement`, `leaking_before_term`, `severe_abdominal_pain`, `difficulty_breathing`, `high_fever` (bool); `bp_systolic`, `bp_diastolic` (number) |
| child_fever | `age_months` (number), `convulsions`, `not_able_to_drink`, `vomits_everything`, `lethargic_unconscious`, `chest_indrawing`, `stridor`, `difficulty_breathing` (bool), `resp_rate` (number, breaths/min), `fever_days` (number) |
| bp_followup | `bp_systolic`, `bp_diastolic` (number), `severe_headache`, `blurred_vision`, `chest_pain`, `breathlessness`, `convulsions`, `weakness_numbness` (bool) |

Rule thresholds:

| Flow | Rule | Trigger |
| --- | --- | --- |
| pregnancy | preg_convulsions, preg_vaginal_bleeding, preg_severe_headache_blurred_vision, preg_swelling_face_hands, preg_reduced_fetal_movement, preg_leaking_before_term, preg_severe_abdominal_pain, preg_difficulty_breathing | true -> urgent |
| pregnancy | preg_high_fever | true -> refer |
| pregnancy | preg_bp_systolic / preg_bp_diastolic | >= 140 / >= 90 -> refer |
| child_fever | child_convulsions, child_not_able_to_drink, child_vomits_everything, child_lethargic_unconscious, child_chest_indrawing, child_stridor, child_difficulty_breathing | true -> urgent |
| child_fever | child_fast_breathing_under_2m / _2_to_12m / _12_to_60m | resp_rate >= 60 (age < 2m) / >= 50 (2 <= age < 12m) / >= 40 (12 <= age <= 59m) -> urgent |
| child_fever | child_fever_over_7_days | fever_days > 7 -> refer |
| bp_followup | bp_systolic_160 / bp_diastolic_100 | >= 160 / >= 100 -> urgent |
| bp_followup | bp_systolic_140 / bp_diastolic_90 | >= 140 (and <160) / >= 90 (and <100) -> refer |
| bp_followup | bp_severe_headache, bp_blurred_vision, bp_chest_pain, bp_breathlessness, bp_convulsions, bp_weakness_numbness | true -> urgent |

### 2.3 POST /tools/save_visit_note

Request:

```json
{
  "interaction_id": "20261227/abc-123",
  "user_identifier": "+919900000001",
  "household_id": "hh-demo-pregnancy",
  "case_type": "pregnancy",
  "notes": "Sunita, 28 weeks. No bleeding, no fits, no swelling.",
  "observations": { "convulsions": false, "vaginal_bleeding": false },
  "call_transcript": [],
  "call_length": 75
}
```

New optional request fields: `resume_draft_interaction_id` (resume a dropped-call draft: copies its notes/observations into this call's visit and marks the old draft `resumed_by`), `confirm_conflict` (boolean: worker confirmed the read-back value; resolves open conflicts and keeps the latest observations).

Conflict handling: if a new observation value differs from the same key already saved in the draft, the response has `conflict: true`, `needs_confirmation: true`, `conflict_fields`, `conflict_details` (`[{ field, previous, latest }]`) and `confirmation_question` (read-back text). The unresolved conflict is stored in `draft_notes.conflicts`. Calling again with `confirm_conflict: true` resolves it (`conflict_resolved: true`, `unresolved_conflict_fields: []`).

Resume response: includes `resumed_from` (old draft interaction id, or null).

Effect: creates a `visits` row with `status = 'draft'`, `source = 'tool_draft'` for the `interaction_id` (or appends a note to the existing draft). Repeated calls with the same `interaction_id` append to `draft_notes.notes`. If the visit is already `completed`, the note is appended to `draft_notes` but the status and summary stay unchanged. If `interaction_id` is missing, a `draft-...` ID is generated and returned.

Response: `{ "ok": true, "draft": true, "visit_id": 4, "interaction_id": "...", "household_id": "hh-demo-pregnancy", "case_type": "pregnancy", "visit_status": "draft", "notes_saved": 1, "generated_interaction_id": false, "speak": "..." }`.

Empty note (no interaction_id, no phone, no notes): `{ "ok": false, "error": "empty_note", "speak": "..." }`.

## 3. POST /hooks/call-end

On-end hook and post-call webhook (same endpoint). Required headers from Sarvam saved webhooks:

- `Sarvam-Signature: sha256=<hex>` where hex = HMAC-SHA256(secret, `"<Sarvam-Timestamp>.<raw body>"`) and the secret is the full saved webhook secret, including the `whsec_` prefix.
- `Sarvam-Timestamp`: unix seconds or milliseconds (ISO 8601 date also accepted). Rejected if more than 300 seconds away from server time (past or future).

Verification is done over the raw request bytes before JSON parsing, with a constant-time compare. Failures:

| Condition | Status | Body |
| --- | --- | --- |
| missing signature | 401 | `{ "ok": false, "error": "missing_signature" }` |
| missing timestamp | 401 | `{ "ok": false, "error": "missing_timestamp" }` |
| bad timestamp format | 401 | `{ "ok": false, "error": "bad_timestamp" }` |
| timestamp older or newer than 5 minutes | 401 | `{ "ok": false, "error": "stale_timestamp" }` |
| bad signature format / mismatch / modified body / wrong secret | 401 | `{ "ok": false, "error": "bad_signature_format" }` or `"signature_mismatch"` |
| valid signature, invalid JSON | 400 | `{ "ok": false, "error": "invalid_json" }` |
| valid signature, missing `interaction_id` | 400 | `{ "ok": false, "error": "missing_interaction_id" }` |
| storage failure | 500 | `{ "ok": false, "error": "storage_error" }` (Sarvam may retry) |

Payload (Sarvam Deployments webhook payload): `app_id`, `app_version`, `deployment_id`, `interaction_id`, `user_phone_number`, `agent_phone_number`, `duration`, `final_agent_variables`, `output_agent_variables`, `start_datetime`, `end_datetime`, `interaction_transcript` (turns with `role`, `en_text`, optional `indic_text`), `metadata`.

Processing:

1. Idempotency: if a `completed` visit already exists for `interaction_id`, return HTTP 200 `{ "ok": true, "duplicate": true, "visit_id": ..., "interaction_id": "...", "summary_status": "..." }` and change nothing.
2. If a `draft` visit exists for the same `interaction_id` (from `save_visit_note`), it is completed in place; `draft_notes` are kept.
3. `final_agent_variables` and `output_agent_variables` are merged (non-empty values win; later source overrides earlier).
4. Extraction is validated:
   - `case_type`: required, one of `pregnancy`, `child_fever`, `bp_followup` (aliases accepted).
   - `observations`: required, object or JSON object string, at least one recognised key for the flow.
   - `disposition`: required, one of `referred_phc`, `follow_up_scheduled`, `visit_completed`, `no_visit`.
   - `follow_up_date`: required, valid `YYYY-MM-DD`.
   - `visit_summary`: required, non-empty.
   - `interaction_transcript`: must be an array.
   - `red_flags_hit`: optional (comma string, JSON array, or `none`). Valid rule IDs for the flow are unioned with the deterministic result from `check_red_flags` on the observations; unknown IDs are dropped.
   - Batch 2 optional fields: `member` (string, stored as `member_name`), `actions_advised` (string or string array, stored as text), `conflict_confirmed` (yes/no or boolean). Malformed `member` -> `member_invalid`; malformed `actions_advised` -> `actions_advised_malformed`. If the existing draft for this interaction has an unresolved dictated conflict and `conflict_confirmed` is not yes/true -> `conflict_unconfirmed`. All three make the summary pending.
5. If any check fails: visit is stored (`status = 'completed'`), `raw_transcript` and `raw_payload` are stored, summary row is written with `status = 'pending'` and `pending_reason` listing the issue codes (for example `case_type_invalid; observations_malformed; disposition_invalid`), partial valid fields are kept, and no follow-up is created.
6. If all checks pass: summary `status = 'final'`, `red_flags_hit` stored, and one `follow_ups` row is created when `follow_up_date` is present.
7. Household link: `household_id` from variables if it exists in the DB, else resolved from `user_phone_number` (household contact phone, or worker phone mapped to exactly one household), else `null`. The call record is stored either way.

Success response:

```json
{
  "ok": true,
  "status": 200,
  "duplicate": false,
  "visit_id": 5,
  "interaction_id": "20261227/abc-123",
  "household_id": "hh-demo-pregnancy",
  "summary_status": "final",
  "pending_reason": null,
  "issues": [],
  "red_flags_hit": [],
  "follow_up_id": 4,
  "member_name": "Sunita Devi",
  "actions_advised": "Next ANC visit to be confirmed",
  "follow_up_rule": { "rule_id": "pregnancy_clear_next_anc", "interval_days": null, "due": "worker_confirmed", "due_date": null, "interval_text": "...", "severity": "none", "sources": ["S3"] }
}
```

`follow_up_rule` is the deterministic rule from `src/flows/flows.json` for the flow and red-flag outcome. The follow-up row is created when the summary is `final` and `follow_up_date` is valid. The dashboard API returns it from `/api/follow-ups`.

## 4. Dashboard API (no frontend in this batch)

Optional bearer auth: if `DASHBOARD_TOKEN` is set, requests need `Authorization: Bearer <DASHBOARD_TOKEN>` (401 otherwise). If it is not set, `/api/*` is open (local dev only).

### GET /api/visits?date=today|YYYY-MM-DD&red_flag=true&include_drafts=true

Default `date=today` (UTC date of the server clock). Returns visits whose `started_at` (or `created_at` when `started_at` is null) falls on that date. Completed visits only, unless `include_drafts=true`.

```json
{
  "ok": true,
  "date": "2026-12-27",
  "count": 1,
  "visits": [{
    "id": 3, "interaction_id": "seed-visit-bp-1", "household_id": "hh-demo-bp",
    "household_name": "[DEMO] Ramesh household (BP follow-up)", "household_is_demo": true,
    "worker_name": "Anjali (demo ASHA)", "worker_phone": "+919900000003",
    "case_type": "bp_followup", "visit_status": "completed", "source": "seed",
    "duration_seconds": 115, "started_at": "2026-12-27T08:30:00.000Z", "ended_at": "2026-12-27T08:32:30.000Z",
    "created_at": "...", "summary_status": "final", "summary_text": "...",
    "red_flag": true, "red_flags_hit": ["bp_systolic_140", "bp_diastolic_90"],
    "disposition": "referred_phc", "follow_up_date": "2026-12-25", "pending_reason": null
  }]
}
```

`red_flag=true` filters to visits with at least one red flag hit. Invalid date -> 400 `invalid_date`.

### GET /api/visits/:id

404 `visit_not_found` when missing. Returns:

- `visit`: visit row + `red_flag`, parsed `draft_notes`, parsed `raw_payload`.
- `summary`: `{ id, status, summary_text, observations, red_flags_hit, disposition, follow_up_date, pending_reason, created_at }` or `null`.
- `transcript`: parsed array of turns (empty array if none stored).
- `household`, `members`: household row and member rows, or `null`/`[]`.
- `history`: other completed visits of the same household, newest first, with their summaries.
- `follow_ups`: all follow-ups for the household.

### GET /api/follow-ups?due=today|YYYY-MM-DD&include_done=true

Default `due=today`: returns `status = 'pending'` follow-ups with `due_date <= due` (due today and overdue), sorted by `due_date`, including household name, visit link and `due_state` (`due` if due_date == today, `overdue` if earlier, `done` if status is done). Invalid date -> 400 `invalid_date`.

## 5. GET /health

`{ "ok": true, "service": "sakhi-backend", "time": "<ISO>" }`.
