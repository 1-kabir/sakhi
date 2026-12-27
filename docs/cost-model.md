# Cost model (estimate)

**Status: estimate, not a quote and not a vendor commitment.** Every price below comes from the official Sarvam Voice Agents pricing page, checked on **27 December 2026** [S20]. Prices and plan terms can change. Recheck [S20] before budgeting.

- Currency: Indian rupees (₹).
- All prices **exclude GST** [S20]. GST is not added here because the Sarvam page does not state a GST rate.
- The per-minute agent rate is **end to end**: platform, speech recognition, reasoning model and voice are included. There is no separate model or token charge [S20].
- Only connected calls are charged. Unanswered, busy or failed calls cost nothing [S20].

## Rates used (from [S20])

| Item | Rate | Billing rule |
| --- | --- | --- |
| Voice agent, pay as you go | ₹3.50 per minute | 60-second pulses; each call rounded up to whole pulses |
| Voice agent, Pro | ₹3.25 per minute | Minimum subscription ₹9,999 (comes back as credits) |
| Voice agent, Growth | ₹3.15 per minute | Minimum subscription ₹49,999 (comes back as credits) |
| Voice agent, Business | ₹3.00 per minute | Minimum subscription ₹1,99,999 (comes back as credits) |
| Sarvam telephony (Vobiz) | ₹0.20 per 30-second pulse | 30-second pulses, each rounded up |
| Phone number rental | ₹59 per number per 30 days | Rented numbers renew every 30 days until cancelled; the number catalog can show other prices |
| Simulated test run | ₹2 per run | Billed per simulated run; test runs are billed on top of call usage |

Notes from the docs:

- A 45-second call is 1 agent minute and 2 telephony pulses. A 61-second call is 2 agent minutes [S20].
- A minute is one 60-second pulse and each call is rounded up to whole pulses [S20].
- A rented number renews every 30 days. If credits cannot cover renewal, the number is released and deployments using it are cancelled [S20][S21].
- Number rental pricing can depend on the number; the catalog shows the price when you browse numbers [S21]. The rate table above uses the ₹59 rate from the pricing page for 11, 79 and 80 series [S20].
- Sarvam telephony is metered separately from agent minutes in 30-second pulses [S20].

## Worked example: one 3-minute visit call

A visit call lasts **3 minutes (180 seconds)**.

| Component | Calculation | Cost |
| --- | --- | ---: |
| Agent minutes | 180 s / 60 s = 3 pulses; 3 × ₹3.50 | ₹10.50 |
| Telephony (Sarvam Vobiz) | 180 s / 30 s = 6 pulses; 6 × ₹0.20 | ₹1.20 |
| **Variable cost per call (pay as you go)** | | **₹11.70** |
| Number rental, amortised | ₹59 / 20 calls per month (the visit volume used below) | ₹2.95 |
| **Fully loaded cost per call at that volume, dedicated number** | | **₹14.65** |

Excluding GST. If the number is shared by 10 ASHAs, the rental share is ₹0.59 per call, so the loaded cost is **₹12.29 per call** at 20 calls per month.

If the call lasts 3 min 1 s, agent billing becomes 4 pulses (₹14.00). Keep calls short and watch call length.

## Monthly cost per ASHA at a stated visit volume

**Stated volume (our planning assumption, not an official figure): 20 visit calls per month per ASHA, 3 minutes each = 60 agent minutes per ASHA per month.**

| Item | Calculation | Cost per ASHA per month |
| --- | --- | ---: |
| Agent minutes | 60 × ₹3.50 | ₹210.00 |
| Telephony | 20 × 6 pulses × ₹0.20 | ₹24.00 |
| Number rental, dedicated number per ASHA | ₹59 | ₹59.00 |
| **Total per ASHA per month, dedicated number** | | **₹293.00** |
| Number rental, one number shared by 10 ASHAs | ₹59 / 10 | ₹5.90 |
| **Total per ASHA per month, shared number** | | **₹239.90** |

Excluding GST. These are estimates based on stated assumptions, not observed usage or a quote.

If the monthly volume is different, the pay-as-you-go variable cost scales as:

```
agent cost     = calls × ceil(seconds / 60) × ₹3.50
telephony cost = calls × ceil(seconds / 30) × ₹0.20
```

## Multi-ASHA example: 100 ASHAs

Assume 100 ASHAs × 20 calls × 3 minutes = **2,000 calls and 6,000 agent minutes per month**. That volume falls in the Pro band on the pricing page (3,000 to 16,000 minutes per month) [S20]. The plan is per organisation, not per ASHA.

| Component | Pay as you go (₹3.50/min) | Pro (₹3.25/min) |
| --- | ---: | ---: |
| Agent minutes | 6,000 × ₹3.50 = ₹21,000 | 6,000 × ₹3.25 = ₹19,500 |
| Telephony (2,000 calls × 6 pulses × ₹0.20) | ₹2,400 | ₹2,400 |
| Number rental, 100 dedicated numbers (₹59 each) | ₹5,900 | ₹5,900 |
| Number rental, 10 shared numbers (₹59 each) | ₹590 | ₹590 |
| **Total, shared numbers** | **₹23,990** | **₹22,490** |
| **Total, dedicated numbers** | **₹29,300** | **₹27,800** |

- Pro has a minimum monthly subscription of ₹9,999, which comes back in full as credits [S20]. In this example the agent spend (₹19,500) is above the minimum.
- Excluding GST.
- This is a planning estimate only, not a quote. Actual calls vary in length, connect rate and number price.

## Simulated test runs

`agent/tests/test-suite.json` has **10 test cases**. At ₹2 per simulated run [S20]:

| Run choice | Simulated runs | Estimated test cost |
| --- | ---: | ---: |
| 10 cases, 1 run each | 10 | ₹20 |
| 10 cases, 2 runs each | 20 | ₹40 |

The Tests docs say a suite run executes every test case multiplied by the frequency, and each simulated run is billed [S20][S27]. Use 1 run per case while authoring and raise it before a release.

## What is excluded from this model

- GST (the Sarvam page says prices exclude GST [S20]).
- Backend hosting, database storage, backups and monitoring. Not priced here; self-hosted Node + SQLite can run on a small server, but we have no quote.
- SMS, WhatsApp or any outbound messaging. Out of scope.
- Engineering, training, supervision, devices and phone plans for workers.
- Price changes, number catalog differences and any Enterprise terms (custom pricing from 2 lakh minutes per month [S20]).

## Cost controls

1. Start on pay as you go below 3,000 minutes per month [S20].
2. Keep checklists short and one question at a time; agent billing rounds every call up to 60-second pulses.
3. Share a rented number across ASHAs where supervision allows; a dedicated number costs ₹59 per 30 days.
4. Use 1 simulated run per test case while editing; raise frequency only before release.
5. Track connected calls only; unanswered calls are not charged [S20].
6. Recheck [S20] and the number catalog [S21] before each procurement step.

## Sources

- [S20] Sarvam Voice Agents pricing: <https://docs.sarvam.ai/voice-agents/pricing> (checked 27 Dec 2026).
- [S21] Rent a phone number from Sarvam: <https://docs.sarvam.ai/voice-agents/deploy/telephony/rent-from-sarvam>.
- [S27] Sarvam tests docs: <https://docs.sarvam.ai/voice-agents/build/tests>, <https://docs.sarvam.ai/voice-agents/build/tests/run-tests>, <https://docs.sarvam.ai/voice-agents/api/tests/best-practices>.

All source keys are defined in [../SOURCES.md](../SOURCES.md).
