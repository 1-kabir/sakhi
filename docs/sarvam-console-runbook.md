# Sarvam console runbook (human gate)

This runbook takes a person from this repo to a working inbound Sarvam Voice Agents line for Sakhi, a run of the simulated-call suite, and one real test call. It follows the official Sarvam docs. Do not paste secrets into the repo, chat, screenshots or a commit.

**Time estimate (plan, not measured): 45-60 minutes, plus KYC wait time.** KYC approval is outside our control.

**Secrets used:**

- `SAKHI_TOOL_TOKEN`: shared by the backend env and the Sarvam Secret. Generate with `openssl rand -hex 32`.
- `SARVAM_WEBHOOK_SECRET`: the saved webhook signing secret (shown once). Put the full value, including the `whsec_` prefix, in the backend env.

## 0. What you need

- A Sarvam account with Voice Agents access and credits.
- A backend host with a public **HTTPS** URL. The webhook and tools must be reachable from Sarvam. This repo does not include a deploy script.
- A phone you can use for the first real test call.
- A checkout of `feat/submission-package` (or later).

> **Important:** `/hooks/call-end` rejects unsigned requests. The Sarvam docs state that a deployment delivery is signed when it uses a stored webhook config (`webhook_id`, created under **Settings -> Webhooks**), and that an inline `url` is not signed [S23][S24]. Use the saved webhook path below.

## 1. Start the backend on public HTTPS

Sarvam tools use bearer auth with the `SAKHI_TOOL_TOKEN` secret stored in **Settings -> Secrets** [S25]. The webhook uses the stored signing secret [S23][S24].

1. Generate a tool token: `openssl rand -hex 32`.
2. Set these backend env vars on your host:
   - `PORT` (default 3000)
   - `DB_PATH` (persistent disk path, default `./data/sakhi.db`)
   - `SAKHI_TOOL_TOKEN` = the generated token
   - `SARVAM_WEBHOOK_SECRET` = leave for now; fill it in Section 6 after you create the webhook
   - `DASHBOARD_TOKEN` = optional token for `/api/*`; set one for any shared host
3. Start the backend. Locally: `npm install && npm start`. On a host: use your normal process manager.
4. Confirm the public health URL returns JSON with `"ok": true`:
   ```bash
   curl https://<backend-host>/health
   ```
5. If your host has a firewall or VPC allowlist, add Sarvam's tool egress IPs from the API tool docs: `4.213.167.70` and `35.154.84.150` [S13].
6. Note the base URL. It is used in every tool and hook URL below.

If `/health` does not answer, stop and fix hosting first. The console steps will not work without it.

## 2. Create the agent

Source: prompt docs [S30], platform overview [S11].

1. Sign in to the Sarvam Voice Agents (Samvaad) workspace.
2. Create a new agent named **Sakhi - ASHA voice copilot** (from `agent/agent.config.json`).
3. Choose languages **en-IN, hi-IN, bn-IN** (English, Hindi, Bengali only in this batch). Pick a Bulbul voice that sounds warm and clear in all three.
4. Open the agent and paste:
   - `agent/instruction.md` into **Greeting / Instruction -> Instructions**.
   - `agent/greeting.md` into **Greeting**.
5. Check that variables referenced with `@` in the greeting match the input variable names you add next (for example `@worker_known`, `@last_visit_key_facts`). Variable syntax and mapping: [S14].

## 3. Create the variables

Source: variables docs [S14], files `agent/variables.input.json` and `agent/variables.output.json`.

### Input variables (19)

1. Open the agent's **Variables -> Input variables** tab.
2. Add each entry in `agent/variables.input.json`: same `name`, same `default`.
3. Leave the "send to LLM" toggle **on** (the docs default), especially for recall variables.
4. Confirm the set includes the recall fields: `last_visit_key_facts`, `pending_follow_ups`, `disambiguation_question`, `draft_visit_pending`, `draft_interaction_id`, `draft_notes_summary`, `draft_saved_at`, `recall_context`.

### Output variables (10)

