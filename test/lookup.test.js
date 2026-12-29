import test from 'node:test';
import assert from 'node:assert/strict';
import { nameKey, legalEntity, siteSuffix, isoDate, validBan } from '../site/lib/normalize.js';
import { createResolver, parseList, monthsAgo } from '../site/lib/search.js';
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
test('名單解析', () => {
  assert.deepEqual(parseList('1. 甲公司\n2、乙公司\n甲公司\n\nFake Co., Ltd.\n0001'), ['甲公司', '乙公司', 'Fake Co., Ltd.', '0001']);
});
test('來源核對', () => {
  const base = { name: '虛構電子股份有限公司', factories: [], penalties: [], announcements: [], sameName: 1 };
  assert.deepEqual(reconcile(base), []);
  assert.deepEqual(reconcile({ ...base, industry: '半導體業' }).map((x) => x.type), ['no-factory']);
  assert.deepEqual(reconcile({ ...base, factories: [{ name: '舊名電子股份有限公司' }] }).map((x) => x.type), ['name-factory']);
  assert.deepEqual(reconcile({ ...base, factories: [{ name: '虛構電子股份有限公司一廠' }] }), []);
  assert.deepEqual(reconcile({ ...base, sameName: 2, penalties: [{ name: base.name, match: 'name' }] }).map((x) => x.type), ['ambiguous']);
});

test('可以找名稱任何位置含有這些字的公司', () => {
  const c = (id, name) => ({ id, ban: id, name, short: '', code: '' }), find = createResolver([c('1', '奇岩有限公司'), c('2', '大奇岩工業有限公司'), c('3', '別家有限公司')]);
  assert.deepEqual(find('奇岩').hits.map((x) => x.id), ['1']);
  assert.deepEqual(find('奇岩', 12, true).hits.map((x) => x.id), ['1', '2']);
});

test('地址取出縣市與鄉鎮市區', async () => {
  const { areaOf } = await import('../site/lib/normalize.js');
  for (const [a, b] of [['台北市士林區德行東路283巷', '台北市士林區'], ['新竹市東區光復路', '新竹市東區'], ['台南市左鎮區', '台南市左鎮區'], ['桃園市平鎮區', '桃園市平鎮區'], ['屏東縣三地門鄉', '屏東縣三地門鄉'], ['新竹縣竹北市', '新竹縣竹北市'], ['新竹市中華路5段193號1樓', '新竹市'], ['', '']]) assert.equal(areaOf(a), b);
});

test('號碼和名稱一起寫：對得上才算，對不上要說', () => {
  const c = { id: '22099131', ban: '22099131', name: '台灣積體電路製造股份有限公司', short: '台積電', code: '2330' };
  const find = createResolver([c, { id: '04541302', ban: '04541302', name: '鴻海精密工業股份有限公司', short: '鴻海', code: '2317' }]);
  for (const q of ['2330 台積電', '台積電(2330)', '台積電 2330', '2330', '台積電 22099131', '統編 22099131']) assert.equal(find(q).hits[0]?.code, '2330', q), assert.ok(!find(q).clash, q);
  assert.equal(find('鴻海 2330').clash, true);
  assert.equal(find('鴻海 2330').how, 'partial');
  for (const q of ['(股)鴻海', '鴻海(股)', '鴻海股份']) assert.equal(find(q).how, 'short', q);
});
test('從試算表貼上：同一列的名稱和統編合成一筆', () => {
  assert.deepEqual(parseList('公司名稱\t統一編號\t地址\n奇岩實業有限公司\t82872427\t新北市八里區\r\n台積電\t鴻海\n大同,11026506\n22099131,04541302'), ['奇岩實業有限公司 82872427', '台積電', '鴻海', '大同 11026506', '22099131', '04541302']);
});
