import test from 'node:test';
import assert from 'node:assert/strict';
import { addrKey } from '../scripts/lib.mjs';
import { diff, nameHolder, endedKin, slimReg, slimMonth } from '../scripts/bulk.mjs';
import { odsRows, slimNhi, slimBad } from '../scripts/slim.mjs';
import { riskSignals, healthScore, regOk, EV, POINTS } from '../site/lib/risk.js';
import { tidy } from '../site/lib/normalize.js';
import { reconcile } from '../site/lib/reconcile.js';
const today = '2026-12-28', keys = (x) => riskSignals({ today, tax: { status: 0 }, ...x }).map((s) => s.key);

test('地址鍵：寫法不同視為同一處，搬家才算變更', () => {
  assert.equal(addrKey('臺北市中山區民權里３鄰中山北路一段37號之1（2樓）'), addrKey('台北市中山區中山北路1段37-1號5樓'));
  assert.equal(addrKey('桃園縣中壢市中正路5號'), addrKey('桃園市中壢區中正路5號'));
  assert.equal(addrKey('台中市大里區大里街105號').split('|')[1], '大里街105號');
  assert.notEqual(addrKey('新北市八里區中華路1段37號'), addrKey('新北市八里區中華路1段39號'));
});
test('變更比對：沒有前一筆、缺字、微幅資本變動都不猜', () => {
  const a = ['1', '2025-01-01', 1000000, '王小明', '台北市中山區|甲路1號'], b = (o) => ['1', '2026-01-01', o.cap ?? 1000000, o.rep ?? '王小明', o.addr ?? a[4]];
  assert.equal(diff(undefined, a), 0);
  assert.equal(diff(a, b({})), 0);
  assert.equal(diff(a, b({ rep: '王小□' })), 0);
  assert.equal(diff(a, b({ cap: 1005000 })), 0);
  assert.equal(diff(a, b({ cap: 9000000, rep: '李大華', addr: '新北市八里區|乙路2號' })), EV.up | EV.rep | EV.addr | EV.zone);
  assert.equal(diff(a, b({ cap: 500000, addr: '台北市中山區|丙路3號' })), EV.down | EV.addr);
});
test('欄位名稱改了要報錯，不能默默變成空資料', () => {
  assert.throws(() => slimReg([{ 統編: '1' }]), /缺少/);
  assert.throws(() => slimMonth([{ 統一編號: '22099131' }], 'chg'), /缺少/);
});
test('健保與停權清單：補回統編開頭的 0，不留個人資料', () => {
  const xml = '<table:table-row><table:table-cell><text:p>年月</text:p></table:table-cell><table:table-cell><text:p>單位名稱</text:p></table:table-cell><table:table-cell><text:p>統一編號</text:p></table:table-cell><table:table-cell><text:p>註銷生效日</text:p></table:table-cell></table:table-row><table:table-row><table:table-cell><text:p>202611</text:p></table:table-cell><table:table-cell><text:p>甲&amp;乙有限公司</text:p></table:table-cell><table:table-cell><text:p>4541302</text:p></table:table-cell><table:table-cell><text:p>20261113</text:p></table:table-cell></table:table-row>';
  assert.deepEqual(slimNhi(odsRows(xml)), [['04541302', '2026-11-13', '甲&乙有限公司']]);
  const bad = slimBad({ Rvlmd_List: { Rvlmd: [{ Corporation_Number: 4541302, Effective_Date: '1151225 00:00', Expire_Date: '1160324 23:59', GPA101_Caluse: '11 違反第六十五條規定轉包者', Supplier_Principal: '某某某' }] } });
  assert.deepEqual(bad[0].slice(0, 4), ['04541302', '2026-12-25', '2027-03-24', '違反第六十五條規定轉包者']);
  assert.ok(!JSON.stringify(bad).includes('某某某'));
});
test('登記狀態：命令解散、廢止、破產都不算正常', () => {
  assert.ok(regOk('核准設立') && regOk('核准登記'));
  for (const s of ['核准設立,但已命令解散', '廢止', '破產', '解散']) { assert.ok(!regOk(s)); assert.deepEqual(keys({ biz: { reg: [s, 1, 1, '2001-01-01'] } }), ['registry']); }
});
test('未上市櫃訊號：年資、經營者、資本、停權', () => {
  const reg = ['核准設立', 1, 1, '2010-01-01'];
  assert.deepEqual(keys({ biz: { reg } }), []);
  assert.deepEqual(keys({ biz: { reg: ['核准設立', 1, 1, '2026-06-01'] } }), ['young']);
  assert.deepEqual(keys({ biz: { reg: ['核准設立', 1, 1, '2024-06-01'] } }), ['newish']);
  assert.deepEqual(keys({ biz: { reg, ev: [['2026-05-01', EV.rep | EV.zone]] } }), ['repMove']);
  assert.deepEqual(keys({ biz: { reg, ev: [['2026-05-01', EV.rep], ['2026-02-01', EV.rep]] } }), ['repMany']);
  assert.deepEqual(keys({ biz: { reg, ev: [['2020-05-01', EV.rep]] } }), []);
  assert.deepEqual(keys({ biz: { reg, ev: [['2026-05-01', EV.up, 1e6, 9e6]] } }), ['capUp']);
  assert.deepEqual(keys({ biz: { reg, ev: [['2026-05-01', EV.up, 1e6, 2e6]] } }), []);
  assert.deepEqual(keys({ code: '1234', biz: { ev: [['2026-05-01', EV.rep]] } }), [], '上市櫃公司換董事長另有公告，不重複列');
  assert.deepEqual(keys({ biz: { reg, bad: [['2026-01-01', '2026-12-27', 'x', 'y', 'z']] } }), [], '停權期滿不列');
  assert.deepEqual(keys({ biz: { reg, bad: [['2026-01-01', '2027-12-27', 'x', 'y', 'z']] } }), ['pccBad']);
  for (const k of ['young', 'newish', 'repMove', 'repMany', 'repOnce', 'capUp', 'capDown', 'nhi', 'noInvoice', 'pccBad', 'osha']) assert.ok(POINTS[k], k);
});
test('未上市櫃公司的資料類別不把重大訊息算成缺漏', () => {
  const h = healthScore([], { tax: { status: 0 }, biz: { reg: ['核准設立'] }, history: '2013-02', ban: '1', today });
  assert.equal(h.total, 6); assert.equal(h.cover.length, 5); assert.deepEqual(h.missing, ['財務報表']);
});
test('來源核對：股份有限公司用實收資本額和稅籍比', () => {
  const c = (paid, cap) => reconcile({ name: '甲股份有限公司', tax: { name: '甲股份有限公司', capital: 5e6, status: 0 }, reg: { capital: cap, paid } }).map((x) => x.type);
  assert.deepEqual(c(5e6, 1e8), []); assert.deepEqual(c(9e6, 1e8), ['capital-tax']);
});
test('標點整理只動標點與空白，文字與數字不變', () => {
  assert.equal(tidy('未達基本工資;'), '未達基本工資');
  assert.equal(tidy('1.甲法第2條。;2.乙法第3條'), '1.甲法第2條。2.乙法第3條');
  assert.equal(tidy('出勤情形至 分鐘為止;\n延長工時'), '出勤情形至分鐘為止；延長工時');
  assert.equal(tidy('Sophie HONG 2006-7'), 'Sophie HONG 2006-7');
  assert.equal(tidy('罰鍰1,200,000元'), '罰鍰1,200,000元');
  const raw = '營造安全衛生設施標準第19條第1項 \n暨職業安全衛生法第6條第1項;罰30,000元', strip = (x) => x.replace(/[\s;；,，]/g, '');
  assert.equal(strip(tidy(raw)), strip(raw));
});
test('統編中間有連字號時，不會把後四碼當成股票代號', async () => {
  const { banIn, createResolver } = await import('../site/lib/search.js');
  assert.equal(banIn('8287-2427'), '82872427'); assert.equal(banIn('8287 2427'), '82872427');
  const find = createResolver([{ id: '1', ban: '22178368', code: '2427', name: '三商電腦股份有限公司', short: '三商電' }]);
  assert.equal(find('8287-2427').how, 'none'); assert.equal(find('三商電 2427').how, 'code'); assert.equal(find('2427').how, 'code');
});

