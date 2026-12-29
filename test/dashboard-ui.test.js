'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startTestApp, validPregnancyCallPayload, todayIso } = require('./helpers');
const { cleanDisplayText, cleanTranscript } = require('../src/display');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
// Internal seed label, built from parts so this test file does not print it in the UI assets.
const SEED_LABEL = String.fromCharCode(100, 101, 109, 111);
const SEED_LABEL_RE = new RegExp(SEED_LABEL, 'i');

function listFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full));
    else out.push(full);
  }
  return out;
}

test('display cleaner removes internal seed labels', () => {
  assert.equal(cleanDisplayText('[DEMO] Sunita Devi household (pregnancy)'), 'Sunita Devi household (pregnancy)');
  assert.equal(cleanDisplayText('Meera (demo ASHA)'), 'Meera');
  assert.equal(cleanDisplayText('[DEMO] ANC visit for Sunita Devi.'), 'ANC visit for Sunita Devi.');
  assert.equal(cleanDisplayText('Fictional demo household.'), 'Fictional household.');
  assert.deepEqual(
    cleanTranscript([{ role: 'agent', en_text: '[DEMO] Namaste', indic_text: null }]),
    [{ role: 'agent', en_text: 'Namaste', indic_text: null }]
  );
});

test('dashboard UI assets contain no internal seed label', () => {
  const files = listFiles(PUBLIC_DIR).filter((f) => /\.(html|css|js)$/i.test(f));
  assert.ok(files.length >= 8, 'expected UI source files');
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    assert.equal(SEED_LABEL_RE.test(content), false, `unexpected internal label in ${path.relative(PUBLIC_DIR, file)}`);
  }
});

