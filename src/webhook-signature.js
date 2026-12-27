'use strict';

const crypto = require('node:crypto');

/**
 * Parse Sarvam-Timestamp as unix seconds or milliseconds. Returns ms or null.
 */
function parseTimestampMs(timestamp) {
  if (typeof timestamp !== 'string' || timestamp.trim() === '') return null;
  const t = timestamp.trim();
  if (/^\d+(\.\d+)?$/.test(t)) {
    const n = Number(t);
    if (!Number.isFinite(n)) return null;
    return n > 1e12 ? n : n * 1000;
  }
  const parsed = Date.parse(t);
  return Number.isNaN(parsed) ? null : parsed;
}

/**
 * Verify a stored-webhook delivery from Sarvam.
 * Sarvam-Signature = "sha256=" + hex(HMAC_SHA256(secret, "<timestamp>.<raw body>")).
 * Timestamps older (or newer) than toleranceSeconds are rejected.
 */
function verifyWebhookSignature({ rawBody, signature, timestamp, secret, toleranceSeconds = 300, nowMs = Date.now() }) {
  if (!secret) return { ok: false, reason: 'secret_not_configured' };
  if (typeof signature !== 'string' || signature.trim() === '') return { ok: false, reason: 'missing_signature' };
  if (typeof timestamp !== 'string' || timestamp.trim() === '') return { ok: false, reason: 'missing_timestamp' };

  const tsMs = parseTimestampMs(timestamp);
  if (tsMs === null) return { ok: false, reason: 'bad_timestamp' };
  if (Math.abs(nowMs - tsMs) > toleranceSeconds * 1000) return { ok: false, reason: 'stale_timestamp' };

  const sig = signature.trim();
  if (!/^sha256=[0-9a-fA-F]{64}$/.test(sig)) return { ok: false, reason: 'bad_signature_format' };

  const bodyBuf = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody ?? ''), 'utf8');
  const signedPayload = Buffer.concat([Buffer.from(`${timestamp}.`, 'utf8'), bodyBuf]);
  const expected = `sha256=${crypto.createHmac('sha256', secret).update(signedPayload).digest('hex')}`;

  const a = Buffer.from(expected.toLowerCase(), 'utf8');
  const b = Buffer.from(sig.toLowerCase(), 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, reason: 'signature_mismatch' };
  }
  return { ok: true, reason: 'ok' };
}

/** Build headers for tests and local webhook simulation. */
function signWebhook(rawBody, secret, timestamp = String(Math.floor(Date.now() / 1000))) {
  const bodyBuf = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody), 'utf8');
  const signature = `sha256=${crypto.createHmac('sha256', secret).update(Buffer.concat([Buffer.from(`${timestamp}.`), bodyBuf])).digest('hex')}`;
  return { 'Sarvam-Signature': signature, 'Sarvam-Timestamp': timestamp };
}

module.exports = { verifyWebhookSignature, signWebhook, parseTimestampMs };
