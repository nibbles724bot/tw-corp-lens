// 找不到時，列出最可能是打錯或漏字的公司。只用來提示，不會自動帶入。
import { looseKey, looseOf, nameKey } from './normalize.js';

/** 輸入的字依序都出現在名稱裡（漏打了幾個字）。 */
const within = (short, long) => { let i = 0; for (const c of long) if (c === short[i]) i++; return i === short.length; };
const offByOne = (a, b) => a.length === b.length && a.reduce((n, c, i) => n + (c !== b[i]), 0) === 1;

/** 同一個索引檔裡最像的名稱：先列只差一個字的，再列漏字的；營業中的在前。rows: [統編, 名稱, 狀態]。 */
export function closest(rows, q, n = 5) {
  const k = [...looseKey(q)]; if (k.length < 3) return [];
  const hit = []; for (const r of rows) { const x = [...looseOf(nameKey(r[1]))]; if (x[0] !== k[0] || x[1] !== k[1]) continue; if (offByOne(k, x)) hit.push([0, x.length, r]); else if (x.length > k.length && x.length <= k.length + 4 && within(k, x)) hit.push([1, x.length, r]); }
  return hit.sort((a, b) => a[0] - b[0] || (a[2][2] ? 1 : 0) - (b[2][2] ? 1 : 0) || a[1] - b[1]).slice(0, n).map((x) => x[2]);
}
/** 多寫或少寫「台灣」時的另一種寫法。 */
export const other = (q) => { const t = looseKey(q), x = t.startsWith('台灣') ? t.slice(2) : `台灣${t}`; return x.length < 2 ? '' : x; };
