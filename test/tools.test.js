'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { startTestApp } = require('./helpers');

test('API tools: bearer auth', async (t) => {
  const ctx = await startTestApp();
  t.after(() => ctx.close());

  const tools = ['get_household_context', 'check_red_flags', 'save_visit_note'];

  for (const tool of tools) {
    await t.test(`${tool} rejects a missing bearer token with 401`, async () => {
      const res = await ctx.toolPost(tool, {}, null);
      assert.equal(res.status, 401);
      assert.equal(res.json.ok, false);
      assert.equal(res.json.error, 'unauthorized');
      assert.equal(typeof res.json.speak, 'string');
    });

    await t.test(`${tool} rejects a wrong bearer token with 401`, async () => {
      const res = await ctx.toolPost(tool, {}, 'wrong-token');
      assert.equal(res.status, 401);
      assert.equal(res.json.error, 'unauthorized');
    });
  }
});

test('get_household_context', async (t) => {
  const ctx = await startTestApp();
  t.after(() => ctx.close());

  await t.test('returns household, members, last visit summary and pending follow-ups by worker phone', async () => {
    const res = await ctx.toolPost('get_household_context', {
      user_identifier: '+919900000001',
      interaction_id: 'tool-ctx-1',
      call_transcript: [],
      call_length: 5,
    });
    assert.equal(res.status, 200);
    assert.equal(res.json.ok, true);
    assert.equal(res.json.found, true);
    assert.equal(res.json.household.id, 'hh-demo-pregnancy');
    assert.equal(res.json.household.is_demo, true);
    assert.equal(res.json.members.length, 1);
    assert.match(res.json.last_visit_summary, /DEMO/);
    assert.equal(res.json.pending_follow_ups.length, 1);
    assert.match(res.json.pending_follow_ups[0].due_date, /^\d{4}-\d{2}-\d{2}$/);
    assert.match(res.json.speak, /Household/);
    assert.equal(res.json.recent_visits.length, 1);
  });

  await t.test('returns context by household_id, including seeded red flags in history', async () => {
    const res = await ctx.toolPost('get_household_context', { household_id: 'hh-demo-bp' });
    assert.equal(res.json.ok, true);
    assert.equal(res.json.household.id, 'hh-demo-bp');
    assert.deepEqual(res.json.last_visit.red_flags_hit, ['bp_systolic_140', 'bp_diastolic_90']);
    assert.equal(res.json.last_visit.disposition, 'referred_phc');
  });

  await t.test('unknown household is a graceful response, not an error status', async () => {
    const res = await ctx.toolPost('get_household_context', { household_id: 'hh-does-not-exist' });
    assert.equal(res.status, 200);
    assert.equal(res.json.ok, true);
    assert.equal(res.json.found, false);
    assert.equal(res.json.needs_household, true);
    assert.match(res.json.speak, /could not find/i);
  });

  await t.test('unknown worker phone is a graceful response', async () => {
    const res = await ctx.toolPost('get_household_context', { user_identifier: '+919999999999' });
    assert.equal(res.status, 200);
    assert.equal(res.json.ok, true);
    assert.equal(res.json.found, false);
  });

  await t.test('malformed body still gets a graceful JSON response', async () => {
    const res = await ctx.toolPost('get_household_context', { household_id: { bad: true }, phone: 42 });
    assert.equal(res.status, 200);
    assert.equal(typeof res.json.ok, 'boolean');
    assert.equal(typeof res.json.speak, 'string');
  });
});

test('save_visit_note', async (t) => {
  const ctx = await startTestApp();
  t.after(() => ctx.close());

  await t.test('creates a draft visit and appends notes for the same interaction_id', async () => {
    const first = await ctx.toolPost('save_visit_note', {
      interaction_id: 'tool-save-1',
      user_identifier: '+919900000002',
      case_type: 'child_fever',
      notes: 'Rohan has fever for 2 days. Drinking water, no vomiting.',
      observations: { fever_days: 2, not_able_to_drink: false },
      call_length: 30,
    });
    assert.equal(first.status, 200);
    assert.equal(first.json.ok, true);
    assert.equal(first.json.draft, true);
    assert.equal(first.json.visit_status, 'draft');
    assert.equal(first.json.household_id, 'hh-demo-child-fever');
    assert.equal(first.json.notes_saved, 1);

    const second = await ctx.toolPost('save_visit_note', {
      interaction_id: 'tool-save-1',
      user_identifier: '+919900000002',
      case_type: 'child_fever',
      notes: 'No fits. Breathing looks normal. Advised follow-up tomorrow.',
      call_length: 55,
    });
    assert.equal(second.json.ok, true);
    assert.equal(second.json.visit_id, first.json.visit_id);
    assert.equal(second.json.notes_saved, 2);

    const row = ctx.db.prepare('SELECT * FROM visits WHERE interaction_id = ?').get('tool-save-1');
    assert.equal(row.status, 'draft');
    assert.equal(row.source, 'tool_draft');
    const draft = JSON.parse(row.draft_notes);
    assert.equal(draft.notes.length, 2);
    assert.match(draft.notes[0].text, /fever for 2 days/);
    assert.match(draft.notes[1].text, /No fits/);
    assert.equal(draft.notes[0].saved_at !== undefined, true);
  });

  await t.test('empty note is a graceful failure response the agent can speak', async () => {
    const res = await ctx.toolPost('save_visit_note', {});
    assert.equal(res.status, 200);
    assert.equal(res.json.ok, false);
    assert.equal(res.json.error, 'empty_note');
    assert.match(res.json.speak, /dictate the visit note again/i);
  });

  await t.test('invalid JSON body returns 200 with a speakable failure', async () => {
    const res = await ctx.request('POST', '/tools/save_visit_note', {
      body: '{not json',
      headers: { authorization: `Bearer ${ctx.TOOL_TOKEN}` },
    });
    assert.equal(res.status, 200);
    assert.equal(res.json.ok, false);
    assert.equal(res.json.error, 'invalid_json');
    assert.equal(typeof res.json.speak, 'string');
  });

  await t.test('saving to an already completed visit keeps the completed record intact', async () => {
    ctx.db
      .prepare("INSERT INTO visits (interaction_id, status, source, case_type, household_id) VALUES ('tool-save-completed', 'completed', 'webhook', 'bp_followup', 'hh-demo-bp')")
      .run();
    const info = ctx.db.prepare("SELECT id FROM visits WHERE interaction_id = 'tool-save-completed'").get();
    ctx.db
      .prepare("INSERT INTO summaries (visit_id, household_id, case_type, summary_text, status) VALUES (?, 'hh-demo-bp', 'bp_followup', 'Final summary text', 'final')")
      .run(info.id);
    const res = await ctx.toolPost('save_visit_note', {
      interaction_id: 'tool-save-completed',
      notes: 'Late dictated note after close.',
    });
    assert.equal(res.json.ok, true);
    assert.equal(res.json.visit_status, 'completed');
    assert.match(res.json.speak, /already closed/i);
    const visit = ctx.db.prepare('SELECT status FROM visits WHERE id = ?').get(info.id);
    assert.equal(visit.status, 'completed');
    const summary = ctx.db.prepare('SELECT summary_text FROM summaries WHERE visit_id = ?').get(info.id);
    assert.equal(summary.summary_text, 'Final summary text');
  });
});
