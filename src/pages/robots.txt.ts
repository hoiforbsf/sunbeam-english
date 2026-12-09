import { cfg } from '../lib/site';
export const GET = () => new Response(`User-agent: *\nAllow: /\n\nSitemap: ${cfg.siteUrl}/sitemap.xml\n`);
