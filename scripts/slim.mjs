// 各來源原始列 → 只留網站用得到的欄位。聯絡人、電話、負責人等個人資料在這裡就丟掉。
import { isoDate, nfkc, validBan } from '../site/lib/normalize.js';

const pad = (b) => String(b ?? '').trim().padStart(8, '0');
const keep = (rows) => rows.filter((r) => validBan(r[0]));
const day = (s) => isoDate(String(s ?? '').trim().split(' ')[0]);

/** [統編, 生效日, 到期日, 條款, 機關, 標案] */
export const slimBad = (j) => keep(j.Rvlmd_List.Rvlmd.map((r) => [pad(r.Corporation_Number), day(r.Effective_Date), day(r.Expire_Date), String(r.GPA101_Caluse ?? '').replace(/^\d+\s*/, ''), nfkc(r.Announce_Agency_Name), nfkc(r.Case_Name)]));
const tag = (x, t) => (x.match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`))?.[1] ?? '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&').trim();
/** [統編, 起, 迄, 依據, 機關] */
export const slimGood = (text) => keep([...text.matchAll(/<優良廠商>([\s\S]*?)<\/優良廠商>/g)].map(([, x]) => [pad(tag(x, '廠商代碼')), day(tag(x, '獎勵起始日期')), day(tag(x, '獎勵終止日期')), tag(x, '評優良廠商依據之規定'), tag(x, '刊登機關名稱')]));
/** [統編, 日期, 災害類型, 罹災人數, 場所或工程] */
export const slimOsha = (rows) => keep(rows.map((r) => [pad(r['事業單位統一編號']), day(r['發生日期']), nfkc(r['災害類型'] ?? ''), +r['罹災人數（數量）'] || 0, nfkc(r['工程名稱'] || r['場所（肇災處）'] || '')]));
/** [統編, 首次登記日, 進口, 出口] */
export const slimTrade = (rows) => keep(rows.map((r) => [pad(r['統一編號']), day(r['原始登記日期']), +(r['進口資格'] === '有'), +(r['出口資格'] === '有')]));
/** [統編, 年度(西元), 計畫, 金額] */
export const slimCitd = (rows) => keep(rows.map((r) => [pad(r['公司統編']), +r['年度'] + 1911, `傳統產業技術開發：${nfkc(r['計畫名稱'])}`, 0]));
export const slimMkt = (rows) => keep(rows.map((r) => [pad(r['統一編號']), +r['計畫年度(民國年)'] + 1911, `開發國際市場：${nfkc(r['獎補助事項'])}`, +String(r['補助金額(元)']).replace(/,/g, '') || 0]));
export const slimOversea = (rows) => keep(rows.map((r) => [pad(r['統一編號']), +r['補助年度'] + 1911, `布建海外通路：${nfkc(r['補助事項'])}`, 0]));
/** [統編, 日期, 名稱]。停歇業用註銷生效日；新成立沒有投保日期，用公布年月。分公司、廠區的名稱和公司全名不同，建置時再比對。 */
export const slimNhi = (rows) => keep(rows.map((r) => [pad(r['統一編號']), r['註銷生效日'] ? day(r['註銷生效日']) : `${r['年月'].slice(0, 4)}-${r['年月'].slice(4, 6)}`, nfkc(r['單位名稱'] ?? '')])).filter((r) => /公司$/.test(r[2]));

/** ODS 的 content.xml → 物件陣列。只處理這類「一列一筆」的簡單表格。 */
export function odsRows(xml) {
  const un = (s) => s.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  const out = []; let head;
  for (const [, row] of xml.matchAll(/<table:table-row[^>]*>([\s\S]*?)<\/table:table-row>/g)) {
    const v = [];
    for (const [, attr, body = ''] of row.matchAll(/<table:(?:covered-)?table-cell([^>]*?)(?:\/>|>([\s\S]*?)<\/table:(?:covered-)?table-cell>)/g)) {
      const n = Math.min(+(attr.match(/number-columns-repeated="(\d+)"/)?.[1] ?? 1), 50), s = un(body).trim();
      for (let i = 0; i < n; i++) v.push(s);
    }
    if (!v.some(Boolean)) continue;
    if (!head) head = v; else out.push(Object.fromEntries(head.map((h, i) => [h, v[i] ?? '']).filter(([h]) => h)));
  }
  return out;
}
