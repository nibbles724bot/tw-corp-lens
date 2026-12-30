// 台南市動產擔保清冊沒有統編，商號寫成「甲乙企業社負責人王小明」。獨立一個檔，改這裡不會讓其他來源重新下載。
import { nfkc } from '../site/lib/normalize.js';
import { slimLienTnn } from './slim.mjs';

/** 債務人欄 → 商號名稱；公司與個人回傳空字串。負責人姓名在這裡就丟掉。 */
export function shopDebtor(raw) {
  const t = nfkc(raw ?? '').replace(/\s/g, '');
  if (/公司/.test(t)) return '';
  const m = t.match(/^(.{3,}?)[(,、-]?(?:負責人|代表人|即).*$/)?.[1] ?? '';
  return m || (/^.{2,}(?:企業社|工程行|商行|實業社|工作室|小吃店|車行|商店|企業行|工業社)$/.test(t) ? t : '');
}
/** 公司維持「n:名稱」，商號用「s:名稱」。 */
export const slimTnn = (rows) => [...slimLienTnn(rows), ...rows.flatMap((r) => {
  const name = shopDebtor(r['債務人']); if (!name) return [];
  const [x] = slimLienTnn([{ ...r, 債務人: '公司' }]); return x ? [[`s:${name}`, ...x.slice(1)]] : [];
})];
