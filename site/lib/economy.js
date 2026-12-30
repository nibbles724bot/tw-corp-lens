// 未上市櫃公司的經濟狀況：沒有財報，只能從公開紀錄看「有沒有付不出錢」與「有沒有在營運、擴大」。
import { twDate } from './normalize.js';
import { monthsAgo } from './search.js';
import { EV } from './risk.js';

/** 案由 → 0 借款與票據、1 貨款與工程款、2 員工薪資、3 房東要求搬遷；和欠錢無關的回傳 -1。 */
export function debtKind(title) {
  if (/不存在|訴訟費用|提存|擔保金|停止執行|撤銷|異議|塗銷/.test(title)) return -1;
  if (/支付命令|本票裁定|票款|借款|清償債務|假扣押|拍賣抵押物|准予強制執行|消費款/.test(title)) return 0;
  if (/工資|資遣費|薪資|勞資爭議執行/.test(title)) return 2;
  if (/遷讓|返還房屋/.test(title)) return 3;
  return /貨款|工程款|承攬報酬|服務費|租金|價金|運費/.test(title) ? 1 : -1;
}
export const DEBT = ['借款或票據', '貨款、工程款或租金', '員工薪資或資遣費', '房屋（房東要求搬遷）'];

/**
 * 資金壓力與營運跡象。owe：[[日期, 種類]…]（近 36 個月被求償的案件，新到舊）。
 * 回傳 { level: 2 高 | 1 有 | 0 沒看到, bad: [[鍵, 程度, 標題, 說明]], good: [[鍵, 標題, 說明]] }；程度 2 嚴重、1 留意。
 */
export function economy({ biz = {}, tax, late = [], factories = 0, gone, today = twDate() }) {
  const y1 = monthsAgo(today, 12), y3 = monthsAgo(today, 36), bad = [], good = [], owe = (biz.owe ?? []).filter((x) => x[0] >= y3);
  for (const k of [0, 3, 1, 2]) {
    const l = owe.filter((x) => x[1] === k), n = l.filter((x) => x[0] >= y1).length;
    if (l.length) bad.push([`owe${k}`, k === 0 && n ? 2 : 1, k === 3 ? '被要求搬遷還房子' : `被追討${DEBT[k]}`, n ? `近 12 個月 ${n} 件，近 3 年共 ${l.length} 件` : `近 3 年 ${l.length} 件，近 12 個月沒有`]);
  }
  const b = new Set(late.filter((x) => x[0] >= y1).map((x) => x[0])).size, b3 = new Set(late.filter((x) => x[0] >= y3).map((x) => x[0])).size;
  if (b3) bad.push(['late', b >= 4 ? 2 : 1, '員工退休金遲繳', b ? `近 12 個月 ${b} 批公布列名，近 3 年共 ${b3} 批` : `近 3 年 ${b3} 批公布列名，近 12 個月沒有`]);
  if (biz.kin) bad.push(['kin', 1, '同代表人的其他公司付款有問題', biz.kin]);
  if (gone) bad.push(['gone', 2, '公司已經解散', '']); else if (tax?.status) bad.push(['stop', 2, tax.status === 1 ? '稅籍列在停業名單' : '稅籍非營業中', '']);
  if (biz.nhi && !gone && !tax?.status) bad.push(['nhi', 1, '健保投保單位已停歇業', '可能已經沒有員工，也可能併到其他投保單位']);
  const ev = biz.ev ?? [], up = ev.filter((e) => e[0] >= y3 && e[1] & EV.up);
  if (up.length) good.push(['up', `近 3 年增資 ${up.length} 次`, [up.at(-1)[2], up[0][3]]]);
  if (factories) good.push(['fac', '生產中工廠', factories]);
  if (biz.trade?.[1] || biz.trade?.[2]) good.push(['trade', '有進出口資格', '']);
  if (biz.sub?.length) good.push(['sub', '拿過政府補助', biz.sub.length]);
  if (biz.food?.length) good.push(['food', '登錄的食品場所', biz.foodN ?? biz.food.length]);
  // 近 12 個月的才算「現在」，更早的只算有跡象。減資驗證過和收掉沒有關係，不列在這裡。
  return { level: bad.some((x) => x[1] === 2) ? 2 : bad.length ? 1 : 0, bad: bad.sort((x, y) => y[1] - x[1]), good };
}
/**
 * 代表人同名、門牌也相同的其他公司，近 12 個月被追討借款票據，或退休金遲繳 2 批以上。
 * reps：統編 → [代表人, 日期, 地址鍵]；trouble：統編 → [追討件數, 遲繳批數]。回傳 統編 → [統編…]。
 */
export function troubledKin(reps, trouble) {
  const by = new Map(), out = new Map(), key = (r) => (r?.[0] && r[2] ? `${r[0]}|${r[2]}` : '');
  for (const ban of trouble.keys()) { const k = key(reps.get(ban)); if (k) (by.get(k) ?? by.set(k, []).get(k)).push(ban); }
  for (const [ban, r] of reps) { const l = (by.get(key(r)) ?? []).filter((x) => x !== ban); if (l.length) out.set(ban, l); }
  return out;
}
/** 資金壓力的說法，依 level。 */
export const STRESS = ['沒看到', '有跡象', '偏高'];

/** 資本額分組，用來找規模相近的公司。 */
export const BANDS = [[1e6, '100 萬元以下'], [5e6, '100 萬到 500 萬元'], [3e7, '500 萬到 3,000 萬元'], [Infinity, '超過 3,000 萬元']];
export const bandOf = (cap) => BANDS.findIndex(([max]) => (cap || 0) <= max);
/**
 * 條件相近的公司，兩年內解散或停業的比例。先看同業又同規模；家數不夠就只看同業，再不夠就只看規模。
 * x：{ by: { 營業項目: [家數, %, [各規模 [家數, %] 或 0]] }, cap: [各規模 [家數, %]], all }
 */
export function outlook(x, trade, cap) {
  if (!x?.cap) return null;
  const b = bandOf(cap), t = x.by[trade], both = t?.[2]?.[b];
  const [how, [n, pct]] = both ? ['both', both] : t ? ['trade', t] : ['cap', x.cap[b]];
  return { how, n, pct, band: BANDS[b][1], all: x.all };
}

/**
 * 健檢分數準不準：用 2024 年底當時看得到的資料替 75.6 萬家未上市櫃公司重算分數，再看到 2026 年 12 月有多少 % 出事
 * （解散、停業，或又被追討借款票據）；before 是沒有拿來訂扣分標準的 2023 年底分數，看到 2025 年底。不會自動更新。
 * 兩個年度的比例不能直接相比：越早收掉的公司，現在的名單留下越少。
 */
export const PROVEN = [[100, '100 分', 727246, 14.5, 7], [90, '90～99 分', 20069, 19.6, 13], [80, '80～89 分', 4311, 28.5, 21.2], [70, '70～79 分', 2384, 44.5, 26.8], [60, '60～69 分', 1576, 66.1, 47.1], [0, '低於 60 分', 688, 81, 65.9]];
/** 100 分的公司再依資本額分，順序同 BANDS。 */
export const PERFECT = [19.2, 13.9, 10, 5.6];
export const provenOf = (score, cap) => { const x = PROVEN.find(([min]) => score >= min); return score >= 100 && cap ? { say: `100 分、資本額在${BANDS[bandOf(cap)][1]}`, pct: PERFECT[bandOf(cap)] } : { say: x[1], pct: x[3] }; };
