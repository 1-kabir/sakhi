'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startTestApp } = require('./helpers');
const { RULES } = require('../src/redflags');

const ROOT = path.resolve(__dirname, '..');
const agentDir = path.join(ROOT, 'agent');
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const readText = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('agent/ folder is complete', () => {
  const required = [
    'agent/README.md',
    'agent/agent.config.json',
    'agent/instruction.md',
    'agent/greeting.md',
    'agent/variables.input.json',
    'agent/variables.output.json',
    'agent/hooks.json',
    'agent/tools/get_household_context.json',
    'agent/tools/check_red_flags.json',
    'agent/tools/save_visit_note.json',
    'agent/knowledge-base/role-and-guardrails.md',
    'agent/knowledge-base/pregnancy-danger-signs.md',
    'agent/knowledge-base/child-fever-danger-signs.md',
    'agent/knowledge-base/bp-followup.md',
    'agent/tests/test-cases.md',
  ];
  for (const rel of required) {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), `missing ${rel}`);
    assert.ok(fs.statSync(path.join(ROOT, rel)).size > 50, `${rel} is empty`);
  }
  const config = readJson('agent/agent.config.json');
  assert.deepEqual(config.languages, ['en-IN', 'hi-IN', 'bn-IN']);
  assert.equal(config.models.llm, 'sarvam-105b-conversations');
  assert.match(config.models.asr, /Saaras v4/i);
  assert.equal(config.models.tts, 'Bulbul');
});

