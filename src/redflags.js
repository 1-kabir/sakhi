'use strict';

const RULES = require('./redflags/rules.json');
const { getFollowUpRule, getEscalationScript } = require('./flows');

const SEVERITY_RANK = { none: 0, refer: 1, urgent: 2 };
const DISCLAIMER = RULES.disclaimer;

function normalizeFlowName(value) {
  if (typeof value !== 'string') return null;
  return value.trim().toLowerCase().replace(/[\s-]+/g, '_');
}

function resolveFlow(caseType) {
  const name = normalizeFlowName(caseType);
  if (!name) return null;
  if (RULES.flows[name]) return name;
  for (const [flowKey, flow] of Object.entries(RULES.flows)) {
    if (flow.aliases.includes(name)) return flowKey;
  }
  return null;
}

/** Normalize observation values from LLM output: "yes"/"no" text and numeric text become typed values. */
function normalizeValue(value) {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') {
    const s = value.trim().toLowerCase();
    if (['yes', 'true', 'haan', 'ha', 'hai', 'y'].includes(s)) return true;
    if (['no', 'false', 'nahi', 'nahin', 'n'].includes(s)) return false;
    if (s !== '' && !Number.isNaN(Number(s))) return Number(s);
    return value.trim();
  }
  return null;
}

function normalizeObservations(raw) {
  let source = raw;
  if (typeof source === 'string') {
    try {
      source = JSON.parse(source);
    } catch {
      return null;
    }
  }
  if (!source || typeof source !== 'object' || Array.isArray(source)) return null;
  const out = {};
  for (const [k, v] of Object.entries(source)) {
    out[normalizeFlowName(k)] = normalizeValue(v);
  }
  return out;
}

function compare(value, operator, target) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return false;
  if (typeof target !== 'number' || !Number.isFinite(target)) return false;
  switch (operator) {
    case 'gte':
      return value >= target;
    case 'gt':
      return value > target;
    case 'lte':
      return value <= target;
    case 'lt':
      return value < target;
    case 'eq':
      return value === target;
    default:
      return false;
  }
}

function matchesWhen(when, obs) {
  if (!when) return true;
  for (const [key, target] of Object.entries(when)) {
    const m = /^(.+)_(lt|lte|gt|gte)$/.exec(key);
    if (!m) return false;
    const field = m[1];
    const op = m[2];
    if (typeof obs[field] !== 'number') return false;
    if (!compare(obs[field], op, target)) return false;
  }
  return true;
}

function ruleFieldValue(rule, obs) {
  return obs[rule.field];
}

function evaluateRule(rule, obs) {
  const value = ruleFieldValue(rule, obs);
  if (value === undefined || value === null || value === '') return { status: 'no_data' };
  if (rule.operator === 'is_true') {
    return { status: value === true ? 'hit' : 'clear' };
  }
  if (!matchesWhen(rule.when, obs)) {
    // The `when` guard uses age or other fields. If the guard field is missing, report skipped.
    const missing = Object.keys(rule.when || {}).some((k) => {
      const field = k.replace(/_(lt|lte|gt|gte)$/, '');
      return typeof obs[field] !== 'number';
    });
    return { status: missing ? 'skipped' : 'clear' };
  }
  if (typeof value !== 'number') return { status: 'clear' };
  return { status: compare(value, rule.operator, rule.value) ? 'hit' : 'clear' };
}

function collectRuleFields(rules) {
  const fields = new Set();
  for (const rule of rules) {
    fields.add(rule.field);
    for (const k of Object.keys(rule.when || {})) fields.add(k.replace(/_(lt|lte|gt|gte)$/, ''));
  }
  return fields;
}

/**
 * Deterministic red-flag check. Rules come from src/redflags/rules.json, not from an LLM.
 * Returns guidance only, never a diagnosis or a dose.
 */
