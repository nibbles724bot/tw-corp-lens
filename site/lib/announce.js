// 重大訊息：分類、解析、累計公告去重。
// 原則：沒有正面證據就不排除。看不準的標成「待核對」，留在畫面上，讓人對回原文。
import { nfkc, isoDate, nameKey } from './normalize.js';

const EQUIP = /設備|機台|機器|儀器|產線|生產線|(?:測試|檢測|曝光|蝕刻|沉積|研磨|封裝|貼片|鍵合)機|equipment|machinery/i;
const PLANT = /廠房|新建.{0,12}廠|建廠|擴廠|廠務|無塵室|興建.{0,12}廠|建造.{0,12}廠/;
const CAPEX = /資本支出|資本預算|擴產|擴充產能|增加產能/;
const ACQUIRE = /取得|購買|購置|購入|訂購|採購|承購/;

/** equip 設備採購／plant 廠房工程／capex 資本支出決議；都不是則 null。 */
export function classify(subject, body = '') {
  const s = nfkc(subject);
  if (/(?:停止|取消|終止|暫緩).{0,12}(?:擴產|建廠|擴廠|資本支出)/.test(s)) return null;
  // 「處分」單獨出現才是賣；「取得或處分資產」是法規名稱。
  const t = s.replace(/取得或處分/g, '');
  const sells = /處分|出售|出租/.test(t) && !ACQUIRE.test(t);
  if (sells) return null;
  const asset = field(body, /標的物之名稱及性質/);
  const buys = ACQUIRE.test(s);
  if (buys && (EQUIP.test(s) || EQUIP.test(asset))) return 'equip';
  if (PLANT.test(s) || (buys && PLANT.test(asset))) return 'plant';
  if (CAPEX.test(s)) return 'capex';
  return null;
}

const RISK = [
  ['bounced', '退票或拒絕往來', /退票|存款不足|拒絕往來/],
  ['insolvency', '重整、破產或解散', /重整(?!型)|破產|宣告清算|(?<!子公司.{0,40})解散/],
  ['default', '違約或債務協商', /違約(?!金)|債務協商|債權人會議|(?:無法|未能|未依約|逾期).{0,10}(?:償還|清償|支付|還款)|展延還款/],
  ['seizure', '假扣押或強制執行', /假扣押|查封|強制執行|凍結.{0,6}(?:資產|帳戶)/],
  ['accounts', '財報或繼續經營疑慮', /繼續經營|無法表示意見|保留意見|否定意見|財務報告.{0,16}(?:重編|未能|無法|延遲|逾期)|重編.{0,12}財務報告/],
  ['halt', '停工、停產或停止買賣', /停工|停產|停止買賣|終止上[市櫃]|變更交易方法/],
  ['loss', '減資彌補虧損或虧損達股本一半', /減資彌補虧損|彌補虧損.{0,8}減資|虧損.{0,10}(?:二分之一|1\/2|半數)/],
  ['support', '背書保證或資金貸與', /背書保證|資金貸與/],
  ['auditor', '更換會計師', /(?:更換|變更|異動).{0,10}(?:簽證)?會計師|會計師.{0,8}(?:更換|變更|異動)/],
];
export const RISK_LABEL = Object.fromEntries(RISK.map(([k, l]) => [k, l]));

/** 反映財務與營運風險的重大訊息，只看主旨。解除、復工、澄清類不列。 */
export function riskOf(subject) {
  const s = nfkc(subject).replace(/\s+/g, '');
  if (/澄清|復工|恢復(?:交易|買賣)|解除|撤銷(?:假扣押|查封)|塗銷/.test(s)) return null;
  return RISK.find(([, , re]) => re.test(s))?.[0] ?? null;
}

/** 把「1.標的物…:…  2.事實發生日:…」拆成 [{no,label,value}]。編號必須遞增，避免把內文數字當題號。 */
export function splitItems(body) {
  const t = String(body ?? '').replace(/\r\n?/g, '\n').replace(/<br\s*\/?>/gi, '\n');
  const marks = [];
  let want = 1;
  const re = /(^|[\n\s。;；])(\d{1,2})[.、．]\s*(?=[^\d\s])/g;
  for (let m; (m = re.exec(t));) {
    if (+m[2] !== want) continue;
    marks.push({ no: want, at: m.index + m[1].length, start: re.lastIndex });
    want++;
  }
  return marks.map((k, i) => {
    const raw = t.slice(k.start, marks[i + 1]?.at ?? t.length).trim();
    const c = colonOutsideParens(raw);
    return { no: k.no, label: c < 0 ? raw : raw.slice(0, c), value: c < 0 ? '' : raw.slice(c + 1).trim() };
  });
}

