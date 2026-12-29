'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startTestApp, validPregnancyCallPayload, todayIso } = require('./helpers');

const ROOT = path.resolve(__dirname, '..');
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));

test('structured summary extraction: tuned prompts and validation', async (t) => {
  await t.test('output variable extraction prompts are tuned for all structured fields', () => {
    const out = readJson('agent/variables.output.json').variables;
    const byName = Object.fromEntries(out.map((v) => [v.name, v]));
    for (const name of ['case_type', 'household_id', 'member', 'observations', 'red_flags_hit', 'actions_advised', 'visit_summary', 'disposition', 'follow_up_date', 'conflict_confirmed']) {
      assert.ok(byName[name], `output variable ${name} missing`);
      assert.ok(byName[name].extraction_prompt.length > 200, `extraction prompt for ${name} is not tuned in detail`);
    }
    assert.deepEqual(byName.disposition.enum_values, ['referred_phc', 'follow_up_scheduled', 'visit_completed', 'no_visit']);
    assert.equal(byName.conflict_confirmed.type, 'String');
    assert.match(byName.conflict_confirmed.extraction_prompt, /yes or exactly no/i);
    assert.deepEqual(byName.case_type.enum_values, ['pregnancy', 'child_fever', 'bp_followup']);
    assert.match(byName.observations.extraction_prompt, /JSON object/);
    assert.match(byName.observations.extraction_prompt, /age_months/);
    assert.match(byName.observations.extraction_prompt, /bp_systolic/);
    assert.match(byName.actions_advised.extraction_prompt, /Never include a medicine name, a dose/i);
    assert.match(byName.visit_summary.extraction_prompt, /Do not diagnose/i);
    assert.match(byName.visit_summary.extraction_prompt, /never write a medicine name or dose/i);
    assert.match(byName.red_flags_hit.extraction_prompt, /Never make up a rule id/i);
    assert.match(byName.follow_up_date.extraction_prompt, /YYYY-MM-DD/);
    assert.match(byName.follow_up_date.extraction_prompt, /today plus 2 days/);
    assert.match(byName.follow_up_date.extraction_prompt, /today plus 30 days/);
    assert.match(byName.member.extraction_prompt, /person examined/i);
  });

  await t.test('valid extraction stores member and actions_advised and exposes them in the dashboard API', async () => {
    const ctx = await startTestApp();
    t.after(() => ctx.close());
    const today = todayIso();

    const payload = validPregnancyCallPayload({
      interaction_id: 'extract-full-1',
      final_agent_variables: {
        case_type: 'pregnancy',
        household_id: 'hh-demo-pregnancy',
        member: 'Sunita Devi',
        observations: { convulsions: false, vaginal_bleeding: false, bp_systolic: 118, bp_diastolic: 76 },
        red_flags_hit: 'none',
        actions_advised: ['Continue ANC counselling', 'Confirm next ANC visit date'],
        visit_summary: 'ANC check for Sunita Devi at 28 weeks. BP 118/76. No danger signs. Next ANC date to be confirmed.',
        disposition: 'follow_up_scheduled',
        follow_up_date: today,
        conflict_confirmed: 'no',
      },
      output_agent_variables: {},
    });
    const res = await ctx.callEnd(payload);
    assert.equal(res.status, 200);
    assert.equal(res.json.summary_status, 'final');
    assert.equal(res.json.member_name, 'Sunita Devi');
    assert.equal(res.json.actions_advised, 'Continue ANC counselling; Confirm next ANC visit date');
    assert.equal(res.json.follow_up_rule.rule_id, 'pregnancy_clear_next_anc');
    assert.equal(res.json.pending_reason, null);

    const list = await ctx.apiGet('/api/visits?date=today');
    const row = list.json.visits.find((v) => v.interaction_id === 'extract-full-1');
    assert.equal(row.member_name, 'Sunita Devi');
    assert.equal(row.actions_advised, 'Continue ANC counselling; Confirm next ANC visit date');
    const detail = await ctx.apiGet(`/api/visits/${row.id}`);
    assert.equal(detail.json.summary.member_name, 'Sunita Devi');
    assert.equal(detail.json.summary.actions_advised, 'Continue ANC counselling; Confirm next ANC visit date');
  });

  await t.test('malformed member or actions_advised => pending summary, transcript retained, no follow-up', async () => {
    const ctx = await startTestApp();
    t.after(() => ctx.close());
    const today = todayIso();

    const payload = validPregnancyCallPayload({
      interaction_id: 'extract-bad-new-1',
      final_agent_variables: {
        case_type: 'child_fever',
        household_id: 'hh-demo-child-fever',
        member: { name: 'Rohan' },
        observations: { age_months: 36, resp_rate: 28, fever_days: 2 },
        red_flags_hit: 'none',
        actions_advised: { list: ['rest'] },
        visit_summary: 'Child fever visit.',
        disposition: 'follow_up_scheduled',
        follow_up_date: today,
      },
      output_agent_variables: {},
    });
    const res = await ctx.callEnd(payload);
    assert.equal(res.status, 200);
    assert.equal(res.json.summary_status, 'pending');
    assert.ok(res.json.issues.includes('member_invalid'));
    assert.ok(res.json.issues.includes('actions_advised_malformed'));
    assert.equal(res.json.follow_up_id, null);

    const visit = ctx.db.prepare("SELECT * FROM visits WHERE interaction_id = 'extract-bad-new-1'").get();
    assert.equal(visit.status, 'completed');
    assert.equal(JSON.parse(visit.raw_transcript).length, 2, 'raw transcript must always be retained');
    const summary = ctx.db.prepare('SELECT * FROM summaries WHERE visit_id = ?').get(visit.id);
    assert.equal(summary.status, 'pending');
    assert.match(summary.pending_reason, /member_invalid/);
    assert.match(summary.pending_reason, /actions_advised_malformed/);
    const followUps = ctx.db.prepare('SELECT COUNT(*) AS c FROM follow_ups WHERE visit_id = ?').get(visit.id).c;
    assert.equal(followUps, 0);

    const list = await ctx.apiGet('/api/visits?date=today');
    const pending = list.json.visits.find((v) => v.interaction_id === 'extract-bad-new-1');
    assert.equal(pending.summary_status, 'pending');
    const detail = await ctx.apiGet(`/api/visits/${pending.id}`);
    assert.equal(detail.json.transcript.length, 2);
  });

  await t.test('missing optional member and actions_advised do not make a valid summary pending', async () => {
    const ctx = await startTestApp();
    t.after(() => ctx.close());
    const res = await ctx.callEnd(validPregnancyCallPayload({ interaction_id: 'extract-no-optional-1' }));
    assert.equal(res.json.summary_status, 'final');
    assert.equal(res.json.member_name, null);
    assert.equal(res.json.actions_advised, null);
  });

  await t.test('invalid core extraction still gives pending with transcript (regression check)', async () => {
    const ctx = await startTestApp();
    t.after(() => ctx.close());
    const payload = validPregnancyCallPayload({
      interaction_id: 'extract-core-bad-1',
      final_agent_variables: { case_type: 'unknown_flow', disposition: 'referred_phc' },
      output_agent_variables: {},
    });
    const res = await ctx.callEnd(payload);
    assert.equal(res.json.summary_status, 'pending');
    for (const issue of ['case_type_invalid', 'observations_missing', 'visit_summary_missing', 'follow_up_date_missing']) {
      assert.ok(res.json.issues.includes(issue), `missing issue ${issue}`);
    }
    const visit = ctx.db.prepare("SELECT * FROM visits WHERE interaction_id = 'extract-core-bad-1'").get();
    assert.equal(JSON.parse(visit.raw_transcript).length, 2);
    assert.ok(visit.raw_payload.length > 10);
  });
});
