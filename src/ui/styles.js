// Panel styles. They live in the Shadow DOM, so Instagram's CSS isn't touched.
(function (SI) {
  'use strict';

  SI.styles = `
:host { all: initial; }

.si-root {
  --bg: #ffffff;
  --bg2: #f5f5f5;
  --fg: #111111;
  --muted: #737373;
  --line: #dbdbdb;
  --accent: #0095f6;
  --ok: #2e7d32;
  --warn: #b26a00;
  --err: #c62828;
  font: 14px/1.4 system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  color: var(--fg);
}
.si-root[data-theme="dark"] {
  --bg: #121212;
  --bg2: #1e1e1e;
  --fg: #f5f5f5;
  --muted: #a8a8a8;
  --line: #363636;
  --ok: #66bb6a;
  --warn: #ffb74d;
  --err: #ef5350;
}

*, *::before, *::after { box-sizing: border-box; }
button, input { font: inherit; color: inherit; }
a { color: inherit; }
[hidden] { display: none !important; }

.fab {
  position: fixed; right: 24px; bottom: 96px; z-index: 2147483646;
  width: 40px; height: 40px; border-radius: 50%; cursor: pointer;
  display: grid; place-items: center;
  background: var(--bg); color: var(--fg); border: 1px solid var(--line);
  box-shadow: 0 1px 4px rgba(0, 0, 0, .15);
}
.fab:hover, .fab.on { background: var(--bg2); }
.fab:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }

.panel {
  position: fixed; top: 12px; right: 12px; bottom: 12px; z-index: 2147483647;
  width: min(440px, calc(100vw - 24px));
  display: flex; flex-direction: column; overflow: hidden;
  background: var(--bg); color: var(--fg);
  border: 1px solid var(--line); border-radius: 8px; box-shadow: 0 4px 16px rgba(0, 0, 0, .15);
  outline: none;
}
.head { display: flex; align-items: center; justify-content: space-between; padding: 10px 8px 6px 16px; }
.brand { font-weight: 600; }
.icon-btn {
  width: 32px; height: 32px; border-radius: 4px; border: 0; background: transparent; cursor: pointer;
  display: grid; place-items: center; color: var(--muted);
}
.icon-btn:hover { color: var(--fg); }

.tabs { display: flex; padding: 0 8px; border-bottom: 1px solid var(--line); }
.tab {
  border: 0; background: transparent; padding: 8px; cursor: pointer; color: var(--muted);
  border-bottom: 1px solid transparent; margin-bottom: -1px;
}
.tab:hover { color: var(--fg); }
.tab.on { color: var(--fg); border-bottom-color: var(--fg); font-weight: 600; }

.body { flex: 1; overflow-y: auto; padding: 12px 16px 16px; overscroll-behavior: contain; }

.muted { color: var(--muted); }
.small { font-size: 12px; }
.toolbar { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; }
.btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 5px; white-space: nowrap;
  padding: 5px 10px; border-radius: 6px; cursor: pointer; font-weight: 600; font-size: 13px;
  border: 1px solid var(--line); background: var(--bg);
}
.btn:hover:not(:disabled) { background: var(--bg2); }
.btn:disabled { opacity: .5; cursor: default; }
.btn.primary { background: var(--accent); border-color: var(--accent); color: #fff; }
.btn.primary:hover:not(:disabled) { background: var(--accent); filter: brightness(.95); }
.btn.ghost { border-color: transparent; background: transparent; color: var(--muted); padding-left: 4px; padding-right: 6px; }
.btn.ghost:hover:not(:disabled) { color: var(--fg); background: transparent; }
.btn.danger { color: var(--err); border-color: transparent; background: transparent; }
.btn.danger:hover:not(:disabled) { text-decoration: underline; background: transparent; }
.btn.small { padding: 3px 8px; font-size: 12px; }

.notice {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  padding: 8px 0; margin: 0 0 10px; font-size: 13px; color: var(--muted);
}
.notice.error { color: var(--err); }
.notice.warn { color: var(--warn); }
.empty { padding: 24px 8px; text-align: center; color: var(--muted); }

/* stories */
.cards { display: flex; flex-direction: column; }
.card {
  display: flex; align-items: center; gap: 12px; padding: 10px 0; cursor: pointer;
  border-bottom: 1px solid var(--line);
}
.card:last-child { border-bottom: 0; }
.card:hover .card-title { text-decoration: underline; }
.card:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.card.static { cursor: default; }
.card.static:hover .card-title { text-decoration: none; }
.thumb {
  width: 36px; height: 64px; flex: none; border-radius: 4px; object-fit: cover;
  background: var(--bg2); display: grid; place-items: center; color: var(--muted);
}
.card-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.status { font-size: 12px; }
.status.active { color: var(--ok); }
.status.expired { color: var(--warn); }
.status.archived { color: var(--muted); }

/* analysis */
.summary { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; color: var(--muted); font-size: 13px; }
.summary strong { color: var(--fg); }
.seg { display: flex; flex-wrap: wrap; column-gap: 12px; border-bottom: 1px solid var(--line); }
.seg button {
  border: 0; background: transparent; cursor: pointer; padding: 6px 0; color: var(--muted); font-size: 12px;
  border-bottom: 1px solid transparent; margin-bottom: -1px; white-space: nowrap;
}
.seg button:hover { color: var(--fg); }
.seg button.on { color: var(--fg); font-weight: 600; border-bottom-color: var(--fg); }
.seg-count { margin-left: 5px; color: var(--muted); font-weight: 400; }
.group-desc { font-size: 12px; color: var(--muted); margin: 8px 0; }

.tools { display: flex; gap: 8px; margin-bottom: 4px; }
.search {
  flex: 1; display: flex; align-items: center; gap: 6px; padding: 0 8px; color: var(--muted);
  border: 1px solid var(--line); border-radius: 6px; background: var(--bg2);
}
.search:focus-within { border-color: var(--muted); }
.search-input { flex: 1; min-width: 0; border: 0; outline: 0; background: transparent; padding: 5px 0; color: var(--fg); }

.progress-box { display: flex; flex-direction: column; gap: 8px; padding: 16px 0; }
.progress { height: 4px; background: var(--bg2); overflow: hidden; }
.progress > span { display: block; height: 100%; width: 0; background: var(--fg); transition: width .3s; }

/* user rows */
.list { display: flex; flex-direction: column; }
.row { display: flex; align-items: center; gap: 10px; padding: 8px 0; border-bottom: 1px solid var(--line); }
.row:last-child { border-bottom: 0; }
.avatar {
  width: 36px; height: 36px; flex: none; border-radius: 50%; object-fit: cover; background: var(--bg2);
  display: grid; place-items: center; font-weight: 600; color: var(--muted);
}
.row-main { flex: 1; min-width: 0; }
.uname { font-weight: 600; text-decoration: none; display: inline-flex; align-items: center; gap: 4px; max-width: 100%; }
.uname:hover { text-decoration: underline; }
.verified { color: var(--accent); font-size: 12px; }
.fname, .tags { font-size: 12px; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.more { padding: 10px 0; font-size: 12px; color: var(--muted); }

/* history */
.freq { flex: none; font-size: 13px; color: var(--muted); display: flex; align-items: center; gap: 2px; }
.freq svg { transition: transform .15s; }
.person.open .freq svg { transform: rotate(90deg); }
.row.clickable { cursor: pointer; }
.row.clickable:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.person .row { border-bottom: 0; }
.person { border-bottom: 1px solid var(--line); }
.person:last-child { border-bottom: 0; }
.seen-list { display: none; flex-direction: column; padding: 0 0 8px 46px; }
.person.open .seen-list { display: flex; }
.seen-item {
  border: 0; background: transparent; text-align: left; cursor: pointer;
  padding: 3px 0; font-size: 12px; color: var(--fg);
}
.seen-item:hover { text-decoration: underline; }
.danger-zone { margin-top: 16px; display: flex; justify-content: flex-end; }
`;
})(globalThis.StoryInsights = globalThis.StoryInsights || {});
