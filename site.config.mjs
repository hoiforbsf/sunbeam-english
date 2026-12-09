// One place for site-wide settings. Plain values only: no passwords or keys here.
export default {
  siteUrl: 'https://attract.sunbeamspirit.com',
  siteName: 'Gospel Attract',
  lang: 'en',
  ogLocale: 'en_US',
  // Folder name under ..\work\export and ..\work\media (owner's PC only).
  workSite: 'eng',
  // Old WordPress host names of THIS site: links to them are rewritten to new paths.
  oldHosts: ['attract.sunbeamspirit.com', 'www.attract.sunbeamspirit.com'],
  // Footer "about" text = this WordPress text widget.
  footerWidget: 'text-4',
  // Big photo at the top of the home page (a file in public/media/img).
  heroImage: '/media/img/2016/10/SUNSET-P-DING3.webp',
  // Audio files live on Cloudflare R2 (Phase 6), under "eng/" so they never clash with the Chinese site. The path after this base is "audio/<year>/<month>/<file>.mp3".
  // `npm run dev` serves them from ..\work\media\eng instead (see astro.config.mjs).
  audioBase: process.env.AUDIO_BASE ?? 'https://media.sunbeamspirit.com/eng',
  // Contact link (mailto:). Empty = the contact box says the address is not set yet.
  contactEmail: 'hoiforbsf@gmail.com',
  pageSize: 12,
};
