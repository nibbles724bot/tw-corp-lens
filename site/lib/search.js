import { nfkc, nameKey, looseKey } from './normalize.js';

/** 輸入公司名、簡稱、統編、股票代號 → 候選清單，附比對方式。 */
export function createResolver(companies) {
  const ban = new Map(), code = new Map(), full = new Map(), loose = new Map();
  const push = (m, k, v) => { if (k) (m.get(k) ?? m.set(k, []).get(k)).push(v); };
  for (const c of companies) {
    push(ban, c.ban, c); push(code, c.code, c); push(full, nameKey(c.name), c);
    const keys = new Set([looseKey(c.name), looseKey(c.short || '')]);
    for (const k of keys) push(loose, k, c);
  }
  return function resolve(input, limit = 12) {
    const q = nfkc(input);
    if (!q) return { how: 'none', hits: [] };
    const paren = q.match(/^(.*?)[\s(]*\(?(\d{4,6}[A-Z]?|\d{8})\)?$/);
    for (const t of [q, paren?.[2]].filter(Boolean)) {
      if (ban.has(t)) return { how: 'ban', hits: ban.get(t) };
      if (code.has(t)) return { how: 'code', hits: code.get(t) };
    }
    const f = full.get(nameKey(q));
    if (f) { const co = f.filter((c) => c.code); return { how: 'name', hits: co.length === 1 ? co : f }; }
    const lk = looseKey(q);
    const l = loose.get(lk);
    if (l) return { how: 'short', hits: [...l].sort(rank(lk)) };
    if (lk.length < 2) return { how: 'none', hits: [] };
    const part = companies.filter((c) => looseKey(c.name).includes(lk) || looseKey(c.short || '').includes(lk));
    return { how: part.length ? 'partial' : 'none', hits: part.sort(rank(lk)).slice(0, limit), total: part.length };
  };
}
const rank = (q) => (a, b) => (!!b.code - !!a.code) || (looseKey(b.name).startsWith(q) - looseKey(a.name).startsWith(q)) || a.name.length - b.name.length;

/** 名稱索引的分檔：依名稱前兩字。查詢與建置必須用同一個算法。 */
export const nameBucket = (name) => [...[...nameKey(name)].slice(0, 2).join('')].reduce((h, ch) => (h * 31 + ch.codePointAt(0)) >>> 0, 7) % 1000;

/** 在名稱索引裡找：全名相同 → 去掉組織型態後相同 → 開頭相同。rows: [統編, 名稱, 狀態]。 */
export function matchNames(rows, q) {
  const full = nameKey(q), loose = looseKey(q);
  if (loose.length < 2) return { how: 'none', rows: [] };
  const a = rows.filter((r) => nameKey(r[1]) === full);
  if (a.length) return { how: 'name', rows: a };
  const b = rows.filter((r) => looseKey(r[1]) === loose);
  if (b.length) return { how: 'short', rows: b };
  const c = rows.filter((r) => nameKey(r[1]).startsWith(loose));
  return { how: c.length ? 'partial' : 'none', rows: c };
}

/** 同一種設備在公告裡的不同寫法，以及專做這種設備的賣方。依賣方只是推測，畫面要標示。 */
export const EQUIPMENT_TERMS = [
  { words: ['測試機', '測試機台', '測試設備', '測試機器', 'tester'], vendors: ['愛德萬', 'Advantest', '泰瑞達', 'Teradyne'] },
  { words: ['曝光機', '微影設備', '曝光設備', 'scanner', 'stepper'], vendors: ['艾司摩爾', 'ASML'] },
  { words: ['檢測設備', '檢測機', '量測設備', '檢測儀器', 'inspection'], vendors: ['科磊', 'KLA'] },
  { words: ['切割機', '研磨機', '切割設備', '研磨設備'], vendors: ['迪思科', 'DISCO'] },
];

/** 找設備買方。回傳 basis：text（公告原文有寫）或 vendor（只依賣方推測）。 */
export function findBuyers(list, query, { since = '', vendors = true } = {}) {
  const q = nfkc(query).toLowerCase();
  if (!q) return [];
  const g = EQUIPMENT_TERMS.find((t) => t.words.some((w) => w.toLowerCase() === q));
  const words = g ? g.words.map((w) => w.toLowerCase()) : [q];
  const vend = g && vendors ? g.vendors.map((v) => v.toLowerCase()) : [];
  const res = [];
  for (const a of list) {
    if (a.kind !== 'equip' || a.date < since) continue;
    const text = `${a.subject} ${a.asset} ${a.counterparty}`.toLowerCase();
    const word = words.find((w) => text.includes(w));
    const cp = a.counterparty.toLowerCase();
    const v = !word && vend.find((x) => (/^[a-z]+$/.test(x) ? new RegExp(`\\b${x}\\b`).test(cp) : cp.includes(x)));
    if (word || v) res.push({ ...a, basis: word ? 'text' : 'vendor', matched: word || v });
  }
  return res.sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
}

/** 貼上的名單 → 逐行；去掉項次、空白與重複。 */
export function parseList(text) {
  const seen = new Set();
  const strip = (s) => s.trim().replace(/^(?:\d{1,3}[.)、]\s*|[-•*]\s*)/, '').replace(/^"|"$/g, '').trim();
  return String(text).split('\n').map(strip).join('\n').split(/[\n\t;；、]|,(?!\s*(?:Ltd|Inc|Co))/i).map(strip)
    .filter((s) => s && !seen.has(nameKey(s)) && seen.add(nameKey(s)));
}

export function monthsAgo(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const last = new Date(Date.UTC(y, m - n, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 - n, Math.min(d, last))).toISOString().slice(0, 10);
}

/** CSV 欄位；開頭是公式字元時加單引號，避免試算表執行。 */
export const csvCell = (v) => {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
