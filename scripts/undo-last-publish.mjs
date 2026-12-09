// Undo the most recent publish that has not been undone yet.
// npm run undo-last-publish                  shows which publish would be undone. Sends NOTHING.
// npm run undo-last-publish -- --confirmed   makes a NEW commit that reverses it, checks the site, and pushes.
//                                             Claude uses this ONLY after the owner has said "undo" for exactly that publish.
// History is never rewritten: the old publish and its undo both stay in Git. Running it again undoes the publish
// before that one. To bring back something that was undone, add/publish it again (Claude can restore it from Git).
import { parseArgs } from 'node:util';
import * as T from './lib/tools.mjs';

const { values: a } = parseArgs({ options: { confirmed: { type: 'boolean' } } });
T.requireRepo();
if (T.git(['branch', '--show-current']).out !== 'main') T.fail('This folder is not on branch "main". Ask for help.');
if (T.git(['status', '--porcelain']).out) T.fail('There are unpublished changes in this folder. Publish them or ask Claude to put them aside before undoing.');

const log = T.git(['log', '--format=%H%x1f%s%x1f%b%x1e', '-n', '500']).out.split('\x1e').map((r) => r.trim()).filter(Boolean)
  .map((r) => { const [sha, subject, body] = r.split('\x1f'); return { sha, subject, body: body ?? '' }; });
const reverted = new Set(log.flatMap((c) => [...c.body.matchAll(/This reverts commit ([0-9a-f]{40})/g)].map((m) => m[1])));
const target = log.find((c) => c.subject.startsWith('Publish:') && !reverted.has(c.sha));
if (!target) T.fail('There is no publish to undo.');

const files = T.git(['show', '--name-status', '--format=', target.sha]).out.split('\n').filter(Boolean);
const when = T.git(['show', '-s', '--format=%ci', target.sha]).out;
console.log(`LAST PUBLISH: ${target.subject}\n  made ${when}, commit ${target.sha.slice(0, 7)}`);
for (const f of files) {
  const [code, file] = f.split('\t');
  if (/^src\/content\/items\/\d+\.json$/.test(file)) {
    const t = code === 'D' ? T.itemTitle(file, target.sha + '^') : T.itemTitle(file, target.sha);
    console.log(`  ${code === 'A' ? 'will disappear' : code === 'D' ? 'will come back' : 'will go back to before'}: ${t}`);
  }
}
console.log(`  (${files.length} file(s) in total)`);
if (!a.confirmed) {
  console.log('\nNOTHING CHANGED. Only after the owner says "undo" for this publish, run:\n  npm run undo-last-publish -- --confirmed');
  process.exit(0);
}

const r = T.git(['revert', '--no-commit', target.sha]);
if (r.code !== 0) {
  T.git(['revert', '--abort']);
  T.fail('This publish cannot be undone automatically because later publishes changed the same files. Nothing was changed. Ask Claude to fix it by hand.');
}
const c = T.git(['commit', '-m', `Undo: ${target.subject}\n\nThis reverts commit ${target.sha}.`]);
if (c.code !== 0) { T.git(['revert', '--abort']); T.fail('Could not save the undo (git commit): ' + (c.err || c.out).slice(0, 300)); }
if (!T.buildAndValidate()) T.fail('The undo is saved on this computer but NOT sent, because the check failed. Ask Claude for help.');
const p = T.git(['push', 'origin', 'main']);
if (p.code !== 0) T.fail(`Undo saved locally but sending to GitHub failed: ${p.err.slice(0, 300)}\nRun again later: git push origin main`);
console.log(`\nUNDONE. GitHub now rebuilds the website (2-5 minutes). Commit ${T.git(['rev-parse', '--short', 'HEAD']).out}.`);
