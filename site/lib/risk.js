// 風險訊號與健檢分數：整理公開紀錄、計算比率、依固定標準扣分；不下好壞結論。
import { RISK_LABEL } from './announce.js';
import { monthsAgo } from './search.js';
import { isoDate, twDate } from './normalize.js';

/** 檢視門檻。這是本站設定的提醒線，不是法規或銀行標準；畫面會一併列出。 */
export const LIMITS = { debtRatio: 0.7, currentRatio: 1, pledge: 50, lateBatches: 4, youngYears: 1, newYears: 3, capSurge: 3, revDrop: 0.3 };
/** 登記變更的種類，可以同時發生好幾種。 */
export const EV = { rep: 1, zone: 2, addr: 4, up: 8, down: 16, start: 32, name: 64, org: 128 };
/** 經濟部登記狀態是否正常。「核准設立，但已命令解散」不算。 */
export const regOk = (s) => /^核准(設立|登記|認許|報備)$/.test(s);
/** 公司登記全檔的紀錄陣列 → 物件。 */
export const regInfo = (r) => (r ? { status: r[0], capital: r[1], paid: r[2], since: r[3] } : null);

/** 稅籍組織別。存代號可以少約 25 MB；不在表內的保留原字。 */
export const ORGS = ['有限公司', '股份有限公司', '本國公司設立之分公司', '外國公司在台之分公司', '外國公司在台之辦事處', '無限公司', '兩合公司'];
export const TAX_STATUS = ['營業中', '停業中', '非營業中'];

/** 狀態的完整說法。停業名單含「已核准、日期還沒到」的公司，不能說成停業中。 */
export const taxText = (t, today = twDate()) => (!t ? '' : t.status === 1 && t.suspended ? (t.suspended > today ? `目前營業中，已申請 ${t.suspended} 起停業` : `停業中（${t.suspended} 起）`) : TAX_STATUS[t.status]);

/** 稅籍紀錄陣列 → 物件。status：0 營業中、1 停業、2 非營業中。 */
export const taxInfo = (t) => (t ? { name: t[0], address: t[1], capital: t[2], since: t[3], org: ORGS[t[4]] ?? t[4], industry: t[5], status: t[6], suspended: t[7] ?? '', parent: t[8] ?? '', noInvoice: !!t[9] } : null);

/** 金額單位為千元。缺欄位時對應比率為 null，不補值。 */
export function ratios(f) {
  if (!f) return null;
  const div = (a, b) => (a != null && b ? a / b : null);
  return { debt: div(f.liabilities, f.assets), current: div(f.currentAssets, f.currentLiabilities), equityToCapital: f.capital > 0 ? div(f.equity, f.capital) : null, margin: f.revenue > 0 ? div(f.net, f.revenue) : null, gross: f.revenue > 0 ? div(f.gross, f.revenue) : null, operating: f.revenue > 0 ? div(f.operating, f.revenue) : null };
}
const wan = (n) => (n >= 1e8 ? `${+(n / 1e8).toFixed(2)} 億元` : n >= 1e4 ? `${(+(n / 1e4).toFixed(1)).toLocaleString('en-US')} 萬元` : `${n.toLocaleString('en-US')} 元`);
const pct = (x) => `${(x * 100).toFixed(1)}%`;

/** 還在生產的工廠；名錄裡少數是被機關勒令停工的。部分停工仍算在生產。 */
export const running = (l) => l.filter((x) => !/^勒令停工/.test(x.st ?? ''));

