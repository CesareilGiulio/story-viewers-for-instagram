// Viewers tab: every saved story with all of its viewers, and a search across them.
// Stories start collapsed and their rows are only built when opened; while searching,
// only stories with a match are shown, already open.
(function (SI) {
  'use strict';

  const { h, clear, fmt } = SI.dom;
  const t = SI.t;

  const COLUMNS = () => [[t('colStory'), (r) => new Date(r.story.takenAt * 1000).toLocaleString(SI.i18n.locale)]]
    .concat(SI.ui.USER_COLUMNS.map(([label, get]) => [label, (r) => get(r.user)]));

  SI.ui.renderViewers = function renderViewers(panel, body) {
    const stories = Object.values(panel.account.stories)
      .filter((s) => (s.viewerPks || []).length)
      .sort((a, b) => b.takenAt - a.takenAt)
      .map((s) => ({ story: s, viewers: SI.storage.viewersOf(panel.account, s.pk) }));

    if (!stories.length) {
      body.append(SI.ui.emptyState(t('viewersEmpty')));
      return;
    }

    const summary = h('div', { class: 'summary' });
    const list = h('div');
    let visible = [];

    // `remember`: record open/closed in panel.viewersOpen (not for search results)
    const group = (item, users, open, remember) => {
      const rows = h('div', { class: 'list' });
      const fill = () => {
        if (rows.firstChild) return;
        SI.ui.appendRows(rows, users, (u) => SI.ui.userRow(u, { showFriendship: true }));
      };
      const count = users.length === item.viewers.length
        ? `${users.length} ${t('viewers', { n: users.length })}`
        : t('progress', { n: users.length, total: item.viewers.length });
      const details = h('details', {
        class: 'vgroup',
        open,
        ontoggle: () => {
          if (details.open) fill();
          if (!remember) return;
          if (details.open) panel.viewersOpen.add(item.story.pk); else panel.viewersOpen.delete(item.story.pk);
        },
      },
      h('summary', {},
        h('span', { class: 'vgroup-title', text: t('storyOf', { date: fmt.dateTime(item.story.takenAt) }) }),
        h('span', { class: 'muted small', text: ` · ${count}` })),
      rows);
      if (open) fill();
      return details;
    };

    const draw = () => {
      const q = SI.ui.norm(panel.viewersQuery);
      clear(list);
      clear(summary);
      if (!q) {
        visible = stories.map((it) => ({ ...it, users: it.viewers }));
        const people = new Set(stories.flatMap((it) => it.viewers.map((u) => u.pk))).size;
        summary.append(h('span', {},
          h('strong', { text: String(stories.length) }), ` ${t('stories', { n: stories.length })}, `,
          h('strong', { text: String(people) }), ` ${t('people', { n: people })}`));
        for (const it of visible) list.append(group(it, it.users, panel.viewersOpen.has(it.story.pk), true));
        return;
      }
      visible = stories
        .map((it) => ({ ...it, users: it.viewers.filter((u) => SI.ui.matches(u, q)) }))
        .filter((it) => it.users.length);
      summary.append(h('span', { text: t('foundIn', { n: visible.length, total: stories.length }) }));
      if (!visible.length) { list.append(SI.ui.emptyState(t('noResults'))); return; }
      for (const it of visible) list.append(group(it, it.users, true, false));
    };

    const exportCsv = () => {
      const rows = visible.flatMap((it) => it.users.map((user) => ({ story: it.story, user })));
      SI.csv.download(`story-viewers_${t('viewersFile')}_${fmt.fileDate(Date.now() / 1000)}.csv`, SI.csv.toCsv(COLUMNS(), rows));
    };

    body.append(
      summary,
      h('div', { class: 'group-desc', text: t('viewersDesc') }),
      h('div', { class: 'tools' },
        SI.ui.searchBox(panel.viewersQuery, (v) => { panel.viewersQuery = v; draw(); }),
        SI.ui.csvButton(exportCsv)),
      list);
    draw();
  };
})(globalThis.StoryInsights = globalThis.StoryInsights || {});
