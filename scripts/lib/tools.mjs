// Shared helpers for the owner scripts (new-post, add-sermon, add-photos, remove-item, upload-audio,
// publish, undo-last-publish). Node built-ins only; works on Windows, Mac and Linux.
// Site-specific values come from site.config.mjs. The authors' words are never changed: text files are
// only escaped (& < >) and split into paragraphs / line breaks.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import cfg from '../../site.config.mjs';

export { cfg };
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const ITEMS = path.join(ROOT, 'src/content/items');
export const TAX_FILE = path.join(ROOT, 'src/data/taxonomies.json');
export const EXPECTED = path.join(ROOT, 'scripts/expected.json');
export const PUBLIC_MEDIA = path.join(ROOT, 'public/media');
// Audio is not in the repo. Local copies live here (used by the preview and by upload-audio).
export const LOCAL_AUDIO_ROOT = path.resolve(ROOT, `../work/media/${cfg.workSite}`);
export const ZH = cfg.lang.startsWith('zh');
export const AUDIO_TOKEN = '{{AUDIO}}';

export const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
export const writeJson = (p, v, indent) => fs.writeFileSync(p, JSON.stringify(v, null, indent) + (indent ? '\n' : ''));

/** Stop with a plain-language message (no stack trace). */
export function fail(msg) {
  console.error('\nSTOPPED: ' + msg + '\n');
  process.exit(1);
}

export function readItems() {
  return fs.readdirSync(ITEMS).filter((f) => f.endsWith('.json')).map((f) => readJson(path.join(ITEMS, f)));
}
export function writeItem(item) {
  fs.writeFileSync(path.join(ITEMS, `${item.id}.json`), JSON.stringify(item));
}
export const nextId = (items) => Math.max(0, ...items.map((i) => i.id)) + 1;

// ---------- dates ----------
/** "2026-12-09" or nothing (= now) -> { iso, y, m } */
export function itemDate(day) {
  let d = new Date();
  if (day) {
    if (!/^\d{4}-\d\d-\d\d$/.test(day)) fail(`The date must look like 2026-12-31 (got "${day}").`);
    d = new Date(day + 'T12:00:00Z');
    if (Number.isNaN(+d)) fail(`"${day}" is not a real date.`);
  }
  const iso = d.toISOString().replace(/\.\d+Z$/, '+00:00');
  return { iso, y: iso.slice(0, 4), m: iso.slice(5, 7) };
}

// ---------- slugs and file names ----------
export function slugify(title) {
  let s = title.normalize('NFKC').trim().toLowerCase();
  if (ZH) s = s.replace(/[^\p{L}\p{N}]+/gu, '-');
  else s = s.normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-');
  s = s.replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
  return s || 'item';
}
/** A URL not used by any item yet: base + slug + "/" (adds -2, -3 ... when needed). */
export function uniqueUrl(items, base, slug) {
  const used = new Set(items.map((i) => i.url));
  let s = slug, n = 2;
  while (used.has(`${base}${s}/`)) s = `${slug}-${n++}`;
  return { slug: s, url: `${base}${s}/` };
}
/** ASCII-only file name, like the Phase 2 media names (non-ASCII names get a short hash). */
export function asciiName(file) {
  const ext = path.extname(file).toLowerCase();
  const base = path.basename(file, path.extname(file)).normalize('NFC');
  let a = base.replace(/[^A-Za-z0-9.-]+/g, '-').replace(/^-+|-+$/g, '');
  if (a !== base) a = (a ? a + '-' : '') + crypto.createHash('sha1').update(base).digest('hex').slice(0, 8);
  return { base: a, ext };
}
function freePath(dir, base, ext) {
  let p = path.join(dir, base + ext), n = 2;
  while (fs.existsSync(p)) p = path.join(dir, `${base}-${n++}${ext}`);
  return p;
}

