// 財報試算：把對方給的報表數字算成看得懂的指標。全部在瀏覽器裡計算，不上傳、不存檔。
import { ratios, LIMITS } from './risk.js';
import { nfkc } from './normalize.js';

/** 提醒線。本站自己訂的參考，不是法規或銀行標準；畫面上會寫出來。 */
export const LINES = { quick: 0.5, arDays: 120, invDays: 180, cover: 2, cashMonths: 1, drop: 0.2, gross: 0.05, gap: 0.01, vat: 0.1 };

/** [代號, 名稱, 說明, 可以是負數]，順序和一般報表相同。 */
export const FIELDS = [
  ['資產負債表（期末那一天）', [
    ['cash', '現金及約當現金'], ['ar', '應收帳款與票據'], ['inv', '存貨'], ['ca', '流動資產合計'], ['assets', '資產總計'],
    ['cl', '流動負債合計'], ['liab', '負債總計'], ['cap', '股本（實收資本額）'], ['eq', '權益總計（淨值）', '沒填就用資產減負債', 1]]],
  ['損益表（整段期間）', [['rev', '營業收入淨額'], ['gp', '營業毛利', '收入減成本', 1], ['op', '營業利益', '本業賺的錢', 1], ['interest', '利息費用'], ['net', '稅後淨利', '', 1]]],
  ['現金流量表（整段期間）', [['cfo', '營業活動的現金流量', '流出填負數', 1], ['capex', '購買設備與廠房的支出', '報表用括號表示，填正負都可以', 1]]],
  ['401／403 營業稅申報書', [['vat', '同一段期間的銷售額合計', '每兩個月一張，全部加起來']]],
];

/** 輸入文字 → 數字。接受逗號、全形、「(1,234)」「△1,234」等負數寫法；看不懂回傳 NaN，空白回傳 null。有給 unit（填表單位是幾元）時，也接受「1,200萬」「1.5億」。 */
export function amount(s, unit) {
  const big = unit && /^(.*\d)\s*([萬億])\s*元?$/.exec(nfkc(s ?? '').trim()); if (big) return amount(big[1]) * (big[2] === '萬' ? 1e4 : 1e8) / unit;
  const t = nfkc(s ?? '').replace(/[,\s元$]/g, '').replace(/^NT/i, '');
  if (!t) return null;
  const m = /^(\()?([-−–△▲])?(\d+(?:\.\d+)?|\.\d+)(\))?$/.exec(t);
  if (!m || !!m[1] !== !!m[4]) return NaN;
  return (m[1] || m[2] ? -1 : 1) * +m[3];
}

const div = (a, b) => (a != null && b > 0 ? a / b : null);
/** 一期的指標；缺數字的是 null。 */
export function measure(f, months = 12) {
  const eq = f.eq ?? (f.assets != null && f.liab != null ? f.assets - f.liab : null);
  const r = ratios({ assets: f.assets, liabilities: f.liab, currentAssets: f.ca, currentLiabilities: f.cl, equity: eq, capital: f.cap, revenue: f.rev, gross: f.gp, operating: f.op, net: f.net });
  const cost = f.rev != null && f.gp != null ? f.rev - f.gp : null, spend = f.rev != null && f.op != null ? f.rev - f.op : null, days = months * 365 / 12;
  return {
    eq, ...r, quick: f.ca != null && f.inv != null ? div(f.ca - f.inv, f.cl) : null, cover: f.op != null ? div(f.op, f.interest) : null,
    arDays: f.rev > 0 && f.ar != null ? f.ar / f.rev * days : null, invDays: cost > 0 && f.inv != null ? f.inv / cost * days : null, cashMonths: spend > 0 && f.cash != null ? f.cash / (spend / months) : null,
  };
}

const p = (x) => `${+(x * 100).toFixed(1)}%`, grow = (a, b) => (a != null && b > 0 ? a / b - 1 : null);

/** 報表自己對不起來的地方。regCap、unit 用來和官方登記的資本額（元）比。 */
export function conflicts(f, { regCap, unit = 1 } = {}) {
  const out = [], add = (title, say, soft) => out.push({ title, say, soft: !!soft }), over = (a, b) => a != null && b != null && a > b * (1 + LINES.gap);
  const parts = ['cash', 'ar', 'inv'].reduce((s, k) => s + (f[k] ?? 0), 0);
  if (f.assets > 0 && f.liab != null && f.eq != null && Math.abs(f.assets - f.liab - f.eq) > f.assets * LINES.gap) add('資產不等於負債加淨值', '正常的報表兩邊一定相等。先檢查有沒有抄錯，沒抄錯就請對方說明。');
  if (over(f.ca, f.assets)) add('流動資產比總資產還多', '流動資產只是總資產的一部分，請檢查有沒有填錯。');
  if (over(f.cl, f.liab)) add('流動負債比總負債還多', '流動負債只是總負債的一部分，請檢查有沒有填錯。');
  if (f.ca != null && over(parts, f.ca)) add('現金、應收帳款加存貨，超過流動資產', '這三項都包含在流動資產裡，請檢查有沒有填錯。');
  if (over(f.gp, f.rev)) add('毛利比營收還多', '毛利是營收扣掉成本，不會比營收多，請檢查有沒有填錯。');
  if (f.assets > 0 && f.rev > f.assets * 100) add('營收是總資產的 100 倍以上', '很少見，可能有一格的單位填錯，請檢查每一格是不是同一個單位。', 1);
  if (f.cap > 0 && regCap > 0 && Math.abs(f.cap * unit / regCap - 1) > LINES.gap) add('股本和官方登記的資本額不同', '可能是報表日期之後才增減資，也可能是單位選錯。請對照最近一次變更日期。', 1);
  if (f.vat > 0 && f.rev > 0 && Math.abs(f.vat / f.rev - 1) > LINES.vat) add(`報稅的銷售額比財報營收${f.vat > f.rev ? '多' : '少'} ${p(Math.abs(f.vat / f.rev - 1))}`, '賣設備、預收款或跨月開發票都會造成差異，差很多時請對方說明。', 1);
  return out;
}

