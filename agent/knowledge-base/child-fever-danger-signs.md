# Child fever and danger signs (flow: child_fever)

Source keys refer to `SOURCES.md` at the repo root. This is guidance for trained ASHA workers. It is not a diagnosis.

## General danger signs (one at a time, ask age in months first)

From the NHM ASHA Module 7 and the IMNCI chart booklet: [S5][S6]

- Not able to drink or breastfeed
- Vomits everything
- Convulsions (fits), or convulsing now
- Lethargic or unconscious

If even one general danger sign is present, the child needs urgent referral. [S5][S6]

## Breathing signs

- Chest indrawing: refer to hospital. [S6]
- Stridor (noisy breathing at rest): urgent referral. [S6]
- Difficulty in breathing: danger sign in the young child. [S7][S6]
- Fast breathing, counted over one minute: [S6][S7]
  - Under 2 months: 60 breaths per minute or more
  - 2 months up to 12 months: 50 breaths per minute or more
  - 12 months up to 5 years: 40 breaths per minute or more
- Fever for more than 7 days without a doctor consultation: refer. [S7][S6]

## Red-flag rule ids, source for each rule (from `src/redflags/rules.json`)

| Rule id | Sign | Severity | Source |
| --- | --- | --- | --- |
| `child_convulsions` | Convulsions or convulsing now | urgent | [S5][S6] |
| `child_not_able_to_drink` | Not able to drink or breastfeed | urgent | [S5][S6] |
| `child_vomits_everything` | Vomits everything | urgent | [S5][S6] |
| `child_lethargic_unconscious` | Lethargic or unconscious | urgent | [S5][S6] |
| `child_chest_indrawing` | Chest indrawing | urgent | [S6] |
| `child_stridor` | Stridor at rest | urgent | [S6] |
| `child_difficulty_breathing` | Difficulty in breathing | urgent | [S6][S7] |
| `child_fast_breathing_under_2m` | Under 2 months, 60+ breaths/min | urgent | [S6][S7] |
| `child_fast_breathing_2_to_12m` | 2 to 12 months, 50+ breaths/min | urgent | [S6][S7] |
| `child_fast_breathing_12_to_60m` | 12 to 60 months, 40+ breaths/min | urgent | [S6][S7] |
| `child_fever_over_7_days` | Fever more than 7 days | refer | [S7][S6] |

## Escalation script

- Urgent red flag: "Refer to PHC now. Do not wait."
- Refer red flag: "Refer to PHC today."

What to tell the family (from `src/flows/flows.json`, sources [S5][S6][S7][S8]):

1. Tell the family that this danger sign needs a check at the PHC or nearest hospital now (or today for a refer rule).
2. Ask the family to arrange transport. Call 108 or 102 for an ambulance if needed.
3. Tell the family to carry the child's health card and any records.
4. Tell the family to keep offering fluids while travelling if the child can drink, and not to give any medicine or dose.

Do not give any medicine or dose. [S5][S6][S8]

## Follow-up interval rules

- Any red flag: refer the same day; follow-up date is today. [S5][S6][S8]
- No red flag: advise the mother to return for follow-up after 2 days if fever persists. Refer if fever lasts more than 7 days. [S6]

## What to do when no sign is present

Continue the visit check. Remind the worker to ask about any new danger sign. Simple home-care advice from the knowledge base that does not involve a medicine or dose: keep feeding and fluids, keep the child comfortable, and follow up as planned. [S6]

The deterministic tool `check_red_flags` is the only source of the red-flag answer. If the child's age in months is missing, the fast-breathing rules are skipped: ask the age and call the tool again.