// ---------- text ----------
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** Plain text -> HTML. Blank line = new paragraph, single line break kept (poems). Words unchanged. */
export function textToHtml(text) {
  const t = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n').trim();
  if (!t) return '';
  return t.split(/\n[ \t]*\n+/).map((p) => '<p>' + esc(p.trim()).replace(/\n/g, '<br>\n') + '</p>').join('\n');
}
export function readText(file) {
  if (!file) return '';
  if (!fs.existsSync(file)) fail(`Cannot find the text file "${file}".`);
  if (!/\.(txt|text)$/i.test(file)) fail('The text must be a plain .txt file (save it from Word or Notepad as "Plain text", UTF-8).');
  const buf = fs.readFileSync(file);
  const s = buf.toString('utf8');
  if (s.includes('�')) fail(`"${file}" is not saved as UTF-8. In Notepad: File > Save as > Encoding: UTF-8.`);
  return s;
}
export const textOf = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
export function excerptOf(text) {
  const n = ZH ? 90 : 180;
  return text.length > n ? text.slice(0, n) + (ZH ? '……' : '…') : text;
}

// Simplified / Traditional (Chinese site only): count only, the text is never changed.
const HANS = '们说这来时会对为与从过还见爱无国学门问开关车书买卖东电话让认识语请读写听亲头题风飞马鱼鸟么丽欢验体点党团图场报梦观觉义礼圣经韩乐叶号岁罢谁该当传给结线红网总级细纸历应华万声处员实宝导将专气温汉满湾灾热争独现环产毕异叠疗尽监众矿码确祷禅种称稳穷笔节范筑简类粮纪约纯练组织继续罗习闻联职胆脸兴举旧艰艺苏虫术卫补规视览计订认讨训记访设许诉诊词试诗详诚误课论诸谋讲谢证译护变丰负财贫货质费贵贺资赐贱赖赠赶军软较载轻辈轮输转办农连进运远遥适选遗边邮乡医释针钟铁录钱错长闪闭间闲阅阵阳阴陆队随险虽双杂难灵页顺须颂预领颜愿顾饭饮馆惊斗麦黄齐齿龙龟个';
const HANT = '們說這來時會對為與從過還見愛無國學門問開關車書買賣東電話讓認識語請讀寫聽親頭題風飛馬魚鳥麼麗歡驗體點黨團圖場報夢觀覺義禮聖經韓樂葉號歲罷誰該當傳給結線紅網總級細紙歷應華萬聲處員實寶導將專氣溫漢滿灣災熱爭獨現環產畢異疊療盡監眾礦碼確禱禪種稱穩窮筆節範築簡類糧紀約純練組織繼續羅習聞聯職膽臉興舉舊艱藝蘇蟲術衛補規視覽計訂認討訓記訪設許訴診詞試詩詳誠誤課論諸謀講謝證譯護變豐負財貧貨質費貴賀資賜賤賴贈趕軍軟較載輕輩輪輸轉辦農連進運遠遙適選遺邊郵鄉醫釋針鐘鐵錄錢錯長閃閉間閒閱陣陽陰陸隊隨險雖雙雜難靈頁順須頌預領顏願顧飯飲館驚鬥麥黃齊齒龍龜個';
const hansSet = new Set(HANS), hantSet = new Set(HANT);
export function detectLang(text) {
  if (!ZH) return cfg.lang;
  let s = 0, t = 0;
  for (const ch of text) { if (hansSet.has(ch)) s++; else if (hantSet.has(ch)) t++; }
  return s > t ? 'zh-Hans' : 'zh-Hant';
}

