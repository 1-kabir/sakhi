# Data model (SQLite)

Created automatically on start by `src/db.js` (`CREATE TABLE IF NOT EXISTS`). Uses the built-in `node:sqlite` module (Node.js 22.9+). No ORM.

## households

| Column | Type | Notes |
| --- | --- | --- |
| id | TEXT PK | e.g. `hh-demo-pregnancy` |
| name | TEXT NOT NULL | display name; demo households start with `[DEMO]` |
| address | TEXT | free text |
| phone | TEXT | household contact phone, E.164 |
| worker_phone | TEXT | ASHA worker phone, E.164; used to identify the caller on call-start and tools |
| worker_name | TEXT | ASHA worker name |
| case_type | TEXT | main flow: `pregnancy`, `child_fever`, `bp_followup` |
| is_demo | INTEGER NOT NULL DEFAULT 0 | 1 for seeded demo data |
| notes | TEXT | free text |
| created_at | TEXT NOT NULL DEFAULT datetime('now') | |

## members

| Column | Type | Notes |
| --- | --- | --- |
| id | TEXT PK | |
| household_id | TEXT NOT NULL REFERENCES households(id) | |
| name | TEXT NOT NULL | |
| relation | TEXT | self, child, mother, ... |
| age_years | REAL | |
| sex | TEXT | |
| is_pregnant | INTEGER NOT NULL DEFAULT 0 | |
| notes | TEXT | |
| created_at | TEXT NOT NULL DEFAULT datetime('now') | |

## visits

One row per call interaction (unique `interaction_id`).

| Column | Type | Notes |
| --- | --- | --- |
| id | INTEGER PK AUTOINCREMENT | |
| interaction_id | TEXT NOT NULL UNIQUE | Sarvam Interaction ID. Drafts created without an ID get `draft-<ms>-<rand>`. |
| household_id | TEXT REFERENCES households(id) | nullable (unknown caller) |
| worker_phone, worker_name | TEXT | caller worker, from household match |
| user_phone_number, agent_phone_number | TEXT | E.164, normalized |
| case_type | TEXT | resolved flow or raw extracted value |
| status | TEXT NOT NULL CHECK IN ('draft','completed') | `draft` from save_visit_note; `completed` after call-end or seed |
| source | TEXT NOT NULL CHECK IN ('webhook','tool_draft','seed') | |
| duration_seconds | REAL | from payload `duration` |
| started_at, ended_at | TEXT | ISO 8601 from payload `start_datetime` / `end_datetime`; fallback start = processing time |
| raw_transcript | TEXT | JSON array of turns (`role`, `en_text`, optional `indic_text`). Always kept when the webhook payload has an array transcript. |
| raw_payload | TEXT | full webhook JSON payload, always kept |
| draft_notes | TEXT | JSON: `{ notes: [{ text, observations, call_length, saved_at }], observations, call_transcript, call_length, last_saved_at, conflicts: [{ fields: [{ field, previous, latest }], resolved, saved_at, resolved_at? }], resumed_from?, resumed_by?, resumed_at? }` |
| created_at, updated_at | TEXT | |

## summaries

One row per visit (UNIQUE `visit_id`).

| Column | Type | Notes |
| --- | --- | --- |
| id | INTEGER PK AUTOINCREMENT | |
| visit_id | INTEGER NOT NULL UNIQUE REFERENCES visits(id) | |
| household_id | TEXT REFERENCES households(id) | |
| case_type | TEXT | flow key or raw value |
| summary_text | TEXT | nullable when extraction is pending |
| observations | TEXT | JSON object, nullable |
| red_flags_hit | TEXT NOT NULL DEFAULT '[]' | JSON array of rule IDs (deterministic check union valid agent-reported IDs) |
| disposition | TEXT | `referred_phc`, `follow_up_scheduled`, `visit_completed`, `no_visit`, or null |
| follow_up_date | TEXT | `YYYY-MM-DD` or null |
| member_name | TEXT | name of the person examined (Batch 2, nullable) |
| actions_advised | TEXT | short list of advised actions, semicolon separated (Batch 2, nullable) |
| status | TEXT NOT NULL CHECK IN ('final','pending') | `pending` when extraction has any issue |
| pending_reason | TEXT | semicolon-separated issue codes, e.g. `observations_malformed; disposition_missing` |
| created_at, updated_at | TEXT | |

## follow_ups

| Column | Type | Notes |
| --- | --- | --- |
| id | INTEGER PK AUTOINCREMENT | |
| household_id | TEXT REFERENCES households(id) | nullable if caller unknown |
| visit_id | INTEGER REFERENCES visits(id) | |
| due_date | TEXT NOT NULL | `YYYY-MM-DD` |
| reason | TEXT | summary text or `<flow> follow-up` |
| status | TEXT NOT NULL DEFAULT 'pending' CHECK IN ('pending','done') | |
| created_at | TEXT NOT NULL DEFAULT datetime('now') | |

A follow-up is created only when the summary is `final` and `follow_up_date` is valid. Pending summaries do not create follow-ups.

## Draft visit lifecycle (Batch 2)

- `draft` visit created by `save_visit_note`; completed in place by `call-end` for the same `interaction_id`.
- Conflicting observations in the same draft add an entry to `draft_notes.conflicts` with `resolved: false`. `call-end` adds issue `conflict_unconfirmed` and stores a `pending` summary unless the agent sends `conflict_confirmed` yes/true.
- Resume after a dropped call: `save_visit_note` with `resume_draft_interaction_id` copies the old draft into a new visit for the current call (new row has `draft_notes.resumed_from`), and the old draft gets `draft_notes.resumed_by` so call-start no longer surfaces it.
- Existing SQLite files get the two new `summaries` columns through `ensureColumn` (`ALTER TABLE ... ADD COLUMN`) on open.

## Indexes

`idx_visits_household(household_id)`, `idx_visits_started(started_at)`, `idx_summaries_household(household_id)`, `idx_followups_due(due_date, status)`.

## Seed data

`src/seed.js` inserts with `INSERT OR IGNORE` using fixed IDs, so restarting does not duplicate rows:

- `hh-demo-pregnancy` (worker `+919900000001`, worker name "Meera (demo ASHA)")
- `hh-demo-child-fever` (worker `+919900000002`, worker name "Farida (demo ASHA)")
- `hh-demo-bp` (worker `+919900000003`, worker name "Anjali (demo ASHA)")

Each has one member (or two for the child household), one completed visit today (`seed-visit-*`, `source = 'seed'`), one final summary and one pending follow-up. The BP demo visit is red-flag flagged (`bp_systolic_140`, `bp_diastolic_90`), its follow-up is 2 days overdue, the child fever follow-up is due today, and the pregnancy follow-up is due in 3 days. All values are fictional and labelled `[DEMO]`.

## Transaction and failure rules for call-end

`recordCallEnd` runs in a single `BEGIN IMMEDIATE ... COMMIT` transaction; on any error it rolls back and the route returns HTTP 500 `storage_error`, so Sarvam can retry. A payload without `interaction_id` cannot be keyed or deduplicated and returns HTTP 400 before any write.
