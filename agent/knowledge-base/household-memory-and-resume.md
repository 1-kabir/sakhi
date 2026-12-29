# Household memory, draft resume and conflicts

Source keys refer to `SOURCES.md` at the repo root. This page explains how the backend and the agent work together across calls.

## Second-visit recall (on-start hook)

Before the agent speaks, Sarvam calls `POST /hooks/call-start` with the caller phone number and Interaction ID. The response fills input variables:

- `last_visit_summary` and `last_visit_key_facts`: last completed visit summary, red flags hit, disposition and follow-up date.
- `pending_follow_ups`: pending follow-up due dates and reasons.
- `recall_context`: one paragraph the agent can speak.

The agent opens a second visit with accurate recall: worker name, last visit facts and pending follow-ups. It does not re-ask details already on file. For a deeper lookup during the call, the agent calls `get_household_context` (members, last visit observations, recent visits, pending follow-ups, open draft).

## Ambiguous household: one question, never a guess

If the caller phone maps to more than one household, call-start returns `household_known: no` and a non-empty `disambiguation_question` that lists the household names. The agent asks exactly that one question and waits. It never picks a household silently. `get_household_context` returns the same `disambiguation_question` when the match is ambiguous.

## Dropped call: draft resumable on the next call

1. During a call the agent calls `save_visit_note`. The note is stored as a draft visit keyed by Interaction ID.
2. If the call drops, the draft stays in status `draft`.
3. On the next call, call-start finds the open draft and returns `draft_visit_pending: yes`, `draft_interaction_id`, `draft_notes_summary` and `draft_saved_at`.
4. The agent reads back the draft summary and asks one question: should we continue that draft visit?
5. If the worker agrees, the first `save_visit_note` call of the new call passes `resume_draft_interaction_id` = `draft_interaction_id`. The backend copies the old draft notes into the new call's draft visit and marks the old draft as resumed (`resumed_by`). The new call's call-end completes the resumed visit.
6. `get_household_context` also returns the open draft as `open_draft`.

## Conflicting dictated values: read-back confirmation

If the worker gives a different value for the same observation key in the same draft, `save_visit_note` returns:

- `conflict: true`
- `needs_confirmation: true`
- `conflict_fields`: the keys that conflict
- `confirmation_question`: a read-back question that states the earlier value and the latest value

The agent reads the question back, asks ONE question (which value is correct), waits, then calls `save_visit_note` again with the confirmed observations and `confirm_conflict: true`. If the call ends with an unconfirmed conflict, the call-end backend marks the summary `pending` with issue `conflict_unconfirmed` and keeps the raw transcript. Nothing is silently guessed.

## Structured summary and pending state

Output variables are extracted after the call: `case_type`, `household_id`, `member`, `observations`, `red_flags_hit`, `actions_advised`, `visit_summary`, `disposition`, `follow_up_date`, `conflict_confirmed`. The backend validates them on `POST /hooks/call-end`. If any required field is missing or malformed, the summary is stored as `pending` with a `pending_reason` and the raw transcript and payload are always kept. No follow-up is created for a pending summary.
