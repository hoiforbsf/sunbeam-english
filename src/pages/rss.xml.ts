import { byType, cfg, siteData } from '../lib/site';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export async function GET() {
  const posts = (await byType('post')).slice(0, 30);
  const abs = (p: string) => new URL(encodeURI(p), cfg.siteUrl).href;
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>${esc(siteData.name)}</title><link>${cfg.siteUrl}/</link><description>${esc(siteData.tagline)}</description><language>${cfg.lang}</language>
${posts.map((p) => `<item><title>${esc(p.title)}</title><link>${abs(p.url)}</link><guid>${abs(p.url)}</guid><pubDate>${new Date(p.date).toUTCString()}</pubDate><description>${esc(p.excerpt)}</description></item>`).join('\n')}
</channel></rss>`;
  return new Response(xml, { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } });
}
