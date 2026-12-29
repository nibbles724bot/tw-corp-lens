import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseTax, isStale, plainError } from '../scripts/lib.mjs';
import { withKey } from '../scripts/sources.mjs';
import { nameBucket, matchNames } from '../site/lib/search.js';
import { riskSignals, taxInfo } from '../site/lib/risk.js';

const CSV = `\ufeff營業地址,統一編號,總機構統一編號,營業人名稱,資本額,設立日期,組織別名稱,停業日期,使用統一發票,行業代號,名稱
28-DEC-26,,,,,,,,,,
"新北市八里區中華路１段３７－１號",82872427,,"奇岩實業有限公司",9000000,1080516,有限公司,,Y,465311,汽車零件、汽車百貨批發
"某地",87003412,,"某某商行",248000,1090305,獨資,1150101,Y,462011,肥料批發
`;
test('稅籍檔：公司與商號分開存', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'tt-'));
  try {
    assert.equal(await parseTax(Readable.from([CSV]), join(dir, 'o'), join(dir, 's')), 1);
    assert.deepEqual(JSON.parse((await readFile(join(dir, 's'), 'utf8')).trim()), ['87003412', '某某商行', '某地', 248000, '2020-03-05', '獨資', '肥料批發', 0]);
    const r = JSON.parse((await readFile(join(dir, 'o'), 'utf8')).trim());
    assert.equal(r[0], '82872427'); assert.equal(r[1], '奇岩實業有限公司'); assert.equal(r[3], 9000000); assert.equal(r[4], '2019-05-16');
  } finally { await rm(dir, { recursive: true }); }
});
test('名稱索引：打簡稱或全名都落在同一個分檔', () => {
  assert.equal(nameBucket('奇岩'), nameBucket('奇岩實業有限公司'));
  const rows = [['82872427', '奇岩實業有限公司', 0], ['1', '奇岩國際有限公司', 0]];
  assert.equal(matchNames(rows, '奇岩實業有限公司').how, 'name');
  assert.equal(matchNames(rows, '奇岩').rows.length, 2);
  assert.equal(matchNames(rows, '奇').how, 'none');
});
test('稅籍停業與非營業中列為警示，復業列為留意', () => {
  const t = (s) => taxInfo(['甲有限公司', '', 1, '', 0, '', s, '2026-01-01']);
  const lv = (x) => riskSignals({ today: '2026-12-28', penalties: [], ...x }).map((s) => s.level);
  assert.deepEqual(lv({ tax: t(0) }), []);
  assert.deepEqual(lv({ tax: t(1) }), ['alert']);
  assert.deepEqual(lv({ tax: t(2) }), ['alert']);
  assert.deepEqual(lv({ registry: { case: '復業' } }), ['watch']);
});
test('環境部金鑰：有自己的就換掉，沒有就用目錄上的', () => {
  const u = 'https://x.gov.tw/a?api_key=pub&limit=1000&sort=ImportDate desc';
  assert.equal(withKey(u, ''), u);
  assert.match(withKey(u, 'mine'), /api_key=mine&limit=1000/);
});
test('來源狀態：當天已有資料就不算未更新，但每日公告失敗一定標出', () => {
  const now = Date.parse('2026-12-28T12:00:00Z'), st = (h) => ({ ok: false, fetchedAt: new Date(now - h * 3600e3).toISOString() });
  assert.equal(isStale({ group: 'listed' }, st(2), now), false);
  assert.equal(isStale({ group: 'listed' }, st(30), now), true);
  assert.equal(isStale({ group: 'mops' }, st(2), now), true);
  assert.equal(isStale({ group: 'listed' }, undefined, now), true);
  assert.match(plainError('terminated'), /斷線/);
  assert.equal(plainError('筆數從 9 掉到 1'), '筆數從 9 掉到 1');
});
