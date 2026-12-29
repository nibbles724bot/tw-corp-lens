import test from 'node:test';
import assert from 'node:assert/strict';
import { riskSignals, ratios } from '../site/lib/risk.js';
import { riskOf } from '../site/lib/announce.js';
import { reconcile } from '../site/lib/reconcile.js';
import { mapTenders } from '../site/lib/tenders.js';
import { parseCsv, normalizeAnn, penaltyKey } from '../scripts/lib.mjs';

const f = { year: 115, quarter: 3, assets: 1000, currentAssets: 300, currentLiabilities: 400, liabilities: 800, equity: 200, capital: 500, revenue: 100, operating: -5, net: -10 };
test('財務訊號', () => {
  assert.deepEqual(riskSignals({ finance: f }).map((s) => s.title), ['淨值低於股本的一半', '負債比高於 70%', '流動資產少於流動負債', '累計稅後淨損', '本業虧損']);
  assert.deepEqual(riskSignals({ finance: { ...f, currentAssets: 900, liabilities: 200, equity: 800, operating: 5, net: 5 } }), []);
});
test('缺資料時不產生訊號，也不當成零', () => {
  assert.deepEqual(riskSignals({ finance: { year: 115, quarter: 3, assets: null, currentAssets: null, currentLiabilities: null, liabilities: null, equity: null, capital: null, revenue: null, operating: null, net: null } }), []);
  assert.equal(ratios({ assets: 0, liabilities: 5 }).debt, null);
  assert.deepEqual(riskSignals({}), []);
});
test('登記與警示排序', () => {
  const s = riskSignals({ pledge: { pct: 60, date: '2026-08-19' }, dissolved: '2026-10-22', registry: { status: '核准設立' } });
  assert.deepEqual(s.map((x) => x.level), ['alert', 'watch']);
});
test('勞退滯納：只看近 12 個月，同一批多筆只算一批', () => {
  const s = (late) => riskSignals({ late, today: '2026-12-28' });
  const batch = (m) => [[`2026-${m}-25`, 100], [`2026-${m}-25`, 200]];
  assert.deepEqual(s([['2025-01-10', 100]]), []);
  assert.equal(s(batch('10'))[0].level, 'watch');
  assert.match(s(batch('10'))[0].detail, /300 元/);
  assert.equal(s(['10', '08', '06', '04'].flatMap(batch))[0].level, 'alert');
});
test('【踩過的坑】同一裁處文號、不同金額是兩筆', () => {
  const p = { src: 'labor', date: '2026-10-28', no: '虛構字第1號', law: 'x', fact: 'y', fine: 100 };
  assert.notEqual(penaltyKey('甲公司', p), penaltyKey('甲公司', { ...p, fine: 200 }));
  assert.equal(penaltyKey('甲公司', p), penaltyKey('甲公司', { ...p }));
});
test('信用事件分類', () => {
  assert.equal(riskOf('公告本公司存款不足遭退票'), 'bounced');
  assert.equal(riskOf('公告本公司向法院聲請重整'), 'insolvency');
  assert.equal(riskOf('公告本公司內部組織重整型態'), null);
  assert.equal(riskOf('公告本公司董事會決議更換簽證會計師'), 'auditor');
  assert.equal(riskOf('本公司收到主管機關准予復工通知函'), null);
  assert.equal(riskOf('澄清媒體報導本公司違約'), null);
  assert.equal(riskOf('公告本公司召開法人說明會'), null);
});
test('登記資料核對', () => {
  const c = { name: '虛構股份有限公司', sameName: 1, registry: { name: '虛構股份有限公司', chair: '甲', paid: 100 }, filing: { chair: '乙', paid: 110 } };
  assert.deepEqual(reconcile(c).map((x) => x.type), ['chair', 'capital']);
});
test('標案：未得標不會被當成得標', () => {
  const j = { total_records: 2, records: [{ date: 20260102, unit_name: '某機關', brief: { title: 'A', type: '決標公告', companies: { ids: ['11111111'], names: ['虛構公司'], id_key: { 11111111: ['投標廠商:未得標廠商'] } } } }, { date: 20260202, brief: {}, unit_id: '3.79', job_number: '1050204S0015' }, { date: 20250101, brief: {}, unit_id: '3.79', job_number: 'A&b=1' }] };
  const r = mapTenders(j, { ban: '11111111', name: '虛構公司' });
  assert.deepEqual(r.map((x) => [x.date, x.role]), [['2026-02-02', ''], ['2026-01-02', '未得標'], ['2025-01-01', '']]);
  assert.deepEqual(r.map((x) => x.url), ['https://openfunltd.github.io/pcc-viewer/tender.html?unit_id=3.79&job_number=1050204S0015', '', '']);
});
test('CSV 與公告正規化', () => {
  assert.deepEqual(parseCsv('\ufeffa,b\r\n"x,1","y\n""2"""\r\n'), [{ a: 'x,1', b: 'y\n"2"' }]);
  const a = normalizeAnn({ SecuritiesCompanyCode: '0001', CompanyName: '虛', '主旨 ': 'x', 發言日期: '1151227', 發言時間: '70002' }, '上櫃');
  assert.deepEqual([a.date, a.time, a.subject], ['2026-12-27', '07:00:02', 'x']);
});
