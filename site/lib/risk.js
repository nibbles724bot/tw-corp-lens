// 貸款風險訊號：只整理公開紀錄與計算比率，不評分、不判斷能否放款。
import { RISK_LABEL } from './announce.js';
import { monthsAgo } from './search.js';
import { isoDate, twDate } from './normalize.js';

/** 檢視門檻。這是本站設定的提醒線，不是法規或銀行標準；畫面會一併列出。 */
export const LIMITS = { debtRatio: 0.7, currentRatio: 1, pledge: 50, lateBatches: 4 };

/** 稅籍組織別。存代號可以少約 25 MB；不在表內的保留原字。 */
export const ORGS = ['有限公司', '股份有限公司', '本國公司設立之分公司', '外國公司在台之分公司', '外國公司在台之辦事處', '無限公司', '兩合公司'];
export const TAX_STATUS = ['營業中', '停業中', '非營業中'];

/** 狀態的完整說法。停業名單含「已核准、日期還沒到」的公司，不能說成停業中。 */
export const taxText = (t, today = twDate()) => (t.status === 1 && t.suspended ? (t.suspended > today ? `目前營業中，已申請 ${t.suspended} 起停業` : `停業中（${t.suspended} 起）`) : TAX_STATUS[t.status]);

/** 稅籍紀錄陣列 → 物件。status：0 營業中、1 停業、2 非營業中。 */
export const taxInfo = (t) => (t ? { name: t[0], address: t[1], capital: t[2], since: t[3], org: ORGS[t[4]] ?? t[4], industry: t[5], status: t[6], suspended: t[7] ?? '', parent: t[8] ?? '' } : null);

/** 金額單位為千元。缺欄位時對應比率為 null，不補值。 */
export function ratios(f) {
  if (!f) return null;
  const div = (a, b) => (a != null && b ? a / b : null);
  return { debt: div(f.liabilities, f.assets), current: div(f.currentAssets, f.currentLiabilities), equityToCapital: f.capital > 0 ? div(f.equity, f.capital) : null, margin: f.revenue > 0 ? div(f.net, f.revenue) : null };
}
const pct = (x) => `${(x * 100).toFixed(1)}%`;

