// 成交行情：備註怎麼解讀、哪些不計入中間值、怎麼算每坪價格。發布資料與網頁共用。
import { nfkc } from './normalize.js';

export const PING = 3.305785; // 一坪等於幾平方公尺
/** 少於這個筆數時，中間值沒有參考價值，不顯示數字。 */
export const MIN_DEALS = 5;
export const HOUSE = ['大樓', '華廈', '公寓', '透天厝', '套房', '其他'];
export const HOUSE_HINT = ['11 層以上有電梯', '10 層以下有電梯', '5 樓以下無電梯', '整棟', '一房一廳一衛', '店面、辦公、廠房等'];
export const LAND = ['住宅用', '商業用', '工業用', '農業用', '鄉村建地', '道路與公共設施', '其他或混合', '林地與保護區'];
/** 農地習慣用「分」計價：一分是 0.1 甲。 */
export const FEN = 969.917 / PING;
/** 每一筆存成陣列，省空間。d 日期、a 地址、t 型態、b 建物㎡、l 土地㎡、p 總價、u 每㎡單價、f 總樓層、y 完工年月、w 用途、r 格局、e 電梯、c 車位價、k 車位（0 無 1 有價 2 沒拆價）、n 戶數或筆數、m 備註、z 分區。 */
export const H = Object.fromEntries('d a t b l p u f y w r e c k n m'.split(' ').map((k, i) => [k, i]));
export const G = Object.fromEntries('d a t z l p u n m'.split(' ').map((k, i) => [k, i]));

/** [官方備註用語, 畫面文字, 1＝不計入中間值]。順序就是存檔的位元，只能往後加。 */
export const NOTES = [
  [/親友、員工、共有人或其他特殊關係間之交易/, '親友或特殊關係間的交易', 1],
  [/協議價購/, '政府協議價購', 1],
  [/政府機關標讓售/, '政府機關標讓售', 1],
  [/地清或未辦繼承標售/, '未辦繼承土地標售', 1],
  [/與政府機關有關之交易|容積代金基金採購/, '和政府機關有關的交易', 1],
  [/急買急賣/, '急買急賣', 1],
  [/瑕疵物件|非自然身故/, '瑕疵物件', 1],
  [/地上權房屋|總價含地上權/, '地上權房屋，不含土地所有權', 1],
  [/受債權債務(?:關係影響或債務抵償)?/, '受債權債務影響', 1],
  [/交易價格包含其他買賣登記案件標的之價格/, '價格含其他標的', 1],
  [/畸零地或有合併使用效益/, '畸零地或合併使用', 1],
  [/包含公共設施保留地(?:用地)?/, '含公共設施保留地', 1],
  [/預售屋、或土地及建物分件登記案件/, '預售屋或分開登記的案件', 0],
  [/未登記建物/, '有未登記建物', 0],
  [/頂樓加蓋/, '頂樓加蓋', 0],
  [/陽臺外推/, '陽台外推', 0],
  [/夾層/, '有夾層', 0],
  [/其他增建/, '其他增建', 0],
  [/含傢俱設備費/, '總價含傢俱設備', 0],
  [/含裝潢費/, '總價含裝潢', 0],
  [/含租約/, '含租約', 0],
  [/毛胚屋/, '毛胚屋', 0],
  [/具重建或重劃、都更等效益/, '有重建或重劃效益', 0],
  [/農作物/, '含農作物', 0],
  [/農業設施/, '含農業設施', 0],
];
const RESERVED = NOTES.findIndex((x) => x[1] === '含公共設施保留地');
/** 備註除了官方固定用語以外還有文字；內容可能有人名，不收錄。 */
export const OTHER_TEXT = 1 << NOTES.length;
export function noteBits(s) {
  let m = 0, rest = s;
  NOTES.forEach(([re], i) => { if (re.test(s)) { m |= 1 << i; rest = rest.replace(new RegExp(re, 'g'), ''); } });
  return /[^\s；;，,。.、]/.test(rest.replace(/僅車位交易/g, '')) ? m | OTHER_TEXT : m;
}
export const noteTexts = (m) => [...NOTES.filter((_, i) => m & (1 << i)).map((x) => x[1]), ...(m & OTHER_TEXT ? ['官方另有文字備註'] : [])];
/** 為什麼不計入中間值；都有官方欄位或備註佐證，沒有原因的一律計入。 */
export function skipReasons(r, land) {
  const m = land ? r[G.m] : r[H.m], u = land ? r[G.u] : r[H.u], out = [];
  NOTES.forEach(([, t, x], i) => { if (x && m & (1 << i) && !(land && i === RESERVED && r[G.t] === 5)) out.push(t); });
  // 透天厝看的是整棟總價，車位有沒有拆價不影響。
  if (!land && r[H.k] === 2 && r[H.t] !== 3) out.push('總價含車位但沒有拆開');
  if (!land && !r[H.l]) out.push('只買建物，不含土地');
  if (!u) out.push('官方沒有列單價');
  return out;
}

export function landType(s) {
  if (/^[住商工農]$/.test(s)) return '住商工農'.indexOf(s);
  const hit = [/住宅|^住|：住|:住/, /商業|：商|:商/, /工業|丁種建築/, /農業|農牧|：農|:農/, /[甲乙丙]種建築/, /公共設施|道路|園道|人行步道|(?<!國家)公園|學校|綠地|廣場|河川|水利|溝渠|停車場|交通用地|排水|行水區|堤防/, /林業|保護區|國土保安/].flatMap((re, i) => (re.test(s) ? [i] : []));
  return hit.length === 1 ? (hit[0] === 6 ? 7 : hit[0]) : 6;
}
export const houseType = (s) => (/^住宅大樓/.test(s) ? 0 : /^華廈/.test(s) ? 1 : /^公寓/.test(s) ? 2 : /^透天厝/.test(s) ? 3 : /^套房/.test(s) ? 4 : 5);

