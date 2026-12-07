/*
 * Story Viewers — richieste HTTP verso instagram.com.
 * Usa la sessione gia' attiva del browser (credentials: 'include').
 * Cookie e token vengono letti al momento della richiesta: mai salvati, mai stampati.
 */
(function (SI) {
  'use strict';

  const C = SI.config;

  class IgError extends Error {
    constructor(message, status = 0) {
      super(message);
      this.name = 'IgError';
      this.status = status;
    }
  }

  function abortError() {
    return new DOMException('Operazione annullata', 'AbortError');
  }

  function sleep(ms, signal) {
    return new Promise((resolve, reject) => {
      if (signal && signal.aborted) { reject(abortError()); return; }
      const t = setTimeout(resolve, ms);
      if (signal) {
        signal.addEventListener('abort', () => { clearTimeout(t); reject(abortError()); }, { once: true });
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

  // token che Instagram inserisce negli script della pagina, es. "DTSGInitialData", "LSD"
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

  /**
   * Esegue una richiesta e restituisce il JSON.
   * Su limite di richieste ritenta con backoff esponenziale (onWait avvisa l'interfaccia).
   * @param {string} path percorso relativo a https://www.instagram.com
   * @param {{method?: string, form?: Object, headers?: Object, signal?: AbortSignal,
   *          onWait?: (seconds: number, attempt: number, max: number) => void}} [opts]
   */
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
      } catch { /* sessionStorage non disponibile */ }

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
        throw new IgError('Non riesco a raggiungere Instagram. Controlla la connessione.');
      }

      let json = null;
      try { json = JSON.parse(text.replace(/^\s*for\s*\(;;\);/, '')); } catch { /* non JSON */ }

      if (isRateLimited(res.status, json)) {
        if (attempt >= C.maxRetries) {
          throw new IgError('Instagram chiede di rallentare. Riprova tra qualche minuto.', 429);
        }
        const wait = Math.round(C.backoffBaseMs * 2 ** attempt * (0.8 + Math.random() * 0.4));
        if (onWait) onWait(Math.round(wait / 1000), attempt + 1, C.maxRetries);
        await sleep(wait, signal);
        continue;
      }
      if (json && json.require_login) {
        throw new IgError('Sessione scaduta: rifai l\'accesso a Instagram e riprova.', res.status);
      }
      if (!res.ok || !json || json.status === 'fail') {
        const detail = json && typeof json.message === 'string' && json.message ? `: ${json.message}` : '';
        throw new IgError(`Instagram ha risposto con un errore (HTTP ${res.status}${detail}).`, res.status);
      }
      if (Array.isArray(json.errors) && json.errors.length) {
        const m = String((json.errors[0] && json.errors[0].message) || '').slice(0, 200);
        throw new IgError(`Instagram ha rifiutato la richiesta${m ? `: ${m}` : ''}. Ricarica la pagina e riprova.`, res.status);
      }
      return json;
    }
  }

  SI.http = { IgError, sleep, randomPause, readCookie, pageToken, jazoest, igFetch };
})(globalThis.StoryInsights = globalThis.StoryInsights || {});
