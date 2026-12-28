// 貸款風險訊號與健檢分數：整理公開紀錄、計算比率、依固定標準扣分；不判斷能否放款。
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
  const add = (key, level, title, detail, src, date = '') => out.push({ key, level, title, detail, src, date });

  if (dissolved) add('dissolved', 'alert', '公司已核准解散', '出現在經濟部解散登記清冊', 'registry', dissolved);
  if (registry?.status && !/^核准設立|^核准登記/.test(registry.status)) add('registry', 'alert', `公司登記狀態：${registry.status}`, '不是「核准設立」', 'gcis', registry.at);
  if (tax?.status === 1) add('taxSuspended', 'alert', tax.suspended > today ? '已申請停業，日期未到' : '稅籍停業中', '出現在財政部停業名單', 'tax', tax.suspended);
  if (tax?.status === 2) add('taxClosed', 'alert', '稅籍非營業中', '出現在財政部「停業以外之非營業中」名單，可能已註銷、廢止或他遷不明', 'tax');
  if (/復業/.test(registry?.case ?? '')) add('resumed', 'watch', '曾經停業後復業', '公司登記註記為「復業」', 'gcis', registry.at);
  // 公司登記仍是核准設立，只是過去停業過；列留意，不和「現在停業」混在一起。
  if (registry?.suspended) add('resumed', 'watch', '過去曾申請停業', '經濟部登記留有停業核准日期', 'gcis', isoDate(registry.suspended));
  for (const t of trading) add('trading', 'alert', t.title, t.detail ?? '', 'trading', t.date);

  if (f) {
    const r = ratios(f), q = `${f.year} 年第 ${f.quarter} 季`;
    if (f.equity != null && f.equity < 0) add('negativeEquity', 'alert', '淨值為負', `權益總額 ${f.equity.toLocaleString('en-US')} 千元`, 'finance', q);
    else if (r.equityToCapital != null && r.equityToCapital < 0.5) add('halfEquity', 'alert', '淨值低於股本的一半', `淨值約為股本的 ${pct(r.equityToCapital)}`, 'finance', q);
    if (r.debt != null && r.debt > LIMITS.debtRatio) add('debt', 'watch', `負債比高於 ${LIMITS.debtRatio * 100}%`, `負債占資產 ${pct(r.debt)}`, 'finance', q);
    if (r.current != null && r.current < LIMITS.currentRatio) add('current', 'watch', '流動資產少於流動負債', `流動比率 ${pct(r.current)}`, 'finance', q);
    if (f.net != null && f.net < 0) add('netLoss', 'watch', '累計稅後淨損', `${f.net.toLocaleString('en-US')} 千元`, 'finance', q);
    if (f.operating != null && f.operating < 0) add('opLoss', 'watch', '本業虧損', `營業損失 ${Math.abs(f.operating).toLocaleString('en-US')} 千元`, 'finance', q);
  }
  if (pledge && pledge.pct >= LIMITS.pledge) add('pledge', 'watch', `董監事持股設質達 ${pledge.pct}%`, '設質比例高時，股價下跌可能引發追繳或斷頭', 'pledge', pledge.date);
  if (control) add('control', 'watch', '經營權曾異動', control.detail, 'control', control.date);

  for (const a of announcements.filter((x) => x.risk)) {
    add(`mops-${a.risk}`, ['bounced', 'insolvency', 'default', 'seizure', 'accounts'].includes(a.risk) ? 'alert' : 'watch', RISK_LABEL[a.risk], a.subject, 'mops', a.date);
  }
  // late: [日期, 滯納金額]，新到舊。
  const recent = late.filter(([d]) => d >= monthsAgo(today, 12));
  // 勞保局約每兩個月公布一批，一批可能有好幾筆，所以數批次而不是筆數。
  const batches = new Set(recent.map(([d]) => d)).size;
  if (batches) add(batches >= LIMITS.lateBatches ? 'lateMany' : 'lateSome', batches >= LIMITS.lateBatches ? 'alert' : 'watch', `近 12 個月有 ${batches} 批公布列名未按時繳納勞工退休金`, `滯納金共 ${recent.reduce((s, [, n]) => s + (n ?? 0), 0).toLocaleString('en-US')} 元，以公司名稱比對。遲繳可能反映資金吃緊，也可能只是作業疏漏`, 'labor', recent[0][0]);
  const sfb = penalties.filter((p) => p.group === 'sfb');
  if (sfb.length) add('sfb', 'watch', `證券法令或資訊申報裁罰 ${sfb.length} 筆`, sfb[0].fact, 'sfb', sfb[0].date);
  // 警示在前；同一級內新的在前，沒有日期的在後。
  return out.sort((a, b) => (a.level === b.level ? 0 : a.level === 'alert' ? -1 : 1) || (/^\d{4}-/.test(b.date) - /^\d{4}-/.test(a.date)) || (/^\d{4}-/.test(a.date) ? b.date.localeCompare(a.date) : 0));
}

