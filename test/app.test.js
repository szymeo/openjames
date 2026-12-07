// Run with `npm test`. Covers the daily pick, the labels and the ratings API on a real local D1.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { getPlatformProxy } from 'wrangler';
import worker from '../src/worker.js';
import { enrich, dailyPool, dailyPost, dayNumber, KINDS, TOPICS, LOGDASH_SITE } from '../public/lib.js';

const posts = JSON.parse(await readFile('data/posts.json', 'utf8'));
const labels = JSON.parse(await readFile('data/labels.json', 'utf8'));
const days = JSON.parse(await readFile('public/days.json', 'utf8')); // npm test builds it first
enrich(posts, labels);

test('every post has a label from the fixed lists', () => {
  for (const p of posts) {
    assert.ok(KINDS[p.kind], `${p.id} kind`);
    assert.ok(p.topics.length >= 1 && p.topics.every((t) => TOPICS[t]), `${p.id} topics`);
    assert.ok([0, 1, 2, 3].includes(p.humor), `${p.id} humor`);
  }
});

test('the daily post is the same all day and does not repeat for a year', () => {
  const pool = dailyPool(posts);
  assert.ok(pool.length > 365);
  assert.equal(dayNumber(new Date(2026, 11, 5, 0, 1)), dayNumber(new Date(2026, 11, 5, 23, 59)));
  const today = dayNumber(new Date(2026, 11, 5));
  const year = Array.from({ length: 365 }, (_, i) => dailyPost(pool, today + i).id);
  assert.equal(new Set(year).size, 365);
  assert.equal(dailyPost(dailyPool([...posts].reverse()), today).id, year[0], 'order of the archive file does not matter');
  for (const p of pool) assert.ok(p.humor >= 2 && p.kind !== 'reply' && p.kind !== 'news');
  assert.deepEqual(days.pool.map((p) => p.id), pool.map((p) => p.id), 'days.json is the pool in day order');
  assert.equal(days.total, posts.length);
});

test('the service worker keeps every file the page loads, and only those', async () => {
  const sw = await readFile('public/sw.js', 'utf8'); // npm test builds it first
  const sums = JSON.parse(sw.match(/^const FILES = (.*);$/m)[1]), files = Object.keys(sums);
  assert.equal(sums['/app.css'], createHash('sha256').update(await readFile('public/app.css')).digest('hex'));
  const html = await readFile('public/index.html', 'utf8'), css = await readFile('public/app.css', 'utf8');
  // Site files use relative paths. /_ld/script.js is the analytics route, not a file.
  const used = [...html.matchAll(/(?:href|src)="(\w[\w./-]*\.(?:js|css|json|png|jpg|woff2))"/g), ...css.matchAll(/url\(([\w./-]+)\)/g)].map((m) => '/' + m[1]);
  for (const f of ['/', '/app.js', '/days.json', ...used]) assert.ok(files.includes(f), f);
  for (const f of ['/sw.js', '/_headers', '/openjames-newtab.zip', '/index.html']) assert.ok(!files.includes(f), f);
  assert.match(sw, /^const VERSION = "[0-9a-f]{12}";$/m);
});

test('ratings API stores, counts and removes reactions', async (t) => {
  const { env, dispose } = await getPlatformProxy({ persist: false });
  t.after(dispose);
  const sql = (await readFile('migrations/0001_ratings.sql', 'utf8')).replace(/^--.*$/gm, '');
  for (const stmt of sql.split(';').map((s) => s.trim()).filter(Boolean)) await env.DB.prepare(stmt).run();
  const ASSETS = { fetch: async (url) => new Response(await readFile('public' + new URL(url).pathname)) };
  const call = async (method, body, qs = '') => {
    const res = await worker.fetch(new Request('http://openjames.test/api/ratings' + qs, { method, body: body && JSON.stringify(body) }), { ...env, ASSETS });
    return { status: res.status, data: await res.json() };
  };
  const post = days.pool[0].id, a = crypto.randomUUID(), b = crypto.randomUUID();

  assert.equal((await call('POST', { post, reaction: 'lol', on: true, client: 'nope' })).status, 400);
  assert.equal((await call('POST', { post, reaction: 'meh', on: true, client: a })).status, 400);
  assert.equal((await call('POST', { post: '1', reaction: 'lol', on: true, client: a })).status, 400);

  await call('POST', { post, reaction: 'lol', on: true, client: a });
  await call('POST', { post, reaction: 'lol', on: true, client: a }); // twice counts once
  await call('POST', { post, reaction: 'dry', on: true, client: a });
  const r = await call('POST', { post, reaction: 'lol', on: true, client: b });
  assert.deepEqual(r.data.counts[post], { lol: 2, dry: 1 });
  assert.equal(r.data.raters[post], 2);
  assert.deepEqual(r.data.mine[post], ['lol']);

  await call('POST', { post, reaction: 'lol', on: false, client: b });
  const all = await call('GET', undefined, '?client=' + a);
  assert.deepEqual(all.data.counts[post], { lol: 1, dry: 1 });
  assert.equal(all.data.raters[post], 1);
  assert.deepEqual(all.data.mine[post].sort(), ['dry', 'lol']);
});

test('analytics routes forward only this site to Logdash', async (t) => {
  const html = await readFile('public/index.html', 'utf8');
  assert.match(html, new RegExp(`src="/_ld/script.js" data-site="${LOGDASH_SITE}" data-endpoint="/_ld/events"`));
  const sent = [], realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => { sent.push({ url, init }); return new Response(null, { status: 202 }); };
  t.after(() => { globalThis.fetch = realFetch; });
  const post = (body, env = {}) => worker.fetch(new Request('https://openjames.simeo.dev/_ld/events', {
    method: 'POST', body: JSON.stringify(body),
    headers: { 'content-type': 'application/json', origin: 'https://openjames.simeo.dev', 'user-agent': 'test', 'cf-connecting-ip': '203.0.113.7', cookie: 'a=b' },
  }), env);

  assert.equal((await post({ siteId: '0'.repeat(24), events: [] })).status, 400);
  assert.equal((await post({ siteId: LOGDASH_SITE, events: ['x'.repeat(40000)] })).status, 400);
  assert.equal((await post({ siteId: LOGDASH_SITE, events: [] }, { ANALYTICS: 'off' })).status, 204, 'npm run dev sends nothing');
  assert.equal(sent.length, 0);
  assert.equal((await post({ siteId: LOGDASH_SITE, events: [] })).status, 202);
  assert.equal(sent[0].url, 'https://api.logdash.io/web_events');
  assert.deepEqual(sent[0].init.headers, { 'content-type': 'application/json', 'x-logdash-client-ip': '203.0.113.7', origin: 'https://openjames.simeo.dev', 'user-agent': 'test' });
});
