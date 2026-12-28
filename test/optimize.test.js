import test from 'node:test';
import assert from 'node:assert/strict';
import { twDate, twTime } from '../site/lib/normalize.js';
import { latestMonth } from '../scripts/sources.mjs';
import { banIn, shardOf, groupBy, createResolver, matchNames } from '../site/lib/search.js';
import { riskSignals, taxInfo, taxText } from '../site/lib/risk.js';
import { reconcile } from '../site/lib/reconcile.js';

test('台灣日期：UTC 晚上已經是台灣隔天', () => {
  assert.equal(twDate('2026-12-27T23:10:00Z'), '2026-12-28');
  assert.equal(twTime('2026-12-27T23:10:00Z'), '2026-12-28 07:10');
});
test('統編輸入：全形、夾帶文字、開頭 0 被試算表吃掉', () => {
  assert.equal(banIn('８２８７２４２７'), '82872427');
  assert.equal(banIn('統編：82872427'), '82872427');
  assert.equal(banIn('4541302'), '04541302');
  assert.equal(banIn('1234567'), '');   // 補 0 後檢查碼不對，不猜
  assert.equal(banIn('123456789'), '');
});
test('分檔與分組', () => {
  assert.equal(shardOf('82872427'), 427);
  assert.ok(shardOf('n:某某有限公司') < 1000);
  assert.deepEqual([...groupBy([1, 2, 3], (x) => x % 2)], [[1, [1, 3]], [0, [2]]]);
});
test('模糊搜尋：簡稱與全名都找得到', () => {
  const r = createResolver([{ id: 'a', ban: '', code: '1', name: '甲乙精密股份有限公司', short: '甲乙' }, { id: 'b', ban: '', code: '', name: '丙精密有限公司', short: '' }]);
  assert.equal(r('精密').hits.length, 2);
  assert.equal(r('甲乙').how, 'short');
});
test('同名搜尋結果：營業中的排前面', () => {
  assert.deepEqual(matchNames([['1', '奇岩國際有限公司', 2], ['2', '奇岩實業股份有限公司', 0]], '奇岩').rows.map((r) => r[0]), ['2', '1']);
});
test('過去停業列留意而非警示，日期轉西元；警示仍排最前', () => {
  const s = riskSignals({ today: '2026-12-28', registry: { status: '核准設立', suspended: '0990416' } });
  assert.deepEqual([s[0].level, s[0].date], ['watch', '2010-04-16']);
  const t = riskSignals({ today: '2026-12-28', registry: { status: '核准設立', suspended: '0990416' }, dissolved: '2020-01-01' });
  assert.equal(t[0].level, 'alert');
});
test('稅籍組織代號還原，不在表內的保留原字', () => {
  assert.equal(taxInfo(['甲', '', 0, '', 1, '', 0]).org, '股份有限公司');
  assert.equal(taxInfo(['甲', '', 0, '', '特殊公司', '', 0]).org, '特殊公司');
  assert.equal(taxInfo(['甲', '', 0, '', 1, '', 0]).suspended, '');
});
test('核對：稅籍非營業中但工廠仍生產中要標出來', () => {
  const c = { name: '甲有限公司', ban: '1', code: '', factories: [{ name: '甲有限公司' }] };
  assert.ok(reconcile({ ...c, tax: { name: '甲有限公司', status: 2, suspended: '' } }).some((i) => i.type === 'tax-factory'));
  assert.ok(!reconcile({ ...c, tax: { name: '甲有限公司', status: 0, suspended: '' } }).some((i) => i.type === 'tax-factory'));
});
test('停業日期還沒到，不能說成停業中', () => {
  const t = taxInfo(['甲有限公司', '', 0, '', 0, '', 1, '2027-01-01']);
  assert.match(taxText(t, '2026-12-28'), /^目前營業中，已申請 2027-01-01 起停業/);
  assert.match(taxText(t, '2027-02-01'), /^停業中/);
  assert.match(riskSignals({ today: '2026-12-28', tax: t })[0].title, /日期未到/);
});
test('核對：台灣分公司的全名不算名稱不同', () => {
  const r = reconcile({ name: '宏旭控股股份有限公司', ban: '1', code: '2243', tax: { name: '英屬開曼群島商宏旭控股股份有限公司台灣分公司', status: 0 } });
  assert.ok(!r.some((i) => i.type === 'name-tax'));
});
test('搜簡稱：同簡稱之外，也列出開頭相同的公司', () => {
  const m = matchNames([['1', '奇岩有限公司', 2], ['2', '奇岩實業有限公司', 0]], '奇岩');
  assert.equal(m.how, 'short'); assert.deepEqual(m.more.map((r) => r[0]), ['2']);
});
test('解散清冊：依年月挑最新的檔，不受目錄排列影響', () => {
  const f = (d) => ({ resourceFormat: 'CSV', resourceDescription: d, resourceDownloadUrl: d });
  assert.equal(latestMonth([f('2013年02月'), f('2026年11月'), f('2026年10月')], 0), '2026年11月');
  assert.equal(latestMonth([f('2013年02月'), f('2026年11月'), f('2026年10月')], 1), '2026年10月');
});
