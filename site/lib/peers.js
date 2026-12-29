// 和同業比：同一個稅籍營業項目、營業中、不含分公司的公司，資本額與稅籍登記日落在哪個位置。
const STEPS = 20;
/** 少於這個家數時，位置沒有參考價值，不顯示。 */
export const MIN_PEERS = 30;

/** 排序後的數列 → 第 5、10…95 百分位。 */
export function cuts(sorted) {
  return Array.from({ length: STEPS - 1 }, (_, i) => sorted[Math.floor(((i + 1) * sorted.length) / STEPS)]);
}
/** 大約比百分之幾的同業高；和分界相同的不算贏過。 */
export const rank = (cut, v) => cut.filter((x) => x < v).length * (100 / STEPS);
export const middle = (cut) => cut[STEPS / 2 - 1];

/** rows: [營業項目, 資本額, 登記日] → { 營業項目: [家數, 資本額分界, 登記日分界] } */
export function peerTable(rows) {
  const g = new Map();
  for (const [k, cap, since] of rows) if (k && cap > 0 && since) { if (!g.has(k)) g.set(k, [[], []]); const x = g.get(k); x[0].push(cap); x[1].push(since); }
  const out = {};
  for (const [k, [a, b]] of g) if (a.length >= MIN_PEERS) out[k] = [a.length, cuts(a.sort((x, y) => x - y)), cuts(b.sort())];
  return out;
}
