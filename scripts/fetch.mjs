// 下載官方資料到 .cache/raw，並把需要逐日累積的部分寫進 data/。
// 用法：npm run fetch            全部
//       npm run fetch -- ann_L   只抓指定來源
import { mkdir, readFile, writeFile, rename, rm, mkdtemp, readdir, stat } from 'node:fs/promises';
import { existsSync, createWriteStream, createReadStream } from 'node:fs';
import { execFile, spawn } from 'node:child_process';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { FILES, fromCatalog } from './sources.mjs';
import { odsRows } from './slim.mjs';
import { syncBulk } from './bulk.mjs';
import { syncDeals } from './deals.mjs';
import { syncTmark } from './tmark.mjs';
import { decode, parseCsv, normalizeAnn, listedBans, readRaw, parseTax, parseDirs } from './lib.mjs';
import { parseAnnouncement } from '../site/lib/announce.js';
import { twDate } from '../site/lib/normalize.js';
import { groupBy } from '../site/lib/search.js';

const root = join(import.meta.dirname, '..'), raw = join(root, '.cache/raw');
const only = process.argv.slice(2);
await mkdir(raw, { recursive: true });
const statusFile = join(raw, 'status.json');
const status = existsSync(statusFile) ? JSON.parse(await readFile(statusFile)) : {};
/** 先寫暫存檔再改名：中途被中斷時，累積資料不會只剩半個檔。 */
const save = async (f, text) => { await writeFile(`${f}.tmp`, text); await rename(`${f}.tmp`, f); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function download(url, timeout) {
  const r = await fetch(url, { signal: AbortSignal.timeout(timeout) });
  const buf = Buffer.from(await r.arrayBuffer());
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  // 有些網站擋下請求時仍回 200，內容卻是 HTML 說明頁。
  if (/^\s*<(?:!doctype|html)/i.test(buf.subarray(0, 200).toString())) throw new Error('回傳的是網頁，不是資料（可能被網站防護擋下）');
  return buf;
}

/** 大型稅籍檔：先完整存到暫存檔，確定沒有斷線再解析。 */
async function loadTax(s) {
  const dir = await mkdtemp(join(tmpdir(), 'tax-')), src = join(dir, 'src'), out = join(raw, `${s.id}.tmp`);
  try {
    const r = await fetch(s.url, { signal: AbortSignal.timeout(1500e3) });
    if (!r.ok || /html/.test(r.headers.get('content-type') ?? '')) throw new Error(`HTTP ${r.status}`);
    await pipeline(Readable.fromWeb(r.body), createWriteStream(src));
    if (s.type === 'taxzip') await promisify(execFile)('unzip', ['-tq', src]);
    const input = s.type === 'taxzip' ? spawn('unzip', ['-p', src, '*.csv']).stdout : createReadStream(src);
    const n = await parseTax(input, out, s.shops && `${out}.shops`);
    if (n < 1000 || n < (status[s.id]?.rows ?? 0) / 2) throw new Error(`公司筆數異常：${n}`);
    await rename(out, join(raw, `${s.id}.ndjson`));
    if (s.shops) await rename(`${out}.shops`, join(raw, 'shops.ndjson'));
    return n;
  } finally { await rm(dir, { recursive: true, force: true }); }
}

/** 董監事整批檔約 120 MB，對方傳得很慢；長度不足就當成中斷，不拿半個檔來用。 */
async function loadDirs(s) {
  const dir = await mkdtemp(join(tmpdir(), 'dirs-')), src = join(dir, 'src'), out = join(raw, `${s.id}.tmp`);
  try {
    const r = await fetch(s.url, { signal: AbortSignal.timeout(1200e3) }), size = +r.headers.get('content-length');
    if (!r.ok || /html/.test(r.headers.get('content-type') ?? '')) throw new Error(`HTTP ${r.status}`);
    await pipeline(Readable.fromWeb(r.body), createWriteStream(src));
    const got = (await stat(src)).size;
    if (size && got !== size) throw new Error(`檔案不完整：${got}／${size}`);
    const n = await parseDirs(createReadStream(src), out);
    if (n < 500000 || n < (status[s.id]?.rows ?? 0) * 0.8) throw new Error(`董監事筆數異常：${n}`);
    await rename(out, join(raw, `${s.id}.ndjson`));
    return n;
  } finally { await rm(dir, { recursive: true, force: true }); }
}

async function load(s) {
  const url = typeof s.url === 'function' ? await s.url() : s.url;
  if (Array.isArray(url)) { const out = []; for (const u of url) { out.push(...await load({ ...s, url: u })); await sleep(500); } return out; }
  if (s.pages) { // 一次有筆數上限的來源：照固定欄位排序，一頁一頁拿到不滿一頁。官方檔會重複收錄歷次匯入，整頁都看過不代表拿完了。
    const out = [];
    for (let at = 0; ; at += s.pages) {
      if (at >= 300 * s.pages) throw new Error('筆數超過預期，沒有抓完');
      const u = new URL(url); u.searchParams.set('sort', `${s.key} asc`); u.searchParams.set('limit', s.pages); u.searchParams.set('offset', at);
      const text = (await download(u.href, 120e3)).toString('utf8');
      let j; try { j = JSON.parse(text); } catch { throw new Error(/每日呼叫API的次數/.test(text) ? '政府 API 今天的次數已用完，額度重置後會自動重抓' : `不是 JSON：${text.slice(0, 80)}`); }
      const l = Array.isArray(j) ? j : j.records ?? []; out.push(...l);
      if (l.length < s.pages) break; await sleep(400);
    }
    if (!out.length) throw new Error('沒有任何資料列');
    return s.slim(out);
  }
  let buf = await download(url.replace(/ /g, '%20'), s.timeout ?? 600e3);
  if (s.type === 'csvzip') { // 下載不完整時 unzip 會報錯，不會拿半個檔來用
    const dir = await mkdtemp(join(tmpdir(), 'csvzip-'));
    try { await writeFile(join(dir, 'a.zip'), buf); buf = (await promisify(execFile)('unzip', ['-p', join(dir, 'a.zip'), '*.csv'], { encoding: 'buffer', maxBuffer: 500e6 })).stdout; } catch (e) { throw new Error(`下載的檔案不完整（${(buf.length / 1e6).toFixed(1)} MB）：${String(e.stderr ?? e.message).trim().split('\n')[0].replace(/^.*?a\.zip\W*/, '').slice(0, 120)}`); } finally { await rm(dir, { recursive: true, force: true }); }
  }
  if (s.type === 'factoryzip') {
    const link = parseCsv(buf.toString('utf8'))[0]?.['下載連結'];
    if (!link || !/^https:\/\/[\w.-]+\.gov\.tw\//.test(link)) throw new Error('名錄索引裡沒有官方下載連結');
    const dir = await mkdtemp(join(tmpdir(), 'factory-'));
    try {
      await writeFile(join(dir, 'a.zip'), await download(link, 300e3));
      buf = (await promisify(execFile)('unzip', ['-p', join(dir, 'a.zip'), '*.csv'], { encoding: 'buffer', maxBuffer: 300e6 })).stdout;
    } finally { await rm(dir, { recursive: true, force: true }); }
  }
  if (s.type === 'ods') {
    const dir = await mkdtemp(join(tmpdir(), 'ods-'));
    try { await writeFile(join(dir, 'a.ods'), buf); buf = (await promisify(execFile)('unzip', ['-p', join(dir, 'a.ods'), 'content.xml'], { encoding: 'buffer', maxBuffer: 500e6 })).stdout; } finally { await rm(dir, { recursive: true, force: true }); }
  }
  const text = decode(buf);
  let rows;
  if (s.type === 'json') {
    let j; try { j = JSON.parse(text); } catch { if (/每日呼叫API的次數/.test(text)) throw new Error('政府 API 今天的次數已用完，額度重置後會自動重抓'); throw new Error(`不是 JSON：${text.slice(0, 80)}`); }
    rows = s.slim ? j : Array.isArray(j) ? j : j.records;
  } else rows = s.type === 'xml' ? text : s.type === 'ods' ? odsRows(text) : parseCsv(text);
  if (s.slim) rows = s.slim(rows);
  if (!Array.isArray(rows) || !rows.length) throw new Error('沒有任何資料列');
  return rows;
}

// 快取存的是整理過的列；整理規則改了，舊快取就不能再用，否則網站會讀到缺欄位的資料。
const slimVer = createHash('sha256').update(await readFile(join(import.meta.dirname, 'slim.mjs'))).digest('hex').slice(0, 12);
const saveStatus = () => save(statusFile, JSON.stringify(status, null, 1));
let chain = Promise.resolve();
const queueStatus = () => (chain = chain.then(saveStatus)); // 多條線同時完成時依序寫
async function run(s) {
  const t = Date.now(), last = status[s.id];
  // 每天只需要抓一次的來源，近期成功過就略過；指定來源時一律重抓。
  if (!only.length && last?.ok && (!s.slim || last.slim === slimVer) && last.v === s.v && (!s.shops || existsSync(join(raw, 'shops.ndjson'))) && !['mops', 'trading'].includes(s.group) && t - Date.parse(last.fetchedAt) < (s.maxAgeH ?? 20) * 3600e3) { console.log(`skip ${s.id} 近期已更新`); return false; }
  let err;
  for (let i = 0; i < 4; i++) {
    try {
      if (s.group === 'tax' || s.group === 'dirs') {
        const n = await (s.group === 'dirs' ? loadDirs(s) : loadTax(s));
        status[s.id] = { ok: true, rows: n, fetchedAt: new Date().toISOString() };
        return console.log(`ok   ${s.id} ${n} ${s.group === 'dirs' ? '筆' : '家'} ${((Date.now() - t) / 1000).toFixed(1)}s`);
      }
      const rows = await load(s);
      // 筆數突然少掉一半以上，多半是來源出錯；保留舊檔。每日公告與逐月清冊的筆數本來就會變動，不檢查。
      const prev = status[s.id]?.rows;
      if (!['mops', 'pccbad', 'award'].includes(s.group) && prev > 200 && rows.length < prev / 2) throw new Error(`筆數從 ${prev} 掉到 ${rows.length}`);
      await writeFile(join(raw, `${s.id}.tmp`), JSON.stringify(rows));
      await rename(join(raw, `${s.id}.tmp`), join(raw, `${s.id}.json`));
      status[s.id] = { ok: true, rows: rows.length, fetchedAt: new Date().toISOString(), ...(s.slim ? { slim: slimVer } : {}), ...(s.v && { v: s.v }) };
      console.log(`ok   ${s.id} ${rows.length} 筆 ${((Date.now() - t) / 1000).toFixed(1)}s`);
      return;
    } catch (e) { err = e; if (Date.now() - t > ({ dirs: 300e3, food: 600e3 })[s.group]) break; // 一次要好幾分鐘，重試會拖過整次更新的時限
      if (/防護|不是 JSON|次數已用完|HTTP 4/.test(e.message)) break; if (i < 3) await sleep(5000 * (i + 1)); }
  }
  status[s.id] = { ...status[s.id], ok: false, error: String(err.message) };
  console.log(`FAIL ${s.id} ${err.message}`);
}

const bulk = !only.length || only.includes('bulk') ? syncBulk(raw, { minutes: +(process.env.BULK_MINUTES ?? 12) }).then((r) => { for (const [id, k] of [['reg_all', 'reg'], ['hist_all', 'history']]) { status[id] = r[k]; console.log(`${r[k].ok ? 'ok  ' : 'FAIL'} ${id} ${r[k].rows} 筆 ${r[k].error ?? ''}`); } }, (e) => console.log(`FAIL bulk ${e.message}`)) : null;

const deal = !only.length || only.includes('deal') ? syncDeals(raw).then((r) => { status.deal = { ...status.deal, ...r }; console.log(`${r.ok ? 'ok  ' : 'FAIL'} deal ${r.rows} 筆 ${r.error ?? ''}`); }, (e) => { status.deal = { ...status.deal, ok: false, error: e.message }; console.log(`FAIL deal ${e.message}`); }) : null;

const tmark = !only.length || only.includes('tmark') ? fromCatalog(30117, 'JSON').then((u) => syncTmark(raw, u, { minutes: +(process.env.TMARK_MINUTES ?? 8) })).then((r) => { status.tmark = r; console.log(`${r.ok ? 'ok  ' : 'FAIL'} tmark ${r.rows} 筆，${r.got}／${r.all} 批 ${r.error ?? ''}`); }, (e) => { status.tmark = { ...status.tmark, ok: false, error: e.message }; console.log(`FAIL tmark ${e.message}`); }) : null;

// 同一主機依序抓、不同主機並行，避免造成對方負擔。
const lanes = groupBy(FILES.filter((s) => s.type !== 'bulk').filter((s) => !only.length || only.includes(s.id)), (s) => (typeof s.url === 'string' ? new URL(s.url).host : s.group));
await Promise.all([...lanes.values()].map(async (l) => { for (const s of l) { if (await run(s) === false) continue; await queueStatus(); await sleep(800); } }));
await bulk; await deal; await tmark; await queueStatus();

// ── 累積：重大訊息（只留設備、擴產、信用事件，保存官方全文）
await mkdir(join(root, 'data/announcements'), { recursive: true });
for (const [id, market] of [['ann_L', '上市'], ['ann_O', '上櫃']]) {
  if (!status[id]?.ok || (only.length && !only.includes(id))) continue;
  const rows = (await readRaw(id)).map((r, i) => normalizeAnn(r, market, i));
  const byMonth = groupBy(rows.filter((r) => r.date && parseAnnouncement(r)), (r) => r.date.slice(0, 7));
  for (const [m, list] of byMonth) {
    const f = join(root, `data/announcements/${m}.json`);
    const all = new Map((existsSync(f) ? JSON.parse(await readFile(f)) : []).map((r) => [`${r.code}|${r.date}|${r.time}|${r.subject}`, r]));
    // 同一則重抓時沿用原本的序號，公告編號才不會每次都變。
    for (const r of list) { const k = `${r.code}|${r.date}|${r.time}|${r.subject}`; all.set(k, { ...r, seq: all.get(k)?.seq ?? r.seq }); }
    const out = [...all.values()].sort((a, b) => `${a.date}${a.time}${a.code}`.localeCompare(`${b.date}${b.time}${b.code}`));
    await save(f, JSON.stringify(out, null, 1) + '\n');
  }
  // 記下實際收到哪幾天的公告，畫面才能誠實顯示涵蓋範圍。
  const cf = join(root, 'data/coverage.json');
  const cov = existsSync(cf) ? JSON.parse(await readFile(cf)) : {};
  cov[market] = [...new Set([...(cov[market] ?? []), ...rows.map((r) => r.date).filter(Boolean)])].sort();
  await save(cf, JSON.stringify(cov) + '\n');
}

// ── 累積：每月營收。官方只給最新一個月，逐月存一檔（千元）
await mkdir(join(root, 'data/revenue'), { recursive: true });
{
  const months = new Map();
  for (const id of ['rev_L', 'rev_O', 'rev_P']) if (status[id]?.ok && (!only.length || only.includes(id))) for (const [code, ym, cur] of await readRaw(id)) (months.get(ym) ?? months.set(ym, {}).get(ym))[code] = cur;
  for (const [ym, m] of months) {
    const f = join(root, `data/revenue/${ym}.json`), all = { ...(existsSync(f) ? JSON.parse(await readFile(f)) : {}), ...m };
    await save(f, '{\n' + Object.keys(all).sort().map((k) => `${JSON.stringify(k)}:${all[k]}`).join(',\n') + '\n}\n');
  }
}

// ── 累積：上市櫃公司登記現況，每次更新最舊的一批
if (!only.length || only.includes('gcis')) {
  const f = join(root, 'data/gcis.json');
  const all = existsSync(f) ? JSON.parse(await readFile(f)) : {};
  const limit = +(process.env.GCIS_LIMIT ?? 250);
  const todo = (await listedBans()).sort((a, b) => (all[a]?.at ?? '').localeCompare(all[b]?.at ?? '')).slice(0, limit);
  let done = 0, bad = 0;
  const flush = () => save(f, '{\n' + Object.keys(all).sort().map((k) => `${JSON.stringify(k)}:${JSON.stringify(all[k])}`).join(',\n') + '\n}\n');
  await Promise.all([0, 1, 2].map(async () => {
    for (let ban; (ban = todo.pop()) && bad < 15;) {
      try {
        const u = `https://data.gcis.nat.gov.tw/od/data/api/5F64D864-61CB-4D0D-8AD9-492047CC1EA6?$format=json&$filter=Business_Accounting_NO%20eq%20${ban}&$skip=0&$top=1`;
        const t = (await download(u, 20e3)).toString();
        const r = t.trim() ? JSON.parse(t)[0] : null;
        all[ban] = { at: twDate(), ...(r && { name: r.Company_Name, status: r.Company_Status_Desc, capital: r.Capital_Stock_Amount, paid: r.Paid_In_Capital_Amount, chair: r.Responsible_Name, changed: r.Change_Of_Approval_Data, case: r.Case_Status_Desc || undefined, suspended: r.Sus_App_Date || undefined }) };
        if (++done % 100 === 0) await flush(); // 中斷時不必全部重來
      } catch { bad++; }
      await sleep(150);
    }
  }));
  await flush();
  const keys = Object.keys(all);
  status.gcis = { ok: bad < 15 && done > 0, rows: keys.length, fetchedAt: new Date().toISOString() };
  await saveStatus();
  console.log(`gcis 更新 ${done} 家，失敗 ${bad} 次`);
}
