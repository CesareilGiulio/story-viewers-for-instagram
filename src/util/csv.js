// CSV export. Uses ";" where the system writes decimals with a comma (Excel
// expects it there) and "," elsewhere. The BOM keeps accents right in Excel.
(function (SI) {
  'use strict';

  const SEP = (1.5).toLocaleString(navigator.language).includes(',') ? ';' : ',';

  function cell(value) {
    let s = value == null ? '' : String(value);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // stop Excel from reading it as a formula
    return /[";,\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  // columns: [[header, row => value], ...]
  function toCsv(columns, rows) {
    const lines = [columns.map(([label]) => cell(label)).join(SEP)];
    for (const r of rows) lines.push(columns.map(([, get]) => cell(get(r))).join(SEP));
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
