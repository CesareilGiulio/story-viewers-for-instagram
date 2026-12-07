/*
 * Story Viewers — analisi.
 * I gruppi si basano su friendship_status, che Instagram restituisce per ogni visualizzatore.
 */
(function (SI) {
  'use strict';

  const GROUPS = Object.freeze([
    {
      id: 'nonTiSegue',
      short: 'Non ti segue',
      title: 'Ha visto ma non ti segue',
      description: 'Hanno visto la storia ma non ti seguono.',
      test: (v) => !v.followedBy,
    },
    {
      id: 'nonRicambia',
      short: 'Non ricambia',
      title: 'Non ricambia',
      description: 'Li segui, ma loro non seguono te.',
      test: (v) => v.following && !v.followedBy,
    },
    {
      id: 'nonLoSegui',
      short: 'Non lo segui',
      title: 'Ti segue ma non lo segui',
      description: 'Ti seguono, ma tu non segui loro.',
      test: (v) => v.followedBy && !v.following,
    },
  ]);

  const hasFriendship = (v) => typeof v.following === 'boolean' && typeof v.followedBy === 'boolean';

  /** @returns {{nonTiSegue: Viewer[], nonRicambia: Viewer[], nonLoSegui: Viewer[], unknown: Viewer[]}} */
  function groups(viewers) {
    const known = viewers.filter(hasFriendship);
    const res = { unknown: viewers.filter((v) => !hasFriendship(v)) };
    for (const g of GROUPS) res[g.id] = known.filter(g.test);
    return res;
  }

  /**
   * Chi guarda piu' spesso: per ogni persona, in quante storie salvate compare.
   * @returns {{storyCount: number, rows: {user, count, likes, lastSeenAt}[]}}
   */
  function frequency(account) {
    const stories = Object.values(account.stories).filter((s) => (s.viewerPks || []).length);
    const counts = new Map();
    for (const s of stories) {
      const likes = new Set(s.likes || []);
      for (const pk of s.viewerPks) {
        const c = counts.get(pk) || { count: 0, likes: 0, lastSeenAt: 0 };
        c.count++;
        if (likes.has(pk)) c.likes++;
        c.lastSeenAt = Math.max(c.lastSeenAt, s.takenAt);
        counts.set(pk, c);
      }
    }
    const rows = [...counts.entries()]
      .filter(([pk]) => account.users[pk])
      .map(([pk, c]) => ({ user: account.users[pk], ...c }))
      .sort((a, b) => b.count - a.count || b.lastSeenAt - a.lastSeenAt ||
        String(a.user.username).localeCompare(String(b.user.username)));
    return { storyCount: stories.length, rows };
  }

  SI.analysis = { GROUPS, groups, frequency };
})(globalThis.StoryInsights = globalThis.StoryInsights || {});
