# Story Viewers & Followers Check for Instagram

A Chrome and Opera extension that shows who viewed your Instagram stories, and which of those people don't follow you, don't follow back, or aren't followed by you.

It runs inside instagram.com with the login you already have, so there's no password to enter and no server involved. Your history is kept in the browser.

Not affiliated with Instagram or Meta.

## Install

The extension isn't on any store yet, so you load it from a folder.

1. Download this repo (**Code → Download ZIP**) and unzip it somewhere it can stay, for example in Documents. The browser reads it from there, so don't move or delete it afterwards.
2. Open `chrome://extensions` (or `opera://extensions`, `edge://extensions`, `brave://extensions`).
3. Turn on **Developer mode**.
4. Click **Load unpacked** and pick the folder that contains `manifest.json`.
5. Open instagram.com, or reload it if it was already open.

A round button with an eye shows up in the bottom right corner.

Developer mode has to stay on, or the browser disables the extension. Opera may warn you about it; that's expected for extensions loaded from a folder.

## Use

The button opens a panel with three tabs.

**Stories** lists your stories:

- the ones still online;
- the ones that expired less than 48 hours ago, which Instagram still shows viewers for;
- older ones, if you analyzed them in time.

Click **Analyze** on a story to download all of its viewers. You can stop it with **Cancel**. When it's done, the viewers are split into three groups:

- **Don't follow you**: saw the story but don't follow you;
- **Don't follow back**: you follow them, they don't follow you;
- **You don't follow**: they follow you, you don't follow them.

Each list can be searched by username or name and exported to CSV.

Analyzing the same story again adds new viewers to the ones already saved.

**Viewers** lists every story you've analyzed with everyone who saw it. Click a story to expand it. Type a name in the search box to see which of your stories that person watched; the CSV export includes the story date.

**History** combines every story you've analyzed and shows how many each person saw, e.g. 3/4. That's where you see who watches all the time.

Instagram only shows viewers for 48 hours after posting. If you want to keep them, analyze the story within that time.

The panel is in English, or in Italian if Instagram is set to Italian.

## Privacy

The extension only talks to instagram.com, and only when you use it. It reads cookies and tokens when it makes a request, like the site does, and never stores them.

What it saves, in `chrome.storage.local` and per Instagram account: the stories you analyzed and who viewed them (username, name, profile picture URL, and whether you follow each other).

To delete it all, use **Clear history** in the History tab, or remove the extension.

### Request pace

- There's a random 1-3 second pause between pages of viewers.
- The story list reloads at most every 5 minutes, unless you click Refresh.
- If Instagram asks to slow down, the extension waits 15 seconds, then 30, 60 and so on, and gives up after 5 tries.

This uses the website's internal API, not an official one. Instagram's terms don't allow tools like this, so use it sparingly and at your own risk.

## Updating

After changing the files, click the reload icon on the extension's card in `chrome://extensions`, then reload Instagram. Your history stays.

## Troubleshooting

**The button doesn't show up.** Reload the page. If it's still missing, check that the extension is enabled. It only runs on www.instagram.com.

**"You're not logged in to Instagram" or "Session expired".** Log in again and reload the page.

**"Instagram is asking to slow down".** The extension retries by itself. If it stops, wait a few minutes.

**An expired story can't be analyzed.** The 48 hours are over. Whatever you saved before is still there.

**Some profile pictures show just a letter.** Instagram's picture links expire. Everything else is fine.

**"Instagram rejected the request" or "Unexpected response".** Reload first. If it keeps happening, Instagram probably changed something, most likely the `docId` of the stories query in [`src/config.js`](src/config.js). How responses are read is in [`src/api.js`](src/api.js).

To find the new values there's [`tools/ig-recorder.js`](tools/ig-recorder.js):

1. open instagram.com, press F12 and go to Console;
2. paste the file (the first time, Chrome asks you to type `allow pasting`);
3. follow the steps in its panel;
4. download the report.

The report is anonymized: no cookies, tokens, usernames or names. You can attach it to an issue. The endpoints that work today are described in [`tools/ENDPOINTS.md`](tools/ENDPOINTS.md).

## Files

```
manifest.json
_locales/            store name and description (en, it)
icons/
src/config.js        endpoints and timings (first place to look when Instagram changes)
src/i18n.js          panel text in English and Italian
src/api.js           every call to Instagram
src/analysis.js      groups and counts
src/storage.js       history
src/util/            HTTP requests, CSV
src/ui/              panel and its tabs
src/main.js          entry point
tools/               recorder and endpoint notes, not loaded by the extension
```

Plain JavaScript, no dependencies, no build step.

## License

MIT, see [LICENSE](LICENSE).
