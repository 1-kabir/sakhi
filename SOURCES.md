# SOURCES

Every health rule, threshold and statistic used in this repo is listed here. Rules in `src/redflags/rules.json` and the agent knowledge base point to these keys. No number is invented.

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

## Sarvam Voice Agents documentation (interfaces)

- **[S11]** Sarvam Voice Agents: platform overview (Saaras v4 ASR, sarvam-105b-conversations LLM, Bulbul TTS, self-hosted in India).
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

## Note on the ">1.04M ASHAs" claim in the task brief

The brief asked to verify ">1.04M ASHAs, ~1 per 1,000 population" and never invent numbers. The population norm (one ASHA per 1,000) is confirmed by [S2]. The count above 1.04 million is **not** confirmed by the latest official source found: MoHFW Annual Report 2025-26 states 10.34 lakh (1.034 million) ASHAs as on 30 June 2025 [S1]. Older NHM-MIS counts were 1,052,322 (June 2022) and 1,030,992 (September 2024). This repo cites the verified current figure (about 1.03 million) and lists the mismatch as an open uncertainty in the Batch 1 report.
