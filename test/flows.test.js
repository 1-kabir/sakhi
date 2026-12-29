'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { RULES, checkRedFlags } = require('../src/redflags');
const { FLOWS, getFollowUpRule, getEscalationScript, resolveFlowData } = require('../src/flows');
const { startTestApp, todayIso } = require('./helpers');

const ROOT = path.resolve(__dirname, '..');
const readText = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const sourcesText = readText('SOURCES.md');
const sourceKeys = new Set([...sourcesText.matchAll(/\[S(\d+)\]/g)].map((m) => `S${m[1]}`));

function addDays(iso, days) {
  const d = new Date(`${iso}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

test('flow data files: checklists, escalation scripts, follow-up rules for 3 flows', async (t) => {
  await t.test('flows.json has the same 3 flows and aliases as rules.json', () => {
    assert.deepEqual(Object.keys(FLOWS.flows).sort(), Object.keys(RULES.flows).sort());
    for (const key of Object.keys(FLOWS.flows)) {
      assert.deepEqual([...FLOWS.flows[key].aliases].sort(), [...RULES.flows[key].aliases].sort());
      assert.equal(resolveFlowData(key), key);
    }
  });

  await t.test('every flow has a one-question-at-a-time checklist with observation keys', () => {
    for (const [flowKey, flow] of Object.entries(FLOWS.flows)) {
      assert.ok(Array.isArray(flow.checklist) && flow.checklist.length >= 8, `${flowKey} checklist too short`);
      assert.match(flow.checklist_intro, /one question at a time/i);
      const ids = new Set();
      for (const item of flow.checklist) {
        assert.ok(item.id && !ids.has(item.id), `duplicate or missing checklist id in ${flowKey}`);
        ids.add(item.id);
        assert.ok(item.question.endsWith('?'), `checklist question should be a question: ${item.id}`);
        assert.match(item.question, /\?$/);
        assert.ok(['yes_no', 'number'].includes(item.type), `bad type ${item.id}`);
        assert.ok(Array.isArray(item.sources) && item.sources.length > 0, `${item.id} needs sources`);
        for (const s of item.sources) assert.ok(sourceKeys.has(s), `${item.id} cites unknown ${s}`);
      }
      // Rule-linked checklist keys must match rule fields in rules.json.
      const ruleFields = new Set();
      for (const rule of RULES.flows[flowKey].rules) {
        ruleFields.add(rule.field);
        for (const k of Object.keys(rule.when || {})) ruleFields.add(k.replace(/_(lt|lte|gt|gte)$/, ''));
      }
      for (const item of flow.checklist) {
        if (item.red_flag_key === false) continue;
        assert.ok(ruleFields.has(item.observation), `${item.id} key ${item.observation} is not used by any rule`);
      }
    }
  });

  await t.test('every flow has urgent and refer escalation scripts with what to tell family', () => {
    for (const [flowKey, flow] of Object.entries(FLOWS.flows)) {
      for (const severity of ['urgent', 'refer']) {
        const script = flow.escalation[severity];
        assert.ok(script, `${flowKey} missing ${severity} escalation`);
        assert.match(script.refer_to_phc, /Refer to PHC (now|today)/);
        assert.ok(Array.isArray(script.what_to_tell_family) && script.what_to_tell_family.length >= 3);
        const joined = script.what_to_tell_family.join(' ');
        assert.match(joined, /108 or 102/);
        assert.match(joined, /no medicine|not to give any medicine/i);
        assert.doesNotMatch(joined, /\b\d+\s?(mg|ml|mcg)\b/i);
        assert.ok(script.sources.length > 0);
        for (const s of script.sources) assert.ok(sourceKeys.has(s), `${flowKey} escalation cites unknown ${s}`);
      }
      const returned = getEscalationScript(flowKey, 'urgent');
      assert.match(returned.refer_to_phc, /Refer to PHC now/);
    }
  });

  await t.test('every flow has red-flag and clear follow-up rules with sources', () => {
    const fixedToday = new Date('2026-12-27T00:00:00.000Z');
    for (const [flowKey, flow] of Object.entries(FLOWS.flows)) {
      assert.ok(Array.isArray(flow.follow_up_rules) && flow.follow_up_rules.length === 2, `${flowKey} needs 2 follow-up rules`);
      const ids = flow.follow_up_rules.map((r) => r.id);
      for (const id of ids) assert.ok(sourcesText.includes(id), `SOURCES.md missing follow-up rule ${id}`);
      for (const rule of flow.follow_up_rules) {
        assert.ok(Array.isArray(rule.sources) && rule.sources.length > 0);
        for (const s of rule.sources) assert.ok(sourceKeys.has(s), `${rule.id} cites unknown ${s}`);
      }
      const redRule = getFollowUpRule(flowKey, { redFlag: true, severity: 'urgent', today: fixedToday });
      assert.equal(redRule.interval_days, 0);
      assert.equal(redRule.due_date, '2026-12-27');
      const clearRule = getFollowUpRule(flowKey, { redFlag: false, today: fixedToday });
      assert.ok(clearRule);
    }
    // Sourced fixed intervals: child fever clear = 2 days; BP clear = 30 days; pregnancy clear = worker confirmed.
    assert.equal(getFollowUpRule('child_fever', { redFlag: false, today: fixedToday }).interval_days, 2);
    assert.equal(getFollowUpRule('child_fever', { redFlag: false, today: fixedToday }).due_date, addDays('2026-12-27', 2));
    assert.equal(getFollowUpRule('bp_followup', { redFlag: false, today: fixedToday }).interval_days, 30);
    assert.equal(getFollowUpRule('bp_followup', { redFlag: false, today: fixedToday }).due_date, addDays('2026-12-27', 30));
    const pregClear = getFollowUpRule('pregnancy', { redFlag: false, today: fixedToday });
    assert.equal(pregClear.interval_days, null);
    assert.equal(pregClear.due_date, null);
    assert.equal(pregClear.due, 'worker_confirmed');
    assert.match(pregClear.interval_text, /ANC/);
  });

  await t.test('every red-flag rule cites existing SOURCES.md entries', () => {
    for (const [flowKey, flow] of Object.entries(RULES.flows)) {
      assert.ok(Array.isArray(flow.sources) && flow.sources.length > 0, `${flowKey} needs flow sources`);
      for (const rule of flow.rules) {
        assert.ok(Array.isArray(rule.sources) && rule.sources.length > 0, `${rule.id} has no source`);
        for (const s of rule.sources) {
          assert.ok(sourceKeys.has(s), `${rule.id} cites ${s} which is not defined in SOURCES.md`);
        }
        // SOURCES.md must list the rule id next to its sources in the rule-to-source map.
        const line = sourcesText.split('\n').find((l) => l.includes(`\`${rule.id}\``) && l.startsWith(`| ${flowKey} |`));
        assert.ok(line, `SOURCES.md rule map missing row for ${rule.id}`);
        for (const s of rule.sources) {
          assert.ok(line.includes(`[${s}]`), `SOURCES.md row for ${rule.id} missing [${s}]`);
        }
      }
    }
  });

  await t.test('check_red_flags returns rule sources, escalation script and follow-up rule per flow', () => {
    const cases = [
      { case_type: 'pregnancy', observations: { convulsions: true }, rule: 'preg_convulsions', escalation: /Refer to PHC now/, interval: 0 },
      { case_type: 'child_fever', observations: { age_months: 36, not_able_to_drink: true }, rule: 'child_not_able_to_drink', escalation: /Refer to PHC now/, interval: 0 },
      { case_type: 'bp_followup', observations: { bp_systolic: 165, bp_diastolic: 95, chest_pain: true }, rule: 'bp_systolic_160', escalation: /Refer to PHC now/, interval: 0 },
    ];
    for (const c of cases) {
      const res = checkRedFlags({ case_type: c.case_type, observations: c.observations });
      assert.equal(res.ok, true);
      assert.equal(res.red_flag, true);
      const hit = res.red_flags_hit.find((h) => h.id === c.rule);
      assert.ok(hit, `${c.case_type} should hit ${c.rule}`);
      assert.ok(hit.sources.length > 0, `${c.rule} hit has no sources`);
      for (const s of hit.sources) assert.ok(sourceKeys.has(s));
      assert.ok(res.escalation_script, `${c.case_type} missing escalation_script`);
      assert.match(res.escalation_script.refer_to_phc, c.escalation);
      assert.match(res.escalation_script.what_to_tell_family.join(' '), /108 or 102/);
      assert.equal(res.follow_up_rule.interval_days, c.interval);
      assert.equal(res.follow_up_rule.due_date, todayIso());
      assert.ok(res.follow_up_rule.sources.length > 0);
      assert.ok(res.sources.length > 0);
    }
  });

  await t.test('clear checks include the flow follow-up rule and no escalation script', () => {
    const res = checkRedFlags({ case_type: 'child_fever', observations: { age_months: 36, resp_rate: 28, fever_days: 2 } });
    assert.equal(res.red_flag, false);
    assert.equal(res.escalation_script, null);
    assert.equal(res.follow_up_rule.rule_id, 'child_fever_clear_2_days');
    assert.equal(res.follow_up_rule.interval_days, 2);
    assert.equal(res.follow_up_rule.due_date, addDays(todayIso(), 2));
  });
});