// ---------- taxonomies ----------
const TAX_PATH = { category: 'category', post_tag: 'tag' };
/** Find a term by name or slug (case ignored). allowNew: create it (marked "added": true). */
export function term(tax, name, allowNew) {
  const all = readJson(TAX_FILE);
  const list = (all[tax] ??= []);
  const key = name.trim().toLowerCase();
  let t = list.find((x) => x.name.trim().toLowerCase() === key || x.slug.toLowerCase() === key);
  if (!t) {
    if (!allowNew) {
      const names = list.map((x) => x.name.trim()).sort((a, b) => a.localeCompare(b));
      fail(`There is no ${tax} called "${name}". Existing ones: ${names.join(' | ')}\n` +
        'Use one of these names, or add --new-category (or --new-speaker / --new-tag) to create a new one (ask the owner first).');
    }
    let slug = slugify(name), n = 2;
    while (list.some((x) => x.slug === slug)) slug = `${slugify(name)}-${n++}`;
    t = { slug, name: name.trim(), parent: null, description: '', items: 0, url: `/${TAX_PATH[tax] ?? tax}/${slug}/`, tax, added: true };
    list.push(t);
    writeJson(TAX_FILE, all);
    console.log(`  new ${tax}: ${t.name} (${t.url})`);
  }
  return { name: t.name, url: t.url, tax };
}
/** Remove terms that a script created ("added": true) and that no item uses any more. */
export function pruneAddedTerms(items) {
  const all = readJson(TAX_FILE);
  const used = new Set(items.flatMap((i) => [...i.categories, ...i.tags, ...i.speakers].map((t) => t.url)));
  let removed = 0;
  for (const tax of Object.keys(all)) {
    const before = all[tax].length;
    all[tax] = all[tax].filter((t) => !t.added || used.has(t.url));
    removed += before - all[tax].length;
  }
  if (removed) writeJson(TAX_FILE, all);
  return removed;
}

// ---------- expected counts (checked by the validator) ----------
export function bumpExpected(type, delta) {
  const e = readJson(EXPECTED);
  e.items += delta;
  e.byType[type] = (e.byType[type] ?? 0) + delta;
  writeJson(EXPECTED, e, 2);
}

