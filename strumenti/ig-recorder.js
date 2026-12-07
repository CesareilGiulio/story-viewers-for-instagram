/*
 * Story Viewers — Registratore endpoint (Fase 1)
 * ------------------------------------------------------------------
 * Da incollare nella console di DevTools su https://www.instagram.com/
 *
 * Fasi 1-5: osserva (senza inviare richieste proprie) le chiamate API che
 * Instagram fa mentre usi il sito. Fase 6: prova da sola, in sola lettura,
 * gli endpoint candidati di storie, archivio e visualizzatori.
 * Tutto viene ANONIMIZZATO nel momento della cattura e finisce in un report
 * JSON da passare a Claude.
 *
 * Nel report NON finiscono mai:
 *  - cookie, token CSRF, fb_dtsg, lsd, jazoest e simili   -> <REDATTO> / <COOKIE:nome>
 *  - username                                              -> <utente_N> (coerenti)
 *  - nomi, biografie, didascalie, testi                    -> <testo N car.>
 *  - URL (foto profilo, media)                             -> <URL host>
 *  - identificativi numerici                               -> <ID_N·cifre> (coerenti), il tuo e' <MIO_ID>
 * I dati grezzi non vengono conservati: in memoria resta solo la versione anonima.
 * Nulla esce dal browser finche' non premi "Scarica report" o "Copia".
 */
