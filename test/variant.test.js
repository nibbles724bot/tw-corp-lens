import test from 'node:test';
import assert from 'node:assert/strict';
import { PAIRS, plainCode, toTrad } from '../site/lib/variant.js';

test('簡體字換成正體字，表格成對、正體字不會再被換掉', () => {
  const c = [...PAIRS]; assert.equal(c.length % 2, 0);
  const from = new Set(c.filter((_, i) => i % 2 === 0)), to = c.filter((_, i) => i % 2);
  assert.deepEqual(to.filter((x) => from.has(x)), []);
  assert.equal(toTrad('奥凡国际贸易有限公司'), '奧凡國際貿易有限公司');
  assert.equal(toTrad('鸿海精密'), '鴻海精密'); assert.equal(toTrad('联发科'), '聯發科'); assert.equal(toTrad('丽人美发'), '麗人美髮');
  for (const s of ['台灣積體電路製造股份有限公司', '奧翔有限公司', '台中市后里區']) assert.equal(toTrad(s), s);
});
test('看盤軟體的代號寫法', () => {
  for (const s of ['2330', '2330.TW', '2330.tw', 'TPE:2330', ' TWSE: 2330 ']) assert.equal(plainCode(s), '2330');
  assert.equal(plainCode('6488.TWO'), '6488'); assert.equal(plainCode('00878B'), '00878B');
  assert.equal(plainCode('鴻柏(有)公司'), '鴻柏有限公司'); assert.equal(plainCode('82872427.0'), '82872427'); assert.equal(plainCode('4541302'), '04541302'); assert.equal(plainCode('1234567'), '1234567'); assert.equal(plainCode('乾杯股份有限公司（總公司）'), '乾杯股份有限公司');
  for (const s of ['台積電', '22099131', '2330 台積電', 'abc.tw']) assert.equal(plainCode(s), s);
});
