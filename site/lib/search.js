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

/** 輸入裡除了號碼以外的名稱，例如「2330 台積電」的「台積電」。 */
export const besides = (input, num) => looseKey(nfkc(input).replace(num, ' ').replace(/統一編號|統編|股票代號|代號|公司名稱|[:()\[\]#-]/g, ' '));
/** 名稱和號碼查到的公司是不是同一家。沒寫名稱就不必比。 */
export const agrees = (rest, c) => rest.length < 2 || [c.name, c.short, c.en].filter(Boolean).map(looseKey).some((n) => n && (n.includes(rest) || rest.includes(n)));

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
  /** anywhere：略過完全相符，列出名稱任何位置含有這些字的公司。 */
  return function resolve(input, limit = 12, anywhere = false) {
    const q = nfkc(input);
    if (!q) return { how: 'none', hits: [] };
    const paren = q.match(/^(|.*?[^\d-])[\s(]*\(?(\d{4,6}[A-Z]?|\d{8})\)?$/);
    const found = (how, t, hits) => (agrees(besides(q, t), hits[0]) ? { how, hits } : { how: 'partial', clash: true, hits, total: hits.length });
    for (const t of [q, paren?.[2], q.match(/^(\d{4,6}[A-Z]?|\d{8})[\s-]+[^\d\s]/)?.[1]].filter(Boolean)) {
      if (/^\d{8}$/.test(t)) {
        if (!ban) { ban = new Map(); for (const c of companies) push(ban, c.ban, c); }
        if (ban.has(t)) return found('ban', t, ban.get(t));
      }
      if (code.has(t)) return found('code', t, code.get(t));
    }
    const lk = looseKey(q), nk = nameKey(q), same = lk && !anywhere ? scan(`${lk}\t`, true) : [], f = same.filter((c) => nameKey(c.name) === nk);
    if (f.length) { const co = f.filter((c) => c.code); return { how: 'name', hits: co.length === 1 ? co : f }; }
    const l = anywhere ? [] : same.length ? same : en.get(nk) ?? [];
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
  // 外國公司在台灣只有分公司有統編，搜尋本公司全名就是找那一家。
  const tw = `${full}台灣分公司`, own = /公司$/.test(full) ? rows.filter((_, i) => keys[i] === tw) : [];
  if (own.length === 1) return { how: 'name', rows: own };
  const b = rows.filter((_, i) => keys[i].startsWith(loose) && looseOf(keys[i]) === loose);
  let c = rows.filter((_, i) => keys[i].startsWith(loose));
  // 分公司的「股份有限公司」在名稱中間：「統一超商股份有限公司台北市第一」「東南旅行社羅東分公司」都要能對到。
  if (!c.length) c = rows.filter((_, i) => keys[i].startsWith(full) || looseOf(keys[i]).startsWith(loose));
  // 簡稱相同的算「對到」，其餘開頭相同的放 more，讓使用者看得到還有哪些可能。
  if (b.length) return { how: 'short', rows: order(b), more: order(c.filter((r) => !b.includes(r))) };
  return { how: c.length ? 'partial' : 'none', rows: order(c) };
}

/** 貼上的名單 → 逐行；去掉項次、空白與重複。 */
export function parseList(text) {
  const seen = new Set();
  const strip = (s) => s.trim().replace(/^(?:\d{1,3}[.)、]\s*|[-•*]\s*)/, '').replace(/^"|"$/g, '').trim();
  // 從試算表貼上時，同一列的名稱和統編是同一家，合成一筆；標題列略過。
  const row = (l) => {
    const cells = l.split(/\t|,(?!\s*(?:Ltd|Inc|Co))/i).map((s) => s.trim()).filter(Boolean);
    if (cells.length > 1 && cells.every((s) => !/\d/.test(s)) && cells.some((s) => /^(?:統一編號|統編)$/.test(s))) return '';
    const bans = cells.filter((s) => /^\d{8}$/.test(s)), names = cells.filter((s) => !/^[\d\s./-]+$/.test(s));
    if (cells.length < 2 || bans.length !== 1 || (cells.length > 2 && !l.includes('\t'))) return l;
    const name = names.find((s) => /公司|商行|企業社/.test(s)) ?? names[0];
    return name ? `${name} ${bans[0]}` : l;
  };
  return String(text).replace(/\r/g, '').split('\n').map(row).map(strip).join('\n').split(/[\n\t;；、]|,(?!\s*(?:Ltd|Inc|Co))/i).map(strip)
    .filter((s) => s && !seen.has(nameKey(s)) && seen.add(nameKey(s)));
}

export function monthsAgo(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const last = new Date(Date.UTC(y, m - n, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 - n, Math.min(d, last))).toISOString().slice(0, 10);
}

/**
 * 舊名清單 [舊名, 統編] 裡，和輸入完全相同的公司統編。有寫「公司」就比全名；只寫簡稱時，要沒有別的結果才找。
 * 名稱和號碼對不上時（r.clash），看那個號碼是不是用過這個名稱。
 */
export function formerOf(old, q, r) {
  if (r.clash) { const ban = r.hits[0]?.ban, rest = ban && besides(q, ban); return rest && old.some((x) => x[1] === ban && looseKey(x[0]) === rest) ? [ban] : []; }
  const key = /公司/.test(q) ? nameKey : r.how === 'none' && looseKey(q).length > 1 ? looseKey : null, k = key?.(q);
  // 沒有別的結果時，打了舊名前面四個字以上也找；更短的太容易對錯。
  const hit = (x) => (key === looseKey && k.length > 3 ? looseKey(x).startsWith(k) : key(x) === k);
  return k ? [...new Set(old.filter((x) => hit(x[0])).map((x) => x[1]))].slice(0, 20) : [];
}
