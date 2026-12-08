// History tab: who watches your stories most often, and which stories each person saw.
(function (SI) {
  'use strict';

  const { h, clear, icon, fmt } = SI.dom;
  const t = SI.t;
  const yesNo = (v) => (v === true ? t('yes') : v === false ? t('no') : '');

  const HISTORY_COLUMNS = [
    [t('colUsername'), (r) => r.user.username],
    [t('colName'), (r) => r.user.fullName],
    [t('colProfile'), (r) => SI.ui.profileUrl(r.user)],
    [t('colSeen'), (r) => r.count],
    [t('colAnalyzed'), (r) => r.storyCount],
    [t('colLikes'), (r) => r.likes],
    [t('colLastSeen'), (r) => new Date(r.lastSeenAt * 1000).toLocaleString(SI.i18n.locale)],
    [t('colSeenStories'), (r) => r.seen.map((s) => new Date(s.takenAt * 1000).toLocaleString(SI.i18n.locale)).join(' | ')],
    [t('colFollowsYou'), (r) => yesNo(r.user.followedBy)],
    [t('colYouFollow'), (r) => yesNo(r.user.following)],
  ];

  function freqSide(r, total) {
    const title = t('freqTitle', {
      count: r.count,
      total,
      likes: r.likes ? t('freqLikes', { n: r.likes }) : '',
      date: fmt.dateTime(r.lastSeenAt),
    });
    return h('div', { class: 'freq', title }, `${r.count}/${total}`, icon('chevron', 14));
  }

  // One person: their row, plus the stories they saw, shown when the row is clicked.
  function personEntry(panel, r, total) {
    const row = SI.ui.userRow(r.user, { showFriendship: true, side: freqSide(r, total) });
    const stories = h('div', { class: 'seen-list' });
    const entry = h('div', { class: 'person' }, row, stories);

    const fill = () => {
      if (stories.firstChild) return;
      for (const s of r.seen) {
        stories.append(h('button', {
          class: 'seen-item',
          title: t('openStory'),
          onclick: () => panel.openAnalysis(s.pk, false),
        }, t('storyOf', { date: fmt.dateTime(s.takenAt) }), s.liked ? h('span', { class: 'muted', text: ` · ${t('liked')}` }) : null));
      }
    };
    const setOpen = (open) => {
      entry.classList.toggle('open', open);
      row.setAttribute('aria-expanded', String(open));
      if (open) { fill(); panel.historyOpen.add(r.user.pk); } else panel.historyOpen.delete(r.user.pk);
    };

    row.classList.add('clickable');
    row.setAttribute('role', 'button');
    row.setAttribute('tabindex', '0');
    row.addEventListener('click', (e) => {
      if (e.target.closest('a')) return; // the username still opens the profile
      setOpen(!entry.classList.contains('open'));
    });
    row.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.target.closest('a')) setOpen(!entry.classList.contains('open'));
    });
    setOpen(panel.historyOpen.has(r.user.pk));
    return entry;
  }

  SI.ui.renderHistory = function renderHistory(panel, body) {
    const data = SI.analysis.frequency(panel.account);
    if (!data.storyCount) {
      body.append(SI.ui.emptyState(t('historyEmpty')));
      return;
    }

    body.append(h('div', { class: 'summary' },
      h('span', {},
        h('strong', { text: String(data.storyCount) }), ` ${t('stories', { n: data.storyCount })}, `,
        h('strong', { text: String(data.rows.length) }), ` ${t('people', { n: data.rows.length })}`)));

    const list = h('div', { class: 'list' });
    let visible = data.rows;
    const draw = () => {
      const q = SI.ui.norm(panel.historyQuery);
      visible = q ? data.rows.filter((r) => SI.ui.matches(r.user, q)) : data.rows;
      clear(list);
      if (!visible.length) { list.append(SI.ui.emptyState(t('noResults'))); return; }
      SI.ui.appendRows(list, visible, (r) => personEntry(panel, r, data.storyCount));
    };

    const exportCsv = () => {
      const rows = visible.map((r) => ({ ...r, storyCount: data.storyCount }));
      SI.csv.download(`story-viewers_${t('historyFile')}_${fmt.fileDate(Date.now() / 1000)}.csv`, SI.csv.toCsv(HISTORY_COLUMNS, rows));
    };

    const clearAll = async () => {
      if (!window.confirm(t('clearConfirm', { n: data.storyCount }))) return;
      try {
        panel.account = await SI.storage.clear(panel.owner);
        panel.historyQuery = '';
        panel.historyOpen.clear();
        panel.render();
      } catch (e) {
        body.prepend(SI.ui.notice('error', t('clearFailed', { msg: e && e.message ? e.message : e })));
      }
    };

    body.append(
      h('div', { class: 'group-desc', text: t('historyDesc') }),
      h('div', { class: 'tools' },
        SI.ui.searchBox(panel.historyQuery, (v) => { panel.historyQuery = v; draw(); }),
        SI.ui.csvButton(exportCsv)),
      list,
      h('div', { class: 'danger-zone' },
        h('button', { class: 'btn danger', onclick: clearAll }, icon('trash', 16), t('clearHistory'))));
    draw();
  };
})(globalThis.StoryInsights = globalThis.StoryInsights || {});
