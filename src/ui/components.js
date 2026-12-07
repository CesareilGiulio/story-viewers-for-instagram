/*
 * Story Viewers — componenti condivisi dall'interfaccia.
 */
(function (SI) {
  'use strict';

  const { h, icon } = SI.dom;
  const ROW_LIMIT = 1000;

  const profileUrl = (u) => `https://www.instagram.com/${encodeURIComponent(u.username)}/`;
  const norm = (s) => String(s || '').toLocaleLowerCase('it-IT').normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
  const matches = (u, q) => norm(u.username).includes(q) || norm(u.fullName).includes(q);
  const yesNo = (v) => (v === true ? 'si' : v === false ? 'no' : '');

  const USER_COLUMNS = [
    ['username', (u) => u.username],
    ['nome', (u) => u.fullName],
    ['profilo', profileUrl],
    ['ti_segue', (u) => yesNo(u.followedBy)],
    ['lo_segui', (u) => yesNo(u.following)],
    ['privato', (u) => yesNo(u.isPrivate)],
    ['verificato', (u) => yesNo(u.isVerified)],
    ['mi_piace', (u) => yesNo(!!u.hasLiked)],
  ];

  function avatar(u) {
    const placeholder = () => h('div', { class: 'avatar', 'aria-hidden': 'true', text: String(u.username || '?').charAt(0).toUpperCase() });
    if (!u.profilePicUrl) return placeholder();
    const img = h('img', { class: 'avatar', src: u.profilePicUrl, alt: '', loading: 'lazy', decoding: 'async' });
    img.addEventListener('error', () => img.replaceWith(placeholder()), { once: true });
    return img;
  }

  function userRow(u, { side = null, showFriendship = false } = {}) {
    const tags = [];
    if (showFriendship) {
      if (u.followedBy === true) tags.push('ti segue');
      else if (u.followedBy === false) tags.push('non ti segue');
      if (u.following === true) tags.push('lo segui');
    }
    if (u.hasLiked) tags.push('mi piace');
    if (u.isPrivate) tags.push('privato');

    return h('div', { class: 'row' },
      avatar(u),
      h('div', { class: 'row-main' },
        h('a', { class: 'uname', href: profileUrl(u), target: '_blank', rel: 'noopener noreferrer', title: 'Apri il profilo in una nuova scheda' },
          u.username,
          u.isVerified ? h('span', { class: 'verified', title: 'Account verificato', text: '✔' }) : null),
        u.fullName ? h('div', { class: 'fname', text: u.fullName }) : null,
        tags.length ? h('div', { class: 'tags', text: tags.join(' · ') }) : null),
      side);
  }

  /** Aggiunge le righe a una lista, fermandosi a ROW_LIMIT per non rallentare la pagina. */
  function appendRows(listEl, items, makeRow) {
    const frag = document.createDocumentFragment();
    for (const it of items.slice(0, ROW_LIMIT)) frag.appendChild(makeRow(it));
    listEl.appendChild(frag);
    if (items.length > ROW_LIMIT) {
      listEl.appendChild(h('div', { class: 'more', text: `Altri ${items.length - ROW_LIMIT} non mostrati: cerca o esporta in CSV.` }));
    }
  }

  function searchBox(value, onInput) {
    const input = h('input', {
      class: 'search-input', type: 'search', placeholder: 'Cerca', 'aria-label': 'Cerca', autocomplete: 'off', spellcheck: 'false',
    });
    input.value = value || '';
    input.addEventListener('input', () => onInput(input.value));
    return h('label', { class: 'search' }, icon('search', 16), input);
  }

  function csvButton(onClick) {
    return h('button', { class: 'btn', title: 'Esporta in CSV la lista mostrata', onclick: onClick }, icon('download', 16), 'CSV');
  }

  function notice(kind, text, ...extra) {
    return h('div', { class: `notice ${kind}`, role: kind === 'error' ? 'alert' : 'status' }, h('span', { text }), ...extra);
  }

  function emptyState(text) {
    return h('div', { class: 'empty', text });
  }

  SI.ui = Object.assign(SI.ui || {}, {
    profileUrl, norm, matches, USER_COLUMNS, avatar, userRow, appendRows, searchBox, csvButton, notice, emptyState,
  });
})(globalThis.StoryInsights = globalThis.StoryInsights || {});
