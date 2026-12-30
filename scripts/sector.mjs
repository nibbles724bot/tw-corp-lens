// 同業行情：財政部「營利事業銷售額／家數－按地區別及稅務行業別分」，對到稅籍的營業項目。
import { nfkc } from '../site/lib/normalize.js';

/** 稅籍檔與行業分類表的標點寫法不同，比對前拿掉。 */
export const tradeKey = (s) => nfkc(s ?? '').replace(/[\s,、，.;；()（）]/g, '');
/** 「(D)」是家數太少不公布，「-」是沒有。 */
const num = (s) => { const t = String(s ?? '').replace(/,/g, '').trim(); return /^\d+$/.test(t) ? +t : null; };

/** [s 銷售額(千元)|n 家數, 民國年, 月(0 是全年或累計), 累計到幾月, 小業代碼, 小業名稱, 全國, 各縣市（只留全年）] */
export const slimSector = (rows) => rows.flatMap((r) => {
  const [first, ...rest] = Object.entries(r), m = nfkc(first[1]).match(/^(\d{3})年(?: ?\(1~(\d+)月\)| (\d+)月)?\/ ?(\d{3})(?!\d)(.+)$/);
  if (!m) return [];
  const kind = /家數$/.test(rest[0][0]) ? 'n' : 's', at = +(m[3] ?? 0);
  return [[kind, +m[1], at, at || +(m[2] ?? 12), m[4], m[5].trim(), num(rest[0][1]), ...(at ? [] : [Object.fromEntries(rest.slice(1).map(([k, v]) => [k.split('/')[0].replace('臺', '台'), num(v)]).filter((x) => x[1] != null))])]];
});

/** 行業分類表 → [細業或子業名稱, 小業代碼]，只用最新一版。 */
export const slimTsic = (rows) => { const v = Math.max(...rows.map((r) => +r['版本別(數值)'])); return rows.filter((r) => +r['版本別(數值)'] === v && /^\d{4}/.test(r['行業代號'])).map((r) => [tradeKey(r['行業名稱']), r['行業代號'].slice(0, 3)]); };

/**
 * → { y 全年是哪一年, now 今年, m 累計到幾月, g: { 代碼: [名稱, 每家平均年營業額(千元), 家數, 今年累計比去年同期(比率), 家數增減(比率), {縣市: 平均}] }, i: { 營業項目: 代碼 } }
 * 平均含商號，家數用年底數。縣市不到 30 家的不列。
 */
export function sectorTable(rows, tsic, trades) {
  const full = Math.max(0, ...rows.filter((r) => !r[2] && r[3] === 12).map((r) => r[1])), now = Math.max(0, ...rows.map((r) => r[1])), m = Math.max(0, ...rows.filter((r) => r[1] === now && !r[2]).map((r) => r[3]));
  if (!full) return null;
  const at = new Map(rows.map((r) => [r.slice(0, 3).concat(r[4]).join('|'), r])), get = (...k) => at.get(k.join('|')), g = {};
  const sum = (y, c) => { let s = 0; for (let i = 1; i <= m; i++) { const v = get('s', y, i, c)?.[6]; if (v == null) return null; s += v; } return s; };
  for (const c of new Set(rows.map((r) => r[4]))) {
    const s = get('s', full, 0, c), n = get('n', full, 0, c); if (!s?.[6] || !(n?.[6] >= 30)) continue;
    const [a, b] = now > full ? [sum(now, c), sum(now - 1, c)] : [null, null], n1 = get('n', now, m, c)?.[6], n0 = get('n', now - 1, m, c)?.[6];
    g[c] = [s[5], Math.round(s[6] / n[6]), n[6], a && b ? +(a / b - 1).toFixed(3) : null, now > full && n1 && n0 ? +(n1 / n0 - 1).toFixed(3) : null, Object.fromEntries(Object.entries(s[7]).filter(([k]) => n[7][k] >= 30).map(([k, v]) => [k, Math.round(v / n[7][k])]))];
  }
  const code = new Map(); for (const [k, c] of tsic) code.set(k, code.has(k) && code.get(k) !== c ? '' : c);
  const i = {}; for (const t of trades) { const c = code.get(tradeKey(t)); if (g[c]) i[t] = c; }
  return { y: full, now: now > full ? now : 0, m, g, i };
}
