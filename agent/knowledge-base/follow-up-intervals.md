# Follow-up interval rules (data in `src/flows/flows.json`)

Source keys refer to `SOURCES.md` at the repo root. These rules are deterministic data. The backend returns them from `check_red_flags` as `follow_up_rule` (rule_id, interval_days, due_date, interval_text, sources). The agent proposes the date and the worker confirms it. Never invent a date.

| Flow | Situation | Rule id | Interval | Source |
| --- | --- | --- | --- | --- |
| pregnancy | Any red flag | `pregnancy_red_flag_refer` | Refer to PHC the same day; follow up after the PHC visit (today) | [S3][S8] |
| pregnancy | No red flag | `pregnancy_clear_next_anc` | Next ANC visit per NHM schedule: 1st within 12 weeks, 2nd 14 to 26 weeks, 3rd 28 to 36 weeks, 4th 36 weeks to term; confirm the date with the worker | [S3] |
| child_fever | Any red flag | `child_fever_red_flag_refer` | Refer to PHC the same day; follow up after the PHC visit (today) | [S5][S6][S8] |
| child_fever | No red flag | `child_fever_clear_2_days` | Follow up after 2 days if fever persists; refer if fever lasts more than 7 days | [S6] |
| bp_followup | Any red flag | `bp_followup_red_flag_refer` | Refer to PHC the same day; follow up after the PHC visit (today) | [S4][S9][S10][S8] |
| bp_followup | No red flag | `bp_followup_clear_monthly` | Follow up every month for patients on hypertension medication; reinforce adherence and lifestyle advice | [S9][S10] |

## Notes

- The NHM ANC schedule (Table 7 of the RMNCAH+N Manual on Counselling, 2021) gives visit windows, not a fixed number of days. So the clear pregnancy rule has no fixed day count: the worker confirms the next ANC date. [S3]
- HBNC home visits for mother and newborn follow the schedule on days 3, 7, 14, 21, 28 and 42 after an institutional delivery, with an extra day 1 visit for a home delivery. [S17]
- A follow-up is created by the backend only when the summary is final and the follow-up date is valid. A pending summary creates no follow-up. [S19]
