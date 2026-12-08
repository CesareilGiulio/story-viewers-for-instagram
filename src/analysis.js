// Splits viewers into groups using friendship_status, which Instagram returns
// for every viewer, and counts who shows up across saved stories.
(function (SI) {
  'use strict';

  // 'all' also includes viewers whose follow status Instagram didn't return
  const GROUPS = Object.freeze([
    { id: 'all', test: () => true, everyone: true },
    { id: 'notFollowingYou', test: (v) => !v.followedBy },
    { id: 'notFollowingBack', test: (v) => v.following && !v.followedBy },
    { id: 'youDontFollow', test: (v) => v.followedBy && !v.following },
  ]);

  const hasFriendship = (v) => typeof v.following === 'boolean' && typeof v.followedBy === 'boolean';

  // { all: [...], notFollowingYou: [...], notFollowingBack: [...], youDontFollow: [...], unknown: [...] }
  function groups(viewers) {
    const known = viewers.filter(hasFriendship);
    const res = { unknown: viewers.filter((v) => !hasFriendship(v)) };
    for (const g of GROUPS) res[g.id] = (g.everyone ? viewers : known).filter(g.test);
    return res;
  }

  // For each person, which saved stories they saw.
  // Returns { storyCount, rows: [{ user, count, likes, lastSeenAt, seen: [{ pk, takenAt, liked }] }] },
  // most frequent first; `seen` is newest first.
  function frequency(account) {
    const stories = Object.values(account.stories)
      .filter((s) => (s.viewerPks || []).length)
      .sort((a, b) => b.takenAt - a.takenAt);
    const counts = new Map();
    for (const s of stories) {
      const likes = new Set(s.likes || []);
      for (const pk of s.viewerPks) {
        const c = counts.get(pk) || { count: 0, likes: 0, lastSeenAt: 0, seen: [] };
        const liked = likes.has(pk);
        c.count++;
        if (liked) c.likes++;
        c.lastSeenAt = Math.max(c.lastSeenAt, s.takenAt);
        c.seen.push({ pk: s.pk, takenAt: s.takenAt, liked });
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
