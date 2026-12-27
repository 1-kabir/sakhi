# Pregnancy danger signs (flow: pregnancy)

Source keys refer to `SOURCES.md` at the repo root. This is guidance for trained ASHA workers. It is not a diagnosis.

## Danger signs to ask about (one at a time)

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

## What to do when any sign is present

Refer to PHC now (or today for the lower-risk signs listed by the `check_red_flags` tool). Help the family arrange transport (108/102) if needed. Do not give any medicine or dose. [S3][S8]

## What to do when no sign is present

Continue the visit check. Remind the worker to ask about any new danger sign before closing. Basic counselling topics from NHM guidance: nutrition, rest, birth preparedness (transport, blood donor, facility choice) and the next ANC visit. [S3][S5]

## Red-flag rule ids (from `src/redflags/rules.json`)

preg_convulsions, preg_vaginal_bleeding, preg_severe_headache_blurred_vision, preg_swelling_face_hands, preg_reduced_fetal_movement, preg_leaking_before_term, preg_severe_abdominal_pain, preg_difficulty_breathing, preg_high_fever, preg_bp_systolic, preg_bp_diastolic.

The deterministic tool `check_red_flags` is the only source of the red-flag answer. Do not decide red flags from memory.
