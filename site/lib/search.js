import { nfkc, nameKey, looseKey, looseOf, validBan } from './normalize.js';

/** Map.groupBy 的替代；較舊的瀏覽器沒有。 */
export function groupBy(list, key) {
  const m = new Map();
  for (const x of list) { const k = key(x); if (m.has(k)) m.get(k).push(x); else m.set(k, [x]); }
  return m;
}

/** 公司 id → 明細檔編號。查詢與建置必須用同一個算法。 */
export const shardOf = (id) => (/^\d{8}$/.test(id) ? +id.slice(-3) : [...id].reduce((h, ch) => (h * 31 + ch.codePointAt(0)) >>> 0, 7) % 1000);

/** 從輸入取出統編：全形數字、前後夾帶文字都可以；試算表吃掉開頭的 0 時補回來。找不到回傳空字串。 */
export function banIn(input) {
  const t = nfkc(input), q = /^[\d\s-]+$/.test(t) ? t.replace(/[\s-]/g, '') : t, m = q.match(/^\D*(\d{8})\D*$/);
  if (m) return m[1];
  return /^\d{7}$/.test(q) && validBan(`0${q}`) ? `0${q}` : '';
}

/** 輸入公司名、簡稱、英文簡稱、統編、股票代號 → 候選清單，附比對方式。 */
export function createResolver(companies) {
  const code = new Map(), en = new Map(), push = (m, k, v) => { if (k) (m.get(k) ?? m.set(k, []).get(k)).push(v); };
  let ban = null; // 只有輸入統編時才需要
  // 所有名稱接成一個長字串，找名稱只要找子字串；十多萬家逐一建對照表在手機上要好幾秒。
  const at = new Int32Array(companies.length + 1), keys = new Array(companies.length);
  let len = 1;
  companies.forEach((c, i) => {
    push(code, c.code, c); if (c.en) push(en, nameKey(c.en), c);
    at[i] = len; keys[i] = `${looseKey(c.name)}\t${c.short ? looseKey(c.short) : ''}\t\n`; len += keys[i].length;
  });
  at[companies.length] = len;
  const text = `\n${keys.join('')}`;
  /** 含有 q 的公司；exact 時名稱或簡稱要完整相符（q 以分隔符號結尾）。 */
  const scan = (q, exact) => {
    const hits = [];
    for (let p = text.indexOf(q), i = 0; p >= 0;) {
      if (exact && !/[\n\t]/.test(text[p - 1])) { p = text.indexOf(q, p + 1); continue; }
      let hi = companies.length - 1; // 二分搜尋：這個位置屬於哪一家
      while (i < hi) { const mid = (i + hi + 1) >> 1; if (at[mid] <= p) i = mid; else hi = mid - 1; }
      hits.push(companies[i]); p = text.indexOf(q, at[i + 1]);
    }
    return hits;
  };
  return function resolve(input, limit = 12) {
    const q = nfkc(input);
    if (!q) return { how: 'none', hits: [] };
    const paren = q.match(/^(|.*?[^\d-])[\s(]*\(?(\d{4,6}[A-Z]?|\d{8})\)?$/);
    for (const t of [q, paren?.[2]].filter(Boolean)) {
      if (/^\d{8}$/.test(t)) {
        if (!ban) { ban = new Map(); for (const c of companies) push(ban, c.ban, c); }
        if (ban.has(t)) return { how: 'ban', hits: ban.get(t) };
      }
      if (code.has(t)) return { how: 'code', hits: code.get(t) };
    }
    const lk = looseKey(q), nk = nameKey(q), same = lk ? scan(`${lk}\t`, true) : [], f = same.filter((c) => nameKey(c.name) === nk);
    if (f.length) { const co = f.filter((c) => c.code); return { how: 'name', hits: co.length === 1 ? co : f }; }
    const l = same.length ? same : en.get(nk) ?? [];
    if (l.length) return { how: 'short', hits: ranked(l, lk) };
    if (lk.length < 2) return { how: 'none', hits: [] };
    const part = scan(lk);
    return { how: part.length ? 'partial' : 'none', hits: ranked(part, lk).slice(0, limit), total: part.length };
  };
}
const ranked = (list, q) => list.map((c) => [(c.code ? 0 : 2) + (looseKey(c.name).startsWith(q) ? 0 : 1), c]).sort((a, b) => a[0] - b[0] || a[1].name.length - b[1].name.length).map(([, c]) => c);

/** 名稱索引的分檔：依名稱前兩字。查詢與建置必須用同一個算法。 */
export const nameBucket = (name) => [...[...nameKey(name)].slice(0, 2).join('')].reduce((h, ch) => (h * 31 + ch.codePointAt(0)) >>> 0, 7) % 1000;

const keyCache = new WeakMap();
/** 在名稱索引裡找：全名相同 → 去掉組織型態後相同 → 開頭相同。rows: [統編, 名稱, 狀態]。 */
export function matchNames(rows, q) {
  const full = nameKey(q), loose = looseKey(q);
  if (loose.length < 2) return { how: 'none', rows: [] };
  // 營業中的排前面，再來是名稱較短（較接近輸入）的。
  const order = (l) => l.sort((x, y) => x[2] - y[2] || x[1].length - y[1].length);
  // 整批比對時同一個檔會用到很多次，正規化後的名稱只算一次。
  let keys = keyCache.get(rows);
  if (!keys) keyCache.set(rows, keys = rows.map((r) => nameKey(r[1])));
  const a = rows.filter((_, i) => keys[i] === full);
  if (a.length) return { how: 'name', rows: order(a) };
  const b = rows.filter((_, i) => keys[i].startsWith(loose) && looseOf(keys[i]) === loose);
  const c = rows.filter((_, i) => keys[i].startsWith(loose));
  // 簡稱相同的算「對到」，其餘開頭相同的放 more，讓使用者看得到還有哪些可能。
  if (b.length) return { how: 'short', rows: order(b), more: order(c.filter((r) => !b.includes(r))) };
  return { how: c.length ? 'partial' : 'none', rows: order(c) };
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
