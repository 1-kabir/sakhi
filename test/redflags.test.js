'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { checkRedFlags, RULES, getRuleIds } = require('../src/redflags');
const { startTestApp } = require('./helpers');

test('red-flag rule table is data-driven', () => {
  assert.deepEqual(Object.keys(RULES.flows).sort(), ['bp_followup', 'child_fever', 'pregnancy']);
  for (const key of Object.keys(RULES.flows)) {
    assert.ok(RULES.flows[key].rules.length >= 8, `${key} should have a complete rule set`);
  }
  assert.match(RULES.disclaimer, /Not a diagnosis/i);
  assert.match(RULES.disclaimer, /Never give medicine names or doses/i);
});

test('pregnancy flow', async (t) => {
  await t.test('convulsions triggers urgent escalation to PHC', () => {
    const res = checkRedFlags({ case_type: 'pregnancy', observations: { convulsions: true, vaginal_bleeding: false } });
    assert.equal(res.ok, true);
    assert.equal(res.red_flag, true);
    assert.equal(res.severity, 'urgent');
    assert.deepEqual(res.red_flags_hit.map((h) => h.id), ['preg_convulsions']);
    assert.match(res.escalation_instruction, /^RED FLAG:/);
    assert.match(res.escalation_instruction, /Refer to PHC now/);
    assert.match(res.speak, /Refer to PHC|refer the patient to PHC/i);
    assert.match(res.escalation_instruction, /Do not give any medicine or dose/);
    assert.match(res.disclaimer, /Not a diagnosis/);
  });

  await t.test('high BP in pregnancy (142/92) triggers a PHC referral (today)', () => {
    const res = checkRedFlags({ case_type: 'pregnancy', observations: { bp_systolic: 142, bp_diastolic: 92 } });
    assert.equal(res.red_flag, true);
    assert.equal(res.severity, 'refer');
    assert.deepEqual(res.red_flags_hit.map((h) => h.id).sort(), ['preg_bp_diastolic', 'preg_bp_systolic']);
    assert.match(res.escalation_instruction, /Refer to PHC today/);
  });

  await t.test('clear pregnancy check returns no red flag', () => {
    const res = checkRedFlags({
      case_type: 'pregnancy',
      observations: {
        convulsions: false,
        vaginal_bleeding: false,
        severe_headache_blurred_vision: false,
        swelling_face_hands: false,
        reduced_fetal_movement: false,
        high_fever: false,
        bp_systolic: 118,
        bp_diastolic: 76,
      },
    });
    assert.equal(res.ok, true);
    assert.equal(res.red_flag, false);
    assert.equal(res.severity, 'none');
    assert.deepEqual(res.red_flags_hit, []);
    assert.match(res.escalation_instruction, /^No red flag found/);
    assert.match(res.speak, /No red flag/);
  });

  await t.test('string "yes"/"no" values from agent output are normalized', () => {
    const res = checkRedFlags({ case_type: 'pregnancy', observations: { vaginal_bleeding: 'yes', convulsions: 'no' } });
    assert.equal(res.red_flag, true);
    assert.deepEqual(res.red_flags_hit.map((h) => h.id), ['preg_vaginal_bleeding']);
  });
});

