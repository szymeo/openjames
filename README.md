<p align="center">
  <img src="extension/icon-128.png" width="96" height="96" alt="openjames icon">
</p>

<h1 align="center">openjames</h1>

<p align="center">
  <b>One James Hawkins post a day, on every new tab.</b><br>
  The best posts of PostHog's cofounder, one per day, the same for everyone.<br>
  Open source. No account, no ads, no cookies.
</p>

<p align="center">
  <a href="https://openjames.simeo.dev"><img src="https://img.shields.io/badge/Open_today's_post-8b9bff?style=for-the-badge" alt="Open today's post" height="40"></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Cloudflare-Workers_%2B_D1-1c1c1e?logo=cloudflare" alt="Runs on Cloudflare Workers and D1">
  <img src="https://img.shields.io/badge/works-offline-1c1c1e" alt="Works offline">
  <img src="https://img.shields.io/badge/dependencies-0-1c1c1e" alt="No runtime dependencies">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-1c1c1e" alt="MIT license"></a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: light)" srcset=".github/readme/hero-light.webp">
    <img src=".github/readme/hero.webp" width="100%" alt="openjames on 7 December 2026: a paper sheet under a dark binding shows the date, James Hawkins's name and the post 'customer: so what makes you guys better than the competition / cto: well, there's a few facto- / me: hedgehogs. ever heard of em', with nine reaction pills under it.">
  </picture>
</p>

<p align="center">
  <sub>Today's post at <a href="https://openjames.simeo.dev">openjames.simeo.dev</a>.
  Everyone sees the same post on the same day.</sub>
</p>

<p align="center">
  If James made you laugh, <a href="https://github.com/szymeo/openjames">a star</a> helps other people find it.
</p>

---

## What is openjames?

James Hawkins ([@james406](https://x.com/james406)) cofounded PostHog and posts some of the funniest lines about startups on X.
openjames puts one of them on your screen every day, as a page torn from a desk calendar.
It is made to be your browser's new tab, so the day starts with a joke and not with a feed.

| Instead of | openjames gives you |
| --- | --- |
| Scrolling X to find his good posts | One of his 675 best posts, picked for the day |
| A blank new tab | Today's post, loaded from the device with no wait |
| Likes that follow the crowd | Nine reactions, with the counts hidden until you pick |
| A link you forget to open | An extension, a home page, or an embed on your own site |

---

# Features

## One post a day

Every calendar day has one post, the same for everyone on that date.
The arrows, or the arrow keys, go back to earlier days, and each page swipes out from under the binding like a desk calendar.
The pool is the 675 funny, self-contained posts that did at least his usual on X.

## React without the crowd

Nine reactions, each a category with a weight: 🔥 banger, ⏳ timeless, 😂 lol, 🌵 dry, 🎯 too real, 🧠 smart, 🌶️ spicy, 🤨 huh? and 😐 mid.
Pick all that fit, with the mouse or the keys 1 to 9.
The counts stay hidden until you react, so they cannot sway your pick.
After that, hover a reaction to see how many people picked it.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: light)" srcset=".github/readme/reactions-light.webp">
    <img src=".github/readme/reactions.webp" width="100%" alt="The reaction pills under the post. The lol pill is picked, and the mouse over banger shows a small '16 votes' tooltip under it.">
  </picture>
</p>

## On every new tab

A small Chrome extension opens today's post on every new tab, in Chrome, Edge, Arc and Brave.
Safari and Firefox use their home page setting.
The "Add to Chrome" button names the browser you use and shows its steps.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: light)" srcset=".github/readme/newtab-light.webp">
    <img src=".github/readme/newtab.webp" width="100%" alt="The 'Start every tab with James' dialog: browser tabs for Chrome, Edge and Arc, for Safari and for Firefox, a 'Download the extension' button, and four steps to load the extension.">
  </picture>
</p>

## Embed it anywhere

`/?embed` shows only the sheet and the reactions, for an iframe on another site.
The "Embed" button gives the iframe code, and a link for Notion, Framer and similar tools.
The embed changes by itself every day.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: light)" srcset=".github/readme/embed-light.webp">
    <img src=".github/readme/embed.webp" width="100%" alt="The 'Embed today's post' dialog with the iframe code, a Copy button, and the embed link for Notion and Framer.">
  </picture>
</p>

## Works offline

After the first visit, a service worker keeps every site file on the device.
A new tab draws from that copy with no network, and the site works offline except for reactions.
It also keeps the images of the next 7 days' posts, so a day with no network still shows its image.

---

# Run it yourself

You need Node 22.12 or later.

```sh
git clone https://github.com/szymeo/openjames && cd openjames
npm install
npm run dev
```

`npm run dev` applies the D1 migrations locally and serves the site on port 8787.
`wrangler dev` keeps the old ETag after a file changes, so browsers keep stale files.
Restart it after you edit files in `public/`.
The restart also rebuilds `sw.js` with a new version, so the service worker picks up the edits on the second reload.

```sh
npm test
```