(() => {
  'use strict';

  if (window.__igrec) {
    window.__igrec.show();
    console.info('[registratore] gia\' attivo: pannello riaperto.');
    return;
  }

  // ------------------------------------------------------------------
  // Configurazione
  // ------------------------------------------------------------------
  const VERSION = '1.2.0';
  const MAX_ARRAY_ITEMS = 2;       // elementi di esempio tenuti per ogni lista
  const MAX_DEPTH = 14;
  const MAX_STRING = 80;
  const MAX_SAMPLES_PER_STEP = 2;  // esempi per endpoint e per fase (pagina 1 e 2)
  const MAX_SAMPLES_TOTAL = 6;
  const MAX_ENDPOINTS = 250;

  const STEPS = [
    { id: 'profilo', label: 'Profilo',
      hint: 'Clicca "Profilo" nella barra laterale di Instagram e aspetta che la pagina carichi. Se sei gia\' sul profilo, vai prima su Home e poi torna su Profilo.' },
    { id: 'storie', label: 'Storie',
      hint: 'Sul tuo profilo clicca la tua foto (quella con l\'anello colorato) per aprire la tua storia attiva. Se hai piu\' storie, passa alla seconda.' },
    { id: 'visualizzatori', label: 'Visualizzatori',
      hint: 'Con la tua storia aperta clicca sul contatore delle visualizzazioni ("Visualizzata da", in basso) e scorri la lista fino in fondo.' },
    { id: 'follower', label: 'Follower',
      hint: 'Chiudi la storia (Esc). Sul tuo profilo clicca "follower" e scorri la lista finche\' carica nuovi nomi almeno 2-3 volte.' },
    { id: 'seguiti', label: 'Seguiti',
      hint: 'Chiudi la lista. Clicca "seguiti" e scorri finche\' carica nuovi nomi almeno 2-3 volte. Poi premi "Scarica report".' },
    { id: 'sonda', label: 'Sonda automatica',
      hint: 'Sonda in corso: lo script prova da solo gli endpoint di storie, archivio e visualizzatori (8-12 richieste con pause di 1,5-3 s, circa 40 secondi). Aspetta il messaggio "Sonda finita", poi premi "Scarica report".' },
  ];

  const INTERESTING_PATH = /^\/(api\/v1\/|graphql(\/|$)|api\/graphql(\/|$))/;
  const NOISE_PATH = /(logging|\/ajax\/|falco|\/bz\/?$)/i;

  // chiavi il cui valore viene sempre cancellato
  // (i parametri __a, __user, __comet_req, __d, dpr... restano visibili: non sono segreti e servono a capire cosa e' obbligatorio)
  const BLOCK_KEY = /^(fb_dtsg|fb_dtsg_ag|lsd|jazoest|cookie|set-cookie|authorization|__dyn|__csr|__hs|__hsi|__s|__hsdp|__hblp|__sjsp)$|password|session|csrf|token|claim|nonce/i;
  // chiavi il cui valore serve intatto per ricostruire le chiamate
  const KEEP_KEY = /^(doc_id|query_hash|query_id|fb_api_req_friendly_name|fb_api_caller_class|app_id|server_timestamps|count|first|last|search_surface|include_reel|fetch_mutual|surface)$/i;
  // header di cui teniamo il valore (gli altri: <REDATTO>)
  const SAFE_HEADERS = new Set(['x-ig-app-id', 'x-asbd-id', 'x-requested-with', 'x-fb-friendly-name',
    'x-instagram-ajax', 'x-bloks-version-id', 'x-root-field-name', 'content-type', 'accept',
    'x-ig-max-touch-points', 'x-fb-request-analytics-tags']);
  // testi personali
  const TEXT_KEY = /(full_name|^name$|biograph|^bio$|^text$|caption|title|context|description|email|phone|address|city|zip)/i;
  // chiavi che contengono identificativi numerici
  const ID_KEY = /^(id|pk|fbid)$|(_id|_pk|_fbid|fbid_v2|strong_id__)$/i;
  // chiavi utili a capire la paginazione
  const PAG_KEY = /(cursor|max_id|min_id|has_next|has_more|has_previous|more_available|page_info|big_list|^next_|page_size|^count$|_count$|^total|paging|end_of)/i;
  // parole usate nei segnaposto: non vanno trattate come username
  const PLACEHOLDER_WORDS = /^(testo|utente|cursore|redatto|url|cookie|mio_id|len|car|inizio|elementi|totale|nessun|corpo|binario|risposta)$/i;

  // ------------------------------------------------------------------
  // Stato (solo dati gia' anonimizzati, piu' le mappe di sostituzione)
  // ------------------------------------------------------------------
  let currentStep = null;
  const endpoints = new Map();
  const capturedPaths = new Set();
  const perfSeen = new Map();
  const stepCounts = { libero: 0 };
  STEPS.forEach((s) => { stepCounts[s.id] = 0; });
  let appIdSeen = null;
  let asbdSeen = null;
  const probeLog = [];
  let probing = false;

  const idMap = new Map(); let idSeq = 0;
  const userMap = new Map(); let userSeq = 0;
  const knownNames = new Set();
  let SECRETS = [];

  function readCookie(name) {
    const m = document.cookie.match(new RegExp('(?:^|;\\s*)' + name + '=([^;]*)'));
    if (!m) return null;
    try { return decodeURIComponent(m[1]); } catch { return m[1]; }
  }
  const ownId = readCookie('ds_user_id');
  if (ownId) idMap.set(ownId, '<MIO_ID>');

  // valori dei cookie leggibili: servono solo per cancellarli se compaiono nei dati
  function currentSecrets() {
    const out = [];
    for (const part of document.cookie.split(';')) {
      const i = part.indexOf('=');
      if (i < 0) continue;
      const n = part.slice(0, i).trim();
      const v = part.slice(i + 1).trim();
      if (n === 'ds_user_id' || !v || v.length < 8) continue;
      out.push([n, v]);
      try { const d = decodeURIComponent(v); if (d !== v) out.push([n, d]); } catch { /* ignora */ }
    }
    return out;
  }

  // ------------------------------------------------------------------
  // Anonimizzazione
  // ------------------------------------------------------------------
  function anonId(m) {
    m = String(m);
    if (!idMap.has(m)) idMap.set(m, `<ID_${++idSeq}·${m.length}>`);
    return idMap.get(m);
  }
  function anonUser(u) {
    u = String(u);
    if (!userMap.has(u)) userMap.set(u, `<utente_${++userSeq}>`);
    return userMap.get(u);
  }
  function stripSecrets(s) {
    for (const [n, v] of SECRETS) if (s.includes(v)) s = s.split(v).join(`<COOKIE:${n}>`);
    return s;
  }
  function scrub(s) {
    return stripSecrets(String(s)).replace(/\d{6,}/g, anonId);
  }

  function ss(key, s) {
    const k = String(key || '');
    if (BLOCK_KEY.test(k) && !/(page|cursor)/i.test(k)) return '<REDATTO>';
    if (KEEP_KEY.test(k)) return stripSecrets(s);
    if (/^(username|.*_username)$/i.test(k)) return anonUser(s);
    if (TEXT_KEY.test(k)) return s ? `<testo ${s.length} car.>` : '';
    const t = s.trim();
    if ((t.startsWith('{') || t.startsWith('[')) && t.length < 50000) {
      try { return { '<stringa JSON>': sv(k, JSON.parse(t), 1) }; } catch { /* non e' JSON */ }
    }
    if (/^https?:\/\//i.test(t)) {
      try { return `<URL ${new URL(t).host}>`; } catch { return '<URL>'; }
    }
    if (PAG_KEY.test(k) && s.length > 12) {
      return `<cursore len=${s.length} inizio="${scrub(s.slice(0, 12))}…">`;
    }
    let r = scrub(s);
    if (r.length > MAX_STRING) r = r.slice(0, MAX_STRING) + `…(len ${s.length})`;
    return r;
  }

  function sv(key, v, depth = 0) {
    if (v === null || v === undefined || typeof v === 'boolean') return v;
    if (typeof v === 'number') {
      if (!KEEP_KEY.test(String(key)) && ID_KEY.test(String(key)) && Number.isInteger(v) && v >= 1e5) return anonId(String(v));
      return v;
    }
    if (typeof v === 'string') return ss(key, v);
    if (Array.isArray(v)) {
      const out = v.slice(0, MAX_ARRAY_ITEMS).map((x) => sv(key, x, depth + 1));
      if (v.length > MAX_ARRAY_ITEMS) out.push(`…(+${v.length - MAX_ARRAY_ITEMS} elementi, totale ${v.length})`);
      return out;
    }
    if (typeof v === 'object') {
      if (depth > MAX_DEPTH) return '…(troppo profondo)';
      const o = {};
      for (const [k, x] of Object.entries(v)) o[scrub(k)] = sv(k, x, depth + 1);
      return o;
    }
    return `<${typeof v}>`;
  }

  function sanitizeParams(params) {
    const o = {};
    for (const [k, v] of params.entries()) o[k] = typeof v === 'string' ? ss(k, v) : '<file>';
    return o;
  }

  function sanitizeBody(body) {
    if (body == null) return null;
    if (typeof body === 'string') {
      const t = body.trim();
      if (t.startsWith('{') || t.startsWith('[')) { try { return sv('', JSON.parse(t)); } catch { /* no */ } }
      if (t.includes('=')) return sanitizeParams(new URLSearchParams(t));
      return `<corpo testo ${t.length} car.>`;
    }
    if (typeof URLSearchParams !== 'undefined' && body instanceof URLSearchParams) return sanitizeParams(body);
    if (typeof FormData !== 'undefined' && body instanceof FormData) return sanitizeParams(body);
    if (typeof Blob !== 'undefined' && body instanceof Blob) return `<Blob ${body.size} byte>`;
    if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) return '<binario>';
    return `<corpo ${Object.prototype.toString.call(body)}>`;
  }

  function sanitizeHeaders(h) {
    const o = {};
    for (const [k, v] of Object.entries(h || {})) {
      const kl = k.toLowerCase();
      o[kl] = SAFE_HEADERS.has(kl) ? String(v) : '<REDATTO>';
    }
    return o;
  }

  function parseResponse(text) {
    if (text == null) return { note: '<nessun corpo>' };
    const t = String(text).replace(/^\s*for\s*\(;;\);/, '');
    try { return { json: JSON.parse(t) }; } catch { /* prova multi-JSON */ }
    const lines = t.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length > 1) {
      try { return { json: Object.fromEntries(lines.map((l, i) => [`parte_${i + 1}`, JSON.parse(l)])) }; } catch { /* no */ }
    }
    return { note: `<risposta non JSON, ${t.length} caratteri>` };
  }

  // raccoglie username e nomi visti (servono per il controllo finale anti-fuga)
  function collectNames(v, depth = 0) {
    if (depth > 24 || !v || typeof v !== 'object') return;
    if (Array.isArray(v)) { for (const x of v) collectNames(x, depth + 1); return; }
    for (const [k, x] of Object.entries(v)) {
      if (typeof x === 'string') {
        if (/^(username|.*_username)$/i.test(k) && x.length >= 3 && userMap.size < 20000) anonUser(x);
        else if (/full_name/i.test(k) && x.trim().length >= 5 && knownNames.size < 20000) knownNames.add(x.trim());
      } else collectNames(x, depth + 1);
    }
  }

  // struttura: campi di paginazione e liste trovate nella risposta
  function summarize(obj) {
    const pagination = {};
    const arrays = [];
    (function walk(v, path, depth) {
      if (depth > 18 || v === null || typeof v !== 'object') return;
      if (Array.isArray(v)) {
        const first = v.find((x) => x && typeof x === 'object' && !Array.isArray(x));
        if (v.length && first && arrays.length < 40) {
          arrays.push({ percorso: path || '(radice)', lunghezza: v.length, chiaviElemento: Object.keys(first).slice(0, 60).map(scrub) });
        }
        if (first) walk(first, `${path}[0]`, depth + 1);
        return;
      }
      for (const [k, x] of Object.entries(v)) {
        const p = path ? `${path}.${scrub(k)}` : scrub(k);
        if (PAG_KEY.test(k) && Object.keys(pagination).length < 60) pagination[p] = sv(k, x, 1);
        walk(x, p, depth + 1);
      }
    })(obj, '', 0);
    return { paginazione: pagination, liste: arrays };
  }

  function classify(u, friendly, summary) {
    const tags = new Set();
    const hay = `${u.pathname} ${friendly || ''}`.toLowerCase();
    if (/viewer|seen/.test(hay)) tags.add('visualizzatori?');
    if (/follower/.test(hay)) tags.add('follower?');
    if (/following/.test(hay)) tags.add('seguiti?');
    if (/reel|stor(y|ies)|highlight/.test(hay)) tags.add('storie?');
    if (/profile|user_?info|current_user/.test(hay)) tags.add('profilo?');
    for (const a of (summary ? summary.liste : [])) {
      const ks = `,${a.chiaviElemento.join(',')},`;
      if (/,(username|user|node),/.test(ks)) tags.add(`lista: ${a.percorso}`);
      if (/,taken_at,/.test(ks) && /,(media_type|expiring_at),/.test(ks)) tags.add(`media/storie: ${a.percorso}`);
    }
    return tags;
  }

  // ------------------------------------------------------------------
  // Registrazione
  // ------------------------------------------------------------------
  function normPath(u) { return u.host + u.pathname.replace(/\d{4,}/g, '{n}'); }

  function isInteresting(url) {
    try {
      const u = new URL(url, location.href);
      const hostOk = u.host === location.host || u.hostname === 'instagram.com' || u.hostname.endsWith('.instagram.com');
      return hostOk && INTERESTING_PATH.test(u.pathname) && !NOISE_PATH.test(u.pathname);
    } catch { return false; }
  }

  function record(meta, status, text) {
    try {
      SECRETS = currentSecrets();
      const u = new URL(meta.url, location.href);
      const step = meta.step || 'libero';
      if (!meta.probe) inspectRaw(meta, u);
      const headers = sanitizeHeaders(meta.headers);
      const query = sanitizeParams(u.searchParams);
      const body = sanitizeBody(meta.body);
      const bodyObj = body && typeof body === 'object' ? body : {};
      const friendly = headers['x-fb-friendly-name'] || bodyObj.fb_api_req_friendly_name || null;
      const docId = bodyObj.doc_id || query.doc_id || null;
      const queryHash = query.query_hash || bodyObj.query_hash || null;
      const method = String(meta.method || 'GET').toUpperCase();
      const sig = `${method} ${normPath(u)}` +
        (friendly ? ` · ${friendly}` : docId ? ` · doc_id ${docId}` : queryHash ? ` · query_hash ${queryHash}` : '');

      const parsed = parseResponse(text);
      const summary = parsed.json !== undefined && typeof parsed.json === 'object' ? summarize(parsed.json) : null;
      if (parsed.json !== undefined) collectNames(parsed.json);

      let ep = endpoints.get(sig);
      if (!ep) {
        if (endpoints.size >= MAX_ENDPOINTS) return;
        ep = { firma: sig, metodo: method, host: u.host, percorso: scrub(u.pathname), friendlyName: friendly,
          docId, queryHash, chiamatePerFase: {}, chiamate: 0, etichette: new Set(), esempi: [] };
        endpoints.set(sig, ep);
      }
      ep.chiamate++;
      ep.chiamatePerFase[step] = (ep.chiamatePerFase[step] || 0) + 1;
      classify(u, friendly, summary).forEach((t) => ep.etichette.add(t));

      const sameStep = ep.esempi.filter((s) => s.fase === step).length;
      if (sameStep < MAX_SAMPLES_PER_STEP && ep.esempi.length < MAX_SAMPLES_TOTAL) {
        ep.esempi.push({
          fase: step,
          stato: status,
          percorso: scrub(u.pathname),
          query,
          header: headers,
          corpo: body,
          chiaviPrincipali: parsed.json && typeof parsed.json === 'object' && !Array.isArray(parsed.json)
            ? Object.keys(parsed.json).slice(0, 60).map(scrub) : null,
          paginazione: summary ? summary.paginazione : null,
          liste: summary ? summary.liste : null,
          risposta: parsed.json !== undefined ? sv('', parsed.json) : parsed.note,
        });
      }

      capturedPaths.add(normPath(u));
      stepCounts[step] = (stepCounts[step] || 0) + 1;
      if (headers['x-ig-app-id']) appIdSeen = headers['x-ig-app-id'];
      if (headers['x-asbd-id']) asbdSeen = headers['x-asbd-id'];
      refresh();
    } catch (e) {
      console.warn('[registratore] errore interno ignorato:', e && e.message);
    }
  }

  // ---- hook XMLHttpRequest
  const XP = XMLHttpRequest.prototype;
  const origOpen = XP.open;
  const origSend = XP.send;
  const origSetHeader = XP.setRequestHeader;

  XP.open = function (method, url) {
    try { this.__igrecMeta = { method, url: String(url), headers: {} }; } catch { /* ignora */ }
    return origOpen.apply(this, arguments);
  };
  XP.setRequestHeader = function (name, value) {
    try { if (this.__igrecMeta) this.__igrecMeta.headers[name] = value; } catch { /* ignora */ }
    return origSetHeader.apply(this, arguments);
  };
  XP.send = function (body) {
    try {
      const meta = this.__igrecMeta;
      if (meta && isInteresting(meta.url)) {
        meta.body = body === undefined ? null : body;
        meta.step = currentStep;
        const xhr = this;
        xhr.addEventListener('loadend', () => {
          let text = null;
          try {
            if (xhr.responseType === '' || xhr.responseType === 'text') text = xhr.responseText;
            else if (xhr.responseType === 'json') text = JSON.stringify(xhr.response);
            else text = null;
          } catch { text = null; }
          record(meta, xhr.status, text);
        });
      }
    } catch { /* ignora */ }
    return origSend.apply(this, arguments);
  };

  // ---- hook fetch
  const origFetch = window.fetch;
  window.fetch = function (input, init) {
    let meta = null;
    try {
      const req = (typeof Request !== 'undefined' && input instanceof Request) ? input : null;
      const url = req ? req.url : String(input && input.href ? input.href : input);
      if (isInteresting(url)) {
        const headers = {};
        try {
          new Headers((init && init.headers) || (req && req.headers) || undefined).forEach((v, k) => { headers[k] = v; });
        } catch { /* ignora */ }
        const method = String((init && init.method) || (req && req.method) || 'GET').toUpperCase();
        const hasInitBody = !!init && init.body !== undefined && init.body !== null;
        meta = {
          url, method, headers, step: currentStep,
          probe: !!init && probeInits.has(init),
          body: hasInitBody ? init.body : null,
          bodyPromise: !hasInitBody && req && method !== 'GET' && method !== 'HEAD'
            ? req.clone().text().catch(() => null) : null,
        };
      }
    } catch { meta = null; }
    const p = origFetch.apply(window, arguments);
    if (meta) {
      p.then((res) => {
        res.clone().text()
          .then(async (t) => { if (meta.bodyPromise) meta.body = await meta.bodyPromise; record(meta, res.status, t); })
          .catch(() => { /* ignora */ });
      }).catch(() => { /* ignora */ });
    }
    return p;
  };

  // ---- diagnostica: richieste viste dal browser ma non intercettate
  let perfObs = null;
  try {
    perfObs = new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        if ((e.initiatorType === 'fetch' || e.initiatorType === 'xmlhttprequest') && isInteresting(e.name)) {
          const k = normPath(new URL(e.name));
          perfSeen.set(k, (perfSeen.get(k) || 0) + 1);
        }
      }
    });
    perfObs.observe({ type: 'resource', buffered: false });
  } catch { perfObs = null; }

  // ------------------------------------------------------------------
  // Report
  // ------------------------------------------------------------------
  function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

  function finalScrub(v, userRe, names) {
    if (typeof v === 'string') {
      if (/^<[^>]*>$/.test(v)) return v;
      let s = stripSecrets(v);
      if (userRe) s = s.replace(userRe, (m) => userMap.get(m) || userMap.get(m.toLowerCase()) || '<utente>');
      for (const n of names) if (s.includes(n)) s = s.split(n).join('<nome>');
      return s;
    }
    if (Array.isArray(v)) return v.map((x) => finalScrub(x, userRe, names));
    if (v && typeof v === 'object') {
      const o = {};
      for (const [k, x] of Object.entries(v)) o[k] = finalScrub(x, userRe, names);
      return o;
    }
    return v;
  }

  function buildReport() {
    SECRETS = currentSecrets();
    const users = [...userMap.keys()].filter((u) => u.length >= 5 && !PLACEHOLDER_WORDS.test(u));
    const userRe = users.length
      ? new RegExp(`(?<![\\w.])(${users.map(escapeRe).join('|')})(?![\\w.])`, 'gi')
      : null;
    const names = [...knownNames];
    const order = (ep) => {
      const idx = Object.keys(ep.chiamatePerFase).map((s) => STEPS.findIndex((x) => x.id === s)).filter((i) => i >= 0);
      return idx.length ? Math.min(...idx) : 99;
    };
    const eps = [...endpoints.values()]
      .sort((a, b) => order(a) - order(b) || b.chiamate - a.chiamate)
      .map((ep) => ({
        ...ep,
        etichette: [...ep.etichette],
        esempi: ep.esempi.map((s) => ({ ...s, risposta: finalScrub(s.risposta, userRe, names) })),
      }));
    const notCaptured = [...perfSeen.entries()]
      .filter(([k]) => !capturedPaths.has(k))
      .map(([k, n]) => ({ percorso: scrub(k), volte: n }));

    const report = {
      strumento: 'Story Viewers - registratore endpoint',
      versione: VERSION,
      creato: new Date().toISOString(),
      browser: navigator.userAgent,
      idUtenteDaCookieDisponibile: !!ownId,
      xIgAppIdVisto: appIdSeen,
      richiestePerFase: { ...stepCounts },
      legenda: {
        '<MIO_ID>': 'il tuo user id',
        '<ID_n·k>': 'identificativo numerico sostituito (k = numero di cifre); stesso n = stesso valore originale',
        '<utente_n>': 'username sostituito; stesso n = stesso utente',
        '<testo N car.>': 'testo personale rimosso (nome, bio, didascalia...)',
        '<REDATTO>': 'valore di sicurezza rimosso (token, csrf, fb_dtsg, ...)',
        '<COOKIE:nome>': 'valore di un cookie trovato nei dati e rimosso',
      },
      verificheToken: tokenReport(),
      sonda: probeLog,
      endpoint: eps,
      vistiMaNonIntercettati: notCaptured,
    };

    // ultimo controllo: nessun valore di cookie deve comparire nel testo finale
    let txt = JSON.stringify(report, null, 1);
    for (const [n, v] of SECRETS) if (txt.includes(v)) txt = txt.split(v).join(`<COOKIE:${n}>`);
    return txt;
  }

  function fileName() {
    const d = new Date();
    const p = (x) => String(x).padStart(2, '0');
    return `story-viewers-endpoint-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.json`;
  }

  function downloadReport() {
    const txt = buildReport();
    const url = URL.createObjectURL(new Blob([txt], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName();
    root.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    flash(`Report scaricato (${Math.round(txt.length / 1024)} KB): trascina il file nella chat con Claude.`);
  }

  async function copyReport() {
    const txt = buildReport();
    const kb = Math.round(txt.length / 1024);
    try {
      await navigator.clipboard.writeText(txt);
      flash(`Report copiato (${kb} KB): incollalo nella chat con Claude.`);
      return;
    } catch { /* prova il metodo classico */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = txt;
      Object.assign(ta.style, { position: 'fixed', left: '-9999px', top: '0' });
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      if (ok) { flash(`Report copiato (${kb} KB): incollalo nella chat con Claude.`); return; }
    } catch { /* ignora */ }
    flash('Copia non riuscita: uso "Scarica report".');
    downloadReport();
  }

  // ------------------------------------------------------------------
  // Token della pagina (fb_dtsg, lsd). Restano solo in memoria: nel report
  // finiscono soltanto esiti si'/no e lunghezze.
  // ------------------------------------------------------------------
  const probeInits = new WeakSet();
  const tokenChecks = {};
  let lastViewerPk = null;   // pk della storia di cui il sito ha chiesto i visualizzatori (solo in memoria)
  let lastSeenMedia = null;  // { pk, taken_at } dalla mutation "seen" del sito (solo in memoria)
  let tokenCache = null;
  let tokenCacheAt = 0;

  function jazoestOf(s) {
    let n = 0;
    for (let i = 0; i < s.length; i++) n += s.charCodeAt(i);
    return '2' + n;
  }

  function pageTokens() {
    if (tokenCache && Date.now() - tokenCacheAt < 15000) return tokenCache;
    const t = {};
    try {
      for (const s of document.scripts) {
        const x = s.textContent || '';
        if (!t.html_DTSGInitialData) { const m = x.match(/"DTSGInitialData",\[\],\{"token":"([^"]+)"/); if (m) t.html_DTSGInitialData = m[1]; }
        if (!t.html_dtsg) { const m = x.match(/"dtsg":\{"token":"([^"]+)"/); if (m) t.html_dtsg = m[1]; }
        if (!t.html_LSD) { const m = x.match(/"LSD",\[\],\{"token":"([^"]+)"/); if (m) t.html_LSD = m[1]; }
      }
    } catch { /* ignora */ }
    try {
      const req = window.require;
      if (typeof req === 'function') {
        try { const v = req('DTSGInitialData'); if (v && v.token) t.require_DTSGInitialData = v.token; } catch { /* ignora */ }
        try { const v = req('LSD'); if (v && v.token) t.require_LSD = v.token; } catch { /* ignora */ }
      }
    } catch { /* ignora */ }
    tokenCache = t;
    tokenCacheAt = Date.now();
    return t;
  }
  function bestDtsg() { const t = pageTokens(); return t.html_DTSGInitialData || t.html_dtsg || t.require_DTSGInitialData || null; }
  function bestLsd() { const t = pageTokens(); return t.html_LSD || t.require_LSD || null; }

  function compareToken(kind, value) {
    const out = { visto: true, lunghezza: value.length };
    for (const [src, v] of Object.entries(pageTokens())) {
      if ((kind === 'fb_dtsg' && /dtsg/i.test(src)) || (kind === 'lsd' && /LSD/.test(src))) out[`ugualeA_${src}`] = v === value;
    }
    return out;
  }

  // controlli sui dati grezzi delle richieste del sito (nulla di grezzo viene conservato)
  function inspectRaw(meta, u) {
    try {
      const mv = u.pathname.match(/\/api\/v1\/media\/(\d+)(?:_\d+)?\/list_reel_media_viewer\//);
      if (mv) lastViewerPk = mv[1];
      let p = null;
      if (typeof meta.body === 'string' && meta.body.includes('=')) p = new URLSearchParams(meta.body);
      else if (typeof URLSearchParams !== 'undefined' && meta.body instanceof URLSearchParams) p = meta.body;
      else if (typeof FormData !== 'undefined' && meta.body instanceof FormData) p = meta.body;
      if (!p) return;
      const dtsg = p.get('fb_dtsg');
      if (typeof dtsg === 'string' && dtsg) {
        tokenChecks.fb_dtsg = compareToken('fb_dtsg', dtsg);
        const j = p.get('jazoest');
        if (typeof j === 'string') tokenChecks.jazoest = { calcoloCorretto: j === jazoestOf(dtsg) };
      }
      const lsdHeader = Object.entries(meta.headers || {}).find(([k]) => k.toLowerCase() === 'x-fb-lsd');
      const lsd = p.get('lsd') || (lsdHeader && lsdHeader[1]);
      if (typeof lsd === 'string' && lsd) tokenChecks.lsd = compareToken('lsd', lsd);
      const vars = p.get('variables');
      if (typeof vars === 'string' && vars.includes('reelMediaId')) {
        const v = JSON.parse(vars);
        if (v.reelMediaId) lastSeenMedia = { pk: String(v.reelMediaId), taken_at: Number(v.reelMediaTakenAt) || 0 };
      }
    } catch { /* ignora */ }
  }

  function tokenReport() {
    const t = pageTokens();
    const trovati = {};
    for (const k of ['html_DTSGInitialData', 'html_dtsg', 'html_LSD', 'require_DTSGInitialData', 'require_LSD']) {
      trovati[k] = t[k] ? `si' (${t[k].length} car.)` : 'no';
    }
    return { trovatiNellaPagina: trovati, confrontoConLeRichiesteDelSito: { ...tokenChecks } };
  }

  // ------------------------------------------------------------------
  // Sonda automatica: prova gli endpoint candidati con ritmo prudente.
  // Le richieste passano dal fetch intercettato, quindi le risposte finiscono
  // nel report gia' anonimizzate, come quelle del sito.
  // ------------------------------------------------------------------
  const STORIES_DOC_ID = '39989351314045574'; // PolarisStoriesV3ReelPageStandaloneQuery, visto nel report del 2026-12-07
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const pause = () => sleep(1500 + Math.random() * 1500);
  class ProbeStop extends Error {}

  function igHeaders(extra) {
    const h = { 'X-IG-App-ID': appIdSeen || '936619743392459', 'X-Requested-With': 'XMLHttpRequest', Accept: '*/*' };
    const csrf = readCookie('csrftoken');
    if (csrf) h['X-CSRFToken'] = csrf;
    if (asbdSeen) h['X-ASBD-ID'] = asbdSeen;
    try { const c = sessionStorage.getItem('www-claim-v2'); if (c) h['X-IG-WWW-Claim'] = c; } catch { /* ignora */ }
    return Object.assign(h, extra || {});
  }

  // SOLO segnali espliciti di rallentamento: un errore 500 generico non ferma la sonda
  function isBlocked(status, json) {
    const msg = json && typeof json.message === 'string' ? json.message : '';
    return status === 429 ||
      /please wait|wait a few minutes|attendi qualche minuto|aspetta qualche minuto|troppe richieste|too many requests/i.test(msg) ||
      !!(json && (json.spam === true || json.require_login === true));
  }

  async function probeReq(name, path, opts = {}) {
    const method = opts.method || 'GET';
    const entry = {
      prova: name,
      metodo: method,
      percorso: scrub(path.split('?')[0]),
      parametriQuery: [...new URL(path, location.href).searchParams.keys()],
      parametriCorpo: opts.body ? [...new URLSearchParams(opts.body).keys()] : [],
    };
    probeLog.push(entry);
    flash(`Sonda: ${name}…`);
    const init = { method, credentials: 'include', headers: igHeaders(opts.headers) };
    if (opts.body) {
      init.body = opts.body;
      init.headers['Content-Type'] = 'application/x-www-form-urlencoded';
    }
    probeInits.add(init);
    let res;
    let json = null;
    try {
      res = await window.fetch(path, init);
      const text = await res.text();
      try { json = JSON.parse(text.replace(/^\s*for\s*\(;;\);/, '')); } catch { /* non JSON */ }
    } catch (e) {
      entry.errore = String(e && e.message).slice(0, 160);
      return { status: 0, json: null, entry };
    }
    SECRETS = currentSecrets();
    entry.stato = res.status;
    entry.json = json !== null;
    if (json && typeof json === 'object') {
      entry.chiavi = Object.keys(json).slice(0, 40).map(scrub);
      if (typeof json.status === 'string') entry.statusIg = json.status;
      if (typeof json.message === 'string') entry.messaggio = scrub(json.message).slice(0, 160);
      if (Array.isArray(json.errors)) entry.erroriGraphQL = json.errors.slice(0, 3).map((x) => scrub(String((x && x.message) || x)).slice(0, 160));
    }
    entry.ok = res.ok && !!json && json.status !== 'fail' && !json.errors;
    if (isBlocked(res.status, json)) {
      entry.bloccata = true;
      throw new ProbeStop();
    }
    return { status: res.status, json, entry };
  }

  function graphqlBody(dtsg, lsd, name, docId, variables) {
    return new URLSearchParams({
      fb_dtsg: dtsg,
      jazoest: jazoestOf(dtsg),
      lsd,
      fb_api_caller_class: 'RelayModern',
      fb_api_req_friendly_name: name,
      variables: JSON.stringify(variables),
      server_timestamps: 'true',
      doc_id: docId,
    }).toString();
  }

  function storiesGraphql(dtsg, lsd, reelId) {
    return {
      method: 'POST',
      headers: { 'X-FB-LSD': lsd, 'X-FB-Friendly-Name': 'PolarisStoriesV3ReelPageStandaloneQuery' },
      body: graphqlBody(dtsg, lsd, 'PolarisStoriesV3ReelPageStandaloneQuery', STORIES_DOC_ID, {
        reel_ids_arr: [reelId],
        __relay_internal__pv__PolarisCommunityNoteStoriesLabelEnabledrelayprovider: true,
      }),
    };
  }

  function findMedia(v, out, depth = 0) {
    if (!v || typeof v !== 'object' || depth > 14) return;
    if (Array.isArray(v)) { v.forEach((x) => findMedia(x, out, depth + 1)); return; }
    if (v.taken_at && (v.pk || v.id) && 'media_type' in v) {
      const pk = String(v.pk || String(v.id).split('_')[0]);
      if (!out.some((m) => m.pk === pk)) out.push({ pk, taken_at: Number(v.taken_at) });
    }
    for (const x of Object.values(v)) findMedia(x, out, depth + 1);
  }

  function findArchiveDays(v, out, depth = 0) {
    if (!v || typeof v !== 'object' || depth > 10) return;
    if (Array.isArray(v)) { v.forEach((x) => findArchiveDays(x, out, depth + 1)); return; }
    for (const x of Object.values(v)) {
      if (typeof x === 'string' && /^archiveDay:/.test(x)) { if (!out.includes(x)) out.push(x); }
      else findArchiveDays(x, out, depth + 1);
    }
  }

  function collectInto(r, into) {
    const found = [];
    findMedia(r.json, found);
    r.entry.mediaTrovati = found.length;
    found.forEach((m) => { if (!into.some((x) => x.pk === m.pk)) into.push(m); });
  }

  // prova le varianti dalla meno esigente alla piu' esigente, si ferma alla prima che funziona
  async function probeViewers(label, m, dtsg, riep, testPage2) {
    const base = `/api/v1/media/${m.pk}/list_reel_media_viewer/`;
    const variants = [
      ['GET senza token', {}],
      ['POST senza fb_dtsg', { method: 'POST', body: 'include_blacklist_sample=true' }],
    ];
    if (dtsg) {
      variants.push(['POST con fb_dtsg', {
        method: 'POST',
        body: new URLSearchParams({ include_blacklist_sample: 'true', fb_dtsg: dtsg, jazoest: jazoestOf(dtsg) }).toString(),
      }]);
    }
    let working = null;
    for (let i = 0; i < variants.length && !working; i++) {
      const [vname, opts] = variants[i];
      if (i) await pause();
      const r = await probeReq(`visualizzatori ${label}: ${vname}`, base, opts);
      const ok = !!(r.json && Array.isArray(r.json.users));
      r.entry.utentiRicevuti = ok ? r.json.users.length : 0;
      if (ok) working = { vname, opts, next: r.json.next_max_id };
    }
    riep[`visualizzatori ${label}`] = working ? `funziona: ${working.vname}` : 'nessuna variante ha funzionato';
    if (working && working.next && testPage2) {
      await pause();
      let path = base;
      const opts = { ...working.opts };
      if (opts.method === 'POST') {
        const b = new URLSearchParams(opts.body);
        b.set('max_id', String(working.next));
        opts.body = b.toString();
      } else {
        path = `${base}?max_id=${encodeURIComponent(working.next)}`;
      }
      const r = await probeReq(`visualizzatori ${label}: pagina 2 (${working.vname})`, path, opts);
      r.entry.utentiRicevuti = r.json && Array.isArray(r.json.users) ? r.json.users.length : 0;
    }
  }

  async function runProbe() {
    if (probing) return;
    if (!ownId) { flash('Cookie ds_user_id non leggibile: sonda non avviata.'); return; }
    probing = true;
    const me = ownId;
    const now = Date.now() / 1000;
    const media = [];
    const archived = [];
    const riep = { prova: 'riepilogo' };
    try {
      const dtsg = bestDtsg();
      const lsd = bestLsd();
      riep.fbDtsgTrovatoNellaPagina = !!dtsg;
      riep.lsdTrovatoNellaPagina = !!lsd;

      // 1. elenco delle mie storie attive
      let r = await probeReq('storie: GET feed/user/{id}/story', `/api/v1/feed/user/${me}/story/`);
      collectInto(r, media);
      await pause();
      r = await probeReq('storie: GET feed/reels_media', `/api/v1/feed/reels_media/?reel_ids=${me}`);
      collectInto(r, media);
      if (dtsg && lsd) {
        await pause();
        r = await probeReq('storie: GraphQL PolarisStoriesV3ReelPageStandaloneQuery', '/api/graphql', storiesGraphql(dtsg, lsd, me));
        collectInto(r, media);
      }

      // 2. archivio (storie scadute: la lista visualizzatori dura 48 h)
      await pause();
      const days = [];
      r = await probeReq('archivio: GET day_shells',
        `/api/v1/archive/reel/day_shells/?include_suggested_highlights=false&is_in_archive_home=true&include_cover=0&timezone_offset=${-new Date().getTimezoneOffset() * 60}`);
      findArchiveDays(r.json, days);
      r.entry.giorniTrovati = days.length;
      if (days.length) {
        await pause();
        r = await probeReq('archivio: GET feed/reels_media del giorno piu\' recente', `/api/v1/feed/reels_media/?reel_ids=${encodeURIComponent(days[0])}`);
        collectInto(r, archived);
        if (!archived.length && dtsg && lsd) {
          await pause();
          r = await probeReq('archivio: GraphQL del giorno piu\' recente', '/api/graphql', storiesGraphql(dtsg, lsd, days[0]));
          collectInto(r, archived);
        }
      }

      // 3. visualizzatori
      riep.fontePkStoria = media.length ? 'sonda' : 'nessuna';
      if (!media.length && lastViewerPk) { media.push({ pk: lastViewerPk, taken_at: now - 60 }); riep.fontePkStoria = 'richiesta del sito (fase 3)'; }
      if (!media.length && lastSeenMedia) { media.push({ pk: lastSeenMedia.pk, taken_at: lastSeenMedia.taken_at || now - 60 }); riep.fontePkStoria = 'storia aperta (fase 3)'; }
      const active = media.filter((m) => now - m.taken_at < 86400).sort((a, b) => b.taken_at - a.taken_at);
      const old = archived.concat(media)
        .filter((m) => now - m.taken_at >= 86400 && now - m.taken_at < 172800)
        .sort((a, b) => b.taken_at - a.taken_at);
      riep.storieAttive = active.length;
      riep.storieTra24e48ore = old.length;
      if (active.length) { await pause(); await probeViewers('storia attiva', active[0], dtsg, riep, true); }
      if (old.length) { await pause(); await probeViewers('storia 24-48 h', old[0], dtsg, riep, false); }
      if (!active.length && !old.length) riep.nota = 'nessuna storia delle ultime 48 h trovata: visualizzatori non provati';
    } catch (e) {
      if (e instanceof ProbeStop) riep.interrotta = 'Instagram ha chiesto di rallentare';
      else riep.erroreInterno = String(e && e.message).slice(0, 160);
    } finally {
      probeLog.push(riep);
      probing = false;
      flash(riep.interrotta
        ? 'Sonda interrotta: Instagram ha chiesto di rallentare. Aspetta qualche minuto. Puoi comunque premere "Scarica report".'
        : 'Sonda finita. Ora premi "Scarica report".');
      refresh();
    }
  }

  // ------------------------------------------------------------------
  // Pannello (DOM API pure: niente innerHTML, compatibile con la CSP di Instagram)
  // ------------------------------------------------------------------
  function el(tag, styles, text) {
    const e = document.createElement(tag);
    if (styles) Object.assign(e.style, styles);
    if (text != null) e.textContent = text;
    return e;
  }
  const BTN = {
    display: 'block', width: '100%', textAlign: 'left', margin: '4px 0', padding: '7px 9px',
    borderRadius: '7px', border: '1px solid #3a3a3a', background: '#1d1d1d', color: '#eee',
    cursor: 'pointer', font: 'inherit',
  };
  const POSITIONS = [
    { right: '16px', top: '50%', left: '', bottom: '', transform: 'translateY(-50%)' },
    { right: '16px', bottom: '16px', left: '', top: '', transform: '' },
    { right: '16px', top: '16px', left: '', bottom: '', transform: '' },
    { left: '16px', bottom: '16px', right: '', top: '', transform: '' },
  ];
  let posIdx = 0;

  const host = el('div', { position: 'fixed', zIndex: '2147483647' });
  host.id = 'story-insights-recorder';
  Object.assign(host.style, POSITIONS[0]);
  const root = host.attachShadow({ mode: 'open' });

  const box = el('div', {
    font: '13px/1.4 system-ui, -apple-system, Segoe UI, sans-serif', background: '#111', color: '#eee',
    border: '1px solid #444', borderRadius: '12px', padding: '12px', width: '290px',
    boxShadow: '0 8px 28px rgba(0,0,0,.55)',
  });
  const head = el('div', { display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' });
  const title = el('div', { fontWeight: '700', flex: '1' }, '● Registratore endpoint');
  title.style.color = '#ff5c5c';
  const moveBtn = el('button', { ...BTN, width: 'auto', display: 'inline-block', margin: '0', padding: '3px 8px' }, '⇄');
  moveBtn.title = 'Sposta il pannello';
  const minBtn = el('button', { ...BTN, width: 'auto', display: 'inline-block', margin: '0', padding: '3px 8px' }, '–');
  minBtn.title = 'Riduci';
  head.append(title, moveBtn, minBtn);

  const body = el('div');
  const intro = el('div', { color: '#aaa', marginBottom: '6px' },
    'Premi una fase, fai l\'azione indicata, poi passa alla fase successiva.');
  const stepsWrap = el('div');
  const stepBtns = STEPS.map((s, i) => {
    const b = el('button', { ...BTN });
    b.addEventListener('click', () => {
      setStep(s.id);
      if (s.id === 'sonda') runProbe();
    });
    stepsWrap.appendChild(b);
    return { step: s, btn: b, index: i };
  });
  const hint = el('div', {
    background: '#1b2a4a', border: '1px solid #2b5fd9', borderRadius: '8px', padding: '8px',
    margin: '8px 0',
  }, 'Premi «1. Profilo» per iniziare.');
  const status = el('div', { color: '#aaa', fontSize: '12px', margin: '6px 0' });
  const flashLine = el('div', { color: '#7fd18b', fontSize: '12px', minHeight: '0' });
  const dlBtn = el('button', { ...BTN, background: '#2b5fd9', border: '1px solid #2b5fd9', textAlign: 'center', fontWeight: '700' }, 'Scarica report');
  const cpBtn = el('button', { ...BTN, textAlign: 'center' }, 'Copia report negli appunti');
  const foot = el('div', { color: '#777', fontSize: '11px', marginTop: '6px' },
    'Fasi 1-5: solo osservazione. Fase 6: poche richieste di sola lettura. Nessun dato esce dal browser finche\' non scarichi o copi il report, che e\' gia\' anonimizzato.');
  dlBtn.addEventListener('click', downloadReport);
  cpBtn.addEventListener('click', copyReport);
  body.append(intro, stepsWrap, hint, status, dlBtn, cpBtn, flashLine, foot);
  box.append(head, body);
  root.appendChild(box);
  (document.body || document.documentElement).appendChild(host);

  moveBtn.addEventListener('click', () => {
    posIdx = (posIdx + 1) % POSITIONS.length;
    Object.assign(host.style, POSITIONS[posIdx]);
  });
  let minimized = false;
  minBtn.addEventListener('click', () => {
    minimized = !minimized;
    body.style.display = minimized ? 'none' : '';
    box.style.width = minimized ? 'auto' : '290px';
    minBtn.textContent = minimized ? '+' : '–';
  });

  function setStep(id) {
    currentStep = id;
    const s = STEPS.find((x) => x.id === id);
    const i = STEPS.indexOf(s);
    hint.textContent = `Fase ${i + 1} di ${STEPS.length} — ${s.hint}`;
    refresh();
  }

  let flashTimer = null;
  function flash(msg) {
    flashLine.textContent = msg;
    flashLine.style.margin = '6px 0';
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => { flashLine.textContent = ''; flashLine.style.margin = '0'; }, 12000);
  }

  let refreshQueued = false;
  function refresh() {
    if (refreshQueued) return;
    refreshQueued = true;
    requestAnimationFrame(() => {
      refreshQueued = false;
      for (const { step, btn, index } of stepBtns) {
        const n = stepCounts[step.id] || 0;
        const active = currentStep === step.id;
        btn.textContent = `${index + 1}. ${step.label}   ${n ? '✓ ' + n + ' richieste' : '—'}`;
        btn.style.background = active ? '#2b5fd9' : '#1d1d1d';
        btn.style.borderColor = active ? '#2b5fd9' : (n ? '#2e7d32' : '#3a3a3a');
      }
      const total = Object.values(stepCounts).reduce((a, b) => a + b, 0);
      status.textContent = `Catturate ${total} richieste · ${endpoints.size} endpoint distinti` +
        (ownId ? '' : ' · attenzione: cookie ds_user_id non leggibile');
    });
  }
  refresh();

  // ------------------------------------------------------------------
  // Comandi da console
  // ------------------------------------------------------------------
  function stop() {
    XP.open = origOpen;
    XP.send = origSend;
    XP.setRequestHeader = origSetHeader;
    window.fetch = origFetch;
    try { if (perfObs) perfObs.disconnect(); } catch { /* ignora */ }
    host.remove();
    delete window.__igrec;
    console.info('[registratore] fermato e rimosso.');
  }

  window.__igrec = {
    setStep,
    report: () => JSON.parse(buildReport()),
    download: downloadReport,
    copy: copyReport,
    probe: () => { setStep('sonda'); return runProbe(); },
    show: () => { host.style.display = ''; },
    hide: () => { host.style.display = 'none'; },
    stop,
  };

  console.info('[registratore] attivo. Segui le fasi nel pannello. Non ricaricare la pagina (F5): se lo fai, incolla di nuovo lo script.');
})();
