// Endpoint recorder for Story Viewers.
// Paste it into the DevTools console on https://www.instagram.com/
//
// Steps 1-5 only watch the API calls Instagram makes while you use the site.
// Step 6 tries a few read-only story, archive and viewer endpoints by itself.
// Everything is anonymized as it is captured and ends up in a JSON report.
//
// The report never contains:
//  - cookies, CSRF token, fb_dtsg, lsd, jazoest and similar  -> <REDACTED> / <COOKIE:name>
//  - usernames                                               -> <user_N> (consistent)
//  - names, bios, captions, any text                         -> <text N chars>
//  - URLs (profile pictures, media)                          -> <URL host>
//  - numeric ids                                             -> <ID_N·digits> (consistent), yours is <MY_ID>
// Raw data is never kept: only the anonymized version stays in memory.
// Nothing leaves the browser until you press "Download report" or "Copy".
(() => {
  'use strict';

  if (window.__igrec) {
    window.__igrec.show();
    console.info('[recorder] already running, panel reopened.');
    return;
  }

  // ---- settings
  const VERSION = '1.2.0';
  const MAX_ARRAY_ITEMS = 2;       // sample items kept per list
  const MAX_DEPTH = 14;
  const MAX_STRING = 80;
  const MAX_SAMPLES_PER_STEP = 2;  // samples per endpoint and step (pages 1 and 2)
  const MAX_SAMPLES_TOTAL = 6;
  const MAX_ENDPOINTS = 250;

  const STEPS = [
    { id: 'profile', label: 'Profile',
      hint: 'Click "Profile" in the Instagram sidebar and wait for the page to load. If you are already there, go to Home first and come back.' },
    { id: 'stories', label: 'Stories',
      hint: 'On your profile, click your picture (the one with the colored ring) to open your active story. If you have more than one, move to the second.' },
    { id: 'viewers', label: 'Viewers',
      hint: 'With your story open, click the view count ("Seen by", at the bottom) and scroll the list to the end.' },
    { id: 'followers', label: 'Followers',
      hint: 'Close the story (Esc). On your profile click "followers" and scroll until new names load at least 2-3 times.' },
    { id: 'following', label: 'Following',
      hint: 'Close the list. Click "following" and scroll until new names load at least 2-3 times. Then press "Download report".' },
    { id: 'probe', label: 'Automatic probe',
      hint: 'Probe running: the script tries the story, archive and viewer endpoints by itself (8-12 requests with 1.5-3 s pauses, about 40 seconds). Wait for "Probe finished", then press "Download report".' },
  ];

  const INTERESTING_PATH = /^\/(api\/v1\/|graphql(\/|$)|api\/graphql(\/|$))/;
  const NOISE_PATH = /(logging|\/ajax\/|falco|\/bz\/?$)/i;

  // keys whose value is always removed
  // (__a, __user, __comet_req, __d, dpr... stay visible: not secret, and useful to see what is required)
  const BLOCK_KEY = /^(fb_dtsg|fb_dtsg_ag|lsd|jazoest|cookie|set-cookie|authorization|__dyn|__csr|__hs|__hsi|__s|__hsdp|__hblp|__sjsp)$|password|session|csrf|token|claim|nonce/i;
  // keys whose value is needed as-is to rebuild the calls
  const KEEP_KEY = /^(doc_id|query_hash|query_id|fb_api_req_friendly_name|fb_api_caller_class|app_id|server_timestamps|count|first|last|search_surface|include_reel|fetch_mutual|surface)$/i;
  // headers whose value is kept (the others become <REDACTED>)
  const SAFE_HEADERS = new Set(['x-ig-app-id', 'x-asbd-id', 'x-requested-with', 'x-fb-friendly-name',
    'x-instagram-ajax', 'x-bloks-version-id', 'x-root-field-name', 'content-type', 'accept',
    'x-ig-max-touch-points', 'x-fb-request-analytics-tags']);
  // personal text
  const TEXT_KEY = /(full_name|^name$|biograph|^bio$|^text$|caption|title|context|description|email|phone|address|city|zip)/i;
  // keys holding numeric ids
  const ID_KEY = /^(id|pk|fbid)$|(_id|_pk|_fbid|fbid_v2|strong_id__)$/i;
  // keys that help understand pagination
  const PAG_KEY = /(cursor|max_id|min_id|has_next|has_more|has_previous|more_available|page_info|big_list|^next_|page_size|^count$|_count$|^total|paging|end_of)/i;
  // words used in placeholders, not to be taken for usernames
  const PLACEHOLDER_WORDS = /^(text|user|cursor|redacted|url|cookie|my_id|len|chars|start|items|total|none|body|binary|response|string|name|part)$/i;

  // ---- state (only anonymized data, plus the replacement maps)
  let currentStep = null;
  const endpoints = new Map();
  const capturedPaths = new Set();
  const perfSeen = new Map();
  const stepCounts = { none: 0 };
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
  if (ownId) idMap.set(ownId, '<MY_ID>');

  // readable cookie values, kept only to strip them if they show up in the data
  function currentSecrets() {
    const out = [];
    for (const part of document.cookie.split(';')) {
      const i = part.indexOf('=');
      if (i < 0) continue;
      const n = part.slice(0, i).trim();
      const v = part.slice(i + 1).trim();
      if (n === 'ds_user_id' || !v || v.length < 8) continue;
      out.push([n, v]);
      try { const d = decodeURIComponent(v); if (d !== v) out.push([n, d]); } catch { /* ignore */ }
    }
    return out;
  }

  // ---- anonymization
  function anonId(m) {
    m = String(m);
    if (!idMap.has(m)) idMap.set(m, `<ID_${++idSeq}·${m.length}>`);
    return idMap.get(m);
  }
  function anonUser(u) {
    u = String(u);
    if (!userMap.has(u)) userMap.set(u, `<user_${++userSeq}>`);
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
    if (BLOCK_KEY.test(k) && !/(page|cursor)/i.test(k)) return '<REDACTED>';
    if (KEEP_KEY.test(k)) return stripSecrets(s);
    if (/^(username|.*_username)$/i.test(k)) return anonUser(s);
    if (TEXT_KEY.test(k)) return s ? `<text ${s.length} chars>` : '';
    const t = s.trim();
    if ((t.startsWith('{') || t.startsWith('[')) && t.length < 50000) {
      try { return { '<JSON string>': sv(k, JSON.parse(t), 1) }; } catch { /* not JSON */ }
    }
    if (/^https?:\/\//i.test(t)) {
      try { return `<URL ${new URL(t).host}>`; } catch { return '<URL>'; }
    }
    if (PAG_KEY.test(k) && s.length > 12) {
      return `<cursor len=${s.length} start="${scrub(s.slice(0, 12))}…">`;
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
      if (v.length > MAX_ARRAY_ITEMS) out.push(`…(+${v.length - MAX_ARRAY_ITEMS} items, ${v.length} total)`);
      return out;
    }
    if (typeof v === 'object') {
      if (depth > MAX_DEPTH) return '…(too deep)';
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
      return `<text body ${t.length} chars>`;
    }
    if (typeof URLSearchParams !== 'undefined' && body instanceof URLSearchParams) return sanitizeParams(body);
    if (typeof FormData !== 'undefined' && body instanceof FormData) return sanitizeParams(body);
    if (typeof Blob !== 'undefined' && body instanceof Blob) return `<Blob ${body.size} bytes>`;
    if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) return '<binary>';
    return `<body ${Object.prototype.toString.call(body)}>`;
  }

  function sanitizeHeaders(h) {
    const o = {};
    for (const [k, v] of Object.entries(h || {})) {
      const kl = k.toLowerCase();
      o[kl] = SAFE_HEADERS.has(kl) ? String(v) : '<REDACTED>';
    }
    return o;
  }

  function parseResponse(text) {
    if (text == null) return { note: '<no body>' };
    const t = String(text).replace(/^\s*for\s*\(;;\);/, '');
    try { return { json: JSON.parse(t) }; } catch { /* try multi-JSON */ }
    const lines = t.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length > 1) {
      try { return { json: Object.fromEntries(lines.map((l, i) => [`part_${i + 1}`, JSON.parse(l)])) }; } catch { /* no */ }
    }
    return { note: `<not JSON, ${t.length} chars>` };
  }

  // collects usernames and names seen (used by the final leak check)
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

  // structure: pagination fields and lists found in the response
  function summarize(obj) {
    const pagination = {};
    const arrays = [];
    (function walk(v, path, depth) {
      if (depth > 18 || v === null || typeof v !== 'object') return;
      if (Array.isArray(v)) {
        const first = v.find((x) => x && typeof x === 'object' && !Array.isArray(x));
        if (v.length && first && arrays.length < 40) {
          arrays.push({ path: path || '(root)', length: v.length, itemKeys: Object.keys(first).slice(0, 60).map(scrub) });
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
    return { pagination, lists: arrays };
  }

  function classify(u, friendly, summary) {
    const tags = new Set();
    const hay = `${u.pathname} ${friendly || ''}`.toLowerCase();
    if (/viewer|seen/.test(hay)) tags.add('viewers?');
    if (/follower/.test(hay)) tags.add('followers?');
    if (/following/.test(hay)) tags.add('following?');
    if (/reel|stor(y|ies)|highlight/.test(hay)) tags.add('stories?');
    if (/profile|user_?info|current_user/.test(hay)) tags.add('profile?');
    for (const a of (summary ? summary.lists : [])) {
      const ks = `,${a.itemKeys.join(',')},`;
      if (/,(username|user|node),/.test(ks)) tags.add(`list: ${a.path}`);
      if (/,taken_at,/.test(ks) && /,(media_type|expiring_at),/.test(ks)) tags.add(`media/stories: ${a.path}`);
    }
    return tags;
  }

  // ---- recording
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
      const step = meta.step || 'none';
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
        ep = { signature: sig, method: method, host: u.host, path: scrub(u.pathname), friendlyName: friendly,
          docId, queryHash, callsByStep: {}, calls: 0, tags: new Set(), samples: [] };
        endpoints.set(sig, ep);
      }
      ep.calls++;
      ep.callsByStep[step] = (ep.callsByStep[step] || 0) + 1;
      classify(u, friendly, summary).forEach((t) => ep.tags.add(t));

      const sameStep = ep.samples.filter((s) => s.step === step).length;
      if (sameStep < MAX_SAMPLES_PER_STEP && ep.samples.length < MAX_SAMPLES_TOTAL) {
        ep.samples.push({
          step: step,
          status: status,
          path: scrub(u.pathname),
          query,
          headers,
          body: body,
          topKeys: parsed.json && typeof parsed.json === 'object' && !Array.isArray(parsed.json)
            ? Object.keys(parsed.json).slice(0, 60).map(scrub) : null,
          pagination: summary ? summary.pagination : null,
          lists: summary ? summary.lists : null,
          response: parsed.json !== undefined ? sv('', parsed.json) : parsed.note,
        });
      }

      capturedPaths.add(normPath(u));
      stepCounts[step] = (stepCounts[step] || 0) + 1;
      if (headers['x-ig-app-id']) appIdSeen = headers['x-ig-app-id'];
      if (headers['x-asbd-id']) asbdSeen = headers['x-asbd-id'];
      refresh();
    } catch (e) {
      console.warn('[recorder] internal error ignored:', e && e.message);
    }
  }

  // ---- hook XMLHttpRequest
  const XP = XMLHttpRequest.prototype;
  const origOpen = XP.open;
  const origSend = XP.send;
  const origSetHeader = XP.setRequestHeader;

  XP.open = function (method, url) {
    try { this.__igrecMeta = { method, url: String(url), headers: {} }; } catch { /* ignore */ }
    return origOpen.apply(this, arguments);
  };
  XP.setRequestHeader = function (name, value) {
    try { if (this.__igrecMeta) this.__igrecMeta.headers[name] = value; } catch { /* ignore */ }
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
    } catch { /* ignore */ }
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
        } catch { /* ignore */ }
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
          .catch(() => { /* ignore */ });
      }).catch(() => { /* ignore */ });
    }
    return p;
  };

  // ---- diagnostics: requests the browser saw but the hooks missed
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

  // ---- report
  function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

  function finalScrub(v, userRe, names) {
    if (typeof v === 'string') {
      if (/^<[^>]*>$/.test(v)) return v;
      let s = stripSecrets(v);
      if (userRe) s = s.replace(userRe, (m) => userMap.get(m) || userMap.get(m.toLowerCase()) || '<user>');
      for (const n of names) if (s.includes(n)) s = s.split(n).join('<name>');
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
      const idx = Object.keys(ep.callsByStep).map((s) => STEPS.findIndex((x) => x.id === s)).filter((i) => i >= 0);
      return idx.length ? Math.min(...idx) : 99;
    };
    const eps = [...endpoints.values()]
      .sort((a, b) => order(a) - order(b) || b.calls - a.calls)
      .map((ep) => ({
        ...ep,
        tags: [...ep.tags],
        samples: ep.samples.map((s) => ({ ...s, response: finalScrub(s.response, userRe, names) })),
      }));
    const notCaptured = [...perfSeen.entries()]
      .filter(([k]) => !capturedPaths.has(k))
      .map(([k, n]) => ({ path: scrub(k), times: n }));

    const report = {
      tool: 'Story Viewers endpoint recorder',
      version: VERSION,
      created: new Date().toISOString(),
      browser: navigator.userAgent,
      userIdCookieReadable: !!ownId,
      xIgAppIdSeen: appIdSeen,
      requestsByStep: { ...stepCounts },
      legend: {
        '<MY_ID>': 'your user id',
        '<ID_n·k>': 'numeric id replaced (k = number of digits); same n = same original value',
        '<user_n>': 'username replaced; same n = same user',
        '<text N chars>': 'personal text removed (name, bio, caption...)',
        '<REDACTED>': 'security value removed (token, csrf, fb_dtsg, ...)',
        '<COOKIE:name>': 'cookie value found in the data and removed',
      },
      tokenChecks: tokenReport(),
      probe: probeLog,
      endpoints: eps,
      seenButNotCaptured: notCaptured,
    };

    // last check: no cookie value may appear in the final text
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
    flash(`Report downloaded (${Math.round(txt.length / 1024)} KB). Attach it to a GitHub issue if you want help.`);
  }

  async function copyReport() {
    const txt = buildReport();
    const kb = Math.round(txt.length / 1024);
    try {
      await navigator.clipboard.writeText(txt);
      flash(`Report copied (${kb} KB).`);
      return;
    } catch { /* fall back to execCommand */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = txt;
      Object.assign(ta.style, { position: 'fixed', left: '-9999px', top: '0' });
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      if (ok) { flash(`Report copied (${kb} KB).`); return; }
    } catch { /* ignore */ }
    flash('Copy failed, downloading instead.');
    downloadReport();
  }

  // ---- page tokens (fb_dtsg, lsd). They stay in memory: the report only gets
  // yes/no comparisons and lengths.
  const probeInits = new WeakSet();
  const tokenChecks = {};
  let lastViewerPk = null;   // pk of the story whose viewers the site asked for (memory only)
  let lastSeenMedia = null;  // { pk, taken_at } from the site's "seen" mutation (memory only)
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
    } catch { /* ignore */ }
    try {
      const req = window.require;
      if (typeof req === 'function') {
        try { const v = req('DTSGInitialData'); if (v && v.token) t.require_DTSGInitialData = v.token; } catch { /* ignore */ }
        try { const v = req('LSD'); if (v && v.token) t.require_LSD = v.token; } catch { /* ignore */ }
      }
    } catch { /* ignore */ }
    tokenCache = t;
    tokenCacheAt = Date.now();
    return t;
  }
  function bestDtsg() { const t = pageTokens(); return t.html_DTSGInitialData || t.html_dtsg || t.require_DTSGInitialData || null; }
  function bestLsd() { const t = pageTokens(); return t.html_LSD || t.require_LSD || null; }

  function compareToken(kind, value) {
    const out = { seen: true, length: value.length };
    for (const [src, v] of Object.entries(pageTokens())) {
      if ((kind === 'fb_dtsg' && /dtsg/i.test(src)) || (kind === 'lsd' && /LSD/.test(src))) out[`sameAs_${src}`] = v === value;
    }
    return out;
  }

  // checks on the site's raw request data (nothing raw is kept)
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
        if (typeof j === 'string') tokenChecks.jazoest = { computedCorrectly: j === jazoestOf(dtsg) };
      }
      const lsdHeader = Object.entries(meta.headers || {}).find(([k]) => k.toLowerCase() === 'x-fb-lsd');
      const lsd = p.get('lsd') || (lsdHeader && lsdHeader[1]);
      if (typeof lsd === 'string' && lsd) tokenChecks.lsd = compareToken('lsd', lsd);
      const vars = p.get('variables');
      if (typeof vars === 'string' && vars.includes('reelMediaId')) {
        const v = JSON.parse(vars);
        if (v.reelMediaId) lastSeenMedia = { pk: String(v.reelMediaId), taken_at: Number(v.reelMediaTakenAt) || 0 };
      }
    } catch { /* ignore */ }
  }

  function tokenReport() {
    const t = pageTokens();
    const found = {};
    for (const k of ['html_DTSGInitialData', 'html_dtsg', 'html_LSD', 'require_DTSGInitialData', 'require_LSD']) {
      found[k] = t[k] ? `yes (${t[k].length} chars)` : 'no';
    }
    return { foundInPage: found, matchesSiteRequests: { ...tokenChecks } };
  }

  // ---- automatic probe: tries the candidate endpoints at a careful pace.
  // Requests go through the hooked fetch, so responses land in the report
  // already anonymized, like the site's own.
  const STORIES_DOC_ID = '39989351314045574'; // PolarisStoriesV3ReelPageStandaloneQuery, seen 2026-12-07
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const pause = () => sleep(1500 + Math.random() * 1500);
  class ProbeStop extends Error {}

  function igHeaders(extra) {
    const h = { 'X-IG-App-ID': appIdSeen || '936619743392459', 'X-Requested-With': 'XMLHttpRequest', Accept: '*/*' };
    const csrf = readCookie('csrftoken');
    if (csrf) h['X-CSRFToken'] = csrf;
    if (asbdSeen) h['X-ASBD-ID'] = asbdSeen;
    try { const c = sessionStorage.getItem('www-claim-v2'); if (c) h['X-IG-WWW-Claim'] = c; } catch { /* ignore */ }
    return Object.assign(h, extra || {});
  }

  // ONLY explicit slow-down signals: a generic 500 does not stop the probe
  function isBlocked(status, json) {
    const msg = json && typeof json.message === 'string' ? json.message : '';
    return status === 429 ||
      /please wait|wait a few minutes|attendi qualche minuto|aspetta qualche minuto|troppe richieste|too many requests/i.test(msg) ||
      !!(json && (json.spam === true || json.require_login === true));
  }

  async function probeReq(name, path, opts = {}) {
    const method = opts.method || 'GET';
    const entry = {
      probe: name,
      method: method,
      path: scrub(path.split('?')[0]),
      queryParams: [...new URL(path, location.href).searchParams.keys()],
      bodyParams: opts.body ? [...new URLSearchParams(opts.body).keys()] : [],
    };
    probeLog.push(entry);
    flash(`Probe: ${name}…`);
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
      try { json = JSON.parse(text.replace(/^\s*for\s*\(;;\);/, '')); } catch { /* not JSON */ }
    } catch (e) {
      entry.error = String(e && e.message).slice(0, 160);
      return { status: 0, json: null, entry };
    }
    SECRETS = currentSecrets();
    entry.status = res.status;
    entry.json = json !== null;
    if (json && typeof json === 'object') {
      entry.keys = Object.keys(json).slice(0, 40).map(scrub);
      if (typeof json.status === 'string') entry.igStatus = json.status;
      if (typeof json.message === 'string') entry.message = scrub(json.message).slice(0, 160);
      if (Array.isArray(json.errors)) entry.graphqlErrors = json.errors.slice(0, 3).map((x) => scrub(String((x && x.message) || x)).slice(0, 160));
    }
    entry.ok = res.ok && !!json && json.status !== 'fail' && !json.errors;
    if (isBlocked(res.status, json)) {
      entry.blocked = true;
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
    r.entry.mediaFound = found.length;
    found.forEach((m) => { if (!into.some((x) => x.pk === m.pk)) into.push(m); });
  }

  // tries variants from least to most demanding, stops at the first that works
  async function probeViewers(label, m, dtsg, recap, testPage2) {
    const base = `/api/v1/media/${m.pk}/list_reel_media_viewer/`;
    const variants = [
      ['GET without tokens', {}],
      ['POST without fb_dtsg', { method: 'POST', body: 'include_blacklist_sample=true' }],
    ];
    if (dtsg) {
      variants.push(['POST with fb_dtsg', {
        method: 'POST',
        body: new URLSearchParams({ include_blacklist_sample: 'true', fb_dtsg: dtsg, jazoest: jazoestOf(dtsg) }).toString(),
      }]);
    }
    let working = null;
    for (let i = 0; i < variants.length && !working; i++) {
      const [vname, opts] = variants[i];
      if (i) await pause();
      const r = await probeReq(`viewers ${label}: ${vname}`, base, opts);
      const ok = !!(r.json && Array.isArray(r.json.users));
      r.entry.usersReceived = ok ? r.json.users.length : 0;
      if (ok) working = { vname, opts, next: r.json.next_max_id };
    }
    recap[`viewers ${label}`] = working ? `works: ${working.vname}` : 'no variant worked';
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
      const r = await probeReq(`viewers ${label}: page 2 (${working.vname})`, path, opts);
      r.entry.usersReceived = r.json && Array.isArray(r.json.users) ? r.json.users.length : 0;
    }
  }

  async function runProbe() {
    if (probing) return;
    if (!ownId) { flash('ds_user_id cookie not readable, probe not started.'); return; }
    probing = true;
    const me = ownId;
    const now = Date.now() / 1000;
    const media = [];
    const archived = [];
    const recap = { probe: 'summary' };
    try {
      const dtsg = bestDtsg();
      const lsd = bestLsd();
      recap.fbDtsgFoundInPage = !!dtsg;
      recap.lsdFoundInPage = !!lsd;

      // 1. my active stories
      let r = await probeReq('stories: GET feed/user/{id}/story', `/api/v1/feed/user/${me}/story/`);
      collectInto(r, media);
      await pause();
      r = await probeReq('stories: GET feed/reels_media', `/api/v1/feed/reels_media/?reel_ids=${me}`);
      collectInto(r, media);
      if (dtsg && lsd) {
        await pause();
        r = await probeReq('stories: GraphQL PolarisStoriesV3ReelPageStandaloneQuery', '/api/graphql', storiesGraphql(dtsg, lsd, me));
        collectInto(r, media);
      }

      // 2. archive (expired stories: the viewer list lasts 48 h)
      await pause();
      const days = [];
      r = await probeReq('archive: GET day_shells',
        `/api/v1/archive/reel/day_shells/?include_suggested_highlights=false&is_in_archive_home=true&include_cover=0&timezone_offset=${-new Date().getTimezoneOffset() * 60}`);
      findArchiveDays(r.json, days);
      r.entry.daysFound = days.length;
      if (days.length) {
        await pause();
        r = await probeReq('archive: GET feed/reels_media for the latest day', `/api/v1/feed/reels_media/?reel_ids=${encodeURIComponent(days[0])}`);
        collectInto(r, archived);
        if (!archived.length && dtsg && lsd) {
          await pause();
          r = await probeReq('archive: GraphQL for the latest day', '/api/graphql', storiesGraphql(dtsg, lsd, days[0]));
          collectInto(r, archived);
        }
      }

      // 3. viewers
      recap.storyPkSource = media.length ? 'probe' : 'none';
      if (!media.length && lastViewerPk) { media.push({ pk: lastViewerPk, taken_at: now - 60 }); recap.storyPkSource = 'site request (step 3)'; }
      if (!media.length && lastSeenMedia) { media.push({ pk: lastSeenMedia.pk, taken_at: lastSeenMedia.taken_at || now - 60 }); recap.storyPkSource = 'opened story (step 3)'; }
      const active = media.filter((m) => now - m.taken_at < 86400).sort((a, b) => b.taken_at - a.taken_at);
      const old = archived.concat(media)
        .filter((m) => now - m.taken_at >= 86400 && now - m.taken_at < 172800)
        .sort((a, b) => b.taken_at - a.taken_at);
      recap.activeStories = active.length;
      recap.stories24to48h = old.length;
      if (active.length) { await pause(); await probeViewers('active story', active[0], dtsg, recap, true); }
      if (old.length) { await pause(); await probeViewers('24-48 h story', old[0], dtsg, recap, false); }
      if (!active.length && !old.length) recap.note = 'no story from the last 48 h found, viewers not tried';
    } catch (e) {
      if (e instanceof ProbeStop) recap.stopped = 'Instagram asked to slow down';
      else recap.internalError = String(e && e.message).slice(0, 160);
    } finally {
      probeLog.push(recap);
      probing = false;
      flash(recap.stopped
        ? 'Probe stopped: Instagram asked to slow down. Wait a few minutes. You can still press "Download report".'
        : 'Probe finished. Now press "Download report".');
      refresh();
    }
  }

  // ---- panel (plain DOM API, no innerHTML, works with Instagram's CSP)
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
  host.id = 'story-viewers-recorder';
  Object.assign(host.style, POSITIONS[0]);
  const root = host.attachShadow({ mode: 'open' });

  const box = el('div', {
    font: '13px/1.4 system-ui, -apple-system, Segoe UI, sans-serif', background: '#111', color: '#eee',
    border: '1px solid #444', borderRadius: '12px', padding: '12px', width: '290px',
    boxShadow: '0 8px 28px rgba(0,0,0,.55)',
  });
  const head = el('div', { display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' });
  const title = el('div', { fontWeight: '700', flex: '1' }, '● Endpoint recorder');
  title.style.color = '#ff5c5c';
  const moveBtn = el('button', { ...BTN, width: 'auto', display: 'inline-block', margin: '0', padding: '3px 8px' }, '⇄');
  moveBtn.title = 'Move panel';
  const minBtn = el('button', { ...BTN, width: 'auto', display: 'inline-block', margin: '0', padding: '3px 8px' }, '–');
  minBtn.title = 'Minimize';
  head.append(title, moveBtn, minBtn);

  const body = el('div');
  const intro = el('div', { color: '#aaa', marginBottom: '6px' },
    'Press a step, do what it says, then move to the next one.');
  const stepsWrap = el('div');
  const stepBtns = STEPS.map((s, i) => {
    const b = el('button', { ...BTN });
    b.addEventListener('click', () => {
      setStep(s.id);
      if (s.id === 'probe') runProbe();
    });
    stepsWrap.appendChild(b);
    return { step: s, btn: b, index: i };
  });
  const hint = el('div', {
    background: '#1b2a4a', border: '1px solid #2b5fd9', borderRadius: '8px', padding: '8px',
    margin: '8px 0',
  }, 'Press "1. Profile" to start.');
  const status = el('div', { color: '#aaa', fontSize: '12px', margin: '6px 0' });
  const flashLine = el('div', { color: '#7fd18b', fontSize: '12px', minHeight: '0' });
  const dlBtn = el('button', { ...BTN, background: '#2b5fd9', border: '1px solid #2b5fd9', textAlign: 'center', fontWeight: '700' }, 'Download report');
  const cpBtn = el('button', { ...BTN, textAlign: 'center' }, 'Copy report to clipboard');
  const foot = el('div', { color: '#777', fontSize: '11px', marginTop: '6px' },
    'Steps 1-5 only watch. Step 6 sends a few read-only requests. Nothing leaves the browser until you download or copy the report, which is already anonymized.');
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
    hint.textContent = `Step ${i + 1} of ${STEPS.length}: ${s.hint}`;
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
        btn.textContent = `${index + 1}. ${step.label}   ${n ? '✓ ' + n + ' requests' : '—'}`;
        btn.style.background = active ? '#2b5fd9' : '#1d1d1d';
        btn.style.borderColor = active ? '#2b5fd9' : (n ? '#2e7d32' : '#3a3a3a');
      }
      const total = Object.values(stepCounts).reduce((a, b) => a + b, 0);
      status.textContent = `Captured ${total} requests · ${endpoints.size} distinct endpoints` +
        (ownId ? '' : ' · warning: ds_user_id cookie not readable');
    });
  }
  refresh();

  // ---- console commands
  function stop() {
    XP.open = origOpen;
    XP.send = origSend;
    XP.setRequestHeader = origSetHeader;
    window.fetch = origFetch;
    try { if (perfObs) perfObs.disconnect(); } catch { /* ignore */ }
    host.remove();
    delete window.__igrec;
    console.info('[recorder] stopped and removed.');
  }

  window.__igrec = {
    setStep,
    report: () => JSON.parse(buildReport()),
    download: downloadReport,
    copy: copyReport,
    probe: () => { setStep('probe'); return runProbe(); },
    show: () => { host.style.display = ''; },
    hide: () => { host.style.display = 'none'; },
    stop,
  };

  console.info('[recorder] running. Follow the steps in the panel. Do not reload the page (F5); if you do, paste the script again.');
})();
