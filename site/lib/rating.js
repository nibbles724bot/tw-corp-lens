// 財務評分：六大項共 100 分。配分照使用者給的表，給分標準是本站自己訂的參考。
import { measure } from './calc.js';

/** 對方提供的信用文件：[代號, 名稱, 選項 [值, 文字, 得分比例]]。沒選就是沒看過，不給分也不扣分。 */
export const CREDIT = [
  ['note', '票據信用查覆單', [['ok', '沒有退票', 1], ['old', '有退票，已全部清償', 0.4], ['bad', '有未清償或拒絕往來', 0]]],
  ['loan', '聯徵中心信用報告', [['ok', '沒有遲繳', 1], ['old', '有遲繳，已繳清', 0.4], ['bad', '還有逾期未繳', 0]]],
];

/** [代號, 名稱, 滿分, 0 分的數字, 滿分的數字, 單位]；中間照比例給分。 */
const RULES = [
  ['pay', '償債能力', 25, [
    ['current', '流動比率', 8, 0.5, 1.5, 'pct'], ['quick', '扣掉存貨的流動比率', 7, 0.2, 1, 'pct'], ['cover', '利息保障倍數', 10, 0, 5, 'times']]],
  ['shape', '財務結構', 20, [['debt', '負債比', 12, 0.9, 0.5, 'pct'], ['equityToCapital', '淨值是股本的幾倍', 8, 0, 1, 'times']]],
  ['earn', '獲利能力', 15, [['operating', '營業利益率', 6, 0, 0.08, 'pct'], ['margin', '淨利率', 5, 0, 0.05, 'pct'], ['roe', '淨值報酬率（換算一年）', 4, 0, 0.1, 'pct']]],
  ['flow', '現金流量', 20, [['cfoCl', '營業現金流是流動負債的幾成（換算一年）', 9, 0, 0.4, 'pct'], ['free', '扣掉設備支出後，占營收', 5, -0.1, 0, 'pct'], ['cashMonths', '現金夠付幾個月', 6, 0, 3, 'month']]],
  ['grow', '營運成長', 10, [['revGrow', '營收變化', 6, -0.2, 0.1, 'change'], ['grossMove', '毛利率變化', 4, -0.05, 0, 'point']]],
  ['credit', '外部信用風險', 10, [['note', '票據信用', 5], ['loan', '聯徵信用', 3], ['open', '公開紀錄健檢分數', 2, 0, 100, 'score']]],
];
/** 給分標準，畫面上照這份列。 */
export const STANDARD = RULES;
export const LEVELS = [[80, '低風險', 'good'], [60, '中風險', 'warn'], [40, '高風險', 'alert'], [0, '極高風險', 'alert']];
export const NEED = 60; // 有評到的配分至少要這麼多才分級
const levelOf = (n) => LEVELS.findIndex(([m]) => n >= m);

/**
 * 本期、前一期、信用文件、健檢分數 → { parts, got, of, score, level, why, cap }。
 * 一大項裡有資料的配分不到一半就不評；不評的不當成 0 分，也不當成滿分。
 */
export function rate(now, before = {}, { months = 12, credit = {}, open = null, broken = false } = {}) {
  const a = measure(now, months), b = measure(before, months), year = 12 / months, per = (x, y) => (x != null && y > 0 ? x / y : null);
  const v = {
    ...a, open,
    // 報表寫利息是 0：本業沒虧就沒有付息壓力。
    cover: now.interest === 0 && now.op != null ? (now.op >= 0 ? Infinity : -1) : a.cover,
    roe: a.eq <= 0 && now.net != null ? -1 : per(now.net == null ? null : now.net * year, a.eq),
    cfoCl: now.cl === 0 && now.cfo != null ? (now.cfo >= 0 ? Infinity : -1) : per(now.cfo == null ? null : now.cfo * year, now.cl),
    free: now.cfo != null && now.capex != null ? per(now.cfo - Math.abs(now.capex), now.rev) : null,
    revGrow: now.rev != null && before.rev > 0 ? now.rev / before.rev - 1 : null,
    grossMove: a.gross != null && b.gross != null ? a.gross - b.gross : null,
  };
  if (a.eq === null) v.roe = null;
  const parts = RULES.map(([key, name, max, rules]) => {
    const items = rules.map(([k, label, w, lo, hi, kind]) => {
      const doc = CREDIT.find((c) => c[0] === k), pick = doc?.[2].find((o) => o[0] === credit[k]), x = doc ? pick?.[2] ?? null : v[k];
      const part = x == null ? null : doc ? x : Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
      return { key: k, name: label, max: w, value: doc ? pick?.[1] ?? null : x ?? null, kind: doc ? 'text' : kind, points: part == null ? null : part * w };
    });
    const seen = items.filter((i) => i.points != null), w = seen.reduce((s, i) => s + i.max, 0), ok = w >= max / 2;
    return { key, name, max, items, seen: w, points: ok ? Math.round(seen.reduce((s, i) => s + i.points, 0) / w * max) : null };
  });
  const done = parts.filter((x) => x.points != null), of = done.reduce((s, x) => s + x.max, 0), got = done.reduce((s, x) => s + x.points, 0), score = of ? Math.round(got / of * 100) : null;
  // 單一項就很嚴重時，總分再高也不能列為低風險或中風險。
  const cap = [a.eq < 0 && '淨值是負的', credit.note === 'bad' && '票據有未清償或拒絕往來', credit.loan === 'bad' && '借款還有逾期未繳'].filter(Boolean);
  const why = broken ? 'broken' : of < NEED ? 'few' : '';
  return { parts, got, of, score, level: why ? null : LEVELS[cap.length ? Math.max(2, levelOf(score)) : levelOf(score)], capped: !why && cap.length && levelOf(score) < 2 ? cap : [], why };
}
