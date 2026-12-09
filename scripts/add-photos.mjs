// Photos: make a new gallery, or add photos to an existing gallery or article.
// New gallery:  npm run add-photos -- --title "Title" photo1.jpg photo2.jpg ... (or a folder of photos)
//               [--category "Gallery category"] [--text words.txt] [--date 2026-12-31] [--new-category]
// Add to item:  npm run add-photos -- --to 1234 photo1.jpg ...   (a gallery gets them in its photo grid;
//               an article or page gets them added at the end of its text)
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import * as T from './lib/tools.mjs';

const { values: a, positionals } = parseArgs({ allowPositionals: true, options: {
  title: { type: 'string' }, to: { type: 'string' }, category: { type: 'string', multiple: true }, text: { type: 'string' },
  date: { type: 'string' }, 'new-category': { type: 'boolean' },
} });
const files = positionals.flatMap((p) => (fs.existsSync(p) && fs.statSync(p).isDirectory()
  ? fs.readdirSync(p).filter((f) => /\.(jpe?g|png|webp|gif|heic|heif)$/i.test(f)).sort().map((f) => path.join(p, f)) : [p]));
if (!files.length) T.fail('Give the photos (files or a folder) after the options.');
if (!a.title && !a.to) T.fail('Give --title "..." for a new gallery, or --to <item number> to add to an existing one.');
T.needFfmpeg();

const items = T.readItems();
if (a.to) {
  const item = items.find((i) => i.id === +a.to);
  if (!item) T.fail(`There is no item number ${a.to}.`);
  const { y, m } = T.itemDate();
  const imgs = files.map((f) => T.addImage(f, y, m)).map((i) => ({ ...i, src: encodeURI(i.src) }));
  if (item.type === 'gallery') item.images.push(...imgs);
  else item.body += '\n' + imgs.map((i) => `<p><img src="${i.src}" width="${i.width}" height="${i.height}" loading="lazy" alt=""></p>`).join('\n');
  item.cover ??= imgs[0];
  item.modified = new Date().toISOString().slice(0, 19);
  T.writeItem(item);
  console.log(`\nAdded ${imgs.length} photo(s) to ${item.id}: "${item.title}" (${T.cfg.siteUrl}${item.url})\nNothing is online yet. Next: npm run preview, then npm run publish.`);
} else {
  const { iso, y, m } = T.itemDate(a.date);
  const { slug, url } = T.uniqueUrl(items, '/gallery/', T.slugify(a.title));
  const imgs = files.map((f) => T.addImage(f, y, m)).map((i) => ({ ...i, src: encodeURI(i.src) }));
  const item = T.newItem({
    id: T.nextId(items), title: a.title.trim(), slug, type: 'gallery', date: iso, url,
    categories: (a.category ?? []).map((c) => T.term('gallery-category', c, a['new-category'])),
    images: imgs, cover: imgs[0], body: T.textToHtml(T.readText(a.text)),
  });
  T.writeItem(item);
  T.bumpExpected('gallery', 1);
  console.log(`\nAdded gallery ${item.id}: "${item.title}" with ${imgs.length} photo(s)\n  address: ${T.cfg.siteUrl}${item.url}\n` +
    'Nothing is online yet. Next: npm run preview, then npm run publish.');
}
