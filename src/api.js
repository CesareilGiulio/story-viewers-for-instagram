/*
 * Story Viewers — API interna di Instagram.
 * E' l'UNICO file che conosce endpoint e formato delle risposte: il resto
 * dell'estensione lavora solo sugli oggetti normalizzati restituiti qui.
 *
 *   Story  = { pk, takenAt, expiringAt, mediaType, viewerCount, thumbnail }
 *   Viewer = { pk, username, fullName, profilePicUrl, isPrivate, isVerified,
 *              following, followedBy, hasLiked }
 *            following  = lo segui tu        (null se Instagram non lo dice)
 *            followedBy = ti segue           (null se Instagram non lo dice)
 */
(function (SI) {
  'use strict';

  const C = SI.config;
  const { IgError, igFetch, pageToken, jazoest, randomPause, readCookie } = SI.http;

  function getMyUserId() {
    const id = readCookie('ds_user_id');
    if (!id) throw new IgError('Non risulti collegato a Instagram.');
    return id;
  }

  function requirePageToken(name) {
    const t = pageToken(name);
    if (!t) throw new IgError('Ricarica la pagina (F5) e riprova.');
    return t;
  }

  /** Le mie storie attive, dalla piu' recente. */
  async function getMyStories({ signal } = {}) {
    const me = getMyUserId();
    const q = C.storiesQuery;
    const dtsg = requirePageToken('DTSGInitialData');
    const lsd = requirePageToken('LSD');
    const json = await igFetch(q.path, {
      method: 'POST',
      signal,
      headers: { 'X-FB-LSD': lsd, 'X-FB-Friendly-Name': q.friendlyName },
      form: {
        fb_dtsg: dtsg,
        jazoest: jazoest(dtsg),
        lsd,
        fb_api_caller_class: 'RelayModern',
        fb_api_req_friendly_name: q.friendlyName,
        variables: JSON.stringify(q.variables(me)),
        server_timestamps: 'true',
        doc_id: q.docId,
      },
    });
    const root = json.data && json.data.xdt_api__v1__feed__reels_media;
    if (!root) throw new IgError('Risposta inattesa da Instagram per l\'elenco delle storie: forse e\' cambiato qualcosa (vedi config.js).');
    return (root.reels_media || [])
      .flatMap((reel) => reel.items || [])
      .filter((it) => it && it.pk && it.taken_at)
      .map(normalizeStory)
      .sort((a, b) => b.takenAt - a.takenAt);
  }

  function normalizeStory(it) {
    const cands = (it.image_versions2 && it.image_versions2.candidates) || [];
    const smallest = cands.reduce((best, c) => (!best || (c.width || 9999) < (best.width || 9999) ? c : best), null);
    const takenAt = Number(it.taken_at);
    return {
      pk: String(it.pk),
      takenAt,
      expiringAt: Number(it.expiring_at) || takenAt + C.storyLifetimeSec,
      mediaType: it.media_type === 2 ? 'video' : 'foto',
      viewerCount: typeof it.viewer_count === 'number' ? it.viewer_count : null,
      thumbnail: smallest && smallest.url ? smallest.url : null,
    };
  }

  function normalizeViewer(entry) {
    const u = entry && entry.user ? entry.user : entry;
    const fs = u && u.friendship_status ? u.friendship_status : null;
    return {
      pk: String(u.pk || u.id),
      username: u.username,
      fullName: u.full_name || '',
      profilePicUrl: u.profile_pic_url || '',
      isPrivate: !!u.is_private,
      isVerified: !!u.is_verified,
      following: fs && typeof fs.following === 'boolean' ? fs.following : null,
      followedBy: fs && typeof fs.followed_by === 'boolean' ? fs.followed_by : null,
      hasLiked: !!(entry && entry.has_liked),
    };
  }

  /**
   * Tutti i visualizzatori di una storia (meno di 48 h).
   * Prima prova la GET senza token; se Instagram la rifiuta alla prima pagina
   * passa alla POST con fb_dtsg, la stessa che usa il sito.
   * @returns {Promise<{viewers: Viewer[], total: number|null}>}
   */
  async function getStoryViewers(mediaPk, { signal, onProgress, onWait } = {}) {
    const path = C.storyViewersPath(mediaPk);
    const byPk = new Map();
    let maxId = null;
    let total = null;
    let usePost = false;

    for (let page = 0; page < C.maxPages; page++) {
      if (page) await randomPause(signal);
      let json = null;
      if (!usePost) {
        try {
          json = await igFetch(maxId ? `${path}?max_id=${encodeURIComponent(maxId)}` : path, { signal, onWait });
        } catch (e) {
          const canFallback = page === 0 && e instanceof IgError && e.status >= 400 && e.status < 500 && e.status !== 429;
          if (!canFallback) throw e;
          usePost = true;
        }
      }
      if (usePost) {
        const dtsg = requirePageToken('DTSGInitialData');
        const form = { include_blacklist_sample: 'true', fb_dtsg: dtsg, jazoest: jazoest(dtsg) };
        if (maxId) form.max_id = maxId;
        json = await igFetch(path, { method: 'POST', form, signal, onWait });
      }

      const list = Array.isArray(json.viewers) && json.viewers.length ? json.viewers : (json.users || []);
      for (const entry of list) {
        const v = normalizeViewer(entry);
        if (v.username && !byPk.has(v.pk)) byPk.set(v.pk, v);
      }
      total = json.user_count ?? json.total_viewer_count ?? total;
      if (onProgress) onProgress(byPk.size, total);

      maxId = json.next_max_id != null && json.next_max_id !== '' ? String(json.next_max_id) : null;
      if (!maxId) break;
    }
    return { viewers: [...byPk.values()], total };
  }

  SI.api = { getMyUserId, getMyStories, getStoryViewers };
})(globalThis.StoryInsights = globalThis.StoryInsights || {});
