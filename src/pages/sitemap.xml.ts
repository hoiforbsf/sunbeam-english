import { allItems, termIndex, cfg } from '../lib/site';
export async function GET() {
  const urls = new Set<string>(['/', '/blog/', '/sermons/', '/gallery/', '/search/']);
  for (const i of await allItems()) if (!i.isFrontPage && !i.isPostsPage) urls.add(i.url);
  for (const { term } of await termIndex()) urls.add(term.url);
  const abs = (p: string) => new URL(encodeURI(p), cfg.siteUrl).href;
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[...urls].map((p) => `<url><loc>${abs(p)}</loc></url>`).join('\n')}\n</urlset>`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
}