test('agent knowledge base and instruction cover flows, sources and follow-up rules', async (t) => {
  await t.test('each flow KB doc cites every rule id with its source keys', () => {
    const kbFiles = [
      ['agent/knowledge-base/pregnancy-danger-signs.md', 'pregnancy'],
      ['agent/knowledge-base/child-fever-danger-signs.md', 'child_fever'],
      ['agent/knowledge-base/bp-followup.md', 'bp_followup'],
    ];
    for (const [file, flow] of kbFiles) {
      const text = readText(file);
      for (const rule of RULES.flows[flow].rules) {
        const row = text.split('\n').find((l) => l.startsWith(`| \`${rule.id}\` |`));
        assert.ok(row, `${file} missing rule row for ${rule.id}`);
        for (const s of rule.sources) assert.ok(row.includes(`[${s}]`), `${file} row ${rule.id} missing [${s}]`);
      }
      for (const rule of FLOWS.flows[flow].follow_up_rules) {
        assert.ok(text.includes(rule.id) || readText('agent/knowledge-base/follow-up-intervals.md').includes(rule.id), `${file} missing follow-up rule ${rule.id}`);
      }
    }
    const intervals = readText('agent/knowledge-base/follow-up-intervals.md');
    for (const flow of Object.values(FLOWS.flows)) {
      for (const rule of flow.follow_up_rules) {
        assert.ok(intervals.includes(rule.id), `follow-up-intervals.md missing ${rule.id}`);
        for (const s of rule.sources) assert.ok(sourceKeys.has(s));
      }
    }
  });

  await t.test('flow-checklists.md matches flows.json questions and observation keys', () => {
    const text = readText('agent/knowledge-base/flow-checklists.md');
    for (const [flowKey, flow] of Object.entries(FLOWS.flows)) {
      assert.ok(text.includes(`case_type = ${flowKey}`));
      for (const item of flow.checklist) {
        assert.ok(text.includes(item.question), `flow-checklists.md missing question for ${item.id}`);
        assert.ok(text.includes(item.observation), `flow-checklists.md missing key ${item.observation}`);
      }
    }
  });

  await t.test('instruction contains all flow checklist questions, recall, resume, conflict and follow-up rules', () => {
    const instruction = readText('agent/instruction.md');
    for (const flow of Object.values(FLOWS.flows)) {
      for (const item of flow.checklist) {
        assert.ok(instruction.includes(item.question), `instruction missing question: ${item.question}`);
      }
    }
    for (const token of ['@last_visit_key_facts', '@pending_follow_ups', '@disambiguation_question', '@draft_visit_pending', '@draft_interaction_id', 'resume_draft_interaction_id', 'confirm_conflict', 'conflict_confirmed', 'follow_up_rule', 'what_to_tell_family', 'one question at a time']) {
      assert.ok(instruction.includes(token), `instruction missing ${token}`);
    }
  });
});

test('POST /tools/check_red_flags exposes escalation script and follow-up rule', async (t) => {
  const ctx = await startTestApp();
  t.after(() => ctx.close());
  const res = await ctx.toolPost('check_red_flags', { case_type: 'pregnancy', observations: { convulsions: true } });
  assert.equal(res.json.ok, true);
  assert.equal(res.json.red_flag, true);
  assert.equal(res.json.escalation_script.refer_to_phc, 'Refer to PHC now. Do not wait.');
  assert.ok(res.json.follow_up_rule);
  assert.equal(res.json.follow_up_rule.due_date, todayIso());
});
