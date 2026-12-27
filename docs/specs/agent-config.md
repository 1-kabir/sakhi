# Agent configuration specification

The Sarvam console owns the call loop (Saaras v4 ASR, `sarvam-105b-conversations` LLM, Bulbul TTS, inbound phone number). The repo owns the backend and the `agent/` folder with the exact console inputs.

## Mapping between agent config and backend

| Sarvam console item | Repo file | Backend contract |
| --- | --- | --- |
| Instruction | `agent/instruction.md` | Calls `check_red_flags` before any red-flag statement; calls `save_visit_note` mid-call; never diagnoses or gives a dose; one question at a time; follows English/Hindi/Bengali and Hinglish/Banglish; says the disclaimer. |
| Greeting | `agent/greeting.md` | Uses `@worker_known`, `@worker_name`, `@last_visit_summary`, `@pending_follow_ups` from the on-start hook. Contains the disclaimer. |
| Input variables (13) | `agent/variables.input.json` | Field names equal the JSON keys of `POST /hooks/call-start`. Defaults match the safe fallback values. |
| Output variables (7) | `agent/variables.output.json` | Field names read by the call-end extraction parser: `case_type`, `household_id`, `observations`, `red_flags_hit`, `visit_summary`, `disposition`, `follow_up_date`. Types are String or Enum as required by the Sarvam variables docs. |
| Tool `get_household_context` | `agent/tools/get_household_context.json` | `POST /tools/get_household_context`, bearer `SAKHI_TOOL_TOKEN`, max wait 6s, graceful `speak` on failure. |
| Tool `check_red_flags` | `agent/tools/check_red_flags.json` | `POST /tools/check_red_flags`, bearer, deterministic rule table. |
| Tool `save_visit_note` | `agent/tools/save_visit_note.json` | `POST /tools/save_visit_note`, bearer, draft visit keyed by Interaction ID. |
| On-start hook | `agent/hooks.json` (`on_start`) | `POST /hooks/call-start`, response fields mapped 1:1 to input variables. |
| On-end hook + saved webhook | `agent/hooks.json` (`on_end`, `saved_webhook`) | `POST /hooks/call-end`, HMAC over raw body, timestamp within 5 minutes, idempotent on `interaction_id`. |
| Knowledge base (4 docs) | `agent/knowledge-base/*.md` | Sources cited with `[S#]` keys from `SOURCES.md`. Rule IDs match `src/redflags/rules.json`. |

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

`agent/tests/test-cases.md` lists 12 manual checks for the Sarvam console test agent, covering known/unknown callers, English/Hindi/Bengali/Hinglish, red flags in all 3 flows, refusal to give medicine, dropped call (draft), signed call-end, and duplicate delivery. These are manual because the backend tests cannot call the real Sarvam platform.
