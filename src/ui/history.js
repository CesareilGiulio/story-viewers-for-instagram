// History tab: who watches your stories most often.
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
    return h('div', { class: 'freq', title, text: `${r.count}/${total}` });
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
      SI.ui.appendRows(list, visible, (r) => SI.ui.userRow(r.user, { showFriendship: true, side: freqSide(r, data.storyCount) }));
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
