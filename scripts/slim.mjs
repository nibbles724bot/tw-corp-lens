// 各來源原始列 → 只留網站用得到的欄位。聯絡人、電話、住址等個人資料在這裡就丟掉。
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

// 動產擔保：[統編或 n:名稱, 登記日, 種類 0 動產抵押 1 附條件買賣 2 信託占有, 債權人, 金額, 起, 迄, 縣市, 登記編號, 標的]
const KIND = (s) => (/附條件/.test(s) ? 1 : /信託/.test(s) ? 2 : 0), blank = (s) => (/^(尚無資料)?$/.test(String(s ?? '').trim()) ? '' : String(s).trim());
/** 債權人是自然人時不留姓名。 */
const lender = (n, ban) => { const t = nfkc(blank(n)); return /公司|銀行|合作社|農會|漁會|基金|政府|局$|行$|社$/.test(t) || validBan(blank(ban)) ? t : '個人'; };
/** 抵押品屬於別人時才記：是債權人的（錢付清前歸賣方）就不用另外寫。自然人不留姓名。 */
const holder = (o, id, debtor, creditor) => { const t = nfkc(blank(o)); return !t || t === nfkc(debtor ?? '') || t === nfkc(creditor ?? '') ? '' : lender(t, id); };
export const slimLienTpe = (rows) => keep(rows.filter((r) => !blank(r['註銷日期'])).map((r) => [blank(r['債務人統編']), day(blank(r['變更核准日期'])) || day(r['登記核准日期']), KIND(r['擔保類別']), lender(r['擔保權人名稱'], r['擔保權人統編']),
  blank(r['擔保債權金額幣別']) === 'NTD' ? Math.round(+r['擔保債權金額']) || 0 : 0, day(r['契約啟始日期']), day(r['契約終止日期']), '台北市', r['登記編號'], nfkc(blank(r['標的物種類'])),
  holder(r['標的物所有人名稱'], r['標的物所有人統編'], r['債務人名稱'], r['擔保權人名稱']), blank(r['標的物價格幣別']) === 'NTD' ? Math.round(+r['標的物總金額']) || 0 : 0]));
/** 新北：動產抵押是債務人在前；附條件買賣與信託占有是債權人（出賣人、信託人）在前。變更後會再列一次，留最新的一列；任何一列已註銷就不列。 */
export function slimLienNtp(rows) {
  const by = new Map();
  for (const r of rows) {
    const k = KIND(r.casetype), a = [blank(r.comaid), r.comaname], b = [blank(r.combid), r.combname], [debt, cred] = k ? [b, a] : [a, b];
    const key = [k, r.caseno, debt[0], cred[0], r.casesyyyymmddroc].join('|'), at = day(r.casecyyyymmddroc) || day(r.caseayyyymmddroc), old = by.get(key);
    const x = { off: !!blank(r.casecanyyyymmddroc) || !!old?.off, at, v: [debt[0], at, k, lender(cred[1], cred[0]), Math.round(+r.casetatol) || 0, day(r.casesyyyymmddroc), day(r.caseeyyyymmddroc), '新北市', r.caseno, '', holder(r.ownername, r.ownerid, debt[1], cred[1]), 0] };
    by.set(key, old && old.at > at ? { ...old, off: x.off } : x);
  }
  return keep([...by.values()].filter((x) => !x.off).map((x) => x.v));
}
/** 台南：只有名稱，沒有統編、金額、到期與註銷。商號與個人不收。 */
export const slimLienTnn = (rows) => rows.map((r) => [`n:${nfkc(r['債務人'] ?? '')}`, day(r['核准日期']), -1, lender(r['抵押權人'] ?? ''), 0, '', '', '台南市', r['證明書編號'] ?? '', '']).filter((r) => /公司$/.test(r[0]));
/** 上市櫃董監事持股：[公司代號, 資料年月, 職稱, 姓名, 目前持股, 設質股數] */
export const slimBoard = (rows) => rows.map((r) => [String(r['公司代號'] ?? r.SecuritiesCompanyCode ?? '').trim(), r['資料年月'], nfkc(r['職稱'] ?? '').replace(/本人$/, ''), nfkc(r['姓名'] ?? ''), +r['目前持股'] || 0, +r['設質股數'] || 0]).filter((r) => r[0] && r[3] && /董事|監察人/.test(r[2]));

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

const rocYm = (s) => (/^\d{5}$/.test(s ?? '') ? `${+s.slice(0, 3) + 1911}-${s.slice(3)}` : '');
const whole = (s) => (s === '' || s == null || !Number.isFinite(+s) ? null : Math.round(+s));
/** 每月營收（千元）：[公司代號, 年月, 當月, 上月, 去年同月, 今年累計, 去年累計, 備註] */
export const slimRev = (rows) => rows.map((r) => [String(r['公司代號'] ?? '').trim(), rocYm(r['資料年月']), ...['營業收入-當月營收', '營業收入-上月營收', '營業收入-去年當月營收', '累計營業收入-當月累計營收', '累計營業收入-去年累計營收'].map((k) => whole(r[k])), /^[-－\s]*$/.test(r['備註'] ?? '') ? '' : nfkc(r['備註']).slice(0, 160)]).filter((r) => r[0] && r[1] && r[2] != null);
/** 公開發行公司：[公司代號, 統一編號]，只用來把營收接到公司。 */
export const slimPub = (rows) => rows.map((r) => [String(r['公司代號'] ?? '').trim(), String(r['營利事業統一編號'] ?? '').trim()]).filter((r) => r[0] && /^\d{8}$/.test(r[1]));

