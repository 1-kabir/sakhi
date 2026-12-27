'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { startTestApp, todayIso } = require('./helpers');

const INPUT_VARIABLE_KEYS = [
  'worker_known',
  'worker_name',
  'worker_phone',
  'worker_household_count',
  'household_known',
  'household_id',
  'household_name',
  'household_case_type',
  'household_address',
  'last_visit_date',
  'last_visit_summary',
  'pending_follow_ups',
  'recall_context',
];

test('POST /hooks/call-start', async (t) => {
  const ctx = await startTestApp();
  t.after(() => ctx.close());

  await t.test('known caller gets worker identity and household recall context', async () => {
    const res = await ctx.request('POST', '/hooks/call-start', {
      body: { user_phone_number: '+919900000001', interaction_id: 'call-start-known-1' },
    });
    assert.equal(res.status, 200);
    for (const key of INPUT_VARIABLE_KEYS) assert.ok(key in res.json, `missing key ${key}`);
    assert.equal(res.json.worker_known, 'yes');
    assert.equal(res.json.worker_name, 'Meera (demo ASHA)');
    assert.equal(res.json.household_known, 'yes');
    assert.equal(res.json.household_id, 'hh-demo-pregnancy');
    assert.equal(res.json.household_case_type, 'pregnancy');
    assert.match(res.json.last_visit_summary, /DEMO/);
    assert.match(res.json.pending_follow_ups, /\d{4}-\d{2}-\d{2}/);
    assert.match(res.json.recall_context, /Meera/);
    assert.match(res.json.recall_context, /Sunita Devi household/);
  });

  await t.test('also accepts the Sarvam call-context field name User Identifier', async () => {
    const res = await ctx.request('POST', '/hooks/call-start', {
      body: { 'User Identifier': '+919900000003', 'Interaction ID': 'call-start-known-2' },
    });
    assert.equal(res.status, 200);
    assert.equal(res.json.worker_known, 'yes');
    assert.equal(res.json.household_id, 'hh-demo-bp');
  });

  await t.test('unknown caller gets sensible defaults without error', async () => {
    const res = await ctx.request('POST', '/hooks/call-start', {
      body: { user_phone_number: '+919999999999' },
    });
    assert.equal(res.status, 200);
    for (const key of INPUT_VARIABLE_KEYS) assert.ok(key in res.json, `missing key ${key}`);
    assert.equal(res.json.worker_known, 'no');
    assert.equal(res.json.worker_name, '');
    assert.equal(res.json.household_known, 'no');
    assert.equal(res.json.household_id, '');
    assert.equal(res.json.pending_follow_ups, 'none');
    assert.match(res.json.recall_context, /not registered/i);
  });

  await t.test('empty body and no phone number still return 200 with defaults', async () => {
    const res = await ctx.request('POST', '/hooks/call-start', { body: {} });
    assert.equal(res.status, 200);
    assert.equal(res.json.worker_known, 'no');
    assert.equal(res.json.household_known, 'no');
  });

  await t.test('explicit household_id is honoured for a known household', async () => {
    const res = await ctx.request('POST', '/hooks/call-start', {
      body: { user_phone_number: '+919900000001', household_id: 'hh-demo-child-fever' },
    });
    assert.equal(res.status, 200);
    assert.equal(res.json.household_known, 'yes');
    assert.equal(res.json.household_id, 'hh-demo-child-fever');
    assert.equal(res.json.household_case_type, 'child_fever');
  });

  await t.test('household with no completed visit has empty last_visit_summary and no crash', async () => {
    ctx.db
      .prepare("INSERT INTO households (id, name, worker_phone, worker_name, case_type, is_demo) VALUES ('hh-test-new', '[TEST] New household', '+919900000009', 'Test Worker', 'pregnancy', 0)")
      .run();
    const res = await ctx.request('POST', '/hooks/call-start', { body: { user_phone_number: '+919900000009' } });
    assert.equal(res.status, 200);
    assert.equal(res.json.worker_known, 'yes');
    assert.equal(res.json.household_known, 'yes');
    assert.equal(res.json.household_id, 'hh-test-new');
    assert.equal(res.json.last_visit_summary, '');
    assert.equal(res.json.pending_follow_ups, 'none');
  });

  await t.test('seeded pending follow-up date is in the future or today', async () => {
    const res = await ctx.request('POST', '/hooks/call-start', { body: { user_phone_number: '+919900000001' } });
    const match = /\d{4}-\d{2}-\d{2}/.exec(res.json.pending_follow_ups);
    assert.ok(match);
    assert.ok(match[0] >= todayIso());
  });
});
