# Pilot and continuation plan

**Status: plan only. No pilot has started and no results exist.** This page says what we would do next, who would adopt Sakhi, and what could stop it. It does not claim outcomes, users or savings.

## What is true today

- Backend and agent-config tests pass locally (154/154).
- A real Sarvam call, the 10-case simulated suite and extraction quality on real speech are **not yet proven**.
- The dashboard is an API only; there is no UI in this repo.
- Demo households are fictional and labelled `[DEMO]`. No real patient data is used.
- Sakhi is decision support for trained ASHA workers, not a medical device and not a diagnosis tool.

## Who adopts it

| Adopter | Role in adoption |
| --- | --- |
| **ASHA worker** | End user. Calls the inbound number during a household visit. |
| **ASHA facilitator / block supervisor** | First operational owner. Checks visit summaries, red-flag referrals and due follow-ups; decides whether the line is useful in supervision rounds. |
| **Medical Officer at the PHC** | Clinical owner. Receives referrals; must agree the referral wording and the escalation expectations before any field use. |
| **District Health Society / NHM programme manager** | Approval and budget owner for a real pilot, number rental, minutes and privacy review. |
| **Sarvam AI** (vendor) | Platform and telephony provider. Inbound number, voice agent, tools, webhooks. Pricing and terms come from the official docs [S20][S21]. |

The entry point is the **block supervisor / ASHA facilitator**. A single ASHA cannot adopt a health record tool alone. The supervisor already reviews visits and follow-ups. If the summary and due-list save supervisor time and make red-flag follow-up visible, the supervisor can sponsor a small supervised trial.

## Adoption route (step by step)

1. **Human gate: prove one real call.** Follow [sarvam-console-runbook.md](sarvam-console-runbook.md). Run the simulated suite. Make one real call from a test phone. Verify the signed webhook, dashboard visit, summary and follow-up.
2. **Safety review with a PHC Medical Officer and ASHA facilitator.** Review every red-flag rule, escalation script and follow-up rule against [SOURCES.md](../SOURCES.md). Confirm referral wording, "no medicine or dose" rule and emergency transport text (108/102) [S8]. Record sign-off.
3. **Privacy and data review.** Decide what data is stored, who can read the dashboard API, how long data is kept and how consent is taken. The repo has token auth and env-only secrets, but that is not a substitute for a written data-protection review. Start with fictional data.
4. **Supervised lab pilot (fictional data).** ASHA facilitators and 1-2 ASHA workers test scripted cases in a controlled room. No real patient data. Observe: checklist completion, language switching, tool failures, confusion, call length.
5. **Small supervised field pilot (consented data).** Target: one PHC area, a small group of ASHA workers (illustrative target: 5-10; this is a plan target, not a claim) and one supervisor, for a fixed period (illustrative target: 4-8 weeks; plan only). Start with one or two flows, not all three, if the PHC prefers.
6. **Review gate.** Stop, continue or change. The supervisor and PHC compare the plan metrics below against a baseline they record before the pilot.

## What we would measure (define baseline first)

No targets are invented. The pilot team should record a baseline before starting, then compare. Suggested measures:

| Measure | How to collect | Why it matters |
| --- | --- | --- |
| Flow checklist completion | `summaries.status = final` and transcript review | Shows whether the spoken checklist is usable |
| Red-flag referral acknowledgement | Visits with `red_flags_hit` and disposition `referred_phc` | Shows whether the rule table fires and the worker acts |
| Follow-up due list use | Supervisor review of `/api/follow-ups` | Tests the supervisor workflow |
| Pending summary rate | `summary_status = pending` count and `pending_reason` | Measures extraction failure modes on real speech |
| Call duration | Stored duration vs 3-minute cost assumption | Checks the cost model against real calls |
| Language coverage | Review of en-IN, hi-IN, bn-IN and code-switched calls | Finds dialect and code-switch failures |
| Worker and supervisor feedback | Short structured interview notes (used with consent) | Finds workflow friction; no invented quotes |

