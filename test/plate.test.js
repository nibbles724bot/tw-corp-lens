import test from 'node:test';
import assert from 'node:assert/strict';
import { CHECKS, km, plateKey, plateShow, plateText, readOwner, lostOf, lostUrls, ownerMsg, readKm, readPlate, verdict } from '../site/lib/plate.js';
import { madeOf, slimPlateKid, slimPlateWaste, slimPlateToxic } from '../scripts/slim.mjs';

test('車牌整理：全形、空白、橫線都可以', () => {
  assert.deepEqual(['abc-1234', 'ＡＢＣ－１２３４', ' AB 1234 '].map(plateKey), ['ABC1234', 'ABC1234', 'AB1234']);
  assert.deepEqual(['ABC1234', 'AB1234', '1234AB', '438BH', 'ABC123'].map(plateShow), ['ABC-1234', 'AB-1234', '1234-AB', '438-BH', 'ABC-123']);
});
test('查失竊的網址：橫線位置不對會查不到，自己打的優先', () => {
  assert.deepEqual(['cgt1399', 'ＡＢ－1234', '12-3456', 'abc 1235'].map(plateText), ['CGT-1399', 'AB-1234', '12-3456', 'ABC-1235']);
assert.equal(lostUrls('CGT-1399').length, 3); assert.deepEqual(lostUrls('438BH?'), []);
});
test('看不懂的車牌不猜', () => { for (const x of ['', '台北', '12345', 'ABCDEFG', 'AB12345', 'ABC12345']) assert.equal(readPlate(x).ok, false, x); });
test('車牌看得出來的事', () => {
  const t = (p, o) => readPlate(p, o).notes.map((x) => x.title);
  assert.deepEqual(t('RAB-1234', { ym: '2020-01' }), ['這是租賃車的車牌']);
  assert.deepEqual(t('TDA-1235'), ['這是營業小客車的車牌']);
  assert.deepEqual(t('RAB-1234', { kind: 1 }), [], '機車的 R 沒有查到規則，不猜');
  assert.deepEqual(t('ABC-1235', { ym: '2010-05' }), ['車牌比車子新，換過牌']);
  assert.deepEqual(t('1235-AB', { ym: '2020-05' }), ['車子比較新，卻掛舊式車牌']);
  assert.deepEqual(t('1235-AB', { ym: '2013-05' }), []); assert.deepEqual(t('ABC-1235', { ym: '2020-05' }), []);
});
test('里程', () => {
  assert.deepEqual(['85,000', '8.5萬', '85000公里', 'abc', ''].map(km), [85000, 85000, 85000, null, null]);
  assert.equal(readKm(null, 5), null); assert.equal(readKm(50000, 80000, 60).level, 'bad'); assert.equal(readKm(80000, 50000, 72).level, '');
  assert.equal(readKm(200000, null, 48).level, 'ask'); assert.equal(readKm(5000, null, 60).level, 'ask'); assert.equal(readKm(5000, null, null).level, '');
});
test('結論：沒查的不當成沒問題', () => {
  const all = (v) => Object.fromEntries(CHECKS.map((c) => [c[0], v]));
  assert.equal(verdict({}).level, 'open'); assert.equal(verdict({ lost: 'ok' }).level, 'open'); assert.equal(verdict(all('ok')).level, 'ok');
  assert.equal(verdict({ lost: 'bad' }).level, 'stop'); assert.equal(verdict({ fine: 'bad' }).level, 'ask');
  assert.equal(verdict(all('ok'), [{ level: 'bad', title: 'x', say: '' }]).level, 'stop'); assert.equal(verdict(all('ok'), [{ level: '', title: 'x', say: '' }]).level, 'ok');
  const noKm = all('ok'); delete noKm.km; assert.equal(verdict(noKm).level, 'open'); assert.equal(verdict(noKm, [], ['km']).level, 'ok'); assert.equal(verdict({ ...all('ok'), km: 'bad' }, [], ['km']).level, 'ok', '不用查的項目不影響結論');
  assert.ok(CHECKS.every((c) => c.length >= 10 && /^https:/.test(c[3])));
});
test('名單：還原出廠年月；不留電話、地址與引擎號碼；不是車牌的不收', () => {
  assert.deepEqual(['25-Jul', 'Jul-25', '99-Jan', '110/5', ''].map(madeOf), ['2025-07', '2025-07', '1999-01', '', '']);
  const r = slimPlateKid([{ 車牌號碼: 'byv-2163', 園名: '甲幼兒園', 廠牌型號: '中華', 出廠年月: 'Oct-24', 引擎號碼: 'ENGINE1', 幼兒園電話: '06' }, { 車牌號碼: '無' }]);
  assert.deepEqual(r, [['BYV2163', '甲幼兒園', '中華', '2024-10', '']]);
  assert.deepEqual(slimPlateWaste([{ plateno: '438-BH', factoryname: '甲', factoryaddress: '乙路', vehiclestyle: '罐式', ckeyindate: '2023-04-19T09:13:33' }]), [['438BH', '甲', '罐式', '', '2023-04-19']]);
  assert.deepEqual(slimPlateToxic([{ plateno: 'KLA-1235', facname: '甲', vehiclemodel: '曳引車', permitdate: '2024/01/02' }])[0], ['KLA1235', '甲', '曳引車', '', '2024-01-02']);
});
test('車主：代賣、不是車主、公司不在營業都要問', () => {
  const t = (...a) => readOwner(...a).map((x) => x.title);
  assert.deepEqual(t('王小明', 'self', null), []); assert.deepEqual(t('', 'other', null), ['賣方不是行照上的車主']);
  const f = { ban: '1', name: '乙公司', status: '營業中', gone: false };
  assert.deepEqual(t('1', 'self', { ...f, liens: [] }), []);
  assert.match(t('1', 'self', { ...f, gone: true, status: '已解散', liens: [] })[0], /不在營業/);
  assert.deepEqual(t('1', 'self', { ban: '1', error: 'x' }), []);
});
test('失竊：三種車型都查無資料才算沒有，缺一個就是沒查到', () => {
  const r = (stolen, plate = 'JFC-961') => ({ plate, stolen, result: stolen ? '車輛失竊' : '查無資料', at: '115/12/29 15:18:33' }), p = 'JFC-961';
  assert.deepEqual(lostOf(p, [r(false), r(true), null]), { bad: true, say: '警政署的失竊資料裡有 JFC-961（2026-12-29 15:18 查，官方回覆「車輛失竊」）。' });
  assert.equal(lostOf(p, [r(false), r(false), r(false)]).say, '警政署的失竊資料裡沒有 JFC-961（2026-12-29 15:18 查，官方回覆「查無資料」）。');
  assert.equal(lostOf(p, [r(false), r(false), r(false)]).bad, false);
  for (const l of [[r(false), r(false), null], [r(false), r(false), r(null)], [r(false), r(false), r(false, 'ABC-1235')], [null, null, null]]) assert.equal(lostOf(p, l), null);
});
test('給車主的訊息：查過或不用查的不再問，也不要求傳證號', () => {
  const m = ownerMsg('CGT-1399', { ins: 'ok' }, ['km']);
  assert.match(m, /CGT-1399/); assert.doesNotMatch(m, /強制險|驗車的里程/); assert.match(m, /罰單：https:/); assert.match(m, /燃料費：https:/); assert.match(m, /不用傳給我/); assert.match(m, /4\. 有召回/);
  assert.equal(ownerMsg('', { base: 'ok', ins: 'ok', lien: 'ok', fine: 'bad', km: 'ok', recall: 'ok' }), '');
});
