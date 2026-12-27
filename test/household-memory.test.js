'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { startTestApp, validPregnancyCallPayload, todayIso } = require('./helpers');

function addDays(iso, days) {
  const d = new Date(`${iso}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

test('second-call recall for a seeded household', async (t) => {
  const ctx = await startTestApp();
  t.after(() => ctx.close());

  await t.test('on-start returns prior visit facts and pending follow-up for seeded BP household', async () => {
    const res = await ctx.request('POST', '/hooks/call-start', {
      body: { user_phone_number: '+919900000003', interaction_id: 'recall-call-2' },
    });
    assert.equal(res.status, 200);
    assert.equal(res.json.worker_known, 'yes');
    assert.equal(res.json.worker_name, 'Anjali (demo ASHA)');
    assert.equal(res.json.household_known, 'yes');
    assert.equal(res.json.household_id, 'hh-demo-bp');
    assert.match(res.json.last_visit_summary, /150\/95/);
    assert.match(res.json.last_visit_key_facts, /150\/95/);
    assert.match(res.json.last_visit_key_facts, /bp_systolic_140/);
    assert.match(res.json.last_visit_key_facts, /referred_phc/);
    assert.match(res.json.last_visit_key_facts, /\d{4}-\d{2}-\d{2}/);
    assert.match(res.json.pending_follow_ups, /\d{4}-\d{2}-\d{2}/);
    assert.match(res.json.pending_follow_ups, /BP follow-up|150\/95/);
    assert.match(res.json.recall_context, /Anjali/);
    assert.match(res.json.recall_context, /Ramesh/);
    assert.match(res.json.recall_context, /Pending follow-ups/);
    assert.equal(res.json.disambiguation_question, '');
    assert.equal(res.json.draft_visit_pending, 'no');
  });

  await t.test('seeded pregnancy household recall includes last visit and future pending follow-up', async () => {
    const res = await ctx.request('POST', '/hooks/call-start', { body: { user_phone_number: '+919900000001' } });
    assert.match(res.json.last_visit_key_facts, /ANC visit/);
    assert.match(res.json.last_visit_key_facts, /follow_up_scheduled/);
    assert.match(res.json.pending_follow_ups, /\d{4}-\d{2}-\d{2}/);
  });

  await t.test('get_household_context gives deeper lookup for the same seeded household', async () => {
    const res = await ctx.toolPost('get_household_context', { household_id: 'hh-demo-bp', interaction_id: 'recall-call-2' });
    assert.equal(res.json.ok, true);
    assert.equal(res.json.found, true);
    assert.equal(res.json.members[0].name, '[DEMO] Ramesh Kumar');
    assert.equal(res.json.last_visit.observations.bp_systolic, 150);
    assert.deepEqual(res.json.last_visit.red_flags_hit, ['bp_systolic_140', 'bp_diastolic_90']);
    assert.equal(res.json.pending_follow_ups.length, 1);
    assert.equal(res.json.open_draft, null);
    assert.match(res.json.last_visit_key_facts, /150\/95/);
    assert.match(res.json.last_visit_key_facts, /bp_systolic_140/);
  });
});

test('follow-up created from flow rules and returned by dashboard API', async (t) => {
  const ctx = await startTestApp();
  t.after(() => ctx.close());
  const today = todayIso();

  await t.test('clear child fever follow-up rule (2 days) feeds a follow-up row returned by /api/follow-ups', async () => {
    const check = await ctx.toolPost('check_red_flags', {
      case_type: 'child_fever',
      observations: { age_months: 36, resp_rate: 28, fever_days: 2, not_able_to_drink: false, convulsions: false, vomits_everything: false },
    });
    assert.equal(check.json.ok, true);
    assert.equal(check.json.follow_up_rule.rule_id, 'child_fever_clear_2_days');
    const dueDate = addDays(today, 2);
    assert.equal(check.json.follow_up_rule.due_date, dueDate);

    const payload = validPregnancyCallPayload({
      interaction_id: 'followup-rule-child-1',
      user_phone_number: '+919900000002',
      final_agent_variables: {
        case_type: 'child_fever',
        household_id: 'hh-demo-child-fever',
        member: 'Rohan',
        observations: { age_months: 36, resp_rate: 28, fever_days: 2, not_able_to_drink: false, convulsions: false, vomits_everything: false },
        red_flags_hit: 'none',
        actions_advised: 'Follow up after 2 days if fever persists; keep feeding and fluids',
        visit_summary: 'Child Rohan, 3 years, fever for 2 days. No danger signs. Advised follow-up after 2 days if fever persists.',
        disposition: 'follow_up_scheduled',
        follow_up_date: dueDate,
      },
      output_agent_variables: {},
    });
    const end = await ctx.callEnd(payload);
    assert.equal(end.status, 200);
    assert.equal(end.json.summary_status, 'final');
    assert.equal(end.json.follow_up_rule.rule_id, 'child_fever_clear_2_days');
    assert.ok(Number.isInteger(end.json.follow_up_id));

    const list = await ctx.apiGet(`/api/follow-ups?due=${dueDate}`);
    assert.equal(list.status, 200);
    const row = list.json.follow_ups.find((f) => f.interaction_id === 'followup-rule-child-1');
    assert.ok(row, 'follow-up from the child fever flow rule should be on the dashboard API');
    assert.equal(row.household_id, 'hh-demo-child-fever');
    assert.equal(row.due_date, dueDate);
    assert.equal(row.status, 'pending');
    assert.equal(row.due_state, 'due');
  });

  await t.test('clear BP follow-up rule (30 days) feeds a follow-up row returned by /api/follow-ups', async () => {
    const check = await ctx.toolPost('check_red_flags', {
      case_type: 'bp_followup',
      observations: { bp_systolic: 128, bp_diastolic: 82, severe_headache: false, chest_pain: false },
    });
    assert.equal(check.json.follow_up_rule.rule_id, 'bp_followup_clear_monthly');
    const dueDate = addDays(today, 30);
    assert.equal(check.json.follow_up_rule.due_date, dueDate);

    const payload = validPregnancyCallPayload({
      interaction_id: 'followup-rule-bp-1',
      user_phone_number: '+919900000003',
      final_agent_variables: {
        case_type: 'bp_followup',
        household_id: 'hh-demo-bp',
        member: 'Ramesh Kumar',
        observations: { bp_systolic: 128, bp_diastolic: 82, severe_headache: false, chest_pain: false },
        red_flags_hit: 'none',
        actions_advised: 'Follow up in one month; continue BP tablets as prescribed',
        visit_summary: 'BP follow-up for Ramesh Kumar. BP 128/82, controlled. Advised monthly follow-up.',
        disposition: 'follow_up_scheduled',
        follow_up_date: dueDate,
      },
      output_agent_variables: {},
    });
    const end = await ctx.callEnd(payload);
    assert.equal(end.json.summary_status, 'final');
    const list = await ctx.apiGet(`/api/follow-ups?due=${dueDate}`);
    const row = list.json.follow_ups.find((f) => f.interaction_id === 'followup-rule-bp-1');
    assert.ok(row);
    assert.equal(row.due_date, dueDate);
    assert.equal(row.household_id, 'hh-demo-bp');
  });

  await t.test('red flag rule gives same-day follow-up', async () => {
    const check = await ctx.toolPost('check_red_flags', {
      case_type: 'pregnancy',
      observations: { convulsions: true },
    });
    assert.equal(check.json.follow_up_rule.rule_id, 'pregnancy_red_flag_refer');
    assert.equal(check.json.follow_up_rule.due_date, today);
    assert.equal(check.json.follow_up_rule.interval_days, 0);
  });
});

test('ambiguous household match asks one question and never guesses', async (t) => {
  const ctx = await startTestApp();
  t.after(() => ctx.close());
  ctx.db
    .prepare("INSERT INTO households (id, name, worker_phone, worker_name, case_type, is_demo) VALUES ('hh-test-amb-a', '[TEST] Alpha household', '+919900000011', 'Test ASHA', 'pregnancy', 0)")
    .run();
  ctx.db
    .prepare("INSERT INTO households (id, name, worker_phone, worker_name, case_type, is_demo) VALUES ('hh-test-amb-b', '[TEST] Beta household', '+919900000011', 'Test ASHA', 'bp_followup', 0)")
    .run();

  await t.test('call-start returns household_known no and one disambiguation question', async () => {
    const res = await ctx.request('POST', '/hooks/call-start', { body: { user_phone_number: '+919900000011' } });
    assert.equal(res.status, 200);
    assert.equal(res.json.worker_known, 'yes');
    assert.equal(res.json.household_known, 'no');
    assert.equal(res.json.household_id, '');
    assert.equal(res.json.household_name, '');
    assert.match(res.json.disambiguation_question, /Alpha household/);
    assert.match(res.json.disambiguation_question, /Beta household/);
    assert.match(res.json.disambiguation_question, /Which household are you visiting today\?/);
    assert.equal((res.json.disambiguation_question.match(/\?/g) || []).length, 1, 'must be one question');
    assert.match(res.json.recall_context, /Ask one question/);
    assert.match(res.json.recall_context, /Do not guess/);
  });

  await t.test('get_household_context returns the same one disambiguation question', async () => {
    const res = await ctx.toolPost('get_household_context', { user_identifier: '+919900000011' });
    assert.equal(res.json.ok, true);
    assert.equal(res.json.found, false);
    assert.equal(res.json.ambiguous_households.length, 2);
    assert.equal(res.json.disambiguation_question, res.json.speak);
    assert.match(res.json.speak, /Which household are you visiting today\?/);
  });

  await t.test('after the worker names a household, that household is used', async () => {
    const res = await ctx.request('POST', '/hooks/call-start', { body: { user_phone_number: '+919900000011', household_id: 'hh-test-amb-b' } });
    assert.equal(res.json.household_known, 'yes');
    assert.equal(res.json.household_id, 'hh-test-amb-b');
    assert.equal(res.json.disambiguation_question, '');
    const ctxRes = await ctx.toolPost('get_household_context', { household_id: 'hh-test-amb-b' });
    assert.equal(ctxRes.json.found, true);
    assert.equal(ctxRes.json.household.id, 'hh-test-amb-b');
  });
});

test('dropped call: draft visit is surfaced on the next call and resumes', async (t) => {
  const ctx = await startTestApp();
  t.after(() => ctx.close());

  await t.test('draft from a dropped call appears in call-start and get_household_context', async () => {
    const draft = await ctx.toolPost('save_visit_note', {
      interaction_id: 'drop-call-1',
      user_identifier: '+919900000002',
      household_id: 'hh-demo-child-fever',
      case_type: 'child_fever',
      notes: 'Rohan, fever 2 days, drinking water, no vomiting.',
      observations: { fever_days: 2, not_able_to_drink: false, age_months: 36 },
      call_length: 35,
    });
    assert.equal(draft.json.ok, true);
    assert.equal(draft.json.visit_status, 'draft');

    const start = await ctx.request('POST', '/hooks/call-start', {
      body: { user_phone_number: '+919900000002', interaction_id: 'drop-call-2' },
    });
    assert.equal(start.json.draft_visit_pending, 'yes');
    assert.equal(start.json.draft_interaction_id, 'drop-call-1');
    assert.match(start.json.draft_notes_summary, /fever 2 days/);
    assert.ok(start.json.draft_saved_at);
    assert.match(start.json.recall_context, /Draft visit from an earlier call is pending/);
    assert.match(start.json.recall_context, /should we continue that draft visit\?/);

    const ctxRes = await ctx.toolPost('get_household_context', { user_identifier: '+919900000002' });
    assert.ok(ctxRes.json.open_draft);
    assert.equal(ctxRes.json.open_draft.interaction_id, 'drop-call-1');
    assert.match(ctxRes.json.speak, /draft visit from an earlier call is pending/i);
  });

  await t.test('next call resumes the draft, copies notes and marks the old draft resumed', async () => {
    const resumed = await ctx.toolPost('save_visit_note', {
      interaction_id: 'drop-call-2',
      user_identifier: '+919900000002',
      household_id: 'hh-demo-child-fever',
      case_type: 'child_fever',
      notes: 'Continued: no danger signs today.',
      observations: { convulsions: false, resp_rate: 28 },
      resume_draft_interaction_id: 'drop-call-1',
      call_length: 20,
    });
    assert.equal(resumed.json.ok, true);
    assert.equal(resumed.json.resumed_from, 'drop-call-1');
    assert.equal(resumed.json.notes_saved, 2);
    assert.equal(resumed.json.visit_status, 'draft');

    const newVisit = ctx.db.prepare("SELECT * FROM visits WHERE interaction_id = 'drop-call-2'").get();
    const newDraft = JSON.parse(newVisit.draft_notes);
    assert.equal(newDraft.notes.length, 2);
    assert.match(newDraft.notes[0].text, /fever 2 days/);
    assert.match(newDraft.notes[1].text, /no danger signs today/);
    assert.equal(newDraft.observations.fever_days, 2);
    assert.equal(newDraft.observations.resp_rate, 28);
    assert.equal(newDraft.resumed_from, 'drop-call-1');

    const oldVisit = ctx.db.prepare("SELECT * FROM visits WHERE interaction_id = 'drop-call-1'").get();
    assert.equal(JSON.parse(oldVisit.draft_notes).resumed_by, 'drop-call-2');

    // A later call shows the newer draft (drop-call-2), not the already resumed drop-call-1.
    const nextStart = await ctx.request('POST', '/hooks/call-start', {
      body: { user_phone_number: '+919900000002', interaction_id: 'drop-call-3' },
    });
    assert.equal(nextStart.json.draft_visit_pending, 'yes');
    assert.equal(nextStart.json.draft_interaction_id, 'drop-call-2');

    // Completing the resumed visit via call-end works and clears the pending draft.
    const today = todayIso();
    const payload = validPregnancyCallPayload({
      interaction_id: 'drop-call-2',
      user_phone_number: '+919900000002',
      final_agent_variables: {
        case_type: 'child_fever',
        household_id: 'hh-demo-child-fever',
        member: 'Rohan',
        observations: { age_months: 36, resp_rate: 28, fever_days: 2, convulsions: false, not_able_to_drink: false },
        red_flags_hit: 'none',
        actions_advised: 'Follow up after 2 days if fever persists',
        visit_summary: 'Resumed child fever visit for Rohan. No danger signs.',
        disposition: 'follow_up_scheduled',
        follow_up_date: addDays(today, 2),
      },
      output_agent_variables: {},
    });
    const end = await ctx.callEnd(payload);
    assert.equal(end.json.summary_status, 'final');
    assert.equal(ctx.db.prepare("SELECT status FROM visits WHERE interaction_id = 'drop-call-2'").get().status, 'completed');
    assert.match(ctx.db.prepare("SELECT draft_notes FROM visits WHERE interaction_id = 'drop-call-2'").get().draft_notes, /fever 2 days/);

    const after = await ctx.request('POST', '/hooks/call-start', {
      body: { user_phone_number: '+919900000002', interaction_id: 'drop-call-4' },
    });
    assert.equal(after.json.draft_visit_pending, 'no');
    assert.equal(after.json.draft_interaction_id, '');
  });
});

test('conflicting dictated values: read-back confirmation path', async (t) => {
  const ctx = await startTestApp();
  t.after(() => ctx.close());
  const today = todayIso();

  await t.test('conflicting value returns a read-back question and stores the conflict', async () => {
    const first = await ctx.toolPost('save_visit_note', {
      interaction_id: 'conflict-call-1',
      user_identifier: '+919900000001',
      household_id: 'hh-demo-pregnancy',
      case_type: 'pregnancy',
      notes: 'Sunita had fits today.',
      observations: { convulsions: true, vaginal_bleeding: false },
    });
    assert.equal(first.json.ok, true);
    assert.equal(first.json.conflict, false);
    assert.equal(first.json.needs_confirmation, false);

    const second = await ctx.toolPost('save_visit_note', {
      interaction_id: 'conflict-call-1',
      user_identifier: '+919900000001',
      household_id: 'hh-demo-pregnancy',
      case_type: 'pregnancy',
      notes: 'Actually no fits.',
      observations: { convulsions: false },
    });
    assert.equal(second.json.ok, true);
    assert.equal(second.json.conflict, true);
    assert.equal(second.json.needs_confirmation, true);
    assert.deepEqual(second.json.conflict_fields, ['convulsions']);
    assert.deepEqual(second.json.conflict_details, [{ field: 'convulsions', previous: true, latest: false }]);
    assert.match(second.json.confirmation_question, /earlier you said yes/);
    assert.match(second.json.confirmation_question, /now you said no/);
    assert.match(second.json.confirmation_question, /Which is correct\?/);
    assert.match(second.json.speak, /Please confirm/);
    assert.deepEqual(second.json.unresolved_conflict_fields, ['convulsions']);

    const row = ctx.db.prepare("SELECT draft_notes FROM visits WHERE interaction_id = 'conflict-call-1'").get();
    const draft = JSON.parse(row.draft_notes);
    assert.equal(draft.conflicts.length, 1);
    assert.equal(draft.conflicts[0].resolved, false);
    assert.equal(draft.conflicts[0].fields[0].field, 'convulsions');
  });

  await t.test('unconfirmed conflict at call-end keeps the summary pending and the transcript', async () => {
    const payload = validPregnancyCallPayload({
      interaction_id: 'conflict-call-1',
      final_agent_variables: {
        case_type: 'pregnancy',
        household_id: 'hh-demo-pregnancy',
        observations: { convulsions: false, vaginal_bleeding: false },
        red_flags_hit: 'none',
        visit_summary: 'Pregnancy check, no fits reported after correction pending.',
        disposition: 'follow_up_scheduled',
        follow_up_date: today,
        conflict_confirmed: 'no',
      },
      output_agent_variables: {},
    });
    const res = await ctx.callEnd(payload);
    assert.equal(res.status, 200);
    assert.equal(res.json.summary_status, 'pending');
    assert.ok(res.json.issues.includes('conflict_unconfirmed'));
    assert.equal(res.json.follow_up_id, null);
    const visit = ctx.db.prepare("SELECT * FROM visits WHERE interaction_id = 'conflict-call-1'").get();
    assert.equal(visit.status, 'completed');
    assert.equal(JSON.parse(visit.raw_transcript).length, 2, 'raw transcript must be kept');
    const summary = ctx.db.prepare('SELECT * FROM summaries WHERE visit_id = ?').get(visit.id);
    assert.equal(summary.status, 'pending');
    assert.match(summary.pending_reason, /conflict_unconfirmed/);
  });

  await t.test('confirm path: worker confirms the corrected value, conflict resolves, call-end is final', async () => {
    await ctx.toolPost('save_visit_note', {
      interaction_id: 'conflict-call-2',
      user_identifier: '+919900000003',
      household_id: 'hh-demo-bp',
      case_type: 'bp_followup',
      notes: 'BP 165 over 95, chest pain yes.',
      observations: { bp_systolic: 165, bp_diastolic: 95, chest_pain: true },
    });
    const conflict = await ctx.toolPost('save_visit_note', {
      interaction_id: 'conflict-call-2',
      user_identifier: '+919900000003',
      household_id: 'hh-demo-bp',
      case_type: 'bp_followup',
      notes: 'Correction: BP 132 over 84.',
      observations: { bp_systolic: 132, bp_diastolic: 84 },
    });
    assert.equal(conflict.json.conflict, true);
    assert.deepEqual([...conflict.json.conflict_fields].sort(), ['bp_diastolic', 'bp_systolic']);
    assert.match(conflict.json.confirmation_question, /bp_systolic/);

    const confirmed = await ctx.toolPost('save_visit_note', {
      interaction_id: 'conflict-call-2',
      user_identifier: '+919900000003',
      household_id: 'hh-demo-bp',
      case_type: 'bp_followup',
      notes: 'Worker confirmed BP 132 over 84.',
      observations: { bp_systolic: 132, bp_diastolic: 84 },
      confirm_conflict: true,
    });
    assert.equal(confirmed.json.ok, true);
    assert.equal(confirmed.json.conflict, false);
    assert.equal(confirmed.json.conflict_resolved, true);
    assert.deepEqual(confirmed.json.unresolved_conflict_fields, []);

    const payload = validPregnancyCallPayload({
      interaction_id: 'conflict-call-2',
      user_phone_number: '+919900000003',
      final_agent_variables: {
        case_type: 'bp_followup',
        household_id: 'hh-demo-bp',
        member: 'Ramesh Kumar',
        observations: { bp_systolic: 132, bp_diastolic: 84, chest_pain: false },
        red_flags_hit: 'none',
        actions_advised: 'Follow up in one month',
        visit_summary: 'BP follow-up. Worker confirmed BP 132/84. No warning signs.',
        disposition: 'follow_up_scheduled',
        follow_up_date: addDays(today, 30),
        conflict_confirmed: 'yes',
      },
      output_agent_variables: {},
    });
    const res = await ctx.callEnd(payload);
    assert.equal(res.json.summary_status, 'final');
    const visit = ctx.db.prepare("SELECT * FROM visits WHERE interaction_id = 'conflict-call-2'").get();
    const summary = ctx.db.prepare('SELECT * FROM summaries WHERE visit_id = ?').get(visit.id);
    assert.equal(JSON.parse(summary.observations).bp_systolic, 132);
    const draft = JSON.parse(visit.draft_notes);
    assert.ok(draft.conflicts.every((c) => c.resolved));
  });
});
