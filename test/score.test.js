import test from 'node:test';
import assert from 'node:assert/strict';
import { riskSignals, healthScore, POINTS, COVER } from '../site/lib/risk.js';
import { RISK_LABEL } from '../site/lib/announce.js';
const today = '2026-12-28';
const run = (x) => healthScore(riskSignals({ today, ...x }), { today, ...x });
const fin = { year: 115, quarter: 3, assets: 100, liabilities: 50, currentAssets: 50, currentLiabilities: 20, equity: 50, capital: 20, revenue: 80, net: 5, operating: 5 };

test('分數：沒有訊號是 100，並列出缺哪些資料', () => {
  const r = run({ tax: { status: 0 } });
  assert.equal(r.score, 100);
  assert.deepEqual(r.missing, ['公司登記狀態', '登記變更紀錄', '法院判決', '財務報表']);
  assert.equal(run({ tax: { status: 0 }, registry: { status: '核准設立' }, finance: fin, code: '1', ban: '1', history: '2013-02' }).cover.length, COVER.length - 1, '上市櫃公司不看判決');
});
test('分數：同一類只扣最重的一項，不同類相加，最低 0', () => {
  assert.equal(run({ tax: { status: 2 } }).score, 40);
  assert.equal(run({ tax: { status: 2 }, dissolved: '2026-01-01' }).score, 0);
  const r = run({ finance: { ...fin, net: -5, operating: -5, liabilities: 80 } }); // 淨損與本業虧損只扣 10，負債比再扣 10
  assert.equal(r.score, 80);
});
test('分數：守法紀錄只列出，不扣分；勞退滯納要扣分', () => {
  const p = (date, group = 'labor') => ({ date, group, fact: 'x' });
  const r = run({ penalties: [...Array(5).fill(p('2026-06-01')), p('2020-01-01'), p('2026-06-01', 'sfb')], biz: { osha: [['2026-01-01', 'x', 1, '']] } });
  assert.equal(r.score, 100);
  assert.equal(r.fines, 5);
  assert.ok(run({ late: [['2026-12-01', 1]] }).score < 100);
});
test('每一種訊號都有對應的扣分標準', () => {
  for (const k of Object.keys(RISK_LABEL)) assert.ok(POINTS[`mops-${k}`], k);
  const all = riskSignals({ today, tax: { status: 1, suspended: '2026-01-01' }, dissolved: 'x', registry: { status: '解散', case: '復業', suspended: '1100101' }, trading: [{ title: 't' }], finance: { ...fin, equity: -1, net: -1, operating: -1, liabilities: 99, currentAssets: 1 }, pledge: { pct: 60 }, control: { detail: '', date: '' }, penalties: [{ group: 'sfb', date: today }], late: [['2026-12-01', 1]] });
  for (const s of all) assert.ok(POINTS[s.key], s.title);
  assert.ok(all.length >= 12);
});
