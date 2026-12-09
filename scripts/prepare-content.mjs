// Turns the Phase 1 export (..\work\export\<workSite>) + Phase 2 media (..\work\media\<workSite>) into site content.
// <workSite> and the other site-specific values come from site.config.mjs.
// Node built-ins only. One-time import (Phase 4/5). Run: npm run prepare-content -- --overwrite (refuses without it once items exist)
// Writes: src/content/items/<id>.json, src/data/*.json, public/old-links.json, public/media/{img,files,theme},
//         reports/prepare-report.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cfg from '../site.config.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXPORT = path.resolve(ROOT, process.env.EXPORT_DIR ?? `../work/export/${cfg.workSite}`);
const MEDIA = path.resolve(ROOT, process.env.MEDIA_DIR ?? `../work/media/${cfg.workSite}`);
const OUT_ITEMS = path.join(ROOT, 'src/content/items');
const OUT_DATA = path.join(ROOT, 'src/data');
const PUB = path.join(ROOT, 'public');
const HOSTS = new Set(cfg.oldHosts);
const ZH = cfg.lang.startsWith('zh');
const T = ZH
  ? { listen: '▶ 收聽', audioMissing: '（音訊檔案已遺失）', playVideo: '播放 YouTube 影片', more: '……', excerpt: 90 }
  : { listen: '▶ Listen', audioMissing: '(The audio file is missing.)', playVideo: 'Play YouTube video', more: '…', excerpt: 180 };
const AUDIO_TOKEN = '{{AUDIO}}';

const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const nfc = (s) => (s ?? '').normalize('NFC');
const report = { notAudio: [], unresolvedLinks: [], ambiguousLinks: [], missingMedia: [], unmappedMedia: [], taxonomyMisses: [], lang: {}, counts: {} };

// ---------- inputs ----------
const site = readJson(path.join(EXPORT, 'site.json'));
const itemsIndex = readJson(path.join(EXPORT, 'items.json'));
const urlMap = readJson(path.join(EXPORT, 'url-map.json'));
const taxonomies = readJson(path.join(EXPORT, 'taxonomies.json'));
const menus = readJson(path.join(EXPORT, 'menus.json'));
const widgets = readJson(path.join(EXPORT, 'widgets.json'));
const links = readJson(path.join(EXPORT, 'links.json'));
const mapping = readJson(path.join(MEDIA, 'mapping.json'));

function parseItem(file) {
  const s = fs.readFileSync(path.join(EXPORT, file), 'utf8').replace(/\r\n/g, '\n');
  if (!s.startsWith('---\n')) throw new Error('no frontmatter: ' + file);
  const end = s.indexOf('\n---\n', 4);
  const fm = {};
  for (const line of s.slice(4, end).split('\n')) {
    const i = line.indexOf(': ');
    if (i < 0) continue;
    fm[line.slice(0, i)] = JSON.parse(line.slice(i + 2));
  }
  let body = s.slice(end + 5).trim();
  body = body.replace(/^<div class="wp-content">\n?/, '').replace(/\n?<\/div>$/, '');
  return { fm, body };
}

const items = itemsIndex.map((x) => ({ ...parseItem(x.file), file: x.file }));
const byUrl = new Map(items.map((it) => [nfc(it.fm.url), it]));
const byId = new Map(items.map((it) => [it.fm.id, it]));

// ---------- taxonomies ----------
const taxUrl = new Map(); // url -> true
const taxLookup = {}; // tax -> Map(name|slug -> term)
for (const [tax, terms] of Object.entries(taxonomies)) {
  taxLookup[tax] = new Map();
  for (const t of terms) {
    taxUrl.set(nfc(t.url), t);
    taxLookup[tax].set(nfc(t.name), t);
    if (!taxLookup[tax].has(nfc(t.slug))) taxLookup[tax].set(nfc(t.slug), t);
  }
}
const TAX_FOR = {
  post: { categories: ['category'], tags: ['post_tag'] },
  page: { categories: ['category'], tags: ['post_tag'] },
  sermons: { categories: ['sermons-category'], tags: ['sermons-tag'], speaker: ['sermons-speakers'] },
  gallery: { categories: ['gallery-category'], tags: ['post_tag'] },
};
function terms(it, field) {
  const out = [];
  for (const v of it.fm[field] ?? []) {
    let t = null;
    for (const tax of TAX_FOR[it.fm.type]?.[field] ?? []) t ??= taxLookup[tax]?.get(nfc(v));
    if (t) out.push({ name: t.name, url: t.url, tax: t.tax });
    else report.taxonomyMisses.push({ id: it.fm.id, field, value: v });
  }
  return out;
}
for (const [tax, list] of Object.entries(taxonomies)) for (const t of list) t.tax = tax;