/** 回傳 [{level:'alert'|'watch', title, detail, date, src}]，alert 在前。 */
export function riskSignals({ tax, finance: f, pledge, registry, dissolved, trading = [], control, announcements = [], penalties = [], late = [], today = twDate() }) {
  const out = [];
  const add = (level, title, detail, src, date = '') => out.push({ level, title, detail, src, date });

  if (dissolved) add('alert', '公司已核准解散', '出現在經濟部解散登記清冊', 'registry', dissolved);
  if (registry?.status && !/^核准設立|^核准登記/.test(registry.status)) add('alert', `公司登記狀態：${registry.status}`, '不是「核准設立」', 'gcis', registry.at);
  if (tax?.status === 1) add('alert', tax.suspended > today ? '已申請停業，日期未到' : '稅籍停業中', '出現在財政部停業名單', 'tax', tax.suspended);
  if (tax?.status === 2) add('alert', '稅籍非營業中', '出現在財政部「停業以外之非營業中」名單，可能已註銷、廢止或他遷不明', 'tax');
  if (/復業/.test(registry?.case ?? '')) add('watch', '曾經停業後復業', '公司登記註記為「復業」', 'gcis', registry.at);
  // 公司登記仍是核准設立，只是過去停業過；列留意，不和「現在停業」混在一起。
  if (registry?.suspended) add('watch', '過去曾申請停業', '經濟部登記留有停業核准日期', 'gcis', isoDate(registry.suspended));
  for (const t of trading) add('alert', t.title, t.detail ?? '', 'trading', t.date);

  if (f) {
    const r = ratios(f), q = `${f.year} 年第 ${f.quarter} 季`;
    if (f.equity != null && f.equity < 0) add('alert', '淨值為負', `權益總額 ${f.equity.toLocaleString('en-US')} 千元`, 'finance', q);
    else if (r.equityToCapital != null && r.equityToCapital < 0.5) add('alert', '淨值低於股本的一半', `淨值約為股本的 ${pct(r.equityToCapital)}`, 'finance', q);
    if (r.debt != null && r.debt > LIMITS.debtRatio) add('watch', `負債比高於 ${LIMITS.debtRatio * 100}%`, `負債占資產 ${pct(r.debt)}`, 'finance', q);
    if (r.current != null && r.current < LIMITS.currentRatio) add('watch', '流動資產少於流動負債', `流動比率 ${pct(r.current)}`, 'finance', q);
    if (f.net != null && f.net < 0) add('watch', '累計稅後淨損', `${f.net.toLocaleString('en-US')} 千元`, 'finance', q);
    if (f.operating != null && f.operating < 0) add('watch', '本業虧損', `營業損失 ${Math.abs(f.operating).toLocaleString('en-US')} 千元`, 'finance', q);
  }
  if (pledge && pledge.pct >= LIMITS.pledge) add('watch', `董監事持股設質達 ${pledge.pct}%`, '設質比例高時，股價下跌可能引發追繳或斷頭', 'pledge', pledge.date);
  if (control) add('watch', '經營權曾異動', control.detail, 'control', control.date);

  for (const a of announcements.filter((x) => x.risk)) {
    add(['bounced', 'insolvency', 'default', 'seizure', 'accounts'].includes(a.risk) ? 'alert' : 'watch', RISK_LABEL[a.risk], a.subject, 'mops', a.date);
  }
  // late: [日期, 滯納金額]，新到舊。
  const recent = late.filter(([d]) => d >= monthsAgo(today, 12));
  // 勞保局約每兩個月公布一批，一批可能有好幾筆，所以數批次而不是筆數。
  const batches = new Set(recent.map(([d]) => d)).size;
  if (batches) add(batches >= LIMITS.lateBatches ? 'alert' : 'watch', `近 12 個月有 ${batches} 批公布列名未按時繳納勞工退休金`, `滯納金共 ${recent.reduce((s, [, n]) => s + (n ?? 0), 0).toLocaleString('en-US')} 元，以公司名稱比對。遲繳可能反映資金吃緊，也可能只是作業疏漏`, 'labor', recent[0][0]);
  const sfb = penalties.filter((p) => p.group === 'sfb');
  if (sfb.length) add('watch', `證券法令或資訊申報裁罰 ${sfb.length} 筆`, sfb[0].fact, 'sfb', sfb[0].date);
  // 警示在前；同一級內新的在前，沒有日期的在後。
  return out.sort((a, b) => (a.level === b.level ? 0 : a.level === 'alert' ? -1 : 1) || (/^\d{4}-/.test(b.date) - /^\d{4}-/.test(a.date)) || (/^\d{4}-/.test(a.date) ? b.date.localeCompare(a.date) : 0));
}

/** 目前無法自動取得，必須由授信人員自行查詢的項目。 */
export const MANUAL_CHECKS = [
  { name: '公司登記現況與變更紀錄', why: '看是否曾停業或復業、負責人與資本額何時變更、董監事名單。未上市櫃公司這些資料無法整批取得。', url: 'https://findbiz.nat.gov.tw/' },
  { name: '動產擔保（設備抵押、附條件買賣）', why: '開放清冊不含債務人名稱，無法對到公司。機器設備是否已設定抵押，要用統編逐家查。', url: 'https://ppstrq.nat.gov.tw/' },
  { name: '法院判決', why: '查清償債務、給付票款、本票裁定等案件。', url: 'https://judgment.judicial.gov.tw/' },
  { name: '退票與拒絕往來戶', why: '票據信用資料須向票據交換所申請查詢。', url: 'https://www.twnch.org.tw/' },
  { name: '銀行授信餘額與還款紀錄', why: '聯徵中心資料須取得當事人同意。', url: 'https://www.jcic.org.tw/' },
  { name: '欠稅', why: '欠稅資料依法保密，可請借款人提供無違章欠稅證明。', url: 'https://www.etax.nat.gov.tw/' },
  { name: '政府採購拒絕往來廠商', why: '來源的開放資料下載目前故障，請到政府電子採購網查。', url: 'https://web.pcc.gov.tw/' },
  { name: '不動產抵押', why: '需以地號或建號申請土地、建物登記謄本。', url: 'https://ep.land.nat.gov.tw/' },
];
