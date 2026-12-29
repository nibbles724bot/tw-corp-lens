import test from 'node:test';
import assert from 'node:assert/strict';
import { planChunks, slimMarks, STEP } from '../scripts/tmark.mjs';
import { slimFood } from '../scripts/slim.mjs';
import { classText } from '../site/lib/marks.js';

const row = (o = {}, h = {}) => ({ 'exam-no': '02000001', 'tmark-name': 'ＡＢＣ', deadline: '2030/01/31', 'del-reason': null, 'reg-date': '2020/02/01', goodsclasses: [{ 'goodsclass-code': '030' }, { 'goodsclass-code': '043' }, { 'goodsclass-code': '030' }], parties: { holders: [{ 'chinese-name': '甲股份有限公司', address: '臺北市大安區某路1號', 'country-code': 'TW', ...h }] }, ...o });
test('商標：只留公司持有、有效期內、沒有消滅的', () => {
  assert.deepEqual(slimMarks([row()], '2026-12-29')[0], ['02000001', 'ABC', '甲股份有限公司', '台北市大安區', '2020-02-01', '2030-01-31', [30, 43]]);
  for (const x of [row({ deadline: '2026/12/28' }), row({ 'del-reason': '6' }), row({}, { 'chinese-name': '王小明' }), row({}, { 'country-code': 'JP' })]) assert.equal(slimMarks([x], '2026-12-29').length, 0);
});
test('商標分批：先抓沒抓過的、由新到舊；近期抓過的不重抓', () => {
  const now = Date.parse('2026-12-29'), at = (d) => [new Date(now - d * 864e5).toISOString(), 1];
  assert.deepEqual(planChunks(STEP * 6, {}, now), [5, 4, 3, 2, 1, 0]);
  assert.deepEqual(planChunks(STEP * 6, { 5: at(1), 4: at(7), 3: at(1), 1: at(30), 0: at(91) }, now), [4, 2, 0]);
});
test('食品場所：總部那筆不算門市；不留電話與字號', () => {
  const r = (kind, at = '臺北市甲路1號') => ({ 公司統一編號: '94002678', 業者地址: at, 登錄項目: kind, 食品業者登錄字號: 'A-1' });
  assert.deepEqual(slimFood([r('公司/商業登記'), r('餐飲場所'), r('餐飲場所'), r('工廠/製造場所')]), [['94002678', '台北市甲路1號', '餐飲場所'], ['94002678', '台北市甲路1號', '工廠/製造場所']]);
});
test('商品類別換成短名', () => { assert.equal(classText([30, 43]), '麵包、咖啡與調味料、餐飲與住宿'); assert.match(classText([1, 2, 3, 4]), /等 4 類$/); });