/** 本期（可加前一期）→ [{key, name, value, prev, kind, level, say, ask}]；level：watch 要問清楚、ok 沒有超過提醒線、'' 只供參考。 */
export function analyse(now, before = {}, { months = 12 } = {}) {
  const a = measure(now, months), b = measure(before, months), out = [];
  const add = (key, name, kind, bad, say, ask) => { if (a[key] != null) out.push({ key, name, kind, value: a[key], prev: b[key] ?? null, level: bad == null ? '' : bad ? 'watch' : 'ok', say, ask: bad ? ask : '' }); };
  const under = a.eq < 0, half = !under && a.equityToCapital != null && a.equityToCapital < 0.5;
  add('eq', '淨值', 'money', under || half, under ? '欠的比有的多，賠掉的已經超過股東出的錢。' : half ? '股東出的錢已經賠掉一半以上。' : '公司的資產扣掉負債後剩下的。', '淨值偏低，之前虧損的原因是什麼？股東有沒有打算增資？');
  add('debt', '負債比', 'pct', a.debt > LIMITS.debtRatio, `每 100 元的資產，有 ${+(a.debt * 100).toFixed(1)} 元是欠別人的。`, '負債偏高，主要欠誰、什麼時候要還？');
  add('current', '流動比率', 'pct', a.current < LIMITS.currentRatio, a.current < 1 ? '一年內要還的錢，比一年內能變成現金的資產多。' : '一年內能變成現金的資產，夠還一年內到期的負債。', '一年內要還的錢比較多，打算用什麼還？');
  add('quick', '扣掉存貨的流動比率', 'pct', a.quick < LINES.quick, '存貨不一定賣得掉，扣掉再看一次。', '扣掉存貨後短期資金偏緊，存貨多久賣得掉？');
  add('cashMonths', '現金夠付幾個月', 'month', a.cashMonths < LINES.cashMonths, '用這段期間平均每月的成本和費用估算。', '手上現金不到一個月的開銷，平常怎麼週轉？');
  add('gross', '毛利率', 'pct', null, '每賣 100 元，扣掉成本後剩多少。不同行業差很多，和前一期比最準。');
  add('operating', '營業利益率', 'pct', now.op < 0, now.op < 0 ? '本業在虧錢。' : '每賣 100 元，本業實際賺多少。', '本業虧損的原因是什麼？什麼時候會改善？');
  add('margin', '淨利率', 'pct', now.net < 0 || (now.net > 0 && now.op < 0), now.net < 0 ? '最後是虧錢的。' : now.net > 0 && now.op < 0 ? '最後有賺錢，但不是靠本業，可能是賣資產或其他收入，不一定每年都有。' : '每賣 100 元，最後留下多少。', now.net < 0 ? '虧損的原因是什麼？是一次性的，還是持續的？' : '獲利不是來自本業，其他收入是什麼？明年還會有嗎？');
  add('cover', '利息保障倍數', 'times', a.cover < LINES.cover, a.cover < 1 ? '本業賺的錢不夠付利息。' : '本業賺的錢是利息的幾倍。', '本業獲利付利息很吃緊，利息主要來自哪些借款？');
  add('arDays', '收款天數', 'day', a.arDays > LINES.arDays, '賣出後平均多久才收到錢。', '收款時間偏長，有沒有收不回來的帳？主要是哪幾家客戶？');
  add('invDays', '存貨天數', 'day', a.invDays > LINES.invDays, '存貨平均放多久才賣掉。', '存貨放得比較久，有沒有賣不掉的？');
  const g = grow(now.rev, before.rev), move = (key, name, value, bad, say, ask) => { if (value != null) out.push({ key, name, kind: 'change', value, prev: null, level: bad ? 'watch' : 'ok', say, ask: bad ? ask : '' }); };
  move('revChange', '營收變化', g, g < -LINES.drop, '和前一期比。兩期的月數要一樣才能比。', '營收明顯減少的原因是什麼？');
  const gg = a.gross != null && b.gross != null ? a.gross - b.gross : null;
  if (gg != null) out.push({ key: 'grossChange', name: '毛利率變化', kind: 'point', value: gg, prev: null, level: gg < -LINES.gross ? 'watch' : 'ok', say: '下滑代表成本變高，或必須降價才賣得掉。', ask: gg < -LINES.gross ? '毛利率下滑，是成本上漲還是降價？' : '' });
  for (const [k, name] of [['ar', '應收帳款'], ['inv', '存貨']]) { const x = grow(now[k], before[k]); if (x != null && g != null && x > 0 && x - g > 0.3) move(`${k}Fast`, `${name}增加得比營收快`, x, true, `${name}增加 ${p(x)}，營收${g < 0 ? '減少' : '增加'} ${p(Math.abs(g))}。`, k === 'ar' ? '應收帳款增加得比營收快，客戶是不是變慢付款？' : '存貨增加得比營收快，是備貨還是賣不掉？'); }
  return out;
}
