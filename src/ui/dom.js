// Small DOM helpers. No innerHTML anywhere: names and text come from Instagram.
(function (SI) {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';

  function append(el, children) {
    for (const c of children.flat(Infinity)) {
      if (c == null || c === false) continue;
      el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return el;
  }

  // h('div', { class: 'x', onclick: fn, text: 'hi' }, ...children)
  function h(tag, props, ...children) {
    const el = document.createElement(tag);
    if (props) {
      for (const [k, v] of Object.entries(props)) {
        if (v == null || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k === 'style') Object.assign(el.style, v);
        else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
        else if (v === true) el.setAttribute(k, '');
        else el.setAttribute(k, String(v));
      }
    }
    return append(el, children);
  }

  function clear(el) {
    while (el.firstChild) el.removeChild(el.firstChild);
    return el;
  }

  const ICONS = {
    eye: ['M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z', 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'],
    close: ['M6 6l12 12', 'M18 6L6 18'],
    back: ['M15 5l-7 7 7 7'],
    chevron: ['M9 6l6 6-6 6'],
    refresh: ['M20 12a8 8 0 1 1-2.34-5.66', 'M20 4v5h-5'],
    download: ['M12 4v11', 'M8 11l4 4 4-4', 'M5 19h14'],
    search: ['M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z', 'M16.5 16.5L21 21'],
    trash: ['M4 7h16', 'M10 7V4h4v3', 'M6 7l1 13h10l1-13'],
    image: ['M4 5h16v14H4z', 'M4 16l5-5 4 4 3-3 4 4'],
  };

  function icon(name, size = 18) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    for (const d of ICONS[name] || []) {
      const p = document.createElementNS(SVG_NS, 'path');
      p.setAttribute('d', d);
      svg.appendChild(p);
    }
    return svg;
  }

  const t = SI.t;
  const dtf = new Intl.DateTimeFormat(SI.i18n.locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const fmt = {
    dateTime: (sec) => dtf.format(new Date(sec * 1000)),
    fileDate(sec) { // local time, e.g. 20261207-2117
      const d = new Date(sec * 1000);
      const p = (n) => String(n).padStart(2, '0');
      return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
    },
    duration(sec) {
      const a = Math.max(0, Math.abs(sec));
      if (a < 3600) return `${Math.max(1, Math.round(a / 60))} ${t('unitMin')}`;
      if (a < 86400) return `${Math.round(a / 3600)} ${t('unitHour')}`;
      return `${Math.round(a / 86400)} ${t('unitDay')}`;
    },
    relative(sec) {
      const d = sec - Date.now() / 1000;
      if (Math.abs(d) < 60) return t('now');
      return d > 0 ? t('inTime', { d: fmt.duration(d) }) : t('ago', { d: fmt.duration(d) });
    },
  };

  SI.dom = { h, clear, append, icon, fmt };
})(globalThis.StoryInsights = globalThis.StoryInsights || {});
