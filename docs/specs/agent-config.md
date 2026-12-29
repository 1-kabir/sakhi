# Agent configuration specification (Batch 2)

Batch 2 additions: instruction covers the 3 flow checklists, second-visit recall, draft resume, one disambiguation question and conflict read-back. Input variables: 19 (Batch 1's 13 plus `last_visit_key_facts`, `disambiguation_question`, `draft_visit_pending`, `draft_interaction_id`, `draft_notes_summary`, `draft_saved_at`). Output variables: 10 (Batch 1's 7 plus `member`, `actions_advised`, `conflict_confirmed`). Knowledge base: 7 docs (3 flow docs, role/guardrails, flow-checklists, follow-up-intervals, household-memory-and-resume). Simulated-call test suite: `agent/tests/test-suite.json` in the Sarvam Tests API shape (suite `name`, `variables`, `global_guardrails`, `test_cases` with `name`, `category`, `user_scenario`, `expected_behaviors` [{ `name`, `description` }], `variable_overrides`, `max_turns`). Flow data: `src/flows/flows.json` (checklists, escalation scripts, follow-up rules, all cited in SOURCES.md).

The Sarvam console owns the call loop (Saaras v4 ASR, `sarvam-105b-conversations` LLM, Bulbul TTS, inbound phone number). The repo owns the backend and the `agent/` folder with the exact console inputs.

## Mapping between agent config and backend

| Sarvam console item | Repo file | Backend contract |
| --- | --- | --- |
| Instruction | `agent/instruction.md` | Calls `check_red_flags` before any red-flag statement; calls `save_visit_note` mid-call; never diagnoses or gives a dose; one question at a time; follows English/Hindi/Bengali and Hinglish/Banglish; says the disclaimer. |
| Greeting | `agent/greeting.md` | Uses `@worker_known`, `@worker_name`, `@last_visit_summary`, `@pending_follow_ups` from the on-start hook. Contains the disclaimer. |
| Input variables (19) | `agent/variables.input.json` | Field names equal the JSON keys of `POST /hooks/call-start`. Defaults match the safe fallback values. |
| Output variables (10) | `agent/variables.output.json` | Field names read by the call-end extraction parser: `case_type`, `household_id`, `member`, `observations`, `red_flags_hit`, `actions_advised`, `visit_summary`, `disposition`, `follow_up_date`, `conflict_confirmed`. Types are String or Enum as required by the Sarvam variables docs. |
| Tool `get_household_context` | `agent/tools/get_household_context.json` | `POST /tools/get_household_context`, bearer `SAKHI_TOOL_TOKEN`, max wait 6s, graceful `speak` on failure. |
| Tool `check_red_flags` | `agent/tools/check_red_flags.json` | `POST /tools/check_red_flags`, bearer, deterministic rule table. |
| Tool `save_visit_note` | `agent/tools/save_visit_note.json` | `POST /tools/save_visit_note`, bearer, draft visit keyed by Interaction ID. |
| On-start hook | `agent/hooks.json` (`on_start`) | `POST /hooks/call-start`, response fields mapped 1:1 to input variables. |
| On-end hook + saved webhook | `agent/hooks.json` (`on_end`, `saved_webhook`) | `POST /hooks/call-end`, HMAC over raw body, timestamp within 5 minutes, idempotent on `interaction_id`. |
| Knowledge base (7 docs) | `agent/knowledge-base/*.md` | Sources cited with `[S#]` keys from `SOURCES.md`. Rule IDs match `src/redflags/rules.json`; checklists and follow-up rules match `src/flows/flows.json`. |
| Flow data | `src/flows/flows.json` | Deterministic checklists (question + observation key), escalation scripts (refer to PHC now/today + what to tell family), follow-up interval rules. Returned by `check_red_flags` as `escalation_script` and `follow_up_rule`. |

## Call-context fields accepted by all 3 tools

From the Sarvam API tool docs, the four call-context variables are mapped in the tool Body in the console:

| Console variable | Request body field |
| --- | --- |
| User Identifier | `user_identifier` |
| Call Transcript | `call_transcript` |
| Interaction ID | `interaction_id` |
| Call Length | `call_length` |

`/hooks/call-start` accepts the caller phone as `user_phone_number`, `caller_phone_number`, `phone`, `User Identifier`, `user_identifier` or `from`.

## Tool auth

Sarvam API tools use Auth type **bearer token** with the credential stored as a Sarvam Secret named `SAKHI_TOOL_TOKEN`. The secret is entered through the console's masked input and never written in the tool definition in the repo. The backend compares it to the env var `SAKHI_TOOL_TOKEN` in constant time.

## On-end hook vs saved webhook

The Sarvam docs state that saved webhooks are always signed (`Sarvam-Signature`, `Sarvam-Timestamp`), while on-end API hooks do not document signing. `/hooks/call-end` always requires a valid signature. Therefore the recommended post-call delivery path is the **saved webhook** (Settings -> Webhooks). If an on-end hook can send the same signature headers, it can use the same endpoint. This is documented in `agent/README.md` and `agent/hooks.json`.

## Languages

Batch 1 supports English (`en-IN`), Hindi (`hi-IN`) and Bengali (`bn-IN`). The instruction tells the agent to follow the caller's language and Hinglish/Banglish code-switching, and to fall back to simple Hindi or English for any other language.

## Guardrails encoded

- Guidance only, never diagnosis. Never a medicine name or dose.
- A red flag from `check_red_flags` always means refer to PHC. Escalation wording comes from the tool (`escalation_instruction`), not from the LLM.
- One question at a time.
- Disclaimer ("This is guidance only, not a medical diagnosis") in the greeting and at least once later.
- No invented numbers, dates or readings; ask again if unclear.
- No cross-household data disclosure.
- Tool failure: say it could not be checked, do not pretend it succeeded, retry once.

## Manual console test cases

`agent/tests/test-suite.json` is the simulated-call test suite for the Sarvam Tests API (`POST /api/evals/v1/{org_id}/{workspace_id}/test-suites`, per the Sarvam Tests docs). It has 10 test cases: happy path and red flag for each of the 3 flows, second-visit recall, dropped-call draft resume, ambiguous household one question, and conflicting dictated values read-back. Each case has a `user_scenario` (one intent) and yes/no expected behaviours with a `name` and `description` for the AI judge, plus suite-level `global_guardrails`. `agent/tests/test-cases.md` keeps the manual console checklist (including English/Hindi/Bengali/Hinglish checks) and maps it to the suite cases. These are simulated/manual checks; the backend tests cannot call the real Sarvam platform.
