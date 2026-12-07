// Serves the ratings API and the Logdash analytics routes. Every other path is a static file from ./public.
import { REACTIONS, LOGDASH_SITE } from '../public/lib.js';

const REACTION_IDS = new Set(REACTIONS.map((r) => r.id));
const CLIENT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
let knownPosts; // Promise<Set<string>>, loaded once per isolate

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/_ld/script.js') return logdashScript();
    if (url.pathname === '/_ld/events' && request.method === 'POST') {
      // Logdash takes any origin, so `npm run dev` sets ANALYTICS=off to keep local visits out of the numbers.
      return env.ANALYTICS === 'off' ? new Response(null, { status: 204 }) : logdashEvents(request);
    }
    if (url.pathname !== '/api/ratings') return new Response('Not found', { status: 404 });
    if (request.method === 'GET') return json(await readAll(env.DB, url.searchParams.get('client')));
    if (request.method === 'POST') return write(request, env, url);
    return new Response(null, { status: 405, headers: { allow: 'GET, POST' } });
  },
};

async function readAll(db, client) {
  const [counts, raters, mine] = await db.batch([
    db.prepare('SELECT post, reaction, COUNT(*) AS n FROM ratings GROUP BY post, reaction'),
    db.prepare('SELECT post, COUNT(DISTINCT client) AS n FROM ratings GROUP BY post'),
    db.prepare('SELECT post, reaction FROM ratings WHERE client = ?').bind(CLIENT.test(client) ? client : ''),
  ]);
  return shape(counts.results, raters.results, mine.results);
}

async function write(request, env, url) {
  const ip = request.headers.get('cf-connecting-ip') || 'local';
  if (env.LIMIT && !(await env.LIMIT.limit({ key: ip })).success) {
    return json({ error: 'Too many ratings from this network. Wait one minute.' }, 429);
  }
  const body = await request.json().catch(() => null);
  const { post, reaction, on, client } = body || {};
  if (!CLIENT.test(client)) return json({ error: 'client must be a UUID.' }, 400);
  if (!REACTION_IDS.has(reaction)) return json({ error: `reaction must be one of: ${[...REACTION_IDS].join(', ')}.` }, 400);
  if (typeof on !== 'boolean') return json({ error: 'on must be true or false.' }, 400);
  if (!(await posts(env, url)).has(post)) return json({ error: 'post is not a daily post.' }, 400);

  const db = env.DB;
  const [, counts, raters, mine] = await db.batch([
    on
      ? db.prepare('INSERT OR IGNORE INTO ratings (post, client, reaction) VALUES (?, ?, ?)').bind(post, client, reaction)
      : db.prepare('DELETE FROM ratings WHERE post = ? AND client = ? AND reaction = ?').bind(post, client, reaction),
    db.prepare('SELECT post, reaction, COUNT(*) AS n FROM ratings WHERE post = ? GROUP BY reaction').bind(post),
    db.prepare('SELECT post, COUNT(DISTINCT client) AS n FROM ratings WHERE post = ?').bind(post),
    db.prepare('SELECT post, reaction FROM ratings WHERE post = ? AND client = ?').bind(post, client),
  ]);
  return json(shape(counts.results, raters.results.filter((r) => r.n), mine.results));
}

function posts(env, url) {
  // Only posts the site can show as a daily post take ratings.
  knownPosts ??= env.ASSETS.fetch(new URL('/days.json', url))
    .then((r) => r.json())
    .then((days) => new Set(days.pool.map((p) => p.id)))
    .catch((err) => { knownPosts = undefined; throw err; });
  return knownPosts;
}

// ponytail: every GET scans the whole table. Keep a counts table once ratings reach millions.
function shape(counts, raters, mine) {
  const out = { counts: {}, raters: {}, mine: {} };
  for (const { post, reaction, n } of counts) (out.counts[post] ??= {})[reaction] = n;
  for (const { post, n } of raters) out.raters[post] = n;
  for (const { post, reaction } of mine) (out.mine[post] ??= []).push(reaction);
  return out;
}

// Logdash's tracker and its events go through this domain, so ad blockers do not drop visits.
// The targets are fixed and only this site's events pass, so the routes are no open proxy.
// https://logdash.io/docs/web-analytics/proxy
async function logdashScript() {
  const res = await fetch('https://logdash.io/sdk/web.js', { cf: { cacheEverything: true, cacheTtl: 3600 } });
  if (!res.ok) return new Response(null, { status: 502 });
  return new Response(res.body, { headers: { 'content-type': 'application/javascript; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
}

async function logdashEvents(request) {
  const body = await request.text();
  let site;
  try { site = JSON.parse(body).siteId; } catch { /* not JSON */ }
  if (body.length > 32768 || site !== LOGDASH_SITE) return json({ error: 'Send up to 32 KB of JSON events for this site.' }, 400);
  const headers = { 'content-type': 'application/json', 'x-logdash-client-ip': request.headers.get('cf-connecting-ip') || '' };
  for (const h of ['origin', 'user-agent']) if (request.headers.has(h)) headers[h] = request.headers.get(h);
  const res = await fetch('https://api.logdash.io/web_events', { method: 'POST', headers, body });
  return new Response(res.body, { status: res.status, headers: { 'content-type': res.headers.get('content-type') || 'text/plain', 'cache-control': 'no-store' } });
}

const json = (data, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } });
