'use strict';

/**
 * Clean legacy seed labels for display in the supervisor UI.
 * The seed rows are internal fixtures; the UI must not show internal labels.
 */
function cleanDisplayText(value) {
  if (typeof value !== 'string') return value;
  return value
    .replace(/\[\s*demo\s*\]/gi, ' ')
    .replace(/\(\s*demo\s+asha\s*\)/gi, ' ')
    .replace(/\bdemo\s+asha\b/gi, 'ASHA')
    .replace(/\bfictional\s+demo\s+data\.?\s*/gi, '')
    .replace(/\bdemo\s*:\s*/gi, '')
    .replace(/\bdemo\s+/gi, '')
    .replace(/\s+([,.;:])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function cleanNullable(value) {
  if (value === null || value === undefined) return value;
  return cleanDisplayText(value);
}

function cleanTranscript(turns) {
  if (!Array.isArray(turns)) return [];
  return turns.map((turn) => {
    if (!turn || typeof turn !== 'object') return turn;
    const out = { ...turn };
    if (typeof out.en_text === 'string') out.en_text = cleanDisplayText(out.en_text);
    if (typeof out.indic_text === 'string') out.indic_text = cleanDisplayText(out.indic_text);
    return out;
  });
}

module.exports = { cleanDisplayText, cleanNullable, cleanTranscript };