## Deploy

```sh
npx wrangler login
npm run deploy
```

`npm run deploy` applies the migrations to the remote D1 database, then deploys the Worker and `public/`.
Change `name`, `routes` and `database_id` in `wrangler.jsonc` to deploy your own copy.
The build step zips `extension/` into `public/openjames-newtab.zip` for the download button.
It also runs `scripts/build-days.js`, which writes `public/days.json`: the daily pool in day order, with only the fields the sheet shows.
The page loads that file (about 95 KB compressed), not the full archive, and runs no math on load.
Last, `scripts/build-sw.js` writes `public/sw.js` from `src/sw.js`, with the site files, the SHA-256 of each, and a version from them.

---

# How it works

The site is plain HTML, CSS and JavaScript, with no framework and no bundler.
One Cloudflare Worker serves the files and the ratings API, and D1 stores the reactions.

## Offline and new tabs

On each visit the browser checks `/sw.js` in the background.
A deploy that changes any file changes its version, so the browser fetches the new set and the next page load uses it.
The worker checks each file it fetches against the SHA-256 from the build.
For some seconds after a deploy, an edge server can still send an old file.
Then the install fails, the old set stays, and the next page load tries again.
So old and new files never mix.
Post images from pbs.twimg.com are kept too, up to the newest 50.

## Daily pool math

- **Engagement** = likes + 2 × reposts + 1.5 × saves + 0.5 × replies.
- **Above his usual** = (engagement + 10) / (median engagement of his posts within 45 days + 10).
  His audience grew a lot since 2019, so raw likes favor new posts.
  This number compares each post with its own era.

## Reactions

Each reaction has a weight for a later ranking of the archive: banger +3, timeless +3, lol +2, dry +2, too real +2, smart +2, spicy +1, huh? −1, mid −2.
A browser gets a random ID on its first visit, and the API keeps one row per post, browser and reaction.
Only posts in `days.json` take reactions, and one network can send 60 per minute.

## Analytics

[Logdash](https://logdash.io) counts visits without cookies, and stores no IP addresses.
The Worker serves its tracker at `/_ld/script.js` and forwards its events from `/_ld/events`, so ad blockers do not drop visits.
It forwards only events for this site. `npm run dev` sets `ANALYTICS=off`, so local visits send nothing.
The tracker loads async, so a new tab never waits for it.

| Event | When |
| --- | --- |
| `opened` | Each page load, with `mode`: `site`, `newtab` or `embed` |
| `reacted` | A reaction is picked, with `reaction` and `mode` |
| `extension_downloaded` | The extension download starts |
| `copied` | A Copy button is pressed, with `what` it copied |

## Layout

| Path | What |
| --- | --- |
| `public/` | The site: `index.html`, `app.js`, `app.css` and fonts. `_headers` lets browsers keep fonts and the photo. |
| `public/lib.js` | Daily pick, "above his usual" math and the reaction list. Shared by the page, the Worker and the tests. |
| `src/sw.js` | The service worker. The build adds its file list, a SHA-256 per file and a version. |
| `src/worker.js` | `GET` and `POST /api/ratings`, and the two Logdash routes. Every other path is a static file. |
| `scripts/` | Build steps: `pack-extension.sh`, `build-days.js` and `build-sw.js`, in that order. |
| `data/` | The archive and its labels. Not served. |
| `migrations/` | D1 schema for ratings. |
| `extension/` | Manifest V3 new-tab extension. It frames `/?newtab`. |
| `test/` | `node --test` checks for labels, the daily pick, `days.json`, the service worker's file list, the ratings API and the Logdash routes. `npm test` builds `days.json` and `sw.js` first. |

## Data

`data/posts.json` holds one object per post, newest first.

| Field | Meaning |
| --- | --- |
| `id`, `url` | Post id and link to the post on X |
| `date` | ISO time, decoded from the post id |
| `text` | Full post text |
| `replies`, `reposts`, `likes`, `bookmarks`, `views` | Counts when the archive was made |
| `media` | Image URLs on X |
| `quote` | Quoted post: `user`, `id`, `text`, or `null` |

The archive holds his public posts on x.com.
The oldest post X shows is from 3 March 2019.
X started to count views in December 2022, so older posts have `views: 0`.

`data/labels.json` maps each post id to labels.

| Field | Values |
| --- | --- |
| `kind` | `joke`, `dialogue`, `meme`, `take`, `advice`, `story`, `news`, `reply` |
| `topics` | 1 to 3 of `ai`, `posthog`, `startups`, `building`, `marketing`, `work`, `life`, `internet`, `world` |
| `humor` | 0 not a joke, 1 wry, 2 funny, 3 banger |

Claude read every post and labeled it, in five batches.
One rule keeps the batches consistent: a `joke` with three or more paragraphs and more than 200 characters is a `story`.

---

# License

The code is under the [MIT license](LICENSE).
The posts belong to James Hawkins.
openjames is a fan project, not affiliated with James Hawkins or PostHog.
