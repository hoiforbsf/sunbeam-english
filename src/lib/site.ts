import { getCollection } from 'astro:content';
import cfg from '../../site.config.mjs';
import siteData from '../data/site.json';
import menus from '../data/menus.json';
import taxonomies from '../data/taxonomies.json';

export { cfg, siteData, menus, taxonomies };

export type Item = Awaited<ReturnType<typeof getCollection<'items'>>>[number]['data'];

let cache: Item[] | null = null;
export async function allItems(): Promise<Item[]> {
  if (!cache) cache = (await getCollection('items')).map((e) => e.data).sort((a, b) => b.date.localeCompare(a.date));
  return cache;
}
export async function byType(t: Item['type']) {
  return (await allItems()).filter((i) => i.type === t);
}
export async function itemById(id: number) {
  return (await allItems()).find((i) => i.id === id);
}

const BASE = import.meta.env.BASE_URL.replace(/\/?$/, '/');
/** Site path -> link with base path (for github.io testing). */
export const u = (p: string) => (/^(https?:|mailto:|#)/.test(p) ? p : BASE + p.replace(/^\//, ''));
const AUDIO = cfg.audioBase.replace(/\/$/, '');
/** Fill the audio token and the base path into prepared HTML or a media URL. */
export function fill(html: string) {
  let h = html.replaceAll('{{AUDIO}}', AUDIO);
  if (BASE !== '/') h = h.replace(/(href|src)="\/(?!\/)/g, `$1="${BASE}`);
  return h;
}
export const media = (s: string) => (s.startsWith('{{AUDIO}}') ? fill(s) : u(s));

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const fmtDate = (d: string) => {
  const [y, m, dd] = d.slice(0, 10).split('-');
  return `${+dd} ${MONTHS[+m - 1]} ${y}`;
};
export const fmtBytes = (b: number | null) => (b == null ? '' : b > 1e6 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
export const langAttr = (i: { lang: string }) => (i.lang === cfg.lang ? undefined : i.lang);
export const displayTitle = (i: Item) => i.title.trim() || i.customTitle || '(No title)';

export function paginate<T>(list: T[], size = cfg.pageSize) {
  const pages: T[][] = [];
  for (let i = 0; i < list.length; i += size) pages.push(list.slice(i, i + size));
  return pages.length ? pages : [[]];
}

export type Term = { slug: string; name: string; parent: string | null; description: string; url: string; tax: string };
/** Every taxonomy term with the public items in it (a parent category also lists its sub-categories' items). */
let termCache: { term: Term; items: Item[] }[] | null = null;
export async function termIndex() {
  if (termCache) return termCache;
  const items = await allItems();
  const tx = taxonomies as unknown as Record<string, Term[]>;
  const out: { term: Term; items: Item[] }[] = [];
  for (const [tax, terms] of Object.entries(tx)) {
    for (const t of terms) {
      const urls = new Set([t.url]);
      let grew = true;
      while (grew) {
        grew = false;
        for (const c of terms) if (c.parent && !urls.has(c.url) && terms.some((p) => p.slug === c.parent && urls.has(p.url))) { urls.add(c.url); grew = true; }
      }
      const list = items.filter((i) => [...i.categories, ...i.tags, ...i.speakers].some((x) => urls.has(x.url)));
      out.push({ term: { ...t, tax }, items: list });
    }
  }
  termCache = out;
  return out;
}
