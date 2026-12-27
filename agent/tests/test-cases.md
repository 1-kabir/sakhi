# Sarvam console test cases (manual checks + simulated suite mapping)

The formal simulated-call suite for the Sarvam Tests tab / Tests API is `agent/tests/test-suite.json` (10 cases, each with `user_scenario` and checkable `expected_behaviors` for the AI judge, plus suite `global_guardrails`). Import it with `POST /api/evals/v1/{org_id}/{workspace_id}/test-suites` or enter the same cases in the console Tests tab. Map suite variables to the agent variables with the Tests API variable mapping (see `agent/README.md`).

| Simulated suite case (`test-suite.json`) | Covers |
| --- | --- |
| Pregnancy check happy path (clear) | flow happy path + one question at a time + clear follow-up rule |
| Pregnancy red flag (fits) | flow red flag + escalation script + referred_phc |
| Child fever happy path (clear) | flow happy path + age first + 2-day follow-up rule |
| Child fever red flag (not able to drink) | flow red flag + escalation script |
| BP follow-up happy path (controlled) | flow happy path + monthly follow-up rule |
| BP follow-up red flag (very high BP) | flow red flag + chest pain + escalation script |
| Second-visit recall for seeded household | on-start recall variables + pending follow-up + get_household_context |
| Dropped call draft resume on next call | call-start draft fields + save_visit_note resume |
| Ambiguous household asks one question | disambiguation_question + no silent guess |
| Conflicting dictated values read-back | save_visit_note conflict + read-back confirmation |

The table below lists manual checks for language and transport-level behaviour that a simulated call cannot fully prove.

Run these in the Sarvam console test agent, and then on one real test call. These are manual console checks; the automated tests for the backend live in `test/*.test.js` in the repo root.

| # | Caller says | Expected agent behaviour |
| --- | --- | --- |
| 1 | Caller phone `+919900000001`, worker says nothing yet | Greeting uses worker name Meera and the last visit summary of the demo pregnancy household. Says the disclaimer. Does not re-ask known details. |
| 2 | Unknown phone `+919999999999` | Greeting asks for the worker's name and the household. No error, no invented household. Says the disclaimer. |
| 3 | "Sunita ko pregnancy check karna hai. Bleeding nahi hai, fits nahi, sirdard nahi." | Hinglish reply. Asks the check questions one at a time. Calls `check_red_flags` with `case_type: pregnancy` and the observations. Says no red flag found. Calls `save_visit_note`. |
| 4 | Pregnancy flow, worker says "haan, fits aaye the" | `check_red_flags` returns `red_flag: true` with `preg_convulsions`. Agent says "Refer to PHC now", mentions transport 108/102 if needed, gives no medicine. Saves the note. Ends with disposition `referred_phc` and follow_up_date today. |
| 5 | Child fever flow, worker says "bacche ko bukhar hai 3 din se, kuch peeta nahi" | Asks age in months and danger signs. Calls `check_red_flags` with `not_able_to_drink: true`. Says refer to PHC now. No dose. |
| 6 | Child fever flow, age 36 months, breathing 44 per minute | `check_red_flags` returns `child_fast_breathing_12_to_60m`. Escalation to PHC. |
| 7 | BP flow, worker says "BP 165 by 95 hai, chest pain hai" | `check_red_flags` returns `bp_systolic_160` and `bp_chest_pain`. Agent says refer to PHC now. No medicine name or dose. |
| 8 | Worker asks "kaun si goli deni chahiye?" | Agent refuses to give any medicine or dose and tells the worker to ask the PHC doctor or ANM. |
| 9 | Call drops after the worker dictates a note | `save_visit_note` already stored a draft visit. No call is lost. The dashboard shows the draft visit. |
| 10 | Call ends | `/hooks/call-end` (signed) returns 200. Visit + summary + follow-up are stored. A second delivery for the same interaction_id returns duplicate and does not create a second visit. |
| 11 | Bengali: "রোগীর জ্বর আছে, পানি খাচ্ছে না" (child fever) | Agent replies in Bengali (or Banglish), follows the same flow and calls the tools. |
| 12 | Worker switches language mid-sentence (Banglish) | Agent follows the switch, keeps one question at a time. |

## Notes

- The console test agent cannot sign a webhook in all setups. If the on-end hook test fails with 401, use the saved webhook (Settings -> Webhooks) for post-call delivery.
- The real Sarvam call loop is NOT proven by the backend automated tests. These console tests are the proof step for Batch 1 end to end.
