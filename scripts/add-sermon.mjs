// Add a new sermon / audio / video item (shown under "Video & Audio").
// npm run add-sermon -- --title "Title" (--audio talk.mp3 | --youtube URL) [--speaker "Name"]... [--category "Name"]... [--tag "Name"]...
//                       [--text notes.txt] [--pdf notes.pdf] [--music] [--date 2026-12-31] [--new-speaker] [--new-category] [--new-tag]
// Audio is copied to the local audio folder; it goes online only with `npm run upload-audio`.
import { parseArgs } from 'node:util';
import * as T from './lib/tools.mjs';

const { values: a } = parseArgs({ options: {
  title: { type: 'string' }, audio: { type: 'string', multiple: true }, youtube: { type: 'string', multiple: true },
  speaker: { type: 'string', multiple: true }, category: { type: 'string', multiple: true }, tag: { type: 'string', multiple: true },
  text: { type: 'string' }, pdf: { type: 'string', multiple: true }, music: { type: 'boolean' }, date: { type: 'string' },
  'new-speaker': { type: 'boolean' }, 'new-category': { type: 'boolean' }, 'new-tag': { type: 'boolean' },
} });
if (!a.title?.trim()) T.fail('Give a title: --title "..."');
if (!a.audio && !a.youtube) T.fail('Give the recording: --audio file.mp3 and/or --youtube https://youtu.be/...');
if (a.audio) T.needFfmpeg();

const items = T.readItems();
const { iso, y, m } = T.itemDate(a.date);
const { slug, url } = T.uniqueUrl(items, '/sermons/', T.slugify(a.title));
const item = T.newItem({
  id: T.nextId(items), title: a.title.trim(), slug, type: 'sermons', date: iso, url,
  speakers: (a.speaker ?? []).map((s) => T.term('sermons-speakers', s, a['new-speaker'])),
  categories: (a.category ?? []).map((c) => T.term('sermons-category', c, a['new-category'])),
  tags: (a.tag ?? []).map((t) => T.term('sermons-tag', t, a['new-tag'])),
  audio: (a.audio ?? []).map((f) => T.addAudio(f, y, m, a.music)),
  video: (a.youtube ?? []).map(T.youtubeId),
  pdf: (a.pdf ?? []).map((f) => T.addPdf(f, y, m)).map((p) => ({ ...p, href: encodeURI(p.href) })),
  body: T.textToHtml(T.readText(a.text)),
});
T.writeItem(item);
T.bumpExpected('sermons', 1);
console.log(`\nAdded sermon ${item.id}: "${item.title}"\n  address: ${T.cfg.siteUrl}${item.url}\n  file: src/content/items/${item.id}.json\n` +
  'Nothing is online yet. Next: npm run preview (look at it)' + (item.audio.length ? ', npm run upload-audio' : '') + ', then npm run publish.');
