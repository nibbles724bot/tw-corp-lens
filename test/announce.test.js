// 測試資料的公司與賣方都是虛構的；格式仿照公開資訊觀測站的重大訊息。
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAnnouncement, markDuplicates, totals, classify, parseTotal, parseEventDates, splitItems, parseActor } from '../site/lib/announce.js';

let n = 0;
const ann = (o = {}) => {
  const { event = '115/01/15', amount = '新台幣600,000,000元', vendor = '虛構機械股份有限公司', extra = '', subject = '公告本公司取得機器設備', ...rest } = o;
  return parseAnnouncement({
    code: '0001', company: '虛構電子', market: 'sii', date: '2026-01-15', time: '15:00:00', seq: ++n, subject, eventDate: '1150115', url: 'https://example.invalid/',
    body: `1.標的物之名稱及性質（如坐落XX市XX段XX小段XX地號土地）:機器設備\n2.事實發生日:${event}\n3.交易單位數量（如XX平方公尺，折合XX坪）、每單位價格及交易總金額:\n交易單位數量:1批;每單位價格:不適用;交易總金額:${amount}\n4.交易相對人及其與公司之關係（交易相對人如屬自然人，且非公司之關係人者，得免揭露其姓名）:\n${vendor};與公司之關係:無\n5.其他敘明事項:${extra}`,
    ...rest,
  });
};
const status = (...l) => markDuplicates(l).map((a) => a.status);

test('解析固定欄位', () => {
  const a = ann({ event: '114/12/22~115/1/15' });
  assert.equal(a.kind, 'equip');
  assert.deepEqual([a.start, a.end, a.range, a.cumulative], ['2025-12-22', '2026-01-15', true, true]);
  assert.deepEqual([a.amount, a.currency], [600000000, 'TWD']);
  assert.equal(a.counterparty, '虛構機械股份有限公司');
});

test('滾動累計：起日相同、期間延長、金額變大，只算最後一則', () => {
  const l = [
    ann({ event: '114/12/01~115/01/10', amount: '新台幣500,000,000元', date: '2026-01-10' }),
    ann({ event: '114/12/01~115/02/10', amount: '新台幣700,000,000元', date: '2026-02-10' }),
    ann({ event: '114/12/01~115/03/10', amount: '新台幣900,000,000元', date: '2026-03-10' }),
  ];
  const m = markDuplicates(l);
  assert.deepEqual(m.map((a) => a.status), ['superseded', 'superseded', 'counted']);
  assert.equal(m[0].supersededBy, m[1].id);
  assert.equal(totals(m).TWD.sum, 900000000);
});

test('【踩過的坑】期間被累計公告涵蓋的單筆交易不可刪除', () => {
  // 已公告部分依規定免再計入累計，所以被涵蓋的單筆通常是另一筆真的交易。
  const single = ann({ event: '115/01/15', amount: '新台幣600,000,000元', date: '2026-01-15' });
  const cumul = ann({ event: '114/12/01~115/02/10', amount: '新台幣650,000,000元', date: '2026-02-10' });
  const m = markDuplicates([single, cumul]);
  assert.deepEqual(m.map((a) => a.status), ['counted', 'review']);
  assert.equal(m[1].reviewWith, single.id);
  assert.equal(totals(m).TWD.sum, 1250000000);
});

test('【踩過的坑】同賣方、同金額、不同日期是兩筆交易', () => {
  assert.deepEqual(status(ann({ event: '115/01/15' }), ann({ event: '115/03/20', date: '2026-03-20' })), ['counted', 'counted']);
});

test('【踩過的坑】同賣方、同日、同金額只標待核對，不排除', () => {
  const m = markDuplicates([ann(), ann({ time: '15:05:00' })]);
  assert.deepEqual(m.map((a) => a.status), ['counted', 'review']);
  assert.equal(totals(m).TWD.sum, 1200000000);
});

test('不同賣方的滾動區間互不影響', () => {
  assert.deepEqual(status(
    ann({ event: '114/12/01~115/01/10' }),
    ann({ event: '114/12/01~115/02/10', vendor: '另一虛構設備有限公司', date: '2026-02-10', amount: '新台幣900,000,000元' })), ['counted', 'counted']);
});

test('賣方空白時不去重', () => {
  assert.deepEqual(status(ann({ event: '114/12/01~115/01/10', vendor: '' }), ann({ event: '114/12/01~115/02/10', vendor: '', date: '2026-02-10' })), ['counted', 'counted']);
});

test('起日相同但累計變小：待核對', () => {
  assert.deepEqual(status(ann({ event: '114/12/01~115/01/10', amount: '新台幣9億元' }), ann({ event: '114/12/01~115/02/10', amount: '新台幣5億元', date: '2026-02-10' })), ['counted', 'review']);
});

