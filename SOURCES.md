# SOURCES

Every health rule, threshold and statistic used in this repo, README, Devpost draft and cost model is listed here. Rules in `src/redflags/rules.json` and the agent knowledge base point to these keys. No number is invented. Project counts (tests, variables, rules, files) are listed in "Project facts" at the end and can be checked from the repo.

## ASHA workforce and role

- **[S1]** Ministry of Health and Family Welfare, Department of Health & Family Welfare, **Annual Report 2025-26**, p. 21 area ("There are 10.34 lakh ASHAs and 46,938 ASHA Facilitator, in position across the country in rural and urban areas under the NHM as on 30th June 2025. Source: NHM MIS, June 2025").
  <https://www.mohfw-dohfw.gov.in/static/uploads/2026/06/cb5989724e38171c770da36265e9161a.pdf>
  - Verified figure: **about 1.034 million (10.34 lakh) ASHAs in position as on 30 June 2025**.
  - Checked against the brief's ">1.04M ASHAs": the latest official figure found is 10.34 lakh, which is **not** above 1.04 million. Older NHM-MIS figures were 1,030,992 as on 30 September 2024 (Lok Sabha Unstarred Question No. 5611, answered 04.04.2025, <https://sansad.in/getFile/loksabhaquestions/annex/184/AU5611_6NyLp2.pdf>) and 1,052,322 as on 30 June 2022 (Rajya Sabha Unstarred Question No. 2551, <https://sansad.in/getFile/annex/259/AU2551.pdf>). This repo uses the 30 June 2025 figure: **about 1.03 million ASHAs**.
- **[S2]** National Health Mission, **ASHA Support Mechanism** and Rajya Sabha Unstarred Question No. 2044 (answered 18.03.2025): "The general norm is 'One ASHA per 1000 population'... In tribal, hilly and desert areas, the norm can be relaxed to one ASHA per habitation."
  <https://nhm.gov.in/index1.php?lang=1&level=2&lid=249&sublinkid=176>
  <https://sansad.in/getFile/annex/267/AU2044_uwFNiC.pdf?source=pqars>
  - Verified figure: **norm of one ASHA per 1,000 population**.

## Pregnancy danger signs

