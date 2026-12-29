// 試下載一個月的裁判書，只回報大小與欄位。紀錄檔是公開的：不印帳密、權杖、裁判內容或任何姓名。
import { createWriteStream } from 'node:fs';
import { readdir, readFile, stat, mkdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';

const U = 'https://opendata.judicial.gov.tw', { JUDICIAL_USER: user, JUDICIAL_PASSWORD: pwd } = process.env;
console.log('帳號', user ? '有讀到' : '沒有讀到', '密碼', pwd ? '有讀到' : '沒有讀到');
if (!user || !pwd) process.exit(1);
const r = await fetch(`${U}/api/MemberTokens`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ memberAccount: user, pwd }) });
const j = await r.json().catch(() => ({})), token = j.token ?? j.data?.token;
console.log('登入', r.status, token ? '成功' : `失敗：${String(j.message ?? '').slice(0, 80)}`, '欄位', Object.keys(j).join());
if (!token) process.exit(1);
const sets = await (await fetch(`${U}/data/api/rest/categories/051/resources`)).json();
const f = sets.find((x) => /^202609裁判書/.test(x.title)).filesets[0], t0 = Date.now();
const d = await fetch(`${U}/api/FilesetLists/${f.fileSetId}/file`, { headers: { authorization: `Bearer ${token.replace(/^Bearer /, '')}` } });
console.log('下載', d.status, d.headers.get('content-type'), d.headers.get('content-length'));
if (!d.ok) { console.log((await d.text()).slice(0, 120)); process.exit(1); }
await mkdir('jud', { recursive: true });
await pipeline(Readable.fromWeb(d.body), createWriteStream('jud/a.rar'));
console.log('壓縮檔 MB', ((await stat('jud/a.rar')).size / 1e6).toFixed(1), '秒', ((Date.now() - t0) / 1e3).toFixed(0));
const t1 = Date.now();
execFileSync('unrar', ['x', '-idq', '-o+', 'jud/a.rar', 'jud/x/'], { stdio: 'inherit' });
const all = (await readdir('jud/x', { recursive: true, withFileTypes: true })).filter((e) => e.isFile());
console.log('檔案數', all.length, '解壓秒', ((Date.now() - t1) / 1e3).toFixed(0));
const dirs = {}, title = {}, keys = {};
let bytes = 0, corp = 0, head = 0, n = 0;
const t2 = Date.now();
for (const e of all) {
  const p = `${e.parentPath}/${e.name}`, s = await readFile(p, 'utf8');
  bytes += s.length; const dir = e.parentPath.split('/').pop(); dirs[dir] = (dirs[dir] ?? 0) + 1;
  let o; try { o = JSON.parse(s); } catch { keys['不是 JSON'] = (keys['不是 JSON'] ?? 0) + 1; continue; }
  n++; const k = Object.keys(o).join(); keys[k] = (keys[k] ?? 0) + 1;
  const full = String(o.JFULL ?? ''), top = full.slice(0, 600);
  if (/公司/.test(full)) corp++;
  if (/(?:原告|被告|聲請人|相對人|債權人|債務人|上訴人|抗告人)[^\n]{0,40}公司/.test(top)) { head++; const c = String(o.JTITLE ?? '').slice(0, 12); title[c] = (title[c] ?? 0) + 1; }
}
console.log('讀取秒', ((Date.now() - t2) / 1e3).toFixed(0), '字元 M', (bytes / 1e6).toFixed(0), 'JSON', n, '內文有公司', corp, '當事人是公司', head);
console.log('欄位', JSON.stringify(keys));
console.log('資料夾數', Object.keys(dirs).length, Object.entries(dirs).sort((a, b) => b[1] - a[1]).slice(0, 12).map((x) => x.join(' ')).join('；'));
console.log('案由', Object.entries(title).sort((a, b) => b[1] - a[1]).slice(0, 25).map((x) => x.join(' ')).join('；'));