test('原文寫明含／不含前次公告', () => {
  const a = () => ann({ event: '115/01/15', amount: '新台幣5億元' });
  const b = (extra) => ann({ event: '114/12/01~115/02/10', amount: '新台幣9億元', date: '2026-02-10', extra });
  assert.deepEqual(status(a(), b('上述金額包含前次已公告金額')), ['superseded', 'counted']);
  assert.deepEqual(status(a(), b('上述金額不包含前次已公告金額')), ['counted', 'counted']);
});

test('更正公告取代原公告，且只取代最近一則', () => {
  const l = [ann(), ann({ time: '15:10:00' }), ann({ time: '16:00:00', subject: '更正公告本公司取得機器設備', amount: '新台幣610,000,000元' })];
  const m = markDuplicates(l);
  assert.deepEqual(m.map((a) => a.status), ['counted', 'superseded', 'counted']);
});

test('更正公告事實發生日不同就不取代', () => {
  assert.deepEqual(status(ann(), ann({ subject: '更正公告本公司取得機器設備', event: '115/02/15', date: '2026-02-15' })), ['counted', 'counted']);
});

test('母子公司各自公告同一筆，只算一次', () => {
  const m = markDuplicates([
    ann({ code: '0002', company: '虛構測試' }),
    ann({ subject: '代子公司虛構測試公告取得機器設備', time: '16:00:00' }),
  ]);
  assert.deepEqual(m.map((a) => a.status), ['superseded', 'counted']);
});

test('排除數在輸入順序改變時不變', () => {
  const l = [ann({ event: '114/12/01~115/01/10', date: '2026-01-10' }), ann({ event: '114/12/01~115/02/10', date: '2026-02-10' }), ann({ event: '115/01/05', date: '2026-01-05' })];
  assert.deepEqual(totals(markDuplicates(l)), totals(markDuplicates([...l].reverse())));
});

test('金額：單位、幣別、折合、抓不到', () => {
  assert.equal(parseTotal('總計新台幣1,615,416仟元').value, 1615416000);
  assert.equal(parseTotal('交易總金額:新台幣12.33億元').value, 1233000000);
  assert.equal(parseTotal('每單位價格:美金100元;交易總金額:美金16,850,000元').value, 16850000);
  assert.deepEqual([parseTotal('交易總金額:美金1,000元(折合新台幣約32,000元)')].map((x) => [x.value, x.currency]), [[32000, 'TWD']]);
  assert.equal(parseTotal('交易總金額:16,850,000 美元').currency, 'USD');
  assert.equal(parseTotal('交易總金額:詳附件'), null);
  assert.equal(parseTotal('每單位價格:新台幣5,000元'), null);
  assert.equal(parseTotal('交易總金額:123,456,789'), null); // 沒寫幣別
});

test('事實發生日格式', () => {
  assert.deepEqual(parseEventDates('115/11/19~115/12/24'), { start: '2026-11-19', end: '2026-12-24', range: true });
  assert.deepEqual(parseEventDates('民國115年1月5日至115年2月6日'), { start: '2026-01-05', end: '2026-02-06', range: true });
  assert.deepEqual(parseEventDates('1150105'), { start: '2026-01-05', end: '2026-01-05', range: false });
});

test('分類', () => {
  assert.equal(classify('公告本公司取得機器設備'), 'equip');
  assert.equal(classify('公告本公司依取得或處分資產處理準則取得供營業使用之設備'), 'equip');
  assert.equal(classify('公告本公司處分機器設備'), null);
  assert.equal(classify('公告本公司董事會決議資本支出案'), 'capex');
  assert.equal(classify('公告本公司董事會決議興建新竹廠房'), 'plant');
  assert.equal(classify('公告本公司董事會決議終止擴廠計畫'), null);
  assert.equal(classify('公告本公司召開法人說明會'), null);
});

test('題號不會被內文數字誤導', () => {
  assert.deepEqual(splitItems('1.名稱:A 2.日期:115.1.5 金額 3.5 億\n3.其他:無').map((i) => i.no), [1, 2, 3]);
});

test('子公司名稱', () => {
  assert.equal(parseActor('代子公司虛構測試公告取得機器設備', '母'), '虛構測試');
  assert.equal(parseActor('代子公司Fake Mexico, S.A. de C.V.公告取得營業用設備', '母'), 'Fake Mexico, S.A. de C.V.');
  assert.equal(parseActor('公告本公司取得機器設備', '母'), '母');
});

