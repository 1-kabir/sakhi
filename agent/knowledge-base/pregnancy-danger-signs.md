# Pregnancy danger signs (flow: pregnancy)

Source keys refer to `SOURCES.md` at the repo root. This is guidance for trained ASHA workers. It is not a diagnosis.

## Danger signs to ask about (one at a time, order in flow-checklists.md)

From the NHM RMNCAH+N counselling manual, Table 9 (danger signs during pregnancy and referral): [S3]

- Fits or convulsions
- Vaginal bleeding (early or late pregnancy)
- Severe headache with blurred vision
- Swelling all over the body, face, hands or legs
- Decreased or absent fetal movement
- Leaking of water before 9 months of pregnancy / before labour
- Severe or continuous abdominal pain
- Difficulty in breathing or breathlessness
- High fever or any medical illness
- High blood pressure detected in ANC (systolic 140 mmHg or more, and/or diastolic 90 mmHg or more) [S4]

## Red-flag rule ids, source for each rule (from `src/redflags/rules.json`)

| Rule id | Sign | Severity | Source |
| --- | --- | --- | --- |
| `preg_convulsions` | Fits or convulsions | urgent | [S3] |
| `preg_vaginal_bleeding` | Vaginal bleeding | urgent | [S3] |
| `preg_severe_headache_blurred_vision` | Severe headache with blurred vision | urgent | [S3] |
| `preg_swelling_face_hands` | Swelling of face, hands or legs | urgent | [S3] |
| `preg_reduced_fetal_movement` | Decreased or no fetal movement | urgent | [S3] |
| `preg_leaking_before_term` | Leaking before 9 months | urgent | [S3] |
| `preg_severe_abdominal_pain` | Severe or continuous abdominal pain | urgent | [S3] |
| `preg_difficulty_breathing` | Difficulty in breathing | urgent | [S3] |
| `preg_high_fever` | High fever | refer | [S3] |
| `preg_bp_systolic` | Systolic BP 140 mmHg or more | refer | [S4][S3] |
| `preg_bp_diastolic` | Diastolic BP 90 mmHg or more | refer | [S4][S3] |

## Escalation script

- Urgent red flag: "Refer to PHC now. Do not wait."
- Refer red flag: "Refer to PHC today."

What to tell the family (from `src/flows/flows.json`, sources [S3][S4][S8]):

1. Tell the family that this danger sign needs a check at the PHC now (or today for a refer rule).
2. Ask the family to arrange transport. Call 108 or 102 for an ambulance if needed.
3. Tell the family to carry the MCP card and any health records.
4. Tell the family not to give any medicine or dose on the way.

Do not give any medicine or dose. [S3][S8]

## Follow-up interval rules

- Any red flag: refer the same day; follow-up date is today. [S3][S8]
- No red flag: next ANC visit per NHM schedule: 1st within 12 weeks, 2nd 14 to 26 weeks, 3rd 28 to 36 weeks, 4th 36 weeks to term; confirm the actual date with the worker. [S3]

## What to do when no sign is present

Continue the visit check. Remind the worker to ask about any new danger sign before closing. Basic counselling topics from NHM guidance: nutrition, rest, birth preparedness (transport, blood donor, facility choice) and the next ANC visit. [S3][S5]

The deterministic tool `check_red_flags` is the only source of the red-flag answer. Do not decide red flags from memory.