/**
 * 扣分標準：滿分 100，每種情況扣一次。這是本站設定的，沒有用實際違約資料驗證過。
 * 同一組只扣最重的一項，避免同一件事被扣好幾次（例如解散與稅籍註銷）。
 */
export const POINTS = {
  dissolved: ['存續', 100, '已核准解散'], taxClosed: ['存續', 60, '稅籍非營業中'], registry: ['存續', 60, '公司登記狀態異常'], taxSuspended: ['存續', 40, '列在稅籍停業名單'], resumed: ['存續', 5, '過去曾停業'],
  negativeEquity: ['淨值', 40, '淨值為負'], halfEquity: ['淨值', 25, '淨值低於股本一半'],
  debt: ['負債', 10, '負債比高於 70%'], current: ['流動', 10, '流動資產少於流動負債'],
  netLoss: ['獲利', 10, '累計稅後淨損'], opLoss: ['獲利', 5, '本業虧損'],
  trading: ['交易', 30, '變更交易、管理股票或停止買賣'], pledge: ['設質', 10, '董監設質達 50%'], control: ['經營權', 5, '經營權曾異動'],
  'mops-bounced': ['信用', 50, '公告退票或拒絕往來'], 'mops-insolvency': ['信用', 50, '公告重整、破產或解散'], 'mops-default': ['信用', 40, '公告違約或債務協商'], 'mops-seizure': ['信用', 30, '公告假扣押或強制執行'], 'mops-accounts': ['信用', 30, '公告財報或繼續經營疑慮'],
  'mops-halt': ['營運', 15, '公告停工、停產或停止買賣'], 'mops-loss': ['營運', 15, '公告減資彌補虧損或虧損達股本一半'], 'mops-support': ['營運', 0, '公告背書保證或資金貸與'], 'mops-auditor': ['營運', 5, '公告更換會計師'],
  lateMany: ['勞退', 20, '近 12 個月 4 批以上勞退滯納'], lateSome: ['勞退', 5, '近 12 個月曾有勞退滯納'],
  sfb: ['證券', 5, '證券法令或資訊申報裁罰'], finesMany: ['裁罰', 10, '近 12 個月勞動或環保裁罰 5 筆以上'], finesSome: ['裁罰', 3, '近 12 個月有勞動或環保裁罰'],
};
export const COVER = ['稅籍', '勞動裁罰與勞退', '公司登記', '財務報表', '重大訊息與交易狀態'];

/** 健檢分數。cover 是這個分數實際用到的資料類別；沒有財報的公司分數高，不代表財務健全。 */
export function healthScore(signals, { tax, registry, finance, code, penalties = [], today = twDate() }) {
  const n = penalties.filter((p) => p.group !== 'sfb' && p.date >= monthsAgo(today, 12)).length;
  const keys = [...signals.map((s) => s.key), ...(n ? [n >= 5 ? 'finesMany' : 'finesSome'] : [])];
  const worst = new Map();
  for (const k of keys) { const [g, pts] = POINTS[k]; if (pts && !(worst.get(g)?.points >= pts)) worst.set(g, { key: k, points: pts, title: POINTS[k][2] }); }
  const items = [...worst.values()].sort((a, b) => b.points - a.points);
  const has = [!!tax, true, !!registry?.status, !!finance, !!code];
  return { score: Math.max(0, 100 - items.reduce((s, x) => s + x.points, 0)), items, cover: COVER.filter((_, i) => has[i]), missing: COVER.filter((_, i) => !has[i]) };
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