test('child fever flow', async (t) => {
  const dangerSigns = ['convulsions', 'not_able_to_drink', 'vomits_everything', 'lethargic_unconscious', 'chest_indrawing', 'stridor', 'difficulty_breathing'];
  for (const sign of dangerSigns) {
    await t.test(`${sign} triggers urgent escalation to PHC`, () => {
      const res = checkRedFlags({ case_type: 'child_fever', observations: { age_months: 36, [sign]: true } });
      assert.equal(res.ok, true);
      assert.equal(res.red_flag, true);
      assert.equal(res.severity, 'urgent');
      assert.equal(res.red_flags_hit.length, 1);
      assert.match(res.escalation_instruction, /Refer to PHC now/);
    });
  }

  await t.test('fast breathing thresholds are age-based (under 2 months: 60+)', () => {
    const hit = checkRedFlags({ case_type: 'child_fever', observations: { age_months: 1, resp_rate: 62 } });
    assert.deepEqual(hit.red_flags_hit.map((h) => h.id), ['child_fast_breathing_under_2m']);
    const clear = checkRedFlags({ case_type: 'child_fever', observations: { age_months: 1, resp_rate: 55 } });
    assert.equal(clear.red_flag, false);
  });

  await t.test('fast breathing thresholds are age-based (2 to 12 months: 50+)', () => {
    const hit = checkRedFlags({ case_type: 'child_fever', observations: { age_months: 8, resp_rate: 50 } });
    assert.deepEqual(hit.red_flags_hit.map((h) => h.id), ['child_fast_breathing_2_to_12m']);
    const clear = checkRedFlags({ case_type: 'child_fever', observations: { age_months: 8, resp_rate: 45 } });
    assert.equal(clear.red_flag, false);
  });

  await t.test('fast breathing thresholds are age-based (12 to 60 months: 40+)', () => {
    const hit = checkRedFlags({ case_type: 'child_fever', observations: { age_months: 36, resp_rate: 40 } });
    assert.deepEqual(hit.red_flags_hit.map((h) => h.id), ['child_fast_breathing_12_to_60m']);
    const clear = checkRedFlags({ case_type: 'child_fever', observations: { age_months: 36, resp_rate: 32 } });
    assert.equal(clear.red_flag, false);
  });

  await t.test('exactly 12 months uses the 40+ threshold', () => {
    const res = checkRedFlags({ case_type: 'child_fever', observations: { age_months: 12, resp_rate: 40 } });
    assert.deepEqual(res.red_flags_hit.map((h) => h.id), ['child_fast_breathing_12_to_60m']);
  });

  await t.test('missing age skips fast-breathing rules and reports checks_skipped', () => {
    const res = checkRedFlags({ case_type: 'child_fever', observations: { resp_rate: 55 } });
    assert.equal(res.ok, true);
    assert.equal(res.red_flag, false);
    const skippedIds = res.checks_skipped.map((s) => s.rule_id);
    assert.ok(skippedIds.includes('child_fast_breathing_2_to_12m'));
    assert.ok(skippedIds.includes('child_fast_breathing_12_to_60m'));
  });

  await t.test('fever for more than 7 days triggers referral', () => {
    const hit = checkRedFlags({ case_type: 'child_fever', observations: { fever_days: 8 } });
    assert.deepEqual(hit.red_flags_hit.map((h) => h.id), ['child_fever_over_7_days']);
    assert.match(hit.escalation_instruction, /Refer to PHC today/);
    const clear = checkRedFlags({ case_type: 'child_fever', observations: { fever_days: 3 } });
    assert.equal(clear.red_flag, false);
  });

  await t.test('clear child fever check returns no red flag', () => {
    const res = checkRedFlags({
      case_type: 'child_fever',
      observations: { age_months: 36, convulsions: false, not_able_to_drink: false, vomits_everything: false, lethargic_unconscious: false, chest_indrawing: false, resp_rate: 28, fever_days: 2 },
    });
    assert.equal(res.ok, true);
    assert.equal(res.red_flag, false);
    assert.deepEqual(res.red_flags_hit, []);
  });
});

test('BP follow-up flow', async (t) => {
  await t.test('BP 160/100 or more triggers urgent escalation', () => {
    const res = checkRedFlags({ case_type: 'bp_followup', observations: { bp_systolic: 165, bp_diastolic: 95 } });
    assert.equal(res.red_flag, true);
    assert.equal(res.severity, 'urgent');
    assert.deepEqual(res.red_flags_hit.map((h) => h.id).sort(), ['bp_diastolic_90', 'bp_systolic_160']);
    assert.match(res.escalation_instruction, /Refer to PHC now/);
  });

  await t.test('BP 140-159 / 90-99 triggers referral today', () => {
    const res = checkRedFlags({ case_type: 'bp_followup', observations: { bp_systolic: 150, bp_diastolic: 95 } });
    assert.equal(res.red_flag, true);
    assert.equal(res.severity, 'refer');
    assert.deepEqual(res.red_flags_hit.map((h) => h.id).sort(), ['bp_diastolic_90', 'bp_systolic_140']);
    assert.match(res.escalation_instruction, /Refer to PHC today/);
  });

  await t.test('warning symptom (severe headache) triggers urgent escalation even with normal BP', () => {
    const res = checkRedFlags({ case_type: 'bp_followup', observations: { bp_systolic: 128, bp_diastolic: 80, severe_headache: true } });
    assert.equal(res.red_flag, true);
    assert.equal(res.severity, 'urgent');
    assert.deepEqual(res.red_flags_hit.map((h) => h.id), ['bp_severe_headache']);
  });

  await t.test('controlled BP with no warning symptoms returns no red flag', () => {
    const res = checkRedFlags({
      case_type: 'bp_followup',
      observations: { bp_systolic: 128, bp_diastolic: 82, severe_headache: false, blurred_vision: false, chest_pain: false, breathlessness: false },
    });
    assert.equal(res.ok, true);
    assert.equal(res.red_flag, false);
    assert.match(res.escalation_instruction, /^No red flag found/);
  });
});

