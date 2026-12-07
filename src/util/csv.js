/*
 * Story Viewers — esportazione CSV.
 * Separatore ";" e BOM UTF-8: Excel in italiano lo apre direttamente con accenti corretti.
 */
(function (SI) {
  'use strict';

  function cell(value) {
    let s = value == null ? '' : String(value);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // evita che Excel lo interpreti come formula
    return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  /** @param {[string, (row: any) => any][]} columns  coppie [intestazione, funzione] */
  function toCsv(columns, rows) {
    const lines = [columns.map(([label]) => cell(label)).join(';')];
    for (const r of rows) lines.push(columns.map(([, get]) => cell(get(r))).join(';'));
    return '﻿' + lines.join('\r\n');
  }

  function download(filename, text) {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.documentElement.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  SI.csv = { toCsv, download };
})(globalThis.StoryInsights = globalThis.StoryInsights || {});
