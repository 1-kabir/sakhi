# Sakhi agent configuration (for the Sarvam console)

This folder holds the exact agent configuration that a human enters into the **Sarvam Voice Agents (Samvaad) console**. The Sarvam platform runs the call loop: Saaras v4 (ASR), `sarvam-105b-conversations` (LLM) and Bulbul (TTS). This repo only provides the hooks and tools the agent calls.

> Decision support for trained health workers. Not a medical device. Guidance and referral only, never diagnosis, never a dose.

## Files

| File | What to do with it in the console |
| --- | --- |
| `agent.config.json` | Reference: agent name, language list, hook and webhook wiring. |
| `instruction.md` | Paste into **Agent → Instruction**. |
| `greeting.md` | Paste into **Agent → Greeting**. |
| `variables.input.json` | Create each variable on the **Variables → Input** tab (name, default). |
| `variables.output.json` | Create each variable on the **Variables → Output** tab (name, type, extraction prompt). |
| `tools/get_household_context.json` | Create API tool `get_household_context` (**During conversation**, POST). |
| `tools/check_red_flags.json` | Create API tool `check_red_flags` (**During conversation**, POST). |
| `tools/save_visit_note.json` | Create API tool `save_visit_note` (**During conversation**, POST). |
| `hooks.json` | Create the **on-start hook** and the **on-end hook**, plus the **saved webhook** in Settings → Webhooks. |
| `knowledge-base/*.md` | Upload each file to **Knowledge base** (3 flows + role/guardrails). |
| `tests/test-cases.md` | Manual test cases for **Tests** in the console. |

## Setup order in the Sarvam console

1. Create the agent. Name it `Sakhi - ASHA voice copilot`. Choose languages `en-IN`, `hi-IN`, `bn-IN` (English, Hindi, Bengali only in this batch). Pick a Bulbul voice that sounds warm and clear in all three languages.
2. Paste `instruction.md` into **Instruction** and `greeting.md` into **Greeting**.
3. Add the input variables from `variables.input.json` (use the listed defaults). Add the output variables from `variables.output.json` with their data types and extraction prompts.
4. Save the API tool bearer token as a Sarvam **Secret** named `SAKHI_TOOL_TOKEN` (Settings → Secrets). It must equal the backend env var `SAKHI_TOOL_TOKEN`. Never type the token into a tool field in plain text.
5. Create the three API tools from `tools/*.json`. Endpoint base URL: your deployed backend origin, for example `https://sakhi-backend.example.com`.
   - Method: `POST`.
   - Auth: **Bearer token**, referencing the secret `SAKHI_TOOL_TOKEN`.
   - Body: JSON, with the fields listed in each tool file. In the tool editor, type `@` and pick **User Identifier**, **Call Transcript**, **Interaction ID**, **Call Length** for the call-context fields.
   - Set **Max wait** to 6 seconds and **If it fails** to the text in the tool file.
   - Enable the tool on the agent, and reference it in the instruction as `call tool:get_household_context`, `call tool:check_red_flags`, `call tool:save_visit_note` (the syntax shown in the Sarvam docs).
6. Upload the `knowledge-base/*.md` files to **Knowledge base**.
7. Create the **on-start hook**: POST to `https://<backend>/hooks/call-start`. Map the JSON response fields to the input variables with the same names (see `hooks.json`).
8. Create the **on-end hook**: POST to `https://<backend>/hooks/call-end`. Send the call variables from `hooks.json`. Note: `/hooks/call-end` requires the Sarvam signature headers. If your on-end hook cannot send `Sarvam-Signature` / `Sarvam-Timestamp`, use the **saved webhook** (Settings → Webhooks) instead, which is always signed. The saved webhook sends the full payload documented in `docs/specs/api.md`.
9. In Settings → Webhooks, add a saved webhook with the callback URL `https://<backend>/hooks/call-end`. Copy the signing secret once and store it as the backend env var `SARVAM_WEBHOOK_SECRET` (include the `whsec_` prefix).
10. Create an **Inbound** deployment with a Sarvam-rented phone number, the agent version, the on-start hook, and the saved webhook. Commit a version of the agent before deploying.
11. Run the test cases in `tests/test-cases.md` in the console test agent, then place a real test call.

## Backend env vars the agent depends on

See `.env.example` at the repo root: `SAKHI_TOOL_TOKEN`, `SARVAM_WEBHOOK_SECRET`, `PORT`, `DB_PATH`.
