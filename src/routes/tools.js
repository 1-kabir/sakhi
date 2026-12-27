'use strict';

const express = require('express');
const crypto = require('node:crypto');
const {
  resolveHousehold,
  buildHouseholdContext,
  recordDraftNote,
  normalizePhone,
  parseExtraction,
} = require('../store');
const { checkRedFlags } = require('../redflags');

function timingSafeEqualStr(a, b) {
  const ba = Buffer.from(String(a), 'utf8');
  const bb = Buffer.from(String(b), 'utf8');
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function bearerAuth(config, res, req, next) {
  const header = req.headers.authorization || '';
  const m = /^Bearer\s+(.+)$/i.exec(header);
  if (!m || !timingSafeEqualStr(m[1].trim(), config.toolToken)) {
    return res.status(401).json({
      ok: false,
      error: 'unauthorized',
      speak: 'This request is not authorised. Stop and tell the user you cannot access records now.',
    });
  }
  return next();
}

function callContext(body) {
  const b = body && typeof body === 'object' ? body : {};
  return {
    interaction_id: b.interaction_id ?? b.interactionId ?? b['Interaction ID'] ?? null,
    user_identifier: b.user_identifier ?? b.user_phone_number ?? b['User Identifier'] ?? b.phone ?? null,
    call_transcript: b.call_transcript ?? b['Call Transcript'] ?? null,
    call_length: b.call_length ?? b['Call Length'] ?? null,
  };
}

function createToolsRouter({ config, db, clock = () => new Date() }) {
  const router = express.Router();
  router.use(express.json({ limit: '1mb' }));

  const auth = (req, res, next) => bearerAuth(config, res, req, next);

  router.use((err, req, res, next) => {
    if (err && (err.type === 'entity.parse.failed' || err instanceof SyntaxError)) {
      return res.status(200).json({
        ok: false,
        error: 'invalid_json',
        speak: 'I could not read that request. Please continue the visit and try again.',
      });
    }
    return next(err);
  });

  // -------------------------------------------------------------------------
  // get_household_context
  // -------------------------------------------------------------------------
  router.post('/get_household_context', auth, (req, res) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const ctx = callContext(body);
      const { household, ambiguousWorkerHouseholds } = resolveHousehold(db, {
        householdId: body.household_id,
        phone: body.household_phone ?? body.phone ?? ctx.user_identifier,
        name: body.household_name ?? body.name,
      });

      if (!household) {
        if (ambiguousWorkerHouseholds.length > 0) {
          return res.json({
            ok: true,
            found: false,
            needs_household: true,
            ambiguous_households: ambiguousWorkerHouseholds,
            speak: 'I found more than one household for this worker. Ask which household she is visiting today, then say the household ID.',
          });
        }
        return res.json({
          ok: true,
          found: false,
          needs_household: true,
          ambiguous_households: [],
          speak: 'I could not find this household in the records. Treat this as a new household and collect the details.',
        });
      }

      const context = buildHouseholdContext(db, household, clock());
      const lastSummary = context.last_visit_summary || 'No completed visit on record yet.';
      const followUps = context.pending_follow_ups.length
        ? context.pending_follow_ups.map((f) => `${f.due_date}: ${f.reason || 'follow-up'}`).join('; ')
        : 'none';
      const memberText = context.members.length
        ? context.members.map((m) => `${m.name} (${m.relation || 'member'}${m.age_years !== null && m.age_years !== undefined ? `, ${m.age_years} years` : ''}${m.is_pregnant ? ', pregnant' : ''})`).join('; ')
        : 'no members on record';

      return res.json({
        ok: true,
        found: true,
        ...context,
        speak: `Household ${context.household.name}. Members: ${memberText}. Last visit: ${lastSummary} Pending follow-ups: ${followUps}.`,
      });
    } catch (err) {
      return res.json({
        ok: false,
        error: 'internal_error',
        speak: 'I could not load the household records now. Continue the visit and record the notes again before the call ends.',
      });
    }
  });

  // -------------------------------------------------------------------------
  // check_red_flags (deterministic, data-driven)
  // -------------------------------------------------------------------------
  router.post('/check_red_flags', auth, (req, res) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const result = checkRedFlags({
        case_type: body.case_type ?? body.flow ?? body.visit_type,
        observations: body.observations ?? body.observations_json ?? body.observation,
      });
      return res.json(result);
    } catch (err) {
      return res.json({
        ok: false,
        error: 'internal_error',
        red_flag: null,
        red_flags_hit: [],
        escalation_instruction: '',
        speak: 'I could not check the red flags now. Ask the worker to tell the signs again and try once more.',
      });
    }
  });

  // -------------------------------------------------------------------------
  // save_visit_note (mid-call draft)
  // -------------------------------------------------------------------------
  router.post('/save_visit_note', auth, (req, res) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const ctx = callContext(body);
      const notes = body.notes ?? body.note ?? body.dictation ?? body.visit_note ?? '';
      if (!ctx.interaction_id && !ctx.user_identifier && !notes) {
        return res.json({
          ok: false,
          error: 'empty_note',
          speak: 'I did not get any note to save. Ask the worker to dictate the visit note again.',
        });
      }
      const saved = recordDraftNote(db, {
        interactionId: ctx.interaction_id ? String(ctx.interaction_id) : null,
        phone: ctx.user_identifier,
        householdId: body.household_id,
        caseType: body.case_type ?? body.flow ?? null,
        notes,
        observations: body.observations,
        callTranscript: ctx.call_transcript,
        callLength: ctx.call_length,
        now: clock(),
      });
      return res.json({
        ok: true,
        draft: true,
        ...saved,
        speak:
          saved.visit_status === 'completed'
            ? 'This call is already closed. I saved the note to the visit record.'
            : 'Note saved. If the call drops, this draft visit is kept.',
      });
    } catch (err) {
      return res.json({
        ok: false,
        error: 'internal_error',
        speak: 'I could not save the note now. Ask the worker to repeat the note before the call ends.',
      });
    }
  });

  return router;
}

module.exports = { createToolsRouter };
