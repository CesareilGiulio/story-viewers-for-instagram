# Endpoint rilevati (Fase 1)

Fonte: tre report del registratore del 2026-12-07 (ore 22:47, 22:53 e 23:00), Opera su Chromium 155.

## Decisione

I 3 gruppi si calcolano da `friendship_status`, che Instagram restituisce per ogni visualizzatore. La lista completa di follower e seguiti non serve per l'analisi (decisione dell'utente del 2026-12-07).

## Comuni a tutte le chiamate

| Header | Valore |
|---|---|
| `X-IG-App-ID` | `936619743392459` |
| `X-ASBD-ID` | `359341` |
| `X-Requested-With` | `XMLHttpRequest` |
| `X-CSRFToken` | dal cookie `csrftoken`, letto al momento della richiesta |
| `X-IG-WWW-Claim` | da `sessionStorage['www-claim-v2']`, facoltativo |

- Il mio user id si legge dal cookie `ds_user_id`, che risulta leggibile.
- Le chiamate sono same-origin su `www.instagram.com` con `credentials: 'include'`.

## Token della pagina: CONFERMATO

| Token | Dove si trova | Lunghezza |
|---|---|---|
| `fb_dtsg` | negli script della pagina, `"DTSGInitialData",[],{"token":"…"}` | 84 caratteri |
| `lsd` | negli script della pagina, `"LSD",[],{"token":"…"}` | 22 caratteri |

- `fb_dtsg` e `lsd` coincidono con quelli inviati dal sito.
- Si trovano anche con `require('DTSGInitialData')` e `require('LSD')`, ma solo nel contesto della pagina: un content script deve usare il testo degli script.
- `jazoest` = "2" + la somma dei codici dei caratteri di `fb_dtsg`. Verificato.

## Elenco storie attive: CONFERMATO

`POST /api/graphql`, con corpo `application/x-www-form-urlencoded` e questi header:

| Header | Valore |
|---|---|
| `X-FB-LSD` | `lsd` |
| `X-FB-Friendly-Name` | `PolarisStoriesV3ReelPageStandaloneQuery` |

Corpo minimo, verificato funzionante:

| Campo | Valore |
|---|---|
| `fb_dtsg` | token della pagina |
| `jazoest` | calcolato da `fb_dtsg` |
| `lsd` | token della pagina |
| `fb_api_caller_class` | `RelayModern` |
| `fb_api_req_friendly_name` | `PolarisStoriesV3ReelPageStandaloneQuery` |
| `server_timestamps` | `true` |
| `doc_id` | `39989351314045574` |
| `variables` | `{"reel_ids_arr":["<mioId>"],"__relay_internal__pv__PolarisCommunityNoteStoriesLabelEnabledrelayprovider":true}` |

- Gli elementi sono in `data.xdt_api__v1__feed__reels_media.reels_media[0].items[]`, ognuno con `pk`, `taken_at`, `expiring_at`, `media_type` (2 = video), `viewer_count` e `image_versions2.candidates[]`.
- Il `doc_id` cambia quando Instagram aggiorna il sito. Se la query smette di funzionare, il registratore lo ritrova: fase 3, apri la tua storia.
- Endpoint che **non** funzionano:

| Endpoint | Risposta |
|---|---|
| `GET /api/v1/feed/reels_media/?reel_ids=` | 500 |
| `GET /api/v1/feed/user/{id}/story/` | 404 |
| `GET /api/v1/archive/reel/day_shells/` | non JSON |

## Visualizzatori: CONFERMATO

**Percorso principale**, senza token: `GET /api/v1/media/{mediaPk}/list_reel_media_viewer/[?max_id=N]`

**Riserva**, la stessa chiamata che usa il sito: `POST` allo stesso URL, con corpo `application/x-www-form-urlencoded`:

| Campo | Valore |
|---|---|
| `include_blacklist_sample` | `true` |
| `max_id` | dalla 2ª pagina in poi |
| `fb_dtsg` | token della pagina |
| `jazoest` | calcolato da `fb_dtsg` |

- `mediaPk` è il `pk` della storia (19 cifre), senza il suffisso `_ownerId`.
- **Paginazione:** `next_max_id` è un offset numerico. La prima pagina ha 20 elementi, le successive 50 ("20" → "70" → …). La lista finisce quando `next_max_id` manca. `user_count` e `total_viewer_count` danno il totale.
- **Dati:**
  - `users[]` contiene `pk`, `username`, `full_name`, `profile_pic_url`, `is_private`, `is_verified` e `friendship_status`.
  - In `friendship_status`: `following` vuol dire che lo segui tu, `followed_by` che ti segue. Ci sono anche `is_bestie`, `is_restricted` e altri campi.
  - `viewers[]` contiene `{ user, has_liked, reply_text, is_spam_viewer }`.

## Storie scadute (24-48 h)

Non esiste un elenco utilizzabile, perché `day_shells` non funziona. Soluzione per l'estensione:

1. Salvare nello storico il `pk` di ogni storia mentre è attiva.
2. Riscaricarne i visualizzatori con l'endpoint sopra finché non sono passate 48 ore.

## Follower e seguiti: CONFERMATI (non usati per l'analisi)

**Follower:** `GET /api/v1/friendships/{mioId}/followers/?count=12&search_surface=follow_list_page[&max_id=…]`

- `users[]`.
- Il cursore `next_max_id` è opaco, di circa 90 caratteri. Si continua finché `has_more` è true.
- La prima pagina contiene anche `groups[]` (gruppi suggeriti): va ignorato.

**Seguiti:** `GET /api/v1/friendships/{mioId}/following/?count=12[&max_id=…]`

- `users[]`.
- `next_max_id` è un offset numerico ("12", "24"…). Si continua finché `has_more` è true.

## Da non chiamare mai

`PolarisStoriesV3SeenMutation` (`doc_id` 26234228992942885) segna la storia come vista.
