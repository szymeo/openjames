// Picks the daily pool once, at build time, and writes public/days.json.
// The page then loads only the ~675 posts it can show, in day order, with no math to run.
import { readFileSync, writeFileSync } from 'node:fs';
import { enrich, dailyPool } from '../public/lib.js';

const read = (name) => JSON.parse(readFileSync(new URL(`../data/${name}`, import.meta.url), 'utf8'));
const posts = enrich(read('posts.json'), read('labels.json'));
const pool = dailyPool(posts).map(({ id, date, text, media, quote }) => ({
  id, date, text,
  ...(media?.length && { media }),
  ...(quote?.text && { quote: { user: quote.user, text: quote.text } }),
}));
writeFileSync(new URL('../public/days.json', import.meta.url), JSON.stringify({ total: posts.length, pool }));
