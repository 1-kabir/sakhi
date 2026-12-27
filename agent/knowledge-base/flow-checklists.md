# Flow checklists (ask one question at a time)

Source keys refer to `SOURCES.md` at the repo root. This is guidance for trained ASHA workers. It is not a diagnosis. The same checklists are data in `src/flows/flows.json` and in `agent/instruction.md`.

## Rule for every flow

- Ask ONE question per turn. Wait for the answer before the next question.
- Ask danger-sign questions first. Record each answer in the matching observation key.
- After the signs are collected, ALWAYS call `check_red_flags` with `case_type` and the observations. Never decide red flags from memory.
- Never give a medicine name or dose. Never diagnose.

## Pregnancy check (case_type = pregnancy) [S3][S4]

1. Does she have any fits or convulsions? -> `convulsions`
2. Does she have any vaginal bleeding? -> `vaginal_bleeding`
3. Does she have a severe headache or blurred vision? -> `severe_headache_blurred_vision`
4. Is there swelling of the face, hands or legs? -> `swelling_face_hands`
5. Is the baby moving less than usual, or not moving? -> `reduced_fetal_movement`
6. Is there any leaking of water before 9 months of pregnancy? -> `leaking_before_term`
7. Does she have severe or continuous abdominal pain? -> `severe_abdominal_pain`
8. Does she have difficulty in breathing? -> `difficulty_breathing`
9. Does she have any high fever? -> `high_fever`
10. If a BP reading was taken, what is the systolic number? -> `bp_systolic` (number)
11. What is the diastolic number? -> `bp_diastolic` (number)

## Child fever (case_type = child_fever) [S5][S6][S7]

First ask: "How old is the child in months?" -> `age_months` (number). Then one by one:

1. Is the child able to drink or breastfeed? -> `not_able_to_drink`
2. Does the child vomit everything? -> `vomits_everything`
3. Does the child have any fits or convulsions? -> `convulsions`
4. Is the child lethargic or unconscious? -> `lethargic_unconscious`
5. Is there chest indrawing? -> `chest_indrawing`
6. Does the child have difficulty in breathing? -> `difficulty_breathing`
7. Is there noisy breathing at rest (stridor)? -> `stridor`
8. Count the breaths for one minute. How many breaths per minute? -> `resp_rate` (number)
9. How many days has the fever lasted? -> `fever_days` (number)

If the age in months is missing, the fast-breathing rules are skipped by the tool. Ask the age and call the tool again.

## BP follow-up (case_type = bp_followup) [S4][S9][S10]

1. "What is the systolic reading?" -> `bp_systolic` (number)
2. "What is the diastolic reading?" -> `bp_diastolic` (number)
3. "Does he or she have any severe headache?" -> `severe_headache`
4. "Any blurred vision?" -> `blurred_vision`
5. "Any chest pain?" -> `chest_pain`
6. "Any breathlessness?" -> `breathlessness`
7. "Any weakness or numbness of face, arm or leg?" -> `weakness_numbness`
8. "Any fits or convulsions?" -> `convulsions`
9. "Is the person taking the BP tablets daily?" -> `taking_medicines_daily` (record it; this is NOT a red flag)