/** 回傳 [{level:'alert'|'watch', title, detail, date, src}]，alert 在前。 */
export function riskSignals({ factories = [], biz = {}, code, tax, finance: f, rev, pledge, registry, dissolved, trading = [], control, announcements = [], penalties = [], late = [], today = twDate() }) {
  registry ??= regInfo(biz.reg);
  const out = [];
  const add = (key, level, title, detail, src, date = '') => out.push({ key, level, title, detail, src, date });

  if (dissolved) add('dissolved', 'alert', '公司已核准解散', '出現在經濟部解散登記清冊', 'history', dissolved);
  if (registry?.status && !regOk(registry.status)) add('registry', 'alert', `公司登記狀態：${registry.status}`, tax?.status === 0 ? '稅籍還在營業中，公司登記卻已不是「核准設立」' : '不是「核准設立」', registry.at ? 'gcis' : 'reg', registry.at);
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
  const rv = rev ?? biz.rev, dv = rv?.cumLy > 0 && rv.cum != null ? rv.cum / rv.cumLy - 1 : null;
  if (dv != null && dv < -LIMITS.revDrop) add('revDown', 'watch', '今年營收比去年同期明顯減少', `累計到 ${+rv.ym.slice(5)} 月，比去年同期少 ${pct(-dv)}。有些行業本來就起伏大，可以問對方原因`, 'revenue', rv.ym);
  // ── 未上市櫃公司也有的資料
  const y1 = monthsAgo(today, 12), y3 = monthsAgo(today, 36), since = registry?.since || tax?.since;
  if (!code && since && !tax?.status && !dissolved) {
    if (since >= monthsAgo(today, 12 * LIMITS.youngYears)) add('young', 'watch', `設立未滿 ${LIMITS.youngYears} 年`, '成立時間太短，還沒有一整年的報稅資料可以看', 'tax', since);
    else if (since >= monthsAgo(today, 12 * LIMITS.newYears)) add('newish', 'watch', `設立未滿 ${LIMITS.newYears} 年`, '成立不久，過去的紀錄比較少', 'tax', since);
  }
  const ev = biz.ev ?? [], y = ev.filter((e) => e[0] >= y1), rep = y.filter((e) => e[1] & EV.rep), moved = y.filter((e) => e[1] & EV.zone);
  if (!code && rep.length) {
    if (moved.length) add('repMove', 'watch', '近 12 個月換了代表人，也搬到別的行政區', '人和地點都換了，實際經營的可能已經是另一批人。可以請對方說明現在由誰經營', 'history', rep[0][0]);
    else if (rep.length > 1) add('repMany', 'watch', `近 12 個月換了 ${rep.length} 次代表人`, '短時間換好幾次比較少見。可以問對方更換的原因，以及現在由誰經營', 'history', rep[0][0]);
    else add('repOnce', 'watch', '近 12 個月換過代表人', '可能是接班，也可能是公司轉手，可以問對方原因', 'history', rep[0][0]);
  }
  const down = !code && ev.find((e) => e[0] >= y3 && e[1] & EV.down);
  if (down) add('capDown', 'watch', '近 3 年曾減資', `從 ${wan(down[2])}減少到 ${wan(down[3])}。可能是把錢退還股東，也可能是用來彌補虧損，可以問對方原因`, 'history', down[0]);
  const up = !code && y.find((e) => e[1] & EV.up && e[3] >= e[2] * LIMITS.capSurge);
  if (up) add('capUp', 'watch', `近 12 個月資本額增為 ${+(up[3] / up[2]).toFixed(1)} 倍`, `從 ${wan(up[2])}增加到 ${wan(up[3])}。可能真的在擴大營運，也可能只是讓公司看起來比較有規模。可以請對方提供股款存入的證明`, 'history', up[0]);
  if (tax?.noInvoice && !tax.status) add('noInvoice', 'watch', '免用統一發票', '多半是每月營業額很小的營業人，請用存摺或報稅資料核對營收', 'tax');
  if (biz.nhi) add('nhi', 'watch', '健保投保單位已停歇業', `${biz.nhiAs ? `名單上寫的是「${biz.nhiAs}」，統編相同，可能是改名前的名稱或缺字。這個投保單位已註銷` : '同名的投保單位已註銷'}，名單裡也沒有看到重新成立。可能已沒有員工，也可能併入其他投保單位`, 'nhi', biz.nhi);
  for (const b of (biz.bad ?? []).slice(0, 1)) if (b[1] >= today) add('pccBad', 'alert', '政府採購停權中（拒絕往來廠商）', `${b[2]}。${b[3]}刊登，停權到 ${b[1]}。這不是票據的拒絕往來戶`, 'pccbad', b[0]);
  const halt = factories.filter((x) => x.st);
  if (halt.length) add('halt', 'watch', `有 ${halt.length} 座工廠被要求停工`, `${halt[0].name}：${halt[0].st.replace('-', '，')}`, 'factory');
  const hurt = (biz.osha ?? []).filter((o) => o[0] >= y3);
  if (hurt.length) add('osha', 'watch', `近 3 年有 ${hurt.length} 件重大職業災害`, `${hurt[0][1]}，罹災 ${hurt[0][2]} 人。可能衍生賠償、停工或罰鍰`, 'osha', hurt[0][0]);

  if (pledge && pledge.pct >= LIMITS.pledge) add('pledge', 'watch', `董監事持股設質達 ${pledge.pct}%`, '設質比例高時，股價下跌可能引發追繳或斷頭', 'pledge', pledge.date);
  if (control) add('control', 'watch', '經營權曾異動', control.detail, 'control', control.date);

  for (const a of announcements.filter((x) => x.risk)) {
    add(`mops-${a.risk}`, ['bounced', 'insolvency', 'default', 'seizure', 'accounts'].includes(a.risk) ? 'alert' : 'watch', RISK_LABEL[a.risk], a.subject, 'mops', a.date);
  }
  // 被追討借款或票據。上市櫃公司看財報與重大訊息。
  const owe = code ? [] : (biz.owe ?? []).filter((x) => x[1] === 0 && x[0] >= y1);
  if (owe.length) add(owe.length > 1 ? 'debtMany' : 'debtOnce', 'alert', `近 12 個月有 ${owe.length} 件被追討借款或票據的案件`, '包含支付命令、本票裁定、清償借款與假扣押。可能只是有爭議，也可能是付不出錢，請對方說明是否已經還清', 'court', owe[0][0]);
  for (const [k, key, t] of [[1, 'debtTrade', '貨款、工程款或租金'], [2, 'debtWage', '員工薪資或資遣費'], [3, 'debtRoom', '']]) {
    const l = code ? [] : (biz.owe ?? []).filter((x) => x[1] === k && x[0] >= y1);
    if (l.length) add(key, 'watch', k === 3 ? `近 12 個月有 ${l.length} 件被要求搬遷還房子的案件` : `近 12 個月有 ${l.length} 件被追討${t}的案件`, k === 3 ? '常見原因是欠房租或租約到期不搬，可以問對方原因' : '可能是付款糾紛，也可能是付不出錢，可以問對方原因', 'court', l[0][0]);
  }
  if (!code && biz.kin) add('kinPay', 'watch', '同一位代表人的其他公司付款有問題', `${biz.kin.slice(0, 3).map((x) => x[1]).join('、')}${biz.kin.length > 3 ? '等' : ''}，代表人同名、登記在同一個門牌，近 12 個月被追討借款票據或多次遲繳員工退休金`, 'court');
  // late: [日期, 滯納金額]，新到舊。
  const recent = late.filter(([d]) => d >= monthsAgo(today, 12));
  // 勞保局約每兩個月公布一批，一批可能有好幾筆，所以數批次而不是筆數。
  const batches = new Set(recent.map(([d]) => d)).size;
  if (batches) add(batches >= LIMITS.lateBatches ? 'lateMany' : batches > 1 ? 'lateFew' : 'lateSome', batches >= LIMITS.lateBatches ? 'alert' : 'watch', `近 12 個月有 ${batches} 批公布列名未按時繳納勞工退休金`, `滯納金共 ${recent.reduce((s, [, n]) => s + (n ?? 0), 0).toLocaleString('en-US')} 元，以公司名稱比對。遲繳可能反映資金吃緊，也可能只是作業疏漏`, 'labor', recent[0][0]);
  const sfb = penalties.filter((p) => p.group === 'sfb');
  if (sfb.length) add('sfb', 'watch', `證券法令或資訊申報裁罰 ${sfb.length} 筆`, sfb[0].fact, 'sfb', sfb[0].date);
  // 警示在前；同一級內新的在前，沒有日期的在後。
  return out.sort((a, b) => (a.level === b.level ? 0 : a.level === 'alert' ? -1 : 1) || (/^\d{4}-/.test(b.date) - /^\d{4}-/.test(a.date)) || (/^\d{4}-/.test(a.date) ? b.date.localeCompare(a.date) : 0));
}