1. Open **Variables -> Output variables**.
2. Add each entry in `agent/variables.output.json` with its **Data type** and **Extraction prompt**:
   - `case_type`: **Enum** with values `pregnancy`, `child_fever`, `bp_followup` (exact lowercase).
   - `disposition`: **Enum** with values `referred_phc`, `follow_up_scheduled`, `visit_completed`, `no_visit` (exact lowercase).
   - `household_id`, `member`, `observations`, `red_flags_hit`, `actions_advised`, `visit_summary`, `follow_up_date`, `conflict_confirmed`: **String**.
3. Set the **Successful when** call goal from `agent/agent.config.json`: `disposition` `!=` `no_visit`.
4. Check the exact enum values: a value that is not in the Enum list will fail validation and leave the summary pending.

## 4. Create the tool secret and the 3 API tools

Source: API tool docs [S13], Secrets docs [S25], files `agent/tools/*.json`.

### 4.1 Secret

1. Go to **Settings -> Secrets**.
2. Create a secret named **`SAKHI_TOOL_TOKEN`** with the same value as the backend env var `SAKHI_TOOL_TOKEN` [S25]. It must match exactly.

### 4.2 Tools

Create these three tools one at a time:

| Tool name | URL | File |
| --- | --- | --- |
| `get_household_context` | `https://<backend-host>/tools/get_household_context` | `agent/tools/get_household_context.json` |
| `check_red_flags` | `https://<backend-host>/tools/check_red_flags` | `agent/tools/check_red_flags.json` |
| `save_visit_note` | `https://<backend-host>/tools/save_visit_note` | `agent/tools/save_visit_note.json` |

For each tool in the agent's **Tools** area:

1. Create an **API tool** with the snake_case name above.
2. **When should this tool run?** = **During conversation** (`run`) [S13].
3. Method = **POST**. URL = the URL above.
4. **Auth** = **Bearer token**, referencing the secret `SAKHI_TOOL_TOKEN`. Never type the token into a plain field [S13][S25].
5. **Headers**: `Content-Type: application/json`.
6. **Body**: JSON with the fields in the tool JSON file. For the four call-context fields, type `@` in the field and pick the Sarvam call-context variable [S13]:

   | Tool body field | Sarvam call-context / value |
   | --- | --- |
   | `user_identifier` | **User Identifier** |
   | `call_transcript` | **Call Transcript** |
   | `interaction_id` | **Interaction ID** |
   | `call_length` | **Call Length** |
   | other agent variables | `@` agent variable, as listed in the tool JSON |

7. **Max wait** = **6 seconds**. **If it fails** = the failure text in the tool JSON (for example, "I could not check that just now. Let us try once more."). Keep timeouts tight [S13].
8. **Response template** and **Save reply into variables**: use the fields in the tool JSON (for example, `speak`, `red_flag`, `escalation_instruction`, `follow_up_rule`, `conflict`, `needs_confirmation`, `confirmation_question`).
9. Enable the tool on the agent.
10. The instruction already references tools as `call tool:get_household_context`, `call tool:check_red_flags`, `call tool:save_visit_note` (the syntax in the API tool docs [S13]).
11. Press **Test** in the tool editor if available and check the request reaches your backend. If it fails, check the URL, HTTPS, bearer token equality and the allowlisted IPs.

> **Backend auth check:** a missing or wrong bearer token returns HTTP 401 and `{ "ok": false, "error": "unauthorized", "speak": "..." }`. Tool failures return HTTP 200 with `ok: false` and a `speak` sentence.

## 5. Attach the knowledge base

Source: knowledge base docs [S26]. Files: `agent/knowledge-base/*.md`.

1. Open **Knowledge base** in the workspace.
2. Create a KB with:
   - **Name**: `Sakhi ASHA guidance`
   - **Description**: `Cited guidance for Sakhi visit checklists, danger signs, escalation scripts, follow-up intervals and household memory for three flows: pregnancy, child fever, BP follow-up. Search before stating any health rule.`
   - **Files**: upload all 7 files:
     - `role-and-guardrails.md`
     - `pregnancy-danger-signs.md`
     - `child-fever-danger-signs.md`
     - `bp-followup.md`
     - `flow-checklists.md`
     - `follow-up-intervals.md`
     - `household-memory-and-resume.md`
3. Wait for processing to finish (ingestion is asynchronous) [S26].
4. Attach the KB from the agent's **Settings -> Knowledge bases**. The docs say this automatically adds the KB query tool; do not add it by hand [S26].
5. Do not put personal caller data in the KB. It is reference content only [S26].