// ---------- media ----------
function run(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true });
  if (r.error) return { code: -1, err: String(r.error) };
  return { code: r.status, err: r.stderr ?? '' };
}
export function needFfmpeg() {
  if (run('ffmpeg', ['-version']).code !== 0) fail('ffmpeg is needed for photos and audio but was not found. (It was installed in Phase 0; restart the computer or Claude if it is missing.)');
}
function jpegOrientation(file) {
  const fd = fs.openSync(file, 'r'); const buf = Buffer.alloc(256 * 1024); const n = fs.readSync(fd, buf, 0, buf.length, 0); fs.closeSync(fd);
  const b = buf.subarray(0, n);
  if (b[0] !== 0xff || b[1] !== 0xd8) return 1;
  let p = 2;
  while (p + 4 <= b.length && b[p] === 0xff) {
    const marker = b[p + 1]; const len = b.readUInt16BE(p + 2);
    if (marker === 0xda || marker === 0xd9) break;
    if (marker === 0xe1 && b.toString('latin1', p + 4, p + 10) === 'Exif\0\0') {
      try {
        const t = p + 10; const le = b.toString('latin1', t, t + 2) === 'II';
        const u16 = (o) => (le ? b.readUInt16LE(t + o) : b.readUInt16BE(t + o)); const u32 = (o) => (le ? b.readUInt32LE(t + o) : b.readUInt32BE(t + o));
        const ifd = u32(4); const cnt = u16(ifd);
        for (let i = 0; i < cnt; i++) { const e = ifd + 2 + i * 12; if (u16(e) === 0x0112) return u16(e + 8); }
      } catch {}
    }
    p += 2 + len;
  }
  return 1;
}
function webpSize(file) {
  const b = Buffer.alloc(30); const fd = fs.openSync(file, 'r'); fs.readSync(fd, b, 0, 30, 0); fs.closeSync(fd);
  const kind = b.toString('ascii', 12, 16);
  if (kind === 'VP8X') return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) };
  if (kind === 'VP8 ') return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
  if (kind === 'VP8L') { const n = b.readUInt32LE(21); return { width: 1 + (n & 0x3fff), height: 1 + ((n >> 14) & 0x3fff) }; }
  return {};
}
const IMG_EXT = /\.(jpe?g|png|webp|gif|bmp|tiff?|heic|heif)$/i;
/** Photo -> public/media/img/<y>/<m>/<name>.webp (same settings as Phase 2: max 1600 px, quality 78, no metadata). */
export function addImage(src, y, m) {
  if (!fs.existsSync(src)) fail(`Cannot find the photo "${src}".`);
  if (!IMG_EXT.test(src)) fail(`"${src}" is not a photo file this script knows (jpg, png, webp, gif, heic).`);
  const dir = path.join(PUBLIC_MEDIA, 'img', y, m);
  fs.mkdirSync(dir, { recursive: true });
  const { base } = asciiName(src);
  const out = freePath(dir, base, '.webp');
  const ORIENT = { 2: 'hflip,', 3: 'hflip,vflip,', 4: 'vflip,', 5: 'transpose=0,', 6: 'transpose=1,', 7: 'transpose=3,', 8: 'transpose=2,' };
  const o = /\.jpe?g$/i.test(src) ? jpegOrientation(src) : 1;
  const r = run('ffmpeg', ['-v', 'error', '-y', '-noautorotate', '-i', src, '-frames:v', '1',
    '-vf', (ORIENT[o] || '') + "scale='if(gte(iw,ih),min(1600,iw),-2)':'if(gte(iw,ih),-2,min(1600,ih))':flags=lanczos",
    '-map_metadata', '-1', '-c:v', 'libwebp', '-quality', '78', '-compression_level', '6', out]);
  if (r.code !== 0 || !fs.existsSync(out)) { try { fs.rmSync(out); } catch {} fail(`Could not convert the photo "${src}": ${r.err.trim().slice(0, 200)}`); }
  const site = '/media/' + path.relative(PUBLIC_MEDIA, out).split(path.sep).join('/');
  console.log(`  photo: ${path.basename(src)} -> public${site} (${Math.round(fs.statSync(out).size / 1024)} KB)`);
  return { src: site, ...webpSize(out) };
}
/** PDF -> public/media/files/<y>/<m>/<name>.pdf */
export function addPdf(src, y, m) {
  if (!fs.existsSync(src)) fail(`Cannot find the PDF "${src}".`);
  if (!/\.pdf$/i.test(src) || fs.readFileSync(src).subarray(0, 4).toString() !== '%PDF') fail(`"${src}" is not a PDF file.`);
  const bytes = fs.statSync(src).size;
  if (bytes > 50 * 1024 * 1024) fail('The PDF is bigger than 50 MB; GitHub Pages cannot hold it. Make it smaller first.');
  const dir = path.join(PUBLIC_MEDIA, 'files', y, m);
  fs.mkdirSync(dir, { recursive: true });
  const { base } = asciiName(src);
  const out = freePath(dir, base, '.pdf');
  fs.copyFileSync(src, out);
  console.log(`  pdf: ${path.basename(src)} (${(bytes / 1048576).toFixed(1)} MB)`);
  return { href: '/media/' + path.relative(PUBLIC_MEDIA, out).split(path.sep).join('/'), name: path.basename(src), bytes };
}
/** Audio -> local audio folder (MP3 kept as is; other formats converted like Phase 2). Returns the item's audio value. */
export function addAudio(src, y, m, music) {
  if (!fs.existsSync(src)) fail(`Cannot find the audio file "${src}".`);
  if (!/\.(mp3|wav|wma|m4a|aac|ogg|flac|aiff?)$/i.test(src)) fail(`"${src}" is not an audio file this script knows (mp3, wav, wma, m4a, aac, ogg, flac, aiff).`);
  const dir = path.join(LOCAL_AUDIO_ROOT, 'audio', y, m);
  fs.mkdirSync(dir, { recursive: true });
  const { base } = asciiName(src);
  const out = freePath(dir, base, '.mp3');
  if (/\.mp3$/i.test(src)) fs.copyFileSync(src, out);
  else {
    const a = music ? ['-ac', '2', '-b:a', '128k'] : ['-ac', '1', '-b:a', '64k'];
    const r = run('ffmpeg', ['-v', 'error', '-y', '-i', src, '-vn', '-map_metadata', '-1', '-c:a', 'libmp3lame', ...a, out]);
    if (r.code !== 0 || !fs.existsSync(out)) { try { fs.rmSync(out); } catch {} fail(`Could not convert the audio "${src}": ${r.err.trim().slice(0, 200)}`); }
  }
  const rel = path.relative(LOCAL_AUDIO_ROOT, out).split(path.sep).join('/');
  console.log(`  audio: ${path.basename(src)} -> ${rel} (${(fs.statSync(out).size / 1048576).toFixed(1)} MB, not uploaded yet: run upload-audio)`);
  return AUDIO_TOKEN + '/' + encodeURI(rel);
}
export function youtubeId(url) {
  const id = (url.match(/(?:youtu\.be\/|[?&]v=|embed\/|shorts\/)([A-Za-z0-9_-]{6,20})/) || [])[1];
  if (!id) fail(`"${url}" does not look like a YouTube link.`);
  return id;
}

