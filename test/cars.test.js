import test from 'node:test';
import assert from 'node:assert/strict';
import { find as search, load, split, middle, monthsOld, priceAt, quotes, range, words, worth } from '../site/lib/cars.js';
import { carSpan, slimCar, slimMoto, slimTruck } from '../scripts/slim.mjs';

const list = load({ b: ['國瑞(國產)', 'Honda(日本)'], s: ['COROLLA', ''], c: [
  [0, 0, 0, '09-01-01-00', 'Corolla Altis 1.8 豪華', [0, 780000, 795000, 805000, 805000], '2023-04', 2023, 2025],
  [0, 0, 0, '09-01-02-00', 'Corolla Altis 舊款', [700000, 700000, 700000, 700000, 700000], '2010-05', 2010, 2013],
  [1, 1, 1, 'HA-00-01-00', 'CB350', 250000, '2022-01', 2022, 2022],
] });

const find = (...a) => search(...a).now;

test('用品牌名稱找得到國產廠牌，中英文黏在一起也可以', () => {
  assert.deepEqual(words('豐田altis 1.8'), ['豐田', 'altis', '1.8']);
  assert.equal(find(list, 'Toyota altis').length, 2);
  assert.equal(find(list, '豐田ALTIS 1.8').length, 1);
  assert.equal(find(list, 'altis', { kind: 1 }).length, 0);
  assert.equal(find(list, '  ').length, 0);
});
test('依出廠年分組：那一年有動靜的在前，停售和還沒推出的另外放', () => {
  const g = (y) => { const r = search(list, 'altis', { year: y }); return Object.fromEntries(Object.entries(r).map(([k, l]) => [k, l.map((c) => c.from)])); };
  assert.deepEqual(g(2024), { now: [2023], prev: [], old: [2010], later: [] });
  assert.deepEqual(g(2026), { now: [], prev: [2023], old: [2010], later: [] });
  assert.deepEqual(g(2012), { now: [2010], prev: [], old: [], later: [2023] });
  assert.equal(search(list, 'altis').now.length, 2, '沒選年份就全部列出');
});
test('有資料的期間：回建往前推、換款與調價往後推，更正和十年後的整理不算', () => {
  assert.deepEqual(carSpan('2019-03', '20260201', '26.01.13_型式:Y23FV HE -> 5D3BV AD 24.12.04_型式:AE -> BE'), [2019, 2026]);
  assert.deepEqual(carSpan('2013-03', '', '26.11.17_依監理站出廠年月回建至2012年價格 23.04.13_排氣量更正'), [2012, 2013]);
  assert.deepEqual(carSpan('2024-04', '', '24.04.11_依監理站出廠年月回建2023年價格 25.08.08_型式更正'), [2023, 2024]);
  assert.deepEqual(carSpan('1996-02', '', '26.08.13_型式:Prelude -> PRELUDE'), [1996, 1996]);
});
test('同代號不同價格是兩款車，編號不能相同；只改名稱的合成一筆並留舊名', () => {
  const p = [0, 0, 1, 1, 1], l = load({ b: ['Mini(英國)'], s: [''], c: [
    [0, 0, 0, 'X', 'MINI C 1499c.c. 3D 4人座', p, '2024-03', 2024, 2024], [0, 0, 0, 'X', 'MINI Cooper C 1499c.c. 3D 4人座', p, '2024-03', 2024, 2026],
    [0, 0, 0, 'X', 'MINI Cooper C 1499c.c. 3D 4人座', [0, 0, 2, 2, 2], '2024-03', 2024, 2024], [0, 0, 0, 'Y', 'MINI Cooper C 1499c.c. 3D 4人座', p, '2024-09', 2024, 2024],
  ] });
  assert.deepEqual(l.map((c) => [c.id, c.model, c.was, c.filed]), [['0-X', 'MINI Cooper C', ['MINI C'], '2024-09'], ['0-X-2', 'MINI Cooper C', [], '2024-03']]);
});
test('車名和規格分開', () => {
  assert.deepEqual(split('MINI 3-Door Cooper C 1499c.c. 3D 4人座'), ['MINI 3-Door Cooper C', '1499c.c. 3 門 4 人座']);
  assert.deepEqual(split('MINI Countryman E 204hp 5D 5人座'), ['MINI Countryman E', '204hp 5 門 5 人座']);
  assert.deepEqual(split('March 1.3 GXD 5D (A) ABS型'), ['March 1.3 GXD 5D (A) ABS型', '']);
});
test('用出廠那一年的新車價；沒有那一年就用最接近的並標明', () => {
  assert.deepEqual(priceAt(list[0], 2024, 2026), { price: 795000, year: 2024, exact: true });
  assert.deepEqual(priceAt(list[0], 2019, 2026), { price: 780000, year: 2023, exact: false });
  assert.deepEqual(priceAt(list[2], 2020, 2026), { price: 250000, year: null, exact: false });
  assert.equal(priceAt({ prices: [0, 0, 0, 0, 0] }, 2024, 2026), null);
});
test('折舊對得回保險條款：滿一年剩 75% 與 85%，十一個月的下一刻不會跳動', () => {
  assert.deepEqual(range(1000000, 12).map(Math.round), [750000, 850000]);
  assert.deepEqual(range(1000000, 24).map(Math.round), [562500, 722500]);
  assert.equal(worth(1000000, 0, 0.25), 1000000);
  for (let m = 1; m < 200; m++) assert.ok(worth(1e6, m, 0.25) < worth(1e6, m - 1, 0.25));
  assert.equal(monthsOld('2025-12', '2026-12-29'), 12);
  assert.ok(monthsOld('2027-01', '2026-12-29') < 0);
});
test('行情以萬元計，看不懂的列出來不猜', () => {
  assert.deepEqual(quotes('42、45.5萬, 48'), { ok: [420000, 455000, 480000], bad: [] });
  assert.deepEqual(quotes('420000 四十萬 50'), { ok: [500000], bad: ['420000', '四十萬'] });
  assert.equal(middle([1, 2, 9]), 2); assert.equal(middle([1, 2, 4, 9]), 3); assert.equal(middle([]), null);
});
test('原始檔整理：價格逐年對齊、底盤與改裝另外標明', () => {
  const k = { 廠牌代號: '09', 車系代號: '01', 車型代號: '02', 電動車代碼: '00', 建檔日期: '20230425' };
  assert.deepEqual(slimCar([{ ...k, 廠牌型式: '速利 303 ＊', 前四年度重置價格_元: '', 前三年度重置價格_元: '1', 前二年度重置價格_元: '2', 前一年度重置價格_元: '3', 本年度重置價格_金額元新台幣_元: '4' }]), [['09', '01', '09-01-02-00', '速利 303', [0, 1, 2, 3, 4], '2023-04', '', 2023, 2023]]);
  assert.deepEqual(slimMoto([{ ...k, 廠牌型式: 'A', 重置價格_金額元新台幣: '5' }])[0].slice(4), [5, '2023-04', '', 2023, 2023]);
  assert.equal(slimTruck([{ ...k, 廠牌型式: 'B 26噸 底盤', 重置價格_金額元新台幣: '5', 修改原因: '廠代1，車價3萬+改裝0萬' }])[0][6], '只有底盤，不含車斗或車廂');
  assert.equal(slimTruck([{ ...k, 廠牌型式: 'B', 重置價格_金額元新台幣: '5', 修改原因: '廠代1，車價3萬+改裝12萬' }])[0][6], '含改裝 12 萬元');
  assert.equal(slimCar([{ ...k, 廠牌型式: '沒有價格' }]).length, 0);
});
test('資料缺少期間時用登錄年，不會出現 null', () => {
  const [c] = load({ base: 2026, b: ['甲'], s: ['乙'], c: [[0, 0, 0, '1', '甲 1499c.c.', [1, 1, 1, 1, 1], '2024-03', null, null]] });
  assert.deepEqual([c.from, c.last], [2024, 2024]);
});
test('照一般人的打法找車：沒打橫線、中文俗名、多打年份都找得到，完整相符的排前面', () => {
  const l = load({ b: ['Honda本田(國產)', 'Mazda馬自達(日本)', 'Benz賓士(德國)', 'TESLA(美國)', '三陽(國產)', 'Peugeot寶獅(法國)', '裕隆(國產)'], s: [''], c: [
    [0, 0, 0, '1', 'CR-V 1.5 S', 1, '2020-01', 2020, 2020], [0, 1, 0, '2', 'Mazda 3 20S', 1, '2020-01', 2020, 2020], [0, 1, 0, '3', 'CX-30 20S', 1, '2020-01', 2020, 2020],
    [0, 2, 0, '4', 'CLA180', 1, '2024-01', 2024, 2024], [0, 2, 0, '5', 'A180', 1, '2020-01', 2020, 2020], [0, 3, 0, '6', 'Model Y', 1, '2022-01', 2022, 2022],
    [0, 4, 0, '7', 'Tucson', 1, '2020-01', 2020, 2020], [0, 4, 0, '8', '新喜美 1.6', 1, '1998-01', 1998, 1999], [0, 5, 0, '9', '2008 GT', 1, '2020-01', 2020, 2020], [0, 6, 0, '10', '好馬:261DL', 1, '1999-01', 1999, 1999], [0, 2, 0, '11', 'C300 Hybrid', 1, '2020-01', 2020, 2020]] });
  const f = (q) => find(l, q).map((c) => c.model);
  for (const q of ['crv', 'CR V', 'cr-v', '2021 crv', '2021年 crv']) assert.deepEqual(f(q), ['CR-V 1.5 S'], q);
  for (const q of ['mazda3', '馬3', '馬自達3', '马自达3']) assert.deepEqual(f(q), ['Mazda 3 20S'], q);
  assert.deepEqual(f('特斯拉 modely'), ['Model Y']); assert.deepEqual(f('a180'), ['A180', 'CLA180']);
  assert.deepEqual(f('hyundai tucson'), ['Tucson']); assert.deepEqual(f('本田 civic'), ['新喜美 1.6']); assert.deepEqual(f('現代 喜美'), []);
  assert.deepEqual(f('寶獅 2008'), ['2008 GT']); assert.deepEqual(f('賓士 c300油電'), ['C300 Hybrid']); assert.deepEqual(f('2021'), []);
});
test('「3系列」找得到 320i；寫第幾代時照樣找，並註明官方沒有寫', () => {
  const l = load({ b: ['BMW(德國)', 'YAMAHA山葉(國產)'], s: [''], c: [[0, 0, 0, '1', '320i M Sport', 1, '2020-01', 2020, 2020], [0, 0, 0, '2', '520i', 1, '2020-01', 2020, 2020], [0, 0, 0, '3', 'M340i', 1, '2020-01', 2020, 2020], [0, 0, 0, '5', 'iX3 315hp', 1, '2020-01', 2020, 2020], [1, 1, 0, '4', '勁戰 125', 1, '2016-01', 2016, 2016]] });
  assert.deepEqual(find(l, 'bmw 3系列').map((c) => c.model).sort(), ['320i M Sport', 'M340i']);
  const r = search(l, '四代勁戰', { kind: 1 }); assert.equal(r.now.length, 1); assert.equal(r.gen, true); assert.equal(search(l, '勁戰', { kind: 1 }).gen, undefined);
});