These are evaluation measures. Do not present a pre-post difference as impact without a comparison group and a larger study.

## Obstacles (named honestly)

| Obstacle | Why it could stop adoption | What we would do |
| --- | --- | --- |
| **Real call is unproven** | No one should pilot until one real call and the signed webhook are seen working | Runbook is step 1; pause pilot until green |
| **Only English, Hindi and Bengali** | Other states and dialects are excluded | Pick a pilot area that uses these languages; do not claim nationwide language coverage |
| **Speech accuracy and code-switching** | ASR errors with names, numbers, dates or mixed language could corrupt a note | Use read-back for critical values; store pending on bad extraction; review transcripts in the pilot |
| **Safety and liability** | A red flag or referral prompt can affect care; the tool is not a medical device | PHC sign-off on rules and wording; guidance-only disclaimer; no dose; referral to PHC; emergency 108/102 |
| **Data privacy and consent** | Household health data is sensitive; phone numbers and transcripts are personal data | Written privacy review; token auth; minimise data; consent process; fictional data first |
| **No dashboard UI** | Supervisors need a screen, not curl commands | A later batch builds a UI on the existing dashboard API; for the pilot, use a simple export or a supervisor screen built out of scope of this repo |
| **Supervisor workload and trust** | If checking the API adds work, adoption drops | Start with one supervisor; measure time; design the summary and due list around existing review routines |
| **Worker incentives and training** | A new tool needs practice and a reason to use it | Short scripted training in the pilot; involve the ASHA facilitator; do not assume adoption |
| **Cost and credits** | Sarvam plans, telephony and number rental require credits; prices can change | Use the labelled estimate in [cost-model.md](cost-model.md); start on pay as you go; recheck pricing [S20] |
| **KYC and phone number** | Renting a number needs KYC approval and can take time | Start KYC early; use a shared number for a small pilot |
| **Vendor dependency** | The platform is managed by Sarvam; limits and model updates are outside our control | Keep the backend provider-neutral where possible; keep docs and config in the repo |
| **No clinical outcome evidence** | The project has no impact data and no pilot results | Do not claim impact; a pilot is the first step to evidence |

## Roadmap after the pilot

1. **Runbook execution and real-call verification** (next step, human gate).
2. **Simulated suite run** on Sarvam and fix any failed expected behaviours.
3. **Dashboard UI** for supervisors, built on the existing API. Out of scope for Batch 4a.
4. **Additional flows** only if requested by the PHC, with the same source-citation process.
5. **Multi-language review** beyond English, Hindi and Bengali only with proper language validation.
6. **Larger evaluation design** with a PHC and an ethics/privacy review before any claim of impact.

## Mentor-feedback placeholder

> **Placeholder for the team to fill after a mentor or judge conversation.** No feedback has been received or quoted yet.

- Date of mentor discussion:
- Mentor name and role (with consent to quote):
- Main concern raised:
- Suggested change:
- Decision and owner:
- Follow-up date:

## Open questions to resolve with a mentor or the PHC

1. Which flow should go first in a supervision pilot: pregnancy, child fever or BP follow-up?
2. What is the minimum data set the PHC supervisor needs for follow-up?
3. What privacy and consent approvals are needed before any real household data is stored?
4. Should the number be shared by the ASHA group or dedicated per worker?
5. What baseline can the PHC realistically record for a small pilot?

## Sources

- [S1], [S2] workforce figures and population norm; [S3]-[S10] clinical guidance; [S8] ambulance transport: see [../SOURCES.md](../SOURCES.md).
- [S20] Sarvam pricing: <https://docs.sarvam.ai/voice-agents/pricing> (checked 27 Dec 2026).
- [S21] Rent a phone number: <https://docs.sarvam.ai/voice-agents/deploy/telephony/rent-from-sarvam>.
