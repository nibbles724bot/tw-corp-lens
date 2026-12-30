import test from 'node:test';
import assert from 'node:assert/strict';
import { debtKind, economy, troubledKin, bandOf, outlook, PROVEN, provenOf } from '../site/lib/economy.js';
import { riskSignals, healthScore, POINTS, CHECKED } from '../site/lib/risk.js';
import { slimSector, slimTsic, sectorTable } from '../scripts/sector.mjs';

const today = '2026-12-30';
test('案由分類：借款票據、貨款、薪資，和欠錢無關的不算', () => {
  assert.deepEqual(['支付命令', '本票裁定', '清償借款', '給付票款', '假扣押'].map(debtKind), [0, 0, 0, 0, 0]);
  assert.deepEqual(['給付貨款', '給付工程款', '給付工資等', '給付資遣費等'].map(debtKind), [1, 1, 2, 2]);
  assert.deepEqual(['損害賠償', '確認本票債權不存在', '確定訴訟費用額', '返還擔保金', '撤銷支付命令', '給付保險金'].map(debtKind), [-1, -1, -1, -1, -1, -1]);
});
test('資金壓力：近一年有借款票據才算嚴重，三年前的不算', () => {
  assert.equal(economy({ today }).level, 0);
  assert.equal(economy({ biz: { owe: [['2023-01-01', 0]] }, today }).level, 0);
  assert.equal(economy({ biz: { owe: [['2024-05-01', 0], ['2024-04-01', 0]] }, today }).level, 1, '舊的只算有跡象');
  assert.equal(economy({ biz: { owe: [['2026-05-01', 0], ['2026-04-01', 0]] }, today }).level, 2);
  assert.equal(economy({ late: [['2026-05-01', 1], ['2026-05-01', 2]], today }).bad[0][3], '近 12 個月 1 批公布列名，近 3 年共 1 批');
  const g = economy({ biz: { ev: [['2026-01-01', 8, 1e6, 5e6], ['2025-01-01', 8, 5e5, 1e6]], trade: ['2020-01-01', 1, 0] }, factories: 2, today }).good;
  assert.deepEqual(g.map((x) => x[0]), ['up', 'fac', 'trade']); assert.deepEqual(g[0][2], [5e5, 5e6]);
});
test('被追討借款會扣分，上市櫃公司不看', () => {
  const sc = (owe, code) => healthScore(riskSignals({ biz: { reg: ['核准設立', 1, 1, '2000-01-01'], owe }, code, today }), { ban: '1', code, today }).score;
  assert.equal(sc([['2026-05-01', 0]]), 75); assert.equal(sc([['2026-05-01', 0], ['2026-04-01', 0]]), 65);
  assert.equal(sc([['2026-05-01', 1]]), 95); assert.equal(sc([['2026-05-01', 2], ['2026-05-01', 0]]), 75, '同一類只扣最重的'); assert.equal(sc([['2024-05-01', 0]]), 100); assert.equal(sc([['2026-05-01', 0]], '1234'), 100);
});
test('同業行情：只用小業別，今年與去年同期比', () => {
  const S = (t, a, b) => ({ 項目及地區別: t, '總計/銷售額': a, '臺北市/銷售額': b }), N = (t, a, b) => ({ 項目及地區別: t, '總計/家數': a, '臺北市/家數': b });
  const rows = slimSector([S('114年/ 472食品零售業', '10000', '(D)'), S('114年/ 47零售業', '1', '1'), S('114年 1月/ 472食品零售業', '100', '1'), S('114年 2月/ 472食品零售業', '100', '1'), S('115年 (1~2月)/ 472食品零售業', '300', '1'), S('115年 1月/ 472食品零售業', '150', '1'), S('115年 2月/ 472食品零售業', '150', '1'),
    N('114年/ 472食品零售業', '100', '40'), N('114年 2月/ 472食品零售業', '100', '40'), N('115年 2月/ 472食品零售業', '90', '40')]);
  assert.ok(rows.every((r) => r[4] === '472'));
  const tsic = slimTsic([{ '版本別(數值)': '8', 行業代號: '4721', 行業名稱: '舊' }, { '版本別(數值)': '9', 行業代號: '4721-11', 行業名稱: '蔬菜、水果零售' }]);
  assert.deepEqual(tsic, [['蔬菜水果零售', '472']]);
  const t = sectorTable(rows, tsic, ['蔬菜,水果零售', '沒有的行業']);
  assert.deepEqual([t.y, t.now, t.m], [114, 115, 2]); assert.deepEqual(t.g['472'], ['食品零售業', 100, 100, 0.5, -0.1, {}]); assert.deepEqual(t.i, { '蔬菜,水果零售': '472' });
});
test('扣分和驗證結果同方向：比全體高越多扣越多，沒有比較高就不扣', () => {
  const l = Object.entries(CHECKED).filter(([k]) => k !== 'all');
  for (const [k, [, any]] of l) { assert.ok(POINTS[k], k); if (any <= CHECKED.all[1] + 1) assert.equal(POINTS[k][1], 0, k); else assert.ok(POINTS[k][1] > 0, k); }
  for (const a of ['欠款', '勞退', '經營者']) { const g = l.filter(([k]) => POINTS[k][0] === a).sort((x, y) => x[1][1] - y[1][1]); for (let i = 1; i < g.length; i++) assert.ok(POINTS[g[i][0]][1] >= POINTS[g[i - 1][0]][1], g[i][0]); }
});
test('同代表人、同門牌的公司付款有問題才牽連，只同名或只同址不算', () => {
  const reps = new Map([['1', ['王小明', '', 'A']], ['2', ['王小明', '', 'A']], ['3', ['王小明', '', 'B']], ['4', ['李大華', '', 'A']], ['5', ['', '', '']], ['6', ['', '', '']]]);
  assert.deepEqual([...troubledKin(reps, new Map([['1', [1, 0]], ['5', [1, 0]]]))], [['2', ['1']]]);
  assert.equal(debtKind('遷讓房屋等'), 3);
  const biz = { reg: ['核准設立', 1, 1, '2000-01-01'], kin: [['1', '甲公司', 2, 0]] };
  assert.equal(healthScore(riskSignals({ biz, today }), { ban: '1', today }).score, 90); assert.equal(economy({ biz, today }).level, 1);
});
test('條件相近的公司：先同業同規模，家數不夠才放寬', () => {
  assert.deepEqual([0, 1e6, 1000001, 3e7, 4e7].map(bandOf), [0, 0, 1, 2, 3]);
  const x = { all: 14, cap: [[9, 19], [9, 14], [9, 9], [9, 4]], by: { 餐廳: [500, 25, [[200, 29], [150, 23], 0, 0]] } };
  assert.deepEqual([outlook(x, '餐廳', 1e6).pct, outlook(x, '餐廳', 1e7).pct, outlook(x, '沒有的', 1e7).pct], [29, 25, 9]);
  assert.deepEqual([outlook(x, '餐廳', 1e6).how, outlook(x, '餐廳', 1e7).how, outlook(x, '沒有的', 1e7).how], ['both', 'trade', 'cap']);
  assert.equal(outlook(undefined, '餐廳', 1), null);
});
test('分數越低，之後出事的比例越高，兩個年度都一樣', () => {
  for (let i = 1; i < PROVEN.length; i++) for (const k of [3, 4]) assert.ok(PROVEN[i][k] > PROVEN[i - 1][k]);
  assert.deepEqual([provenOf(100, 1e6).pct, provenOf(100, 1e8).pct, provenOf(100, 0).pct, provenOf(97, 1e6).pct, provenOf(50).pct], [19.2, 5.6, 14.5, 19.6, 81]);
});