test('改名與改組織；舊格式清冊沒有名稱就不判斷', () => {
  const r = (name) => ['1', '2025-01-01', 1000000, '王小明', '台北市中山區|甲路1號', name];
  assert.equal(diff(r('甲乙有限公司'), r('丙丁有限公司')), EV.name);
  assert.equal(diff(r('甲乙有限公司'), r('甲乙股份有限公司')), EV.org);
  assert.equal(diff(r('甲乙有限公司'), r('甲□有限公司')), 0);
  assert.equal(diff(r(undefined), r('甲乙有限公司')), 0);
});

test('依當時的名稱找統編', () => {
  // A 從 2013 年前就叫甲乙，2020 年改叫丙丁；B 在 2022 年設立，沿用甲乙這個名稱。
  const h = nameHolder(new Map([['A', [['甲乙有限公司', '2014-01-01', false], ['丙丁有限公司', '2020-05-01', false]]], ['B', [['甲乙有限公司', '2022-03-01', true]]], ['C', [['戊己有限公司', '2014-01-01', false]]], ['D', [['戊己有限公司', '2015-01-01', false]]]]));
  assert.equal(h('甲乙有限公司', '2013-06-01').ban, 'A');
  assert.equal(h('甲乙有限公司', '2021-01-01').ban, 'A', '改名後才公布的，仍是原來那家');
  assert.equal(h('甲乙有限公司', '2023-01-01').ban, 'B');
  assert.equal(h('甲乙有限公司').ban, '', '沒有日期、又有兩家用過，就不猜');
  assert.equal(h('丙丁有限公司', '2019-01-01').ban, '', '當時還沒改成這個名稱');
  assert.equal(h('戊己有限公司', '2018-01-01').ban, '');
  assert.equal(h('庚辛有限公司', '2018-01-01').known, false);
  const d = nameHolder(new Map([['E', [['壬癸有限公司', '2014-01-01', false]]], ['F', [['壬癸有限公司', '2014-06-01', false]]]]), new Map([['E', '2015-03-31']]));
  assert.equal(d('壬癸有限公司', '2018-01-01').ban, 'F', '另一家已經解散');
});

test('代表人同名、同一門牌的已結束公司', () => {
  const at = '台北市中山區|甲路1號', reps = new Map([['A', ['王小明', '2020-01-01', at]], ['B', ['王小明', '2019-01-01', at]], ['C', ['王小明', '2019-01-01', '台北市中山區|乙路2號']], ['D', ['王小明', '2019-01-01', '']], ['E', ['王小明', '2021-01-01', at]]]);
  const r = endedKin(reps, new Map([['B', '2019-12-01'], ['C', '2019-12-01'], ['D', '2019-12-01']]), (b) => b !== 'E');
  assert.deepEqual([...r], [['A', ['B']]]);
});
