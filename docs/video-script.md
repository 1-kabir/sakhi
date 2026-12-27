# Video script draft (target: 3:30)

**Script only.** Total runtime: **3 minutes 30 seconds (210 s)**. Every segment has a time range. The segment from **1:30 to 2:40** must be a real, uncut phone call recorded after the console runbook is done. Until that recording exists, mark it `[PENDING REAL CALL]` and do not fill it with a simulated call presented as real.

**Story thread:** one fictional demo ASHA worker, **Meera**, on one household visit to **Sunita Devi**, a fictional `[DEMO]` pregnancy household at 28 weeks. Meera calls Sakhi the same way she would call any number. The call in the 1:30 segment is the story; the dashboard at 2:40 is the payoff.

**Captions note:** burn in English captions on all speech, including Hindi/Bengali lines translated to English in the caption. Put source keys on screen where a figure or health rule is spoken (`[S1]`, `[S2]`, `[S20]`). Label the call recording "Real test call, fictional demo household" and label any seeded dashboard data as `[DEMO]`. Keep captions at 2-3 lines max; do not cover the dashboard fields.

---

## Timed script

| Time | Segment | Visual | Audio / script | On-screen text / caption |
| --- | --- | --- | --- | --- |
| **0:00-0:15** | Hook + who ASHA is | Phone ringing on a simple table; quick cut to a map of India. No stock doctor imagery. | "An ASHA worker is India's frontline community health worker. About 1.03 million are in position, about one for every 1,000 people [S1][S2]. This is Sakhi: a copilot that answers her call — no app to install." | **Sakhi** / "Phone-first voice copilot for ASHA health workers" / `[S1]` `[S2]` (small, lower third) |
| **0:15-0:40** | Problem | Visual of a paper register, a phone, a checklist. | "An ASHA carries household visits, danger-sign checks and follow-ups on a phone she already has. A new app adds a login and a training day. And a missed danger sign, or a forgotten follow-up, can delay care. Sakhi fits the phone call." | "Phone-first. Not an app." / "Guidance only, not a diagnosis." |
| **0:40-1:05** | What Sakhi does | Three cards appear: "Pregnancy check", "Child fever", "BP follow-up". | "She calls one number. Sakhi guides three visit checklists, one question at a time. A fixed rule table — 32 rules, each cited to NHM and IHCI guidance — decides red flags. A red flag means refer to PHC now. Sakhi is guidance only, never a diagnosis, never a medicine or dose. And it remembers the household from the last call." | 3 flow names / "32 deterministic rules" / "Never a diagnosis. Never a dose." |
| **1:05-1:30** | Story setup | Meera (fictional actor or voice, labelled demo) holds a phone. On screen, a chyron: "Meera, demo ASHA / Sunita, demo household (fictional)". | "This is Meera, a fictional demo ASHA worker. Last time she checked Sunita, who is 28 weeks pregnant. Today she calls Sakhi for a follow-up visit." | "Fictional demo data. No real patient data." |
| **1:30-2:40** | **Uncut real call segment** (70 s) | **One continuous phone recording screen capture, no cuts.** Show the call timer and the agent's spoken turns in captions. If a real phone screen is not available, record audio + waveform; do not edit the conversation. | **`[REAL CALL RECORDING — PENDING]`** Record after Section 10 of the console runbook. Play the actual call from "Namaste" to the closing line. Do not add a voice-over that changes what happened. If the call has no red flag, keep it clear and show the clear result + follow-up. If the call has a red flag, keep it and show the referral wording. If the call fails, do not use it; record another and note it. | "Uncut real call • [date]" / "Demo household" / captions on all speech / "Guidance only, not a diagnosis." |
| **2:40-3:05** | Dashboard payoff | Screen capture of `GET /api/visits?date=today` and the visit detail JSON, then `/api/follow-ups`. Highlight `summary_text`, `red_flags_hit`, `disposition`, `follow_up_date`, and the follow-up row. | "After the call, a signed webhook stores the visit, the summary and the follow-up. The supervisor API shows today's visits with red flags and follow-ups due. If extraction is missing, the summary is marked pending and the transcript is kept — no call is lost." | `summary_status: final` (or `pending` with reason) / `follow_up_date` / "Dashboard API. UI comes later." |
| **3:05-3:20** | Guardrails and honest proof | Split screen: local test run output `154 tests, 154 pass`; one line: "Real call: shown above, recorded [date]" if done. Else text "Real call pending". | "The backend has 154 passing tests: rules, memory, resume, signatures and malformed extraction. A real Sarvam call has been recorded above [or: is still pending console setup]. The simulated-call suite and a field pilot are next." | "154/154 local tests pass" / "Simulated suite: [run date / pending]" / "No pilot or outcome claims yet." |
| **3:20-3:30** | Close | Logo + one line. | "Sakhi: a safe phone-first copilot for the workers who bring care home. Guidance only, not a medical device." | **Sakhi** / "Decision support for trained health workers. Not a medical device." |

**Total: 0:00 to 3:30 = 210 seconds. Meets the <= 3:30 limit.**

## Production rules

1. **ASHA explained in the first 15 seconds.** The hook names ASHA and her role before the product.
2. **One story thread.** Meera and Sunita run from setup to call to dashboard. Do not jump to a second unrelated case.
3. **Uncut real call.** The 1:30-2:40 segment is one continuous real call. No cuts, no re-voicing, no synthetic speech pretending to be a call. Label it as a real test call with a fictional demo household. If the only call available is simulated, do not put it in this segment; move the segment to "coming next" and state that a real call is pending.
4. **Dashboard payoff.** Show the actual API response from the same call (same `interaction_id` / date). Blur any phone numbers, tokens and secrets. Demo callers are fictional; still hide any real test phone number.
5. **No invented claims.** Do not say "saves hours", "reduces deaths", "X workers use Sakhi" or any outcome figure. There is no pilot data.
6. **Cite on screen.** Put `[S1]`, `[S2]` for workforce facts; `[S20]` if any cost figure is spoken. Health rules on screen come from [../SOURCES.md](../SOURCES.md).
7. **Language.** If the real call is in Hindi or Hinglish, caption the English meaning and keep the original audio. Do not dub over the real call.
8. **Length check.** Read the script aloud with a timer before recording. If the real call is longer than 70 seconds, shorten the 0:40-1:05 section first; never cut the real call segment to make it fit.
9. **Safety wording.** Say "guidance only, not a medical diagnosis" at least once in the first 30 seconds and once in the close. Never show a medicine name or dose.

## Source notes used in this script

- [S1] about 1.03 million ASHAs in position as on 30 June 2025; [S2] norm of one ASHA per 1,000 population.
- [S20] Sarvam pricing, if cost appears: 3-minute pay-as-you-go call about ₹11.70 variable, estimate, excluding GST (see [cost-model.md](cost-model.md)).
- Repo test count: 154/154 (`npm test`). Re-check before recording; update the script if the count changes.
- Console real-call steps: [sarvam-console-runbook.md](sarvam-console-runbook.md).
