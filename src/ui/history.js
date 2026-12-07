/*
 * Story Viewers — vista "Storico": chi guarda piu' spesso le tue storie.
 */
(function (SI) {
  'use strict';

  const { h, clear, icon, fmt } = SI.dom;

  const HISTORY_COLUMNS = [
    ['username', (r) => r.user.username],
    ['nome', (r) => r.user.fullName],
    ['profilo', (r) => SI.ui.profileUrl(r.user)],
    ['storie_viste', (r) => r.count],
    ['storie_analizzate', (r) => r.storyCount],
    ['mi_piace', (r) => r.likes],
    ['ultima_storia_vista', (r) => new Date(r.lastSeenAt * 1000).toLocaleString('it-IT')],
    ['ti_segue', (r) => (r.user.followedBy === true ? 'si' : r.user.followedBy === false ? 'no' : '')],
    ['lo_segui', (r) => (r.user.following === true ? 'si' : r.user.following === false ? 'no' : '')],
  ];

  function freqSide(r, total) {
    const title = `Ha visto ${r.count} delle ${total} storie analizzate` +
      (r.likes ? `, con mi piace su ${r.likes}` : '') + `. Ultima: ${fmt.dateTime(r.lastSeenAt)}`;
    return h('div', { class: 'freq', title, text: `${r.count}/${total}` });
  }

  SI.ui.renderHistory = function renderHistory(panel, body) {
    const data = SI.analysis.frequency(panel.account);
    if (!data.storyCount) {
      body.append(SI.ui.emptyState('Vuoto. Qui finiscono le storie che analizzi, anche dopo che scadono.'));
      return;
    }

    body.append(h('div', { class: 'summary' },
      h('span', {}, h('strong', { text: String(data.storyCount) }), data.storyCount === 1 ? ' storia, ' : ' storie, ',
        h('strong', { text: String(data.rows.length) }), data.rows.length === 1 ? ' persona' : ' persone')));

    const list = h('div', { class: 'list' });
    let visible = data.rows;
    const draw = () => {
      const q = SI.ui.norm(panel.historyQuery);
      visible = q ? data.rows.filter((r) => SI.ui.matches(r.user, q)) : data.rows;
      clear(list);
      if (!visible.length) { list.append(SI.ui.emptyState('Nessun risultato.')); return; }
      SI.ui.appendRows(list, visible, (r) => SI.ui.userRow(r.user, { showFriendship: true, side: freqSide(r, data.storyCount) }));
    };

    const exportCsv = () => {
      const rows = visible.map((r) => ({ ...r, storyCount: data.storyCount }));
      SI.csv.download(`story-viewers_storico_${fmt.fileDate(Date.now() / 1000)}.csv`, SI.csv.toCsv(HISTORY_COLUMNS, rows));
    };

    const clearAll = async () => {
      const ok = window.confirm(`Cancellare lo storico (${data.storyCount} ${data.storyCount === 1 ? 'storia' : 'storie'})? Non si può annullare.`);
      if (!ok) return;
      try {
        panel.account = await SI.storage.clear(panel.owner);
        panel.historyQuery = '';
        panel.render();
      } catch (e) {
        body.prepend(SI.ui.notice('error', `Non sono riuscito a cancellare: ${e && e.message ? e.message : e}`));
      }
    };

    body.append(
      h('div', { class: 'group-desc', text: 'Quante delle storie analizzate ha visto ciascuno.' }),
      h('div', { class: 'tools' },
        SI.ui.searchBox(panel.historyQuery, (v) => { panel.historyQuery = v; draw(); }),
        SI.ui.csvButton(exportCsv)),
      list,
      h('div', { class: 'danger-zone' },
        h('button', { class: 'btn danger', onclick: clearAll }, icon('trash', 16), 'Cancella storico')));
    draw();
  };
})(globalThis.StoryInsights = globalThis.StoryInsights || {});