/**
 * 近兩年的重大變動有兩種以上時，放在一起提醒。單看每一件都很常見，所以只提醒、不扣分。
 * 回傳 [[日期, 說明]]（舊到新）；不到兩種就回傳空陣列。
 */
export function bigChanges(ev = [], today = twDate()) {
  const out = [], kinds = new Set();
  for (const [d, k, a, b] of ev) {
    if (d < monthsAgo(today, 24) || k & EV.start) continue;
    const t = [k & EV.rep && '換代表人', k & EV.zone && '搬到別區', k & EV.up && b >= a * LIMITS.capSurge && `資本額增為 ${+(b / a).toFixed(1)} 倍`, k & EV.down && '減資', k & EV.name && '改名'].filter(Boolean);
    if (t.length) out.unshift([d, t.join('，')]);
    for (const x of t) kinds.add(x.slice(0, 4));
  }
  return kinds.size > 1 ? out : [];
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
  debtMany: ['欠款', 35, '近 12 個月 2 件以上被追討借款或票據（未上市櫃）'], debtOnce: ['欠款', 25, '近 12 個月 1 件被追討借款或票據（未上市櫃）'], debtRoom: ['欠款', 10, '近 12 個月被要求搬遷還房子（未上市櫃）'], debtTrade: ['欠款', 5, '近 12 個月被追討貨款、工程款或租金（未上市櫃）'], debtWage: ['欠款', 3, '近 12 個月被追討員工薪資或資遣費（未上市櫃）'],
  kinPay: ['關係企業', 10, '同代表人、同門牌的公司近 12 個月被追討借款票據，或勞退滯納 2 批以上（未上市櫃）'],
  lateMany: ['勞退', 15, '近 12 個月 4 批以上勞退滯納'], lateFew: ['勞退', 10, '近 12 個月 2 到 3 批勞退滯納'], lateSome: ['勞退', 5, '近 12 個月 1 批勞退滯納'],
  young: ['年資', 0, '設立未滿 1 年'], newish: ['年資', 0, '設立未滿 3 年'],
  repMove: ['經營者', 3, '近 12 個月換代表人又搬遷'], repMany: ['經營者', 5, '近 12 個月換代表人 2 次以上'], repOnce: ['經營者', 0, '近 12 個月換過代表人'],
  capUp: ['資本', 0, '近 12 個月資本額增為 3 倍以上'], capDown: ['資本', 0, '近 3 年曾減資'], noInvoice: ['營收', 0, '免用統一發票'], revDown: ['營收', 0, '今年累計營收比去年同期少 30% 以上'], nhi: ['員工', 0, '健保投保單位停歇業'], pccBad: ['採購', 20, '政府採購停權中'], 
  // 守法紀錄：和財務好壞沒有直接關係，只列出，不扣分。
  halt: ['守法', 0, '工廠被勒令停工'], osha: ['守法', 0, '近 3 年重大職業災害'], sfb: ['守法', 0, '證券法令或資訊申報裁罰'],
};
/**
 * 回頭驗證：2024 年底前就設立的 75.9 萬家公司，2024 年有這種情況的，2025 年到 2026 年 12 月有多少 %「解散或停業」與「解散、停業或又被追討借款票據」。
 * 用 2026-12-30 的資料算的，不會自動更新。和全體差不多的情況不扣分。
 */
