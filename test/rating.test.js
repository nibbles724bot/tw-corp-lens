import test from 'node:test';
import assert from 'node:assert/strict';
import { rate, STANDARD, CREDIT } from '../site/lib/rating.js';

const good = { cash: 1000, ar: 300, inv: 200, ca: 1800, assets: 4000, cl: 400, liab: 1000, cap: 500, eq: 3000, rev: 3650, gp: 1650, op: 730, interest: 73, net: 600, cfo: 700, capex: -100 };
const docs = { note: 'ok', loan: 'ok' };
const part = (r) => Object.fromEntries(r.parts.map((x) => [x.key, x.points]));
test('配分：六大項共 100 分，每項的細項加起來等於該項', () => {
  assert.deepEqual(STANDARD.map((x) => x[2]), [25, 20, 15, 20, 10, 10]);
  for (const [, n, max, l] of STANDARD) assert.equal(l.reduce((s, x) => s + x[2], 0), max, n);
  assert.ok(CREDIT.every(([k]) => STANDARD[5][3].some((x) => x[0] === k)));
});
test('全部都好是滿分、低風險', () => {
  const r = rate(good, { ...good, rev: 3000, gp: 1200 }, { credit: docs, open: 100 });
  assert.deepEqual([r.of, r.score, r.level[1]], [100, 100, '低風險']);
});
test('沒填的不評，也不當成 0 分', () => {
  const e = rate({}); assert.equal(e.score, null); assert.equal(e.level, null); assert.ok(e.parts.every((x) => x.points === null));
  const r = rate({ assets: 100, liab: 50, cap: 40 });
  assert.deepEqual([part(r).shape, part(r).pay, r.of, r.score, r.level, r.why], [20, null, 20, 100, null, 'few']);
});
test('一大項資料不到一半不評：只有現金月數或只有公開紀錄不夠', () => {
  const { cfo, capex, ...no } = good; const r = rate(no, {}, { open: 100 });
  assert.deepEqual([part(r).flow, part(r).grow, part(r).credit, r.of, r.level[1]], [null, null, null, 60, '低風險']);
});
test('中間照比例給分；設備支出填正負都一樣', () => {
  assert.ok(Math.abs(rate({ assets: 100, liab: 70 }).parts[1].items[0].points - 6) < 1e-9);
  assert.deepEqual(part(rate(good)), part(rate({ ...good, capex: 100 })));
});
test('沒有利息、沒有流動負債不是壞事；淨值是負的不能算成高報酬', () => {
  const it = (f, k) => rate(f).parts.flatMap((x) => x.items).find((x) => x.key === k).points;
  assert.equal(it({ ...good, interest: 0 }, 'cover'), 10); assert.equal(it({ ...good, interest: 0, op: -1 }, 'cover'), 0);
  assert.equal(it({ ...good, cl: 0 }, 'cfoCl'), 9);
  assert.equal(it({ ...good, eq: -100, net: -50 }, 'roe'), 0);
});
test('單季的數字換算成一年，不會因為期間短而低估', () => {
  const q = { ...good, rev: good.rev / 4, gp: good.gp / 4, op: good.op / 4, interest: good.interest / 4, net: good.net / 4, cfo: good.cfo / 4, capex: good.capex / 4 };
  assert.deepEqual(part(rate(q, {}, { months: 3 })), part(rate(good)));
});
test('很嚴重的單一問題：至少列為高風險', () => {
  const lv = (o, f = good) => rate(f, {}, o).level[1];
  assert.equal(lv({ credit: { note: 'bad' } }), '高風險'); assert.equal(lv({ credit: { ...docs, loan: 'bad' } }), '高風險');
  assert.equal(lv({ credit: { note: 'old' } }), '低風險');
  assert.deepEqual(rate({ ...good, eq: -1, liab: 4001 }).capped.length > 0 || rate({ ...good, eq: -1, liab: 4001 }).score < 60, true);
});
test('報表對不起來時不分級', () => assert.deepEqual([rate(good, {}, { broken: true }).level, rate(good, {}, { broken: true }).why], [null, 'broken']));
