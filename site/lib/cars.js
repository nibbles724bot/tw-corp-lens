// 收車檢查：重置價格（新車價）＋保險折舊推估，全部在瀏覽器裡計算。
import { nfkc } from './normalize.js';

/** 國產廠牌登記的是製造商，搜尋時一般人打的是品牌。 */
export const MAKER = { 國瑞: 'Toyota 豐田', 裕隆: 'Nissan 日產', 中華: 'Mitsubishi 三菱', 太子: 'Suzuki 鈴木' };
/** 車體險條款裡找得到的兩種折舊：依重置價格與使用年月，每年遞減 15% 或 25%。 */
export const RATES = [0.25, 0.15];
export const KINDS = ['汽車', '機車', '貨車與特種車'];

const norm = (s) => nfkc(s ?? '').toLowerCase().replace(/臺/g, '台');
/** 「豐田altis 1.8」→ [豐田, altis, 1.8]；中文和英數字分開，順序不限。 */
export const words = (q) => norm(q).match(/[㐀-鿿]+|[a-z0-9.+-]+/g) ?? [];

/** 「MINI 3-Door Cooper C 1499c.c. 3D 4人座」→ [車名, 規格]。沒有排氣量或馬力的舊寫法不拆。 */
export function split(name) {
  const m = /^(.*\S)\s+((?:\d{2,5}(?:\.\d+)?\s?c\.c\.|\d{2,4}\s?(?:hp|kw)).*)$/i.exec(name);
  return m ? [m[1], m[2].replace(/(\d)D\b/, '$1 門').replace(/([\d+]+)人座/, '$1 人座')] : [name, ''];
}

/**
 * 車款資料：b 廠牌、s 車系、c [種類, 廠牌, 車系, 車型代號, 名稱, 價格, 建檔年月, 開始年, 最近年, 說明]。
 * 官方資料會重複：名稱、價格都一樣的留一筆；同代號同價格只是改過名稱的，留後一筆並記下舊名稱。
 * 同代號但價格不同的是兩款車，都要留，所以編號要加上序號，才不會點 A 選到 B。
 */
export function load(d) {
  const out = [], same = new Map(), codes = new Map();
  for (const [kind, b, s, code, name, price, filed, a, z, note] of d.c) {
    // 沒有期間資料時退回登錄那一年，不能讓畫面出現 null。
    const from = a ?? +filed.slice(0, 4), last = z ?? from;
    const brand = d.b[b], series = d.s[s] ?? '', maker = MAKER[brand.replace(/\(.*/, '')] ?? '', [model, spec] = split(name), p = JSON.stringify(price);
    const key = norm(`${brand} ${maker} ${series} ${name}`), twin = `${kind}|${b}|${name}|${p}`, id = `${kind}-${code}`, l = codes.get(id) ?? codes.set(id, []).get(id);
    if (same.has(twin)) { const x = same.get(twin); if (filed > x.filed) x.filed = filed; x.from = Math.min(x.from, from); x.last = Math.max(x.last, last); x.key += ` ${key}`; if (!l.includes(x)) l.push(x); continue; }
    const old = l.find((x) => x.p === p), car = old ?? { id: l.length ? `${id}-${l.length + 1}` : id, was: [] };
    if (old) old.was.push(old.model);
    Object.assign(car, { kind, brand: brand.replace(/\((.*)\)$/, '（$1）'), maker, name, model, spec, p, prices: Array.isArray(price) ? price : null, price: Array.isArray(price) ? 0 : price, filed, from: old ? Math.min(old.from, from) : from, last: old ? Math.max(old.last, last) : last, note: note ?? '', key: `${old ? `${old.key} ` : ''}${key}` });
    if (!old) { out.push(car); l.push(car); }
    same.set(twin, car);
  }
  return out;
}

/** 指定出廠年的新車價。沒有那一年就用最接近的一年，並標出來。 */
export function priceAt(car, year, base) {
  if (!car.prices) return car.price ? { price: car.price, year: null, exact: false } : null;
  const have = car.prices.map((p, i) => [base - 4 + i, p]).filter((x) => x[1]);
  if (!have.length) return null;
  const y = year || base, best = have.reduce((a, x) => (Math.abs(x[0] - y) < Math.abs(a[0] - y) ? x : a));
  return { price: best[1], year: best[0], exact: best[0] === y };
}

/**
 * 找車款：每個詞都要出現。有出廠年時依「那一年有沒有在賣」分組，最可能的在前：
 * now 那一年有登錄、調價或換款；prev 最近一次是前一年；old 更早之後就沒有動靜；later 那一年之後才有。
 */
export function find(list, q, { kind = 0, year = 0 } = {}) {
  const w = words(q), r = { now: [], prev: [], old: [], later: [] }; if (!w.length) return r;
  const l = list.filter((c) => c.kind === kind && w.every((x) => c.key.includes(x))).sort((a, b) => b.last - a.last || b.filed.localeCompare(a.filed));
  for (const c of l) r[!year || (c.from <= year && c.last >= year) ? 'now' : c.from > year ? 'later' : c.last === year - 1 ? 'prev' : 'old'].push(c);
  r.later.sort((a, b) => a.from - b.from);
  return r;
}

/** 出廠到現在滿幾個月。未來的年月回傳負數。 */
export const monthsOld = (ym, today) => (+today.slice(0, 4) - +ym.slice(0, 4)) * 12 + +today.slice(5, 7) - +ym.slice(5, 7);
/** 每滿一年乘一次，未滿一年的部分按月平均。 */
export const worth = (price, months, rate) => price * (1 - rate) ** Math.floor(months / 12) * (1 - rate * (months % 12) / 12);
export const range = (price, months) => RATES.map((r) => worth(price, Math.max(0, months), r));

/** 「42、45.5 萬, 48」→ 元。單位是萬元；看不懂的另外列出來，不猜。 */
export function quotes(text) {
  const bad = [], ok = [];
  for (const t of nfkc(text ?? '').split(/[、,;\s]+/).filter(Boolean)) {
    const m = /^(\d{1,4}(?:\.\d+)?)萬?元?$/.exec(t);
    if (m && +m[1] > 0) ok.push(Math.round(+m[1] * 1e4)); else if (t !== '萬' && t !== '萬元') bad.push(t);
  }
  return { ok: ok.sort((a, b) => a - b), bad };
}
export const middle = (l) => (l.length ? (l[(l.length - 1) >> 1] + l[l.length >> 1]) / 2 : null);