// ---------- media ----------
const mediaUrl = (rel) => {
  if (rel.startsWith('audio/')) return AUDIO_TOKEN + '/' + rel;
  return '/media/' + rel;
};
const dimCache = new Map();
function webpSize(rel) {
  if (dimCache.has(rel)) return dimCache.get(rel);
  let r = null;
  try {
    const fd = fs.openSync(path.join(MEDIA, rel), 'r');
    const b = Buffer.alloc(30);
    fs.readSync(fd, b, 0, 30, 0);
    fs.closeSync(fd);
    const kind = b.toString('ascii', 12, 16);
    if (kind === 'VP8X') r = { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
    else if (kind === 'VP8 ') r = { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
    else if (kind === 'VP8L') {
      const n = b.readUInt32LE(21);
      r = { w: 1 + (n & 0x3fff), h: 1 + ((n >> 14) & 0x3fff) };
    }
  } catch {}
  dimCache.set(rel, r);
  return r;
}
function lookupMedia(raw, itemId) {
  const cands = [raw, decodeAttr(raw)];
  try { cands.push(decodeURI(decodeAttr(raw))); } catch {}
  for (const c of cands) {
    if (Object.prototype.hasOwnProperty.call(mapping, c)) {
      const v = mapping[c];
      if (v === null) { report.missingMedia.push({ id: itemId, ref: raw }); return { missing: true }; }
      return { rel: v };
    }
  }
  report.unmappedMedia.push({ id: itemId, ref: raw });
  return { missing: true };
}
const fmMedia = (v, id) => {
  if (!v) return null;
  const m = lookupMedia(v, id);
  if (m.missing) return null;
  const d = m.rel.endsWith('.webp') ? webpSize(m.rel) : null;
  return { src: mediaUrl(m.rel), ...(d ? { width: d.w, height: d.h } : {}) };
};
const fileBytes = (rel) => { try { return fs.statSync(path.join(MEDIA, rel)).size; } catch { return null; } };

// ---------- HTML helpers ----------
function decodeAttr(s) {
  return s.replace(/&(amp|quot|#39|#039|lt|gt);/g, (m, e) => ({ amp: '&', quot: '"', '#39': "'", '#039': "'", lt: '<', gt: '>' })[e]);
}
const encodeAttr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const textOf = (html) => decodeAttr(html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ')).replace(/\s+/g, ' ').trim();

// ---------- link resolution ----------
const LISTING_URLS = new Set(['/', '/blog/', '/sermons/', '/gallery/', '/search/']);
function resolveInternal(raw, it) {
  // returns { kind: 'external'|'media'|'page'|'unresolved'|'missing', url }
  let u;
  // relative upload links ("../wp-content/...") were written for old ?p= URLs, i.e. relative to the site root
  const rawUrl = !/^[a-z]+:/i.test(raw) && raw.includes('wp-content/') ? '/' + raw.slice(raw.indexOf('wp-content/')) : raw;
  try { u = new URL(decodeAttr(rawUrl), 'http://' + cfg.oldHosts[0] + encodeURI(it.fm.url)); } catch { return { kind: 'external', url: null }; }
  if (!/^https?:$/.test(u.protocol) || !HOSTS.has(u.hostname.toLowerCase())) return { kind: 'external', url: null };
  let p;
  try { p = nfc(decodeURIComponent(u.pathname)); } catch { p = nfc(u.pathname); }
  const hash = u.hash || '';
  if (p.startsWith('/wp-content/')) {
    const m = lookupMedia(raw, it.fm.id);
    return m.missing ? { kind: 'missing' } : { kind: 'media', url: mediaUrl(m.rel), rel: m.rel };
  }
  // query forms (?p=, ?page_id=, ?sermons=, ?gallery=, ?attachment_id=)
  for (const [k, v] of u.searchParams) {
    const key = `${k}=${nfc(v)}`;
    if (urlMap.query[key]) return { kind: 'page', url: urlMap.query[key] + hash };
    if ((k === 'attachment_id' || k === 'p') && urlMap.attachments[v]) return { kind: 'page', url: urlMap.attachments[v] + hash };
  }
  if (u.search && !u.searchParams.size) {/* ignore */}
  if (!p.endsWith('/') && !/\.[a-z0-9]{2,4}$/i.test(p)) p += '/';
  if (p === '/' && u.search) return { kind: 'unresolved' };
  if (byUrl.has(p) || LISTING_URLS.has(p) || taxUrl.has(p)) return { kind: 'page', url: p + hash };
  if (urlMap.paths[p]) return { kind: 'page', url: urlMap.paths[p] + hash };
  // WordPress-style fallback by last slug
  const segs = p.split('/').filter(Boolean);
  const last = segs[segs.length - 1];
  if (last && urlMap.slugs[last]) return { kind: 'page', url: urlMap.slugs[last] + hash };
  if (last && urlMap.ambiguousSlugs[last]) {
    const c = urlMap.ambiguousSlugs[last];
    const pick = c.find((x) => x.split('/')[1] === segs[0]) ?? c[0];
    report.ambiguousLinks.push({ id: it.fm.id, link: raw, chosen: pick, candidates: c });
    return { kind: 'page', url: pick + hash };
  }
  // attachment page "<item url>/<attachment-slug>/" -> the item itself (as WordPress did)
  for (let n = segs.length - 1; n >= 1 && n >= segs.length - 2; n--) {
    const parent = '/' + segs.slice(0, n).join('/') + '/';
    if (byUrl.has(parent)) return { kind: 'page', url: parent + hash };
    if (urlMap.paths[parent]) return { kind: 'page', url: urlMap.paths[parent] + hash };
  }
  // pagination / feed paths of old WordPress
  const base = p.replace(/(page\/\d+\/|feed\/)$/, '');
  if (base !== p && (byUrl.has(base) || LISTING_URLS.has(base) || taxUrl.has(base))) return { kind: 'page', url: base };
  return { kind: 'unresolved' };
}
const enc = (url) => (url.startsWith(AUDIO_TOKEN) ? AUDIO_TOKEN + encodeURI(url.slice(AUDIO_TOKEN.length)) : encodeURI(url));

function processBody(it) {
  let h = it.body;
  // h4-h6 were used for font size only: make them paragraphs (tag only, text unchanged)
  h = h.replace(/<(\/?)h[456](\s[^>]*)?>/g, (m, close, attrs) => `<${close}p${close ? '' : attrs ?? ''}>`);
  // audio figures
  // old "[audio:URL|titles=...]" codes carry a title in <figcaption>: it is kept after "Listen"
  h = h.replace(/<figure class="audio">(?:<figcaption>([\s\S]*?)<\/figcaption>)?<audio([^>]*?)src="([^"]*)"([^>]*)><\/audio><\/figure>/g, (m, cap, a, src) => {
    const r = resolveInternal(src, it);
    if ((r.kind === 'media' && r.rel.startsWith('audio/')) || (r.kind === 'external' && /^https:/.test(src))) {
      const url = r.kind === 'media' ? enc(r.url) : src;
      return `<figure class="audio"><figcaption data-pagefind-ignore>${T.listen}${cap ? ' · ' + cap : ''}</figcaption><audio controls preload="none" src="${url}"></audio></figure>`;
    }
    report.missingMedia.push({ id: it.fm.id, ref: src, where: 'audio-player' });
    return `<p class="media-missing">${T.audioMissing}</p>`;
  });
  // YouTube: click-to-load placeholder (no request to YouTube until clicked)
  h = h.replace(/<div class="youtube" data-id="([A-Za-z0-9_-]{6,20})"><\/div>/g, (m, id) =>
    `<div class="yt" data-id="${id}"><button type="button" class="yt-btn"><span class="yt-play" aria-hidden="true"></span><span>${T.playVideo}</span></button></div>`);
  // images
  h = h.replace(/<img([^>]*?)\s*\/?>/g, (m, attrs) => {
    const sm = attrs.match(/\ssrc="([^"]*)"/);
    if (!sm) return '';
    const r = resolveInternal(sm[1], it);
    if (r.kind === 'external') return /^https:/.test(sm[1]) ? m : `<img${attrs.replace(/\ssrc="http:/, ' src="https:')}>`;
    if (r.kind !== 'media') return '';
    let a = attrs.replace(/\s(src|width|height|srcset|sizes|loading)="[^"]*"/g, '');
    const d = r.rel.endsWith('.webp') ? webpSize(r.rel) : null;
    return `<img src="${enc(r.url)}"${d ? ` width="${d.w}" height="${d.h}"` : ''} loading="lazy"${a}>`;
  });
  // links
  h = h.replace(/<a([^>]*?)\shref="([^"]*)"([^>]*)>([\s\S]*?)<\/a>/g, (m, pre, href, post, inner) => {
    if (/^(mailto:|#)/i.test(href)) return m;
    const r = resolveInternal(href, it);
    if (r.kind === 'external') return m;
    if (r.kind === 'media' || r.kind === 'page') return `<a${pre} href="${encodeAttr(enc(r.url))}"${post}>${inner}</a>`;
    if (r.kind === 'unresolved') report.unresolvedLinks.push({ id: it.fm.id, link: href, text: textOf(inner).slice(0, 40) });
    return inner || ''; // missing media / unresolved link: keep the words, drop the dead link
  });
  return h;
}

