'use strict';

const { openDb } = require('../src/db');
const { loadConfig } = require('../src/config');
const { createApp } = require('../src/app');
const { signWebhook } = require('../src/webhook-signature');

const TOOL_TOKEN = 'test-tool-token';
const WEBHOOK_SECRET = 'whsec_test_secret_123';
const DASHBOARD_TOKEN = 'test-dashboard-token';

async function startTestApp(options = {}) {
  const config = loadConfig({
    NODE_ENV: 'test',
    SAKHI_TOOL_TOKEN: TOOL_TOKEN,
    SARVAM_WEBHOOK_SECRET: WEBHOOK_SECRET,
    DASHBOARD_TOKEN: options.dashboardToken === undefined ? DASHBOARD_TOKEN : options.dashboardToken,
    DB_PATH: ':memory:',
  });
  const db = openDb(':memory:');
  const clock = options.clock || (() => new Date());
  const app = createApp({ config, db, clock });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;

  async function request(method, path, { body, headers = {} } = {}) {
    const init = { method, headers: { ...headers } };
    if (body !== undefined) {
      init.body = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
      if (!init.headers['content-type']) init.headers['content-type'] = 'application/json';
    }
    const res = await fetch(base + path, init);
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return { status: res.status, json, text };
  }

  function toolPost(toolName, body, token = TOOL_TOKEN) {
    const headers = {};
    if (token !== null) headers.authorization = `Bearer ${token}`;
    return request('POST', `/tools/${toolName}`, { body, headers });
  }

  function apiGet(path, token = DASHBOARD_TOKEN) {
    const headers = {};
    if (token !== null) headers.authorization = `Bearer ${token}`;
    return request('GET', path, { headers });
  }

  function callEnd(payload, { secret = WEBHOOK_SECRET, timestamp, signatureOverride, rawBody } = {}) {
    const body = rawBody !== undefined ? rawBody : JSON.stringify(payload);
    const headers = signWebhook(body, secret, timestamp);
    if (signatureOverride !== undefined) headers['Sarvam-Signature'] = signatureOverride;
    return request('POST', '/hooks/call-end', {
      body,
      headers: { ...headers, 'content-type': 'application/json' },
    });
  }

  const close = () => new Promise((resolve) => server.close(resolve));

  return { app, db, config, base, clock, request, toolPost, apiGet, callEnd, close, TOOL_TOKEN, WEBHOOK_SECRET, DASHBOARD_TOKEN };
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function validPregnancyCallPayload(overrides = {}) {
  const today = todayIso();
  return {
    app_id: 'test-app',
    app_version: 1,
    deployment_id: 'test-deployment',
    interaction_id: 'test-interaction-pregnancy-1',
    user_phone_number: '+919900000001',
    agent_phone_number: '+918000000000',
    duration: 96.4,
    final_agent_variables: {
      case_type: 'pregnancy',
      household_id: 'hh-demo-pregnancy',
      observations: {
        convulsions: false,
        vaginal_bleeding: false,
        severe_headache_blurred_vision: false,
        swelling_face_hands: false,
        reduced_fetal_movement: false,
        high_fever: false,
      },
      red_flags_hit: 'none',
      visit_summary: 'ANC check for Sunita Devi at 28 weeks. No danger signs reported. Follow-up planned.',
      disposition: 'follow_up_scheduled',
      follow_up_date: today,
    },
    output_agent_variables: {
      case_type: 'pregnancy',
      disposition: 'follow_up_scheduled',
      follow_up_date: today,
    },
    start_datetime: `${today}T10:00:00.000Z`,
    end_datetime: `${today}T10:01:36.000Z`,
    interaction_transcript: [
      { role: 'agent', en_text: 'Namaste, this is Sakhi. Any danger signs?', indic_text: null },
      { role: 'user', en_text: 'No bleeding, no fits, no headache.', indic_text: 'Nahi, koi bleeding nahi.' },
    ],
    metadata: { test: true },
    ...overrides,
  };
}

module.exports = { startTestApp, todayIso, validPregnancyCallPayload, TOOL_TOKEN, WEBHOOK_SECRET, DASHBOARD_TOKEN };
