/**
 * Gemini Pulse — Popup Controller
 *
 * Reads exact usage data from extension storage (provided by content.js scraper),
 * drives the SVG gauge rings and stats cards.
 */

'use strict';

const browserAPI = typeof browser !== 'undefined' ? browser : chrome;

const RING_CIRCUMFERENCE = 2 * Math.PI * 52; // SVG r=52 ≈ 326.73
const SETTINGS_URL = 'https://gemini.google.com/usage';

const els = {
  sessionFill:    document.getElementById('gauge-session-fill'),
  sessionPct:     document.getElementById('gauge-session-pct'),
  weeklyFill:     document.getElementById('gauge-weekly-fill'),
  weeklyPct:      document.getElementById('gauge-weekly-pct'),
  statMessages:   document.getElementById('stat-messages'),
  statTokens:     document.getElementById('stat-tokens'),
  statModel:      document.getElementById('stat-model'),
  statSessionRst: document.getElementById('stat-session-reset'),
  statWeeklyRst:  document.getElementById('stat-weekly-reset'),
  btnUsage:       document.getElementById('btn-official-usage'),
};

function formatTokens(n) {
  if (typeof n !== 'number' || n === 0) return '\u2014';
  if (n >= 1000) return (n / 1000).toFixed(1) + 'k';
  return String(n);
}

function colourTier(pct) {
  if (pct >= 80) return 'red';
  if (pct >= 50) return 'amber';
  return 'green';
}

function setGauge(fillEl, pctEl, pct) {
  var clamped = Math.min(Math.max(pct || 0, 0), 100);
  var offset  = RING_CIRCUMFERENCE - (clamped / 100) * RING_CIRCUMFERENCE;
  fillEl.setAttribute('stroke-dashoffset', String(offset));

  var tier = colourTier(clamped);
  fillEl.classList.remove('gauge__fill--green', 'gauge__fill--amber', 'gauge__fill--red');
  fillEl.classList.add('gauge__fill--' + tier);

  pctEl.textContent = Math.round(clamped) + '%';
}

function render() {
  browserAPI.storage.local.get('geminiPulseData', function (result) {
    var data = (result && result.geminiPulseData) || {
      sessionPct: 0,
      weeklyPct: 0,
      sessionTimer: '--',
      weeklyTimer: '--',
      tokens: 0,
      currentModel: 'Gemini'
    };

    setGauge(els.sessionFill, els.sessionPct, data.sessionPct);
    setGauge(els.weeklyFill,  els.weeklyPct,  data.weeklyPct);

    // Messages stat is removed/simplified since we don't have exact counts, just %
    els.statMessages.textContent = 'Exact %';

    els.statTokens.textContent = formatTokens(data.tokens);
    els.statModel.textContent = data.currentModel || 'Gemini';

    els.statSessionRst.textContent = data.sessionTimer || '--';
    els.statWeeklyRst.textContent  = data.weeklyTimer || '--';
  });
}

els.btnUsage.addEventListener('click', function () {
  browserAPI.tabs.create({ url: SETTINGS_URL });
});

document.addEventListener('DOMContentLoaded', function () {
  render();
  setInterval(render, 1000); // refresh in case data changes
});
