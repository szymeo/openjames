// Service worker: keeps the site's files on the device, so a new tab paints with no network.
// scripts/build-sw.js adds VERSION and FILES above this and writes public/sw.js.
// A deploy that changes any file changes VERSION. The browser then installs the new set
// in the background, and the next page load uses it. Old and new files never mix.
// FILES maps each path to the SHA-256 of the deployed file.
/* global VERSION, FILES */
const CACHE = `openjames-${VERSION}`;
const MEDIA = 'openjames-media'; // post images from X. They never change, so they stay across deploys.
const MEDIA_KEEP = 50; // about 15 MB

// no-cache: revalidate with the server, so no old HTTP copy comes back. For some seconds after a deploy,
// an edge server can still send an old file. Then the install fails, the old set stays, and the next
// page load tries again. Only a set with every file as built goes into the cache.
self.addEventListener('install', (e) => {
  e.waitUntil(Promise.all(Object.entries(FILES).map(async ([path, sum]) => {
    const res = await fetch(path, { cache: 'no-cache' });
    if (!res.ok || await sha256(res.clone()) !== sum) throw new Error(`${path} is not the deployed file yet`);
    return [path, res];
  })).then(async (got) => {
    const cache = await caches.open(CACHE);
    await Promise.all(got.map(([path, res]) => cache.put(path, res)));
    return self.skipWaiting();
  }));
});

const sha256 = async (res) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', await res.arrayBuffer()))]
  .map((b) => b.toString(16).padStart(2, '0')).join('');

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== MEDIA).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// The page (with any ?newtab or ?embed), its files and post images come from the cache.
// Ratings, the extension download and other sites go to the network as usual.
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.hostname === 'pbs.twimg.com') return e.respondWith(media(e.request));
  if (url.origin !== location.origin) return;
  const key = e.request.mode === 'navigate' ? (url.pathname === '/' ? '/' : null) : Object.hasOwn(FILES, url.pathname) ? url.pathname : null;
  if (!key) return;
  e.respondWith(caches.match(key, { cacheName: CACHE, ignoreVary: true }).then((hit) => hit || fetch(e.request)));
});

// A post image: from the cache when it is there, else from X, then kept.
// Only CORS responses are kept: Chrome counts each opaque one as megabytes of quota.
// ponytail: drops the oldest stored image past MEDIA_KEEP, not the least viewed. Track views if people browse far back.
async function media(request) {
  const cache = await caches.open(MEDIA);
  const hit = await cache.match(request, { ignoreVary: true });
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok && res.type === 'cors') {
    await cache.put(request, res.clone());
    const keys = await cache.keys(); // oldest first
    await Promise.all(keys.slice(0, -MEDIA_KEEP).map((k) => cache.delete(k)));
  }
  return res;
}
