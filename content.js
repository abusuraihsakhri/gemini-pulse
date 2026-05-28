/**
 * Gemini Pulse — Content Script
 * 
 * Two modes of operation based on URL:
 * 1. Iframe Scraper: Extracts exact usage % from /usage
 * 2. Main UI: Injects the tracker into the chat input
 */

const browserAPI = typeof browser !== 'undefined' ? browser : chrome;

// ==========================================
// MODE 1: IFRAME SCRAPER (/usage)
// ==========================================
if (window.location.pathname === '/usage') {
  
  // Hide UI so it doesn't cause scrollbars in parent
  document.documentElement.style.display = 'none';

  let lastSentData = '';

  const observer = new MutationObserver(() => {
    const text = document.body.innerText || "";
    if (!text) return;

    // Smart Scraper: Look for any digits followed by %
    const pctMatches = text.match(/(\d+)%/g);
    const percentages = pctMatches ? pctMatches.map(m => parseInt(m)) : [];
    
    // Look for reset timers
    const resetMatches = text.match(/resets in [a-z0-9 ]+/gi);
    const resets = resetMatches ? resetMatches.map(m => m.replace(/resets in /i, '').trim()) : [];

    if (percentages.length > 0) {
      const data = {
        type: 'EXACT_USAGE_DATA',
        sessionPct: percentages[0] || 0,
        weeklyPct: percentages.length > 1 ? percentages[1] : (percentages[0] || 0),
        sessionTimer: resets[0] || '--',
        weeklyTimer: resets.length > 1 ? resets[1] : (resets[0] || '--')
      };

      const dataStr = JSON.stringify(data);
      if (dataStr !== lastSentData) {
        lastSentData = dataStr;
        // Broadcast the exact data up to the main chat window!
        window.parent.postMessage(data, 'https://gemini.google.com');
      }
    }
  });

  const startObserver = () => {
    if (document.body) {
      observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    } else {
      setTimeout(startObserver, 100);
    }
  };
  startObserver();

} 
// ==========================================
// MODE 2: MAIN CHAT UI (/ or /chat/*)
// ==========================================
else {
  
  let exactData = {
    sessionPct: 0,
    weeklyPct: 0,
    sessionTimer: '--',
    weeklyTimer: '--',
    tokens: 0
  };

  function init() {
    injectBridge();
    createHiddenIframe();
    startDOMObserver();
    
    // Listen for messages from BOTH bridge.js and the hidden iframe!
    window.addEventListener('message', (event) => {
      // Security + targeting check
      if (event.origin !== 'https://gemini.google.com') return;
      if (!event.data || !event.data.type) return;

      if (event.data.type === 'GEMINI_PULSE_BRIDGE') {
        handleBridgeMessage(event.data);
      } else if (event.data.type === 'EXACT_USAGE_DATA') {
        // We received OFFICIAL data from the iframe!
        exactData.sessionPct = event.data.sessionPct;
        exactData.weeklyPct = event.data.weeklyPct;
        exactData.sessionTimer = event.data.sessionTimer;
        exactData.weeklyTimer = event.data.weeklyTimer;
        updateUI();
      }
    });
  }

  function createHiddenIframe() {
    if (document.getElementById('gemini-pulse-hidden-frame')) return;
    const iframe = document.createElement('iframe');
    iframe.id = 'gemini-pulse-hidden-frame';
    iframe.src = 'https://gemini.google.com/usage';
    document.body.appendChild(iframe);
  }

  function reloadIframe() {
    const iframe = document.getElementById('gemini-pulse-hidden-frame');
    if (iframe) iframe.src = 'https://gemini.google.com/usage';
  }

  function injectBridge() {
    const script = document.createElement('script');
    script.src = browserAPI.runtime.getURL('bridge.js');
    script.onload = () => script.remove();
    (document.head || document.documentElement).appendChild(script);
  }

  let lastRequestTime = 0;
  function handleBridgeMessage(data) {
    const { action } = data;
    if (action === 'REQUEST_SENT') lastRequestTime = Date.now();
    
    if (action === 'CHAT_RESPONSE') {
      if (Date.now() - lastRequestTime < 60000) {
        lastRequestTime = 0;
        // User successfully sent a message. Wait 2 seconds for Google's backend
        // to register the token usage, then reload our hidden iframe to scrape the fresh stats!
        setTimeout(reloadIframe, 2000);
      }
    }
  }

  let lastTextLength = 0;
  let uiElements = {};

  function startDOMObserver() {
    const observer = new MutationObserver(() => {
      estimateTokens();
      ensureUIInjected();
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  function estimateTokens() {
    const chatContainers = document.querySelectorAll('message-content, .message-content, [data-message-author]');
    let totalTextLength = 0;
    chatContainers.forEach(el => { totalTextLength += el.textContent.length; });
    
    if (Math.abs(totalTextLength - lastTextLength) > 10) {
      lastTextLength = totalTextLength;
      exactData.tokens = Math.ceil(totalTextLength / 4);
      updateUI();
    }
  }

  function ensureUIInjected() {
    if (document.getElementById('gemini-pulse-inline')) return;
    
    // Robust detection of input area
    let inputWrapper = document.querySelector('rich-textarea')?.closest('div') || 
                       document.querySelector('.chat-input-container') ||
                       document.querySelector('[role="textbox"]')?.closest('div') ||
                       document.querySelector('textarea')?.closest('div');
                       
    const bar = document.createElement('div');
    bar.id = 'gemini-pulse-inline';
    
    bar.innerHTML = \`
      <div class="gp-inline-metric">
        <span class="gp-inline-label">Session: <span id="gp-session-pct">0%</span></span>
        <div class="gp-inline-bar-wrap">
          <div class="gp-inline-fill gp-fill-green" id="gp-session-fill" style="width: 0%"></div>
        </div>
      </div>
      
      <div class="gp-inline-metric">
        <span class="gp-inline-label">Weekly: <span id="gp-weekly-pct">0%</span></span>
        <div class="gp-inline-bar-wrap">
          <div class="gp-inline-fill gp-fill-green" id="gp-weekly-fill" style="width: 0%"></div>
        </div>
      </div>
      
      <div class="gp-inline-stats">
        <div class="gp-inline-stat">
          <span class="gp-inline-stat-val" id="gp-token-count">0</span> tkns
        </div>
        <div class="gp-inline-stat" style="margin-left: 8px;">
          <span class="gp-inline-stat-val" id="gp-session-timer">--</span>
        </div>
      </div>
    \`;

    if (inputWrapper && inputWrapper.parentNode) {
      inputWrapper.parentNode.insertBefore(bar, inputWrapper.nextSibling);
    } else {
      // Fallback
      bar.style.position = 'fixed';
      bar.style.bottom = '100px';
      bar.style.left = '50%';
      bar.style.transform = 'translateX(-50%)';
      bar.style.zIndex = '9999';
      bar.style.background = 'var(--gemini-sys-color-surface, #1e1e1e)';
      bar.style.padding = '8px 16px';
      bar.style.borderRadius = '12px';
      bar.style.boxShadow = '0 4px 12px rgba(0,0,0,0.2)';
      document.body.appendChild(bar);
    }

    uiElements = {
      bar,
      sessionPct: document.getElementById('gp-session-pct'),
      sessionFill: document.getElementById('gp-session-fill'),
      weeklyPct: document.getElementById('gp-weekly-pct'),
      weeklyFill: document.getElementById('gp-weekly-fill'),
      tokenCount: document.getElementById('gp-token-count'),
      sessionTimer: document.getElementById('gp-session-timer')
    };

    updateUI();
  }

  function updateUI() {
    if (!uiElements.bar) return;

    // Save to storage for Popup & Background badge
    browserAPI.storage.local.set({ geminiPulseData: exactData });

    if (uiElements.sessionPct) uiElements.sessionPct.textContent = \`\${exactData.sessionPct}%\`;
    if (uiElements.weeklyPct) uiElements.weeklyPct.textContent = \`\${exactData.weeklyPct}%\`;
    
    let tokenDisplay = exactData.tokens;
    if (exactData.tokens > 1000) tokenDisplay = (exactData.tokens / 1000).toFixed(1) + 'k';
    if (uiElements.tokenCount) uiElements.tokenCount.textContent = tokenDisplay;
    
    if (uiElements.sessionTimer) uiElements.sessionTimer.textContent = exactData.sessionTimer ? \`resets in \${exactData.sessionTimer}\` : '--';

    if (uiElements.sessionFill) uiElements.sessionFill.style.width = \`\${exactData.sessionPct}%\`;
    if (uiElements.weeklyFill) uiElements.weeklyFill.style.width = \`\${exactData.weeklyPct}%\`;

    const applyColor = (el, pct) => {
      if(!el) return;
      el.className = 'gp-inline-fill';
      if (pct < 50) el.classList.add('gp-fill-green');
      else if (pct < 80) el.classList.add('gp-fill-amber');
      else el.classList.add('gp-fill-red');
    };
    
    applyColor(uiElements.sessionFill, exactData.sessionPct);
    applyColor(uiElements.weeklyFill, exactData.weeklyPct);
  }

  init();
}
