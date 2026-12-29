'use strict';

const express = require('express');
const crypto = require('node:crypto');
const { safeJsonParse, todayIso, isValidDateString } = require('../store');
const { cleanDisplayText, cleanNullable, cleanTranscript } = require('../display');
const rulesFile = require('../redflags/rules.json');
const flowsFile = require('../flows/flows.json');

function timingSafeEqualStr(a, b) {
  const ba = Buffer.from(String(a), 'utf8');
  const bb = Buffer.from(String(b), 'utf8');
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function createDashboardRouter({ config, db, clock = () => new Date() }) {
  const router = express.Router();

  // Optional bearer auth for /api/*. If DASHBOARD_TOKEN is not set, /api/* is open (local dev).
  router.use((req, res, next) => {
    if (!config.dashboardToken) return next();
    const header = req.headers.authorization || '';
    const m = /^Bearer\s+(.+)$/i.exec(header);
    if (!m || !timingSafeEqualStr(m[1].trim(), config.dashboardToken)) {
      return res.status(401).json({ ok: false, error: 'unauthorized' });
    }
    return next();
  });

  function mapSummary(row) {
    return {
      id: row.summary_id,
      status: row.summary_status,
      summary_text: row.summary_text,
      observations: safeJsonParse(row.observations, null),
      red_flags_hit: safeJsonParse(row.red_flags_hit, []),
      disposition: row.disposition,
      follow_up_date: row.follow_up_date,
      member_name: row.member_name ?? null,
      actions_advised: row.actions_advised ?? null,
      pending_reason: row.pending_reason,
    };
  }

  // GET /api/visits?date=today|YYYY-MM-DD&red_flag=true
  router.get('/visits', (req, res) => {
    const today = todayIso(clock());
    const dateParam = typeof req.query.date === 'string' && req.query.date.trim() ? req.query.date.trim() : 'today';
    const date = dateParam === 'today' ? today : dateParam;
    if (!isValidDateString(date)) {
      return res.status(400).json({ ok: false, error: 'invalid_date', message: 'Use date=today or date=YYYY-MM-DD' });
    }
    const redFlagOnly = ['true', '1', 'yes'].includes(String(req.query.red_flag || '').toLowerCase());
    const includeDrafts = ['true', '1', 'yes'].includes(String(req.query.include_drafts || '').toLowerCase());

    const rows = db
      .prepare(
        `SELECT v.id, v.interaction_id, v.household_id, h.name AS household_name, h.is_demo AS household_is_demo,
                v.worker_name, v.worker_phone, v.case_type, v.status, v.source, v.duration_seconds,
                v.started_at, v.ended_at, v.created_at,
                s.id AS summary_id, s.status AS summary_status, s.summary_text, s.observations,
                s.red_flags_hit, s.disposition, s.follow_up_date, s.member_name, s.actions_advised, s.pending_reason
         FROM visits v
         LEFT JOIN households h ON h.id = v.household_id
         LEFT JOIN summaries s ON s.visit_id = v.id
         WHERE substr(COALESCE(v.started_at, v.created_at), 1, 10) = ?
         ORDER BY COALESCE(v.started_at, v.created_at) DESC, v.id DESC`
      )
      .all(date);

    let visits = rows
      .filter((r) => includeDrafts || r.status === 'completed')
      .map((r) => {
        const redFlags = safeJsonParse(r.red_flags_hit, []);
        return {
          id: r.id,
          interaction_id: r.interaction_id,
          household_id: r.household_id,
          household_name: r.household_name,
          household_is_demo: r.household_is_demo === null ? null : Boolean(r.household_is_demo),
          worker_name: r.worker_name,
          worker_phone: r.worker_phone,
          case_type: r.case_type,
          visit_status: r.status,
          source: r.source,
          duration_seconds: r.duration_seconds,
          started_at: r.started_at,
          ended_at: r.ended_at,
          created_at: r.created_at,
          summary_status: r.summary_status,
          summary_text: r.summary_text,
          red_flag: redFlags.length > 0,
          red_flags_hit: redFlags,
          disposition: r.disposition,
          follow_up_date: r.follow_up_date,
          member_name: r.member_name ?? null,
          actions_advised: r.actions_advised ?? null,
          pending_reason: r.pending_reason,
        };
      });

    if (redFlagOnly) visits = visits.filter((v) => v.red_flag);

    return res.json({ ok: true, date, count: visits.length, visits });
  });

  // GET /api/visits/:id — summary + transcript + household history
  router.get('/visits/:id', (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ ok: false, error: 'invalid_id' });
    const row = db
      .prepare(
        `SELECT v.*, h.name AS household_name, h.address AS household_address, h.case_type AS household_case_type,
                h.phone AS household_phone, h.worker_name AS household_worker_name, h.is_demo AS household_is_demo,
                s.id AS summary_id, s.status AS summary_status, s.summary_text, s.observations, s.red_flags_hit,
                s.disposition, s.follow_up_date, s.member_name, s.actions_advised, s.pending_reason, s.created_at AS summary_created_at
         FROM visits v
         LEFT JOIN households h ON h.id = v.household_id
         LEFT JOIN summaries s ON s.visit_id = v.id
         WHERE v.id = ?`
      )
      .get(id);
    if (!row) return res.status(404).json({ ok: false, error: 'visit_not_found' });

    const redFlags = safeJsonParse(row.red_flags_hit, []);
    const transcript = safeJsonParse(row.raw_transcript, []);
    const draftNotes = safeJsonParse(row.draft_notes, null);

    let household = null;
    let members = [];
    let history = [];
    let followUps = [];
    if (row.household_id) {
      household = {
        id: row.household_id,
        name: row.household_name,
        address: row.household_address,
        phone: row.household_phone,
        case_type: row.household_case_type,
        worker_name: row.household_worker_name,
        is_demo: Boolean(row.household_is_demo),
      };
      members = db
        .prepare('SELECT id, name, relation, age_years, sex, is_pregnant, notes FROM members WHERE household_id = ? ORDER BY id')
        .all(row.household_id);
      const histRows = db
        .prepare(
          `SELECT v.id, v.interaction_id, v.case_type, v.status, v.started_at, v.duration_seconds,
                  s.summary_text, s.red_flags_hit, s.disposition, s.follow_up_date, s.status AS summary_status
           FROM visits v LEFT JOIN summaries s ON s.visit_id = v.id
           WHERE v.household_id = ? AND v.status = 'completed' AND v.id != ?
           ORDER BY COALESCE(v.started_at, v.created_at) DESC, v.id DESC`
        )
        .all(row.household_id, id);
      history = histRows.map((h) => ({
        id: h.id,
        interaction_id: h.interaction_id,
        case_type: h.case_type,
        started_at: h.started_at,
        duration_seconds: h.duration_seconds,
        summary_status: h.summary_status,
        summary_text: h.summary_text,
        red_flags_hit: safeJsonParse(h.red_flags_hit, []),
        disposition: h.disposition,
        follow_up_date: h.follow_up_date,
      }));
      followUps = db
        .prepare('SELECT id, due_date, reason, status FROM follow_ups WHERE household_id = ? ORDER BY due_date ASC, id ASC')
        .all(row.household_id);
    }

    return res.json({
      ok: true,
      visit: {
        id: row.id,
        interaction_id: row.interaction_id,
        household_id: row.household_id,
        worker_phone: row.worker_phone,
        worker_name: row.worker_name,
        user_phone_number: row.user_phone_number,
        agent_phone_number: row.agent_phone_number,
        case_type: row.case_type,
        visit_status: row.status,
        source: row.source,
        duration_seconds: row.duration_seconds,
        started_at: row.started_at,
        ended_at: row.ended_at,
        created_at: row.created_at,
        updated_at: row.updated_at,
        red_flag: redFlags.length > 0,
        draft_notes: draftNotes,
        raw_payload: safeJsonParse(row.raw_payload, null),
      },
      summary: row.summary_id
        ? {
            ...mapSummary(row),
            summary_text: row.summary_text,
            created_at: row.summary_created_at,
          }
        : null,
      transcript,
      household,
      members,
      history,
      follow_ups: followUps,
    });
  });

  // GET /api/meta — flow labels, deterministic rule labels and the server date.
  router.get('/meta', (req, res) => {
    const flows = {};
    for (const [key, flow] of Object.entries(rulesFile.flows)) {
      flows[key] = { label: flow.label, aliases: flow.aliases || [] };
    }
    const rules = {};
    for (const flow of Object.values(rulesFile.flows)) {
      for (const rule of flow.rules) {
        rules[rule.id] = { label: rule.label, severity: rule.severity, flow: rule.field ? Object.keys(rulesFile.flows).find((k) => rulesFile.flows[k].rules.includes(rule)) : null };
      }
    }
    const followUpRules = {};
    for (const [flowKey, flow] of Object.entries(flowsFile.flows || {})) {
      followUpRules[flowKey] = (flow.follow_up_rules || []).map((r) => ({ id: r.id, interval_text: r.interval_text, due: r.due, days: r.days }));
    }
    return res.json({ ok: true, today: todayIso(clock()), flows, rules, follow_up_rules: followUpRules });
  });

  function followUpState(status, dueDate, today) {
    if (status === 'done') return 'done';
    return dueDate < today ? 'overdue' : 'due';
  }

  function ruleLabel(id) {
    for (const flow of Object.values(rulesFile.flows)) {
      const rule = flow.rules.find((r) => r.id === id);
      if (rule) return { id, label: rule.label, severity: rule.severity };
    }
    return { id, label: String(id).replace(/_/g, ' '), severity: 'refer' };
  }

  function getPendingFollowUps(householdId, today) {
    return db
      .prepare("SELECT id, household_id, visit_id, due_date, reason, status FROM follow_ups WHERE household_id = ? AND status = 'pending' ORDER BY due_date ASC, id ASC")
      .all(householdId)
      .map((f) => ({
        id: f.id,
        household_id: f.household_id,
        visit_id: f.visit_id,
        due_date: f.due_date,
        reason: cleanNullable(f.reason),
        status: f.status,
        due_state: followUpState(f.status, f.due_date, today),
      }));
  }

  // GET /api/households — all households and ASHA workers with visit counts, follow-ups and memory.
  router.get('/households', (req, res) => {
    const today = todayIso(clock());
    const rows = db.prepare('SELECT * FROM households ORDER BY name COLLATE NOCASE ASC, id ASC').all();
    const workers = new Map();

    const households = rows.map((h) => {
      const visits = db
        .prepare(
          `SELECT v.id, v.interaction_id, v.started_at, v.ended_at, v.duration_seconds, v.worker_name, v.worker_phone,
                  v.case_type, s.summary_text, s.observations, s.red_flags_hit, s.disposition, s.follow_up_date,
                  s.status AS summary_status, s.member_name, s.actions_advised, s.pending_reason
           FROM visits v LEFT JOIN summaries s ON s.visit_id = v.id
           WHERE v.household_id = ? AND v.status = 'completed'
           ORDER BY COALESCE(v.started_at, v.created_at) DESC, v.id DESC`
        )
        .all(h.id);
      const mappedVisits = visits.map((v) => {
        const flags = safeJsonParse(v.red_flags_hit, []);
        return {
          id: v.id,
          interaction_id: v.interaction_id,
          started_at: v.started_at,
          ended_at: v.ended_at,
          duration_seconds: v.duration_seconds,
          worker_name: cleanNullable(v.worker_name),
          worker_phone: v.worker_phone,
          case_type: v.case_type,
          summary_text: cleanNullable(v.summary_text),
          observations: safeJsonParse(v.observations, null),
          red_flag: flags.length > 0,
          red_flags_hit: flags,
          disposition: v.disposition,
          follow_up_date: v.follow_up_date,
          summary_status: v.summary_status,
          member_name: cleanNullable(v.member_name),
          actions_advised: cleanNullable(v.actions_advised),
          pending_reason: v.pending_reason,
        };
      });
      const pending = getPendingFollowUps(h.id, today);
      const lastVisit = mappedVisits[0] || null;
      const latestFlags = mappedVisits.find((v) => v.red_flag) || null;
      const workerKey = `${h.worker_phone || ''}|${h.worker_name || ''}`;
      if (!workers.has(workerKey)) {
        workers.set(workerKey, {
          worker_name: cleanNullable(h.worker_name),
          worker_phone: h.worker_phone,
          household_ids: [],
          household_count: 0,
          visit_count: 0,
          pending_follow_ups: 0,
          open_flags: 0,
        });
      }
      const w = workers.get(workerKey);
      w.household_ids.push(h.id);
      w.household_count += 1;
      w.visit_count += mappedVisits.length;
      w.pending_follow_ups += pending.length;
      if (latestVisitIsFlagged(mappedVisits, lastVisit)) w.open_flags += 1;

      return {
        id: h.id,
        name: cleanDisplayText(h.name),
        address: cleanNullable(h.address),
        phone: h.phone,
        worker_name: cleanNullable(h.worker_name),
        worker_phone: h.worker_phone,
        case_type: h.case_type,
        notes: cleanNullable(h.notes),
        visit_count: mappedVisits.length,
        red_flag_visit_count: mappedVisits.filter((v) => v.red_flag).length,
        last_visit: lastVisit,
        latest_red_flag_visit: latestFlags,
        pending_follow_ups: pending,
        next_follow_up: pending[0] || null,
        memory: {
          last_summary: lastVisit ? lastVisit.summary_text : null,
          last_observations: lastVisit ? lastVisit.observations : null,
          last_member: lastVisit ? lastVisit.member_name : null,
          last_actions: lastVisit ? lastVisit.actions_advised : null,
        },
      };
    });

    return res.json({ ok: true, today, count: households.length, households, ashas: Array.from(workers.values()) });
  });

  function latestVisitIsFlagged(visits, lastVisit) {
    return Boolean(lastVisit && lastVisit.red_flag);
  }

  // GET /api/households/:id — full household record: visits, summaries, transcripts, memory, follow-ups.
  router.get('/households/:id', (req, res) => {
    const today = todayIso(clock());
    const h = db.prepare('SELECT * FROM households WHERE id = ?').get(String(req.params.id));
    if (!h) return res.status(404).json({ ok: false, error: 'household_not_found' });

    const members = db
      .prepare('SELECT id, name, relation, age_years, sex, is_pregnant, notes FROM members WHERE household_id = ? ORDER BY id')
      .all(h.id)
      .map((m) => ({ ...m, name: cleanNullable(m.name), notes: cleanNullable(m.notes) }));

    const visitRows = db
      .prepare(
        `SELECT v.id, v.interaction_id, v.household_id, v.worker_name, v.worker_phone, v.user_phone_number,
                v.case_type, v.status, v.source, v.duration_seconds, v.started_at, v.ended_at, v.created_at,
                v.raw_transcript, s.id AS summary_id, s.status AS summary_status, s.summary_text, s.observations,
                s.red_flags_hit, s.disposition, s.follow_up_date, s.member_name, s.actions_advised, s.pending_reason,
                s.created_at AS summary_created_at
         FROM visits v LEFT JOIN summaries s ON s.visit_id = v.id
         WHERE v.household_id = ? AND v.status = 'completed'
         ORDER BY COALESCE(v.started_at, v.created_at) DESC, v.id DESC`
      )
      .all(h.id);

    const visits = visitRows.map((v) => {
      const flags = safeJsonParse(v.red_flags_hit, []);
      return {
        id: v.id,
        interaction_id: v.interaction_id,
        worker_name: cleanNullable(v.worker_name),
        worker_phone: v.worker_phone,
        case_type: v.case_type,
        visit_status: v.status,
        source: v.source,
        duration_seconds: v.duration_seconds,
        started_at: v.started_at,
        ended_at: v.ended_at,
        created_at: v.created_at,
        summary: v.summary_id
          ? {
              id: v.summary_id,
              status: v.summary_status,
              summary_text: cleanNullable(v.summary_text),
              observations: safeJsonParse(v.observations, null),
              red_flags_hit: flags,
              red_flag_labels: flags.map(ruleLabel),
              disposition: v.disposition,
              follow_up_date: v.follow_up_date,
              member_name: cleanNullable(v.member_name),
              actions_advised: cleanNullable(v.actions_advised),
              pending_reason: v.pending_reason,
              created_at: v.summary_created_at,
            }
          : null,
        transcript: cleanTranscript(safeJsonParse(v.raw_transcript, [])),
      };
    });

    const followUps = db
      .prepare('SELECT id, visit_id, due_date, reason, status, created_at FROM follow_ups WHERE household_id = ? ORDER BY due_date ASC, id ASC')
      .all(h.id)
      .map((f) => ({
        ...f,
        reason: cleanNullable(f.reason),
        due_state: followUpState(f.status, f.due_date, today),
      }));

    // Who visited: distinct ASHA workers with their visit counts.
    const workerMap = new Map();
    for (const v of visits) {
      const key = `${v.worker_phone || ''}|${v.worker_name || ''}`;
      const entry = workerMap.get(key) || { worker_name: v.worker_name, worker_phone: v.worker_phone, visit_count: 0, last_visit_at: v.started_at };
      entry.visit_count += 1;
      workerMap.set(key, entry);
    }

    // What was learned: latest value per observation key across visits (newest first).
    const learned = [];
    const seen = new Set();
    for (const v of visits) {
      const obs = v.summary && v.summary.observations;
      if (!obs || typeof obs !== 'object') continue;
      for (const [key, value] of Object.entries(obs)) {
        if (seen.has(key)) continue;
        if (value === null || value === undefined) continue;
        seen.add(key);
        learned.push({ key, value, visit_id: v.id, date: (v.started_at || v.created_at || '').slice(0, 10) });
      }
    }

    // All red flags seen for this household, newest first.
    const allFlags = [];
    const seenFlags = new Set();
    for (const v of visits) {
      const flags = v.summary ? v.summary.red_flags_hit : [];
      for (const id of flags) {
        if (seenFlags.has(id)) continue;
        seenFlags.add(id);
        allFlags.push({ ...ruleLabel(id), visit_id: v.id, date: (v.started_at || v.created_at || '').slice(0, 10) });
      }
    }

    return res.json({
      ok: true,
      today,
      household: {
        id: h.id,
        name: cleanDisplayText(h.name),
        address: cleanNullable(h.address),
        phone: h.phone,
        worker_name: cleanNullable(h.worker_name),
        worker_phone: h.worker_phone,
        case_type: h.case_type,
        notes: cleanNullable(h.notes),
      },
      members,
      visit_count: visits.length,
      visits,
      workers: Array.from(workerMap.values()),
      follow_ups: followUps,
      pending_follow_ups: followUps.filter((f) => f.status === 'pending'),
      memory: {
        learned_facts: learned,
        all_red_flags: allFlags,
        last_visit_date: visits.length ? visits[0].started_at : null,
      },
    });
  });

  // GET /api/follow-ups?due=today|YYYY-MM-DD&include_done=true
  router.get('/follow-ups', (req, res) => {
    const today = todayIso(clock());
    const dueParam = typeof req.query.due === 'string' && req.query.due.trim() ? req.query.due.trim() : 'today';
    const due = dueParam === 'today' ? today : dueParam;
    if (!isValidDateString(due)) {
      return res.status(400).json({ ok: false, error: 'invalid_date', message: 'Use due=today or due=YYYY-MM-DD' });
    }
    const includeDone = ['true', '1', 'yes'].includes(String(req.query.include_done || '').toLowerCase());

    const sql = `SELECT f.id, f.household_id, h.name AS household_name, h.is_demo AS household_is_demo,
                        h.case_type AS household_case_type, f.visit_id, f.due_date, f.reason, f.status, f.created_at,
                        v.interaction_id, s.disposition
                 FROM follow_ups f
                 LEFT JOIN households h ON h.id = f.household_id
                 LEFT JOIN visits v ON v.id = f.visit_id
                 LEFT JOIN summaries s ON s.visit_id = f.visit_id
                 WHERE f.due_date <= ? ${includeDone ? '' : "AND f.status = 'pending'"}
                 ORDER BY f.due_date ASC, f.id ASC`;

    const rows = db.prepare(sql).all(due);
    const followUps = rows.map((r) => ({
      id: r.id,
      household_id: r.household_id,
      household_name: r.household_name,
      household_is_demo: r.household_is_demo === null ? null : Boolean(r.household_is_demo),
      household_case_type: r.household_case_type,
      visit_id: r.visit_id,
      interaction_id: r.interaction_id,
      disposition: r.disposition,
      due_date: r.due_date,
      reason: r.reason,
      status: r.status,
      due_state: r.status === 'done' ? 'done' : r.due_date < today ? 'overdue' : 'due',
      created_at: r.created_at,
    }));

    return res.json({ ok: true, today, due, count: followUps.length, follow_ups: followUps });
  });

  return router;
}

module.exports = { createDashboardRouter };
