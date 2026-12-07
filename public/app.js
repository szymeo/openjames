import { REACTIONS, dayNumber, dailyPost } from './lib.js';

const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmtDate = (d, opts) => d.toLocaleDateString('en-GB', { timeZone: 'UTC', ...opts });
const shortDate = (d) => fmtDate(d, { day: 'numeric', month: 'short', year: 'numeric' });
const query = new URLSearchParams(location.search);
// ?newtab is the browser extension, ?embed sits on someone else's page. Both show only the sheet.
const MODE = query.has('embed') ? 'embed' : query.has('newtab') ? 'newtab' : 'site';
const FRAMED = MODE !== 'site';
// Logdash loads async (see index.html). A call before it is ready waits for its load.
const track = (name, props) => window.logdash ? window.logdash.track(name, props)
  : $('#ld')?.addEventListener('load', () => window.logdash?.track(name, props), { once: true });
// The new-tab button names the browser in use, the way extension stores do.
const ua = navigator.userAgent;
const BROWSER = /Firefox\/|FxiOS/.test(ua) ? 'Firefox' : /Edg/.test(ua) ? 'Edge' : /Safari\//.test(ua) && !/Chrom|CriOS/.test(ua) ? 'Safari' : 'Chrome';
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const store = {
  get: (k) => { try { return localStorage.getItem('openjames:' + k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem('openjames:' + k, v); } catch { /* private mode */ } },
};
const client = store.get('client') || crypto.randomUUID();
store.set('client', client);

let pool = [];
let ratings = { counts: {}, raters: {}, mine: {} }, ratingsOnline = null, rateError = '';

const ICON = {
  left: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  right: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3 5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

/* ---------- routing ---------- */

// The day in the address, or null for today. Any other address shows today.
function hashDay() {
  const m = location.hash.match(/^#\/day\/(\d{4}-\d{2}-\d{2})$/);
  return m ? Math.floor(Date.parse(m[1]) / 864e5) : null;
}

const dayHash = (day, today) => (day >= today ? '#/' : '#/day/' + new Date(day * 864e5).toISOString().slice(0, 10));

// Moves to a day. The pages are a stack under the binding: forward swipes today's page out to the
// left and shows the next one under it, back slides the earlier page in from the left over it.
// A press mid-swipe starts the next swipe at once, from where the page is on screen.
function go(hash, dir) {
  if (location.hash === hash || (!location.hash && hash === '#/')) return;
  const old = $('.pad > .sheet:not(.ghost)'), h0 = old?.offsetHeight; // the height on screen now, mid-swipe or not
  // Keep the page where it is on screen now. Pseudo-element animations cannot be kept, only stopped.
  for (const a of old?.getAnimations({ subtree: true }) ?? []) { if (!a.effect.pseudoElement) a.commitStyles(); a.cancel(); }
  const ghosts = [...document.querySelectorAll('.pad > .ghost')]; // pages still moving finish their swipe
  const focused = document.activeElement?.closest('.daybtn')?.dataset.dir;
  history.pushState(null, '', hash);
  render();
  if (focused) $(`.daybtn[data-dir="${focused}"]`).focus();
  if (old && !reduced()) swipe(old, h0, ghosts, dir === 'forward');
}

const SWIPE = { duration: 440, easing: 'cubic-bezier(.32, .72, 0, 1)' };
const FLAT = '0 1px 0 rgb(0 0 0 / .06), 0 1px 2px rgb(0 0 0 / .12)', LIFTED = '0 28px 56px -22px rgb(0 0 0 / .55)';
function swipe(ghost, h0, ghosts, forward) {
  const pad = $('.pad'), sheet = $('.pad > .sheet'), h1 = sheet.offsetHeight;
  // Off the left edge of the window, with room for the tilt: the page hangs from its top-right corner.
  const away = `translateX(${-Math.ceil(sheet.getBoundingClientRect().right + 120)}px) rotate(-5deg)`;
  ghost.classList.add('ghost'); ghost.classList.toggle('leaving', forward); ghost.inert = true;
  ghost.style.height = h0 + 'px';
  // Earlier pages keep their place: over this one when they leave, under it when they are covered.
  forward ? pad.append(ghost, ...ghosts) : pad.append(...ghosts, ghost);
  // The sheet eases from the old height to the new one, so the reactions under it glide, never jump.
  const fit = (el) => h0 !== h1 && el.animate({ height: [h0 + 'px', h1 + 'px'], overflow: ['clip', 'clip'] }, SWIPE);
  // The page under a moving one sits in its shadow. A dark layer, not a filter, keeps the text crisp.
  const shade = (el, from, to, fill) => el.animate({ opacity: [from, to] }, { ...SWIPE, pseudoElement: '::after', fill });
  if (forward) {
    // One keyframe: the page leaves from wherever it is now, even mid-way in.
    ghost.animate([{ transform: away, boxShadow: LIFTED }], { ...SWIPE, fill: 'forwards' });
    shade(sheet, .1, 0);
    fit(sheet);
  } else {
    sheet.animate([{ transform: away, boxShadow: LIFTED }, { transform: 'none', boxShadow: FLAT }], SWIPE);
    ghost.animate([{ transform: 'none', boxShadow: FLAT }], { ...SWIPE, fill: 'forwards' }); // a page still sliding in settles
    shade(ghost, 0, .1, 'forwards');
    fit(ghost); fit(sheet);
  }
  Promise.all(ghost.getAnimations({ subtree: true }).map((a) => a.finished)).then(() => ghost.remove(), () => {});
}

/* ---------- the sheet: today or a past day ---------- */

function render() {
  if (!pool.length) return;
  const today = dayNumber(new Date());
  const day = Math.min(hashDay() ?? today, today);
  const p = dailyPost(pool, day);
  $('#view').innerHTML = `<section class="sheet-view">
    <div class="pad">${sheet(p, new Date(day * 864e5), dayNav(day, today))}</div>
    <section class="rate" id="rate" data-post="${p.id}" aria-label="Rate this post">${rateShell()}</section>
  </section>`;
  paintRate(p.id);
}

function dayNav(day, today) {
  return `<nav class="sheet-side daynav" aria-label="Days">
    <a class="daybtn" href="${dayHash(day - 1, today)}" data-dir="back" aria-label="Previous day">${ICON.left}</a>
    <a class="daybtn" href="${dayHash(day + 1, today)}" data-dir="forward" aria-label="Next day" ${day >= today ? 'aria-disabled="true" tabindex="-1"' : ''}>${ICON.right}</a>
  </nav>`;
}

function sheet(p, date, side) {
  const len = p.text.length;
  const size = len <= 70 ? 'xl' : len <= 150 ? 'l' : len <= 320 ? 'm' : 's';
  const quote = p.quote?.text ? `<div class="quote"><b>@${esc(p.quote.user)}</b><p>${esc(p.quote.text)}</p></div>` : '';
  const media = p.media?.length
    ? `<div class="media ${p.media.length === 1 ? 'one' : ''}">${p.media.map((m) => `<img src="${esc(m)}" alt="Image in the post" loading="lazy" referrerpolicy="no-referrer" crossorigin="anonymous">`).join('')}</div>` : '';
  return `<article class="sheet">
    <header class="sheet-date">
      <span class="dnum">${date.getUTCDate()}</span>
      <span class="dtxt"><b>${fmtDate(date, { month: 'long', year: 'numeric' })}</b><span>${fmtDate(date, { weekday: 'long' })}</span></span>
      ${side}
    </header>
    <div class="tear" aria-hidden="true"></div>
    <div class="byline">
      <img class="avatar" src="james.jpg" alt="" width="40" height="40">
      <span class="who"><b>james hawkins</b><span>@james406 · <time datetime="${esc(p.date)}">${shortDate(new Date(p.date))}</time></span></span>
      <a class="onx" href="https://x.com/james406/status/${esc(p.id)}" target="_blank" rel="noopener" aria-label="Open on X"><span class="onx-long">Open on </span>X<span aria-hidden="true"> ↗</span></a>
    </div>
    ${p.text ? `<p class="ptext ${size}">${glue(linkify(esc(p.text)))}</p>` : ''}${quote}${media}
  </article>`;
}

// Chrome can break a line right after an opening quote, as in "<first name>". Keep the quote on its word.
const glue = (html) => html.replace(/(^|\s)((?:&quot;|&#39;)[^\s<]+)/g, '$1<span class="nobr">$2</span>');
const linkify = (html) => html.replace(/https?:\/\/[^\s<]+[^\s<.,:;"')\]]/g, (u) => `<a href="${u}" target="_blank" rel="noopener">${u.replace(/^https?:\/\//, '')}</a>`);

/* ---------- rating ---------- */

function rateShell() {
  return `<div class="rxs" role="group" aria-label="Reactions">
      ${REACTIONS.map((r, i) => `<button class="rx" type="button" data-rx="${r.id}" aria-pressed="false" data-title="${r.label} (key ${i + 1})">
        <span class="rx-e" aria-hidden="true">${r.emoji}</span>${r.label}
      </button>`).join('')}
    </div>
    <p class="rate-foot" id="rate-foot" aria-live="polite"></p>`;
}

// Updates the rating panel in place. Counts stay hidden until you react to the post, so they cannot
// sway your pick. After that, each pill's tooltip gives its count, in place of the key hint.
function paintRate(postId) {
  const panel = $('#rate');
  if (!panel || panel.dataset.post !== postId) return;
  const mine = new Set(ratings.mine[postId] || []), counts = ratings.counts[postId] || {};
  for (const b of panel.querySelectorAll('.rx')) {
    const n = counts[b.dataset.rx] || 0, tip = n === 1 ? '1 vote' : `${n} votes`;
    b.setAttribute('aria-pressed', mine.has(b.dataset.rx));
    b.disabled = ratingsOnline === false;
    b.title = mine.size ? '' : b.dataset.title;
    if (mine.size) { b.dataset.tip = tip; b.setAttribute('aria-description', tip); }
    else { delete b.dataset.tip; b.removeAttribute('aria-description'); }
  }
  $('#rate-foot').textContent = rateError || (ratingsOnline === false ? 'Ratings are offline. Reload the page to try again.' : '');
}

let writes = Promise.resolve();
function toggle(postId, rx) {
  const mine = new Set(ratings.mine[postId] || []), on = !mine.has(rx);
  const before = { counts: { ...ratings.counts[postId] }, raters: ratings.raters[postId] || 0, mine: [...mine] };
  // Optimistic update, then the server's numbers replace it.
  const counts = (ratings.counts[postId] = { ...ratings.counts[postId] });
  counts[rx] = Math.max(0, (counts[rx] || 0) + (on ? 1 : -1));
  if (on && !mine.size) ratings.raters[postId] = before.raters + 1;
  on ? mine.add(rx) : mine.delete(rx);
  if (!on && !mine.size) ratings.raters[postId] = Math.max(0, before.raters - 1);
  ratings.mine[postId] = [...mine];
  rateError = '';
  paintRate(postId);
  if (on) { const b = $(`#rate [data-rx="${rx}"]`); b?.classList.remove('pop'); void b?.offsetWidth; b?.classList.add('pop'); track('reacted', { reaction: rx, mode: MODE }); }

  writes = writes.then(async () => {
    try {
      const res = await fetch('api/ratings', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ post: postId, reaction: rx, on, client }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `The server answered ${res.status}.`);
      ratings.counts[postId] = data.counts[postId] || {};
      ratings.raters[postId] = data.raters[postId] || 0;
      ratings.mine[postId] = data.mine[postId] || [];
    } catch (err) {
      ratings.counts[postId] = before.counts; ratings.raters[postId] = before.raters; ratings.mine[postId] = before.mine;
      rateError = `Your rating did not save. ${err.message}`;
    }
    paintRate(postId);
  });
}

async function loadRatings() {
  try {
    const res = await fetch('api/ratings?client=' + client);
    if (!res.ok) throw new Error(res.statusText);
    ratings = await res.json();
    ratingsOnline = true;
  } catch {
    ratingsOnline = false;
  }
  const panel = $('#rate');
  if (panel) paintRate(panel.dataset.post);
}

/* ---------- first visit ---------- */

// The intro is a dialog over today's post. Any way of closing it counts as seen.
// The dialog takes the focus, not its button, so no focus ring shows before a key press.
const openIntro = () => { $('#intro').showModal(); $('#intro').focus(); };
$('#intro').addEventListener('close', () => store.set('intro', 'seen'));

/* ---------- new tab dialog ---------- */

function openNewtab() {
  for (const el of document.querySelectorAll('[data-newtab-url]')) el.textContent = COPY.newtab().replace(/^https?:\/\//, '');
  $('#newtab').showModal(); // first, so the tabs have a size to measure
  pickBrowser(BROWSER === 'Firefox' ? 'firefox' : BROWSER === 'Safari' ? 'safari' : 'chromium', false);
}

function openEmbed() {
  $('[data-embed-code]').textContent = COPY.embed();
  $('[data-embed-url]').textContent = COPY['embed-url']();
  $('#embed').showModal();
}

// What each Copy button copies, by its data-copy key. Any other value is copied as it is.
const COPY = {
  newtab: () => location.origin + '/?newtab',
  'embed-url': () => location.origin + '/?embed',
  embed: () => `<iframe src="${COPY['embed-url']()}" title="James Hawkins post of the day" width="100%" height="720" style="max-width: 720px; border: 0; border-radius: 16px;" loading="lazy"></iframe>`,
};
let resizing; // the dialog's running height animation
function pickBrowser(b, animate = true) {
  const dialog = $('#newtab'), tabs = [...document.querySelectorAll('[data-browser]')], pane = (t) => $('#' + t.getAttribute('aria-controls'));
  const from = tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true'), to = tabs.findIndex((t) => t.dataset.browser === b);
  const before = dialog.offsetHeight;
  resizing?.cancel();
  tabs.forEach((t, i) => { t.setAttribute('aria-selected', i === to); t.tabIndex = i === to ? 0 : -1; pane(t).hidden = i !== to; });
  placeThumb();
  if (!animate || from === to || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  // The dialog eases to the new height, and the pane slides in from the side of its tab.
  dialog.style.overflow = 'hidden';
  resizing = dialog.animate({ height: [`${before}px`, `${dialog.offsetHeight}px`] }, { duration: 300, easing: 'cubic-bezier(.25, 1, .5, 1)' });
  resizing.onfinish = () => (dialog.style.overflow = '');
  pane(tabs[to]).animate({ opacity: [0, 1], transform: [`translateX(${to > from ? 12 : -12}px)`, 'none'], filter: ['blur(2px)', 'none'] }, { duration: 260, easing: 'cubic-bezier(.2, .8, .2, 1)' });
}
function placeThumb() {
  const t = $('[data-browser][aria-selected="true"]');
  t.parentElement.style.setProperty('--x', `${t.offsetLeft}px`);
  t.parentElement.style.setProperty('--w', `${t.offsetWidth}px`);
}
addEventListener('resize', () => $('#newtab').open && placeThumb());

// A click on the dimmed page closes a dialog. The press must start there too,
// so a text selection dragged out of the dialog does not close it.
for (const d of document.querySelectorAll('.dialog')) {
  const outside = (e) => { const r = d.getBoundingClientRect(); return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom; };
  let pressedOutside = false;
  d.addEventListener('pointerdown', (e) => { pressedOutside = e.target === d && outside(e); });
  d.addEventListener('click', (e) => { if (pressedOutside && e.target === d && outside(e)) d.close(); pressedOutside = false; });
}

/* ---------- events ---------- */

document.addEventListener('click', (e) => {
  const t = e.target.closest('a, button');
  if (!t) return;
  if (t.matches('.rx')) return toggle($('#rate').dataset.post, t.dataset.rx);
  if (t.matches('.daybtn')) { e.preventDefault(); if (t.getAttribute('aria-disabled') !== 'true') go(t.getAttribute('href'), t.dataset.dir); return; }
  if (t.dataset.browser) return pickBrowser(t.dataset.browser);
  if (t.hasAttribute('download')) return track('extension_downloaded');
  if (t.matches('.copy')) {
    track('copied', { what: t.dataset.copy });
    navigator.clipboard.writeText(COPY[t.dataset.copy]?.() ?? t.dataset.copy).then(() => {
      clearTimeout(t.copied);
      t.textContent = 'Copied'; t.dataset.copied = '';
      t.copied = setTimeout(() => { t.textContent = 'Copy'; delete t.dataset.copied; }, 1400);
    });
    return;
  }
  if (t.id === 'intro-again') return openIntro();
  if (t.id === 'newtab-open') return openNewtab();
  if (t.id === 'embed-open') return openEmbed();
});

document.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest('input, select, textarea, dialog') || $('dialog[open]')) return;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    const b = $(`.daybtn[data-dir="${e.key === 'ArrowLeft' ? 'back' : 'forward'}"]`);
    if (b && b.getAttribute('aria-disabled') !== 'true') go(b.getAttribute('href'), b.dataset.dir);
  }
  const r = REACTIONS[Number(e.key) - 1];
  if (r && $('#rate') && ratingsOnline !== false) toggle($('#rate').dataset.post, r.id);
});
document.addEventListener('keydown', (e) => {
  if (e.target.closest('[role="tablist"]') && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
    const tabs = [...e.target.closest('[role="tablist"]').querySelectorAll('[role="tab"]')];
    const next = tabs[(tabs.indexOf(e.target) + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
    pickBrowser(next.dataset.browser); next.focus();
  }
});

addEventListener('hashchange', () => { render(); scrollTo(0, 0); });

/* ---------- start ---------- */

track('opened', { mode: MODE });
if (FRAMED) document.body.dataset.framed = '';
else if (!store.get('intro')) openIntro();
$('#newtab-open span').textContent = 'Add to ' + BROWSER;

const getJson = (url) => fetch(url).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${url} answered ${r.status}`))));
// days.json is the daily pool in day order, built by scripts/build-days.js.
const days = await getJson('days.json').catch((err) => {
  $('#view').innerHTML = `<p class="empty">The posts did not load (${esc(err.message)}). Reload the page to try again.</p>`;
  throw err;
});
pool = days.pool;
$('#intro-go').textContent = hashDay() === null ? "Show today's post" : 'Continue';
render();
loadRatings();
// Keeps the site on this device, so the next new tab paints with no network. See src/sw.js.
navigator.serviceWorker?.register('/sw.js').catch(() => { /* storage blocked, as in some third-party frames */ });
// With the worker running, ask for the images of this week's posts, so it keeps them for a day with no network.
if (navigator.serviceWorker?.controller) {
  const today = dayNumber(new Date());
  for (let d = today; d < today + 7; d++) {
    for (const m of dailyPost(pool, d).media ?? []) fetch(m, { mode: 'cors', referrerPolicy: 'no-referrer' }).catch(() => {});
  }
}
