// 司法院裁判書開放資料：每月一包，逐月抽出「當事人是公司」的裁判，存成 data/court/YYYY-MM.ndjson.gz。
// 用法：node scripts/judicial.mjs [這次最多處理幾個月] ；帳密放在環境變數。紀錄檔是公開的，不印帳密、權杖、姓名與內文。
import { createWriteStream } from 'node:fs';
import { readdir, readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { pipeline } from 'node:stream/promises';
import { gzipSync, gunzipSync } from 'node:zlib';
import { Readable } from 'node:stream';
import { join } from 'node:path';
import { parties, courtName } from './court.mjs';

const U = 'https://opendata.judicial.gov.tw', KEEP = 60, dir = join(import.meta.dirname, '../data/court'), tmp = join(import.meta.dirname, '../.cache/court');
const { JUDICIAL_USER: user, JUDICIAL_PASSWORD: pwd } = process.env, max = +process.argv[2] || 1;
if (!user || !pwd) { console.log('沒有設定司法院帳號，略過'); process.exit(0); }
/** 對方主機偶爾連不上；隔 15 秒、45 秒、2 分鐘、4 分鐘各再試一次。 */
async function again(name, job) {
  for (const wait of [15, 45, 120, 240, 0]) try { return await job(); } catch (e) {
    const why = e.cause?.code ?? e.message;
    if (!wait) throw new Error(`${name}：${why}`);
    console.log(name, '失敗', why, `${wait} 秒後再試`); await new Promise((r) => { setTimeout(r, wait * 1e3); });
  }
}
await mkdir(dir, { recursive: true });
const index = JSON.parse(await readFile(join(dir, 'index.json'), 'utf8').catch(() => '{"months":{}}'));
const login = await again('登入', () => fetch(`${U}/api/MemberTokens`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ memberAccount: user, pwd }) }));
const token = (await login.json().catch(() => ({}))).token;
if (!token) { console.log('登入失敗', login.status); process.exit(1); }
const get = async (id) => { const r = await fetch(`${U}/api/FilesetLists/${id}/file`, { headers: { authorization: `Bearer ${token.replace(/^Bearer /, '')}` } }); if (!r.ok) throw new Error(`下載失敗 ${r.status}`); return r; };

const sets = await again('目錄', async () => (await fetch(`${U}/data/api/rest/categories/051/resources`)).json());
const all = sets.flatMap((x) => { const m = x.title.match(/^(\d{4})(\d{2})裁判書(.*)$/); return m ? [{ ym: `${m[1]}-${m[2]}`, tag: m[3], id: x.filesets[0].fileSetId }] : []; }).sort((a, b) => (a.ym < b.ym ? 1 : -1)).slice(0, KEEP);
const todo = all.filter((x) => index.months[x.ym]?.tag !== x.tag).slice(0, max);
console.log('要處理', todo.map((x) => x.ym).join(' ') || '無');

async function month({ ym, tag, id }) {
  const at = join(tmp, ym), t = Date.now();
  await rm(at, { recursive: true, force: true }); await mkdir(at, { recursive: true });
  await again(`${ym} 下載`, async () => pipeline(Readable.fromWeb((await get(id)).body), createWriteStream(join(at, 'a.rar'))));
  execFileSync('unrar', ['x', '-idq', '-o+', join(at, 'a.rar'), join(at, 'x/')], { stdio: 'inherit' });
  const files = (await readdir(join(at, 'x'), { recursive: true, withFileTypes: true })).filter((e) => e.isFile() && e.name.endsWith('.json'));
  const rows = [], miss = {}; let read = 0, looks = 0;
  for (const e of files) {
    let o; try { o = JSON.parse(await readFile(join(e.parentPath, e.name), 'utf8')); } catch { continue; }
    read++;
    const who = parties(o.JFULL);
    if (/公司/.test(String(o.JFULL).slice(0, 400).split(/上列|上開/)[0])) { looks++; if (!who.length) { const k = `${String(o.JTITLE).slice(0, 8)}`; miss[k] = (miss[k] ?? 0) + 1; } }
    if (who.length) rows.push([o.JID, courtName(e.parentPath.split('/').pop()), String(o.JTITLE ?? '').trim().slice(0, 40), who]);
  }
  await rm(at, { recursive: true, force: true });
  if (read < 1000) throw new Error(`${ym} 只讀到 ${read} 件，不採用`);
  rows.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  await writeFile(join(dir, `${ym}.ndjson.gz`), gzipSync(rows.map((r) => JSON.stringify(r)).join('\n'), { level: 9 }));
  index.months[ym] = { tag, all: read, corp: rows.length };
  const roles = {}; for (const r of rows) for (const [, x] of r[3]) roles[x] = (roles[x] ?? 0) + 1;
  console.log(ym, '全部', read, '公司當事人', rows.length, '開頭有公司', looks, '沒抽到', Object.values(miss).reduce((a, b) => a + b, 0), '秒', ((Date.now() - t) / 1e3).toFixed(0));
  console.log('  稱謂', Object.entries(roles).sort((a, b) => b[1] - a[1]).slice(0, 25).map((x) => x.join(' ')).join('；'));
  console.log('  沒抽到的案由', Object.entries(miss).sort((a, b) => b[1] - a[1]).slice(0, 12).map((x) => x.join(' ')).join('；'));
}
let bad = 0, fresh = 0;
const lane = async () => { for (let x; (x = todo.shift());) await month(x).then(() => { fresh++; }).catch((e) => { bad++; console.log(x.ym, '失敗', e.message); }); };
await Promise.all([lane(), lane()]); // 只開兩條，不佔用太多頻寬

// 司法院事後撤下的裁判，本站也要拿掉。
const del = sets.find((x) => /^Delete/.test(x.title));
if (del) {
  const text = await again('撤下清單', async () => (await get(del.filesets[0].fileSetId)).text()), gone = new Set(text.match(/[A-Z]{3,5}[A-Z]?,\d+,[^,"\s]+,\d+,\d{8},\d+/g) ?? []);
  let n = 0;
  for (const ym in index.months) {
    const p = join(dir, `${ym}.ndjson.gz`), rows = gunzipSync(await readFile(p)).toString().split('\n').filter(Boolean), left = rows.filter((r) => !gone.has(JSON.parse(r)[0]));
    if (left.length < rows.length) { n += rows.length - left.length; index.months[ym].corp = left.length; await writeFile(p, gzipSync(left.join('\n'), { level: 9 })); }
  }
  fresh += n;
  console.log('撤下清單', gone.size, '（檔案', text.length, '字）本站拿掉', n);
}
for (const ym in index.months) if (ym < all.at(-1).ym) { delete index.months[ym]; await rm(join(dir, `${ym}.ndjson.gz`), { force: true }); }
if (fresh) index.at = new Date().toISOString(); // 沒有變動就不改檔，更新流程才知道可以停
index.months = Object.fromEntries(Object.entries(index.months).sort());
await writeFile(join(dir, 'index.json'), JSON.stringify(index, null, 1));
if (bad) process.exitCode = 1;
