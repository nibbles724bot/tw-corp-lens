// 經濟部的大批檔案：公司登記資料（依地區與行業分成 110 檔）與逐月的設立、變更、解散清冊。
// 每個檔只留需要的欄位，存成 .cache/raw/bulk/<key>.ndjson。
import { mkdir, readFile, writeFile, rename, readdir } from 'node:fs/promises';
import { existsSync, createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { join } from 'node:path';
import { parseCsv, addrKey } from './lib.mjs';
import { REG_IDS, MONTHLY } from './sources.mjs';
import { isoDate, nfkc, validBan } from '../site/lib/normalize.js';
import { EV } from '../site/lib/risk.js';

const DAY = 24 * 3600e3;
const catalog = async (id) => {
  const r = await fetch(`https://data.gov.tw/api/v2/rest/dataset/${id}`, { signal: AbortSignal.timeout(30e3) });
  return (await r.json()).result.distribution.filter((x) => x.resourceFormat === 'CSV');
};
const need = (rows, ...keys) => { for (const k of keys) if (!(k in (rows[0] ?? {}))) throw new Error(`欄位與預期不同，缺少「${k}」`); };

/** 公司登記資料 → [統編, 狀態, 資本總額, 實收資本額, 設立日] */
export function slimReg(rows) {
  need(rows, '統一編號', '登記狀態', '資本總額', '實收資本額', '核准設立日期');
  return rows.filter((r) => validBan(r['統一編號'])).map((r) => [r['統一編號'], nfkc(r['登記狀態']), +r['資本總額'] || 0, +r['實收資本額'] || 0, isoDate(r['核准設立日期'])]);
}
/** 逐月清冊 → [統編, 日期, 資本額, 代表人, 地址鍵]。網站只列目前的代表人，不列前任姓名。 */
export function slimMonth(rows, kind) {
  const d = { new: '核准設立日期', chg: '核准變更日期', dis: '核准解散日期' }[kind];
  need(rows, '統一編號', '代表人', '資本額', d);
  return rows.filter((r) => validBan(r['統一編號'])).map((r) => [r['統一編號'], isoDate(r[d]), +r['資本額'] || 0, nfkc(r['代表人']).replace(/\s/g, ''), addrKey(r['公司所在地'] ?? '')]);
}

export async function syncBulk(raw, { minutes = 12, log = console.log } = {}) {
  const dir = join(raw, 'bulk'), sf = join(raw, 'bulk.json'), end = Date.now() + minutes * 60e3;
  await mkdir(dir, { recursive: true });
  const st = existsSync(sf) ? JSON.parse(await readFile(sf)) : {}, errors = { reg: [], history: [] };
  const fresh = (k, days) => st[k] && existsSync(join(dir, `${k}.ndjson`)) && Date.now() - Date.parse(st[k].at) < days * DAY;
  const jobs = [];
  for (const id of REG_IDS) if (!fresh(`reg-${id}`, 6)) jobs.push({ g: 'reg', k: `reg-${id}`, url: async () => (await catalog(id))[0].resourceDownloadUrl, slim: slimReg });
  st.months ??= {};
  for (const [kind, id] of Object.entries(MONTHLY)) try {
    const list = (await catalog(id)).map((x) => ({ m: x.resourceDescription?.match(/(\d{4})年(\d\d)月/)?.slice(1).join(''), u: x.resourceDownloadUrl })).filter((x) => x.m).sort((a, b) => b.m.localeCompare(a.m));
    if (!list.length) throw new Error('目錄裡找不到月份檔');
    st.months[kind] = list.map((x) => x.m);
    // 舊月份不會再變，抓過就不重抓；最新兩個月可能補件，每三天重抓。
    list.forEach(({ m, u }, i) => { if (!fresh(`${kind}-${m}`, i < 2 ? 3 : 1e5)) jobs.push({ g: 'history', m, k: `${kind}-${m}`, url: async () => u, slim: (r) => slimMonth(r, kind) }); });
  } catch (e) { errors.history.push(`${kind}：${e.message}`); }
  // 登記現況優先，其次由新到舊補歷史；時間到就停，下次接著補。
  jobs.sort((a, b) => (a.g === b.g ? (b.m ?? '').localeCompare(a.m ?? '') : a.g === 'reg' ? -1 : 1));
  let i = 0, done = 0;
  const save = async (f, t) => { await writeFile(`${f}.tmp`, t); await rename(`${f}.tmp`, f); };
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (i < jobs.length && Date.now() < end) {
      const j = jobs[i++];
      let err;
      for (let n = 0; n < 3; n++) try {
        const r = await fetch(await j.url(), { signal: AbortSignal.timeout(120e3) });
        const text = await r.text();
        if (!r.ok || /^\s*<(?:!doctype|html)/i.test(text)) throw new Error(`HTTP ${r.status}`);
        const rows = j.slim(parseCsv(text));
        if (j.g === 'reg' && rows.length < (st[j.k]?.rows ?? 0) / 2) throw new Error(`筆數從 ${st[j.k].rows} 掉到 ${rows.length}`);
        await save(join(dir, `${j.k}.ndjson`), rows.map((x) => JSON.stringify(x)).join('\n') + '\n');
        st[j.k] = { at: new Date().toISOString(), rows: rows.length };
        done++; err = null; break;
      } catch (e) { err = e; await new Promise((r) => setTimeout(r, 2000 * (n + 1))); }
      if (err) errors[j.g].push(`${j.k}：${err.message}`);
    }
  }));
  await save(sf, JSON.stringify(st));
  log(`bulk 下載 ${done}／${jobs.length}`);
  const out = {}, now = new Date().toISOString();
  const has = (k) => existsSync(join(dir, `${k}.ndjson`));
  const sum = (ks) => ks.reduce((s, k) => s + (st[k]?.rows ?? 0), 0);
  const rk = REG_IDS.map((id) => `reg-${id}`), miss = rk.filter((k) => !has(k)).length;
  out.reg = { ok: !errors.reg.length && !miss, rows: sum(rk.filter(has)), fetchedAt: rk.filter(has).map((k) => st[k].at).sort()[0] ?? null, error: miss ? `${REG_IDS.length} 個檔案還有 ${miss} 個沒取得` : errors.reg[0] };
  const hk = Object.entries(st.months).flatMap(([k, ms]) => ms.map((m) => `${k}-${m}`)), hm = hk.filter((k) => !has(k)).length;
  out.history = { ok: !errors.history.length && !hm && hk.length > 0, rows: sum(hk.filter(has)), fetchedAt: hk.some(has) ? (errors.history.length ? st[hk.find(has)].at : now) : null, error: hm ? `還有 ${hm} 個月份待補，下次更新會接著抓` : errors.history[0] };
  return out;
}

