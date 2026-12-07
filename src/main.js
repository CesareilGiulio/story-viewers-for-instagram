// Entry point: adds the button and panel to the top frame.
(function (SI) {
  'use strict';

  if (window.top !== window) return;

  const HOST_ID = 'story-insights-host';

  function start() {
    // after an extension reload the old version's panel is still in the page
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
