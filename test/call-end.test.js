'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { startTestApp, validPregnancyCallPayload, todayIso } = require('./helpers');

test('POST /hooks/call-end — valid signed delivery', async (t) => {
  const ctx = await startTestApp();
  t.after(() => ctx.close());

  const payload = validPregnancyCallPayload();

  await t.test('writes visit + final summary + follow-up and links the household', async () => {
    const res = await ctx.callEnd(payload, { timestamp: String(Math.floor(Date.now() / 1000)) });
    assert.equal(res.status, 200);
    assert.equal(res.json.ok, true);
    assert.equal(res.json.duplicate, false);
    assert.equal(res.json.summary_status, 'final');
    assert.equal(res.json.household_id, 'hh-demo-pregnancy');
    assert.equal(res.json.pending_reason, null);
    assert.ok(Number.isInteger(res.json.follow_up_id));

    const visit = ctx.db.prepare('SELECT * FROM visits WHERE interaction_id = ?').get(payload.interaction_id);
    assert.equal(visit.status, 'completed');
    assert.equal(visit.household_id, 'hh-demo-pregnancy');
    assert.equal(visit.worker_name, 'Meera (demo ASHA)');
    assert.equal(visit.duration_seconds, 96.4);
    assert.equal(visit.ended_at, payload.end_datetime);
    assert.equal(JSON.parse(visit.raw_transcript).length, 2);
    assert.equal(JSON.parse(visit.raw_payload).interaction_id, payload.interaction_id);

    const summary = ctx.db.prepare('SELECT * FROM summaries WHERE visit_id = ?').get(visit.id);
    assert.equal(summary.status, 'final');
    assert.equal(summary.disposition, 'follow_up_scheduled');
    assert.equal(summary.follow_up_date, todayIso());
    assert.equal(JSON.parse(summary.observations).convulsions, false);
    assert.deepEqual(JSON.parse(summary.red_flags_hit), []);

    const followUp = ctx.db.prepare('SELECT * FROM follow_ups WHERE id = ?').get(res.json.follow_up_id);
    assert.equal(followUp.household_id, 'hh-demo-pregnancy');
    assert.equal(followUp.visit_id, visit.id);
    assert.equal(followUp.due_date, todayIso());
    assert.equal(followUp.status, 'pending');
  });

  await t.test('idempotent on interaction_id: second delivery is a duplicate', async () => {
    const countBefore = ctx.db.prepare('SELECT COUNT(*) AS c FROM visits').get().c;
    const res = await ctx.callEnd(payload);
    assert.equal(res.status, 200);
    assert.equal(res.json.ok, true);
    assert.equal(res.json.duplicate, true);
    assert.equal(res.json.summary_status, 'final');
    const countAfter = ctx.db.prepare('SELECT COUNT(*) AS c FROM visits').get().c;
    assert.equal(countAfter, countBefore);
    const followUps = ctx.db.prepare('SELECT COUNT(*) AS c FROM follow_ups WHERE visit_id = ?').get(res.json.visit_id).c;
    assert.equal(followUps, 1);
  });

  await t.test('duplicate delivery with different data does not overwrite the stored record', async () => {
    const changed = validPregnancyCallPayload({
      final_agent_variables: {
        ...payload.final_agent_variables,
        visit_summary: 'CHANGED SUMMARY SHOULD NOT OVERWRITE',
        disposition: 'referred_phc',
      },
      interaction_transcript: [{ role: 'user', en_text: 'changed transcript' }],
    });
    const res = await ctx.callEnd(changed);
    assert.equal(res.json.duplicate, true);
    const visit = ctx.db.prepare('SELECT * FROM visits WHERE interaction_id = ?').get(payload.interaction_id);
    assert.match(JSON.parse(visit.raw_transcript)[0].en_text, /Sakhi/);
    const summary = ctx.db.prepare('SELECT * FROM summaries WHERE visit_id = ?').get(visit.id);
    assert.match(summary.summary_text, /ANC check/);
  });
});

