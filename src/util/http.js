// Requests to instagram.com, using the browser's existing session.
// Cookies and tokens are read when needed and never stored or logged.
(function (SI) {
  'use strict';

  const C = SI.config;
  const t = SI.t;

  class IgError extends Error {
    constructor(message, status = 0) {
      super(message);
      this.name = 'IgError';
      this.status = status;
    }
  }

  function abortError() {
    return new DOMException('Aborted', 'AbortError');
  }

  function sleep(ms, signal) {
    return new Promise((resolve, reject) => {
      if (signal && signal.aborted) { reject(abortError()); return; }
      const timer = setTimeout(resolve, ms);
      if (signal) {
        signal.addEventListener('abort', () => { clearTimeout(timer); reject(abortError()); }, { once: true });
      }
    });
  }

  function randomPause(signal) {
    return sleep(C.pauseMinMs + Math.random() * (C.pauseMaxMs - C.pauseMinMs), signal);
  }

  function readCookie(name) {
    const m = document.cookie.match(new RegExp('(?:^|;\\s*)' + name + '=([^;]*)'));
    if (!m) return null;
    try { return decodeURIComponent(m[1]); } catch { return m[1]; }
  }

  // tokens Instagram embeds in the page scripts, e.g. "DTSGInitialData", "LSD"
  function pageToken(name) {
    const re = new RegExp(`"${name}",\\[\\],\\{"token":"([^"]+)"`);
    for (const s of document.scripts) {
      const m = (s.textContent || '').match(re);
      if (m) return m[1];
    }
    return null;
  }

  function jazoest(s) {
    let n = 0;
    for (let i = 0; i < s.length; i++) n += s.charCodeAt(i);
    return '2' + n;
  }

  function isRateLimited(status, json) {
    const msg = json && typeof json.message === 'string' ? json.message : '';
    return status === 429 ||
      /please wait|wait a few minutes|attendi qualche minuto|aspetta qualche minuto|troppe richieste|too many requests/i.test(msg) ||
      !!(json && json.spam === true);
  }

  // Runs a request and returns the parsed JSON. When rate limited it retries with
  // exponential backoff and reports each wait through onWait(seconds, attempt, max).
  async function igFetch(path, { method = 'GET', form = null, headers = {}, signal, onWait } = {}) {
    const url = new URL(path, location.origin).toString();

    for (let attempt = 0; ; attempt++) {
      const h = {
        'X-IG-App-ID': C.appId,
        'X-ASBD-ID': C.asbdId,
        'X-Requested-With': 'XMLHttpRequest',
        Accept: '*/*',
        ...headers,
      };
      const csrf = readCookie('csrftoken');
      if (csrf) h['X-CSRFToken'] = csrf;
      try {
        const claim = sessionStorage.getItem('www-claim-v2');
        if (claim) h['X-IG-WWW-Claim'] = claim;
      } catch { /* no sessionStorage */ }

      const init = { method, credentials: 'include', headers: h, signal };
      if (form) {
        init.body = new URLSearchParams(form).toString();
        h['Content-Type'] = 'application/x-www-form-urlencoded';
      }

      let res;
      let text;
      try {
        res = await fetch(url, init);
        text = await res.text();
      } catch (e) {
        if (e && e.name === 'AbortError') throw e;
        throw new IgError(t('netError'));
      }

      let json = null;
      try { json = JSON.parse(text.replace(/^\s*for\s*\(;;\);/, '')); } catch { /* not JSON */ }

      if (isRateLimited(res.status, json)) {
        if (attempt >= C.maxRetries) {
          throw new IgError(t('rateLimited'), 429);
        }
        const wait = Math.round(C.backoffBaseMs * 2 ** attempt * (0.8 + Math.random() * 0.4));
        if (onWait) onWait(Math.round(wait / 1000), attempt + 1, C.maxRetries);
        await sleep(wait, signal);
        continue;
      }
      if (json && json.require_login) {
        throw new IgError(t('sessionExpired'), res.status);
      }
      if (!res.ok || !json || json.status === 'fail') {
        const detail = json && typeof json.message === 'string' && json.message ? `: ${json.message}` : '';
        throw new IgError(t('httpError', { status: res.status, detail }), res.status);
      }
      if (Array.isArray(json.errors) && json.errors.length) {
        const m = String((json.errors[0] && json.errors[0].message) || '').slice(0, 200);
        throw new IgError(t('rejected', { detail: m ? `: ${m}` : '' }), res.status);
      }
      return json;
    }
  }

  SI.http = { IgError, sleep, randomPause, readCookie, pageToken, jazoest, igFetch };
})(globalThis.StoryInsights = globalThis.StoryInsights || {});