// ---------- Simplified / Traditional detection (count only; text is never changed) ----------
const HANS = '们说这来时会对为与从过还见爱无国学门问开关车书买卖东电话让认识语请读写听亲头题风飞马鱼鸟么丽欢验体点党团图场报梦观觉义礼圣经韩乐叶号岁罢谁该当传给结线红网总级细纸历应华万声处员实宝导将专气温汉满湾灾热争独现环产毕异叠疗尽监众矿码确祷禅种称稳穷笔节范筑简类粮纪约纯练组织继续罗习闻联职胆脸兴举旧艰艺苏虫术卫补规视览计订认讨训记访设许诉诊词试诗详诚误课论诸谋讲谢证译护变丰负财贫货质费贵贺资赐贱赖赠赶军软较载轻辈轮输转办农连进运远遥适选遗边邮乡医释针钟铁录钱错长闪闭间闲阅阵阳阴陆队随险虽双杂难灵页顺须颂预领颜愿顾饭饮馆惊斗麦黄齐齿龙龟个';
const HANT = '們說這來時會對為與從過還見愛無國學門問開關車書買賣東電話讓認識語請讀寫聽親頭題風飛馬魚鳥麼麗歡驗體點黨團圖場報夢觀覺義禮聖經韓樂葉號歲罷誰該當傳給結線紅網總級細紙歷應華萬聲處員實寶導將專氣溫漢滿灣災熱爭獨現環產畢異疊療盡監眾礦碼確禱禪種稱穩窮筆節範築簡類糧紀約純練組織繼續羅習聞聯職膽臉興舉舊艱藝蘇蟲術衛補規視覽計訂認討訓記訪設許訴診詞試詩詳誠誤課論諸謀講謝證譯護變豐負財貧貨質費貴賀資賜賤賴贈趕軍軟較載輕輩輪輸轉辦農連進運遠遙適選遺邊郵鄉醫釋針鐘鐵錄錢錯長閃閉間閒閱陣陽陰陸隊隨險雖雙雜難靈頁順須頌預領顏願顧飯飲館驚鬥麥黃齊齒龍龜個';
const hansSet = new Set(HANS), hantSet = new Set(HANT);
function detectLang(text) {
  if (!ZH) return cfg.lang;
  let s = 0, t = 0;
  for (const ch of text) { if (hansSet.has(ch)) s++; else if (hantSet.has(ch)) t++; }
  return s > t ? 'zh-Hans' : 'zh-Hant';
}