// ---------- a new item ----------
export function newItem(fields) {
  const body = fields.body ?? '';
  const text = textOf(body);
  return {
    id: fields.id, title: fields.title, slug: fields.slug, type: fields.type, date: fields.date, modified: fields.date.replace(/\+00:00$/, ''),
    url: fields.url, lang: detectLang(fields.title + text),
    categories: fields.categories ?? [], tags: fields.tags ?? [], speakers: fields.speakers ?? [],
    cover: fields.cover ?? null, headerImage: null,
    audio: fields.audio ?? [], video: fields.video ?? [], pdf: fields.pdf ?? [], images: fields.images ?? [],
    excerpt: excerptOf(text || fields.title),
    template: null, parent: null, menuOrder: 0, children: [], customTitle: null, description: null,
    isFrontPage: false, isPostsPage: false, oldUrls: [],
    body,
  };
}

// ---------- running other commands ----------
/** Build the site and run the validator. Returns true when it passes. Output goes to the screen. */
export function buildAndValidate() {
  console.log('\nBuilding the site and checking it (1-3 minutes)...');
  // same as `npm run build` (astro build && pagefind --site dist), run with this Node directly (no shell needed)
  const opt = { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'] };
  const b = spawnSync(process.execPath, ['node_modules/astro/bin/astro.mjs', 'build'], opt);
  const p = b.status === 0 ? spawnSync(process.execPath, ['node_modules/pagefind/lib/runner/bin.cjs', '--site', 'dist'], opt) : b;
  if (p.status !== 0) { console.error('The build FAILED (see the messages above).'); return false; }
  const v = spawnSync(process.execPath, ['scripts/validate.mjs'], { cwd: ROOT, encoding: 'utf8' });
  const rep = fs.existsSync(path.join(ROOT, 'reports/validate.json')) ? readJson(path.join(ROOT, 'reports/validate.json')) : null;
  if (v.status !== 0 || !rep?.ok) {
    console.error('The check FAILED. Problems by kind: ' + JSON.stringify(rep?.problemsByKind ?? {}) + ' (details: reports/validate.json)');
    return false;
  }
  console.log(`Check passed: ${rep.info.items} items, ${rep.info.links.checked} internal links, 0 broken, ${rep.info.distMB} MB.`);
  return true;
}
export function git(args, opts = {}) {
  const r = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8', windowsHide: true, ...opts });
  if (r.error) fail('Git is not installed or not on PATH.');
  return { code: r.status, out: (r.stdout ?? '').trim(), raw: r.stdout ?? '', err: (r.stderr ?? '').trim() };
}
export function requireRepo() {
  if (git(['rev-parse', '--is-inside-work-tree']).out !== 'true' || git(['rev-parse', '--show-toplevel']).out.toLowerCase() !== ROOT.split(path.sep).join('/').toLowerCase())
    fail('This folder is not a Git repository connected to GitHub yet. That is set up once, in Phase 6 (go live).');
}
/** Ask a question in a terminal. Returns the answer, or null when there is no terminal (e.g. run by Claude). */
export async function ask(question) {
  if (!process.stdin.isTTY) return null;
  const rl = (await import('node:readline/promises')).createInterface({ input: process.stdin, output: process.stdout });
  const a = await rl.question(question);
  rl.close();
  return a.trim();
}
/** Title of an item file in the working tree or in a commit. */
export function itemTitle(file, rev) {
  try {
    const s = rev ? git(['show', `${rev}:${file}`]).out : fs.readFileSync(path.join(ROOT, file), 'utf8');
    const j = JSON.parse(s);
    return `${j.title} (${j.type}, ${j.url})`;
  } catch { return file; }
}
export { spawn };
