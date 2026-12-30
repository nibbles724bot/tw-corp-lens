import test from 'node:test';
import assert from 'node:assert/strict';
import { slimLienTpe, slimLienNtp, slimLienTnn, slimBoard } from '../scripts/slim.mjs';
import { slimTnn, shopDebtor } from '../scripts/lien-tnn.mjs';
import { partName } from '../scripts/lib.mjs';

const nt = (o) => ({ casetype: '動產抵押登記', caseno: '1', comaid: '82872427', comaname: '甲有限公司', combid: '05072925', combname: '中租迪和股份有限公司', casesyyyymmddroc: '20250101', caseeyyyymmddroc: '20350101', casetatol: '1000000', caseayyyymmddroc: '20250105', casecyyyymmddroc: ' ', casecanyyyymmddroc: ' ', ...o });
test('新北動產抵押：前面是債務人', () => {
  const [r] = slimLienNtp([nt()]);
  assert.deepEqual([r[0], r[2], r[3], r[4], r[6]], ['82872427', 0, '中租迪和股份有限公司', 1000000, '2035-01-01']);
});
test('新北附條件買賣：前面是債權人，不能把租賃公司當成債務人', () => {
  const [r] = slimLienNtp([nt({ casetype: '附條件買賣登記', comaid: '05072925', comaname: '中租迪和股份有限公司', combid: '82872427', combname: '甲有限公司' })]);
  assert.deepEqual([r[0], r[2], r[3]], ['82872427', 1, '中租迪和股份有限公司']);
});
test('同一張登記變更後只算一筆，留最新的內容', () => {
  const r = slimLienNtp([nt(), nt({ casetype: '動產抵押變更', casecyyyymmddroc: '20260301', caseeyyyymmddroc: '20400101' }), nt()]);
  assert.equal(r.length, 1);
  assert.deepEqual([r[0][1], r[0][6]], ['2026-03-01', '2040-01-01']);
});
test('任何一列已註銷就不列；同編號但不同公司的不受影響', () => {
  assert.equal(slimLienNtp([nt({ casecanyyyymmddroc: '20260101' }), nt({ casecyyyymmddroc: '20260301' })]).length, 0);
  assert.equal(slimLienNtp([nt({ casecanyyyymmddroc: '20260101' }), nt({ comaid: '22099131' })]).length, 1);
});
test('擔保品屬於第三人才標示；是債務人或債權人自己的不標，自然人不留姓名', () => {
  const t = { 登記編號: '動7', 登記核准日期: '1141205', 註銷日期: '尚無資料', 擔保類別: '動產抵押', 債務人統編: '82872427', 債務人名稱: '甲有限公司', 擔保權人名稱: '丙租賃股份有限公司', 擔保債權金額: '6417000.0000', 擔保債權金額幣別: 'NTD', 標的物種類: '機器設備或工具', 標的物總金額: '2400000.0000', 標的物價格幣別: 'NTD' };
  const own = (n) => slimLienTpe([{ ...t, 標的物所有人名稱: n }])[0].slice(10);
  assert.deepEqual(own('乙有限公司'), ['乙有限公司', 2400000]);
  assert.deepEqual(['甲有限公司', '丙租賃股份有限公司', '尚無資料', '王小明'].map((n) => own(n)[0]), ['', '', '', '個人']);
  assert.equal(slimLienNtp([nt({ ownername: '乙有限公司' })])[0][10], '乙有限公司');
  assert.equal(slimLienNtp([nt()])[0][10], '');
});
test('台北：已註銷不列、非台幣不寫金額、自然人債權人不留姓名', () => {
  const t = { 登記編號: '動1', 登記核准日期: '1150101', 變更核准日期: '尚無資料', 註銷日期: '尚無資料', 擔保類別: '動產抵押', 契約啟始日期: '1150101', 契約終止日期: '1250101', 債務人統編: '82872427', 擔保權人名稱: '王小明', 擔保權人統編: '尚無資料', 擔保債權金額: '500.0000', 擔保債權金額幣別: 'USD', 標的物種類: '機器設備或工具' };
  const [r] = slimLienTpe([t]);
  assert.deepEqual([r[3], r[4], r[9]], ['個人', 0, '機器設備或工具']);
  assert.equal(slimLienTpe([{ ...t, 註銷日期: '1150601' }]).length, 0);
});
test('台南：只收公司，不收商號與個人；兩種日期寫法都讀得懂', () => {
  const r = slimLienTnn([{ 核准日期: '20231002', 證明書編號: '7', 債務人: '夏晶股份有限公司', 抵押權人: '國際票券金融股份有限公司' }, { 核准日期: '1130301', 證明書編號: '8', 債務人: '乙有限公司', 抵押權人: '高雄銀行股份有限公司' }, { 核准日期: '20231003', 證明書編號: '9', 債務人: '祥鶴實業社負責人某某', 抵押權人: '中租迪和股份有限公司' }]);
  assert.deepEqual(r.map((x) => x[1]), ['2023-10-02', '2024-03-01']);
});
test('董監事：只留董事與監察人，不收經理人與大股東', () => {
  const b = (t) => ({ 公司代號: '1101', 資料年月: '11511', 職稱: t, 姓名: '甲', 目前持股: '10', 設質股數: '0' });
  assert.deepEqual(slimBoard([b('董事長本人'), b('大股東本人'), b('獨立董事本人'), b('總經理本人')]).map((x) => x[2]), ['董事長', '獨立董事']);
});
test('來源名稱：動產擔保標縣市，不會標成營業中', () => assert.equal(partName('lien_A'), '台北市'));
test('判決查詢網址：公司全名正確編碼', async () => {
  const { courtUrl } = await import('../site/lib/risk.js');
  const q = new URL(courtUrl('甲&乙股份有限公司')).searchParams;
  assert.equal(q.get('kw'), '甲&乙股份有限公司');
  assert.equal(q.get('judtype'), 'JUDBOOK');
});
test('索取訊息：有公司名、統編與每一項文件；沒有統編時不留空括號', async () => {
  const { askText, ASK_FOR } = await import('../site/lib/risk.js');
  const t = askText('甲有限公司', '82872427');
  assert.ok(t.includes('甲有限公司（統編 82872427）') && ASK_FOR.every((a) => t.includes(a.name)));
  assert.ok(!askText('甲有限公司', '').includes('統編'));
});

test('台南動產擔保：商號寫成「○○企業社負責人某某」，只留商號名稱', () => {
  assert.equal(shopDebtor('甲乙企業社負責人王小明'), '甲乙企業社');
  assert.equal(shopDebtor('甲乙工程行負責人:王小明'), '甲乙工程行');
  assert.equal(shopDebtor('甲乙商行'), '甲乙商行');
  assert.equal(shopDebtor('王小明'), '');
  assert.equal(shopDebtor('甲乙有限公司負責人王小明'), '');
  const r = slimTnn([{ 核准日期: '20231002', 證明書編號: '7', 債務人: '甲乙企業社負責人王小明', 抵押權人: '和潤企業股份有限公司' }, { 核准日期: '20231002', 證明書編號: '8', 債務人: '王小明', 抵押權人: '和潤企業股份有限公司' }]);
  assert.equal(r.length, 1); assert.equal(r[0][0], 's:甲乙企業社'); assert.equal(r[0][8], '7');
  assert.ok(!JSON.stringify(r).includes('王小明'));
});