/** 路名（到「段」為止）；沒有路名的地方用聚落名，例如「興福寮88巷」。土地取到「小段」。 */
export function roadOf(addr, land) {
  if (land) return addr.match(/^[^\d]*?段(?:[^\d段]{1,4}小段)?/)?.[0] ?? '';
  addr = addr.replace(/^\D{1,4}[村里]\d+鄰(?=\D)/, '');
  const r = addr.match(/^\D*?(?:大道|路|街)(?:[一二三四五六七八九十]+段)?/)?.[0] ?? '', cut = r.replace(/^.*[村里](?=\D{2,}(?:路|街|大道))/, '');
  return cut || (addr.match(/^\D{2,6}(?=\d)/)?.[0] ?? '');
}
/** 使用者輸入的路名：去掉縣市區與空白，統一全形半形與「臺」。 */
export const roadKey = (s, area = '') => { let t = nfkc(s).replace(/\s/g, ''); const c = nfkc(area); if (c && t.startsWith(c)) t = t.slice(c.length); return t.replace(/^.{2}[縣市](?:.{1,3}?[區鄉鎮市])?(?=.)/, (x) => (/[路街道段]/.test(x) ? x : '')).replace(/(\d+)段/, (_, n) => ('一二三四五六七八九'[n - 1] ?? n) + '段'); };

/** 「十四層」→ 14；看不懂的回傳 0。 */
export function floors(s) {
  const m = /^([一二三四五六七八九]?)(百?)([一二三四五六七八九零]?)(十?)([一二三四五六七八九]?)層$/.exec(s ?? ''); if (!m) return 0;
  const v = (x) => ' 一二三四五六七八九'.indexOf(x || ' '), [, a, h, b, t, c] = m;
  if (h) return (v(a) || 1) * 100 + (t ? (b && b !== '零' ? v(b) : 1) * 10 : 0) + (c ? v(c) : !t && b && b !== '零' ? v(b) : 0);
  return t ? (v(a) || v(b) || 1) * 10 + v(c) : v(a) || v(c);
}

/** 成交時的屋齡（年）；沒有完工年月就是 null，完工前就賣掉的是負數或 0。 */
export const ageOf = (r) => (r[H.y] ? Math.floor(r[H.d] / 1e4) - Math.floor(r[H.y] / 100) : null);
export const AGES = [['不限', () => true], ['預售與 5 年內', (a) => a != null && a <= 5], ['6–20 年', (a) => a > 5 && a <= 20], ['21–40 年', (a) => a > 20 && a <= 40], ['超過 40 年', (a) => a > 40]];

/** 排序後數列的分位數，兩筆之間取內插。 */
export function quantile(sorted, q) { const p = (sorted.length - 1) * q, i = Math.floor(p); return sorted[i] + ((sorted[i + 1] ?? sorted[i]) - sorted[i]) * (p - i); }
/** 數列 → 筆數、中間值與中間一半的範圍；筆數太少時不給數字。 */
export function summary(values) {
  const s = [...values].sort((a, b) => a - b);
  return s.length < MIN_DEALS ? { n: s.length } : { n: s.length, mid: quantile(s, 0.5), low: quantile(s, 0.25), high: quantile(s, 0.75) };
}
/** 依條件挑出成交紀錄，分成計入與不計入兩堆；不計入的附原因。 */
export function pickDeals(rows, { land = false, road = '', type = -1, age = 0, from = 0 } = {}) {
  const X = land ? G : H, use = [], skip = [];
  for (const r of rows) {
    if (r[X.d] < from || (type >= 0 && r[X.t] !== type) || (road && !r[X.a].includes(road)) || (!land && age && !AGES[age][1](ageOf(r)))) continue;
    const why = skipReasons(r, land);
    if (why.length) skip.push([r, why]); else use.push(r);
  }
  return { use, skip };
}
/** 坪數相近（上下三成）的成交。 */
export const alike = (use, size, land) => use.filter((r) => { const p = r[land ? G.l : H.b] / PING; return p >= size * 0.7 && p <= size * 1.3; });
/** 筆數最多的幾條路（或地段）；用同一個比對方式計數，點進去的筆數才會一致。 */
export function topRoads(use, land, max = 8) {
  const X = land ? G : H, n = new Map();
  for (const r of use) { const x = roadOf(r[X.a], land); if (x) n.set(x, (n.get(x) ?? 0) + 1); }
  return [...n].filter((x) => x[1] >= MIN_DEALS).sort((a, b) => b[1] - a[1]).slice(0, max).map(([k]) => [k, use.filter((r) => r[X.a].includes(k))]);
}
/** 每半年的中間值，舊到新。 */
export function halves(use, land) {
  const X = land ? G : H, g = new Map();
  for (const r of use) { const k = `${Math.floor(r[X.d] / 1e4)} ${r[X.d] % 1e4 < 701 ? '上' : '下'}半年`; g.set(k, [...(g.get(k) ?? []), r[X.u] * PING]); }
  return [...g].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, v]) => [k, summary(v)]);
}
