// Upload audio files to Cloudflare R2 (only the ones not there yet).
// npm run upload-audio                 check what is missing on R2 and upload it (needs ..\.env, see below)
// npm run upload-audio -- --dry-run    only list what the site uses and what exists locally (no internet, no .env)
//
// The owner fills in ..\.env (in the parent folder, never in this repo) with:
//   R2_ACCOUNT_ID=...  R2_ACCESS_KEY_ID=...  R2_SECRET_ACCESS_KEY=...  R2_BUCKET=...
// This script never prints those values.
// R2 key = <path of audioBase in site.config.mjs> + "audio/<year>/<month>/<file>.mp3".
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { parseArgs } from 'node:util';
import * as T from './lib/tools.mjs';

const { values: a } = parseArgs({ options: { 'dry-run': { type: 'boolean' }, 'self-test': { type: 'boolean' } } });

// ---------- AWS Signature V4 (R2 speaks the S3 API) ----------
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const hmac = (k, s) => crypto.createHmac('sha256', k).update(s).digest();
const enc3986 = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
export function signV4({ method, host, path: p, headers, payloadHash, keyId, secret, region, service = 's3', amzDate }) {
  const h = { ...Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v).trim()])), host, 'x-amz-content-sha256': payloadHash, 'x-amz-date': amzDate };
  const names = Object.keys(h).sort();
  const canon = [method, p, '', names.map((n) => `${n}:${h[n]}\n`).join(''), names.join(';'), payloadHash].join('\n');
  const scope = `${amzDate.slice(0, 8)}/${region}/${service}/aws4_request`;
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256(canon)].join('\n');
  const kSign = hmac(hmac(hmac(hmac('AWS4' + secret, amzDate.slice(0, 8)), region), service), 'aws4_request');
  const sig = crypto.createHmac('sha256', kSign).update(toSign).digest('hex');
  h.authorization = `AWS4-HMAC-SHA256 Credential=${keyId}/${scope}, SignedHeaders=${names.join(';')}, Signature=${sig}`;
  return h;
}
if (a['self-test']) {
  // AWS documentation example (S3 GetObject with Range); expected signature is published by AWS.
  const h = signV4({ method: 'GET', host: 'examplebucket.s3.amazonaws.com', path: '/test.txt', headers: { range: 'bytes=0-9' },
    payloadHash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', keyId: ['AKIA', 'IOSFODNN7EXAMPLE'].join(''),
    secret: ['wJalrXUtnFEMI', 'K7MDENG', 'bPxRfiCYEXAMPLEKEY'].join('/'), // AWS's public example key, split so secret scanners do not flag it
    region: 'us-east-1', amzDate: '20130524T000000Z' });
  const ok = h.authorization.endsWith('Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41');
  console.log('signature self-test:', ok ? 'PASS' : 'FAIL');
  process.exit(ok ? 0 : 1);
}

// ---------- what the site uses ----------
const prefix = new URL(T.cfg.audioBase).pathname.replace(/^\/+/, '').replace(/\/?$/, '/').replace(/^\/$/, '');
const rels = new Set();
for (const it of T.readItems()) {
  const s = JSON.stringify(it);
  for (const m of s.matchAll(/\{\{AUDIO\}\}\/([^"\\]+)/g)) rels.add(decodeURI(m[1]));
}
const list = [...rels].sort().map((rel) => ({ rel, key: prefix + rel, file: path.join(T.LOCAL_AUDIO_ROOT, rel) }));
const missingLocal = list.filter((x) => !fs.existsSync(x.file));
console.log(`Audio files the site uses: ${list.length}; missing on this computer: ${missingLocal.length}`);
for (const x of missingLocal.slice(0, 20)) console.log('  missing locally: ' + x.rel);
if (a['dry-run']) {
  console.log(`R2 keys start with "${prefix || '(bucket root)'}audio/". Dry run: nothing was sent.`);
  process.exit(0);
}

// ---------- credentials (never printed) ----------
const envFile = path.resolve(T.ROOT, '../.env');
if (!fs.existsSync(envFile)) T.fail(`The key file ${envFile} does not exist yet. The owner creates it (Phase 6b); never paste keys into the chat.`);
const env = {};
for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
const need = ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET'];
const absent = need.filter((k) => !env[k]);
if (absent.length) T.fail(`..\\.env is missing these names: ${absent.join(', ')} (values are not shown).`);
const host = `${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`;

async function r2(method, key, body, extra = {}) {
  const p = '/' + enc3986(env.R2_BUCKET) + '/' + key.split('/').map(enc3986).join('/');
  const amzDate = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const headers = signV4({ method, host, path: p, headers: extra, payloadHash: 'UNSIGNED-PAYLOAD', keyId: env.R2_ACCESS_KEY_ID, secret: env.R2_SECRET_ACCESS_KEY, region: 'auto', amzDate });
  delete headers.host;
  return fetch(`https://${host}${p}`, { method, headers, body });
}

// ---------- check and upload ----------
let uploaded = 0, present = 0, failed = 0, bytes = 0;
const todo = list.filter((x) => fs.existsSync(x.file));
let i = 0;
async function worker() {
  while (i < todo.length) {
    const x = todo[i++];
    const size = fs.statSync(x.file).size;
    const head = await r2('HEAD', x.key).catch((e) => ({ status: 0, e }));
    if (head.status === 200 && +head.headers.get('content-length') === size) { present++; continue; }
    if (head.status === 401 || head.status === 403) T.fail('R2 refused the key (401/403). Check the token in ..\\.env has write access to this bucket.');
    const put = await r2('PUT', x.key, fs.readFileSync(x.file), { 'content-type': 'audio/mpeg', 'content-length': size, 'cache-control': 'public, max-age=31536000' }).catch((e) => ({ status: 0, e }));
    const check = put.status === 200 ? await r2('HEAD', x.key).catch(() => ({ status: 0 })) : { status: 0 };
    if (check.status === 200 && +check.headers.get('content-length') === size) { uploaded++; bytes += size; console.log(`  uploaded ${x.key} (${(size / 1048576).toFixed(1)} MB)`); }
    else { failed++; console.log(`  FAILED ${x.key} (status ${put.status})`); }
  }
}
await Promise.all(Array.from({ length: 4 }, worker));
console.log(`\nAlready on R2: ${present}. Uploaded now: ${uploaded} (${(bytes / 1048576).toFixed(1)} MB). Failed: ${failed}. Missing on this computer: ${missingLocal.length}.`);
process.exit(failed ? 1 : 0);
