# Child fever and danger signs (flow: child_fever)

Source keys refer to `SOURCES.md` at the repo root. This is guidance for trained ASHA workers. It is not a diagnosis.

## General danger signs (ask about each, one at a time)

From the NHM ASHA Module 7 and the IMNCI chart booklet: [S5][S6]

- Not able to drink or breastfeed
- Vomits everything
- Convulsions (fits), or convulsing now
- Lethargic or unconscious

If even one general danger sign is present, the child needs urgent referral. [S5][S6]

## Breathing signs

- Chest indrawing: refer to hospital. [S6]
- Stridor (noisy breathing at rest): urgent referral. [S6]
- Difficulty in breathing: danger sign in the young child. [S7]
- Fast breathing, counted over one minute: [S6][S7]
  - Under 2 months: 60 breaths per minute or more
  - 2 months up to 12 months: 50 breaths per minute or more
  - 12 months up to 5 years: 40 breaths per minute or more
- Fever for more than 7 days without a doctor consultation: refer. [S7]

## What to do when any sign is present

Refer to PHC or the nearest hospital now. Help the family arrange transport (108/102) if needed. Do not give any medicine or dose. [S5][S6][S8]

## What to do when no sign is present

Continue the visit check. Remind the worker to ask about any new danger sign. Simple home-care advice from the knowledge base that does not involve a medicine or dose: keep feeding and fluids, keep the child comfortable, and follow up as planned. [S6]

## Red-flag rule ids (from `src/redflags/rules.json`)

child_convulsions, child_not_able_to_drink, child_vomits_everything, child_lethargic_unconscious, child_chest_indrawing, child_stridor, child_difficulty_breathing, child_fast_breathing_under_2m, child_fast_breathing_2_to_12m, child_fast_breathing_12_to_60m, child_fever_over_7_days.

The deterministic tool `check_red_flags` is the only source of the red-flag answer. If the child's age in months is missing, the fast-breathing rules are skipped: ask the age and call the tool again.