// ---------- build items ----------
// Guard: this one-time import rebuilds every item from the old WordPress export. After the site is live, new and
// edited items exist only in src/content/items, so running it again would erase them.
if (fs.existsSync(OUT_ITEMS) && fs.readdirSync(OUT_ITEMS).length && !process.argv.includes('--overwrite')) {
  console.error('STOPPED: src/content/items already has content. This import would replace ALL items with the old WordPress\n' +
    'export and lose every article added or edited since. Only if that is really wanted: npm run prepare-content -- --overwrite');
  process.exit(1);
}
fs.rmSync(OUT_ITEMS, { recursive: true, force: true });
fs.mkdirSync(OUT_ITEMS, { recursive: true });
fs.mkdirSync(OUT_DATA, { recursive: true });
const childrenOf = new Map();
for (const it of items) if (it.fm.parent) {
  if (!childrenOf.has(it.fm.parent)) childrenOf.set(it.fm.parent, []);
  childrenOf.get(it.fm.parent).push(it.fm.id);
}
for (const it of items) {
  const f = it.fm;
  const body = processBody(it);
  const text = textOf(body);
  const lang = detectLang(f.title + text);
  report.lang[lang] = (report.lang[lang] ?? 0) + 1;
  const audio = [];
  for (const a of (f.audio ?? []).filter(Boolean)) {
    const m = lookupMedia(a, f.id);
    if (!m.missing && !m.rel.startsWith('audio/')) { report.notAudio.push({ id: f.id, ref: a, mapsTo: m.rel }); continue; }
    if (!m.missing && !audio.includes(mediaUrl(m.rel))) audio.push(mediaUrl(m.rel));
  }
  const pdf = [];
  for (const p of (f.pdf ?? []).filter(Boolean)) {
    const m = lookupMedia(p, f.id);
    if (!m.missing) pdf.push({ href: mediaUrl(m.rel), name: decodeURIComponent(p.split('/').pop()), bytes: fileBytes(m.rel) });
  }
  const video = [];
  for (const v of (f.video ?? []).filter(Boolean)) {
    const id = (v.match(/(?:youtu\.be\/|[?&]v=|embed\/)([A-Za-z0-9_-]{6,20})/) || [])[1];
    if (id) video.push(id);
    else report.unresolvedLinks.push({ id: f.id, link: v, text: 'video meta (not YouTube)' });
  }
  const images = (f.images ?? []).map((x) => fmMedia(x, f.id)).filter(Boolean);
  const out = {
    id: f.id, title: f.title, slug: f.slug, type: f.type, date: f.date, modified: f.modified, url: nfc(f.url), lang,
    categories: terms(it, 'categories'), tags: terms(it, 'tags'), speakers: f.type === 'sermons' ? terms(it, 'speaker') : [],
    cover: fmMedia(f.cover, f.id), headerImage: fmMedia(f.headerImage, f.id),
    audio: audio.map(enc), video, pdf: pdf.map((p) => ({ ...p, href: enc(p.href) })), images: images.map((i) => ({ ...i, src: enc(i.src) })),
    excerpt: f.excerpt ?? (text.length > T.excerpt ? text.slice(0, T.excerpt) + T.more : text),
    template: f.template ?? null, parent: f.parent ?? null, menuOrder: f.menuOrder ?? 0,
    children: (childrenOf.get(f.id) ?? []), customTitle: f.customTitle ?? null, description: f.description ?? null,
    isFrontPage: !!f.isFrontPage, isPostsPage: !!f.isPostsPage, oldUrls: f.oldUrls ?? [],
    body,
  };
  if (out.cover) out.cover.src = enc(out.cover.src);
  if (out.headerImage) out.headerImage.src = enc(out.headerImage.src);
  fs.writeFileSync(path.join(OUT_ITEMS, `${f.id}.json`), JSON.stringify(out));
}