export const CHECKED = { all: [14, 15], debtMany: [43, 75], debtOnce: [30, 49], lateMany: [19, 35], lateFew: [18, 29], debtRoom: [23, 32], kinPay: [22, 31], repMany: [16, 22], debtTrade: [12, 21], lateSome: [14, 19], repMove: [15, 18], debtWage: [12, 18], newish: [15, 16], young: [15, 15], capDown: [12, 13], repOnce: [11, 13], capUp: [5, 7] };
/** 守法類訊號，畫面上另外列。 */
export const isLaw = (key) => POINTS[key]?.[0] === '守法';
/** 分數會用到的資料類別。上市櫃公司不看判決，重大訊息只有上市櫃公司才有，未上市櫃公司不算缺。 */
export const COVER = ['稅籍', '勞工退休金滯納', '公司登記狀態', '登記變更紀錄', '法院判決', '財務報表', '重大訊息與交易狀態'];
export const coverOf = (code) => (code ? COVER.filter((x) => x !== '法院判決') : COVER.slice(0, -1));

/** 健檢分數。cover 是這個分數實際用到的資料類別；沒有財報的公司分數高，不代表財務健全。 */
/** 有總公司的分公司：裁罰、判決、登記狀態都在總公司，單獨評分沒有意義。外國公司的在台分公司沒有總公司頁，照常評分。 */
export const isBranch = (tax) => !!tax?.parent && /分公司|辦事處/.test(tax.org);
export function healthScore(signals, { biz, history, ban, tax, registry, finance, code, penalties = [], today = twDate() }) {
  const fines = penalties.filter((p) => !p.void && p.group !== 'sfb' && p.date >= monthsAgo(today, 12)).length; // 只回報筆數，不扣分
  if (isBranch(tax)) return { score: 100, items: [], fines, total: 0, cover: [], missing: [], branch: true };
  const worst = new Map();
  for (const { key: k } of signals) { const [g, pts] = POINTS[k]; if (pts && !(worst.get(g)?.points >= pts)) worst.set(g, { key: k, points: pts, title: POINTS[k][2] }); }
  const items = [...worst.values()].sort((a, b) => b.points - a.points);
  const has = [!!tax, true, !!(registry?.status || biz?.reg?.[0]), !!(history && ban), ...(code ? [] : [!!(history && ban)]), !!finance, !!code], all = coverOf(code);
  return { score: Math.max(0, 100 - items.reduce((s, x) => s + x.points, 0)), items, fines, total: all.length, cover: all.filter((_, i) => has[i]), missing: all.filter((_, i) => !has[i]) };
}