// 汽車重置價格（保發中心）：[廠牌, 車系, 完整代號, 名稱, 價格（小客貨車為前四年度到本年度五欄）, 建檔年月, 說明, 開始年, 最近年]
const yuan = (v) => Math.round(+v) || 0;
/**
 * 這款車有資料的期間。官方沒有停產欄位，只能從登錄紀錄看：
 * 開始年是建檔年，備註寫「回建至 2012 年」就往前推；最近年看調價日期與「型式:A -> B」的換款日期。
 * 「更正」只是改錯字，不算。建檔超過十年後的異動多半是整理舊資料，也不算。
 */
export function carSpan(filed, updated, remark = '') {
  const from = +filed.slice(0, 4), back = [...remark.matchAll(/回建至?\s*(\d{4})\s*年/g)].map((m) => +m[1]);
  const seen = [+String(updated ?? '').slice(0, 4), ...[...remark.matchAll(/(\d\d)\.\d\d\.\d\d_型式:/g)].map((m) => 2000 + +m[1])].filter((y) => y >= from && y <= from + 10);
  return [Math.min(from, ...back.filter((y) => y > 1980)), Math.max(from, ...seen)];
}
const carRow = (r, price, note = '') => { const filed = day(r['建檔日期']).slice(0, 7); return [r['廠牌代號'], r['車系代號'], [r['廠牌代號'], r['車系代號'], r['車型代號'], r['電動車代碼']].join('-'), nfkc(r['廠牌型式'] ?? '').replace(/[\s*]+$/, ''), price, filed, note, ...carSpan(filed, r['更新日期'], nfkc(r['修改原因'] ?? ''))]; };
export const slimCar = (rows) => rows.map((r) => carRow(r, ['前四年度重置價格_元', '前三年度重置價格_元', '前二年度重置價格_元', '前一年度重置價格_元', '本年度重置價格_金額元新台幣_元'].map((k) => yuan(r[k])))).filter((r) => r[4].some(Boolean));
export const slimMoto = (rows) => rows.map((r) => carRow(r, yuan(r['重置價格_金額元新台幣']))).filter((r) => r[4]);
export const slimTruck = (rows) => rows.map((r) => { const m = +(/改裝([\d.]+)萬/.exec(r['修改原因'] ?? '')?.[1] ?? 0); return carRow(r, yuan(r['重置價格_金額元新台幣']), m ? `含改裝 ${m} 萬元` : /底盤/.test(r['廠牌型式']) ? '只有底盤，不含車斗或車廂' : ''); }).filter((r) => r[4]);
export const slimCarBrand = (rows) => rows.map((r) => [r['廠牌代號'], nfkc(r['廠牌名稱'])]).filter((r) => r[0] && r[1]);
export const slimCarSeries = (rows) => rows.map((r) => [r['廠牌代號'], r['車系代號'], nfkc(r['車系名稱說明'])]).filter((r) => r[0] && r[2]);

/** 食品業者登錄：[統編, 地址, 場所種類]。「公司/商業登記」那一筆只是總部，不是門市或工廠，不留。電話與登錄字號不留。 */
export const slimFood = (rows) => { const m = new Map(); for (const r of rows) { const ban = pad(r['公司統一編號']), kind = nfkc(r['登錄項目'] ?? ''), at = nfkc(r['業者地址'] ?? '').replace(/^臺/, '台'); if (!validBan(ban) || !at || !/^(?:餐飲場所|販售場所|工廠\/製造場所|物流業者)$/.test(kind)) continue; m.set(`${ban}|${at}|${kind}`, [ban, at, kind]); } return [...m.values()]; };
/** 有車牌的名單：[車牌, 單位, 車種或廠牌型號, 出廠年月, 日期]。電話、引擎號碼與地址都不留。 */
export const plateKey = (s) => nfkc(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const MON = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12 };
/** 試算表把「2025-07」存成 25-Jul 或 Jul-25，兩種都還原；看不懂就留空。 */
export const madeOf = (s) => { const t = String(s ?? '').trim(), m = /^(\d\d)-([A-Z][a-z]{2})$/.exec(t), n = /^([A-Z][a-z]{2})-(\d\d)$/.exec(t), [y, k] = m ? [m[1], m[2]] : n ? [n[2], n[1]] : []; return MON[k] ? `${+y > 80 ? 19 : 20}${y}-${String(MON[k]).padStart(2, '0')}` : ''; };
/** 同一台車、同一個單位只留最新的一筆。 */
const plates = (l) => { const m = new Map(); for (const r of l) { if (!/^(?=.*[A-Z])(?=.*\d)[A-Z0-9]{4,8}$/.test(r[0])) continue; const k = `${r[0]}|${r[1]}`, o = m.get(k); if (!o || r[4] > o[4]) m.set(k, r); } return [...m.values()]; };
export const slimPlateWaste = (rows) => plates(rows.map((r) => [plateKey(r.plateno), nfkc(r.factoryname ?? ''), nfkc(r.vehiclestyle ?? ''), '', String(r.ckeyindate ?? '').slice(0, 10)]));
export const slimPlateToxic = (rows) => plates(rows.map((r) => [plateKey(r.plateno), nfkc(r.facname ?? ''), nfkc(r.vehiclemodel || r.vehiclestyle || ''), '', /^\d{4}[-/]\d\d[-/]\d\d/.test(r.permitdate ?? '') ? r.permitdate.slice(0, 10).replaceAll('/', '-') : '']));
export const slimPlateKid = (rows) => plates(rows.map((r) => [plateKey(r['車牌號碼']), nfkc(r['園名'] ?? ''), nfkc(r['廠牌型號'] ?? ''), madeOf(r['出廠年月']), '']));
