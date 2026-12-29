'use strict';

const { resolveFlow, checkRedFlags, getRuleIds, normalizeObservations } = require('./redflags');
const { getFollowUpRule } = require('./flows');

function normalizePhone(value) {
  if (value === null || value === undefined) return null;
  let s = String(value).trim();
  if (!s) return null;
  s = s.replace(/[\s\-().]/g, '');
  if (/^\d{10}$/.test(s)) s = `+91${s}`;
  if (/^\d{12}$/.test(s) && s.startsWith('91')) s = `+${s}`;
  return s;
}

function safeJsonParse(text, fallback = null) {
  if (text === null || text === undefined) return fallback;
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

function todayIso(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

function getWorkerByPhone(db, rawPhone) {
  const phone = normalizePhone(rawPhone);
  if (!phone) return { known: false, phone: null, name: null, households: [] };
  const households = db
    .prepare('SELECT id, name, case_type, worker_name, worker_phone FROM households WHERE worker_phone = ? ORDER BY id')
    .all(phone);
  return {
    known: households.length > 0,
    phone,
    name: households.length > 0 ? households[0].worker_name : null,
    households,
  };
}

function getHouseholdRow(db, householdId) {
  if (!householdId) return null;
  return db.prepare('SELECT * FROM households WHERE id = ?').get(String(householdId)) || null;
}

/**
 * Resolve a household from an explicit id, a phone (household contact or ASHA worker phone),
 * or an exact name. Returns { household, ambiguousWorkerHouseholds }.
 */
function resolveHousehold(db, { householdId, phone, name } = {}) {
  let row = getHouseholdRow(db, householdId);
  if (row) return { household: row, ambiguousWorkerHouseholds: [] };

  const normPhone = normalizePhone(phone);
  if (normPhone) {
    row = db.prepare('SELECT * FROM households WHERE phone = ?').get(normPhone);
    if (row) return { household: row, ambiguousWorkerHouseholds: [] };
    const worker = getWorkerByPhone(db, normPhone);
    if (worker.households.length === 1) {
      return { household: getHouseholdRow(db, worker.households[0].id), ambiguousWorkerHouseholds: [] };
    }
    if (worker.households.length > 1) {
      return { household: null, ambiguousWorkerHouseholds: worker.households.map((h) => h.id) };
    }
  }

  if (typeof name === 'string' && name.trim()) {
    row = db.prepare('SELECT * FROM households WHERE lower(name) = lower(?)').get(name.trim());
    if (row) return { household: row, ambiguousWorkerHouseholds: [] };
  }

  return { household: null, ambiguousWorkerHouseholds: [] };
}

function summarizeDraftRow(row, now = new Date()) {
  const draft = safeJsonParse(row.draft_notes, {}) || {};
  const notes = Array.isArray(draft.notes) ? draft.notes : [];
  const texts = notes.map((n) => (n && typeof n.text === 'string' ? n.text.trim() : '')).filter(Boolean);
  const joined = texts.join(' | ');
  const conflicts = Array.isArray(draft.conflicts) ? draft.conflicts : [];
  const unresolved = conflicts.filter((c) => !c.resolved);
  return {
    interaction_id: row.interaction_id,
    household_id: row.household_id,
    case_type: row.case_type,
    saved_at: draft.last_saved_at || (notes.length ? notes[notes.length - 1].saved_at : null) || now.toISOString(),
    notes_count: notes.length,
    notes_summary: joined.length > 280 ? `${joined.slice(0, 277)}...` : joined,
    observations: draft.observations ?? null,
    unresolved_conflicts: unresolved.flatMap((c) => (c.fields || []).map((f) => ({ field: f.field, previous: f.previous, latest: f.latest }))),
  };
}

/** Latest draft visit that was not yet resumed or completed. */
function getOpenDraft(db, { householdId = null, workerPhone = null, excludeInteractionId = null, now = new Date() } = {}) {
  let rows = [];
  if (householdId) {
    rows = db.prepare("SELECT * FROM visits WHERE status = 'draft' AND household_id = ? ORDER BY COALESCE(updated_at, created_at) DESC, id DESC").all(householdId);
  } else if (workerPhone) {
    rows = db
      .prepare("SELECT * FROM visits WHERE status = 'draft' AND (worker_phone = ? OR user_phone_number = ?) ORDER BY COALESCE(updated_at, created_at) DESC, id DESC")
      .all(workerPhone, workerPhone);
  }
  for (const row of rows) {
    if (excludeInteractionId && row.interaction_id === excludeInteractionId) continue;
    const draft = safeJsonParse(row.draft_notes, {}) || {};
    if (draft.resumed_by) continue;
    return summarizeDraftRow(row, now);
  }
  return null;
}

function buildLastVisitKeyFacts(lastVisit) {
  if (!lastVisit) return '';
  const flags = Array.isArray(lastVisit.red_flags_hit) && lastVisit.red_flags_hit.length ? lastVisit.red_flags_hit.join(', ') : 'none';
  const date = lastVisit.started_at ? String(lastVisit.started_at).slice(0, 10) : 'unknown date';
  return `${date}: ${lastVisit.summary_text || 'no summary'} | Red flags: ${flags} | Disposition: ${lastVisit.disposition || 'unknown'} | Follow-up: ${lastVisit.follow_up_date || 'none'}`;
}

function buildHouseholdContext(db, household, now = new Date()) {
  const members = db
    .prepare('SELECT id, household_id, name, relation, age_years, sex, is_pregnant, notes FROM members WHERE household_id = ? ORDER BY id')
    .all(household.id);

  const visits = db
    .prepare(
      `SELECT v.id, v.interaction_id, v.case_type, v.status, v.started_at, v.ended_at, v.duration_seconds,
              s.summary_text, s.observations, s.red_flags_hit, s.disposition, s.follow_up_date, s.status AS summary_status, s.pending_reason
       FROM visits v LEFT JOIN summaries s ON s.visit_id = v.id
       WHERE v.household_id = ? AND v.status = 'completed'
       ORDER BY COALESCE(v.started_at, v.created_at) DESC, v.id DESC`
    )
    .all(household.id);

  const mappedVisits = visits.map((v) => ({
    id: v.id,
    interaction_id: v.interaction_id,
    case_type: v.case_type,
    started_at: v.started_at,
    ended_at: v.ended_at,
    duration_seconds: v.duration_seconds,
    summary_text: v.summary_text,
    observations: safeJsonParse(v.observations, null),
    red_flags_hit: safeJsonParse(v.red_flags_hit, []),
    disposition: v.disposition,
    follow_up_date: v.follow_up_date,
    summary_status: v.summary_status,
    pending_reason: v.pending_reason,
  }));

  const pendingFollowUps = db
    .prepare(
      `SELECT id, due_date, reason, status FROM follow_ups
       WHERE household_id = ? AND status = 'pending'
       ORDER BY due_date ASC, id ASC`
    )
    .all(household.id)
    .map((f) => ({ ...f, overdue: f.due_date < todayIso(now) }));

  const lastVisit = mappedVisits[0] || null;

  return {
    household: {
      id: household.id,
      name: household.name,
      address: household.address,
      phone: household.phone,
      worker_phone: household.worker_phone,
      worker_name: household.worker_name,
      case_type: household.case_type,
      is_demo: Boolean(household.is_demo),
      notes: household.notes,
    },
    members,
    last_visit: lastVisit,
    last_visit_summary: lastVisit ? lastVisit.summary_text : null,
    last_visit_key_facts: buildLastVisitKeyFacts(lastVisit),
    pending_follow_ups: pendingFollowUps,
    recent_visits: mappedVisits.slice(0, 3),
    open_draft: getOpenDraft(db, { householdId: household.id, now }),
  };
}

/** Response of POST /hooks/call-start. Every field maps to a Sarvam input variable. */
function buildCallStartResponse(db, body = {}, now = new Date()) {
  const source = body && typeof body === 'object' ? body : {};
  const rawPhone =
    source.user_phone_number ?? source.caller_phone_number ?? source.phone ?? source['User Identifier'] ?? source.user_identifier ?? source.from ?? null;
  const phone = normalizePhone(rawPhone);
  const worker = getWorkerByPhone(db, phone);
  const rawInteractionId = source.interaction_id ?? source['Interaction ID'] ?? null;
  const interactionId = typeof rawInteractionId === 'string' ? rawInteractionId.trim() : '';

  let household = getHouseholdRow(db, source.household_id);
  if (!household && worker.households.length === 1) {
    household = getHouseholdRow(db, worker.households[0].id);
  }
  const ambiguousHouseholds = !household && worker.households.length > 1 ? worker.households : [];
  const disambiguationQuestion = ambiguousHouseholds.length
    ? `This number has ${ambiguousHouseholds.length} households on file: ${ambiguousHouseholds.map((h) => h.name).join('; ')}. Which household are you visiting today?`
    : '';

  const householdCtx = household ? buildHouseholdContext(db, household, now) : null;

  // Pending follow-ups across all households of this worker.
  let workerFollowUps = [];
  if (worker.households.length > 0) {
    const ids = worker.households.map((h) => h.id);
    const placeholders = ids.map(() => '?').join(',');
    workerFollowUps = db
      .prepare(
        `SELECT f.id, f.household_id, h.name AS household_name, f.due_date, f.reason, f.status
         FROM follow_ups f LEFT JOIN households h ON h.id = f.household_id
         WHERE f.status = 'pending' AND f.household_id IN (${placeholders})
         ORDER BY f.due_date ASC, f.id ASC`
      )
      .all(...ids);
  }

  const pendingList = householdCtx ? householdCtx.pending_follow_ups : workerFollowUps;
  const pendingStr = pendingList.length
    ? pendingList.map((f) => `${f.due_date}${f.household_name && !householdCtx ? ` (${f.household_name})` : ''}: ${f.reason || 'follow-up'}`).join('; ')
    : 'none';

  // Key facts from the last completed visit (spoken recall for a second visit).
  const keyFacts = householdCtx ? householdCtx.last_visit_key_facts || '' : '';

  // Draft visit from an earlier dropped call, resumable on this call.
  let draft = null;
  if (householdCtx) draft = getOpenDraft(db, { householdId: household.id, excludeInteractionId: interactionId, now });
  else if (phone && worker.known) draft = getOpenDraft(db, { workerPhone: phone, excludeInteractionId: interactionId, now });

  let recallContext;
  if (worker.known && householdCtx) {
    recallContext = `${worker.name} is a registered ASHA worker. Household on file: ${householdCtx.household.name}. Last visit: ${householdCtx.last_visit_summary || 'no completed visit yet'}. Key facts: ${keyFacts || 'none'}. Pending follow-ups: ${pendingStr}.`;
    if (draft) {
      recallContext += ` Draft visit from an earlier call is pending: ${draft.notes_summary || 'no note text'}. Ask one question: should we continue that draft visit?`;
    }
  } else if (worker.known && ambiguousHouseholds.length > 0) {
    recallContext = `${worker.name} is a registered ASHA worker with more than one household on file: ${ambiguousHouseholds.map((h) => h.name).join('; ')}. Ask one question: which household she is visiting today. Do not guess. Pending follow-ups: ${pendingStr}.`;
  } else if (worker.known && !householdCtx) {
    recallContext = `${worker.name} is a registered ASHA worker with ${worker.households.length} households on file (${worker.households.map((h) => h.id).join(', ')}). Ask which household she is visiting today. Pending follow-ups: ${pendingStr}.`;
  } else {
    recallContext =
      'Caller is not registered yet. Greet the caller, ask her name and the household she is visiting today. Do not assume any household details.';
  }

  return {
    worker_known: worker.known ? 'yes' : 'no',
    worker_name: worker.name || '',
    worker_phone: worker.phone || '',
    worker_household_count: String(worker.households.length),
    household_known: householdCtx ? 'yes' : 'no',
    household_id: householdCtx ? householdCtx.household.id : '',
    household_name: householdCtx ? householdCtx.household.name : '',
    household_case_type: householdCtx ? householdCtx.household.case_type || '' : '',
    household_address: householdCtx ? householdCtx.household.address || '' : '',
    last_visit_date: householdCtx && householdCtx.last_visit ? householdCtx.last_visit.started_at || '' : '',
    last_visit_summary: householdCtx ? householdCtx.last_visit_summary || '' : '',
    last_visit_key_facts: keyFacts,
    pending_follow_ups: pendingStr,
    disambiguation_question: disambiguationQuestion,
    draft_visit_pending: draft ? 'yes' : 'no',
    draft_interaction_id: draft ? draft.interaction_id : '',
    draft_notes_summary: draft ? draft.notes_summary : '',
    draft_saved_at: draft ? draft.saved_at || '' : '',
    recall_context: recallContext,
  };
}

// ---------------------------------------------------------------------------
// save_visit_note (mid-call draft)
// ---------------------------------------------------------------------------

function formatConflictValue(value) {
  if (value === true) return 'yes';
  if (value === false) return 'no';
  return String(value);
}

/** Fields answered in both observations with different values (normalized). */
function findConflictingFields(previous, next) {
  const a = normalizeObservations(previous);
  const b = normalizeObservations(next);
  if (!a || !b) return [];
  const conflicts = [];
  for (const key of Object.keys(b)) {
    if (!(key in a)) continue;
    const av = a[key];
    const bv = b[key];
    if (av === undefined || av === null || av === '') continue;
    if (bv === undefined || bv === null || bv === '') continue;
    if (av !== bv) conflicts.push({ field: key, previous: av, latest: bv });
  }
  return conflicts;
}

function recordDraftNote(db, {
  interactionId,
  phone,
  householdId,
  caseType,
  notes,
  observations,
  callTranscript,
  callLength,
  resumeFromInteractionId = null,
  confirmConflict = false,
  now = new Date(),
}) {
  const generated = !interactionId;
  const iid = interactionId || `draft-${now.getTime()}-${Math.random().toString(36).slice(2, 10)}`;
  const normPhone = normalizePhone(phone);
  let { household } = resolveHousehold(db, { householdId, phone: normPhone });
  const flowKey = resolveFlow(caseType);
  let storedCaseType = flowKey || (typeof caseType === 'string' && caseType.trim() ? caseType.trim() : null);
  const savedAt = now.toISOString();

  let existing = db.prepare('SELECT * FROM visits WHERE interaction_id = ?').get(iid);
  let resumedFrom = null;

  // Resume a dropped-call draft: copy it into this call's visit and mark the old draft as resumed.
  const resumeId =
    typeof resumeFromInteractionId === 'string' && resumeFromInteractionId.trim() && resumeFromInteractionId.trim() !== iid
      ? resumeFromInteractionId.trim()
      : null;
  if (!existing && resumeId) {
    const source = db.prepare('SELECT * FROM visits WHERE interaction_id = ?').get(resumeId);
    if (source && source.status === 'draft') {
      const sourceDraft = safeJsonParse(source.draft_notes, {}) || {};
      if (!sourceDraft.resumed_by) {
        if (!household && source.household_id) household = getHouseholdRow(db, source.household_id);
        if (!storedCaseType) storedCaseType = source.case_type || null;
        const seededDraft = {
          notes: Array.isArray(sourceDraft.notes) ? sourceDraft.notes : [],
          observations: sourceDraft.observations ?? null,
          call_transcript: sourceDraft.call_transcript ?? null,
          call_length: sourceDraft.call_length ?? null,
          last_saved_at: savedAt,
          resumed_from: source.interaction_id,
          conflicts: Array.isArray(sourceDraft.conflicts) ? sourceDraft.conflicts.map((c) => ({ ...c })) : [],
        };
        const info = db
          .prepare(
            `INSERT INTO visits
              (interaction_id, household_id, worker_phone, worker_name, user_phone_number, case_type, status, source, raw_transcript, draft_notes)
             VALUES (?, ?, ?, ?, ?, ?, 'draft', 'tool_draft', ?, ?)`
          )
          .run(
            iid,
            household ? household.id : null,
            normPhone || source.worker_phone || null,
            household ? household.worker_name : source.worker_name || null,
            normPhone || source.user_phone_number || null,
            storedCaseType,
            source.raw_transcript || (sourceDraft.call_transcript ? JSON.stringify(sourceDraft.call_transcript) : null),
            JSON.stringify(seededDraft)
          );
        const oldDraft = { ...sourceDraft, resumed_by: iid, resumed_at: savedAt };
        db.prepare("UPDATE visits SET draft_notes = ?, updated_at = datetime('now') WHERE id = ?").run(JSON.stringify(oldDraft), source.id);
        existing = db.prepare('SELECT * FROM visits WHERE id = ?').get(Number(info.lastInsertRowid));
        resumedFrom = source.interaction_id;
      }
    }
  }

  const noteEntry = {
    text: typeof notes === 'string' ? notes : notes === undefined || notes === null ? '' : JSON.stringify(notes),
    observations: observations === undefined ? null : observations,
    call_length: callLength === undefined ? null : callLength,
    saved_at: savedAt,
  };

  const existingDraft = existing ? safeJsonParse(existing.draft_notes, {}) || {} : {};
  const notesArr = Array.isArray(existingDraft.notes) ? [...existingDraft.notes] : [];
  const prevObs = existingDraft.observations ?? null;
  const conflictsDetected = observations !== undefined && observations !== null ? findConflictingFields(prevObs, observations) : [];
  const conflicts = Array.isArray(existingDraft.conflicts) ? existingDraft.conflicts.map((c) => ({ ...c })) : [];
  const prevNorm = normalizeObservations(prevObs);
  const newNorm = observations !== undefined && observations !== null ? normalizeObservations(observations) : null;
  const mergedObs = newNorm ? { ...(prevNorm || {}), ...newNorm } : prevObs;
  let conflictResolved = false;

  if (conflictsDetected.length > 0) {
    if (confirmConflict === true) {
      for (const c of conflicts) {
        if (!c.resolved) {
          c.resolved = true;
          c.resolved_at = savedAt;
        }
      }
      conflictResolved = true;
    } else {
      conflicts.push({ fields: conflictsDetected, resolved: false, saved_at: savedAt });
    }
  } else if (confirmConflict === true && conflicts.some((c) => !c.resolved)) {
    for (const c of conflicts) {
      if (!c.resolved) {
        c.resolved = true;
        c.resolved_at = savedAt;
      }
    }
    conflictResolved = true;
  }

  notesArr.push(noteEntry);
  const mergedDraft = {
    ...existingDraft,
    notes: notesArr,
    observations: mergedObs,
    call_transcript: callTranscript !== undefined ? callTranscript : existingDraft.call_transcript,
    call_length: callLength !== undefined ? callLength : existingDraft.call_length,
    last_saved_at: savedAt,
    conflicts,
  };
  if (resumedFrom) mergedDraft.resumed_from = resumedFrom;

  let visitId;
  if (!existing) {
    const info = db
      .prepare(
        `INSERT INTO visits
          (interaction_id, household_id, worker_phone, worker_name, user_phone_number, case_type, status, source, raw_transcript, draft_notes)
         VALUES (?, ?, ?, ?, ?, ?, 'draft', 'tool_draft', ?, ?)`
      )
      .run(
        iid,
        household ? household.id : null,
        normPhone,
        household ? household.worker_name : null,
        normPhone,
        storedCaseType,
        callTranscript === undefined ? null : JSON.stringify(callTranscript),
        JSON.stringify(mergedDraft)
      );
    visitId = Number(info.lastInsertRowid);
  } else {
    visitId = existing.id;
    db.prepare(
      `UPDATE visits SET
         household_id = COALESCE(?, household_id),
         worker_phone = COALESCE(?, worker_phone),
         worker_name = COALESCE(?, worker_name),
         user_phone_number = COALESCE(?, user_phone_number),
         case_type = COALESCE(?, case_type),
         draft_notes = ?,
         raw_transcript = COALESCE(?, raw_transcript),
         updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      household ? household.id : null,
      normPhone,
      household ? household.worker_name : null,
      normPhone,
      storedCaseType,
      JSON.stringify(mergedDraft),
      callTranscript !== undefined ? JSON.stringify(callTranscript) : null,
      visitId
    );
  }

  const after = db.prepare('SELECT status FROM visits WHERE id = ?').get(visitId);
  const unresolvedFields = conflicts.filter((c) => !c.resolved).flatMap((c) => (c.fields || []).map((f) => f.field));
  const conflict = conflictsDetected.length > 0 && confirmConflict !== true;
  const confirmationQuestion = conflict
    ? `Please read this back to the worker and confirm. ${conflictsDetected
        .map((c) => `For ${c.field}, earlier you said ${formatConflictValue(c.previous)}, now you said ${formatConflictValue(c.latest)}`)
        .join('; ')}. Which is correct?`
    : '';
  return {
    visit_id: visitId,
    interaction_id: iid,
    household_id: household ? household.id : null,
    case_type: storedCaseType,
    visit_status: after.status,
    notes_saved: notesArr.length,
    generated_interaction_id: generated,
    resumed_from: resumedFrom,
    conflict,
    conflict_fields: conflictsDetected.map((c) => c.field),
    conflict_details: conflictsDetected,
    needs_confirmation: conflict,
    confirmation_question: confirmationQuestion,
    conflict_resolved: conflictResolved,
    unresolved_conflict_fields: unresolvedFields,
  };
}

// ---------------------------------------------------------------------------
// Extraction parsing for call-end payload
// ---------------------------------------------------------------------------

const DISPOSITIONS = ['referred_phc', 'follow_up_scheduled', 'visit_completed', 'no_visit'];

function isValidDateString(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** Merge final_agent_variables and output_agent_variables, ignoring null/empty values. */
function mergeAgentVariables(finalVars, outputVars) {
  const merged = {};
  for (const source of [finalVars, outputVars]) {
    if (!source || typeof source !== 'object' || Array.isArray(source)) continue;
    for (const [k, v] of Object.entries(source)) {
      if (v === null || v === undefined) continue;
      if (typeof v === 'string' && v.trim() === '') continue;
      merged[k] = v;
    }
  }
  return merged;
}

function pickVar(vars, keys) {
  for (const k of keys) {
    const v = vars[k];
    if (v !== undefined && v !== null && !(typeof v === 'string' && v.trim() === '')) return v;
  }
  return null;
}

function parseRedFlagsField(raw, flowKey) {
  if (raw === null || raw === undefined) return null;
  let list = raw;
  if (typeof list === 'string') {
    const trimmed = list.trim();
    if (!trimmed || /^(none|no|nil|null|n\/a)$/i.test(trimmed)) return [];
    if (trimmed.startsWith('[')) {
      const parsed = safeJsonParse(trimmed, null);
      if (!Array.isArray(parsed)) return null;
      list = parsed;
    } else {
      list = trimmed.split(/[,;]/).map((s) => s.trim()).filter(Boolean);
    }
  }
  if (!Array.isArray(list)) return null;
  const validIds = new Set(getRuleIds(flowKey || ''));
  const out = [];
  for (const item of list) {
    const id = typeof item === 'string' ? item.trim() : item && typeof item === 'object' ? String(item.id || '') : '';
    if (!id) continue;
    if (flowKey && !validIds.has(id)) continue; // drop unknown ids; report as pending
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

/**
 * Validate and normalize extracted agent variables from a call-end payload.
 * Any missing or malformed field becomes a pending issue; partial data is kept.
 */
function parseExtraction(mergedVars) {
  const issues = [];
  const v = mergedVars && typeof mergedVars === 'object' ? mergedVars : {};

  const rawCase = pickVar(v, ['case_type', 'flow', 'visit_type']);
  let flowKey = null;
  if (rawCase === null) {
    issues.push('case_type_missing');
  } else {
    flowKey = resolveFlow(String(rawCase));
    if (!flowKey) issues.push('case_type_invalid');
  }

  const rawObs = pickVar(v, ['observations', 'observations_json', 'observation']);
  let observations = null;
  if (rawObs === null) {
    issues.push('observations_missing');
  } else {
    const { normalizeObservations } = require('./redflags');
    observations = normalizeObservations(rawObs);
    if (!observations || Object.keys(observations).length === 0) {
      observations = null;
      issues.push('observations_malformed');
    }
  }

  let disposition = null;
  const rawDisp = pickVar(v, ['disposition', 'call_disposition', 'outcome']);
  if (rawDisp === null) {
    issues.push('disposition_missing');
  } else {
    const d = String(rawDisp).trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (DISPOSITIONS.includes(d)) disposition = d;
    else issues.push('disposition_invalid');
  }

  let followUpDate = null;
  const rawFollow = pickVar(v, ['follow_up_date', 'followup_date', 'next_follow_up_date']);
  if (rawFollow === null) {
    issues.push('follow_up_date_missing');
  } else {
    const s = String(rawFollow).trim().slice(0, 10);
    if (isValidDateString(s)) followUpDate = s;
    else issues.push('follow_up_date_invalid');
  }

  let summaryText = null;
  const rawSummary = pickVar(v, ['visit_summary', 'summary', 'summary_text']);
  if (rawSummary === null) {
    issues.push('visit_summary_missing');
  } else if (typeof rawSummary === 'string') {
    summaryText = rawSummary.trim() || null;
    if (!summaryText) issues.push('visit_summary_missing');
  } else {
    summaryText = JSON.stringify(rawSummary);
  }

  let redFlagsHit = [];
  let engineResult = null;
  if (flowKey && observations) {
    engineResult = checkRedFlags({ case_type: flowKey, observations });
    if (!engineResult.ok) {
      issues.push(`observations_${engineResult.error}`);
    } else {
      redFlagsHit = engineResult.red_flags_hit.map((h) => h.id);
    }
  }

  const reported = parseRedFlagsField(pickVar(v, ['red_flags_hit', 'red_flags']), flowKey);
  if (reported === null) {
    // Not reported by the agent is acceptable: the deterministic check is the source of truth.
  } else {
    for (const id of reported) {
      if (!redFlagsHit.includes(id)) redFlagsHit.push(id);
    }
  }

  const householdIdRaw = pickVar(v, ['household_id']);
  const householdId = householdIdRaw ? String(householdIdRaw).trim() : null;

  // Optional structured fields added in Batch 2. Missing is fine; malformed is a pending issue.
  let memberName = null;
  const rawMember = pickVar(v, ['member', 'member_name']);
  if (rawMember !== null) {
    if (typeof rawMember === 'string') memberName = rawMember.trim() || null;
    else issues.push('member_invalid');
  }

  let actionsAdvised = null;
  const rawActions = pickVar(v, ['actions_advised', 'actions']);
  if (rawActions !== null) {
    if (Array.isArray(rawActions)) {
      const parts = rawActions.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim());
      if (parts.length) actionsAdvised = parts.join('; ');
      else issues.push('actions_advised_malformed');
    } else if (typeof rawActions === 'string') {
      actionsAdvised = rawActions.trim() || null;
    } else {
      issues.push('actions_advised_malformed');
    }
  }

  const rawConflictConfirmed = pickVar(v, ['conflict_confirmed', 'conflict_resolved']);
  let conflictConfirmed = false;
  if (rawConflictConfirmed !== null) {
    if (rawConflictConfirmed === true) conflictConfirmed = true;
    else if (typeof rawConflictConfirmed === 'string') {
      conflictConfirmed = ['yes', 'true', 'haan', '1', 'y'].includes(rawConflictConfirmed.trim().toLowerCase());
    }
  }

  return {
    issues,
    flowKey,
    rawCaseType: rawCase === null ? null : String(rawCase).trim(),
    observations,
    disposition,
    followUpDate,
    summaryText,
    memberName,
    actionsAdvised,
    conflictConfirmed,
    redFlagsHit,
    householdId,
    engineResult,
  };
}

// ---------------------------------------------------------------------------
// call-end record (webhook + on-end hook)
// ---------------------------------------------------------------------------

function recordCallEnd(db, { payload, now = new Date() }) {
  const interactionId = typeof payload.interaction_id === 'string' ? payload.interaction_id.trim() : '';
  if (!interactionId) return { ok: false, status: 400, error: 'missing_interaction_id' };

  const existing = db.prepare('SELECT * FROM visits WHERE interaction_id = ?').get(interactionId);
  if (existing && existing.status === 'completed') {
    const summary = db.prepare('SELECT id, status, disposition, follow_up_date FROM summaries WHERE visit_id = ?').get(existing.id);
    return {
      ok: true,
      status: 200,
      duplicate: true,
      visit_id: existing.id,
      interaction_id: interactionId,
      summary_status: summary ? summary.status : null,
    };
  }

  const mergedVars = mergeAgentVariables(payload.final_agent_variables, payload.output_agent_variables);
  const extraction = parseExtraction(mergedVars);
  const userPhone = normalizePhone(payload.user_phone_number);
  const agentPhone = normalizePhone(payload.agent_phone_number);

  let household = extraction.householdId ? getHouseholdRow(db, extraction.householdId) : null;
  if (!household) {
    const resolved = resolveHousehold(db, { phone: userPhone });
    household = resolved.household;
  }

  const transcript = Array.isArray(payload.interaction_transcript) ? payload.interaction_transcript : null;
  const issues = [...extraction.issues];
  if (!transcript) issues.push('transcript_missing');
  if (existing && existing.draft_notes) {
    const draft = safeJsonParse(existing.draft_notes, {}) || {};
    const unresolvedConflicts = Array.isArray(draft.conflicts) ? draft.conflicts.filter((c) => !c.resolved) : [];
    if (unresolvedConflicts.length > 0 && !extraction.conflictConfirmed) issues.push('conflict_unconfirmed');
  }

  const pending = issues.length > 0;
  const summaryStatus = pending ? 'pending' : 'final';
  const pendingReason = pending ? issues.join('; ') : null;
  const startedAt = typeof payload.start_datetime === 'string' && payload.start_datetime ? payload.start_datetime : now.toISOString();
  const endedAt = typeof payload.end_datetime === 'string' && payload.end_datetime ? payload.end_datetime : null;
  const duration = typeof payload.duration === 'number' && Number.isFinite(payload.duration) ? payload.duration : null;
  const rawPayload = JSON.stringify(payload);

  db.exec('BEGIN IMMEDIATE');
  try {
    let visitId;
    if (existing) {
      visitId = existing.id;
      db.prepare(
        `UPDATE visits SET
           household_id = COALESCE(?, household_id),
           worker_phone = COALESCE(?, worker_phone),
           worker_name = COALESCE(?, worker_name),
           user_phone_number = ?, agent_phone_number = ?,
           case_type = COALESCE(?, case_type),
           status = 'completed', source = 'webhook',
           duration_seconds = ?, started_at = COALESCE(started_at, ?), ended_at = ?,
           raw_transcript = COALESCE(?, raw_transcript),
           raw_payload = ?,
           updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        household ? household.id : null,
        userPhone,
        household ? household.worker_name : null,
        userPhone,
        agentPhone,
        extraction.flowKey || extraction.rawCaseType,
        duration,
        startedAt,
        endedAt,
        transcript ? JSON.stringify(transcript) : null,
        rawPayload,
        visitId
      );
    } else {
      const info = db
        .prepare(
          `INSERT INTO visits
            (interaction_id, household_id, worker_phone, worker_name, user_phone_number, agent_phone_number,
             case_type, status, source, duration_seconds, started_at, ended_at, raw_transcript, raw_payload)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'completed', 'webhook', ?, ?, ?, ?, ?)`
        )
        .run(
          interactionId,
          household ? household.id : null,
          userPhone,
          household ? household.worker_name : null,
          userPhone,
          agentPhone,
          extraction.flowKey || extraction.rawCaseType,
          duration,
          startedAt,
          endedAt,
          transcript ? JSON.stringify(transcript) : null,
          rawPayload
        );
      visitId = Number(info.lastInsertRowid);
    }

    const existingSummary = db.prepare('SELECT id FROM summaries WHERE visit_id = ?').get(visitId);
    if (existingSummary) {
      db.prepare(
        `UPDATE summaries SET
           household_id = ?, case_type = ?, summary_text = ?, observations = ?, red_flags_hit = ?,
           disposition = ?, follow_up_date = ?, member_name = ?, actions_advised = ?, status = ?, pending_reason = ?, updated_at = datetime('now')
         WHERE visit_id = ?`
      ).run(
        household ? household.id : null,
        extraction.flowKey || extraction.rawCaseType,
        extraction.summaryText,
        extraction.observations ? JSON.stringify(extraction.observations) : null,
        JSON.stringify(extraction.redFlagsHit),
        extraction.disposition,
        extraction.followUpDate,
        extraction.memberName,
        extraction.actionsAdvised,
        summaryStatus,
        pendingReason,
        visitId
      );
    } else {
      db.prepare(
        `INSERT INTO summaries
          (visit_id, household_id, case_type, summary_text, observations, red_flags_hit, disposition, follow_up_date, member_name, actions_advised, status, pending_reason)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        visitId,
        household ? household.id : null,
        extraction.flowKey || extraction.rawCaseType,
        extraction.summaryText,
        extraction.observations ? JSON.stringify(extraction.observations) : null,
        JSON.stringify(extraction.redFlagsHit),
        extraction.disposition,
        extraction.followUpDate,
        extraction.memberName,
        extraction.actionsAdvised,
        summaryStatus,
        pendingReason
      );
    }

    let followUpId = null;
    if (!pending && extraction.followUpDate) {
      const reason = extraction.summaryText || `${extraction.flowKey} follow-up`;
      const info = db
        .prepare('INSERT INTO follow_ups (household_id, visit_id, due_date, reason, status) VALUES (?, ?, ?, ?, ?)')
        .run(household ? household.id : null, visitId, extraction.followUpDate, reason, 'pending');
      followUpId = Number(info.lastInsertRowid);
    }

    db.exec('COMMIT');
    const redFlagAny = extraction.redFlagsHit.length > 0;
    const severity =
      extraction.engineResult && extraction.engineResult.severity && extraction.engineResult.severity !== 'none'
        ? extraction.engineResult.severity
        : redFlagAny
          ? 'refer'
          : 'none';
    const followUpRule = extraction.flowKey ? getFollowUpRule(extraction.flowKey, { redFlag: redFlagAny, severity, today: now }) : null;
    return {
      ok: true,
      status: 200,
      duplicate: false,
      visit_id: visitId,
      interaction_id: interactionId,
      household_id: household ? household.id : null,
      summary_status: summaryStatus,
      pending_reason: pendingReason,
      issues,
      red_flags_hit: extraction.redFlagsHit,
      follow_up_id: followUpId,
      member_name: extraction.memberName,
      actions_advised: extraction.actionsAdvised,
      follow_up_rule: followUpRule,
    };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

module.exports = {
  normalizePhone,
  safeJsonParse,
  todayIso,
  getWorkerByPhone,
  getHouseholdRow,
  resolveHousehold,
  getOpenDraft,
  summarizeDraftRow,
  findConflictingFields,
  buildHouseholdContext,
  buildCallStartResponse,
  recordDraftNote,
  mergeAgentVariables,
  parseExtraction,
  recordCallEnd,
  DISPOSITIONS,
  isValidDateString,
};
