/*
 * Story Viewers — configurazione.
 * Tutto cio' che Instagram puo' cambiare sta qui: se un giorno l'estensione
 * smette di funzionare, quasi sempre basta aggiornare questo file
 * (i valori si ritrovano con il registratore in discovery/ig-recorder.js).
 * Valori verificati il 2026-12-07.
 */
(function (SI) {
  'use strict';

  SI.config = Object.freeze(Object.assign({
    // header fissi che il sito web invia a ogni chiamata
    appId: '936619743392459',
    asbdId: '359341',

    // elenco delle mie storie attive (GraphQL)
    storiesQuery: Object.freeze({
      path: '/api/graphql',
      docId: '39989351314045574',
      friendlyName: 'PolarisStoriesV3ReelPageStandaloneQuery',
      variables: (myUserId) => ({
        reel_ids_arr: [myUserId],
        __relay_internal__pv__PolarisCommunityNoteStoriesLabelEnabledrelayprovider: true,
      }),
    }),

    // visualizzatori di una storia (REST, paginato con max_id)
    storyViewersPath: (mediaPk) => `/api/v1/media/${encodeURIComponent(mediaPk)}/list_reel_media_viewer/`,

    // ritmo delle richieste
    pauseMinMs: 1000,     // pausa casuale tra una pagina e l'altra: 1-3 s
    pauseMaxMs: 3000,
    backoffBaseMs: 15000, // su 429 / "please wait": 15 s, 30 s, 60 s, 120 s, 240 s
    maxRetries: 5,
    maxPages: 200,

    // durata delle storie e della lista visualizzatori
    storyLifetimeSec: 24 * 3600,
    viewersAvailableSec: 48 * 3600,
  }, globalThis.__storyInsightsConfig || {}));
})(globalThis.StoryInsights = globalThis.StoryInsights || {});
