// Add a new article (blog post).
// npm run new-post -- --title "Title" --text story.txt [--category "Name"]... [--tag "Name"]... [--image photo.jpg]...
//                     [--audio song.mp3] [--music] [--youtube URL] [--pdf file.pdf] [--date 2026-12-31] [--new-category] [--new-tag]
// The text file's words are used exactly as written (blank line = new paragraph, line break kept).
import { parseArgs } from 'node:util';
import * as T from './lib/tools.mjs';

const { values: a } = parseArgs({ options: {
  title: { type: 'string' }, text: { type: 'string' }, category: { type: 'string', multiple: true }, tag: { type: 'string', multiple: true },
  image: { type: 'string', multiple: true }, audio: { type: 'string', multiple: true }, music: { type: 'boolean' }, youtube: { type: 'string', multiple: true },
  pdf: { type: 'string', multiple: true }, date: { type: 'string' }, 'new-category': { type: 'boolean' }, 'new-tag': { type: 'boolean' },
} });
if (!a.title?.trim()) T.fail('Give a title: --title "..."');
if (!a.text && !a.image && !a.audio && !a.youtube) T.fail('Give the article text: --text file.txt (or at least a photo, audio or YouTube link).');
if (a.image || a.audio) T.needFfmpeg();

const items = T.readItems();
const { iso, y, m } = T.itemDate(a.date);
const { slug, url } = T.uniqueUrl(items, `/${y}/${m}/`, T.slugify(a.title));
const categories = (a.category ?? []).map((c) => T.term('category', c, a['new-category']));
const tags = (a.tag ?? []).map((t) => T.term('post_tag', t, a['new-tag']));
const images = (a.image ?? []).map((f) => T.addImage(f, y, m));
const imgHtml = images.map((i) => `<p><img src="${encodeURI(i.src)}" width="${i.width}" height="${i.height}" loading="lazy" alt=""></p>`).join('\n');
const body = [imgHtml, T.textToHtml(T.readText(a.text))].filter(Boolean).join('\n');
const item = T.newItem({
  id: T.nextId(items), title: a.title.trim(), slug, type: 'post', date: iso, url, categories, tags,
  cover: images[0] ? { ...images[0], src: encodeURI(images[0].src) } : null,
  audio: (a.audio ?? []).map((f) => T.addAudio(f, y, m, a.music)),
  video: (a.youtube ?? []).map(T.youtubeId),
  pdf: (a.pdf ?? []).map((f) => T.addPdf(f, y, m)).map((p) => ({ ...p, href: encodeURI(p.href) })),
  body,
});
T.writeItem(item);
T.bumpExpected('post', 1);
console.log(`\nAdded article ${item.id}: "${item.title}"\n  address: ${T.cfg.siteUrl}${item.url}\n  file: src/content/items/${item.id}.json\n` +
  'Nothing is online yet. Next: npm run preview (look at it), then npm run publish.');
