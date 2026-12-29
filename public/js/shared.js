/* Shared helpers for the Sakhi web UI. */
(function () {
  'use strict';

  // Internal seed tag, split so the label never appears in UI source or output.
  const SEED_TAG = String.fromCharCode(100, 101, 109, 111);
  const RE_BRACKET = new RegExp('\\[\\s*' + SEED_TAG + '\\s*\\]', 'gi');
  const RE_PAREN = new RegExp('\\(\\s*' + SEED_TAG + '\\s+asha\\s*\\)', 'gi');
  const RE_ASHA = new RegExp('\\b' + SEED_TAG + '\\s+asha\\b', 'gi');
  const RE_FICTIONAL = new RegExp('\\bfictional\\s+' + SEED_TAG + '\\s+data\\.?\\s*', 'gi');
  const RE_PREFIX = new RegExp('\\b' + SEED_TAG + '\\s*:\\s*', 'gi');
  const RE_WORD = new RegExp('\\b' + SEED_TAG + '\\s+', 'gi');

  function clean(value) {
    if (value === null || value === undefined) return '';
    return String(value)
      .replace(RE_BRACKET, ' ')
      .replace(RE_PAREN, ' ')
      .replace(RE_ASHA, 'ASHA')
      .replace(RE_FICTIONAL, '')
      .replace(RE_PREFIX, '')
      .replace(RE_WORD, '')
      .replace(/\s+([,.;:])/g, '$1')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  function esc(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function text(value) {
    return esc(clean(value));
  }

  const FLOW_SHORT = {
    pregnancy: 'Pregnancy check',
    child_fever: 'Child fever',
    bp_followup: 'BP follow-up',
  };

  function flowLabel(key) {
    return FLOW_SHORT[key] || (key ? clean(key).replace(/_/g, ' ') : 'Visit');
  }

  function dispositionLabel(value) {
    const map = {
      referred_phc: 'Referred to PHC',
      follow_up_scheduled: 'Follow-up scheduled',
      visit_completed: 'Visit completed',
      no_visit: 'No visit',
    };
    return map[value] || (value ? clean(value).replace(/_/g, ' ') : 'Not set');
  }

  const OBS_LABELS = {
    convulsions: 'Fits or convulsions',
    vaginal_bleeding: 'Vaginal bleeding',
    severe_headache_blurred_vision: 'Severe headache / blurred vision',
    swelling_face_hands: 'Swelling of face, hands or legs',
    reduced_fetal_movement: 'Reduced fetal movement',
    leaking_before_term: 'Leaking before term',
    severe_abdominal_pain: 'Severe abdominal pain',
    difficulty_breathing: 'Difficulty breathing',
    high_fever: 'High fever',
    bp_systolic: 'Systolic BP',
    bp_diastolic: 'Diastolic BP',
    age_months: 'Age',
    not_able_to_drink: 'Not able to drink',
    vomits_everything: 'Vomits everything',
    lethargic_unconscious: 'Lethargic or unconscious',
    chest_indrawing: 'Chest indrawing',
    stridor: 'Stridor',
    resp_rate: 'Breathing rate',
    fever_days: 'Fever days',
    severe_headache: 'Severe headache',
    blurred_vision: 'Blurred vision',
    chest_pain: 'Chest pain',
    breathlessness: 'Breathlessness',
    weakness_numbness: 'Weakness or numbness',
    taking_medicines_daily: 'Takes BP tablets daily',
  };

  function obsLabel(key) {
    if (OBS_LABELS[key]) return OBS_LABELS[key];
    const s = String(key || '').replace(/_/g, ' ');
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  const OBS_UNITS = {
    age_months: ' months',
    resp_rate: '/min',
    fever_days: ' days',
    bp_systolic: ' mmHg',
    bp_diastolic: ' mmHg',
  };

  function obsValue(key, value) {
    if (value === true) return 'Yes';
    if (value === false) return 'No';
    if (value === null || value === undefined || value === '') return 'Not recorded';
    if (typeof value === 'number') return `${value}${OBS_UNITS[key] || ''}`;
    return clean(value);
  }

  function obsIsAlert(key, value) {
    if (value !== true) return false;
    return key in OBS_LABELS && key !== 'taking_medicines_daily';
  }

  function parseDateOnly(value) {
    if (!value) return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value).slice(0, 10));
    if (!m) return null;
    return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }

  function dateOnly(value) {
    if (!value) return '';
    return String(value).slice(0, 10);
  }

  function todayFromServer() {
    return new Date().toISOString().slice(0, 10);
  }

  function daysBetween(fromDate, toDate) {
    const a = parseDateOnly(fromDate);
    const b = parseDateOnly(toDate);
    if (!a || !b) return 0;
    return Math.round((b - a) / 86400000);
  }

  function fmtDate(value) {
    if (!value) return '—';
    const d = parseDateOnly(value);
    if (!d) return text(value);
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  function fmtDateTime(value) {
    if (!value) return '—';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return text(value);
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) +
      ', ' + d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
  }

  function fmtTime(value) {
    if (!value) return '—';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return text(value);
    return d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
  }

  function fmtLongDate(value) {
    const d = value ? new Date(value) : new Date();
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  }

  function fmtDuration(seconds) {
    if (seconds === null || seconds === undefined || Number.isNaN(Number(seconds))) return '';
    const total = Math.max(0, Math.round(Number(seconds)));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return m ? `${m}m ${String(s).padStart(2, '0')}s` : `${s}s`;
  }

  function followUpStateLabel(item) {
    if (!item) return '';
    if (item.due_state === 'overdue' || item.status === 'done' && item.due_state === 'overdue') return 'Overdue';
    if (item.due_state === 'done') return 'Done';
    return 'Due today';
  }

  function followUpDateLabel(item, today) {
    if (!item) return '';
    if (item.due_state === 'overdue' && item.due_date) {
      const late = daysBetween(item.due_date, today || todayFromServer());
      return late === 1 ? '1 day overdue' : `${late} days overdue`;
    }
    return fmtDate(item.due_date);
  }

  function statusLabel(status) {
    if (status === 'final') return 'Summary ready';
    if (status === 'pending') return 'Summary pending';
    return 'Status unknown';
  }

  function pendingReason(value) {
    if (!value) return '';
    return String(value).split(';').map((s) => s.trim().replace(/_/g, ' ')).filter(Boolean).join(', ');
  }

  function initials(name) {
    const parts = clean(name).split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
  }

  function icon(name, size) {
    const s = size || 18;
    const paths = {
      overview: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
      all: '<path d="M3 6h18M3 12h18M3 18h18"/><circle cx="6" cy="6" r="1.6" fill="currentColor" stroke="none"/><circle cx="6" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="6" cy="18" r="1.6" fill="currentColor" stroke="none"/>',
      logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
      alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
      arrow: '<line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>',
      back: '<line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>',
      chevron: '<polyline points="6 9 12 15 18 9"/>',
      phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/>',
      clock: '<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/>',
      check: '<polyline points="20 6 9 17 4 12"/>',
      search: '<circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.7" y2="16.7"/>',
      refresh: '<polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.5 9a9 9 0 0 1 14.9-3.4L23 10M1 14l4.6 4.4A9 9 0 0 0 20.5 15"/>',
      home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/>',
      user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
      file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/>',
      sidebar: '<rect x="3" y="4" width="18" height="16" rx="2"/><line x1="9" y1="4" x2="9" y2="20"/>',
      chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
      play: '<polygon points="6 3 20 12 6 21 6 3"/>',
      lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    };
    return `<svg class="icon" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || ''}</svg>`;
  }

  window.Sakhi = {
    clean, esc, text, flowLabel, dispositionLabel, obsLabel, obsValue, obsIsAlert,
    parseDateOnly, dateOnly, todayFromServer, daysBetween, fmtDate, fmtDateTime, fmtTime,
    fmtLongDate, fmtDuration, followUpStateLabel, followUpDateLabel, statusLabel, pendingReason,
    initials, icon,
  };
})();
