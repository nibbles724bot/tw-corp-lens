// 「整理資料」用到的程式指紋。指紋沒變，代表這次只改了畫面，可以沿用已整理好的資料直接上線。
// 用法：node scripts/inputs.mjs → 印出指紋
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

const root = join(import.meta.dirname, '..');
/** 這幾支不影響資料內容。 */
const SKIP = new Set(['inputs.mjs', 'serve.mjs', 'stamp.mjs']);

/** scripts/ 裡的程式，加上它們（層層）引用到的檔案。 */
export function inputFiles() {
  const seen = new Set(), walk = (p) => {
    if (seen.has(p)) return; seen.add(p);
    for (const m of readFileSync(p, 'utf8').matchAll(/(?:from|import)\s*\(?\s*'(\.[^']+)'/g)) walk(join(dirname(p), m[1]));
  };
  for (const f of readdirSync(join(root, 'scripts')).sort()) if (f.endsWith('.mjs') && !SKIP.has(f)) walk(join(root, 'scripts', f));
  return [...seen].map((p) => relative(root, p)).sort();
}
export const fingerprint = () => { const h = createHash('sha256'); for (const f of inputFiles()) h.update(f).update('\0').update(readFileSync(join(root, f))).update('\0'); return h.digest('hex').slice(0, 16); };

if (process.argv[1] === import.meta.filename) console.log(fingerprint());
