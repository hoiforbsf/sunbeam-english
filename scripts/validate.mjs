// Checks the built site in dist/. Node built-ins only. Run after `npm run build`: npm run validate
// Exit code 1 if any problem is found. Writes reports/validate.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cfg from '../site.config.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const expected = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/expected.json'), 'utf8'));
const LOCAL_MEDIA = path.resolve(ROOT, `../work/media/${cfg.workSite}`); // only on the owner's PC, not in GitHub Actions
const BASE = (process.env.BASE_PATH || '/').replace(/\/?$/, '/');
const problems = [];
const info = {};
const problem = (kind, detail) => problems.push({ kind, ...detail });

// ---------- walk dist ----------
const files = [];
let totalBytes = 0;
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else { files.push(p); totalBytes += fs.statSync(p).size; }
  }
})(DIST);
const rel = (p) => '/' + path.relative(DIST, p).split(path.sep).join('/');
const fileSet = new Set(files.map((f) => rel(f).normalize('NFC')));
const exists = (sitePath) => {
  const p = sitePath.normalize('NFC');
  return fileSet.has(p) || fileSet.has(p.replace(/\/?$/, '/index.html')) || fileSet.has(p + '.html');
};
const html = files.filter((f) => f.endsWith('.html'));
info.files = files.length;
info.htmlPages = html.length;
info.distMB = +(totalBytes / 1048576).toFixed(1);
if (totalBytes > 800 * 1048576) problem('size-budget', { mb: info.distMB, limitMB: 800 });
for (const f of files) if (fs.statSync(f).size > 50 * 1048576) problem('file-over-50MB', { file: rel(f) });

// ---------- counts versus export ----------
const items = fs.readdirSync(path.join(ROOT, 'src/content/items')).map((f) => JSON.parse(fs.readFileSync(path.join(ROOT, 'src/content/items', f), 'utf8')));
const byType = items.reduce((a, i) => ((a[i.type] = (a[i.type] ?? 0) + 1), a), {});
info.items = items.length;
info.itemsByType = byType;
if (items.length !== expected.items) problem('count', { what: 'items', got: items.length, expected: expected.items });
for (const [t, n] of Object.entries(expected.byType)) if (byType[t] !== n) problem('count', { what: t, got: byType[t] ?? 0, expected: n });
let itemPages = 0;
for (const i of items) {
  if (!exists(i.url)) { problem('item-page-missing', { id: i.id, url: i.url }); continue; }
  const page = fs.readFileSync(path.join(DIST, i.url, 'index.html'), 'utf8');
  if (!i.isFrontPage && !i.isPostsPage && !page.includes('data-pagefind-body')) problem('item-page-wrong', { id: i.id, url: i.url });
  itemPages++;
}
info.itemPagesFound = itemPages;