function checkRedFlags({ case_type, observations }) {
  const flowKey = resolveFlow(case_type);
  if (!flowKey) {
    return {
      ok: false,
      error: 'unknown_flow',
      flow: null,
      red_flag: null,
      severity: 'none',
      red_flags_hit: [],
      checks_skipped: [],
      escalation_instruction: '',
      speak: 'I could not check red flags because the visit type is not clear. Ask the worker to say if this is a pregnancy, child fever or BP visit.',
      disclaimer: DISCLAIMER,
    };
  }

  const obs = normalizeObservations(observations);
  if (!obs || Object.keys(obs).length === 0) {
    return {
      ok: false,
      error: 'no_observations',
      flow: flowKey,
      red_flag: null,
      severity: 'none',
      red_flags_hit: [],
      checks_skipped: [],
      escalation_instruction: '',
      speak: 'I did not get any signs to check. Ask the worker to tell the signs again, one by one.',
      disclaimer: DISCLAIMER,
    };
  }

  const flow = RULES.flows[flowKey];
  const hit = [];
  const skipped = [];
  const knownFields = collectRuleFields(flow.rules);
  let anyObserved = false;

  for (const field of knownFields) {
    if (obs[field] !== undefined && obs[field] !== null && obs[field] !== '') anyObserved = true;
  }

  for (const rule of flow.rules) {
    const res = evaluateRule(rule, obs);
    if (res.status === 'hit') {
      hit.push({
        id: rule.id,
        label: rule.label,
        severity: rule.severity,
        field: rule.field,
        value: obs[rule.field],
        sources: Array.isArray(rule.sources) ? [...rule.sources] : [],
      });
    } else if (res.status === 'skipped') {
      skipped.push({
        rule_id: rule.id,
        label: rule.label,
        reason: `Missing value needed to apply this rule: ${Object.keys(rule.when || {}).map((k) => k.replace(/_(lt|lte|gt|gte)$/, '')).join(', ')}`,
      });
    }
  }

  if (!anyObserved) {
    return {
      ok: false,
      error: 'no_recognised_observations',
      flow: flowKey,
      red_flag: null,
      severity: 'none',
      red_flags_hit: [],
      checks_skipped: skipped,
      ignored_fields: Object.keys(obs).filter((f) => !knownFields.has(f)),
      escalation_instruction: '',
      speak: 'I did not get any signs for this visit type. Ask the worker to tell the signs again, one by one.',
      disclaimer: DISCLAIMER,
    };
  }

  const ignoredFields = Object.keys(obs).filter((f) => !knownFields.has(f));
  const maxSeverity = hit.reduce((acc, h) => (SEVERITY_RANK[h.severity] > SEVERITY_RANK[acc] ? h.severity : acc), 'none');
  const redFlag = hit.length > 0;
  const labels = hit.map((h) => h.label);

  let escalationInstruction;
  let speak;
  if (!redFlag) {
    escalationInstruction =
      'No red flag found in the reported signs. Continue the visit check. Ask about any new danger sign before closing. Guidance only, not a diagnosis.';
    speak =
      'No red flag found from the signs reported. Continue the visit check. If any new danger sign appears, call check red flags again.';
  } else if (maxSeverity === 'urgent') {
    escalationInstruction = `RED FLAG: ${labels.join('; ')}. Refer to PHC now. Help the family arrange transport (108/102) if needed. Do not give any medicine or dose. Guidance only, not a diagnosis.`;
    speak = `Red flag found: ${labels.join('; ')}. Tell the worker to refer the patient to PHC now and help arrange transport if needed. Do not give any medicine or dose.`;
  } else {
    escalationInstruction = `RED FLAG: ${labels.join('; ')}. Refer to PHC today. Do not give any medicine or dose. Guidance only, not a diagnosis.`;
    speak = `Red flag found: ${labels.join('; ')}. Tell the worker to refer the patient to PHC today. Do not give any medicine or dose.`;
  }

  const followUpRule = getFollowUpRule(flowKey, { redFlag, severity: maxSeverity });
  const escalationScript = redFlag ? getEscalationScript(flowKey, maxSeverity) : null;
  const ruleSources = redFlag
    ? [...new Set(hit.flatMap((h) => h.sources || []))]
    : [...new Set((followUpRule ? followUpRule.sources : []).concat(flow.sources || []))];

  return {
    ok: true,
    flow: flowKey,
    flow_label: flow.label,
    red_flag: redFlag,
    severity: maxSeverity,
    red_flags_hit: hit,
    checks_skipped: skipped,
    ignored_fields: ignoredFields,
    escalation_instruction: escalationInstruction,
    escalation_script: escalationScript,
    follow_up_rule: followUpRule,
    sources: ruleSources,
    speak,
    disclaimer: DISCLAIMER,
    rules_version: RULES.version,
  };
}

function getRuleIds(flowKey) {
  const flow = RULES.flows[flowKey];
  return flow ? flow.rules.map((r) => r.id) : [];
}

module.exports = {
  RULES,
  DISCLAIMER,
  checkRedFlags,
  resolveFlow,
  normalizeObservations,
  getRuleIds,
};
