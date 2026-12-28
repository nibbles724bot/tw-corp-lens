import test from 'node:test';
import assert from 'node:assert/strict';
import { nameKey, legalEntity, siteSuffix, isoDate, validBan } from '../site/lib/normalize.js';
import { createResolver, findBuyers, parseList, monthsAgo, csvCell } from '../site/lib/search.js';
import { reconcile } from '../site/lib/reconcile.js';

const cos = [
  { ban: '11111111', name: '虛構電子股份有限公司', short: '虛構電', code: '0001' },
  { ban: '22222222', name: '虛構電子有限公司' },
  { ban: '33333333', name: '臺灣假想工業股份有限公司', short: '台假', code: '0002' },
];
const r = createResolver(cos);

test('統編、代號、全名、簡稱都查得到', () => {
  assert.equal(r('11111111').hits[0].code, '0001');
  assert.equal(r('0002').hits[0].ban, '33333333');
  assert.equal(r('台假 (0002)').hits[0].ban, '33333333');
  assert.equal(r('台灣假想工業（股）公司').hits[0].ban, '33333333');
  assert.equal(r('虛構電').hits[0].code, '0001');
  assert.equal(r('不存在公司').how, 'none');
});
test('只差組織型態時回傳兩家，不擅自選一家', () => {
  assert.equal(r('虛構電子').hits.length, 2);
  assert.equal(r('虛構電子有限公司').hits.length, 1);
});
test('名稱正規化', () => {
  assert.equal(nameKey('臺灣Ａ　公司'), nameKey('台灣A公司'));
  assert.notEqual(nameKey('甲股份有限公司'), nameKey('甲有限公司'));
  assert.equal(legalEntity('虛構電子股份有限公司新竹廠(王○○)'), '虛構電子股份有限公司');
  assert.equal(siteSuffix('虛構電子股份有限公司新竹廠(王○○)'), '新竹廠');
  assert.equal(siteSuffix('虛構電子股份有限公司(王○○)'), '');
});
test('異體字視為相同；全名同名時優先上市櫃本公司', () => {
  assert.equal(nameKey('啓碁股份有限公司'), nameKey('啟碁股份有限公司'));
  const q = createResolver([{ ban: '1', name: '甲乙股份有限公司', code: '0009' }, { ban: '2', name: '甲乙股份有限公司' }]);
  assert.deepEqual(q('甲乙股份有限公司').hits.map((c) => c.ban), ['1']);
});
test('來源核對不為寫法差異誤報', () => {
  const c = { name: '虛構控股股份有限公司', sameName: 1, registry: { name: '英屬開曼群島商虛構控股股份有限公司', chair: '假投資股份有限公司' }, filing: { chair: '假投資股份有限公司(代表人王○○)' }, factories: [], penalties: [{ name: '虛構控股股份有限公司高雄分公司' }] };
  assert.deepEqual(reconcile(c), []);
});
test('日期與統編', () => {
  assert.equal(isoDate('115/02/30'), '');
  assert.equal(isoDate('20260105'), '2026-01-05');
  assert.equal(monthsAgo('2028-02-29', 12), '2027-02-28');
  assert.equal(validBan('22099131'), true);
  assert.equal(validBan('22099132'), false);
});
test('找買方：原文符合與賣方推測分開標示', () => {
  const b = { kind: 'equip', date: '2026-05-01', time: '15:00', subject: '取得機器設備', asset: '', counterparty: '' };
  const l = [{ ...b, asset: '測試設備' }, { ...b, counterparty: 'Advantest Taiwan Inc.' }, { ...b, counterparty: '虛構' }, { ...b, asset: '測試機', date: '2024-01-01' }];
  assert.deepEqual(findBuyers(l, '測試機', { since: '2025-06-01' }).map((x) => x.basis).sort(), ['text', 'vendor']);
  assert.equal(findBuyers(l, '測試機', { since: '2025-06-01', vendors: false }).length, 1);
});
test('名單解析', () => {
  assert.deepEqual(parseList('1. 甲公司\n2、乙公司\n甲公司\n\nFake Co., Ltd.\n0001'), ['甲公司', '乙公司', 'Fake Co., Ltd.', '0001']);
  assert.equal(csvCell('=1+1'), "'=1+1");
});
test('來源核對', () => {
  const base = { name: '虛構電子股份有限公司', factories: [], penalties: [], announcements: [], sameName: 1 };
  assert.deepEqual(reconcile(base), []);
  assert.deepEqual(reconcile({ ...base, industry: '半導體業' }).map((x) => x.type), ['no-factory']);
  assert.deepEqual(reconcile({ ...base, factories: [{ name: '舊名電子股份有限公司' }] }).map((x) => x.type), ['name-factory']);
  assert.deepEqual(reconcile({ ...base, factories: [{ name: '虛構電子股份有限公司一廠' }] }), []);
  assert.deepEqual(reconcile({ ...base, sameName: 2, penalties: [{ name: base.name, match: 'name' }] }).map((x) => x.type), ['ambiguous']);
});
