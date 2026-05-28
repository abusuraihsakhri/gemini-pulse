/**
 * Gemini Pulse — Background Service Worker
 */

const browserAPI = typeof browser !== 'undefined' ? browser : chrome;
const STORAGE_KEY = 'geminiPulseData';

browserAPI.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes[STORAGE_KEY]) {
    updateBadge(changes[STORAGE_KEY].newValue);
  }
});

function updateBadge(state) {
  if (!state) return;
  
  const pct = state.sessionPct || 0;
  
  if (pct >= 80) {
    browserAPI.action.setBadgeBackgroundColor({ color: '#f87171' }); // Red
    browserAPI.action.setBadgeText({ text: '!' });
  } else if (pct > 0) {
    browserAPI.action.setBadgeBackgroundColor({ color: '#8ab4f8' }); // Blue
    browserAPI.action.setBadgeText({ text: pct.toString() + '%' });
  } else {
    browserAPI.action.setBadgeText({ text: '' });
  }
}

// Initial update
browserAPI.storage.local.get([STORAGE_KEY], (result) => {
  updateBadge(result[STORAGE_KEY]);
});
