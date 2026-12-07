# Instagram endpoints

Notes on the private web API calls the extension uses. Checked on 2026-12-07 with three recorder reports (Opera, Chromium 155). Instagram changes these without notice.

The three groups come from `friendship_status`, which Instagram returns for every viewer. The full follower and following lists aren't needed.

## Every call

| Header | Value |
|---|---|
| `X-IG-App-ID` | `936619743392459` |
| `X-ASBD-ID` | `359341` |
| `X-Requested-With` | `XMLHttpRequest` |
| `X-CSRFToken` | from the `csrftoken` cookie, read at request time |
| `X-IG-WWW-Claim` | from `sessionStorage['www-claim-v2']`, optional |

Your user id is in the `ds_user_id` cookie, which is readable. Calls are same-origin on `www.instagram.com` with `credentials: 'include'`.

## Page tokens

| Token | Where | Length |
|---|---|---|
| `fb_dtsg` | page scripts, `"DTSGInitialData",[],{"token":"…"}` | 84 chars |
| `lsd` | page scripts, `"LSD",[],{"token":"…"}` | 22 chars |

They match what the site itself sends. `require('DTSGInitialData')` and `require('LSD')` also work, but only in the page context; a content script has to read the script text.

`jazoest` is "2" followed by the sum of the character codes of `fb_dtsg`.

## Active stories

`POST /api/graphql`, form-encoded body, with headers `X-FB-LSD: <lsd>` and `X-FB-Friendly-Name: PolarisStoriesV3ReelPageStandaloneQuery`.

Minimal body that works:

| Field | Value |
|---|---|
| `fb_dtsg` | page token |
| `jazoest` | computed from `fb_dtsg` |
| `lsd` | page token |
| `fb_api_caller_class` | `RelayModern` |
| `fb_api_req_friendly_name` | `PolarisStoriesV3ReelPageStandaloneQuery` |
| `server_timestamps` | `true` |
| `doc_id` | `39989351314045574` |
| `variables` | `{"reel_ids_arr":["<myId>"],"__relay_internal__pv__PolarisCommunityNoteStoriesLabelEnabledrelayprovider":true}` |

Items are in `data.xdt_api__v1__feed__reels_media.reels_media[0].items[]`, each with `pk`, `taken_at`, `expiring_at`, `media_type` (2 = video), `viewer_count` and `image_versions2.candidates[]`.

The `doc_id` changes when Instagram ships a new build. To find the new one, run the recorder and open your story at step 2.

These don't work:

| Endpoint | Response |
|---|---|
| `GET /api/v1/feed/reels_media/?reel_ids=` | 500 |
| `GET /api/v1/feed/user/{id}/story/` | 404 |
| `GET /api/v1/archive/reel/day_shells/` | not JSON |

## Story viewers

Main path, no tokens: `GET /api/v1/media/{mediaPk}/list_reel_media_viewer/[?max_id=N]`

Fallback, the call the site makes: `POST` to the same URL with a form-encoded body:

| Field | Value |
|---|---|
| `include_blacklist_sample` | `true` |
| `max_id` | from page 2 on |
| `fb_dtsg` | page token |
| `jazoest` | computed from `fb_dtsg` |

`mediaPk` is the story `pk` (19 digits), without the `_ownerId` suffix.

Paging: `next_max_id` is a numeric offset. The first page has 20 items, the next ones 50 ("20", "70", …). The list ends when `next_max_id` is missing. `user_count` and `total_viewer_count` give the total.

Response:
- `users[]` has `pk`, `username`, `full_name`, `profile_pic_url`, `is_private`, `is_verified` and `friendship_status`;
- in `friendship_status`, `following` means you follow them and `followed_by` means they follow you (there's also `is_bestie`, `is_restricted` and more);
- `viewers[]` has `{ user, has_liked, reply_text, is_spam_viewer }`.

## Expired stories (24-48 h)

There's no usable list, since `day_shells` doesn't work. So the extension saves each story's `pk` while it's active and can fetch its viewers again until 48 hours have passed.

## Followers and following (not used)

Followers: `GET /api/v1/friendships/{myId}/followers/?count=12&search_surface=follow_list_page[&max_id=…]`. Returns `users[]`; `next_max_id` is an opaque cursor of about 90 chars; keep going while `has_more` is true. The first page also has `groups[]` (suggestions), to be ignored.

Following: `GET /api/v1/friendships/{myId}/following/?count=12[&max_id=…]`. Returns `users[]`; `next_max_id` is a numeric offset ("12", "24", …); keep going while `has_more` is true.

## Never call

`PolarisStoriesV3SeenMutation` (`doc_id` 26234228992942885): it marks the story as seen.