// ---------- menus ----------
function fixMenuUrl(u, title) {
  const fake = { fm: { id: 'menu:' + title, url: '/' } };
  if (/^https?:\/\//.test(u)) {
    const r = resolveInternal(u, fake);
    return r.kind === 'page' ? r.url : r.kind === 'external' ? u.replace(/^http:\/\/attract\./, 'https://attract.') : null;
  }
  const r = resolveInternal(u, fake);
  return r.kind === 'page' ? r.url : null;
}
const menuOut = {};
for (const [loc, id] of Object.entries(menus.locations.NativeChurch ?? {})) {
  const walk = (nodes) => nodes.map((n) => ({ title: n.title, url: fixMenuUrl(n.url, n.title), children: walk(n.children ?? []) }));
  menuOut[loc] = walk(menus.menus[id]?.tree ?? []);
}
fs.writeFileSync(path.join(OUT_DATA, 'menus.json'), JSON.stringify(menuOut, null, 1));

// ---------- site, taxonomies, widgets, links ----------
const footerAbout = widgets.find((w) => w.widget === cfg.footerWidget);
fs.writeFileSync(path.join(OUT_DATA, 'site.json'), JSON.stringify({
  name: site.blogname, tagline: site.blogdescription, frontPage: site.page_on_front, postsPage: site.page_for_posts,
  footerAbout: footerAbout ? { title: footerAbout.title, html: footerAbout.html } : null,
}, null, 1));
fs.writeFileSync(path.join(OUT_DATA, 'taxonomies.json'), JSON.stringify(taxonomies));
fs.writeFileSync(path.join(OUT_DATA, 'links.json'), JSON.stringify(links.map((l) => ({ name: l.name, url: l.url, description: l.description }))));

