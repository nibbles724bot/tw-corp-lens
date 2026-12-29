// 收車檢查：重置價格（新車價）＋保險折舊推估，全部在瀏覽器裡計算。
import { nfkc } from './normalize.js';
import { toTrad } from './variant.js';

/** 國產廠牌登記的是製造商，搜尋時一般人打的是品牌。 */
export const MAKER = { 國瑞: 'Toyota 豐田', 裕隆: 'Nissan 日產', 中華: 'Mitsubishi 三菱', 太子: 'Suzuki 鈴木' };
/** 車體險條款裡找得到的兩種折舊：依重置價格與使用年月，每年遞減 15% 或 25%。 */
export const RATES = [0.25, 0.15];
export const KINDS = ['汽車', '機車', '貨車與特種車'];

const norm = (s) => nfkc(s ?? '').toLowerCase().replace(/臺/g, '台');
/** 「豐田altis 1.8」→ [豐田, altis, 1.8]；中文和英數字分開，順序不限。 */
export const words = (q) => norm(q).match(/[㐀-鿿]+|[a-z0-9.+-]+/g) ?? [];

/** 一般人的說法 → 官方資料的寫法。官方只登記英文車名，或用另一個中文譯名。 */
const SAID = [[/馬(?:自達)?\s?([2356])(?!\d)/g, ' mazda$1 '], [/特斯拉/g, 'tesla'], [/丰田/g, '豐田'], [/雷霆/g, 'racing'], [/春天/g, 'primavera'], [/凌志|雷克薩斯/g, 'lexus'], [/寶馬/g, 'bmw'], [/奔馳/g, '賓士'], [/捷豹/g, '積架'], [/路虎/g, '路華'], [/攬勝/g, 'range rover'], [/標緻|標致/g, '寶獅'], [/沃爾沃/g, '富豪'], [/斯巴魯/g, '速霸陸'], [/藍寶堅尼/g, '林寶堅尼'], [/賓利/g, 'bentley'], [/麥拉倫/g, 'mclaren'], [/極致|英菲尼迪/g, 'infiniti'], [/斯柯達/g, 'skoda'],
  [/凱燕/g, 'cayenne'], [/卡羅拉/g, 'corolla'], [/阿[提鐵]斯|神a(?![a-z])/g, 'altis'], [/冠美麗/g, 'camry'], [/雅力士/g, 'yaris'], [/森林人/g, 'forester'], [/高爾夫/g, 'golf'], [/多瓦悠/g, 'tourneo'], [/喜美|思域/g, 'civic'], [/雅哥/g, 'accord'], [/([1-8])\s?系列?/g, '$1xx']];
/** 這幾個詞在官方名稱裡有不同寫法，有一種對上就算。 */
const EITHER = { 油電: ['油電', 'hybrid', 'hev', 'e-power'], 柴油: ['柴油', 'diesel', 'tdi', 'hdi', 'dci'], civic: ['civic', '喜美'], accord: ['accord', '雅哥'] };
/** 不影響是哪一款的詞；整串找不到時才拿掉，因為「2008」也是車名。 */
const EXTRA = /^(?:(?:19[89]|20[0-3])\d|進口|國產|中古|二手|中古車|二手車|年|年份|年式|款|車)$/;
const make = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** 一個詞 → [有沒有出現, 是不是完整的一個詞]。英數字之間的空格和橫線可有可無：crv 找得到 CR-V。 */
function matcher(w) {
  if (/^[1-8]xx$/.test(w)) { const f = (k) => new RegExp(`(?<![a-z0-9])m?${w[0]}\\d\\d(?!\\d|\\s?(?:hp|kw))`).test(k); return [f, f]; } // 「3 系列」→ 320i、M340i
  const l = (EITHER[w] ?? [w]).map((t) => {
    if (!/^[a-z0-9-]+$/.test(t)) return [(k) => k.includes(t), (k) => k.includes(t)];
    const body = [...t.replace(/-/g, '')].map(make).join('[\\s-]?'), end = /\d$/.test(t) ? '(?!\\.?\\d)' : '(?![a-z])', re = body && new RegExp(`(?<![a-z0-9])${body}${end}`);
    return [(k) => k.includes(t) || (re && re.test(k)), (k) => !!re && re.test(k)];
  });
  return [(k) => l.some((x) => x[0](k)), (k) => l.some((x) => x[1](k))];
}
/** 三陽從 2002 年起由代理本田改為代理現代，官方只寫「三陽」。 */
const sold = (brand, from, last) => (brand !== '三陽(國產)' ? '' : `${from <= 2002 ? ' honda 本田' : ''}${last >= 2002 ? ' hyundai 現代' : ''}`);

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
    const key = norm(`${brand} ${maker} ${series} ${name}${sold(brand, from, last)}`), twin = `${kind}|${b}|${name}|${p}`, id = `${kind}-${code}`, l = codes.get(id) ?? codes.set(id, []).get(id);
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
  const said = SAID.reduce((t, [a, b]) => t.replace(a, (_, n) => ` ${b.replace('$1', n)} `), norm(toTrad(nfkc(q ?? ''))));
  const GEN = /第?[一二三四五六七八九十\d]+代目?/g;
  if (GEN.test(said)) { const x = find(list, said.replace(GEN, ' '), { kind, year }); return Object.assign(x, { gen: true }); }
  const w = words(said).flatMap((x) => x.split(/(油電|柴油)/).filter(Boolean)), r = { now: [], prev: [], old: [], later: [] }; if (!w.length) return r;
  const look = (ws) => { const m = ws.map(matcher); return list.filter((c) => c.kind === kind && m.every((x) => x[0](c.key))).map((c) => [c, m.every((x) => x[1](c.key)) ? 0 : 1]); };
  let hit = look(w); const less = w.filter((x) => !EXTRA.test(x)); if (!hit.length && less.length && less.length < w.length) hit = look(less);
  // 打「a180」時，A180 排在 CLA180 前面。
  const l = hit.sort(([a, x], [b, y]) => x - y || b.last - a.last || b.filed.localeCompare(a.filed)).map((x) => x[0]);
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
