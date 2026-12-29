import test from 'node:test';
import assert from 'node:assert/strict';
import { dealRow, plan, issuesAfter, rocNum } from '../scripts/deals.mjs';
import { H, G, PING, noteBits, noteTexts, OTHER_TEXT, landType, roadOf, roadKey, skipReasons, summary, pickDeals, halves, ageOf, floors, alike, topRoads } from '../site/lib/deals.js';

// 欄位與數值取自官方檔案（台北市，115 年第 3 季）
const base = { 鄉鎮市區: '內湖區', 交易標的: '房地(土地+建物)+車位', 土地位置建物門牌: '臺北市內湖區民權東路六段１２３巷２１弄１號五樓', 土地移轉總面積平方公尺: '21.56', 交易年月日: '1150501', 交易筆棟數: '土地1建物1車位1', 總樓層數: '七層', 建物型態: '華廈(10層含以下有電梯)', 主要用途: '住家用', 建築完成年月: '1150323', 建物移轉總面積平方公尺: '55.95', '建物現況格局-房': '2', '建物現況格局-廳': '1', '建物現況格局-衛': '1', 總價元: '17760000', 單價元平方公尺: '376482', 車位移轉總面積平方公尺: '13.77', 車位總價元: '1880000', 備註: '', 編號: 'A1', 電梯: '有' };
const land = { 鄉鎮市區: '萬華區', 交易標的: '土地', 土地位置建物門牌: '龍山段一小段649地號', 土地移轉總面積平方公尺: '6.43', 都市土地使用分區: '商', 交易年月日: '1150601', 交易筆棟數: '土地1建物0車位0', 總價元: '3120000', 單價元平方公尺: '485226', 備註: '', 編號: 'A2' };

