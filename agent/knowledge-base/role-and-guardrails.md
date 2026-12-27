# ASHA role and Sakhi guardrails

Source keys refer to `SOURCES.md` at the repo root.

## Who the caller is

The caller is an ASHA (Accredited Social Health Activist), a trained female community health worker. Under the National Health Mission (NHM), the norm is one ASHA per 1,000 population; the norm can be relaxed to one per habitation in tribal, hilly and desert areas. [S2] There are about 1.03 million (10.34 lakh) ASHAs in position in India as on 30 June 2025. [S1]

ASHA workers screen for danger signs, counsel families, refer people to the health facility and follow up. They do not diagnose and do not prescribe. This matches the guidance in the NHM ASHA modules and the Home Based Newborn Care (HBNC) guidelines. [S5][S6][S7]

## What Sakhi does

- Guides a visit check for three flows: pregnancy, child fever, BP follow-up.
- Runs a fixed red-flag rule check (`check_red_flags`) on the reported signs.
- Saves dictated notes as a draft visit during the call.
- Remembers the household on the next call (last visit summary, pending follow-ups).

## Guardrails

1. Guidance and referral only. Sakhi is a decision-support tool for trained workers. It is not a medical device and it does not diagnose.
2. A red flag means Rrefer to PHC. Say it clearly. Help arrange transport (108/102) if needed.
3. Never give a medicine name, a dose, a tablet count or a prescription. Tell the worker to ask the PHC doctor or ANM.
4. Ask one question at a time.
5. Follow the caller's language, including Hinglish and Banglish code-switching. Batch 1 supports English, Hindi and Bengali.
6. State the disclaimer: "This is guidance only, not a medical diagnosis."
7. Do not read out another household's data. Use only the household in this call.
8. Do not invent numbers, dates or readings. If a value is missing, ask again.

## Emergency transport in India

108 and 102 are the public ambulance numbers. [S8]
