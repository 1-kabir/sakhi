/* Sakhi supervisor dashboard: routing, live polling and rendering. */
(function () {
  'use strict';

  const S = window.Sakhi;
  const cfg = window.SAKHI_CONFIG || {};
  const POLL_MS = 3000;

  if (!localStorage.getItem('sakhi.supervisor')) {
    location.replace('/login');
    return;
  }

  let supervisorName = 'Supervisor';
  try {
    const stored = JSON.parse(localStorage.getItem('sakhi.supervisor'));
    if (stored && stored.name) supervisorName = String(stored.name);
  } catch (e) {
    supervisorName = 'Supervisor';
  }

  const state = {
    meta: null,
    overview: null,
    households: null,
    household: null,
    householdId: null,
    expanded: new Set(),
    expandDetails: new Map(),
    search: '',
    selectedVisitId: null,
    lastUpdated: null,
    error: null,
    loading: true,
    inFlight: false,
    pendingTick: false,
    routeKey: null,
  };

  let sectionCache = {};
  let errorCache = '';
  let contentMode = '';
  let renderedRouteKey = '';

  const view = document.getElementById('view');
  const livePill = document.getElementById('live-pill');
  const liveLabel = document.getElementById('live-label');
  const liveTime = document.getElementById('live-time');
  const shell = document.getElementById('shell');

  function hydrateIcons(root) {
    (root || document).querySelectorAll('[data-icon]').forEach((el) => {
      el.innerHTML = S.icon(el.getAttribute('data-icon'));
    });
  }

  // ---------- API ----------
  async function apiGet(path) {
    const headers = { accept: 'application/json' };
    if (cfg.dashboardToken) headers.Authorization = 'Bearer ' + cfg.dashboardToken;
    let res;
    try {
      res = await fetch(path, { headers, cache: 'no-store' });
    } catch (e) {
      const err = new Error('Network error');
      err.network = true;
      throw err;
    }
    let data = null;
    try {
      data = await res.json();
    } catch (e) {
      data = null;
    }
    if (!res.ok) {
      const err = new Error((data && data.error) || 'request_failed');
      err.status = res.status;
      err.code = data && data.error;
      throw err;
    }
    return data;
  }

  function describeError(err) {
    if (!err) return 'Unknown error.';
    if (err.network) return 'Network error. The dashboard could not connect to the Sakhi API.';
    if (err.status === 401) return 'The backend rejected the dashboard access token (401).';
    if (err.code === 'household_not_found') return 'This household was not found on the backend (404).';
    if (err.code === 'visit_not_found') return 'This visit was not found on the backend (404).';
    if (err.status) return `The Sakhi backend returned an error (${err.status}${err.code ? ': ' + err.code : ''}).`;
    return 'The dashboard could not load data from the Sakhi backend.';
  }

  // ---------- Routing ----------
  function parseRoute() {
    const raw = location.pathname.replace(/\/+$/, '');
    if (!raw || raw === '/dashboard') return { name: 'overview' };
    if (raw === '/dashboard/all') return { name: 'all' };
    const m = /^\/dashboard\/household\/([^/]+)(?:\/visit\/(\d+))?$/.exec(raw);
    if (m) {
      return {
        name: 'household',
        id: decodeURIComponent(m[1]),
        visitId: m[2] ? Number(m[2]) : null,
      };
    }
    return { name: 'overview' };
  }

  function navigate(path, replace) {
    if (replace) history.replaceState({}, '', path);
    else history.pushState({}, '', path);
    syncRoute(true);
    tick();
  }

  function syncRoute(force) {
    const route = parseRoute();
    const key = location.pathname;
    if (!force && key === state.routeKey) return;
    state.routeKey = key;
    state.error = null;
    if (route.name === 'household') {
      if (state.householdId !== route.id) {
        state.household = null;
        state.expanded = new Set();
        state.expandDetails = new Map();
      }
      state.householdId = route.id;
      state.selectedVisitId = route.visitId;
    } else {
      state.selectedVisitId = null;
    }
    sectionCache = {};
    errorCache = '';
    contentMode = '';
    renderedRouteKey = '';
    const errorSlot = document.getElementById('error-slot');
    if (errorSlot) errorSlot.innerHTML = '';
    const content = document.getElementById('content');
    if (content) content.innerHTML = '';
    buildShell(route);
    updateChrome(route);
    if (state.loading) renderCurrent(route);
  }

  function updateChrome(route) {
    const navName = route.name === 'all' || route.name === 'household' ? 'all' : 'overview';
    document.querySelectorAll('[data-nav]').forEach((el) => {
      const active = el.getAttribute('data-nav') === navName;
      el.classList.toggle('is-active', active);
      if (active) el.setAttribute('aria-current', 'page');
      else el.removeAttribute('aria-current');
    });
    const nameEl = document.getElementById('user-name');
    const avatarEl = document.getElementById('user-avatar');
    if (nameEl) nameEl.textContent = supervisorName;
    if (avatarEl) avatarEl.textContent = S.initials(supervisorName);
    const kicker = document.getElementById('topbar-kicker');
    if (kicker) {
      kicker.textContent = route.name === 'household' ? 'Household record' : route.name === 'all' ? 'All households & ASHA workers' : 'Supervisor desk';
    }
  }

  // ---------- Shell per route ----------
  function buildShell(route) {
    const content = document.getElementById('content');
    if (!content) return;
    if (route.name === 'overview') {
      content.innerHTML = `
        <div class="route-body page-enter">
          <header class="page-head">
            <div>
              <div class="eyebrow">Supervisor overview</div>
              <h1 class="page-title">Every visit, every flag, every follow-up.</h1>
              <p class="page-sub">Live feed from the Sakhi phone line. New calls appear here within seconds after they end.</p>
            </div>
            <div class="page-head-side"><span class="mono" id="sec-date"></span></div>
          </header>
          <div id="sec-stats"></div>
          <div class="stack">
            <div id="sec-alerts"></div>
            <div id="sec-followups"></div>
            <div id="sec-visits"></div>
          </div>
          ${footerHtml()}
        </div>`;
    } else if (route.name === 'all') {
      content.innerHTML = `
        <div class="route-body page-enter">
          <header class="page-head">
            <div>
              <div class="eyebrow">Households & ASHA workers</div>
              <h1 class="page-title">All households</h1>
              <p class="page-sub">Every household on file with its ASHA worker, follow-ups due, household memory and call transcripts.</p>
            </div>
            <div class="page-head-side"><span class="mono" id="sec-count"></span></div>
          </header>
          <div id="sec-ashas"></div>
          <div class="toolbar">
            <div class="search-box">
              <span data-icon="search"></span>
              <label class="sr-only" for="household-search">Search households or ASHA workers</label>
              <input class="search-input" id="household-search" type="search" placeholder="Search household, ASHA, phone or village" autocomplete="off" value="${S.esc(state.search)}">
            </div>
            <span class="toolbar-note" id="sec-table-note"></span>
          </div>
          <div id="sec-table"></div>
          ${footerHtml()}
        </div>`;
      hydrateIcons(content);
    } else {
      content.innerHTML = `
        <div class="route-body page-enter">
          <div id="sec-head"></div>
          <div id="sec-alert"></div>
          <div id="sec-tabs"></div>
          <div class="detail-grid">
            <div class="detail-main" id="sec-visit"></div>
            <aside class="detail-side" aria-label="Household context">
              <div id="sec-workers"></div>
              <div id="sec-members"></div>
              <div id="sec-followups"></div>
              <div id="sec-history"></div>
            </aside>
          </div>
          ${footerHtml()}
        </div>`;
    }
    sectionCache = {};
  }

  function footerHtml() {
    return `<footer class="dash-footer">
      <span><strong>Decision support only. Not a medical device.</strong> Sakhi gives guidance and referral prompts, never a diagnosis or a dose.</span>
      <span>Red-flag check runs on a fixed rule table. In an emergency, call 108 or 102 for an ambulance.</span>
    </footer>`;
  }

  // ---------- Section helpers ----------
  function setSection(id, html) {
    const el = document.getElementById(id);
    if (!el) return;
    if (sectionCache[id] === html) return;
    const had = Object.prototype.hasOwnProperty.call(sectionCache, id);
    sectionCache[id] = html;
    el.innerHTML = html;
    if (had) {
      el.classList.remove('swap-in-soft');
      void el.offsetWidth;
      el.classList.add('swap-in-soft');
    }
  }

  function setErrorSlot(html) {
    const el = document.getElementById('error-slot');
    if (!el) return;
    if (errorCache === html) return;
    errorCache = html;
    el.innerHTML = html;
  }

  function errorBannerHtml(err, staleAt) {
    const when = staleAt ? ` Showing the last data received at ${S.fmtTime(staleAt)}.` : '';
    return `<div class="error-banner" role="alert">
      <span><strong>Backend unreachable.</strong> ${S.esc(describeError(err))}${S.esc(when)} Retrying automatically every ${POLL_MS / 1000} seconds.</span>
      <button class="btn" type="button" data-retry>${S.icon('refresh', 15)} Retry now</button>
    </div>`;
  }

  function errorStateHtml(err) {
    return `<div class="route-body page-enter">
      <div class="error-state" role="alert">
        <div class="error-state-icon" aria-hidden="true">${S.icon('alert', 24)}</div>
        <div>
          <div class="eyebrow">Connection problem</div>
          <h1 class="error-state-title">Cannot reach the Sakhi backend</h1>
          <p class="error-state-text">${S.esc(describeError(err))} The dashboard needs the API to show live visits and follow-ups. Check that the backend is running and reachable, then try again.</p>
          <div class="error-detail">GET /api · ${S.esc(err && err.code ? err.code : err && err.status ? 'HTTP ' + err.status : 'no response')}</div>
          <div><button class="btn btn-primary" type="button" data-retry>${S.icon('refresh', 16)} Try again</button></div>
        </div>
      </div>
    </div>`;
  }

  function loadingHtml() {
    return `<div class="route-body">
      <div class="loading-state">
        <div class="loading-title">Loading live data…</div>
        <div class="loading-text">Fetching visits, follow-ups and households from the Sakhi API.</div>
        <div class="loading-bar" aria-hidden="true"></div>
      </div>
    </div>`;
  }

  function hasData(route) {
    if (route.name === 'overview') return Boolean(state.overview);
    if (route.name === 'all') return Boolean(state.households);
    return Boolean(state.household) && state.household.household && state.household.household.id === route.id;
  }

  function ruleLabels(ids) {
    const rules = (state.meta && state.meta.rules) || {};
    return (ids || []).map((id) => (rules[id] ? rules[id].label : String(id).replace(/_/g, ' ')));
  }

  // ---------- Overview ----------
  function renderOverview() {
    const d = state.overview;
    const today = d.today;
    const dateEl = document.getElementById('sec-date');
    if (dateEl) dateEl.textContent = S.fmtLongDate(today + 'T12:00:00');

    const followUps = d.followUps.slice().sort((a, b) => (a.due_date < b.due_date ? -1 : a.due_date > b.due_date ? 1 : a.id - b.id));
    const flagged = d.visits.filter((v) => v.red_flag);
    const overdue = followUps.filter((f) => f.due_state === 'overdue').length;

    setSection('sec-stats', `
      <section class="stats" aria-label="Today at a glance">
        <div class="stat">
          <div class="stat-label">Visits today</div>
          <div class="stat-value">${d.visits.length}</div>
          <div class="stat-sub">Completed calls on ${S.fmtDate(today)}</div>
        </div>
        <div class="stat${flagged.length ? ' is-alert' : ''}">
          <div class="stat-label">Red-flag referrals</div>
          <div class="stat-value">${flagged.length}</div>
          <div class="stat-sub">${flagged.length ? 'Refer to PHC now or today' : 'No red flags recorded today'}</div>
        </div>
        <div class="stat">
          <div class="stat-label">Follow-ups due</div>
          <div class="stat-value">${followUps.length}</div>
          <div class="stat-sub">${overdue ? overdue + ' overdue' : 'None overdue'} · sorted by due date</div>
        </div>
        <div class="stat">
          <div class="stat-label">Households on file</div>
          <div class="stat-value">${d.households.length}</div>
          <div class="stat-sub">${d.ashas.length} ASHA worker${d.ashas.length === 1 ? '' : 's'} connected</div>
        </div>
      </section>`);

    // Red-flag referrals
    if (flagged.length) {
      const items = flagged.map((v) => {
        const labels = ruleLabels(v.red_flags_hit);
        const href = v.household_id ? `/dashboard/household/${encodeURIComponent(v.household_id)}/visit/${v.id}` : '/dashboard/all';
        return `<article class="alert-item">
          <div>
            <a class="alert-household" href="${href}" data-link>${S.text(v.household_name || 'Unknown household')}</a>
            <div class="alert-meta">
              <span>${S.icon('user', 14)} ${S.text(v.worker_name || 'ASHA not recorded')}</span>
              <span>${S.icon('clock', 14)} ${S.fmtTime(v.started_at || v.created_at)} · ${S.text(S.flowLabel(v.case_type))}</span>
              <span>${S.esc(S.dispositionLabel(v.disposition))}${v.follow_up_date ? ' · follow-up ' + S.fmtDate(v.follow_up_date) : ''}</span>
            </div>
            <div class="alert-flags">${labels.map((l) => `<span class="alert-flag">${S.icon('alert', 13)} ${S.esc(l)}</span>`).join('')}</div>
            ${v.summary_text ? `<p class="alert-summary">${S.text(v.summary_text)}</p>` : ''}
          </div>
          <a class="alert-action" href="${href}" data-link>Open record ${S.icon('arrow', 16)}</a>
        </article>`;
      }).join('');
      setSection('sec-alerts', `<section class="alert-panel on-red" aria-label="Red-flag referrals today">
        <div class="alert-head">
          <span class="alert-head-icon" aria-hidden="true">${S.icon('alert', 20)}</span>
          <div class="alert-head-copy">
            <div class="alert-kicker">Act now · today's red flags</div>
            <h2 class="alert-title">Red-flag referral${flagged.length === 1 ? '' : 's'}</h2>
          </div>
          <span class="alert-count" aria-label="${flagged.length} flagged visits">${flagged.length}</span>
        </div>
        <div class="alert-list">${items}</div>
      </section>`);
    } else {
      setSection('sec-alerts', `<section class="panel" aria-label="Red-flag referrals today">
        <div class="empty">
          <span class="empty-icon is-green" aria-hidden="true">${S.icon('check', 18)}</span>
          <div>
            <div class="empty-title">No red-flag referrals today</div>
            <div class="empty-text">When a call hits a red-flag rule, it appears here at the top of the page, marked in red.</div>
          </div>
        </div>
      </section>`);
    }

    // Follow-ups due
    const hhMap = new Map(d.households.map((h) => [h.id, h]));
    const followBody = followUps.length
      ? `<div class="list-rows">${followUps.map((f) => {
          const hh = hhMap.get(f.household_id);
          const over = f.due_state === 'overdue';
          const href = f.household_id ? `/dashboard/household/${encodeURIComponent(f.household_id)}${f.visit_id ? '/visit/' + f.visit_id : ''}` : '/dashboard/all';
          return `<a class="follow-row" href="${href}" data-link>
            <div class="follow-date${over ? ' is-overdue' : ''}">
              <strong>${S.esc(S.followUpDateLabel(f, today))}</strong>
              <span>${S.fmtDate(f.due_date)}</span>
            </div>
            <div class="follow-main">
              <div class="follow-name">${S.text(f.household_name || 'Unknown household')}</div>
              <div class="follow-reason">${S.text(f.reason || 'Follow-up visit')}</div>
            </div>
            <div class="follow-asha">${hh && hh.worker_name ? S.text(hh.worker_name) : ''}${hh && hh.case_type ? ' · ' + S.esc(S.flowLabel(hh.case_type)) : ''}</div>
            <span class="pill ${over ? 'pill-red' : 'pill-outline-red'}">${over ? 'Overdue' : 'Due today'}</span>
            <span class="row-arrow" aria-hidden="true">${S.icon('arrow', 17)}</span>
          </a>`;
        }).join('')}</div>`
      : `<div class="empty">
          <span class="empty-icon is-green" aria-hidden="true">${S.icon('check', 18)}</span>
          <div>
            <div class="empty-title">No follow-ups due today</div>
            <div class="empty-text">Follow-ups appear here on and after their due date, with the most overdue first.</div>
          </div>
        </div>`;
    setSection('sec-followups', `<section class="panel" aria-label="Follow-ups due">
      <div class="panel-head">
        <div class="panel-title-wrap">
          <h2 class="panel-title">Follow-ups due</h2>
          <span class="count-badge${overdue ? ' is-red' : ''}">${followUps.length}</span>
        </div>
        <span class="panel-note">Due today and overdue · sorted by due date</span>
      </div>
      <div class="panel-body">${followBody}</div>
    </section>`);

    // Today's visits
    const visitsBody = d.visits.length
      ? `<div class="list-rows">${d.visits.map((v) => {
          const pills = [];
          if (v.red_flag) pills.push('<span class="pill pill-red">Red flag</span>');
          if (v.summary_status === 'pending') pills.push('<span class="pill pill-outline-red">Summary pending</span>');
          else if (v.summary_status === 'final') pills.push(`<span class="pill ${v.disposition === 'referred_phc' && !v.red_flag ? '' : 'pill-muted'}">${S.esc(S.dispositionLabel(v.disposition))}</span>`);
          const href = v.household_id ? `/dashboard/household/${encodeURIComponent(v.household_id)}/visit/${v.id}` : '/dashboard/all';
          return `<a class="visit-row${v.red_flag ? ' is-flagged' : ''}" href="${href}" data-link>
            <span class="visit-time">${S.fmtTime(v.started_at || v.created_at)}${v.duration_seconds ? '<br><span class="cell-sub">' + S.fmtDuration(v.duration_seconds) + '</span>' : ''}</span>
            <span class="visit-household">${S.text(v.household_name || 'Unknown household')}<span class="visit-sub">${S.text(S.flowLabel(v.case_type))}${v.member_name ? ' · ' + S.text(v.member_name) : ''}</span></span>
            <span class="visit-asha">${S.text(v.worker_name || 'ASHA not recorded')}</span>
            <span class="visit-summary">${S.text(v.summary_text || '')}</span>
            <span class="visit-pills">${pills.join('')}</span>
            <span class="row-arrow" aria-hidden="true">${S.icon('arrow', 17)}</span>
          </a>`;
        }).join('')}</div>`
      : `<div class="empty">
          <span class="empty-icon" aria-hidden="true">${S.icon('phone', 18)}</span>
          <div>
            <div class="empty-title">No visits recorded today yet</div>
            <div class="empty-text">Calls that end today show up here within seconds, with no page refresh needed.</div>
          </div>
        </div>`;
    setSection('sec-visits', `<section class="panel" aria-label="Today's visits">
      <div class="panel-head">
        <div class="panel-title-wrap">
          <h2 class="panel-title">Today's visits</h2>
          <span class="count-badge">${d.visits.length}</span>
        </div>
        <span class="panel-note">Newest first · ${S.fmtDate(today)}</span>
      </div>
      <div class="panel-body">${visitsBody}</div>
    </section>`);
  }

  // ---------- All households ----------
  function ashaCardsHtml(ashas) {
    if (!ashas.length) return '';
    return `<div class="as-cards-heading">ASHA workers</div>
      <div class="asha-strip">${ashas.map((a) => `
        <div class="asha-card">
          <span class="avatar" aria-hidden="true">${S.esc(S.initials(a.worker_name || 'ASHA'))}</span>
          <div style="min-width:0">
            <div class="asha-name">${S.text(a.worker_name || 'ASHA worker')}</div>
            <div class="asha-meta">${a.household_count} household${a.household_count === 1 ? '' : 's'} · ${a.visit_count} visit${a.visit_count === 1 ? '' : 's'}${a.pending_follow_ups ? ' · ' + a.pending_follow_ups + ' follow-up' + (a.pending_follow_ups === 1 ? '' : 's') + ' due' : ''}</div>
            <div class="asha-meta mono">${S.text(a.worker_phone || '')}</div>
          </div>
        </div>`).join('')}</div>`;
  }

  function expandDetailHtml(detail) {
    if (!detail) return '<div class="expand-inner"><span class="cell-sub">Loading household record…</span></div>';
    if (detail.error) return `<div class="expand-inner"><span class="cell-sub">${S.esc(detail.error)}</span></div>`;
    const latest = detail.visits[0] || null;
    const facts = detail.memory.learned_facts || [];
    const pending = detail.pending_follow_ups || [];
    const factRows = facts.length
      ? facts.map((f) => `<div class="fact-row"><span class="k">${S.esc(S.obsLabel(f.key))}</span><span class="v${S.obsIsAlert(f.key, f.value) ? ' is-alert' : ''}">${S.esc(S.obsValue(f.key, f.value))}</span></div>`).join('')
      : '<div class="cell-sub">No facts recorded yet.</div>';
    const followRows = pending.length
      ? pending.map((f) => `<div class="fact-row"><span class="k">${S.esc(S.followUpDateLabel(f, detail.today))}</span><span class="v${f.due_state === 'overdue' ? ' is-alert' : ''}">${S.fmtDate(f.due_date)}</span></div>`).join('')
      : '<div class="cell-sub">No follow-ups due.</div>';
    const history = detail.visits.length
      ? detail.visits.map((v) => `<div class="mini-history-item${v.summary && v.summary.red_flags_hit.length ? ' is-flagged' : ''}">
          <div class="mini-history-date">${S.fmtDateTime(v.started_at || v.created_at)} · ${S.text(S.flowLabel(v.case_type))}${v.summary && v.summary.red_flags_hit.length ? ' · red flag' : ''}</div>
          <div class="mini-history-text">${S.text((v.summary && v.summary.summary_text) || 'No summary text.')}</div>
        </div>`).join('')
      : '<div class="cell-sub">No completed visits yet.</div>';
    const withTranscript = detail.visits.find((v) => v.transcript && v.transcript.length);
    const transcript = withTranscript
      ? `<div class="mini-transcript">${withTranscript.transcript.map((t) => `<div class="mini-turn${t.role === 'agent' ? ' is-agent' : ''}"><span class="role">${t.role === 'agent' ? 'Sakhi' : 'ASHA'}</span>${S.text(t.en_text || t.indic_text || '')}</div>`).join('')}</div>
         <div class="cell-sub" style="margin-top:8px">From the call on ${S.fmtDateTime(withTranscript.started_at || withTranscript.created_at)}</div>`
      : '<div class="cell-sub">No call transcript stored yet.</div>';
    return `<div class="expand-inner">
      <div class="expand-top">
        <div class="expand-title">${S.text(detail.household.name)}</div>
        <a class="inline-link" href="/dashboard/household/${encodeURIComponent(detail.household.id)}" data-link>Open full household ${S.icon('arrow', 14)}</a>
      </div>
      <div class="expand-grid">
        <div class="expand-col">
          <h3>Memory · what was learned</h3>
          <div class="fact-list">${factRows}</div>
          <h3 style="margin-top:14px">Follow-ups due</h3>
          <div class="fact-list">${followRows}</div>
        </div>
        <div class="expand-col">
          <h3>Visit history</h3>
          <div class="mini-history">${history}</div>
        </div>
        <div class="expand-col">
          <h3>Call transcript${withTranscript ? ' · ' + S.fmtDate(withTranscript.started_at || withTranscript.created_at) : ''}</h3>
          ${transcript}
        </div>
      </div>
    </div>`;
  }

  function renderAll() {
    const d = state.households;
    const countEl = document.getElementById('sec-count');
    if (countEl) countEl.textContent = `${d.households.length} households · ${d.ashas.length} ASHAs`;
    setSection('sec-ashas', ashaCardsHtml(d.ashas));

    const q = state.search.trim().toLowerCase();
    const rows = d.households.filter((h) => {
      if (!q) return true;
      const hay = [h.name, h.address, h.worker_name, h.worker_phone, h.phone, S.flowLabel(h.case_type)].join(' ').toLowerCase();
      return hay.includes(q);
    });
    const noteEl = document.getElementById('sec-table-note');
    if (noteEl) noteEl.textContent = q ? `${rows.length} of ${d.households.length} shown` : 'Click a row for memory and transcripts';

    if (!rows.length) {
      const tableEl = document.getElementById('sec-table');
      const html = `<div class="panel"><div class="empty">
        <span class="empty-icon" aria-hidden="true">${S.icon(q ? 'search' : 'home', 18)}</span>
        <div>
          <div class="empty-title">${q ? 'No household matches this search' : 'No households on file yet'}</div>
          <div class="empty-text">${q ? 'Try a different name, village, phone number or ASHA worker.' : 'Households appear here after the first call or when they are added to the backend.'}</div>
        </div>
      </div></div>`;
      const same = sectionCache['sec-table'] === html;
      if (!same) { sectionCache['sec-table'] = html; tableEl.innerHTML = html; }
      return;
    }

    const body = rows.map((h) => {
      const open = state.expanded.has(h.id);
      const followUps = h.pending_follow_ups || [];
      const followHtml = followUps.length
        ? followUps.map((f) => {
            const over = f.due_state === 'overdue';
            const label = over ? S.followUpDateLabel(f, d.today) : S.fmtDate(f.due_date);
            return `<div class="followup-mini"><span class="${over ? 'dot-red' : 'dot-black'}" aria-hidden="true"></span><span>${S.esc(label)}${over ? '' : ' · due'}</span></div>`;
          }).join('')
        : '<span class="cell-sub">None due</span>';
      const flagCount = h.red_flag_visit_count || 0;
      return `<tr class="data-row${open ? ' is-open' : ''}" data-row-id="${S.esc(h.id)}">
        <td class="household-cell">
          <div class="household-name">${S.text(h.name)}</div>
          <div class="cell-sub">${S.text(h.address || '')}</div>
          ${h.phone ? `<div class="cell-sub mono">${S.text(h.phone)}</div>` : ''}
        </td>
        <td>
          <div style="font-weight:600">${S.text(h.worker_name || 'ASHA not recorded')}</div>
          <div class="cell-sub mono">${S.text(h.worker_phone || '')}</div>
        </td>
        <td><span class="pill pill-muted">${S.esc(S.flowLabel(h.case_type))}</span></td>
        <td class="num-cell">${h.visit_count}</td>
        <td class="followup-cell">${followHtml}</td>
        <td>
          <div class="cell-sub" style="margin-top:0">${h.last_visit ? S.fmtDateTime(h.last_visit.started_at || h.last_visit.created_at) : 'No visits yet'}</div>
        </td>
        <td>${flagCount ? `<span class="pill pill-red">${flagCount} red flag${flagCount === 1 ? '' : 's'}</span>` : '<span class="cell-sub" style="margin-top:0">None</span>'}</td>
        <td class="memory-cell"><div class="memory-snippet">${S.text((h.memory && h.memory.last_summary) || 'No summary recorded.')}</div></td>
        <td><button class="expand-btn" type="button" data-expand="${S.esc(h.id)}" aria-expanded="${open ? 'true' : 'false'}" aria-label="${open ? 'Hide' : 'Show'} record for ${S.esc(S.clean(h.name))}">${S.icon('chevron', 17)}</button></td>
      </tr>${open ? `<tr class="expand-row"><td colspan="9">${expandDetailHtml(state.expandDetails.get(h.id))}</td></tr>` : ''}`;
    }).join('');

    const html = `<div class="panel"><div class="table-wrap">
      <table class="data-table" id="household-table" aria-label="All households">
        <thead>
          <tr>
            <th scope="col">Household</th>
            <th scope="col">ASHA worker</th>
            <th scope="col">Flow</th>
            <th scope="col">Visits</th>
            <th scope="col">Follow-ups due</th>
            <th scope="col">Last visit</th>
            <th scope="col">Red flags</th>
            <th scope="col">Household memory</th>
            <th scope="col"><span class="sr-only">History and transcripts</span></th>
          </tr>
        </thead>
        <tbody>${body}</tbody>
      </table>
    </div></div>`;
    const tableEl = document.getElementById('sec-table');
    if (sectionCache['sec-table'] === html) return;
    const active = document.activeElement;
    const focusExpand = active && active.getAttribute && active.getAttribute('data-expand');
    sectionCache['sec-table'] = html;
    tableEl.innerHTML = html;
    tableEl.classList.remove('swap-in-soft');
    void tableEl.offsetWidth;
    tableEl.classList.add('swap-in-soft');
    if (focusExpand) {
      const btn = tableEl.querySelector(`[data-expand="${CSS.escape(focusExpand)}"]`);
      if (btn) btn.focus();
    }
  }

  // ---------- Household detail ----------
  function renderHousehold() {
    const d = state.household;
    if (!d || !d.household) return;
    const h = d.household;
    let visits = d.visits || [];
    let selected = visits.find((v) => v.id === state.selectedVisitId);
    if (!selected) {
      selected = visits[0] || null;
      state.selectedVisitId = selected ? selected.id : null;
    }

    setSection('sec-head', `
      <a class="back-link" href="/dashboard/all" data-link>${S.icon('back', 16)} All households</a>
      <div class="detail-head">
        <div>
          <div class="eyebrow">Household record · ${S.esc(S.flowLabel(h.case_type))}</div>
          <h1 class="detail-title">${S.text(h.name)}</h1>
          <div class="detail-meta">
            ${h.address ? `<span>${S.icon('home', 14)} ${S.text(h.address)}</span>` : ''}
            ${h.phone ? `<span class="mono">${S.icon('phone', 14)} ${S.text(h.phone)}</span>` : ''}
            ${d.workers.length ? `<span><strong>ASHA:</strong> ${d.workers.map((w) => S.text(w.worker_name || 'ASHA not recorded')).join(', ')}</span>` : ''}
            ${h.worker_phone ? `<span class="mono">${S.text(h.worker_phone)}</span>` : ''}
          </div>
        </div>
        <div class="visit-count-box" aria-label="${d.visit_count} visits recorded">
          <span class="num">${d.visit_count}</span>
          <span class="lbl">visit${d.visit_count === 1 ? '' : 's'} recorded</span>
        </div>
      </div>`);

    // Red flag banner for the selected visit
    if (selected && selected.summary && selected.summary.red_flags_hit.length) {
      const labels = selected.summary.red_flag_labels || ruleLabels(selected.summary.red_flags_hit);
      setSection('sec-alert', `<div class="flag-banner on-red" role="alert" style="margin-bottom:20px">
        <span aria-hidden="true">${S.icon('alert', 24)}</span>
        <div>
          <div class="flag-title">Red flag${labels.length > 1 ? 's' : ''}: refer to PHC ${labels.some((l) => /160|100|urgent/i.test(typeof l === 'string' ? l : '')) ? 'now' : 'today'}</div>
          <div class="flag-meta">${labels.map((l) => S.esc(typeof l === 'string' ? l : l.label)).join(' · ')}</div>
          <div class="flag-meta">${selected.summary.disposition === 'referred_phc' ? 'Recorded disposition: referred to PHC.' : 'Check the summary and confirm the referral with the ASHA worker.'} Help the family arrange transport on 108 or 102 if needed. No medicine or dose.</div>
        </div>
      </div>`);
    } else {
      setSection('sec-alert', '');
    }

    if (visits.length) {
      setSection('sec-tabs', `<div class="visit-tabs" role="tablist" aria-label="Visits for this household">
        ${visits.map((v) => `<button class="visit-tab${v.id === selected.id ? ' is-active' : ''}" type="button" role="tab" aria-selected="${v.id === selected.id ? 'true' : 'false'}" data-visit="${v.id}">
          ${v.summary && v.summary.red_flags_hit.length ? '<span class="flag-dot" aria-hidden="true"></span>' : ''}
          ${S.fmtDateTime(v.started_at || v.created_at)}
        </button>`).join('')}
      </div>`);
    } else {
      setSection('sec-tabs', '');
    }

    if (!selected) {
      setSection('sec-visit', `<section class="card"><div class="empty">
        <span class="empty-icon" aria-hidden="true">${S.icon('phone', 18)}</span>
        <div>
          <div class="empty-title">No completed visits for this household yet</div>
          <div class="empty-text">The first call that ends for this household appears here within seconds, with its summary and transcript.</div>
        </div>
      </div></section>`);
    } else {
      const sum = selected.summary;
      const flags = sum ? sum.red_flags_hit : [];
      const statusPill = !sum
        ? '<span class="pill pill-outline-red">No summary</span>'
        : sum.status === 'final'
          ? '<span class="pill pill-green">Summary ready</span>'
          : '<span class="pill pill-red">Summary pending</span>';
      const actions = (sum && sum.actions_advised ? String(sum.actions_advised).split(/;|\n/).map((s) => s.trim()).filter(Boolean) : []);
      const observations = sum && sum.observations ? Object.entries(sum.observations) : [];
      const obsHtml = observations.length
        ? observations.map(([k, v]) => `<div class="obs-item${S.obsIsAlert(k, v) ? ' is-alert' : ''}">
            <span class="k">${S.esc(S.obsLabel(k))}</span>
            <span class="v${S.obsIsAlert(k, v) ? ' is-alert' : ''}">${S.esc(S.obsValue(k, v))}${S.obsIsAlert(k, v) ? ' · danger sign' : ''}</span>
          </div>`).join('')
        : '<div class="transcript-empty">No structured observations were stored for this call.</div>';
      const turns = selected.transcript || [];
      const transcriptHtml = turns.length
        ? `<div class="transcript">${turns.map((t) => {
            const role = t.role === 'agent' ? 'Sakhi' : t.role === 'user' ? 'ASHA' : (t.role || 'speaker');
            return `<div class="turn${t.role === 'agent' ? ' is-agent' : ''}">
              <span class="turn-role">${S.esc(role)}</span>
              <div>
                <div class="turn-text">${S.text(t.en_text || t.indic_text || '')}</div>
                ${t.indic_text && t.indic_text !== t.en_text ? `<div class="turn-indic">${S.esc(S.clean(t.indic_text))}</div>` : ''}
              </div>
            </div>`;
          }).join('')}</div>`
        : '<div class="transcript-empty">No transcript was stored for this call.</div>';

      setSection('sec-visit', `
        <section class="card" aria-label="Structured summary">
          <div class="card-head">
            <h2 class="card-title">${S.icon('file', 19)} Structured summary</h2>
            ${statusPill}
          </div>
          <div class="card-body">
            <div class="summary-meta">
              <span><strong>Call:</strong> ${S.fmtDateTime(selected.started_at || selected.created_at)}</span>
              ${selected.duration_seconds ? `<span><strong>Length:</strong> ${S.fmtDuration(selected.duration_seconds)}</span>` : ''}
              ${sum && sum.member_name ? `<span><strong>Member:</strong> ${S.text(sum.member_name)}</span>` : ''}
              ${sum ? `<span><strong>Disposition:</strong> ${S.esc(S.dispositionLabel(sum.disposition))}</span>` : ''}
              ${sum && sum.follow_up_date ? `<span><strong>Follow-up:</strong> ${S.fmtDate(sum.follow_up_date)}</span>` : ''}
            </div>
            ${sum && sum.summary_text
              ? `<p class="summary-text">${S.text(sum.summary_text)}</p>`
              : `<p class="summary-text is-pending">No summary text was extracted for this call.</p>`}
            ${sum && sum.status === 'pending'
              ? `<div class="pending-note"><strong>Summary pending.</strong> Extraction issue: ${S.esc(S.pendingReason(sum.pending_reason) || 'not specified')}. The call record and transcript are kept.</div>`
              : ''}
            ${actions.length ? `<ul class="actions-list">${actions.map((a) => `<li>${S.text(a)}</li>`).join('')}</ul>` : ''}
            ${flags.length ? `<div class="subhead" style="margin-top:16px">Red flags hit</div><div class="alert-flags">${flags.map((id) => `<span class="pill pill-red">${S.icon('alert', 13)} ${S.esc(ruleLabels([id])[0])}</span>`).join('')}</div>` : ''}
          </div>
        </section>
        <section class="card" aria-label="What was learned">
          <div class="card-head">
            <h2 class="card-title">${S.icon('check', 19)} What was learned</h2>
            <span class="panel-note">${observations.length} field${observations.length === 1 ? '' : 's'} recorded</span>
          </div>
          <div class="card-body"><div class="obs-grid">${obsHtml}</div></div>
        </section>
        <section class="card" aria-label="Sakhi call transcript">
          <div class="card-head">
            <h2 class="card-title">${S.icon('chat', 19)} Sakhi call transcript</h2>
            <span class="panel-note">${turns.length} turn${turns.length === 1 ? '' : 's'}</span>
          </div>
          <div class="card-body">${transcriptHtml}</div>
        </section>`);
    }

    // Who visited
    setSection('sec-workers', `<section class="card side-card" aria-label="Who visited">
      <div class="card-head"><h2 class="card-title">${S.icon('user', 17)} Who visited</h2></div>
      <div class="card-body">
        ${d.workers.length ? d.workers.map((w) => `<div class="worker-row">
          <span class="avatar" aria-hidden="true">${S.esc(S.initials(w.worker_name || 'ASHA'))}</span>
          <div style="min-width:0">
            <div class="worker-name">${S.text(w.worker_name || 'ASHA not recorded')}</div>
            <div class="worker-meta mono">${S.text(w.worker_phone || '')}</div>
            <div class="worker-meta">${w.visit_count} visit${w.visit_count === 1 ? '' : 's'} recorded</div>
          </div>
        </div>`).join('') : '<div class="cell-sub">No ASHA worker recorded yet.</div>'}
      </div>
    </section>`);

    // Members
    setSection('sec-members', d.members.length ? `<section class="card side-card" aria-label="Household members">
      <div class="card-head"><h2 class="card-title">${S.icon('home', 17)} Household members</h2></div>
      <div class="card-body">
        ${d.members.map((m) => `<div class="worker-row">
          <span class="avatar" aria-hidden="true">${S.esc(S.initials(m.name))}</span>
          <div style="min-width:0">
            <div class="worker-name">${S.text(m.name)}</div>
            <div class="worker-meta">${[m.relation, m.age_years ? m.age_years + ' years' : null, m.is_pregnant ? 'pregnant' : null].filter(Boolean).map((x) => S.esc(x)).join(' · ')}</div>
            ${m.notes ? `<div class="worker-meta">${S.text(m.notes)}</div>` : ''}
          </div>
        </div>`).join('')}
      </div>
    </section>` : '');

    // Follow-ups
    const fus = d.follow_ups || [];
    setSection('sec-followups', `<section class="card side-card" aria-label="Follow-ups">
      <div class="card-head"><h2 class="card-title">${S.icon('clock', 17)} Follow-ups</h2><span class="count-badge${fus.some((f) => f.status === 'pending' && f.due_state === 'overdue') ? ' is-red' : ''}">${fus.filter((f) => f.status === 'pending').length}</span></div>
      <div class="card-body">
        ${fus.length ? fus.map((f) => {
          const pending = f.status === 'pending';
          const over = pending && f.due_state === 'overdue';
          return `<div class="side-followup${over ? ' is-overdue' : ''}">
            <div class="reason">${S.text(f.reason || 'Follow-up visit')}<div class="worker-meta">${pending ? (over ? 'Overdue' : 'Due today') + ' · ' : 'Done · '}${S.fmtDate(f.due_date)}</div></div>
            ${pending ? `<span class="pill ${over ? 'pill-red' : 'pill-outline-red'}">${over ? 'Overdue' : 'Due'}</span>` : '<span class="pill pill-green">Done</span>'}
          </div>`;
        }).join('') : '<div class="cell-sub">No follow-ups recorded for this household.</div>'}
      </div>
    </section>`);

    // History & memory
    const facts = d.memory.learned_facts || [];
    const allFlags = d.memory.all_red_flags || [];
    const historyHtml = visits.length
      ? `<div class="timeline">${visits.map((v) => {
          const sum = v.summary;
          const isFlag = sum && sum.red_flags_hit.length;
          return `<div class="timeline-item${isFlag ? ' is-flagged' : ''}">
            <div class="timeline-date">${S.fmtDateTime(v.started_at || v.created_at)} · ${S.text(S.flowLabel(v.case_type))}</div>
            <div class="timeline-title">${sum ? S.esc(S.dispositionLabel(sum.disposition)) : 'No summary'}</div>
            <div class="timeline-text">${S.text((sum && sum.summary_text) || 'No summary text stored.')}</div>
            ${isFlag ? `<div class="timeline-text is-red">${S.text(ruleLabels(sum.red_flags_hit).join(' · '))}</div>` : ''}
            ${sum && sum.follow_up_date ? `<div class="timeline-text">Follow-up: ${S.fmtDate(sum.follow_up_date)}</div>` : ''}
          </div>`;
        }).join('')}</div>`
      : '<div class="cell-sub">No completed visits yet.</div>';
    const factsHtml = facts.length
      ? `<div class="fact-list">${facts.map((f) => `<div class="fact-row"><span class="k">${S.esc(S.obsLabel(f.key))}<div class="worker-meta">${S.fmtDate(f.date)}</div></span><span class="v${S.obsIsAlert(f.key, f.value) ? ' is-alert' : ''}">${S.esc(S.obsValue(f.key, f.value))}</span></div>`).join('')}</div>`
      : '<div class="cell-sub">No facts learned yet.</div>';
    const flagsHtml = allFlags.length
      ? `<div class="fact-list">${allFlags.map((f) => `<div class="fact-row"><span class="k">${S.fmtDate(f.date)}</span><span class="v is-alert">${S.esc(f.label)}</span></div>`).join('')}</div>`
      : '<div class="cell-sub">No red flags recorded for this household.</div>';
    setSection('sec-history', `<section class="card side-card" aria-label="Household history and memory">
      <div class="card-head"><h2 class="card-title">${S.icon('all', 17)} History & memory</h2></div>
      <div class="card-body">
        <div class="subhead">All-time facts learned</div>
        ${factsHtml}
        <div class="subhead">Red flags on record</div>
        ${flagsHtml}
        <div class="subhead">Visit timeline</div>
        ${historyHtml}
      </div>
    </section>`);
  }

  // ---------- Render dispatch ----------
  function routeDomKey(route) {
    return route.name === 'household' ? 'household|' + route.id : route.name;
  }

  function renderCurrent(route) {
    const content = document.getElementById('content');
    if (!content) return;
    const domKey = routeDomKey(route);
    if (state.error && !hasData(route)) {
      const errHtml = errorStateHtml(state.error);
      if (contentMode !== 'error' || renderedRouteKey !== domKey) {
        contentMode = 'error';
        renderedRouteKey = domKey;
        content.innerHTML = errHtml;
        errorCache = '';
        setErrorSlot('');
      } else if (sectionCache['error-state'] !== errHtml) {
        sectionCache['error-state'] = errHtml;
        content.innerHTML = errHtml;
      }
      return;
    }
    if (state.loading && !hasData(route)) {
      if (contentMode !== 'loading' || renderedRouteKey !== domKey) {
        contentMode = 'loading';
        renderedRouteKey = domKey;
        content.innerHTML = loadingHtml();
      }
      return;
    }
    if (contentMode !== 'data' || renderedRouteKey !== domKey) {
      contentMode = 'data';
      renderedRouteKey = domKey;
      sectionCache = {};
      buildShell(route);
    }
    if (state.error) setErrorSlot(errorBannerHtml(state.error, state.lastUpdated));
    else setErrorSlot('');

    if (route.name === 'overview') renderOverview();
    else if (route.name === 'all') renderAll();
    else renderHousehold();
  }

  function updateLive() {
    const down = Boolean(state.error);
    livePill.classList.toggle('is-down', down);
    liveLabel.textContent = down ? 'Backend down' : 'Live';
    const stamp = state.lastUpdated ? S.fmtTime(state.lastUpdated) : '';
    const next = down ? (state.lastUpdated ? '· last data ' + stamp : '· retrying') : (stamp ? '· updated ' + stamp : '');
    if (liveTime.textContent !== next) {
      liveTime.textContent = next;
      liveTime.classList.remove('swap-in-soft');
      void liveTime.offsetWidth;
      liveTime.classList.add('swap-in-soft');
    }
    livePill.title = down
      ? 'Cannot reach the Sakhi backend. Retrying automatically.'
      : `Live. Polling the dashboard API every ${POLL_MS / 1000} seconds.`;
  }

  // ---------- Data loading ----------
  async function ensureMeta() {
    if (!state.meta) {
      const meta = await apiGet('/api/meta');
      state.meta = meta;
    }
  }

  async function loadOverview() {
    await ensureMeta();
    const [visits, followUps, households] = await Promise.all([
      apiGet('/api/visits?date=today'),
      apiGet('/api/follow-ups'),
      apiGet('/api/households'),
    ]);
    state.overview = {
      today: visits.date || followUps.today || S.todayFromServer(),
      visits: visits.visits || [],
      followUps: followUps.follow_ups || [],
      households: households.households || [],
      ashas: households.ashas || [],
    };
  }

  async function loadAll() {
    await ensureMeta();
    const households = await apiGet('/api/households');
    state.households = households;
    const ids = Array.from(state.expanded);
    if (ids.length) {
      const results = await Promise.all(ids.map(async (id) => {
        try {
          return { id, data: await apiGet('/api/households/' + encodeURIComponent(id)) };
        } catch (e) {
          return { id, error: describeError(e) };
        }
      }));
      for (const r of results) state.expandDetails.set(r.id, r.error ? { error: r.error } : r.data);
    }
  }

  async function loadHousehold(id) {
    await ensureMeta();
    const data = await apiGet('/api/households/' + encodeURIComponent(id));
    if (state.householdId === id) state.household = data;
  }

  async function tick(manual) {
    if (state.inFlight) {
      state.pendingTick = true;
      return;
    }
    state.inFlight = true;
    const route = parseRoute();
    const startPath = location.pathname;
    let changedRoute = false;
    try {
      if (route.name === 'overview') await loadOverview();
      else if (route.name === 'all') await loadAll();
      else await loadHousehold(route.id);
      if (location.pathname !== startPath) {
        // The user moved to another page while this request was in flight.
        changedRoute = true;
      } else {
        state.error = null;
        state.loading = false;
        state.lastUpdated = new Date();
        updateLive();
        renderCurrent(route);
      }
    } catch (err) {
      if (location.pathname !== startPath) {
        changedRoute = true;
      } else {
        state.error = err;
        state.loading = false;
        updateLive();
        renderCurrent(parseRoute());
      }
    } finally {
      state.inFlight = false;
      if (manual && state.error && !changedRoute) {
        // A manual retry that failed should still re-render the error state.
        renderCurrent(parseRoute());
      }
      if (changedRoute || state.pendingTick) {
        state.pendingTick = false;
        tick();
      }
    }
  }

  // ---------- Events ----------
  document.addEventListener('click', (event) => {
    const link = event.target.closest('a[data-link]');
    if (link && link.origin === location.origin) {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
      event.preventDefault();
      if (link.pathname !== location.pathname) navigate(link.pathname + link.search);
      return;
    }
    const logout = event.target.closest('[data-logout]');
    if (logout) {
      localStorage.removeItem('sakhi.supervisor');
      location.assign('/login');
      return;
    }
    const retry = event.target.closest('[data-retry]');
    if (retry) {
      tick(true);
      return;
    }
    const visitTab = event.target.closest('[data-visit]');
    if (visitTab) {
      const id = Number(visitTab.getAttribute('data-visit'));
      if (state.selectedVisitId !== id) {
        state.selectedVisitId = id;
        sectionCache = {};
        renderCurrent(parseRoute());
      }
      return;
    }
    const expandBtn = event.target.closest('[data-expand]');
    if (expandBtn) {
      toggleExpand(expandBtn.getAttribute('data-expand'));
      return;
    }
    const row = event.target.closest('#household-table tr[data-row-id]');
    if (row) {
      toggleExpand(row.getAttribute('data-row-id'));
    }
  });

  function toggleExpand(id) {
    if (!id) return;
    if (state.expanded.has(id)) {
      state.expanded.delete(id);
      renderAll();
    } else {
      state.expanded.add(id);
      renderAll();
      apiGet('/api/households/' + encodeURIComponent(id))
        .then((data) => {
          state.expandDetails.set(id, data);
          if (state.expanded.has(id) && state.households) renderAll();
        })
        .catch((e) => {
          state.expandDetails.set(id, { error: describeError(e) });
          if (state.households) renderAll();
        });
    }
  }

  document.addEventListener('input', (event) => {
    if (event.target && event.target.id === 'household-search') {
      state.search = event.target.value;
      if (state.households) renderAll();
    }
  });

  window.addEventListener('popstate', () => {
    syncRoute(true);
    tick();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') tick();
  });

  const collapseBtn = document.getElementById('collapse-btn');
  const storedCollapse = localStorage.getItem('sakhi.sidebar.collapsed') === '1';
  if (storedCollapse) {
    shell.classList.add('is-collapsed');
    collapseBtn.setAttribute('aria-pressed', 'true');
    collapseBtn.setAttribute('aria-label', 'Expand sidebar');
  }
  collapseBtn.addEventListener('click', () => {
    const collapsed = shell.classList.toggle('is-collapsed');
    localStorage.setItem('sakhi.sidebar.collapsed', collapsed ? '1' : '0');
    collapseBtn.setAttribute('aria-pressed', collapsed ? 'true' : 'false');
    collapseBtn.setAttribute('aria-label', collapsed ? 'Expand sidebar' : 'Collapse sidebar');
  });

  // ---------- Boot ----------
  hydrateIcons(document);
  view.innerHTML = '<div id="error-slot"></div><div id="content"></div>';
  updateLive();
  syncRoute(true);
  tick();
  setInterval(() => {
    if (document.visibilityState === 'visible') tick();
  }, POLL_MS);
})();