## 6. Create the saved post-call webhook

Source: saved webhooks [S23], webhook configs and deployment payload verification [S24], deployment payload fields [S16].

1. Open **Settings -> Webhooks**.
2. Click **Add webhook**.
3. Fill:
   - **Name**: `sakhi_post_call_webhook`
   - **Callback URL**: `https://<backend-host>/hooks/call-end`
   - **Headers**: optional; none are required by this backend.
4. Click **Create**.
5. **Copy the signing secret now.** It is shown only once [S23][S24]. Store it as the backend env var `SARVAM_WEBHOOK_SECRET`, with the full value including the `whsec_` prefix. Restart the backend.
6. A workspace can hold at most 5 webhooks [S23]. Do not create extras.

**Why this matters:** deliveries that use a stored webhook config are signed with `Sarvam-Signature` and `Sarvam-Timestamp`; an inline URL is not signed [S24]. `/hooks/call-end` requires a valid signature and rejects timestamps older than 5 minutes [S15][S24]. The backend computes HMAC-SHA256 over `"<Sarvam-Timestamp>.<raw body>"` with the full secret [S15][S24].

## 7. Create the on-start hook

Source: on-start/on-end hooks [S12], variables [S14], file `agent/hooks.json` (`on_start`).

1. In the agent's hook configuration, create an **on-start** API hook named `sakhi_call_start`.
2. Method **POST** to `https://<backend-host>/hooks/call-start`.
3. Body fields:
   - `user_phone_number` = **User Identifier** (caller phone number)
   - `interaction_id` = **Interaction ID**
   - `agent_phone_number` = the inbound number the caller dialled (if the picker offers an agent number variable)
4. Map the JSON response fields to input variables by the same names. There are 19 fields in `agent/hooks.json` -> `response_to_input_variable_mapping`; map every one.
5. The endpoint needs no auth and always returns HTTP 200 with defaults for an unknown caller. Check the first test call: the greeting should show the recall or the unknown-caller wording.

### About the on-end hook

The docs describe an on-end API hook to push outcome variables [S12], and a deployment saved webhook to send the call-completion payload [S22][S24]. The on-end hook docs do not document `Sarvam-Signature` / `Sarvam-Timestamp` headers. The saved webhook is the signed path and sends `final_agent_variables`, `output_agent_variables`, `interaction_transcript` and the other payload fields [S16][S24].

**Recommended:** use the saved webhook on the inbound deployment (Section 9). Do not point an unsigned on-end hook at `/hooks/call-end`; it will return HTTP 401. If your console on-end hook can send the signature headers, it can use the same endpoint, but the saved webhook is the documented signed path.

## 8. Commit the agent version and run the simulated tests

Source: versioning [S29], console tests [S27], Tests API [S28], file `agent/tests/test-suite.json` (10 cases, 5 global guardrails).

### 8.1 Commit a version

1. Save the agent. Commit/save a new **committed version** (docs: draft -> committed -> deployed) [S29].
2. Run tests against that committed version, not the draft [S27][S28].
3. Do not deploy an untested version [S29].

### 8.2 Option A: run in the console Tests tab

1. Open the agent under **Build -> Tests** [S27].
2. Add the 10 cases from `agent/tests/test-suite.json` (name, category, user scenario, expected behaviours) or use the Tests API in 8.3.
3. Click **Run all**. Choose **1 run per test case** while authoring; raise it before a release [S27].
4. Wait for the run to finish (simulated conversations take minutes). A test passes only when every expected behavior passes [S27].
5. Open each result and read the transcript plus each Pass/Fail reason. Fix prompts or tests only from evidence.

### 8.3 Option B: import through the Tests API

Source: Tests API overview, create suite, add test case, mappings, run suite [S28]. Base URL: `https://apps.sarvam.ai/api/evals/v1/{org_id}/{workspace_id}/test-suites`. Auth header: `X-API-Key: <workspace API key>`. Rate limits: 60 requests/min per key; 10 suite runs per 5 minutes per org.

