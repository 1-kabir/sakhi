'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { startTestApp, validPregnancyCallPayload, todayIso } = require('./helpers');

test('dashboard API', async (t) => {
  const ctx = await startTestApp();
  t.after(() => ctx.close());
  const today = todayIso();

  await t.test('rejects requests without the dashboard bearer token when DASHBOARD_TOKEN is set', async () => {
    const res = await ctx.apiGet('/api/visits?date=today', null);
    assert.equal(res.status, 401);
    assert.equal(res.json.error, 'unauthorized');
  });

  await t.test('GET /api/visits?date=today returns the 3 seeded demo visits', async () => {
    const res = await ctx.apiGet('/api/visits?date=today');
    assert.equal(res.status, 200);
    assert.equal(res.json.ok, true);
    assert.equal(res.json.count, 3);
    const ids = res.json.visits.map((v) => v.household_id).sort();
    assert.deepEqual(ids, ['hh-demo-bp', 'hh-demo-child-fever', 'hh-demo-pregnancy']);
    for (const v of res.json.visits) {
      assert.equal(v.household_is_demo, true);
      assert.equal(v.visit_status, 'completed');
      assert.equal(v.summary_status, 'final');
    }
    assert.equal(res.json.visits.filter((v) => v.red_flag).length, 1);
    const bp = res.json.visits.find((v) => v.household_id === 'hh-demo-bp');
    assert.deepEqual(bp.red_flags_hit, ['bp_systolic_140', 'bp_diastolic_90']);
    assert.equal(bp.disposition, 'referred_phc');
  });

  await t.test('GET /api/visits?date=today&red_flag=true returns only the flagged visit', async () => {
    const res = await ctx.apiGet('/api/visits?date=today&red_flag=true');
    assert.equal(res.json.count, 1);
    assert.equal(res.json.visits[0].household_id, 'hh-demo-bp');
  });

  await t.test('GET /api/visits with a date that has no visits returns an empty list', async () => {
    const res = await ctx.apiGet('/api/visits?date=1999-01-01');
    assert.equal(res.json.count, 0);
    assert.deepEqual(res.json.visits, []);
  });

  await t.test('GET /api/visits rejects an invalid date', async () => {
    const res = await ctx.apiGet('/api/visits?date=27-12-2026');
    assert.equal(res.status, 400);
    assert.equal(res.json.error, 'invalid_date');
  });

  await t.test('GET /api/visits/:id returns summary, transcript, household, members and history', async () => {
    const list = await ctx.apiGet('/api/visits?date=today&red_flag=true');
    const id = list.json.visits[0].id;
    const res = await ctx.apiGet(`/api/visits/${id}`);
    assert.equal(res.status, 200);
    assert.equal(res.json.visit.interaction_id, 'seed-visit-bp-1');
    assert.equal(res.json.summary.status, 'final');
    assert.equal(res.json.summary.disposition, 'referred_phc');
    assert.equal(res.json.summary.observations.bp_systolic, 150);
    assert.deepEqual(res.json.summary.red_flags_hit, ['bp_systolic_140', 'bp_diastolic_90']);
    assert.equal(res.json.transcript.length, 4);
    assert.equal(res.json.transcript[0].role, 'agent');
    assert.equal(res.json.household.id, 'hh-demo-bp');
    assert.equal(res.json.members.length, 1);
    assert.deepEqual(res.json.history, []);
    assert.equal(res.json.follow_ups.length, 1);
  });

  await t.test('GET /api/visits/:id returns 404 for a missing visit', async () => {
    const res = await ctx.apiGet('/api/visits/99999');
    assert.equal(res.status, 404);
    assert.equal(res.json.error, 'visit_not_found');
  });

  await t.test('GET /api/follow-ups returns seeded follow-ups that are due today or overdue', async () => {
    const res = await ctx.apiGet('/api/follow-ups');
    assert.equal(res.status, 200);
    assert.equal(res.json.today, today);
    assert.equal(res.json.count, 2);
    const households = res.json.follow_ups.map((f) => f.household_id).sort();
    assert.deepEqual(households, ['hh-demo-bp', 'hh-demo-child-fever']);
    const bp = res.json.follow_ups.find((f) => f.household_id === 'hh-demo-bp');
    const child = res.json.follow_ups.find((f) => f.household_id === 'hh-demo-child-fever');
    assert.equal(bp.due_state, 'overdue');
    assert.equal(child.due_state, 'due');
    for (const f of res.json.follow_ups) assert.equal(f.status, 'pending');
  });

  await t.test('new call-end data appears in visits, detail, history and follow-ups', async () => {
    const payload = validPregnancyCallPayload({
      interaction_id: 'dashboard-new-1',
      final_agent_variables: {
        case_type: 'pregnancy',
        household_id: 'hh-demo-pregnancy',
        observations: { convulsions: true, vaginal_bleeding: false },
        red_flags_hit: 'preg_convulsions',
        visit_summary: 'Fits reported during pregnancy check. Referred to PHC now.',
        disposition: 'referred_phc',
        follow_up_date: today,
      },
      output_agent_variables: {},
    });
    const end = await ctx.callEnd(payload);
    assert.equal(end.status, 200);

    const flagged = await ctx.apiGet('/api/visits?date=today&red_flag=true');
    assert.equal(flagged.json.count, 2);
    const newVisit = flagged.json.visits.find((v) => v.interaction_id === 'dashboard-new-1');
    assert.ok(newVisit);
    assert.equal(newVisit.household_name.includes('DEMO'), true);
    assert.deepEqual(newVisit.red_flags_hit, ['preg_convulsions']);

    const detail = await ctx.apiGet(`/api/visits/${newVisit.id}`);
    assert.equal(detail.json.summary.status, 'final');
    assert.equal(detail.json.summary.disposition, 'referred_phc');
    assert.equal(detail.json.history.length, 1);
    assert.equal(detail.json.history[0].interaction_id, 'seed-visit-pregnancy-1');
    assert.equal(detail.json.follow_ups.length, 2);

    const followUps = await ctx.apiGet('/api/follow-ups');
    assert.equal(followUps.json.count, 3);
    assert.ok(followUps.json.follow_ups.some((f) => f.interaction_id === 'dashboard-new-1' && f.due_state === 'due'));
  });

  await t.test('seeded visit detail history shows the newly added visit', async () => {
    const list = await ctx.apiGet('/api/visits?date=today');
    const seeded = list.json.visits.find((v) => v.interaction_id === 'seed-visit-pregnancy-1');
    const detail = await ctx.apiGet(`/api/visits/${seeded.id}`);
    assert.equal(detail.json.history.length, 1);
    assert.equal(detail.json.history[0].interaction_id, 'dashboard-new-1');
    assert.deepEqual(detail.json.history[0].red_flags_hit, ['preg_convulsions']);
  });

  await t.test('pending summary from malformed extraction appears on the dashboard as pending', async () => {
    const payload = validPregnancyCallPayload({
      interaction_id: 'dashboard-pending-1',
      final_agent_variables: { case_type: 'pregnancy' },
      output_agent_variables: {},
    });
    await ctx.callEnd(payload);
    const list = await ctx.apiGet('/api/visits?date=today');
    const pending = list.json.visits.find((v) => v.interaction_id === 'dashboard-pending-1');
    assert.equal(pending.summary_status, 'pending');
    assert.match(pending.pending_reason, /observations_missing/);
    const detail = await ctx.apiGet(`/api/visits/${pending.id}`);
    assert.equal(detail.json.summary.status, 'pending');
    assert.equal(detail.json.transcript.length, 2);
  });

  await t.test('GET /health works without auth', async () => {
    const res = await ctx.request('GET', '/health');
    assert.equal(res.status, 200);
    assert.equal(res.json.ok, true);
  });
});

test('dashboard API stays open when DASHBOARD_TOKEN is not set', async (t) => {
  const ctx = await startTestApp({ dashboardToken: null });
  t.after(() => ctx.close());
  const res = await ctx.apiGet('/api/visits?date=today', null);
  assert.equal(res.status, 200);
  assert.equal(res.json.count, 3);
});
