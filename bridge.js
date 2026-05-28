/**
 * Gemini Pulse — Bridge Script (Injected into page context)
 *
 * This script runs in the PAGE's JavaScript world (not the extension's
 * isolated world) so it can intercept window.fetch and read responses
 * from Gemini's batchexecute RPC calls.
 *
 * Communication: page → content script via window.postMessage
 *
 * SECURITY:
 *  - Read-only: never modifies requests or responses
 *  - Never blocks or delays the host page
 *  - All errors are silently caught to avoid breaking Gemini
 *  - No data sent to external servers
 */
(function () {
  'use strict';

  const MSG_TYPE = 'GEMINI_PULSE_BRIDGE';

  /* ── Guard: only inject once ─────────────────────────────── */
  if (window.__geminiPulseBridgeActive) return;
  window.__geminiPulseBridgeActive = true;

  /* ── Helpers ─────────────────────────────────────────────── */

  /**
   * Post a message to the content script.
   * @param {string} action
   * @param {Object} payload
   */
  function post(action, payload) {
    try {
      window.postMessage(
        { type: MSG_TYPE, action, ...payload },
        window.location.origin
      );
    } catch (_) {
      /* never throw into the host page */
    }
  }

  /**
   * Try to extract the model name from raw batchexecute text.
   * Gemini responses often embed the model identifier as a string
   * like "models/gemini-2.5-pro" or "gemini-2.5-flash-thinking".
   */
  function extractModel(text) {
    const patterns = [
      /models\/gemini[^"'\s,\])}]*/i,
      /gemini[-_][\d.]+[-_]?(?:pro|flash|ultra|thinking|nano|exp)[^"'\s,\])}]*/i,
      /gemini[-_](?:pro|flash|ultra|thinking|nano|exp)[^"'\s,\])}]*/i,
    ];
    for (const re of patterns) {
      const m = text.match(re);
      if (m) return m[0];
    }
    return null;
  }

  /**
   * Detect whether a batchexecute response is a chat/streaming
   * reply (as opposed to a metadata or UI-config call).
   */
  function isChatResponse(text) {
    // Chat responses are typically large and contain markdown-like content
    // or have streaming event markers
    if (text.length < 200) return false;

    // Gemini chat replies often contain these markers
    const chatMarkers = [
      '"wrb.fr"',           // Bard/Gemini RPC wrapper
      'streamGenerateContent', // Streaming call identifier
    ];
    return chatMarkers.some((m) => text.includes(m));
  }

  /**
   * Try to detect the "send message" request in fetch arguments.
   */
  function isUserSendRequest(url, init) {
    if (!url.includes('batchexecute')) return false;
    if (init?.method?.toUpperCase() !== 'POST') return false;
    return true;
  }

  /* ── Fetch Interception ──────────────────────────────────── */
  const _fetch = window.fetch;

  window.fetch = async function (...args) {
    const [input, init] = args;
    const url = typeof input === 'string'
      ? input
      : input?.url || '';

    // Only care about batchexecute calls to Gemini
    if (!url.includes('batchexecute')) {
      return _fetch.apply(this, args);
    }

    // Signal that a request was made (potential user message)
    if (isUserSendRequest(url, init)) {
      post('REQUEST_SENT', { url, timestamp: Date.now() });
    }

    let response;
    try {
      response = await _fetch.apply(this, args);
    } catch (err) {
      throw err; // never swallow network errors
    }

    // Clone so we can read without consuming the stream
    try {
      const clone = response.clone();
      // Read in background — don't block the page
      clone.text().then((raw) => {
        try {
          processResponse(raw, url);
        } catch (_) { /* silent */ }
      }).catch(() => { /* silent */ });
    } catch (_) { /* silent */ }

    return response;
  };

  /* ── XHR Interception (fallback for non-fetch calls) ───── */
  const _xhrOpen = XMLHttpRequest.prototype.open;
  const _xhrSend = XMLHttpRequest.prototype.send;

  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this._pulseUrl = url;
    this._pulseMethod = method;
    return _xhrOpen.apply(this, [method, url, ...rest]);
  };

  XMLHttpRequest.prototype.send = function (...args) {
    if (this._pulseUrl && this._pulseUrl.includes('batchexecute')) {
      this.addEventListener('load', function () {
        try {
          processResponse(this.responseText, this._pulseUrl);
        } catch (_) { /* silent */ }
      });
    }
    return _xhrSend.apply(this, args);
  };

  /* ── Response Processing ─────────────────────────────────── */
  function processResponse(rawText, url) {
    if (!rawText || rawText.length < 50) return;

    // Strip Gemini's anti-XSSI prefix: )]}'\n
    const text = rawText.replace(/^\)\]\}'\n?/, '');

    const payload = {
      url,
      timestamp: Date.now(),
      responseSize: rawText.length,
    };

    // Try to detect model
    const model = extractModel(text);
    if (model) {
      payload.model = model;
      post('MODEL_DETECTED', { model });
    }

    // Check if this is a chat response
    if (isChatResponse(rawText)) {
      payload.model = model || undefined;
      post('CHAT_RESPONSE', payload);
    }

    // Try to extract any usage / rate-limit related data
    // Gemini occasionally includes limit warnings in responses
    try {
      // Look for numeric arrays that might be usage fractions
      // Pattern: small decimal numbers between 0 and 1
      const fractionPattern = /\[(?:null,)*?(0\.\d{2,6}),(?:null,)*?(0\.\d{2,6})/g;
      let match;
      const candidates = [];
      while ((match = fractionPattern.exec(text)) !== null) {
        const a = parseFloat(match[1]);
        const b = parseFloat(match[2]);
        if (a >= 0 && a <= 1 && b >= 0 && b <= 1) {
          candidates.push({ a, b });
        }
      }
      if (candidates.length > 0) {
        post('POSSIBLE_USAGE_DATA', { candidates });
      }
    } catch (_) { /* silent */ }

    // Detect rate limit / quota warning messages
    try {
      const limitPhrases = [
        'usage limit',
        'rate limit',
        'quota exceeded',
        'too many requests',
        'try again later',
        'temporarily unavailable',
        'limit reached',
        'capacity',
      ];
      const lower = text.toLowerCase();
      for (const phrase of limitPhrases) {
        if (lower.includes(phrase)) {
          post('LIMIT_WARNING', { phrase, timestamp: Date.now() });
          break;
        }
      }
    } catch (_) { /* silent */ }
  }

  /* ── Notify content script that bridge is ready ──────────── */
  post('BRIDGE_READY', { timestamp: Date.now() });
})();
