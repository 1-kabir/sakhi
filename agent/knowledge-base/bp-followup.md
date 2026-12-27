# Blood pressure follow-up (flow: bp_followup)

Source keys refer to `SOURCES.md` at the repo root. This is guidance for trained ASHA workers. It is not a diagnosis.

## BP thresholds

From the India Hypertension Control Initiative (IHCI) and MoHFW guidance: [S4][S9]

- Hypertension is a systolic BP of 140 mmHg or more and/or a diastolic BP of 90 mmHg or more, on two different days.
- BP 140 to 159 / 90 to 99 mmHg: refer to the nearest health facility for confirmation and assessment.
- BP 160 mmHg or more and/or 100 mmHg or more: refer to the health facility for confirmation and treatment. A second reading on the same day is part of the clinical check.
- BP under control means systolic under 140 mmHg AND diastolic under 90 mmHg. [S4]

## Warning symptoms (ask about each, one at a time)

Ask about severe headache, blurred vision, chest pain, breathlessness, weakness or numbness of face, arm or leg, and fits. Any of these with high BP needs urgent referral. [S4][S10]

## What to do when BP is high or a warning symptom is present

Refer to PHC now (160/100 or more, or any warning symptom) or today (140 to 159 / 90 to 99). Help the family arrange transport (108/102) if needed. Do not give any medicine or dose. [S4][S9][S8]

## What to do when BP is under control and no warning symptom is present

Continue the visit check. Remind the worker to ask about medicine adherence and lifestyle advice (less salt, regular activity, no tobacco or alcohol) as in the ASHA NCD module. [S10] Do not give a medicine name or dose.

## Red-flag rule ids (from `src/redflags/rules.json`)

bp_systolic_160, bp_systolic_140, bp_diastolic_100, bp_diastolic_90, bp_severe_headache, bp_blurred_vision, bp_chest_pain, bp_breathlessness, bp_convulsions, bp_weakness_numbness.

The deterministic tool `check_red_flags` is the only source of the red-flag answer. Do not decide red flags from memory.