test('POST /hooks/call-end — signature and timestamp checks', async (t) => {
  const ctx = await startTestApp();
  t.after(() => ctx.close());
  const payload = validPregnancyCallPayload({ interaction_id: 'sig-test-1' });

  await t.test('rejects a bad signature with 401 and does not store a visit', async () => {
    const res = await ctx.callEnd(payload, { signatureOverride: 'sha256=' + '0'.repeat(64) });
    assert.equal(res.status, 401);
    assert.equal(res.json.ok, false);
    assert.equal(res.json.error, 'signature_mismatch');
    const count = ctx.db.prepare("SELECT COUNT(*) AS c FROM visits WHERE interaction_id = 'sig-test-1'").get().c;
    assert.equal(count, 0);
  });

  await t.test('rejects missing signature and missing timestamp headers', async () => {
    const noSig = await ctx.request('POST', '/hooks/call-end', { body: payload });
    assert.equal(noSig.status, 401);
    assert.equal(noSig.json.error, 'missing_signature');

    const noTs = await ctx.request('POST', '/hooks/call-end', {
      body: payload,
      headers: { 'Sarvam-Signature': 'sha256=' + 'a'.repeat(64) },
    });
    assert.equal(noTs.status, 401);
    assert.equal(noTs.json.error, 'missing_timestamp');
  });

  await t.test('rejects a timestamp older than 5 minutes', async () => {
    const old = String(Math.floor(Date.now() / 1000) - 301);
    const res = await ctx.callEnd(payload, { timestamp: old });
    assert.equal(res.status, 401);
    assert.equal(res.json.error, 'stale_timestamp');
  });

  await t.test('rejects a timestamp more than 5 minutes in the future', async () => {
    const future = String(Math.floor(Date.now() / 1000) + 301);
    const res = await ctx.callEnd(payload, { timestamp: future });
    assert.equal(res.status, 401);
    assert.equal(res.json.error, 'stale_timestamp');
  });

  await t.test('accepts a timestamp just inside the 5 minute window', async () => {
    const recent = String(Math.floor(Date.now() / 1000) - 240);
    const res = await ctx.callEnd(payload, { timestamp: recent });
    assert.equal(res.status, 200);
    assert.equal(res.json.ok, true);
  });

  await t.test('verifies over the RAW body: re-serialized or modified body fails', async () => {
    const raw = JSON.stringify(payload);
    const ts = String(Math.floor(Date.now() / 1000));
    const rawBytes = Buffer.from(raw, 'utf8');
    const { signWebhook } = require('../src/webhook-signature');
    const headers = signWebhook(rawBytes, ctx.WEBHOOK_SECRET, ts);
    // Same JSON semantics, different bytes (extra space) must fail.
    const modified = JSON.stringify(payload, null, 2);
    const res = await ctx.request('POST', '/hooks/call-end', {
      body: modified,
      headers: { ...headers, 'content-type': 'application/json' },
    });
    assert.equal(res.status, 401);
    assert.equal(res.json.error, 'signature_mismatch');
  });

  await t.test('rejects a delivery signed with the wrong secret', async () => {
    const res = await ctx.callEnd(payload, { secret: 'whsec_wrong_secret' });
    assert.equal(res.status, 401);
    assert.equal(res.json.error, 'signature_mismatch');
  });

  await t.test('valid signature but invalid JSON body returns 400', async () => {
    const res = await ctx.callEnd(null, { rawBody: '{broken json' });
    assert.equal(res.status, 400);
    assert.equal(res.json.error, 'invalid_json');
  });

  await t.test('valid signature but missing interaction_id returns 400', async () => {
    const { interaction_id, ...withoutId } = payload;
    const res = await ctx.callEnd(withoutId);
    assert.equal(res.status, 400);
    assert.equal(res.json.error, 'missing_interaction_id');
  });
});