test('agent config is consistent with the implemented endpoints and schemas', async (t) => {
  const ctx = await startTestApp();
  t.after(() => ctx.close());

  await t.test('input variables cover every field returned by POST /hooks/call-start', async () => {
    const res = await ctx.request('POST', '/hooks/call-start', { body: { user_phone_number: '+919900000001' } });
    const vars = readJson('agent/variables.input.json').variables;
    const names = new Set(vars.map((v) => v.name));
    for (const key of Object.keys(res.json)) {
      assert.ok(names.has(key), `call-start field ${key} has no input variable definition`);
    }
    for (const v of vars) {
      assert.ok('default' in v, `input variable ${v.name} needs a default`);
      assert.ok('description' in v && v.description.length > 5);
    }
    const hooks = readJson('agent/hooks.json');
    for (const key of Object.keys(res.json)) {
      assert.ok(key in hooks.on_start.response_to_input_variable_mapping, `hooks.json missing mapping for ${key}`);
    }
  });

  await t.test('the 3 API tool files match the implemented POST /tools/* endpoints', async () => {
    const toolFiles = ['get_household_context', 'check_red_flags', 'save_visit_note'];
    for (const name of toolFiles) {
      const tool = readJson(`agent/tools/${name}.json`);
      assert.equal(tool.name, name);
      assert.equal(tool.endpoint.method, 'POST');
      assert.equal(tool.endpoint.path, `/tools/${name}`);
      assert.equal(tool.auth.type, 'bearer');
      assert.match(tool.auth.header, /Bearer/);
      assert.ok(tool.max_wait_seconds > 0 && tool.max_wait_seconds <= 10, 'tight timeout expected');
      assert.ok(typeof tool.if_it_fails === 'string' && tool.if_it_fails.length > 10);
      assert.ok(Array.isArray(tool.body) && tool.body.length >= 5);
      // The endpoint path exists and requires auth (401 without token).
      const noAuth = await ctx.request('POST', tool.endpoint.path, { body: {} });
      assert.equal(noAuth.status, 401, `${tool.endpoint.path} should require bearer auth`);
      assert.equal(noAuth.json.error, 'unauthorized');
    }

    const rf = readJson('agent/tools/check_red_flags.json');
    const bodyFields = rf.body.map((b) => b.field);
    for (const f of ['case_type', 'observations', 'interaction_id', 'user_identifier', 'call_transcript', 'call_length']) {
      assert.ok(bodyFields.includes(f), `check_red_flags body missing ${f}`);
    }
    assert.match(rf.description, /DETERMINISTIC/i);

    const sn = readJson('agent/tools/save_visit_note.json');
    const snFields = sn.body.map((b) => b.field);
    for (const f of ['interaction_id', 'notes', 'case_type', 'household_id']) {
      assert.ok(snFields.includes(f), `save_visit_note body missing ${f}`);
    }

    // The documented request examples actually work against the endpoints.
    const exampleCtx = await ctx.toolPost('get_household_context', { household_id: 'hh-demo-pregnancy', interaction_id: 'agent-example-1', user_identifier: '+919900000001' });
    assert.equal(exampleCtx.json.ok, true);
    const exampleRf = await ctx.toolPost('check_red_flags', rf.request_example);
    assert.equal(exampleRf.json.ok, true);
    assert.equal(exampleRf.json.red_flag, true);
    const exampleSn = await ctx.toolPost('save_visit_note', sn.request_example);
    assert.equal(exampleSn.json.ok, true);
  });

  await t.test('output variables cover every field the call-end parser reads', () => {
    const out = readJson('agent/variables.output.json').variables;
    const names = new Set(out.map((v) => v.name));
    for (const f of ['case_type', 'household_id', 'observations', 'red_flags_hit', 'visit_summary', 'disposition', 'follow_up_date']) {
      assert.ok(names.has(f), `output variable ${f} missing`);
    }
    for (const v of out) {
      assert.ok(['String', 'Enum'].includes(v.type), `bad type for ${v.name}`);
      assert.ok(v.extraction_prompt && v.extraction_prompt.length > 30, `extraction prompt too short for ${v.name}`);
      if (v.type === 'Enum') assert.ok(Array.isArray(v.enum_values) && v.enum_values.length >= 3);
    }
    const caseType = out.find((v) => v.name === 'case_type');
    assert.deepEqual([...caseType.enum_values].sort(), Object.keys(RULES.flows).sort());
  });

  await t.test('hooks.json matches the implemented hook endpoints', () => {
    const hooks = readJson('agent/hooks.json');
    assert.equal(hooks.on_start.path, '/hooks/call-start');
    assert.equal(hooks.on_start.method, 'POST');
    assert.equal(hooks.on_end.path, '/hooks/call-end');
    assert.equal(hooks.saved_webhook.callback_url.endsWith('/hooks/call-end'), true);
    assert.equal(hooks.saved_webhook.signature_header, 'Sarvam-Signature');
    assert.equal(hooks.saved_webhook.timestamp_header, 'Sarvam-Timestamp');
    assert.match(hooks.saved_webhook.signature_scheme, /raw body/i);
  });

  await t.test('instruction and greeting contain persona, guardrails, tools, languages and disclaimer', () => {
    const instruction = readText('agent/instruction.md');
    const greeting = readText('agent/greeting.md');
    for (const tool of ['get_household_context', 'check_red_flags', 'save_visit_note']) {
      assert.ok(instruction.toLowerCase().includes(`call tool:${tool}`), `instruction missing call tool:${tool}`);
    }
    assert.match(instruction, /Refer to PHC/);
    assert.match(instruction, /one question at a time/i);
    assert.match(instruction, /Hinglish/);
    assert.match(instruction, /Banglish/);
    assert.match(instruction, /NEVER diagnose/i);
    assert.match(instruction, /NEVER give a medicine name/i);
    assert.match(instruction, /not a medical diagnosis/i);
    assert.match(greeting, /not a medical diagnosis/i);
    assert.match(greeting, /@worker_known/);
    assert.match(greeting, /@last_visit_summary/);
    for (const lang of ['Hindi', 'Bengali']) assert.ok(instruction.includes(lang));
  });

  await t.test('knowledge-base rule ids match src/redflags/rules.json and sources exist in SOURCES.md', () => {
    const sources = readText('SOURCES.md');
    const kbFiles = [
      ['agent/knowledge-base/pregnancy-danger-signs.md', 'pregnancy'],
      ['agent/knowledge-base/child-fever-danger-signs.md', 'child_fever'],
      ['agent/knowledge-base/bp-followup.md', 'bp_followup'],
    ];
    for (const [file, flow] of kbFiles) {
      const text = readText(file);
      for (const rule of RULES.flows[flow].rules) {
        assert.ok(text.includes(rule.id), `${file} missing rule id ${rule.id}`);
      }
      const refs = [...text.matchAll(/\[S(\d+)\]/g)].map((m) => `S${m[1]}`);
      assert.ok(refs.length >= 2, `${file} needs source references`);
      for (const ref of refs) assert.ok(sources.includes(`[${ref}]`), `${file} cites [${ref}] which is not in SOURCES.md`);
    }
    const role = readText('agent/knowledge-base/role-and-guardrails.md');
    assert.match(role, /Not a medical diagnosis|not a medical device/i);
    assert.match(role, /108/);
  });

  await t.test('no real-looking secrets are committed in agent/ or docs', () => {
    const files = [];
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(p);
        else files.push(p);
      }
    };
    walk(agentDir);
    files.push(path.join(ROOT, 'README.md'), path.join(ROOT, 'SOURCES.md'));
    const sourcesDir = path.join(ROOT, 'docs', 'specs');
    if (fs.existsSync(sourcesDir)) walk(sourcesDir);
    for (const f of files) {
      const text = fs.readFileSync(f, 'utf8');
      assert.doesNotMatch(text, /whsec_[A-Za-z0-9]{20,}/, `possible real webhook secret in ${f}`);
      assert.doesNotMatch(text, /sk_[A-Za-z0-9]{20,}/, `possible real API key in ${f}`);
      assert.doesNotMatch(text, /[a-f0-9]{64}/, `possible hardcoded 32-byte hex token in ${f}`);
    }
  });
});
