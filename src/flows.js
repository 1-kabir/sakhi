'use strict';

const FLOWS = require('./flows/flows.json');

const VERSION = FLOWS.version;
const DISCLAIMER = FLOWS.disclaimer;

function normalizeName(value) {
  if (typeof value !== 'string') return null;
  return value.trim().toLowerCase().replace(/[\s-]+/g, '_');
}

/** Resolve a case_type (or alias) to a flow key in flows.json. */
function resolveFlowData(caseType) {
  const name = normalizeName(caseType);
  if (!name) return null;
  if (FLOWS.flows[name]) return name;
  for (const [key, flow] of Object.entries(FLOWS.flows)) {
    if (Array.isArray(flow.aliases) && flow.aliases.includes(name)) return key;
  }
  return null;
}

function getFlow(flowKey) {
  return FLOWS.flows[flowKey] || null;
}

function getChecklist(flowKey) {
  const flow = getFlow(flowKey);
  return flow ? flow.checklist : [];
}

function addDaysIso(now, days) {
  const d = new Date(now instanceof Date ? now.getTime() : Date.parse(now));
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Deterministic follow-up interval rule for a flow.
 * Returns null for an unknown flow. `days` is null when the next date must be confirmed by the worker.
 */
function getFollowUpRule(flowKey, { redFlag = false, severity = 'none', today = new Date() } = {}) {
  const flow = getFlow(flowKey);
  if (!flow) return null;
  const rule = (flow.follow_up_rules || []).find((r) => Boolean(r.when && r.when.red_flag) === Boolean(redFlag));
  if (!rule) return null;
  let dueDate = null;
  if (rule.days === 0) dueDate = addDaysIso(today, 0);
  else if (typeof rule.days === 'number') dueDate = addDaysIso(today, rule.days);
  return {
    rule_id: rule.id,
    interval_days: rule.days === undefined ? null : rule.days,
    due: rule.due || null,
    due_date: dueDate,
    interval_text: rule.interval_text,
    severity: redFlag ? severity : 'none',
    sources: rule.sources || [],
  };
}

/** Escalation script for a flow and severity ('urgent' or 'refer'). */
function getEscalationScript(flowKey, severity) {
  const flow = getFlow(flowKey);
  if (!flow || !flow.escalation) return null;
  const key = severity === 'urgent' ? 'urgent' : 'refer';
  const script = flow.escalation[key];
  if (!script) return null;
  return {
    refer_to_phc: script.refer_to_phc,
    what_to_tell_family: [...script.what_to_tell_family],
    sources: script.sources || [],
  };
}

module.exports = {
  FLOWS,
  VERSION,
  DISCLAIMER,
  resolveFlowData,
  getFlow,
  getChecklist,
  getFollowUpRule,
  getEscalationScript,
  addDaysIso,
};