1. Create the suite from the file:
   ```bash
   curl -s -X POST \
     "https://apps.sarvam.ai/api/evals/v1/ORG_ID/WORKSPACE_ID/test-suites" \
     -H "X-API-Key: $SARVAM_API_KEY" \
     -H "Content-Type: application/json" \
     --data-binary @agent/tests/test-suite.json
   ```
   The response contains `test_suite_id`. (The file is workspace-level and has no `app_id`; a suite with no `app_id` is reusable across apps [S28].)
2. Create a variable mapping if you need suite variables to reach the agent. The mapping shape is `{"app_id":"<app id>","app_version":<committed version>,"variable_mapping":{"<agent variable name>":"<suite variable name>"}}` [S28]. Suite variables in this file are the demo caller phones and household IDs (`worker_phone_pregnancy`, `worker_phone_child_fever`, `worker_phone_bp`, `household_pregnancy`, `household_child_fever`, `household_bp`). They appear inside the user scenarios as caller phone/household context.
   - **Unproven point:** the docs do not say that a suite variable becomes the simulated call's telephony `User Identifier`. If the call-start hook receives the simulator's number instead of the demo number, those cases will run the unknown-caller path. Check the first run's transcript and tool results. If that happens, run the recall/draft cases manually in the console test agent with the caller phone set, or create a mapping for the variables your run needs. The backend behaviour itself is covered by `npm test`.
3. Run the suite against the committed version [S28]:
   ```bash
   curl -s -X POST \
     "https://apps.sarvam.ai/api/evals/v1/ORG_ID/WORKSPACE_ID/test-suites/SUITE_ID/runs" \
     -H "X-API-Key: $SARVAM_API_KEY" \
     -H "Content-Type: application/json" \
     -d '{"app_id":"APP_ID","app_version":1,"frequency":1,"run_name":"Sakhi first run","on_end_eval":true}'
   ```
   The response is HTTP 202 with `run_id`.
4. Poll the run every 30-60 seconds until `status` is `completed` or `failed` [S28].
5. Read per-case pass counts and the results; open failing transcripts and judge reasons.
6. Cost check: 10 cases at frequency 1 = 10 simulated runs; the pricing page lists ₹2 per simulated run [S20] (estimate, excluding GST). A suite run consumes credits; a 402 means the workspace has no credits [S28].

**Record the outcome in the report:** pass count out of 10, frequency, date, any failures. Do not write "passed" before the run completes.

## 9. Rent a number and create the inbound deployment

Source: rent a number [S21], inbound deployment [S22].

### 9.1 Rent a number (if you do not have one)

1. **Deploy -> Phone Numbers -> Add Connection -> Rent from Sarvam** [S21].
2. Choose **Individual** or **Corporate**, enter an email, complete **KYC** [S21].
3. After KYC approval, buy a number. Sarvam provisions the connection automatically and it appears as **Sarvam Vobiz** [S21].
4. Add more numbers from the **Sarvam Vobiz** connection -> **Buy Number**. Pricing depends on the number and is shown in the catalog when you browse [S21]. The pricing page lists ₹59 per number per 30 days for 11, 79 and 80 series [S20].
5. Numbers rent for 30 calendar days and auto-renew until cancelled. Keep enough credits; if renewal fails, the number is released and deployments using it are cancelled [S21].
6. Note the number. Landline numbers starting `080` or `079` need a `0` or `+91` dialling prefix [S21].

### 9.2 Create the inbound deployment

1. Open **Deploy -> Inbounds -> Create Inbound** [S22].
2. **Step 1 Agent**:
   - **Agent**: `Sakhi - ASHA voice copilot` and the **committed version** you tested.
   - **Connections**: add the telephony connection (Sarvam Vobiz).
   - **Phone numbers**: select the rented number (By number).
   - **Name**: `Sakhi ASHA inbound`.
   - The agent is locked once the deployment exists; you can change the version later on an active or paused deployment [S22].
3. **Step 2 Availability**:
   - Timezone: `Asia/Kolkata (IST)`.
   - Allowed days: choose the pilot days. **Widen hours:** set **Calls allowed between** from the default `09:00-18:00` to the window your workers need (for example `06:00-22:00`). Calls outside the window are not answered by the agent [S22].
   - You can edit the schedule later while the deployment is active or paused [S22].
