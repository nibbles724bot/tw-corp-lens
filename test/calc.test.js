import test from 'node:test';
import assert from 'node:assert/strict';
import { amount, measure, analyse, conflicts } from '../site/lib/calc.js';
import { slimRev, slimPub } from '../scripts/slim.mjs';
import { riskSignals, healthScore } from '../site/lib/risk.js';

const f = { cash: 100, ar: 300, inv: 200, ca: 800, assets: 2000, cl: 400, liab: 1000, cap: 500, eq: 1000, rev: 3650, gp: 1650, op: 365, interest: 73, net: 200 };
test('輸入的數字：逗號、全形、負數寫法；看不懂的不猜', () => {
  assert.deepEqual(['1,234', '１２３４', '(500)', '（500）', '-5', '△5', ' ', '', '0', '12.5'].map(amount), [1234, 1234, -500, -500, -5, -5, null, null, 0, 12.5]);
  assert.equal(amount('1,200萬', 1), 12000000); assert.equal(amount('1.5億元', 1000), 150000); assert.equal(amount('-30萬', 1), -300000); assert.ok(Number.isNaN(amount('萬', 1)));
  for (const x of ['12萬', '1-2', '(5', 'abc', '1.2.3']) assert.ok(Number.isNaN(amount(x)), x);
});
test('指標算法', () => {
  const m = measure(f);
  assert.deepEqual([m.debt, m.current, m.quick, m.cover, m.equityToCapital], [0.5, 2, 1.5, 5, 2]);
  assert.ok(Math.abs(m.arDays - 30) < 1e-9); assert.ok(Math.abs(m.invDays - 36.5) < 1e-9); assert.ok(Math.abs(m.cashMonths - 100 / (3285 / 12)) < 1e-9);
  assert.ok(Math.abs(measure({ ...f, rev: f.rev / 2 }, 6).arDays - 30) < 1e-9);
  assert.equal(measure({ assets: 10, liab: 4 }).eq, 6);
  assert.ok(Object.values(measure({})).every((x) => x == null));
});
test('只填一部分：缺的不算、不當成 0', () => {
  assert.deepEqual(analyse({}).length, 0);
  assert.deepEqual(analyse({ assets: 100, liab: 80 }).map((x) => [x.key, x.level]), [['eq', 'ok'], ['debt', 'watch']]);
  assert.deepEqual(analyse({ ca: 5, cl: 0 }).length, 0);
});
test('要問的事', () => {
  const lv = (a, b) => Object.fromEntries(analyse(a, b).map((x) => [x.key, x.level]));
  assert.deepEqual(analyse(f).filter((x) => x.level === 'watch').map((x) => x.key), ['cashMonths']);
  assert.equal(lv({ ...f, op: -5 }).margin, 'watch'); assert.equal(lv({ ...f, op: -5 }).cover, 'watch'); assert.equal(lv({ ...f, eq: -1 }).eq, 'watch');
  const x = lv({ ...f, rev: 2500, gp: 900, ar: 600 }, f);
  assert.deepEqual([x.revChange, x.grossChange, x.arFast], ['watch', 'watch', 'watch']);
  assert.equal(lv(f, f).revChange, 'ok');
  assert.ok(analyse({ ...f, op: -5 }).every((x) => !!x.ask === (x.level === 'watch')));
});
test('報表自己對不起來', () => {
  assert.deepEqual(conflicts(f, { regCap: 500 }), []);
  assert.deepEqual(conflicts(f, { regCap: 500000, unit: 1000 }), []);
  assert.equal(conflicts({ ...f, eq: 900 })[0].title, '資產不等於負債加淨值');
  assert.equal(conflicts({ ...f, ca: 550 }).length, 1);
  assert.equal(conflicts({ ...f, vat: 3000 })[0].title, '報稅的銷售額比財報營收少 17.8%');
  assert.equal(conflicts(f, { regCap: 100 })[0].soft, true);
  assert.deepEqual(conflicts({}), []);
});
test('每月營收：欄位、年月與備註', () => {
  const r = { 資料年月: '11511', 公司代號: '1101', '營業收入-當月營收': '13955298', '營業收入-上月營收': '16357176', '營業收入-去年當月營收': '13121753', '累計營業收入-當月累計營收': '143360999', '累計營業收入-去年累計營收': '136442298', 備註: '-' };
  assert.deepEqual(slimRev([r, { ...r, '營業收入-當月營收': '' }]), [['1101', '2026-11', 13955298, 16357176, 13121753, 143360999, 136442298, '']]);
  assert.deepEqual(slimPub([{ 公司代號: '000104', 營利事業統一編號: '28428390' }, { 公司代號: 'x' }]), [['000104', '28428390']]);
});
test('累計營收大減只列出、不扣分', () => {
  const sig = (cum, cumLy) => riskSignals({ code: '1101', rev: { ym: '2026-11', cum, cumLy }, today: '2026-12-29' });
  assert.deepEqual(sig(60, 100).map((x) => x.key), ['revDown']); assert.equal(sig(75, 100).length, 0); assert.equal(sig(5, 0).length, 0);
  assert.equal(healthScore(sig(60, 100), { code: '1101', today: '2026-12-29' }).score, 100);
});
