'use strict';

const { resolveFlow, checkRedFlags, getRuleIds } = require('./redflags');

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
    pending_follow_ups: pendingFollowUps,
    recent_visits: mappedVisits.slice(0, 3),
  };
}

/** Response of POST /hooks/call-start. Every field maps to a Sarvam input variable. */
function buildCallStartResponse(db, body = {}, now = new Date()) {
  const source = body && typeof body === 'object' ? body : {};
  const rawPhone =
    source.user_phone_number ?? source.caller_phone_number ?? source.phone ?? source['User Identifier'] ?? source.user_identifier ?? source.from ?? null;
  const phone = normalizePhone(rawPhone);
  const worker = getWorkerByPhone(db, phone);

  let household = getHouseholdRow(db, source.household_id);
  if (!household && worker.households.length === 1) {
    household = getHouseholdRow(db, worker.households[0].id);
  }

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

  let recallContext;
  if (worker.known && householdCtx) {
    recallContext = `${worker.name} is a registered ASHA worker. Household on file: ${householdCtx.household.name}. Last visit: ${householdCtx.last_visit_summary || 'no completed visit yet'}. Pending follow-ups: ${pendingStr}.`;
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
    pending_follow_ups: pendingStr,
    recall_context: recallContext,
  };
}

// ---------------------------------------------------------------------------
// save_visit_note (mid-call draft)
// ---------------------------------------------------------------------------

function recordDraftNote(db, { interactionId, phone, householdId, caseType, notes, observations, callTranscript, callLength, now = new Date() }) {
  const generated = !interactionId;
  const iid = interactionId || `draft-${now.getTime()}-${Math.random().toString(36).slice(2, 10)}`;
  const normPhone = normalizePhone(phone);
  const { household } = resolveHousehold(db, { householdId, phone: normPhone });
  const flowKey = resolveFlow(caseType);
  const storedCaseType = flowKey || (typeof caseType === 'string' && caseType.trim() ? caseType.trim() : null);
  const savedAt = now.toISOString();
  const noteEntry = {
    text: typeof notes === 'string' ? notes : notes === undefined || notes === null ? '' : JSON.stringify(notes),
    observations: observations === undefined ? null : observations,
    call_length: callLength === undefined ? null : callLength,
    saved_at: savedAt,
  };

  const existing = db.prepare('SELECT * FROM visits WHERE interaction_id = ?').get(iid);
  let visitId;
  let noteCount = 1;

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
        JSON.stringify({ notes: [noteEntry] })
      );
    visitId = Number(info.lastInsertRowid);
  } else {
    visitId = existing.id;
    const existingDraft = safeJsonParse(existing.draft_notes, {}) || {};
    const notesArr = Array.isArray(existingDraft.notes) ? existingDraft.notes : [];
    notesArr.push(noteEntry);
    noteCount = notesArr.length;
    const mergedDraft = {
      ...existingDraft,
      notes: notesArr,
      observations: observations !== undefined ? observations : existingDraft.observations,
      call_transcript: callTranscript !== undefined ? callTranscript : existingDraft.call_transcript,
      call_length: callLength !== undefined ? callLength : existingDraft.call_length,
      last_saved_at: savedAt,
    };
    db.prepare(
      `UPDATE visits SET
         household_id = COALESCE(?, household_id),
         case_type = COALESCE(?, case_type),
         draft_notes = ?,
         raw_transcript = COALESCE(?, raw_transcript),
         updated_at = datetime('now')
       WHERE id = ?`
    ).run(household ? household.id : null, storedCaseType, JSON.stringify(mergedDraft), callTranscript !== undefined ? JSON.stringify(callTranscript) : null, visitId);
  }

  const after = db.prepare('SELECT status FROM visits WHERE id = ?').get(visitId);
  return {
    visit_id: visitId,
    interaction_id: iid,
    household_id: household ? household.id : null,
    case_type: storedCaseType,
    visit_status: after.status,
    notes_saved: noteCount,
    generated_interaction_id: generated,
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

  return {
    issues,
    flowKey,
    rawCaseType: rawCase === null ? null : String(rawCase).trim(),
    observations,
    disposition,
    followUpDate,
    summaryText,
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
           disposition = ?, follow_up_date = ?, status = ?, pending_reason = ?, updated_at = datetime('now')
         WHERE visit_id = ?`
      ).run(
        household ? household.id : null,
        extraction.flowKey || extraction.rawCaseType,
        extraction.summaryText,
        extraction.observations ? JSON.stringify(extraction.observations) : null,
        JSON.stringify(extraction.redFlagsHit),
        extraction.disposition,
        extraction.followUpDate,
        summaryStatus,
        pendingReason,
        visitId
      );
    } else {
      db.prepare(
        `INSERT INTO summaries
          (visit_id, household_id, case_type, summary_text, observations, red_flags_hit, disposition, follow_up_date, status, pending_reason)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        visitId,
        household ? household.id : null,
        extraction.flowKey || extraction.rawCaseType,
        extraction.summaryText,
        extraction.observations ? JSON.stringify(extraction.observations) : null,
        JSON.stringify(extraction.redFlagsHit),
        extraction.disposition,
        extraction.followUpDate,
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
  buildHouseholdContext,
  buildCallStartResponse,
  recordDraftNote,
  mergeAgentVariables,
  parseExtraction,
  recordCallEnd,
  DISPOSITIONS,
  isValidDateString,
};