function colonOutsideParens(s) {
  let d = 0;
  for (let i = 0; i < s.length; i++) {
    if (/[(（]/.test(s[i])) d++;
    else if (/[)）]/.test(s[i])) d = Math.max(0, d - 1);
    else if (/[:：]/.test(s[i]) && d === 0) return i;
  }
  return s.search(/[:：]/);
}

export function field(body, labelRe) {
  return splitItems(body).find((i) => labelRe.test(i.label))?.value ?? '';
}

const DATE = String.raw`(?:民國)?\d{2,4}\s*[\/年.\-]\s*\d{1,2}\s*[\/月.\-]\s*\d{1,2}\s*日?`;

/** 事實發生日：可能是一天、起訖區間，或多個日期。 */
export function parseEventDates(s) {
  const t = nfkc(s);
  const all = [...t.matchAll(new RegExp(DATE, 'g'))].map((m) => isoDate(m[0])).filter(Boolean).sort();
  if (!all.length) return { start: isoDate(t), end: isoDate(t), range: false };
  return { start: all[0], end: all.at(-1), range: all[0] !== all.at(-1) };
}

const CUR = [
  ['TWD', /新台幣|台幣|NT\$|NTD|TWD/i], ['USD', /美元|美金|US\$|USD/i], ['JPY', /日圓|日幣|日元|JPY/i],
  ['CNY', /人民幣|RMB|CNY/i], ['EUR', /歐元|EUR/i], ['MYR', /馬幣|令吉|MYR/i], ['VND', /越南盾|越盾|VND/i],
  ['THB', /泰銖|THB/i], ['SGD', /新加坡幣|新幣|SGD/i], ['KRW', /韓元|韓圜|KRW/i], ['INR', /盧比|INR/i], ['MXN', /披索|MXN/i],
];
const UNIT = { 億: 1e8, 千萬: 1e7, 仟萬: 1e7, 百萬: 1e6, 佰萬: 1e6, 萬: 1e4, 千: 1e3, 仟: 1e3, '': 1 };
const curOf = (s) => CUR.find(([, re]) => re.test(s))?.[0] ?? null;

/** 從一段文字抓出帶幣別的金額。沒寫幣別就不當成金額。 */
export function amountsIn(s) {
  const t = nfkc(s);
  const curs = CUR.flatMap(([, re]) => re.source.split('|')).join('|');
  const units = '億|千萬|仟萬|百萬|佰萬|萬|千|仟';
  const re = new RegExp(
    `(${curs})[^\\d\\n,;。]{0,8}?(\\d[\\d,]*(?:\\.\\d+)?)\\s*(${units})?\\s*元?|(\\d[\\d,]*(?:\\.\\d+)?)\\s*(${units})?\\s*元?\\s*(${curs})`, 'gi');
  return [...t.matchAll(re)].map((m) => {
    const num = m[2] ?? m[4], unit = m[3] ?? m[5] ?? '', cur = curOf(m[1] ?? m[6]);
    return { currency: cur, value: Math.round(+num.replace(/,/g, '') * UNIT[unit] * 100) / 100, quote: m[0].trim(), at: m.index };
  }).filter((a) => Number.isFinite(a.value) && a.value > 0);
}

/** 交易總金額。取「總金額」之後的第一個金額，有台幣折算就用台幣；找不到就 null。 */
export function parseTotal(s) {
  const t = nfkc(s);
  // 寫明「交易總金額」的優先，租約才不會拿到前面的年租金合計。
  const find = (re) => [...t.matchAll(re)].map((m) => m.index), at = [...find(/交易總金額|契約總金額/g), ...find(/總金額|總價|總額|合計|總計/g)];
  const all = amountsIn(t);
  if (!all.length) return null;
  let pool = [];
  for (const p of at) { pool = all.filter((a) => a.at >= p); if (pool.length) break; }
  // 沒有「總金額」字樣時，只有一個金額才敢認；多個金額可能是單價。
  if (!pool.length) { if (all.length > 1 || /單位價格|單價/.test(t)) return null; pool = all; }
  const first = pool[0];
  if (first.currency === 'TWD') return first;
  const twd = pool.find((a) => a.currency === 'TWD' && /折合|約當|等值|相當/.test(t.slice(first.at, a.at + 4)));
  return twd ?? first;
}

