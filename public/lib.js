// Pure logic shared by the page, the Worker and the tests. No DOM here.

// The Logdash analytics site. Public: it is the data-site in index.html too.
export const LOGDASH_SITE = '6b16d057375c209aab7ec1aa';

// Each reaction is a category and a weight. The weights are for a later crowd ranking.
export const REACTIONS = [
  { id: 'banger', emoji: '🔥', label: 'banger', weight: 3 },
  { id: 'timeless', emoji: '⏳', label: 'timeless', weight: 3 },
  { id: 'lol', emoji: '😂', label: 'lol', weight: 2 },
  { id: 'dry', emoji: '🌵', label: 'dry', weight: 2 },
  { id: 'real', emoji: '🎯', label: 'too real', weight: 2 },
  { id: 'smart', emoji: '🧠', label: 'smart', weight: 2 },
  { id: 'spicy', emoji: '🌶️', label: 'spicy', weight: 1 },
  { id: 'huh', emoji: '🤨', label: 'huh?', weight: -1 },
  { id: 'mid', emoji: '😐', label: 'mid', weight: -2 },
];

export const KINDS = {
  joke: 'One-liner', dialogue: 'Dialogue', meme: 'Meme', take: 'Take',
  advice: 'Advice', story: 'Story', news: 'News', reply: 'Reply',
};

export const TOPICS = {
  ai: 'AI', posthog: 'PostHog', startups: 'Startups', building: 'Building', marketing: 'Marketing',
  work: 'Work', life: 'Life', internet: 'Internet', world: 'World',
};

// What a post earned on X, one number. Reposts and saves cost more effort than a like.
export const engagement = (p) => p.likes + 2 * p.reposts + 1.5 * p.bookmarks + 0.5 * p.replies;

export const median = (xs) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const WINDOW = 45 * 864e5;

// Adds labels and `lift` to every post, in place.
// lift = engagement against the median of his posts within 45 days, so a 2019 post
// with 60 likes can beat a 2026 post with 600: his audience grew 50x in between.
export function enrich(posts, labels = {}) {
  const byDate = [...posts].sort((a, b) => a.date.localeCompare(b.date));
  const t = byDate.map((p) => Date.parse(p.date)), e = byDate.map(engagement);
  let lo = 0, hi = 0;
  byDate.forEach((p, i) => {
    while (t[lo] < t[i] - WINDOW) lo++;
    while (hi < t.length && t[hi] <= t[i] + WINDOW) hi++;
    // +10 keeps tiny early-era counts from producing silly ratios.
    p.lift = (e[i] + 10) / (median(e.slice(lo, hi)) + 10);
    Object.assign(p, labels[p.id] || {});
  });
  return posts;
}

// The daily pool: funny posts that work on their own and did at least his usual on X,
// plus every post the labels call a banger. About 675 posts, close to two years of days.
export const dailyPool = (posts) => posts
  .filter((p) => p.humor >= 2 && p.kind !== 'reply' && p.kind !== 'news' && (p.lift >= 1 || p.humor === 3))
  .sort((a, b) => hash(a.id) - hash(b.id) || a.id.localeCompare(b.id));

// Days since 1970 for the viewer's local calendar date.
export const dayNumber = (d) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);

// ponytail: the order is a hash of the post id, so adding posts to the archive can move
// future days around. Store a fixed schedule if the archive starts to change often.
export const dailyPost = (pool, day) => pool[((day % pool.length) + pool.length) % pool.length];

// The salt is the site's first name. A new salt would change the post of every past and future day.
function hash(s) { // FNV-1a, 32 bit
  let h = 0x811c9dc5;
  for (const c of 'jamesterverse:' + s) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
  return h >>> 0;
}