// ---------- old URL redirects ----------
// Query forms: looked up by a small script on the home page. Only targets that exist are kept.
const targetOk = (t) => byUrl.has(nfc(t)) || LISTING_URLS.has(t) || taxUrl.has(nfc(t));
const q = {};
let qDropped = 0;
for (const [k, v] of Object.entries(urlMap.query)) (targetOk(v) ? (q[k] = v) : qDropped++);
for (const [id, v] of Object.entries(urlMap.attachments)) {
  if (!targetOk(v)) { qDropped++; continue; }
  q['attachment_id=' + id] ??= v;
  q['p=' + id] ??= v;
}
fs.writeFileSync(path.join(PUB, 'old-links.json'), JSON.stringify(q));
// Old paths that changed: real pages at the old path that redirect.
const pathRedirects = {};
for (const [from, to] of Object.entries(urlMap.paths)) if (from !== to && !byUrl.has(nfc(from)) && targetOk(to)) pathRedirects[nfc(from)] = to;
for (const it of items) for (const o of it.fm.oldUrls ?? []) {
  if (o.startsWith('/') && !o.includes('?') && nfc(o) !== nfc(it.fm.url) && !byUrl.has(nfc(o))) pathRedirects[nfc(o)] = nfc(it.fm.url);
}
fs.writeFileSync(path.join(OUT_DATA, 'redirects.json'), JSON.stringify(pathRedirects, null, 1));

// ---------- copy media (img, files, theme) ----------
let copied = 0, kept = 0;
for (const dir of ['img', 'files', 'theme']) {
  const walk = (rel) => {
    for (const e of fs.readdirSync(path.join(MEDIA, rel), { withFileTypes: true })) {
      const r = path.join(rel, e.name);
      if (e.isDirectory()) { walk(r); continue; }
      const src = path.join(MEDIA, r), dst = path.join(PUB, 'media', r);
      const ss = fs.statSync(src);
      let ds = null; try { ds = fs.statSync(dst); } catch {}
      if (ds && ds.size === ss.size) { kept++; continue; }
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(src, dst);
      copied++;
    }
  };
  walk(dir);
}

report.counts = {
  items: items.length, byType: items.reduce((a, it) => ((a[it.fm.type] = (a[it.fm.type] ?? 0) + 1), a), {}),
  queryRedirects: Object.keys(q).length, queryDroppedNoTarget: qDropped, pathRedirects: Object.keys(pathRedirects).length,
  mediaCopied: copied, mediaAlreadyThere: kept,
  unresolvedLinks: report.unresolvedLinks.length, ambiguousLinks: report.ambiguousLinks.length,
  missingMedia: report.missingMedia.length, unmappedMedia: report.unmappedMedia.length, taxonomyMisses: report.taxonomyMisses.length,
};
fs.mkdirSync(path.join(ROOT, 'reports'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'reports/prepare-report.json'), JSON.stringify(report, null, 1));
console.log(JSON.stringify(report.counts, null, 1), '\nlang', report.lang);