test('POST /hooks/call-end — malformed extraction keeps the call record', async (t) => {
  const ctx = await startTestApp();
  t.after(() => ctx.close());
  const today = todayIso();

  await t.test('missing and malformed fields => pending summary, transcript retained, no follow-up', async () => {
    const payload = validPregnancyCallPayload({
      interaction_id: 'bad-extraction-1',
      final_agent_variables: {
        case_type: 'not_a_flow',
        observations: '{"convulsions": tru',
        disposition: 'maybe_later',
        follow_up_date: '2026-13-45',
      },
      output_agent_variables: {},
    });
    const res = await ctx.callEnd(payload);
    assert.equal(res.status, 200);
    assert.equal(res.json.ok, true);
    assert.equal(res.json.summary_status, 'pending');
    assert.equal(res.json.follow_up_id, null);
    for (const expected of ['case_type_invalid', 'observations_malformed', 'disposition_invalid', 'follow_up_date_invalid', 'visit_summary_missing']) {
      assert.ok(res.json.issues.includes(expected), `expected issue ${expected}, got ${res.json.issues.join(',')}`);
    }

    const visit = ctx.db.prepare("SELECT * FROM visits WHERE interaction_id = 'bad-extraction-1'").get();
    assert.ok(visit, 'visit must be stored');
    assert.equal(visit.status, 'completed');
    assert.equal(JSON.parse(visit.raw_transcript).length, 2, 'raw transcript must be retained');
    const summary = ctx.db.prepare('SELECT * FROM summaries WHERE visit_id = ?').get(visit.id);
    assert.equal(summary.status, 'pending');
    assert.equal(summary.observations, null);
    assert.match(summary.pending_reason, /observations_malformed/);
    const followUps = ctx.db.prepare('SELECT COUNT(*) AS c FROM follow_ups WHERE visit_id = ?').get(visit.id).c;
    assert.equal(followUps, 0);
  });

  await t.test('empty final_agent_variables and output_agent_variables => pending with all missing issues', async () => {
    const payload = validPregnancyCallPayload({
      interaction_id: 'bad-extraction-2',
      final_agent_variables: {},
      output_agent_variables: null,
    });
    const res = await ctx.callEnd(payload);
    assert.equal(res.status, 200);
    assert.equal(res.json.summary_status, 'pending');
    assert.deepEqual(
      [...res.json.issues].sort(),
      ['case_type_missing', 'disposition_missing', 'follow_up_date_missing', 'observations_missing', 'visit_summary_missing'].sort()
    );
    const visit = ctx.db.prepare("SELECT * FROM visits WHERE interaction_id = 'bad-extraction-2'").get();
    assert.equal(JSON.parse(visit.raw_transcript).length, 2);
  });

  await t.test('non-array transcript => pending transcript_missing but visit still stored', async () => {
    const payload = validPregnancyCallPayload({
      interaction_id: 'bad-extraction-3',
      interaction_transcript: 'not an array',
    });
    const res = await ctx.callEnd(payload);
    assert.equal(res.json.summary_status, 'pending');
    assert.ok(res.json.issues.includes('transcript_missing'));
    const visit = ctx.db.prepare("SELECT * FROM visits WHERE interaction_id = 'bad-extraction-3'").get();
    assert.ok(visit);
    assert.equal(visit.raw_transcript, null);
    assert.match(visit.raw_payload, /not an array/);
  });

  await t.test('observations supplied as a JSON string are accepted', async () => {
    const payload = validPregnancyCallPayload({
      interaction_id: 'string-observations-1',
      final_agent_variables: {
        case_type: 'pregnancy',
        household_id: 'hh-demo-pregnancy',
        observations: JSON.stringify({ convulsions: 'no', vaginal_bleeding: 'no', bp_systolic: 118, bp_diastolic: 76 }),
        red_flags_hit: 'none',
        visit_summary: 'ANC check, no danger signs. BP 118/76.',
        disposition: 'visit_completed',
        follow_up_date: today,
      },
      output_agent_variables: {},
    });
    const res = await ctx.callEnd(payload);
    assert.equal(res.json.summary_status, 'final');
    const visit = ctx.db.prepare("SELECT id FROM visits WHERE interaction_id = 'string-observations-1'").get();
    const summary = ctx.db.prepare('SELECT * FROM summaries WHERE visit_id = ?').get(visit.id);
    assert.deepEqual(JSON.parse(summary.observations), { convulsions: false, vaginal_bleeding: false, bp_systolic: 118, bp_diastolic: 76 });
    assert.deepEqual(JSON.parse(summary.red_flags_hit), []);
  });
});

