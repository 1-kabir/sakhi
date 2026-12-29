# Blood pressure follow-up (flow: bp_followup)

Source keys refer to `SOURCES.md` at the repo root. This is guidance for trained ASHA workers. It is not a diagnosis.

## BP thresholds

From the India Hypertension Control Initiative (IHCI) and MoHFW guidance: [S4][S9][S10]

- Hypertension is a systolic BP of 140 mmHg or more and/or a diastolic BP of 90 mmHg or more, on two different days.
- BP 140 to 159 / 90 to 99 mmHg: refer to the nearest health facility for confirmation and assessment.
- BP 160 mmHg or more and/or 100 mmHg or more: refer to the health facility for confirmation and treatment. A second reading on the same day is part of the clinical check.
- BP under control means systolic under 140 mmHg AND diastolic under 90 mmHg. [S4]

## Warning symptoms (ask about each, one at a time)

Ask about severe headache, blurred vision, chest pain, breathlessness, weakness or numbness of face, arm or leg, and fits. Any of these with high BP needs urgent referral. [S4][S10]

## Red-flag rule ids, source for each rule (from `src/redflags/rules.json`)

| Rule id | Sign | Severity | Source |
| --- | --- | --- | --- |
| `bp_systolic_160` | Systolic BP 160 mmHg or more | urgent | [S4][S9][S10] |
| `bp_systolic_140` | Systolic BP 140 to 159 mmHg | refer | [S4][S9][S10] |
| `bp_diastolic_100` | Diastolic BP 100 mmHg or more | urgent | [S4][S9][S10] |
| `bp_diastolic_90` | Diastolic BP 90 to 99 mmHg | refer | [S4][S9][S10] |
| `bp_severe_headache` | Severe headache | urgent | [S4][S10] |
| `bp_blurred_vision` | Blurred vision | urgent | [S4][S10] |
| `bp_chest_pain` | Chest pain | urgent | [S4][S10] |
| `bp_breathlessness` | Breathlessness | urgent | [S4][S10] |
| `bp_convulsions` | Fits or convulsions | urgent | [S4][S10] |
| `bp_weakness_numbness` | Weakness or numbness of face, arm or leg | urgent | [S4][S10] |

## Escalation script

- Urgent red flag: "Refer to PHC now. Do not wait."
- Refer red flag: "Refer to PHC today."

What to tell the family (from `src/flows/flows.json`, sources [S4][S8][S9][S10]):

1. Tell the family that this BP reading or warning symptom needs a check at the PHC now (or today for a refer rule).
2. Ask the family to arrange transport. Call 108 or 102 for an ambulance if needed.
3. Tell the family to carry the patient's health records and medicine list.
4. Tell the family not to give any extra medicine or dose on the way, and not to change or stop any medicine without the PHC doctor.

Do not give any medicine or dose. [S4][S9]

## Follow-up interval rules

- Any red flag: refer the same day; follow-up date is today. [S4][S9][S10][S8]
- No red flag: follow up every month for patients on hypertension medication. Reinforce medicine adherence and lifestyle advice (less salt, regular activity, no tobacco or alcohol). [S9][S10]

## What to do when BP is under control and no warning symptom is present

Continue the visit check. Record whether the person takes the BP tablets daily (this is not a red flag). Do not give a medicine name or dose. [S10]

The deterministic tool `check_red_flags` is the only source of the red-flag answer. Do not decide red flags from memory.