test('實價登錄一列轉成精簡格式，單價沿用官方已扣車位的數字', () => {
  const [id, city, dist, k, r] = dealRow(base, '台北市');
  assert.deepEqual([id, city, dist, k], ['A1', '台北市', '內湖區', 0]);
  assert.equal(r[H.a], '民權東路六段123巷21弄1號五樓');
  assert.deepEqual([r[H.d], r[H.t], r[H.p], r[H.u], r[H.k], r[H.r], r[H.y], ageOf(r)], [20260501, 1, 17760000, 376482, 1, '2-1-1', 202603, 0]);
  assert.ok(Math.abs((r[H.p] - r[H.c]) / (55.95 - 13.77) - r[H.u]) < 1);
  const g = dealRow(land, '台北市')[4];
  assert.deepEqual([g[G.a], g[G.t], g[G.l], g[G.u]], ['龍山段一小段649地號', 1, 6.43, 485226]);
  assert.equal(dealRow({ ...base, 交易標的: '車位' }, '台北市'), null);
  assert.equal(dealRow({ ...base, 交易年月日: '' }, '台北市'), null);
  assert.equal(rocNum('1151399'), 0);
});
test('只有官方欄位或備註寫明的才不計入，並附原因', () => {
  const of = (x) => skipReasons(dealRow({ ...base, ...x }, '台北市')[4]);
  assert.deepEqual(of({}), []);
  assert.deepEqual(of({ 備註: '陽臺外推；頂樓加蓋；預售屋、或土地及建物分件登記案件；' }), []);
  assert.deepEqual(of({ 備註: '親友、員工、共有人或其他特殊關係間之交易；' }), ['親友或特殊關係間的交易']);
  assert.deepEqual(of({ 車位總價元: '0' }), ['總價含車位但沒有拆開']);
  assert.deepEqual(of({ 車位總價元: '0', 建物型態: '透天厝' }), []);
  assert.deepEqual(of({ 單價元平方公尺: '' }), ['官方沒有列單價']);
  // 道路用地本來就多是公設保留地，同類相比不排除；其他分區才排除。
  const g = (z) => skipReasons(dealRow({ ...land, 都市土地使用分區: z, 備註: '包含公共設施保留地用地；' }, '台北市')[4], true);
  assert.deepEqual(g('都市：其他:道路用地(公共設施用地)'), []); assert.deepEqual(g('住'), ['含公共設施保留地']);
});
test('自由文字備註可能有人名，只標示有備註、不收內容', () => {
  const m = noteBits('112年3月1日原權利人王小明讓渡予李大同預售屋、或土地及建物分件登記案件；');
  assert.ok(m & OTHER_TEXT); assert.ok(!noteTexts(m).join().includes('王小明'));
  assert.equal(noteBits('其他增建；含租約；') & OTHER_TEXT, 0);
  const r = JSON.stringify(dealRow({ ...base, 備註: '原權利人王小明' }, '台北市'));
  assert.ok(!r.includes('王小明'));
});
test('分區與路名判讀', () => {
  assert.deepEqual(['住', '商', '工', '農', '第三種住宅區', '丁種建築用地', '農牧用地', '甲種建築用地', '公園用地(公共設施用地)', '保護區', '住宅區、道路用地'].map(landType), [0, 1, 2, 3, 0, 2, 3, 4, 5, 7, 6]);
  assert.equal(roadOf('光復南路692巷18號三樓'), '光復南路'); assert.equal(roadOf('台灣大道三段301號'), '台灣大道三段');
  assert.equal(roadOf('福和段二小段244地號', true), '福和段二小段'); assert.equal(roadOf('中四巷3號'), '中四巷');
  assert.deepEqual(['興福寮88巷19號六樓', '永平里11鄰延平北路五段33號', '永平里81號', '88號'].map((x) => roadOf(x)), ['興福寮', '延平北路五段', '永平里', '']);
  assert.deepEqual(['國家公園區', '林業用地', '園道用地', '行水區', '養殖用地', '住宅區、保護區'].map(landType), [6, 7, 5, 5, 6, 6]);
  assert.equal(roadKey('臺北市大安區和平東路 2段', '台北市大安區'), '和平東路二段'); assert.equal(roadKey('中正路'), '中正路');
});
test('筆數太少不給數字；中間值與範圍正確', () => {
  assert.deepEqual(summary([1, 2, 3, 4]), { n: 4 });
  assert.deepEqual(summary([50, 10, 20, 40, 30]), { n: 5, mid: 30, low: 20, high: 40 });
  const mk = (d, u, a) => { const r = dealRow(base, '台北市')[4]; r[H.d] = d; r[H.u] = u; r[H.a] = a; return r; };
  const rows = [mk(20260101, 100, '甲路1號'), mk(20260701, 200, '甲路2號'), mk(20240101, 300, '甲路3號'), mk(20260801, 0, '甲路4號'), mk(20260801, 5, '乙路4號')];
  const p = pickDeals(rows, { road: '甲路', from: 20250101 });
  assert.deepEqual([p.use.length, p.skip.length], [2, 1]);
  assert.deepEqual(halves(p.use).map((x) => [x[0], x[1].n]), [['2026 上半年', 1], ['2026 下半年', 1]]);
  assert.ok(Math.abs(PING - 3.305785) < 1e-9);
  const five = [1, 2, 3, 4, 5].map((i) => mk(20260101, 100, `甲路${i}號`)).concat([mk(20260101, 100, '甲路二段1號')]);
  assert.deepEqual(topRoads(five).map(([k, v]) => [k, v.length]), [['甲路', 6]]);
  const p1 = five[0][H.b] / PING; assert.deepEqual([alike(five, p1).length, alike(five, p1 * 2).length], [6, 0]);
});
test('樓層國字轉數字', () => assert.deepEqual(['一層', '五層', '十層', '十四層', '二十層', '三十四層', '一百零一層', '一百一十層', '', '全'].map(floors), [1, 5, 10, 14, 20, 34, 101, 110, 0, 0]));
test('季別與補充檔的期別', () => {
  assert.deepEqual(plan('2026-12-29').slice(0, 5), ['115S4', '115S3', '115S2', '115S1', '114S4']);
  assert.deepEqual(issuesAfter('115S3', '2026-11-11'), ['20261001', '20261011', '20261021', '20261101', '20261111']);
  assert.deepEqual(issuesAfter('115S4', '2027-01-12'), ['20270101', '20270111']);
});
