import test from 'node:test';
import assert from 'node:assert/strict';
import { closest, other } from '../site/lib/nearby.js';

const R = [['1', '恆生國際商務股份有限公司', 0], ['2', '恆生有限公司', 0], ['3', '奇岩實業有限公司', 0], ['4', '奇岩食業有限公司', 2], ['5', '奇岩國際實業有限公司', 0]];
const ids = (q) => closest(R, q).map((r) => r[0]);
test('漏字與打錯一個字都列得出最像的，差太多的不列', () => {
  assert.deepEqual(ids('恆生商務股份有限公司'), ['1']);
  assert.deepEqual(ids('奇岩石業有限公司'), ['3', '4'], '只差一個字，營業中的在前');
  assert.deepEqual(ids('奇岩'), []); assert.deepEqual(ids('奇岩水電工程行'), []);
});
test('多寫或少寫「台灣」', () => { assert.equal(other('臺灣名展實業股份有限公司'), '名展實業'); assert.equal(other('名展實業'), '台灣名展實業'); });