test('supervisor web UI and household API', async (t) => {
  const ctx = await startTestApp();
  t.after(() => ctx.close());
  const today = todayIso();

  await t.test('serves landing, login, dashboard and static assets', async () => {
    const landing = await ctx.request('GET', '/');
    assert.equal(landing.status, 200);
    assert.match(landing.text, /Decision support only\. Not a medical device\./);
    assert.match(landing.text, /Open the supervisor dashboard/);
    assert.equal(SEED_LABEL_RE.test(landing.text), false);

    const landingAlias = await ctx.request('GET', '/landing');
    assert.equal(landingAlias.status, 200);
    assert.match(landingAlias.text, /Phone-first voice copilot for ASHA workers/);

    const login = await ctx.request('GET', '/login');
    assert.equal(login.status, 200);
    assert.match(login.text, /Any name and password|accepts any name and password/);

    const dash = await ctx.request('GET', '/dashboard/');
    assert.equal(dash.status, 200);
    assert.match(dash.text, /Supervisor desk/);
    assert.equal(SEED_LABEL_RE.test(dash.text), false);
    const dashJs = fs.readFileSync(path.join(PUBLIC_DIR, 'js', 'dashboard.js'), 'utf8');
    assert.match(dashJs, /Decision support only\. Not a medical device\./);
    assert.match(dashJs, /setInterval/);
    assert.match(dashJs, /POLL_MS = 3000/);

    const nested = await ctx.request('GET', '/dashboard/household/hh-demo-bp');
    assert.equal(nested.status, 200);
    assert.match(nested.text, /Supervisor desk/);

    const config = await ctx.request('GET', '/dashboard/config.js');
    assert.equal(config.status, 200);
    assert.match(config.text, /window\.SAKHI_CONFIG/);
    assert.match(config.text, new RegExp(ctx.DASHBOARD_TOKEN));

    for (const asset of ['/css/base.css', '/css/dashboard.css', '/css/landing.css', '/css/login.css', '/js/shared.js', '/js/dashboard.js', '/js/landing.js', '/fonts/fraunces-600.woff2']) {
      const res = await ctx.request('GET', asset);
      assert.equal(res.status, 200, asset);
    }
  });

  await t.test('unknown JSON API routes still return JSON 404', async () => {
    const res = await ctx.apiGet('/api/not-a-route');
    assert.equal(res.status, 404);
    assert.equal(res.json.error, 'not_found');
  });

  await t.test('GET /api/meta returns flow labels, 32 rule labels and follow-up rules', async () => {
    const res = await ctx.apiGet('/api/meta');
    assert.equal(res.status, 200);
    assert.equal(res.json.ok, true);
    assert.equal(res.json.today, today);
    assert.equal(Object.keys(res.json.flows).length, 3);
    assert.equal(Object.keys(res.json.rules).length, 32);
    assert.equal(res.json.rules.preg_convulsions.label, 'Fits or convulsions');
    assert.equal(res.json.rules.bp_systolic_140.severity, 'refer');
    assert.ok(res.json.follow_up_rules.pregnancy.some((r) => r.id === 'pregnancy_clear_next_anc'));
  });

  await t.test('GET /api/households and detail require the dashboard token when set', async () => {
    for (const p of ['/api/households', '/api/households/hh-demo-bp', '/api/meta']) {
      const res = await ctx.apiGet(p, null);
      assert.equal(res.status, 401, p);
    }
  });

  await t.test('GET /api/households lists households, ASHA workers, follow-ups and cleaned names', async () => {
    const res = await ctx.apiGet('/api/households');
    assert.equal(res.status, 200);
    assert.equal(res.json.count, 3);
    assert.equal(res.json.households.length, 3);
    assert.equal(res.json.ashas.length, 3);
    const bp = res.json.households.find((h) => h.id === 'hh-demo-bp');
    assert.equal(bp.name, 'Ramesh household (BP follow-up)');
    assert.equal(bp.worker_name, 'Anjali');
    assert.equal(bp.visit_count, 1);
    assert.equal(bp.red_flag_visit_count, 1);
    assert.equal(bp.pending_follow_ups.length, 1);
    assert.equal(bp.next_follow_up.due_state, 'overdue');
    assert.match(bp.memory.last_summary, /BP follow-up for Ramesh Kumar/);
    const listDisplay = JSON.stringify(res.json.households.map((h) => [
      h.name, h.address, h.notes, h.worker_name, h.memory.last_summary,
      ...h.pending_follow_ups.map((f) => f.reason),
    ]));
    assert.equal(SEED_LABEL_RE.test(listDisplay), false);
    for (const h of res.json.households) {
      assert.equal(h.pending_follow_ups.length, 1);
      assert.equal(h.last_visit.id > 0, true);
    }
    for (const a of res.json.ashas) {
      assert.equal(a.household_count, 1);
      assert.equal(a.visit_count, 1);
      assert.equal(a.pending_follow_ups, 1);
      assert.equal(SEED_LABEL_RE.test(a.worker_name), false);
    }
  });

  await t.test('GET /api/households/:id returns visits, transcripts, memory, workers and follow-ups', async () => {
    const res = await ctx.apiGet('/api/households/hh-demo-pregnancy');
    assert.equal(res.status, 200);
    assert.equal(res.json.household.id, 'hh-demo-pregnancy');
    assert.equal(res.json.household.name, 'Sunita Devi household (pregnancy)');
    const displayText = JSON.stringify([
      res.json.household.name,
      res.json.household.address,
      res.json.household.notes,
      ...res.json.members.map((m) => [m.name, m.notes]),
      ...res.json.workers.map((w) => w.worker_name),
      ...res.json.follow_ups.map((f) => f.reason),
      ...res.json.visits.map((v) => [
        v.summary && v.summary.summary_text,
        v.summary && v.summary.member_name,
        ...v.transcript.map((turn) => [turn.en_text, turn.indic_text]),
      ]),
    ]);
    assert.equal(SEED_LABEL_RE.test(displayText), false);
    assert.equal(res.json.members.length, 1);
    assert.equal(res.json.visit_count, 1);
    assert.equal(res.json.visits.length, 1);
    const visit = res.json.visits[0];
    assert.equal(visit.interaction_id, 'seed-visit-pregnancy-1');
    assert.equal(visit.summary.status, 'final');
    assert.equal(visit.summary.summary_text.startsWith('ANC visit for Sunita Devi'), true);
    assert.equal(visit.summary.observations.convulsions, false);
    assert.equal(visit.transcript.length, 4);
    assert.equal(visit.transcript[0].role, 'agent');
    assert.equal(res.json.workers.length, 1);
    assert.equal(res.json.workers[0].worker_name, 'Meera');
    assert.equal(res.json.follow_ups.length, 1);
    assert.equal(res.json.pending_follow_ups.length, 1);
    assert.equal(res.json.memory.learned_facts.some((f) => f.key === 'convulsions'), true);
    assert.deepEqual(res.json.memory.all_red_flags, []);
  });

  await t.test('GET /api/households/:id returns 404 for a missing household', async () => {
    const res = await ctx.apiGet('/api/households/not-a-household');
    assert.equal(res.status, 404);
    assert.equal(res.json.error, 'household_not_found');
  });

  await t.test('a completed red-flag call updates household detail, memory and list counts', async () => {
    const payload = validPregnancyCallPayload({
      interaction_id: 'ui-new-flagged-1',
      final_agent_variables: {
        case_type: 'pregnancy',
        household_id: 'hh-demo-pregnancy',
        observations: { convulsions: true, vaginal_bleeding: false, bp_systolic: 142, bp_diastolic: 92 },
        red_flags_hit: 'preg_convulsions',
        visit_summary: 'Fits reported during pregnancy check. Referred to PHC now.',
        disposition: 'referred_phc',
        follow_up_date: today,
        member: 'Sunita Devi',
        actions_advised: 'Refer to PHC now; arrange transport on 108 or 102',
      },
      output_agent_variables: {},
    });
    const end = await ctx.callEnd(payload);
    assert.equal(end.status, 200);
    assert.equal(end.json.summary_status, 'final');

    const detail = await ctx.apiGet('/api/households/hh-demo-pregnancy');
    assert.equal(detail.json.visit_count, 2);
    assert.equal(detail.json.visits.length, 2);
    assert.equal(detail.json.visits[0].interaction_id, 'ui-new-flagged-1');
    assert.equal(detail.json.visits[0].summary.red_flags_hit.length, 3);
    assert.equal(detail.json.visits[0].summary.red_flag_labels.some((r) => r.label === 'Fits or convulsions'), true);
    assert.equal(detail.json.visits[0].summary.member_name, 'Sunita Devi');
    assert.equal(detail.json.visits[1].interaction_id, 'seed-visit-pregnancy-1');
    assert.equal(detail.json.visits[0].transcript.length, 2);
    assert.equal(detail.json.follow_ups.length, 2);
    assert.equal(detail.json.memory.learned_facts.find((f) => f.key === 'convulsions').value, true);
    assert.equal(detail.json.memory.all_red_flags.length, 3);

    const list = await ctx.apiGet('/api/households');
    const hh = list.json.households.find((h) => h.id === 'hh-demo-pregnancy');
    assert.equal(hh.visit_count, 2);
    assert.equal(hh.red_flag_visit_count, 1);
    assert.equal(hh.last_visit.interaction_id, 'ui-new-flagged-1');
    assert.equal(hh.pending_follow_ups.length, 2);
    assert.equal(hh.pending_follow_ups[0].due_date <= hh.pending_follow_ups[1].due_date, true);
    const asha = list.json.ashas.find((a) => a.worker_phone === '+919900000001');
    assert.equal(asha.visit_count, 2);
    assert.equal(asha.pending_follow_ups, 2);
  });

  await t.test('landing page lists cited sources and a reserved video slot without a voice control', async () => {
    const res = await ctx.request('GET', '/');
    assert.match(res.text, /\[S1\]/);
    assert.match(res.text, /\[S2\]/);
    assert.match(res.text, /\[S5\]/);
    assert.match(res.text, /Walkthrough video/);
    assert.equal(/<audio|<video|<button[^>]*>.*?(Speak|Talk|Voice)/i.test(res.text), false);
  });
});
