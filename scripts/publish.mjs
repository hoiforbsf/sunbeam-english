// Put the changes on the website.
// npm run publish                         shows what will change, builds and checks the site. Sends NOTHING.
//                                          (In a terminal it then asks you to type "publish".)
// npm run publish -- --confirmed          same checks, then commit + push. Claude uses this ONLY after the owner
//                                          has said "publish" in the chat for exactly this summary.
// Options: --message "text" (commit text), --skip-audio-check (when audio is knowingly not uploaded yet).
// GitHub Actions then builds and deploys the website (about 2-5 minutes).
import { parseArgs } from 'node:util';
import * as T from './lib/tools.mjs';

const { values: a } = parseArgs({ options: { confirmed: { type: 'boolean' }, message: { type: 'string' }, 'skip-audio-check': { type: 'boolean' } } });
T.requireRepo();
const branch = T.git(['branch', '--show-current']).out;
if (branch !== 'main') T.fail(`This folder is on branch "${branch}", not "main". Ask for help before publishing.`);

// ---------- summary ----------
const status = T.git(['status', '--porcelain', '-uall', '-z']).raw.split('\0').filter(Boolean)
  .map((l) => ({ code: l.slice(0, 2), file: l.slice(3) }));
if (!status.length) { console.log('Nothing to publish: there are no changes since the last publish.'); process.exit(0); }
const itemRe = /^src\/content\/items\/\d+\.json$/;
const added = [], changed = [], removed = [], media = [], other = [];
for (const s of status) {
  if (itemRe.test(s.file)) {
    if (s.code.includes('D')) removed.push(T.itemTitle(s.file, 'HEAD'));
    else if (s.code.includes('?') || s.code.includes('A')) added.push(T.itemTitle(s.file));
    else changed.push(T.itemTitle(s.file));
  } else if (s.file.startsWith('public/media/')) media.push(s);
  else other.push(s);
}
console.log('WHAT WILL CHANGE ON THE WEBSITE');
if (added.length) console.log(`New (${added.length}):\n  ` + added.join('\n  '));
if (changed.length) console.log(`Changed (${changed.length}):\n  ` + changed.join('\n  '));
if (removed.length) console.log(`Removed (${removed.length}):\n  ` + removed.join('\n  '));
if (media.length) console.log(`Photo/PDF files: ${media.filter((s) => !s.code.includes('D')).length} added or changed, ${media.filter((s) => s.code.includes('D')).length} removed`);
if (other.length) console.log(`Other files (${other.length}):\n  ` + other.map((s) => `${s.code.trim()} ${s.file}`).join('\n  '));

// ---------- audio must already be online ----------
const newAudio = [];
for (const s of status) if (itemRe.test(s.file) && !s.code.includes('D')) {
  const before = T.git(['show', `HEAD:${s.file}`]).out;
  const now = JSON.stringify(T.readJson(`${T.ROOT}/${s.file}`));
  for (const m of now.matchAll(/\{\{AUDIO\}\}\/([^"\\]+)/g)) if (!before.includes(m[1])) newAudio.push(m[1]);
}
if (newAudio.length && !a['skip-audio-check']) {
  const base = T.cfg.audioBase.replace(/\/$/, '');
  const notOnline = [];
  for (const rel of new Set(newAudio)) {
    const r = await fetch(`${base}/${rel}`, { method: 'HEAD' }).catch(() => null);
    if (!r || r.status !== 200) notOnline.push(rel);
  }
  if (notOnline.length) T.fail(`${notOnline.length} new audio file(s) are not online yet:\n  ${notOnline.join('\n  ')}\nRun: npm run upload-audio   (then publish again).`);
  console.log(`New audio: ${newAudio.length} file(s), all online.`);
}

// ---------- build and check ----------
if (!T.buildAndValidate()) T.fail('Nothing was published because the check failed. Fix the problem first (ask Claude).');

const titles = [...added, ...changed].map((t) => t.replace(/ \(.*$/, ''));
const msg = a.message ?? ('Publish: ' + (titles.length ? titles.slice(0, 3).join('; ') + (titles.length > 3 ? ` and ${titles.length - 3} more` : '') : removed.length ? `remove ${removed.length} item(s)` : 'site update'));

let go = !!a.confirmed;
if (!go) {
  const answer = await T.ask('\nType publish and press Enter to put this on the website (anything else cancels): ');
  if (answer === null) {
    console.log('\nREADY, NOTHING SENT. Show the owner the summary above. Only after the owner says "publish", run:\n  npm run publish -- --confirmed');
    process.exit(0);
  }
  go = answer.toLowerCase() === 'publish';
  if (!go) { console.log('Cancelled. Nothing was sent.'); process.exit(0); }
}

// ---------- commit and push ----------
if (!T.git(['config', 'user.name']).out || !T.git(['config', 'user.email']).out)
  T.fail('Git does not know who is publishing (user.name / user.email). This is set once in Phase 6.');
T.git(['add', '-A']);
const c = T.git(['commit', '-m', msg.startsWith('Publish:') ? msg : 'Publish: ' + msg]);
if (c.code !== 0) T.fail('Could not save the changes (git commit): ' + (c.err || c.out).slice(0, 300));
const sha = T.git(['rev-parse', '--short', 'HEAD']).out;
const p = T.git(['push', 'origin', 'main']);
if (p.code !== 0) T.fail(`Saved locally as ${sha}, but sending to GitHub failed: ${p.err.slice(0, 300)}\nNothing changed on the website. Check the internet connection, then run: git push origin main`);
console.log(`\nPUBLISHED (${sha}). GitHub now builds the website; it is usually live in 2-5 minutes.\nIf something looks wrong afterwards: npm run undo-last-publish`);