// 以下節錄自 2026 年公開資訊觀測站的真實重大訊息，用來確認解析規則對得上官方格式。
const real = (subject, deal, party, event) => parseAnnouncement({
  code: '0000', company: '原公司', market: '上市', date: '2026-12-24', time: '15:00:00', subject, eventDate: '',
  body: `1.標的物之名稱及性質（如坐落台中市北區ＸＸ段ＸＸ小段土地）:\n機器設備\n2.事實發生日:${event}\n3.董事會通過日期: 不適用\n4.其他核決日期:\n核決層級:董事長\n民國115年12月24日\n5.交易單位數量（如ＸＸ平方公尺，折合ＸＸ坪）、每單位價格及交易總金額:\n${deal}\n6.交易相對人及其與公司之關係（交易相對人如屬自然人，且非公司之關\n係人者，得免揭露其姓名）:\n${party}\n7.交易相對人為關係人者，並應公告選定關係人為交易對象之原因及前次移轉之\n所有人:\n不適用\n8.交易標的最近五年內所有權人曾為公司之關係人者:\n不適用`,
});
test('真實格式：代子公司、折合新台幣仟元', () => {
  const a = real('代子公司TRIPOD VIETNAM (CHAUDUC) ELECTRONIC COMPANY LIMITED公告取得機器設備', '交易數量一批。\n交易總金額折合新台幣511,741仟元。', '交易相對人：廣德東威科技有限公司\n與公司之關係：無', '115/12/24~115/12/24');
  assert.deepEqual([a.amount, a.counterparty, a.actor, a.range], [511741000, '廣德東威科技有限公司', 'TRIPOD VIETNAM (CHAUDUC) ELECTRONIC COMPANY LIMITED', false]);
});
test('真實格式：一個月累計區間', () => {
  const a = real('代子公司慶鼎精密電子(淮安)有限公司公告取得機器設備', '交易數量:一批\n交易總金額:新台幣1,233,405,904元', '交易相對人:NANJING TA LIANG TECHNOLOGY CO., LTD.\n與公司之關係:無', '115/11/19~115/12/24');
  assert.deepEqual([a.amount, a.counterparty, a.cumulative, a.actor], [1233405904, 'NANJING TA LIANG TECHNOLOGY CO., LTD.', true, '慶鼎精密電子(淮安)有限公司']);
});
test('真實格式：寫明累計訂單總金額，相對人後接「非關係人」', () => {
  const a = real('本公司訂購機器設備公告', '一批，總計新台幣1,615,416仟元\n(依上述事實發生日期累計訂單總金額)', 'Nikko-Materials Co., Ltd，非關係人', '115/8/25~115/12/24');
  assert.deepEqual([a.kind, a.amount, a.counterparty, a.start, a.end], ['equip', 1615416000, 'Nikko-Materials Co., Ltd', '2026-08-25', '2026-12-24']);
});
test('真實格式：相對人後接「與公司關係」', () => {
  const a = real('公告本公司取得機器設備', '交易數量：一批\n交易總金額：折合新台幣約16,939,561,072元', 'APPLIED MATERIALS SOUTH EAST ASIA PTE. LTD.，與公司關係：無。', '115/7/14~115/7/14');
  assert.deepEqual([a.amount, a.counterparty], [16939561072, 'APPLIED MATERIALS SOUTH EAST ASIA PTE. LTD.']);
});
test('官方欄位「前已就同一件事件發布」：填了日期才視為同一事件', () => {
  const prior = (v) => ann({ event: '115/02/10', date: '2026-02-10', amount: '新台幣700,000,000元', extra: '無\n6.前已就同一件事件發布重大訊息日期:' + v });
  assert.deepEqual(status(ann(), prior('115/01/15')), ['superseded', 'counted']);
  assert.deepEqual(status(ann(), prior('不適用')), ['counted', 'counted']);
  assert.deepEqual(status(ann(), prior('115/01/16')), ['counted', 'counted']);
});

test('寫明交易總金額的優先於年租金合計', () => {
  const t = parseTotal('交易單位數量:4,200平方公尺\n每單位價格:土地年租金新台幣3,771,432元(未稅)、\n廠房及設備年租金新台幣654,519元(未稅),\n合計年租金共新台幣4,425,951元(未稅)\n交易總金額:使用權資產為新台幣86,263,873元');
  assert.equal(t.value, 86263873);
});
test('工程契約的總金額寫在契約主要內容', () => {
  const raw = (c) => ({ code: '3711', company: '日月光投控', market: '上市', date: '2026-12-28', time: '142910', seq: 25, subject: '代子公司矽品精密工業(股)公司公告取得廠務工程', body: `1.契約種類:廠務工程\n2.事實發生日:115/11/6~115/12/28\n3.契約相對人及其與公司之關係:\n聯純科技股份有限公司，\n與公司關係：無\n4.契約主要內容（含契約總金額、預計參與投入之金額及契約起迄日期）\n、限制條款及其他重要約定事項:\n${c}` });
  const a = parseAnnouncement(raw('總金額：NTD 524,709,500；\n契約起迄日期：115年11月6日至117年12月15日'));
  assert.deepEqual([a.amount, a.currency, a.counterparty], [524709500, 'TWD', '聯純科技股份有限公司']);
  assert.equal(parseAnnouncement(raw('違約金每日新台幣1,000元')).amount, null);
});