/** 未上市櫃公司沒有公開財報，可請對方提供的文件。 */
export const ASK_FOR = [
  { key: 'tax', name: '近三年財報或 401／403 營業稅申報書', why: '看營收是否真實、有沒有持續下滑' },
  { key: 'bank', name: '近一年公司存摺內頁或往來明細', why: '看現金流與主要往來對象' },
  { key: 'clear', name: '無違章欠稅證明', why: '確認沒有欠稅；一般欠稅依法不公開', url: 'https://www.etax.nat.gov.tw/' },
  { key: 'note', name: '票據信用查覆單', why: '確認公司與負責人沒有退票或拒絕往來', url: 'https://www.twnch.org.tw/' },
  { key: 'debt', name: '聯徵中心信用報告（公司與負責人）', why: '看負債、保證與遲繳紀錄', url: 'https://www.jcic.org.tw/' },
  { key: 'reg', name: '股東名冊與最新變更登記表', why: '確認實際經營者' },
];
/** 可以直接傳給對方的索取訊息。 */
export const askText = (name, ban) => `您好，為了評估往來，麻煩提供${name}${ban ? `（統編 ${ban}）` : ''}的以下資料：\n${ASK_FOR.map((a, i) => `${i + 1}. ${a.name}`).join('\n')}\n謝謝。`;
/** 目前無法自動取得，必須自行查詢的項目。 */
export const MANUAL_CHECKS = [
  { byBan: true, name: '停復業註記與登記原文', why: '商工登記公示資料。沒有當董監事的股東這裡也查不到，請對方提供股東名冊', url: 'https://findbiz.nat.gov.tw/' },
  { byBan: true, name: '動產擔保（設備抵押、附條件買賣）', why: '本站只收台北、新北、台南，其他縣市到這裡查', url: 'https://ppstrq.nat.gov.tw/' },
  { asked: true, name: '退票與拒絕往來戶', why: '向票據交換所申請', url: 'https://www.twnch.org.tw/' },
  { asked: true, name: '聯徵中心信用紀錄', why: '須取得當事人同意', url: 'https://www.jcic.org.tw/' },
  { asked: true, name: '欠稅', why: '一般欠稅不公開；公司欠稅超過 5,000 萬元的，每年 7 月 1 日到 12 月 31 日公告，點進去選國稅局', url: 'https://www.mof.gov.tw/majorTaxRefund/d0fb3bf1cf344458b5ad2bde0b18b1c0' },
  { name: '不動產抵押', why: '用地號或建號申請登記謄本', url: 'https://ep.land.nat.gov.tw/' },
];

/** 司法院裁判書查詢：網址直接帶公司全名。 */
export const courtUrl = (name) => `https://judgment.judicial.gov.tw/LAW_Mobile_FJUD/FJUD/qryresult.aspx?kw=${encodeURIComponent(name)}&judtype=JUDBOOK`;
