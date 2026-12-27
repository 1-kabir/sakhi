'use strict';

const express = require('express');
const { verifyWebhookSignature } = require('../webhook-signature');
const { buildCallStartResponse, recordCallEnd, normalizePhone } = require('../store');

function createHooksRouter({ config, db, clock = () => new Date() }) {
  const router = express.Router();

  // -------------------------------------------------------------------------
  // POST /hooks/call-start — Sarvam on-start hook.
  // Returns fields that map to Sarvam input variables. Never 500 on unknown caller.
  // -------------------------------------------------------------------------
  router.post('/call-start', express.json({ limit: '1mb' }), (req, res) => {
    try {
      const result = buildCallStartResponse(db, req.body, clock());
      return res.status(200).json(result);
    } catch (err) {
      return res.status(200).json({
        worker_known: 'no',
        worker_name: '',
        worker_phone: '',
        worker_household_count: '0',
        household_known: 'no',
        household_id: '',
        household_name: '',
        household_case_type: '',
        household_address: '',
        last_visit_date: '',
        last_visit_summary: '',
        last_visit_key_facts: '',
        pending_follow_ups: 'none',
        disambiguation_question: '',
        draft_visit_pending: 'no',
        draft_interaction_id: '',
        draft_notes_summary: '',
        draft_saved_at: '',
        recall_context:
          'Caller context could not be loaded. Greet the caller, ask her name and the household she is visiting today. Do not assume any household details.',
      });
    }
  });

  // -------------------------------------------------------------------------
  // POST /hooks/call-end — on-end hook + post-call webhook.
  // HMAC over the RAW body; reject stale or bad signatures. Idempotent on interaction_id.
  // -------------------------------------------------------------------------
  router.post('/call-end', express.raw({ type: '*/*', limit: '2mb' }), (req, res) => {
    const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const verdict = verifyWebhookSignature({
      rawBody,
      signature: req.headers['sarvam-signature'],
      timestamp: req.headers['sarvam-timestamp'],
      secret: config.webhookSecret,
      toleranceSeconds: config.webhookToleranceSeconds,
      nowMs: clock().getTime(),
    });

    if (!verdict.ok) {
      const status = verdict.reason === 'signature_mismatch' || verdict.reason === 'bad_signature_format' ? 401 : 401;
      return res.status(status).json({ ok: false, error: verdict.reason });
    }

    let payload;
    try {
      payload = JSON.parse(rawBody.toString('utf8'));
    } catch {
      return res.status(400).json({ ok: false, error: 'invalid_json' });
    }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return res.status(400).json({ ok: false, error: 'invalid_payload' });
    }
    if (typeof payload.interaction_id !== 'string' || payload.interaction_id.trim() === '') {
      return res.status(400).json({ ok: false, error: 'missing_interaction_id' });
    }

    try {
      const result = recordCallEnd(db, { payload, now: clock() });
      if (!result.ok) return res.status(result.status || 400).json(result);
      return res.status(200).json(result);
    } catch (err) {
      // Never claim success if the write failed: let Sarvam retry the delivery.
      return res.status(500).json({ ok: false, error: 'storage_error' });
    }
  });

  return router;
}

module.exports = { createHooksRouter, normalizePhone };
