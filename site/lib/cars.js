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

/** 車款資料：b 廠牌、s 車系、c [種類, 廠牌, 車系, 車型代號, 名稱, 價格, 建檔年月, 說明]。 */
export function load(d) {
  return d.c.map(([kind, b, s, code, name, price, filed, note]) => {
    const brand = d.b[b], series = d.s[s] ?? '', maker = MAKER[brand.replace(/\(.*/, '')] ?? '';
    return { id: `${kind}-${code}`, kind, brand: brand.replace(/\((.*)\)$/, '（$1）'), maker, name, prices: Array.isArray(price) ? price : null, price: Array.isArray(price) ? 0 : price, filed, note: note ?? '', key: norm(`${brand} ${maker} ${series} ${name}`) };
  });
}

/** 指定出廠年的新車價。沒有那一年就用最接近的一年，並標出來。 */
export function priceAt(car, year, base) {
  if (!car.prices) return car.price ? { price: car.price, year: null, exact: false } : null;
  const have = car.prices.map((p, i) => [base - 4 + i, p]).filter((x) => x[1]);
  if (!have.length) return null;
  const y = year || base, best = have.reduce((a, x) => (Math.abs(x[0] - y) < Math.abs(a[0] - y) ? x : a));
  return { price: best[1], year: best[0], exact: best[0] === y };
}

/** 找車款：每個詞都要出現；有出廠年時，那一年有價格的排前面，再來是新建檔的。 */
export function find(list, q, { kind = 0, year = 0, base = 0 } = {}) {
  const w = words(q); if (!w.length) return [];
  const fit = (c) => (year && c.prices ? Number(!!c.prices[Math.max(0, year - base + 4)] && +c.filed.slice(0, 4) <= year) : 0);
  return list.filter((c) => c.kind === kind && w.every((x) => c.key.includes(x))).sort((a, b) => fit(b) - fit(a) || b.filed.localeCompare(a.filed));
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
