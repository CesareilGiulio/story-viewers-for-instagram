// Saved history, in chrome.storage.local only.
// One key per Instagram account, "si:acct:<userId>":
//   { v: 1,
//     stories: { [pk]: { pk, takenAt, expiringAt, mediaType, thumbnail, viewerCount,
//                        viewerPks, likes, totalReported, lastFetchedAt } },
//     users:   { [pk]: { pk, username, fullName, profilePicUrl, isPrivate, isVerified,
//                        following, followedBy, updatedAt } } }
// Viewers of a story add up across fetches; follow data is from the latest fetch.
(function (SI) {
  'use strict';

  const VERSION = 1;
  const key = (owner) => `si:acct:${owner}`;
  const empty = () => ({ v: VERSION, stories: {}, users: {} });
  const nowSec = () => Math.floor(Date.now() / 1000);

  async function load(owner) {
    const r = await chrome.storage.local.get(key(owner));
    const d = r[key(owner)];
    if (!d || d.v !== VERSION || typeof d.stories !== 'object' || typeof d.users !== 'object') return empty();
    return d;
  }

  async function update(owner, mutate) {
    const d = await load(owner); // re-read right before writing, so other tabs' changes aren't lost
    mutate(d);
    await chrome.storage.local.set({ [key(owner)]: d });
    return d;
  }

  function storyMeta(s, old = {}) {
    return {
      viewerPks: [],
      likes: [],
      ...old,
      pk: String(s.pk),
      takenAt: s.takenAt ?? old.takenAt,
      expiringAt: s.expiringAt ?? old.expiringAt,
      mediaType: s.mediaType ?? old.mediaType ?? null,
      thumbnail: s.thumbnail || old.thumbnail || null,
      viewerCount: s.viewerCount ?? old.viewerCount ?? null,
    };
  }

  // Keep active stories so they can still be found after they expire.
  function upsertStories(owner, stories) {
    return update(owner, (d) => {
      for (const s of stories) d.stories[s.pk] = storyMeta(s, d.stories[s.pk]);
    });
  }

  function saveViewers(owner, story, viewers, total) {
    return update(owner, (d) => {
      const t = nowSec();
      const s = storyMeta(story, d.stories[story.pk]);
      const seen = new Set(s.viewerPks);
      const likes = new Set(s.likes);
      for (const v of viewers) {
        seen.add(v.pk);
        if (v.hasLiked) likes.add(v.pk);
        d.users[v.pk] = {
          pk: v.pk,
          username: v.username,
          fullName: v.fullName,
          profilePicUrl: v.profilePicUrl,
          isPrivate: v.isPrivate,
          isVerified: v.isVerified,
          following: v.following,
          followedBy: v.followedBy,
          updatedAt: t,
        };
      }
      s.viewerPks = [...seen];
      s.likes = [...likes];
      s.totalReported = total ?? s.totalReported ?? null;
      s.lastFetchedAt = t;
      d.stories[s.pk] = s;
    });
  }

  function viewersOf(account, pk) {
    const s = account.stories[pk];
    if (!s) return [];
    const likes = new Set(s.likes || []);
    return (s.viewerPks || [])
      .map((vpk) => account.users[vpk] && { ...account.users[vpk], hasLiked: likes.has(vpk) })
      .filter(Boolean);
  }

  async function clear(owner) {
    await chrome.storage.local.remove(key(owner));
    return empty();
  }

  SI.storage = { load, upsertStories, saveViewers, viewersOf, clear };
})(globalThis.StoryInsights = globalThis.StoryInsights || {});
