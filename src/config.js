// Everything Instagram is likely to change lives here. When the extension stops
// working, this is usually the only file to update; tools/ig-recorder.js helps
// find the new values. Last checked 2026-12-07.
(function (SI) {
  'use strict';

  SI.config = Object.freeze(Object.assign({
    // headers the website sends with every call
    appId: '936619743392459',
    asbdId: '359341',

    // your active stories (GraphQL)
    storiesQuery: Object.freeze({
      path: '/api/graphql',
      docId: '39989351314045574',
      friendlyName: 'PolarisStoriesV3ReelPageStandaloneQuery',
      variables: (myUserId) => ({
        reel_ids_arr: [myUserId],
        __relay_internal__pv__PolarisCommunityNoteStoriesLabelEnabledrelayprovider: true,
      }),
    }),

    // viewers of one story (REST, paged with max_id)
    storyViewersPath: (mediaPk) => `/api/v1/media/${encodeURIComponent(mediaPk)}/list_reel_media_viewer/`,

    pauseMinMs: 1000,     // random pause between pages
    pauseMaxMs: 3000,
    backoffBaseMs: 15000, // on 429 / "please wait": 15 s, 30 s, 60 s, ...
    maxRetries: 5,
    maxPages: 200,

    storyLifetimeSec: 24 * 3600,
    viewersAvailableSec: 48 * 3600, // Instagram drops the viewer list after this
  }, globalThis.__storyInsightsConfig || {}));
})(globalThis.StoryInsights = globalThis.StoryInsights || {});
