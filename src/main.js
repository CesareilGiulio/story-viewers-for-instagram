/*
 * Story Viewers — avvio.
 */
(function (SI) {
  'use strict';

  if (window.top !== window) return;

  const HOST_ID = 'story-insights-host';

  function start() {
    // dopo un aggiornamento dell'estensione resta il pannello della versione precedente: lo tolgo
    const old = document.getElementById(HOST_ID);
    if (old) old.remove();

    const host = document.createElement('div');
    host.id = HOST_ID;
    document.documentElement.appendChild(host);
    SI.panel = new SI.ui.Panel(host);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})(globalThis.StoryInsights = globalThis.StoryInsights || {});