/** 實際買方：代子公司公告時，買方是子公司而不是申報公司。 */
export function parseActor(subject, company) {
  const m = nfkc(subject).match(/代(?:本公司)?(?:之)?(?:重要|重大|海外|大陸)*(?:子|孫)公司[\s:]*(.+?)\s*(?:公告|取得|依|董事會|因|訂購|購買|購置|向|擬|新增|處分)/);
  return m ? m[1].replace(/[,、]$/, '').trim() : company;
}

/** raw: {code,company,market,date,time,seq,subject,eventDate,body,url} */
export function parseAnnouncement(raw) {
  const risk = riskOf(raw.subject);
  const kind = classify(raw.subject, raw.body) ?? (risk && 'risk');
  if (!kind) return null;
  const subject = nfkc(raw.subject).replace(/\s*\n\s*/g, '');
  const ev = parseEventDates(field(raw.body, /事實發生日/) || raw.eventDate);
  const deal = field(raw.body, /交易總金額|交易單位數量|每單位價格/);
  // 工程契約寫在「契約主要內容」，有寫「總金額」才抓。董事會決議類公告沒有固定欄位：只留原文，不硬抓金額。
  const pact = deal ? '' : field(raw.body, /契約主要內容/).replace(/^[^]*?(?=總金額)/, '');
  const total = parseTotal(deal || (/^總金額/.test(pact) ? pact : ''));
  const cpRaw = nfkc(field(raw.body, /交易相對人|交易之?相對人|契約相對人/));
  const counterparty = cpRaw.replace(/^.{0,6}?相對人[:\s]*/, '').split(/[;\n。]|其?與(?:本)?公司之?關係|[,(、]\s*(?:為)?(?:非|無)?(?:本公司之?)?(?:實質)?關係人/)[0].replace(/[,、(]\s*$/, '').trim().slice(0, 80);
  const text = `${subject}\n${nfkc(raw.body)}`;
  return {
    id: `${raw.code}-${raw.date.replace(/-/g, '')}-${String(raw.time).replace(/\D/g, '')}-${raw.seq ?? 1}`,
    code: raw.code, company: raw.company, market: raw.market, date: raw.date, time: raw.time,
    kind, risk, subject, actor: parseActor(subject, raw.company),
    asset: nfkc(field(raw.body, /標的物之名稱及性質/)).slice(0, 200),
    start: ev.start, end: ev.end, range: ev.range,
    amount: total?.value ?? null, currency: total?.currency ?? null, quote: total?.quote ?? '',
    counterparty,
    cumulative: ev.range || /累[積計]/.test(subject) || /累[積計]/.test(deal),
    includesPrior: /(?<!不|未)(?:包含|含|包括).{0,8}(?:前次|先前|已|前已).{0,4}公告/.test(text),
    excludesPrior: /(?:不含|未含|不包含|不包括|扣除).{0,10}(?:前次|先前|已|前已).{0,4}公告/.test(text),
    priorDates: [...nfkc(field(raw.body, /前已就同一件事件發布/)).matchAll(new RegExp(DATE, 'g'))].map((m) => isoDate(m[0])).filter(Boolean),
    correction: /更正|補充|修正/.test(subject),
    url: raw.url, body: String(raw.body ?? '').replace(/\r\n?/g, '\n'),
  };
}

const sameParty = (a, b) => nameKey(a.actor) === nameKey(b.actor) && !!a.counterparty && nameKey(a.counterparty) === nameKey(b.counterparty);
const sameEvent = (a, b) => a.start === b.start && a.end === b.end;
const covers = (a, b) => a.start && b.start && a.start <= b.start && b.end <= a.end;
const stamp = (a) => `${a.date} ${a.time} ${a.id}`;

/**
 * 標記重複計算。每筆得到 status：
 *   counted    計入合計
 *   superseded 不計入；supersededBy 指向取代它的公告，reason 說明證據
 *   review     可能重複但證據不足：仍計入，並標出要對哪一筆原文
 *
 * 只有五種情況會排除：
 *   1. 更正公告，且買方、賣方、事實發生日都相同
 *   2. 滾動累計：起日相同、訖日往後延、金額沒有變小
 *   3. 後一則原文寫明「含前次已公告」，且期間涵蓋前一則
 *   4. 後一則在「前已就同一件事件發布重大訊息日期」欄填了前一則的日期
 *   5. 母、子公司各自為同一筆交易發公告（買方、賣方、日期、金額全同）
 *
 * 「期間被涵蓋」本身不是證據：處理準則規定累計時，已公告部分免再計入，
 * 所以被涵蓋的那筆很可能是另一筆真的交易。
 */
export function markDuplicates(list) {
  const out = list.map((a) => ({ ...a, status: 'counted', reason: '', supersededBy: null, reviewWith: null }))
    .sort((a, b) => stamp(a).localeCompare(stamp(b)));
  const drop = (old, by, reason) => Object.assign(old, { status: 'superseded', supersededBy: by.id, reviewWith: null, reason });
  const doubt = (x, other, reason) => { if (x.status === 'counted') Object.assign(x, { status: 'review', reviewWith: other.id, reason }); };

  for (let i = 0; i < out.length; i++) {
    const now = out[i];
    if (now.kind !== 'equip') continue;
    for (let j = i - 1; j >= 0; j--) {
      const old = out[j];
      if (old.kind !== 'equip' || old.status === 'superseded') continue;
      const sameFiler = old.code === now.code;
      if (!sameParty(now, old)) {
        if (sameFiler && now.correction && nameKey(now.actor) === nameKey(old.actor) && sameEvent(now, old)) doubt(now, old, '標題寫更正，但交易相對人與前一則不同');
        continue;
      }
      const sameMoney = now.amount != null && now.amount === old.amount && now.currency === old.currency;
      if (!sameFiler) {
        if (sameEvent(now, old) && sameMoney) drop(old, now, '母、子公司就同一筆交易各自公告');
        continue;
      }
      if (now.correction && sameEvent(now, old)) { drop(old, now, '後續有更正公告'); break; }
      if (now.excludesPrior) continue;
      const comparable = now.amount != null && old.amount != null && now.currency === old.currency;
      const grew = comparable && now.amount >= old.amount;
      if (now.priorDates.includes(old.date) && now.date !== old.date) {
        if (grew) drop(old, now, '後一則填報為同一事件，並列出前一則的公告日期');
        else doubt(now, old, '填報為同一事件，但金額比前一則小或無法比較');
        continue;
      }
      if (now.includesPrior && covers(now, old) && grew) { drop(old, now, '後一則寫明已含前次公告金額'); continue; }
      if (now.range && old.range && now.start === old.start && now.end > old.end) {
        if (grew) drop(old, now, '滾動累計：起日相同、期間延長、金額累加');
        else doubt(now, old, comparable ? '起日相同但累計金額變小，無法判斷是否重複' : '起日相同但金額無法比較');
        continue;
      }
      if (sameEvent(now, old) && sameMoney) { doubt(now, old, '賣方、日期、金額都相同，可能是重複公告，也可能是兩張訂單'); continue; }
      if (now.cumulative && covers(now, old)) doubt(now, old, '累計期間涵蓋前一則；依規定已公告部分免再計入，通常是另一筆交易');
    }
  }
  return out;
}

/** 依幣別合計。review 計入，但另外列出件數與金額。 */
export function totals(list) {
  const by = {};
  for (const a of list) {
    if (a.status === 'superseded') continue;
    if (a.amount == null) { (by['?'] ??= { sum: 0, n: 0, review: 0, reviewN: 0 }).n++; continue; }
    const t = (by[a.currency] ??= { sum: 0, n: 0, review: 0, reviewN: 0 });
    t.sum += a.amount; t.n++;
    if (a.status === 'review') { t.review += a.amount; t.reviewN++; }
  }
  return by;
}