// ---------- per-page checks ----------
const LEFTOVER = [
  [/\[(audio|youtube|caption|video|embed|gallery)[\s:\]]/i, 'shortcode'],
  [/<o:p|<w:|<!--\s*\[if|mso-|class="?Mso/i, 'word-markup'],
  [/\{\{AUDIO\}\}/, 'audio-token'],
  [/(href|src)="https?:\/\/([a-z]+\.)*sunbeamspirit\.com\/wp-content/i, 'old-media-link'], // plain text written by authors is kept
  [/javascript:/i, 'javascript-url'],
  [/<(iframe|object|embed|applet)\b/i, 'disallowed-tag'], // the 404 page's own search <form> is allowed
];
const SECRET = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /AKIA[0-9A-Z]{16}/, /\bgh[pousr]_[A-Za-z0-9]{36}\b/, /github_pat_[A-Za-z0-9_]{20,}/,
  /\bsk-[A-Za-z0-9]{20,}/, /xox[abpr]-[A-Za-z0-9-]{10,}/, /AIza[0-9A-Za-z_-]{35}/, /\$P\$[./0-9A-Za-z]{31}/, /\$wp\$2y\$/,
  /DB_PASSWORD|DB_USER|AUTH_KEY|SECURE_AUTH_KEY|LOGGED_IN_SALT/, /(api[_-]?key|secret|password|passwd)\s*[:=]\s*["'][^"']{6,}/i,
];
const links = { checked: 0, broken: 0, audio: 0, audioMissingLocal: 0, external: 0 };
const brokenSeen = new Set();
const audioBase = cfg.audioBase.replace(/\/$/, '');
// Only with the full Phase 2 media set (its mapping.json); a folder holding just a few new files is not enough.
const haveLocal = fs.existsSync(path.join(LOCAL_MEDIA, 'mapping.json'));
const pageNoMain = [];
for (const f of html) {
  const s = fs.readFileSync(f, 'utf8');
  const r = rel(f);
  // inline scripts are ours; strip them before scanning content
  const content = s.replace(/<script\b[\s\S]*?<\/script>/g, '');
  for (const [re, kind] of LEFTOVER) if (re.test(content)) problem(kind, { page: r, sample: content.match(re)[0].slice(0, 60) });
  if (/\son[a-z]+\s*=/i.test(content.replace(/<[^>]*>/g, (t) => t.replace(/"[^"]*"/g, '""')).replace(/>[^<]*</g, '><'))) problem('event-handler', { page: r });
  for (const re of SECRET) if (re.test(s)) problem('secret-like', { page: r, pattern: String(re) });
  if (!/<main\b/.test(s) && !/http-equiv="refresh"/.test(s)) pageNoMain.push(r);
  for (const m of s.matchAll(/\s(href|src)="([^"]+)"/g)) {
    let v = m[2].replace(/&amp;/g, '&');
    if (v.startsWith(audioBase + '/')) {
      links.audio++;
      if (haveLocal) {
        let p; try { p = decodeURI(v.slice(audioBase.length + 1)); } catch { p = v; }
        if (!fs.existsSync(path.join(LOCAL_MEDIA, p))) { links.audioMissingLocal++; problem('audio-file-missing', { page: r, url: v }); }
      }
      continue;
    }
    const absolute = v.startsWith(cfg.siteUrl + '/'); // canonical / og: always the real domain, no base path
    if (absolute) v = v.slice(cfg.siteUrl.length);
    if (!v.startsWith('/') || v.startsWith('//')) { links.external++; continue; }
    if (BASE !== '/' && !absolute) {
      if (!v.startsWith(BASE)) { links.checked++; links.broken++; problem('link-without-base-path', { page: r, link: v }); continue; }
      v = '/' + v.slice(BASE.length);
    }
    v = v.split('#')[0].split('?')[0];
    let d; try { d = decodeURI(v); } catch { d = v; }
    links.checked++;
    if (!exists(d)) {
      links.broken++;
      if (!brokenSeen.has(d)) { brokenSeen.add(d); problem('broken-internal-link', { page: r, link: d }); }
    }
  }
}
info.links = links;
info.audioCheckedAgainstLocalFiles = haveLocal;
if (pageNoMain.length) info.pagesWithoutMain = pageNoMain;

// ---------- old URL map ----------
const old = JSON.parse(fs.readFileSync(path.join(DIST, 'old-links.json'), 'utf8'));
let oldBad = 0;
for (const [k, v] of Object.entries(old)) if (!v.startsWith('/') || v.startsWith('//') || !exists(v)) { oldBad++; problem('old-link-target-missing', { key: k, to: v }); }
info.oldQueryLinks = Object.keys(old).length;
info.oldQueryLinksBad = oldBad;
// every item's old path must give a page (itself or a redirect page)
let oldPaths = 0;
for (const i of items) for (const o of i.oldUrls) if (o.startsWith('/') && !o.includes('?')) {
  oldPaths++;
  if (!exists(o)) problem('old-path-missing', { id: i.id, old: o });
}
info.oldPathsChecked = oldPaths;

// ---------- search index ----------
info.pagefind = fs.existsSync(path.join(DIST, 'pagefind/pagefind.js'));
if (!info.pagefind) problem('pagefind-missing', {});
for (const must of ['/index.html', '/404.html', '/sitemap.xml', '/rss.xml', '/robots.txt', '/search/index.html', '/blog/index.html', '/sermons/index.html']) if (!fileSet.has(must)) problem('missing-file', { file: must });

// ---------- secrets in the repo's own source ----------
for (const dir of ['src', 'scripts', 'public', '.github']) {
  const d = path.join(ROOT, dir);
  if (!fs.existsSync(d)) continue;
  (function walk(x) {
    for (const e of fs.readdirSync(x, { withFileTypes: true })) {
      const p = path.join(x, e.name);
      if (e.isDirectory()) { if (!(dir === 'public' && e.name === 'media')) walk(p); continue; }
      if (!/\.(m?js|ts|astro|json|css|ya?ml|md|html|txt|svg)$/.test(e.name)) continue;
      const s = fs.readFileSync(p, 'utf8');
      for (const re of SECRET) if (re.test(s) && !p.endsWith('validate.mjs')) problem('secret-like-in-source', { file: path.relative(ROOT, p), pattern: String(re) });
    }
  })(d);
}
if (fs.existsSync(path.join(ROOT, '.env'))) problem('env-file-in-repo', {});

const byKind = problems.reduce((a, p) => ((a[p.kind] = (a[p.kind] ?? 0) + 1), a), {});
const out = { date: new Date().toISOString(), ok: problems.length === 0, problemsByKind: byKind, info, problems: problems.slice(0, 500) };
fs.mkdirSync(path.join(ROOT, 'reports'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'reports/validate.json'), JSON.stringify(out, null, 1));
console.log(JSON.stringify({ ok: out.ok, problemsByKind: byKind, info }, null, 1));
process.exit(out.ok ? 0 : 1);