async function* lines(f) { for await (const l of createInterface({ input: createReadStream(f) })) if (l) yield JSON.parse(l); }

/** 統編 → [狀態, 資本總額, 實收資本額, 設立日]。同一家公司會出現在好幾個行業檔，內容相同。 */
export async function readReg(raw) {
  const dir = join(raw, 'bulk'), out = new Map();
  for (const f of existsSync(dir) ? (await readdir(dir)).filter((x) => /^reg-.*\.ndjson$/.test(x)) : []) for await (const [ban, ...r] of lines(join(dir, f))) out.set(ban, r);
  return out;
}

const odd = /[?□�\ue000-\uf8ff]|null/u; // 罕用字缺字或來源寫成 null 時，不能判斷是不是同一人
/** 依序餵入同一家公司的清冊紀錄，回傳這一筆和上一筆比較的結果。沒有上一筆就不猜。 */
export function diff(prev, [, , cap, rep, addr]) {
  let k = 0;
  if (!prev) return k;
  if (rep && prev[3] && rep !== prev[3] && !odd.test(rep + prev[3])) k |= EV.rep;
  // 變動不到 1% 多半是員工認股或庫藏股註銷，不算增減資。
  if (cap && prev[2] && Math.abs(cap - prev[2]) / prev[2] >= 0.01) k |= cap > prev[2] ? EV.up : EV.down;
  if (addr && prev[4] && addr !== prev[4]) { k |= EV.addr; if (addr.split('|')[0] !== prev[4].split('|')[0]) k |= EV.zone; }
  return k;
}
/** 統編 → [[日期, 事件位元, 原資本額, 新資本額]]，新到舊；from 是連續取得的最早月份。 */
export async function readHistory(raw) {
  const dir = join(raw, 'bulk'), sf = join(raw, 'bulk.json');
  const st = existsSync(sf) ? JSON.parse(await readFile(sf)) : {}, ev = new Map(), dissolved = new Map(), last = new Map();
  const months = [...new Set(Object.values(st.months ?? {}).flat())].sort().reverse(), has = (k, m) => existsSync(join(dir, `${k}-${m}.ndjson`));
  let n = 0; while (n < months.length && has('chg', months[n]) && has('new', months[n])) n++;
  const use = months.slice(0, n).reverse();
  for (const m of use) for (const kind of ['new', 'chg']) for await (const r of lines(join(dir, `${kind}-${m}.ndjson`))) {
    const p = last.get(r[0]), k = kind === 'new' ? EV.start : diff(p, r);
    (ev.get(r[0]) ?? ev.set(r[0], []).get(r[0])).unshift(k & (EV.up | EV.down) ? [r[1], k, p[2], r[2]] : k & EV.start ? [r[1], k, 0, r[2]] : [r[1], k]);
    last.set(r[0], r);
  }
  for (const m of months) if (has('dis', m)) for await (const r of lines(join(dir, `dis-${m}.ndjson`))) if (!dissolved.has(r[0])) dissolved.set(r[0], r[1]);
  // 目前代表人：最近一次設立或變更登記上的姓名。有缺字的不列。
  const rep = new Map(); for (const [ban, r] of last) if (r[3] && !odd.test(r[3])) rep.set(ban, [r[3], r[1]]);
  return { ev, dissolved, rep, from: use.length ? `${use[0].slice(0, 4)}-${use[0].slice(4)}` : null };
}