- **[S3]** National Health Mission, **RMNCAH+N Manual on Counselling (2021)**, Table 9: "Danger signs during pregnancy and level of facilities for referral" (vaginal bleeding, leaking before 9 months, leaking >12 hours, labour pains >12 hours, decreased or no fetal movements, swelling all over body/palpitations/shortness of breath, high BP detected in ANC, fits or convulsions, foul smelling leaking with or without fever, continuous abdominal pain, headache and blurred vision, high fever or any medical illness, excessive nausea and vomiting, fainting and/or pain in abdomen).
  <https://nhm.gov.in/images/pdf/programmes/family-planing/guidelines/RMNCAH%2BN_Manual_on_Counseling_2021.pdf>
  - Also used for: ASHA home-based danger-sign screening in the 8th and 9th month of pregnancy (Suman Roadmap 2030, <https://www.nhm.gov.in/pdf/2026/Guidelines-%20MH/Suman-Roadmap-Updated-2030-11.pdf>).
  - Same manual, section 5.1.1.2 and Table 7 ("Essential visits during antenatal period"): a minimum of four ANC visits; 1st visit within 12 weeks, 2nd visit 14-26 weeks, 3rd visit 28-36 weeks, 4th visit between 36 weeks and term of pregnancy. Used for the clear-pregnancy follow-up rule (`pregnancy_clear_next_anc`): the schedule gives visit windows, so the exact next date is confirmed with the worker.
  - Follow-up after a red flag: refer the same day to PHC. [S3][S8]
- **[S4]** India Hypertension Control Initiative (WHO India) and MoHFW hypertension guidance:
  - **IHCI Medical Officer Training Manual**: hypertension = systolic BP >= 140 mmHg and/or diastolic BP >= 90 mmHg on two different days; SBP >= 160 mmHg or DBP >= 100 mmHg may need immediate treatment; BP under control = SBP < 140 AND DBP < 90; referral for uncontrolled BP. <https://cdn.who.int/media/docs/default-source/india-news/india-hypertension-control-initiative/medical-officer-training-manual-using-paper-based-system.pdf>
  - **IHCI Managing Hypertension at Health and Wellness Centres and Sub-centres (2022)**: refer to medical officer if BP is 140/90 or more, or if the patient has other symptoms. <https://cdn.who.int/media/docs/default-source/india-news/india-hypertension-control-initiative/managing-hypertension.pdf?sfvrsn=7b1c2aed_2>
  - **IHCI Guide for Medical Officers (2022)**: treat all patients whose BP is 140+ systolic or 90+ diastolic on two separate days; start treatment the same day if systolic 160+ or diastolic 100+. <https://cdn.who.int/media/docs/default-source/india-news/india-hypertension-control-initiative/guide-for-medical-officer.pdf?sfvrsn=497b6556_2>
  - **MoHFW Standard Treatment Guidelines: Hypertension**: BP >160 systolic and/or >100 diastolic should be advised early referral to the primary health centre. <https://www.clinicalestablishments.mohfw.gov.in/sites/default/files/standard-treatment-guidelines/5191.pdf>
  - **MoHFW NP-NCD Operational Guidelines**: SBP 140-159 or DBP 90-99: check on another day; SBP 160-179 or DBP 100-109: second reading same day; SBP 180 or DBP 110: refer to specialist. <https://mohfw.gov.in/sites/default/files/NP-NCD%20Operational%20Guidelines_0.pdf>

## Child fever and danger signs

- **[S5]** National Health Mission, **ASHA Module 7** ("What are danger signs?"): general danger signs for every sick child = not able to drink or breastfeed, vomits everything, has convulsions, is lethargic or unconscious; "the presence of even one general danger sign is enough to indicate a severe disease. A danger sign calls for immediate referral"; ensure the child is referred to a PHC/CHC immediately.
  <https://nhm.gov.in/images/pdf/communitisation/asha/book-no-7.pdf>
- **[S6]** National Health Mission, **IMNCI Chart Booklet for Health Workers (2023)** and **IMNCI Participant Module (2023)**:
  - General danger signs: not able to drink or feed, vomits everything, lethargic or unconscious, convulsions/convulsing now.
  - Chest indrawing in a child with cough or difficult breathing indicates severe pneumonia; refer to hospital.
  - Fast breathing: under 2 months 60+ breaths/min; 2 months up to 12 months 50+; 12 months up to 5 years 40+; a child exactly 12 months old has fast breathing at 40+.
  - Stridor in a calm child = severe pneumonia / very severe disease, refer urgently.
  - Follow-up advice (IMNCI Chart Booklet 2023, FEVER - MALARIA UNLIKELY and WHEN TO RETURN charts): "Follow-up after 2 days if fever persists"; "If fever is present every day for more than 7 days, refer for assessment". Used for the clear child-fever follow-up rule (`child_fever_clear_2_days`).
  <https://nhm.gov.in/images/pdf/programmes/child-health/guidelines/IMNCI-Module-2023-For-health-worker/IMNCI-Chart-booklet-Health-Worker-2023.pdf>
  <https://nhm.gov.in/images/pdf/programmes/child-health/guidelines/IMNCI-Module-2023-For-health-worker/IMNCI-Participants-Module-Health-Workers-2023.pdf>
  <https://nhm.gov.in/images/pdf/programmes/child-health/guidelines/IMNCI-Module-2023-For-health-worker/IMNCI-Facilitator-Guide-Health-Worker-2023.pdf>
- **[S7]** National Health Mission, **Samagra Shishu Bal Swasthya Karyakram (SSBSK) Operational Guidelines** (danger signs in young child): lethargy/unconsciousness, not able to feed/drink, vomits everything often, difficulty in breathing, severe chest in-drawing, convulsions, fast breathing (2-12 months: more than 50/min; 12 months to 5 years: more than 40/min), fever (more than 37.5 C / 99.5 F) for more than 7 days and no doctor consultation, diarrhoea more than 14 days, blood in stools.
  <https://www.nhm.gov.in/New-Update-2025-26/Guidelines/SSBSK/SSBSK_Operational%20Guidline_Final_06-08-2026.pdf>

## Transport and ASHA NCD role

- **[S8]** Public ambulance numbers 108 and 102 (National Health Mission emergency transport services; referenced in NHM guidance on arranging transport for referral, e.g. NHM Guidance Note on Optimizing Post-Natal Care, 2023: ASHA arranges transportation through the 108/102 ambulance network).
  <https://nhm.gov.in/images/pdf/programmes/maternal-health/guidelines/Guidance_Note_on_optimizing_post_natal_care.pdf>
- **[S9]** India Hypertension Control Initiative, **Managing Hypertension at Health and Wellness Centres and Sub-centres** and **Guide for Nurses**: refer all individuals with BP >= 140/90 to medical officer; BP under control is <140/90; follow-up every month for patients on hypertension medication.
  <https://cdn.who.int/media/docs/default-source/india-news/india-hypertension-control-initiative/managing-hypertension.pdf?sfvrsn=7b1c2aed_2>
  <https://cdn.who.int/media/docs/default-source/india-news/india-hypertension-control-initiative/cvh-hypertension-india-job-aid.pdf>
- **[S10]** NHSRC, **Integrated ASHA Module Part C** (NCD): an individual with systolic pressure of 140 mm Hg or more and/or diastolic pressure of 90 mm Hg or more requires referral; any individual diagnosed with high BP should be referred to AAM-PHC; ASHA supports treatment adherence and lifestyle change; at least biannual follow-up for diagnosed hypertensive patients.
  <http://nhsrcindia.org/sites/default/files/2026-10/Integrated%20ASHA%20Module%20Part%20C_0.pdf>
  - Also: NHSRC Supplementary Module for Community Health Officers on NCD (hypertension stages and follow-up, 2020). <https://nhsrcindia.org/sites/default/files/2021-07/Supplementary%20Module%20for%20Community%20Health%20officers%20on%20NCD.pdf>

## Postnatal home visit schedule (HBNC)

- **[S17]** National Health Mission, **HBNC & HBYC Job Aid for ASHA** (Newborn and Young Child): Home Based Newborn Care visits on days 3, 7, 14, 21, 28 and 42 for an institutional delivery, plus an extra visit on the day of birth for a home delivery. Also NHM Maternal Health page ("Postnatal care for Mother and Newborn", 6 visits on 3rd, 7th, 14th, 21st, 28th and 42nd day for institutional delivery).
  <https://nhm.gov.in/New-Update-2022-24/CH-Programmes/HBNC-&-HBYC-Resource-%20Material/HBNC_&_HBYC_Jobaid_for_ASHA.pdf>
  <https://nhm.gov.in/nhm_live/index1.php?lang=1&level=2&lid=218&sublinkid=822>
  - Used for the postnatal note in `agent/knowledge-base/follow-up-intervals.md`.

## Red-flag rule to source map (every rule in `src/redflags/rules.json`)

Every rule carries a `sources` array. This table is the same mapping in one place.

| Flow | Rule id | Source keys |
| --- | --- | --- |
| pregnancy | `preg_convulsions` | [S3] |
| pregnancy | `preg_vaginal_bleeding` | [S3] |
| pregnancy | `preg_severe_headache_blurred_vision` | [S3] |
| pregnancy | `preg_swelling_face_hands` | [S3] |
| pregnancy | `preg_reduced_fetal_movement` | [S3] |
| pregnancy | `preg_leaking_before_term` | [S3] |
| pregnancy | `preg_severe_abdominal_pain` | [S3] |
| pregnancy | `preg_difficulty_breathing` | [S3] |
| pregnancy | `preg_high_fever` | [S3] |
| pregnancy | `preg_bp_systolic` | [S4][S3] |
| pregnancy | `preg_bp_diastolic` | [S4][S3] |
| child_fever | `child_convulsions` | [S5][S6] |
| child_fever | `child_not_able_to_drink` | [S5][S6] |
| child_fever | `child_vomits_everything` | [S5][S6] |
| child_fever | `child_lethargic_unconscious` | [S5][S6] |
| child_fever | `child_chest_indrawing` | [S6] |
| child_fever | `child_stridor` | [S6] |
| child_fever | `child_difficulty_breathing` | [S6][S7] |
| child_fever | `child_fast_breathing_under_2m` | [S6][S7] |
| child_fever | `child_fast_breathing_2_to_12m` | [S6][S7] |
| child_fever | `child_fast_breathing_12_to_60m` | [S6][S7] |
| child_fever | `child_fever_over_7_days` | [S7][S6] |
| bp_followup | `bp_systolic_160` | [S4][S9][S10] |
| bp_followup | `bp_systolic_140` | [S4][S9][S10] |
| bp_followup | `bp_diastolic_100` | [S4][S9][S10] |
| bp_followup | `bp_diastolic_90` | [S4][S9][S10] |
| bp_followup | `bp_severe_headache` | [S4][S10] |
| bp_followup | `bp_blurred_vision` | [S4][S10] |
| bp_followup | `bp_chest_pain` | [S4][S10] |
| bp_followup | `bp_breathlessness` | [S4][S10] |
| bp_followup | `bp_convulsions` | [S4][S10] |
| bp_followup | `bp_weakness_numbness` | [S4][S10] |

## Follow-up interval sources (rules in `src/flows/flows.json`)

| Flow | Rule id | Interval | Source keys |
| --- | --- | --- | --- |
| pregnancy | `pregnancy_red_flag_refer` | same day (today) | [S3][S8] |
| pregnancy | `pregnancy_clear_next_anc` | next ANC per NHM schedule; worker confirms date | [S3] (Table 7: within 12 weeks, 14-26 weeks, 28-36 weeks, 36 weeks to term) |
| child_fever | `child_fever_red_flag_refer` | same day (today) | [S5][S6][S8] |
| child_fever | `child_fever_clear_2_days` | 2 days if fever persists | [S6] (IMNCI Chart Booklet, WHEN TO RETURN) |
| bp_followup | `bp_followup_red_flag_refer` | same day (today) | [S4][S9][S10][S8] |
| bp_followup | `bp_followup_clear_monthly` | 30 days (monthly follow-up) | [S9] (monthly follow-up for patients on hypertension medication), [S10] |
| postnatal pregnancy | HBNC visits | days 3, 7, 14, 21, 28, 42 (extra day 1 for home delivery) | [S17] |

## Escalation script sources

For every flow, the urgent and refer escalation scripts (refer to PHC now/today, tell the family the sign needs a PHC check, arrange transport 108/102, carry records, give no medicine or dose) are sourced to the flow's danger-sign source plus the ambulance transport source [S8]: pregnancy [S3][S4][S8], child fever [S5][S6][S7][S8], BP follow-up [S4][S8][S9][S10].

## Sarvam Voice Agents documentation (interfaces)

- **[S11]** Sarvam Voice Agents: platform overview (Saaras v4 ASR, sarvam-105b-conversations LLM, Bulbul TTS; every model in the stack is self-hosted by Sarvam).
  <https://docs.sarvam.ai/voice-agents>
- **[S12]** On-Start & On-End Hooks (response template mapping into input variables, on-end push of outcome variables).
  <https://docs.sarvam.ai/voice-agents/build/on-start-on-end-hooks>
- **[S13]** API tool (HTTPS tool): tool run timing (run / on_start / on_end), bearer auth via Secrets, call-context variables (User Identifier, Call Transcript, Interaction ID, Call Length), Max wait, If it fails, Save reply into variables, allowlisted Sarvam IPs `4.213.167.70` and `35.154.84.150`.
  <https://docs.sarvam.ai/voice-agents/build/tools/https-tool>
- **[S14]** Variables & Personalization: input variables and defaults, on-start hook population, output variables with String/Enum type and extraction prompt, call goal.
  <https://docs.sarvam.ai/voice-agents/build/variables-personalization>
- **[S15]** Save webhooks for campaigns and inbound lines: `Sarvam-Signature` and `Sarvam-Timestamp` headers; HMAC-SHA256 of `{timestamp}.{raw body}` with the full signing secret including the `whsec_` prefix; compute over the raw request body before JSON parsing.
  <https://docs.sarvam.ai/voice-agents/settings/webhooks>
- **[S16]** Deployments webhook payload: fields `app_id`, `app_version`, `deployment_id`, `interaction_id`, `user_phone_number`, `agent_phone_number`, `duration`, `final_agent_variables`, `output_agent_variables`, `start_datetime`, `end_datetime`, `interaction_transcript` (turns with `role`, `en_text`, optional `indic_text`), `metadata`.
  <https://docs.sarvam.ai/voice-agents/api/deployments/webhooks/webhook-payload>
- **[S18]** Sarvam Voice Agents: prompt practices (single-state agents), test cases writing guide and tests API best practices (test suite, global guardrails, suite variables, variable mapping, expected behaviors with `name` and `description`, `user_scenario`, `max_turns`).
  <https://docs.sarvam.ai/voice-agents/build/single-state-agents>
  <https://docs.sarvam.ai/voice-agents/build/tests/write-test-cases>
  <https://docs.sarvam.ai/voice-agents/build/tests>
  <https://docs.sarvam.ai/voice-agents/api/tests/best-practices>
  <https://docs.sarvam.ai/voice-agents/api/tests/create>
  <https://docs.sarvam.ai/voice-agents/api/tests/test-cases/add>
  - Used for `agent/tests/test-suite.json` and the updated `agent/tests/test-cases.md`.
- **[S19]** Sarvam Voice Agents: variables and personalization (input variables populated by on-start hook, output variables with String/Enum type and extraction prompt, call goal) and tools (API tool run timing, call-context variables, response template, save reply into variables).
  <https://docs.sarvam.ai/voice-agents/build/variables-personalization>
  <https://docs.sarvam.ai/voice-agents/build/tools>
  <https://docs.sarvam.ai/voice-agents/build/tools/https-tool>

## Sarvam Voice Agents: pricing, deployments, hooks, tests (Batch 4a)

Checked on **27 December 2026** against the official Sarvam AI docs at `docs.sarvam.ai`. Prices can change; recheck before budgeting.

- **[S20]** Sarvam Voice Agents pricing: pay-as-you-go ₹3.50/min; Pro ₹3.25/min (₹9,999 minimum); Growth ₹3.15/min (₹49,999 minimum); Business ₹3.00/min (₹1,99,999 minimum); Enterprise custom from 2 lakh minutes/month. A minute is one 60-second pulse; each call rounds up to whole pulses. Telephony (Sarvam Vobiz) ₹0.20 per 30-second pulse, rounded up; phone number rental ₹59 per number per 30 days (11, 79, 80 series); simulated test run ₹2 per run; prices exclude GST; the per-minute rate includes the platform and models; only connected calls are charged; rented numbers renew every 30 days and are released if credits cannot cover renewal.
  <https://docs.sarvam.ai/voice-agents/pricing>
  - Used by `docs/cost-model.md` and the cost statement in `docs/devpost-draft.md`.
- **[S21]** Rent a phone number from Sarvam: Deploy -> Phone Numbers -> Add Connection -> Rent from Sarvam; Individual/Corporate + email; KYC required; rent from the catalog; numbers rent for 30 calendar days and auto-renew; price depends on the number and is shown in the catalog; landline numbers starting 080 or 079 need a dialling prefix.
  <https://docs.sarvam.ai/voice-agents/deploy/telephony/rent-from-sarvam>
  - Used by `docs/sarvam-console-runbook.md` Section 9 and `docs/cost-model.md`.
- **[S22]** Answer inbound calls (inbound deployment): Deploy -> Inbounds -> Create Inbound with Agent (agent + committed version), Connections, Phone numbers, Name; Availability (timezone defaults to Asia/Kolkata, allowed days, calls allowed between defaults to 09:00-18:00); Review & deploy; agent is locked after creation; version, schedule and webhook can be edited while active or paused; place a real test call after going live; deployment detail shows schedule and webhook; delivery records and retries up to 200 attempts.
  <https://docs.sarvam.ai/voice-agents/deploy/inbounds>
  - Used by the runbook Sections 9-12.
- **[S23]** Saved webhooks: Settings -> Webhooks -> Add webhook (name, HTTPS callback URL, optional headers) -> Create; signing secret is shown only once; at most 5 webhooks per workspace; deliveries carry `Sarvam-Signature` and `Sarvam-Timestamp`; verify HMAC-SHA256 of `{timestamp}.{raw body}` with the full signing secret including `whsec_`; pick the saved webhook in the inbound line.
  <https://docs.sarvam.ai/voice-agents/settings/webhooks>
  - Used by the runbook Sections 6-10 and README interfaces.
- **[S24]** Webhook configs overview and inbound deployment webhook payload: a stored webhook config (`webhook_id`) makes deployment deliveries signed; an inline `url` is not signed; `Sarvam-Signature: sha256=<hex>` and `Sarvam-Timestamp` (Unix seconds); recompute HMAC over the raw body; reject timestamps older than five minutes; payload fields `app_id`, `app_version`, `deployment_id`, `interaction_id`, `user_phone_number`, `agent_phone_number`, `duration`, `final_agent_variables`, `output_agent_variables`, `start_datetime`, `end_datetime`, `interaction_transcript`, `metadata`; retry up to 200 attempts.
  <https://docs.sarvam.ai/voice-agents/api/webhook-configs/overview>
  <https://docs.sarvam.ai/api-reference/deployments/webhooks/webhook-payload>
  - Used by the runbook Sections 0, 6, 9-11.
- **[S25]** Secrets: use Settings -> Secrets for tool and webhook credentials; reference secrets from tool configs instead of pasting raw credentials.
  <https://docs.sarvam.ai/voice-agents/settings/secrets>
  - Used by the runbook Section 4.
- **[S26]** Knowledge base: create a named KB with description and files (PDF, DOCX/DOC, CSV/TSV, TXT, MD); upload at a workspace level; wait for async processing; attach from the agent's Settings -> Knowledge bases; attaching automatically adds the KB query tool; KBs are for reference content, not personal account data; the description drives retrieval.
  <https://docs.sarvam.ai/voice-agents/build/knowledge-base>
  - Used by the runbook Section 5 and `agent/knowledge-base/`.
- **[S27]** Tests in the console: Tests tab under Build; add a test case with name, user scenario and expected behaviors; run all tests or one; choose 1, 2, 3 or 5 runs per test case; a test passes only when every expected behavior passes; results show transcript and per-behavior Pass/Fail with a reason; simulated runs cost credits.
  <https://docs.sarvam.ai/voice-agents/build/tests>
  <https://docs.sarvam.ai/voice-agents/build/tests/write-test-cases>
  <https://docs.sarvam.ai/voice-agents/build/tests/run-tests>
  - Used by the runbook Section 8, `agent/tests/test-suite.json` and `docs/cost-model.md`.
- **[S28]** Tests API: base URL `https://apps.sarvam.ai/api/evals/v1/{org_id}/{workspace_id}/test-suites`; `X-API-Key` auth; create a suite with `name`, `description`, `app_id` (optional), `variables`, `global_guardrails` (at most 20, each up to 500 characters), `test_cases` (at most 200; each with `name`, `category`, `user_scenario`, `expected_behaviors` [{ `name`, `description` }], `variable_overrides`, `max_turns` default 50); add a test case; create a variable mapping `{app_id, app_version, variable_mapping}` where keys are agent variable names and values are suite variable names; run a suite with `{app_id, app_version, frequency, run_name, on_end_eval}` returning 202 with `run_id`; poll every 30-60 seconds; rate limits 60 requests/min per key, 10 suite runs per 5 minutes per org; 402 when out of credits.
  <https://docs.sarvam.ai/voice-agents/api/tests/overview>
  <https://docs.sarvam.ai/voice-agents/api/tests/create>
  <https://docs.sarvam.ai/voice-agents/api/tests/test-cases/add>
  <https://docs.sarvam.ai/voice-agents/api/tests/mappings/create>
  <https://docs.sarvam.ai/voice-agents/api/tests/runs/run-suite>
  <https://docs.sarvam.ai/voice-agents/api/tests/best-practices>
  - Used by the runbook Section 8 and `agent/tests/test-suite.json`.
- **[S29]** Agent versioning: draft -> committed -> deployed; save a new version, test it, deploy a tested version; roll back to a previous committed version; do not deploy an untested version.
  <https://docs.sarvam.ai/voice-agents/build/agent/versioning>
  - Used by the runbook Section 8-9.
- **[S30]** Prompt (greeting and instructions): the instruction has Greeting and Instructions sections (Persona, Objective, Context, Guardrails, Steps/workflow); write short speakable sentences and say how to handle numbers, dates and code-mixing.
  <https://docs.sarvam.ai/voice-agents/build/system-prompt>
  - Used by the runbook Section 2 and `agent/instruction.md`.

## Project facts and brief context (not external health statistics)

These are facts about this repo and the event brief, not external claims. They are listed so every number in README and the Devpost draft has a checkable source.

| Fact | Value | How to check |
| --- | --- | --- |
| Visit flows | 3 (`pregnancy`, `child_fever`, `bp_followup`) | `src/flows/flows.json`, `src/redflags/rules.json` |
| Deterministic red-flag rules | 32 (pregnancy 11, child fever 11, BP follow-up 10) | rule-to-source table above; `src/redflags/rules.json` |
| Backend and UI tests | 166 tests, 166 pass, 0 fail (latest local run, Node v24.22.1) | `npm test` |
| Agent input variables | 19 | `agent/variables.input.json` |
| Agent output variables | 10 | `agent/variables.output.json` |
| API tools | 3 (`get_household_context`, `check_red_flags`, `save_visit_note`) | `agent/tools/*.json`, `src/routes/tools.js` |
| Knowledge-base docs | 7 | `agent/knowledge-base/*.md` |
| Simulated-call suite cases | 10 cases, 5 global guardrails | `agent/tests/test-suite.json` |
| Demo households | 3 fictional `[DEMO]` households | `src/seed.js` |
| Team/event context | HackTheCure 2026, Healthcare Access & Equity track; event window 27 Dec 2026 - 2 Jan 2027 | project brief (not an external source) |
| Cost estimate | 3-minute call: ₹11.70 variable (₹10.50 agent + ₹1.20 telephony), ₹14.65 loaded with a dedicated number at 20 calls/month; 20 visits/month per ASHA: ₹293 dedicated / ₹239.90 shared by 10; all excluding GST, estimate | arithmetic in `docs/cost-model.md` using [S20] |
| Proven vs unproven | Local backend tests and local server: proven. Real Sarvam call, Sarvam simulated-suite run, real-speech extraction quality, field use: not proven | README status table; project history |

## Note on the ">1.04M ASHAs" claim in the task brief

The brief asked to verify ">1.04M ASHAs, ~1 per 1,000 population" and never invent numbers. The population norm (one ASHA per 1,000) is confirmed by [S2]. The count above 1.04 million is **not** confirmed by the latest official source found: MoHFW Annual Report 2025-26 states 10.34 lakh (1.034 million) ASHAs as on 30 June 2025 [S1]. Older NHM-MIS counts were 1,052,322 (June 2022) and 1,030,992 (September 2024). This repo cites the verified current figure (about 1.03 million) and lists the mismatch as an open uncertainty in the Batch 1 report.