test('POST /hooks/call-end — deterministic red flags and draft promotion', async (t) => {
  const ctx = await startTestApp();
  t.after(() => ctx.close());
  const today = todayIso();

  await t.test('child fever red flag in observations is added even when agent reports none', async () => {
    const payload = validPregnancyCallPayload({
      interaction_id: 'child-redflag-1',
      user_phone_number: '+919900000002',
      final_agent_variables: {
        case_type: 'child_fever',
        household_id: 'hh-demo-child-fever',
        observations: { age_months: 36, convulsions: true, not_able_to_drink: false, resp_rate: 44, fever_days: 3 },
        red_flags_hit: 'none',
        visit_summary: 'Child 3 years, fever 3 days, convulsions reported. Referred to PHC.',
        disposition: 'referred_phc',
        follow_up_date: today,
      },
      output_agent_variables: {},
    });
    const res = await ctx.callEnd(payload);
    assert.equal(res.json.summary_status, 'final');
    assert.deepEqual([...res.json.red_flags_hit].sort(), ['child_convulsions', 'child_fast_breathing_12_to_60m'].sort());
    assert.equal(res.json.household_id, 'hh-demo-child-fever');
  });

  await t.test('agent-reported valid rule ids are unioned and unknown ids are dropped', async () => {
    const payload = validPregnancyCallPayload({
      interaction_id: 'bp-redflag-1',
      user_phone_number: '+919900000003',
      final_agent_variables: {
        case_type: 'bp_followup',
        household_id: 'hh-demo-bp',
        observations: { bp_systolic: 150, bp_diastolic: 95, chest_pain: false },
        red_flags_hit: 'bp_systolic_140, bp_made_up_rule',
        visit_summary: 'BP 150/95. Referred to PHC.',
        disposition: 'referred_phc',
        follow_up_date: today,
      },
      output_agent_variables: {},
    });
    const res = await ctx.callEnd(payload);
    assert.equal(res.json.summary_status, 'final');
    assert.deepEqual([...res.json.red_flags_hit].sort(), ['bp_diastolic_90', 'bp_systolic_140'].sort());
  });

  await t.test('a draft visit from save_visit_note is completed by the matching call-end', async () => {
    const iid = 'draft-then-end-1';
    const draft = await ctx.toolPost('save_visit_note', {
      interaction_id: iid,
      user_identifier: '+919900000001',
      case_type: 'pregnancy',
      notes: 'Dictated note mid-call.',
      call_length: 30,
    });
    assert.equal(draft.json.ok, true);
    assert.equal(draft.json.visit_status, 'draft');

    const payload = validPregnancyCallPayload({ interaction_id: iid });
    const res = await ctx.callEnd(payload);
    assert.equal(res.status, 200);
    assert.equal(res.json.duplicate, false);
    assert.equal(res.json.visit_id, draft.json.visit_id);
    assert.equal(res.json.summary_status, 'final');

    const visit = ctx.db.prepare('SELECT * FROM visits WHERE interaction_id = ?').get(iid);
    assert.equal(visit.status, 'completed');
    assert.equal(visit.source, 'webhook');
    assert.match(visit.draft_notes, /Dictated note mid-call/);
    assert.equal(JSON.parse(visit.raw_transcript).length, 2);
    const summary = ctx.db.prepare('SELECT * FROM summaries WHERE visit_id = ?').get(visit.id);
    assert.equal(summary.status, 'final');
  });

  await t.test('unknown caller phone still stores the call with household_id null', async () => {
    const payload = validPregnancyCallPayload({
      interaction_id: 'unknown-caller-1',
      user_phone_number: '+919999999999',
      final_agent_variables: {
        case_type: 'child_fever',
        observations: { age_months: 8, not_able_to_drink: true },
        red_flags_hit: '',
        visit_summary: 'Infant 8 months, not able to drink. Referred to PHC.',
        disposition: 'referred_phc',
        follow_up_date: today,
      },
      output_agent_variables: {},
    });
    const res = await ctx.callEnd(payload);
    assert.equal(res.status, 200);
    assert.equal(res.json.household_id, null);
    assert.equal(res.json.summary_status, 'final');
    assert.deepEqual(res.json.red_flags_hit, ['child_not_able_to_drink']);
  });
});