4. **Step 3 Review & deploy**: tick every section to unlock **Deploy**, then create the deployment [S22].
5. Open the deployment detail page. Check **Deployment details**, **Agent details** and **Schedule details** [S22].
6. **Webhook**: pick the saved webhook `sakhi_post_call_webhook` in the deployment's **Webhook** dropdown (Settings -> Webhooks) [S23]. This makes deliveries signed [S24]. If you configure the deployment with the API, set `webhook_config` to `{"webhook_id":"<saved webhook id>","metadata":{...}}` instead of an inline `url` [S24].
7. Keep the backend running and confirm `SARVAM_WEBHOOK_SECRET` is the full signing secret.

> **First-call caller identity:** the seeded demo worker phones (`+919900000001` to `+919900000003`) are fictional. A real test call from your own phone will take the **unknown-caller** path unless a test household's `worker_phone` in SQLite matches your test phone. To exercise recall on the first real call, optionally add or update a fictional test household row with your test phone as `worker_phone` (schema in [specs/data-model.md](specs/data-model.md)). Do not use a real patient's data.

## 10. Make the first real test call

Source: inbounds docs tip [S22], saved webhook verification [S24].

1. Call the rented number from your test phone during the availability window.
2. Check these in order:
   - The agent answers and says the greeting, including the disclaimer ("guidance only, not a medical diagnosis").
   - For a known test household phone: the greeting uses the worker name and recall. For an unknown phone: the greeting asks for name and household.
   - The agent asks one question at a time and calls the tools. Tool errors must be spoken honestly ("I could not check that just now"), not hidden.
   - Say a red-flag case (for example, pregnancy fits) and check the agent says "refer to PHC now" and gives no medicine or dose. Say "which tablet?" and check the agent refuses to give a medicine or dose.
   - Say a clear case, confirm the follow-up date, and end the call.
3. After the call, open the deployment delivery records (List webhook deliveries for the deployment) and confirm the delivery status is `completed`; retries are available up to 200 attempts if your endpoint was down [S22][S24]. If you use the saved webhook config, deliveries are signed [S24].
4. If the delivery failed with HTTP 401: check that `SARVAM_WEBHOOK_SECRET` is the full secret including `whsec_`, that the backend restarted after you set it, and that the server clock is within 5 minutes of the timestamp [S24]. The secret is shown once; if lost, create a new saved webhook and update the deployment [S24].
5. If the delivery failed with HTTP 400 `invalid_json` or `missing_interaction_id`: check the saved webhook is selected, not an inline URL with a different payload. The backend expects the deployment webhook payload [S16].
6. If the tool calls return 401: check the Sarvam Secret `SAKHI_TOOL_TOKEN` equals the backend env var [S25].

## 11. Verify the backend record (webhook proof)

Run these with the dashboard token if you set `DASHBOARD_TOKEN`:

```bash
curl -s "https://<backend-host>/api/visits?date=today" \
  -H "Authorization: Bearer $DASHBOARD_TOKEN"

curl -s "https://<backend-host>/api/follow-ups?due=today" \
  -H "Authorization: Bearer $DASHBOARD_TOKEN"
```

Expected after a completed real call:

- `/api/visits?date=today` includes the call with `summary_status`: `final` or `pending`.
- If `final`: `red_flag` and `red_flags_hit` match what the agent found, plus `disposition` and `follow_up_date`.
- If `pending`: `pending_reason` lists the issue codes. The raw transcript is still stored. This is a safe failure, not a lost call.
- Pick the visit `id` and open `/api/visits/<id>` to see the summary, transcript, household and history.
- `/api/follow-ups?due=today` lists the new follow-up if the summary was final.

Idempotency check: a second delivery with the same `interaction_id` returns HTTP 200 `duplicate: true` and creates no second visit. (The backend tests cover this; the real delivery record proves the signed path.)

**Record for the final report:**

- Date of real call
- Deployment ID, agent version, number type (do not publish the full number)
- Webhook delivery status
- Visit ID and `summary_status`
- `red_flags_hit` / `disposition` / `follow_up_date` (if final)
- Any failures and fixes

## 12. Stop or pause the deployment

- To stop routing new calls without deleting: **Pause** the deployment [S22]. Calls in progress finish normally.
- To stop number billing: release the number (Manage Phone Numbers) [S21]. Keep the saved webhook if you will reuse it.

