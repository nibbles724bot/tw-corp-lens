// 商標：智慧財產局「商標權狀態異動資料」。全部約 270 萬筆，一次最多拿 6,000 筆、也不能指定公司，
// 所以由新到舊分批抓，每次更新抓一段，抓過的存在 .cache/raw/tmark/。只留公司持有、還在有效期內的。
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { nfkc, twDate, areaOf } from '../site/lib/normalize.js';

export const STEP = 6000, DAY = 864e5;
const iso = (s) => (/^\d{4}\/\d\d\/\d\d$/.test(s ?? '') ? s.replaceAll('/', '-') : '');
/** 一批原始資料 → [註冊號, 名稱, 持有公司, 縣市, 註冊日, 到期日, 商品類別] */
export function slimMarks(list, today) {
  const out = [];
  for (const r of list) {
    const end = iso(r.deadline);
    if (!end || end < today || r['del-reason']) continue;
    const name = nfkc(r['tmark-name'] ?? '').trim(), cls = [...new Set((r.goodsclasses ?? []).map((g) => +g['goodsclass-code']).filter(Boolean))];
    for (const h of r.parties?.holders ?? []) {
      const who = nfkc(h['chinese-name'] ?? '').trim();
      if (h['country-code'] !== 'TW' || !/公司$/.test(who) || !name) continue;
      out.push([r['exam-no'], name, who, areaOf(nfkc(h.address ?? '')) ?? '', iso(r['reg-date']), end, cls]);
    }
  }
  return out;
}
/** 這次要抓哪幾批：沒抓過的由新到舊；最新三批每週重抓，其他的 90 天重抓一次。 */
export function planChunks(total, got, now) {
  const last = Math.floor((total - 1) / STEP), out = [];
  for (let k = last; k >= 0; k--) { const at = got[k]?.[0]; if (!at) out.push([0, k]); else if (now - Date.parse(at) > (k > last - 3 ? 6 : 90) * DAY) out.push([k > last - 3 ? -1 : 1, k]); }
  return out.sort((a, b) => a[0] - b[0] || b[1] - a[1]).map((x) => x[1]);
}

export async function syncTmark(raw, base, { minutes = 6 } = {}) {
  const dir = join(raw, 'tmark'), idx = join(dir, 'index.json'), stop = Date.now() + minutes * 60e3; await mkdir(dir, { recursive: true });
  const ix = existsSync(idx) ? JSON.parse(await readFile(idx)) : { chunks: {} };
  const ask = async (top, skip) => {
    const u = new URL(base); u.searchParams.set('format', 'json'); u.searchParams.set('top', top); u.searchParams.set('skip', skip);
    const r = await fetch(u, { signal: AbortSignal.timeout(180e3) }); if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const j = await r.json(); if (j.status !== 'ok') throw new Error(String(j.message).slice(0, 80)); return j;
  };
  const save = async (f, x) => { await writeFile(`${f}.tmp`, JSON.stringify(x)); await rename(`${f}.tmp`, f); };
  let error = '', bad = 0;
  try {
    ix.total = +(await ask(1, 0))['total-count']; if (!(ix.total > 1e6)) throw new Error(`總筆數異常：${ix.total}`);
    const todo = planChunks(ix.total, ix.chunks, Date.now()), today = twDate();
    await Promise.all([0, 1].map(async () => {
      while (todo.length && Date.now() < stop && bad < 4) {
        const k = todo.shift();
        try {
          const l = (await ask(STEP, k * STEP)).tmarkrights?.tmarkcontent ?? []; if (!l.length) throw new Error('沒有任何資料列');
          const rows = slimMarks(l, today); await save(join(dir, `${k}.json`), rows);
          ix.chunks[k] = [new Date().toISOString(), rows.length]; await save(idx, ix);
        } catch (e) { bad++; error = String(e.message); }
      }
    }));
  } catch (e) { error = String(e.message); }
  const c = Object.values(ix.chunks);
  return { ok: !error || bad < 4 && c.length > 0, rows: c.reduce((s, x) => s + x[1], 0), got: c.length, all: Math.ceil((ix.total ?? 0) / STEP), fetchedAt: c.map((x) => x[0]).sort().at(-1) ?? null, ...(error ? { error } : {}) };
}
