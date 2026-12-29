import test from 'node:test';
import assert from 'node:assert/strict';
import { parties, sideOf, courtName } from '../scripts/court.mjs';

test('裁判書當事人：只取公司與稱謂', () => {
  const t = `臺灣臺北地方法院民事判決\r\n115年度訴字第1號\r\n原　　　告　甲乙股份有限公司\r\n\r\n法定代理人　王小明\r\n訴訟代理人　陳大文律師\r\n被　　　告　丙丁有限公司（原名：舊名有限公司）\r\n兼法定代理\r\n人　　　　　李小華\r\n            戊己有限公司\r\n上列當事人間請求給付貨款事件，被告庚辛有限公司亦有往來`;
  assert.deepEqual(parties(t), [['甲乙股份有限公司', '原告'], ['丙丁有限公司', '被告'], ['戊己有限公司', '被告']]);
  assert.deepEqual(parties('聲  請  人\n即  債務人  王小明\n相  對  人\n即債權人    某某商業銀行股份有限公司\n上列'), [['某某商業銀行股份有限公司', '相對人']].map(([n]) => [n, '債權人']));
  assert.deepEqual(parties('原告 王小明\n被告 李小華\n上列當事人間，甲乙股份有限公司'), []);
  assert.deepEqual(parties('本院認為甲乙股份有限公司'), []);
});
test('稱謂分成提出、被提出、分不出來', () => {
  for (const [r, s] of [['原告', 0], ['聲請人', 0], ['聲請人即債權人', 0], ['相對人即債權人', 0], ['被告', 1], ['相對人', 1], ['聲請人即債務人', 1], ['上訴人即被告', 1], ['上訴人', 2], ['被上訴人', 2], ['第三人', 2], ['反訴被告', 2]]) assert.equal(sideOf(r), s, r);
});
test('法院名稱', () => {
  assert.equal(courtName('臺灣臺北地方法院民事'), '臺北地院');
  assert.equal(courtName('最高法院刑事'), '最高法院');
});