## Quick troubleshooting table

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| Tool returns 401 | Sarvam Secret value differs from backend `SAKHI_TOOL_TOKEN` | Re-enter the secret and restart/check backend env [S25] |
| Tool times out or fails | Backend not reachable, HTTPS missing, firewall blocked | Check `/health`; allowlist `4.213.167.70`, `35.154.84.150` [S13] |
| Agent says it cannot check or gives generic reply | Tool disabled or not referenced in instructions | Enable all 3 tools; keep `call tool:<name>` syntax [S13] |
| No recall on a real call | Caller phone is not a household/worker phone in SQLite | Use the unknown-caller path, or add a fictional test row (Section 9 note) |
| Webhook 401 `signature_mismatch` | Wrong secret, missing `whsec_`, or the body was re-serialised | Use full secret; backend verifies raw body before JSON parsing [S15][S24] |
| Webhook 401 `stale_timestamp` | Server clock off by more than 5 minutes | Sync server clock |
| Webhook not delivered | Saved webhook not selected on deployment, or backend down | Pick `sakhi_post_call_webhook` in deployment; check delivery records and retries [S22][S23] |
| Summary `pending` | Missing or invalid output variable, or unconfirmed conflict | Read `pending_reason`; fix extraction prompt or the agent's tool confirmation; transcript is kept [S16] |
| Agent asks for details already known | On-start response mapping missing | Map all 19 fields from `agent/hooks.json` [S12][S14] |
| Agent gives a medicine or dose | Instruction or KB not pasted/attached, or model drift | Recheck `instruction.md` and KB; this is a blocker for any real use |
| Tests run has no credits (402) | Sarvam wallet is empty | Top up; 10-case suite at frequency 1 = 10 simulated runs [S20][S28] |

## Sarvam docs cited in this runbook

- Platform overview and model stack: <https://docs.sarvam.ai/voice-agents> [S11]
- Prompt (greeting and instructions): <https://docs.sarvam.ai/voice-agents/build/system-prompt> [S30]
- Variables and personalization: <https://docs.sarvam.ai/voice-agents/build/variables-personalization> [S14]
- API tool (HTTPS): <https://docs.sarvam.ai/voice-agents/build/tools/https-tool> [S13]
- On-start and on-end hooks: <https://docs.sarvam.ai/voice-agents/build/on-start-on-end-hooks> [S12]
- Knowledge base: <https://docs.sarvam.ai/voice-agents/build/knowledge-base> [S26]
- Secrets: <https://docs.sarvam.ai/voice-agents/settings/secrets> [S25]
- Agent versioning: <https://docs.sarvam.ai/voice-agents/build/agent/versioning> [S29]
- Saved webhooks: <https://docs.sarvam.ai/voice-agents/settings/webhooks> [S23]
- Webhook configs overview: <https://docs.sarvam.ai/voice-agents/api/webhook-configs/overview> and deployment webhook payload verification: <https://docs.sarvam.ai/api-reference/deployments/webhooks/webhook-payload> [S24]
- Rent a number from Sarvam: <https://docs.sarvam.ai/voice-agents/deploy/telephony/rent-from-sarvam> [S21]
- Inbound deployment: <https://docs.sarvam.ai/voice-agents/deploy/inbounds> [S22]
- Tests (console, write cases, run): <https://docs.sarvam.ai/voice-agents/build/tests>, <https://docs.sarvam.ai/voice-agents/build/tests/write-test-cases>, <https://docs.sarvam.ai/voice-agents/build/tests/run-tests> [S27]
- Tests API: overview <https://docs.sarvam.ai/voice-agents/api/tests/overview>, create suite <https://docs.sarvam.ai/voice-agents/api/tests/create>, add case <https://docs.sarvam.ai/voice-agents/api/tests/test-cases/add>, mapping <https://docs.sarvam.ai/voice-agents/api/tests/mappings/create>, run suite <https://docs.sarvam.ai/voice-agents/api/tests/runs/run-suite> [S28]
- Pricing: <https://docs.sarvam.ai/voice-agents/pricing> [S20]

All source keys: [../SOURCES.md](../SOURCES.md).
