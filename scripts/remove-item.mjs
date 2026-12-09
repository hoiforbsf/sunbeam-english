// Remove one item (article, sermon, gallery or page) from the site.
// npm run remove-item -- --id 1234            shows what would be removed (changes nothing)
// npm run remove-item -- --id 1234 --yes      removes it (only after the owner has agreed)
// Removes src/content/items/<id>.json and the photos/PDFs in public/media that no other item uses.
// Local audio copies and audio already uploaded to R2 are left alone. Published items can be brought back
// with undo-last-publish or from Git history.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import * as T from './lib/tools.mjs';

const { values: a } = parseArgs({ options: { id: { type: 'string' }, yes: { type: 'boolean' } } });
const items = T.readItems();
const item = items.find((i) => i.id === +a.id);
if (!item) T.fail(`There is no item number ${a.id ?? '(none given)'}.`);
if (item.isFrontPage || item.isPostsPage) T.fail('This is the home page or the blog page; it cannot be removed this way.');
const others = items.filter((i) => i !== item);
const kids = others.filter((i) => i.parent === item.id);
if (kids.length) T.fail(`Other pages sit under this page (${kids.map((k) => k.id).join(', ')}). Move or remove them first.`);

const mediaOf = (i) => {
  const s = JSON.stringify({ cover: i.cover, images: i.images, pdf: i.pdf, headerImage: i.headerImage, body: i.body });
  return new Set([...s.matchAll(/\/media\/[^"'\\\s<>)]+/g)].map((x) => decodeURI(x[0])));
};
const usedElsewhere = new Set(others.flatMap((i) => [...mediaOf(i)]));
const files = [...mediaOf(item)].filter((p) => !usedElsewhere.has(p) && !p.startsWith('/media/theme/'))
  .map((p) => path.join(T.ROOT, 'public', p)).filter((p) => fs.existsSync(p));

console.log(`Item ${item.id}: "${item.title}" (${item.type}, ${T.cfg.siteUrl}${item.url})`);
console.log(`Files only this item uses: ${files.length}` + (files.length ? '\n  ' + files.map((f) => path.relative(T.ROOT, f)).join('\n  ') : ''));
if (item.audio.length) console.log(`Audio (${item.audio.length}) is NOT deleted (local copy and R2 stay).`);
if (!a.yes) { console.log('\nNothing changed. To remove it, run again with --yes (only after the owner agrees).'); process.exit(0); }

fs.rmSync(path.join(T.ITEMS, `${item.id}.json`));
for (const f of files) fs.rmSync(f);
// keep other items' child lists in step
for (const o of others) if (o.children.includes(item.id)) { o.children = o.children.filter((c) => c !== item.id); T.writeItem(o); }
const pruned = T.pruneAddedTerms(others);
T.bumpExpected(item.type, -1);
console.log(`\nRemoved item ${item.id}, ${files.length} file(s)` + (pruned ? `, ${pruned} unused new categor(ies)/tag(s)` : '') + '. Nothing is online yet; publish to update the website.');