test('red-flag engine safety and determinism', async (t) => {
  await t.test('same input gives identical output (deterministic)', () => {
    const input = { case_type: 'pregnancy', observations: { convulsions: true, bp_systolic: 150 } };
    assert.deepEqual(checkRedFlags(input), checkRedFlags(input));
  });

  await t.test('never returns a medicine or a dose in any rule', () => {
    const allRules = Object.values(RULES.flows).flatMap((f) => f.rules);
    for (const rule of allRules) {
      assert.doesNotMatch(rule.label, /\b\d+\s?(mg|ml|mcg|g)\b/i, `dose-like text in rule ${rule.id}`);
      assert.doesNotMatch(rule.label, /paracetamol|amoxicillin|antibiotic|tablet/i, `medicine name in rule ${rule.id}`);
    }
    for (const flowKey of Object.keys(RULES.flows)) {
      const obs = {};
      for (const rule of RULES.flows[flowKey].rules) {
        if (rule.operator === 'is_true') obs[rule.field] = true;
        else obs[rule.field] = 999;
      }
      const res = checkRedFlags({ case_type: flowKey, observations: obs });
      assert.match(res.escalation_instruction, /Do not give any medicine or dose/);
      assert.doesNotMatch(res.escalation_instruction, /\b\d+\s?(mg|ml)\b/i);
    }
  });

  await t.test('unknown flow returns ok:false with a speakable message, not a crash', () => {
    const res = checkRedFlags({ case_type: 'dengue', observations: { fever_days: 2 } });
    assert.equal(res.ok, false);
    assert.equal(res.error, 'unknown_flow');
    assert.equal(res.red_flag, null);
    assert.equal(typeof res.speak, 'string');
  });

  await t.test('empty or unrecognised observations return ok:false, never a false clear', () => {
    const empty = checkRedFlags({ case_type: 'pregnancy', observations: {} });
    assert.equal(empty.ok, false);
    assert.equal(empty.red_flag, null);
    const unknown = checkRedFlags({ case_type: 'pregnancy', observations: { made_up_sign: true } });
    assert.equal(unknown.ok, false);
    assert.equal(unknown.error, 'no_recognised_observations');
    assert.equal(unknown.red_flag, null);
  });

  await t.test('accepts flow aliases (anc, fever, bp)', () => {
    assert.equal(checkRedFlags({ case_type: 'anc', observations: { convulsions: true } }).flow, 'pregnancy');
    assert.equal(checkRedFlags({ case_type: 'fever', observations: { convulsions: true } }).flow, 'child_fever');
    assert.equal(checkRedFlags({ case_type: 'bp', observations: { bp_systolic: 170 } }).flow, 'bp_followup');
  });

  await t.test('rule ids are unique per flow', () => {
    for (const key of Object.keys(RULES.flows)) {
      const ids = getRuleIds(key);
      assert.equal(new Set(ids).size, ids.length);
    }
  });
});

test('POST /tools/check_red_flags over HTTP (bearer auth)', async (t) => {
  const ctx = await startTestApp();
  t.after(() => ctx.close());

  await t.test('requires bearer auth', async () => {
    const res = await ctx.toolPost('check_red_flags', { case_type: 'pregnancy', observations: { convulsions: true } }, null);
    assert.equal(res.status, 401);
  });

  await t.test('returns escalation for each of the 3 flows', async () => {
    const cases = [
      { case_type: 'pregnancy', observations: { severe_headache_blurred_vision: true } },
      { case_type: 'child_fever', observations: { age_months: 20, chest_indrawing: true } },
      { case_type: 'bp_followup', observations: { bp_systolic: 170, bp_diastolic: 92 } },
    ];
    for (const body of cases) {
      const res = await ctx.toolPost('check_red_flags', {
        ...body,
        interaction_id: 'rf-http-1',
        user_identifier: '+919900000001',
        call_transcript: [],
        call_length: 20,
      });
      assert.equal(res.status, 200);
      assert.equal(res.json.ok, true);
      assert.equal(res.json.red_flag, true);
      assert.match(res.json.escalation_instruction, /Refer to PHC/);
      assert.match(res.json.escalation_instruction, /Do not give any medicine or dose/);
    }
  });

  await t.test('returns clear result for a clear report', async () => {
    const res = await ctx.toolPost('check_red_flags', { case_type: 'bp_followup', observations: { bp_systolic: 122, bp_diastolic: 78, chest_pain: false } });
    assert.equal(res.status, 200);
    assert.equal(res.json.red_flag, false);
    assert.match(res.json.escalation_instruction, /^No red flag found/);
  });

  await t.test('invalid input returns 200 with ok:false and speak', async () => {
    const res = await ctx.toolPost('check_red_flags', { case_type: 'pregnancy', observations: 'not json' });
    assert.equal(res.status, 200);
    assert.equal(res.json.ok, false);
    assert.equal(res.json.red_flag, null);
    assert.equal(typeof res.json.speak, 'string');
  });
});
