import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { stamp } from '../scripts/stamp.mjs';
import { roomKey, looseKey, nameKey } from '../site/lib/normalize.js';
import { createResolver } from '../site/lib/search.js';
import { webUrl } from '../scripts/lib.mjs';

const site = new URL('../site/', import.meta.url);
test('版本號：網頁、樣式與每一個 import 都要加到，外部網址不動，重複執行不會疊加', async () => {
  const html = await readFile(new URL('index.html', site), 'utf8'), a = stamp('index.html', html, 'v1');
  for (const m of a.matchAll(/(?:href|src)="([^"]+)"/g)) if (/^[\w./]+\.(js|css)/.test(m[1])) assert.match(m[1], /\?v=v1$/);
  assert.match(a, /href="https:\/\/pcc-api\.openfun\.app"/);
  assert.equal(stamp('index.html', a, 'v1'), a);
  for (const f of ['app.js', ...(await readdir(new URL('lib/', site))).map((x) => `lib/${x}`)]) {
    const s = stamp(f, await readFile(new URL(f, site), 'utf8'), 'v2');
    assert.doesNotMatch(s, /^import .*\.js'/m, f);
  }
});
test('同址：寫法不同但同一間要算同一個，樓層不同不算，沒有門牌不比', () => {
  assert.equal(roomKey('臺北市大安區信義路四段１號二樓'), roomKey('台北市大安區信義路4段1號2樓'));
  assert.equal(roomKey('臺北市大安區信義路四段1號十二樓之3'), roomKey('台北市大安區信義路4段1號12樓之3'));
  assert.equal(roomKey('台北市大安區信義路4段1號2F'), roomKey('台北市大安區信義路4段1號2樓'));
  assert.notEqual(roomKey('台北市大安區信義路4段1號2樓'), roomKey('台北市大安區信義路4段1號3樓'));
  assert.equal(roomKey('台北市大安區信義路4段'), ''); assert.equal(roomKey(''), '');
});
test('搜尋：英文簡稱、部分名稱與排序', () => {
  const c = (id, name, x = {}) => ({ id, ban: id, name, short: '', code: '', ...x });
  const find = createResolver([c('1', '台灣積體電路製造股份有限公司', { short: '台積電', code: '2330', en: 'TSMC' }), c('2', '大精密有限公司'), c('3', '精密機械有限公司'), c('4', '精密有限公司'), c('5', '上精密工業股份有限公司', { code: '1' })]);
  assert.equal(find('tsmc').hits[0].id, '1'); assert.equal(find('ＴＳＭＣ').hits.length, 1);
  assert.equal(find('密').how, 'none');
  const p = find('精密機'); assert.deepEqual([p.how, p.hits.map((x) => x.id)], ['partial', ['3']]);
  assert.deepEqual(find('密工').hits.map((x) => x.id), ['5']);
  const q = createResolver([c('2', '大精密有限公司'), c('3', '精密機械有限公司'), c('5', '上精密工業股份有限公司', { code: '1' })])('精密');
  assert.deepEqual(q.hits.map((x) => x.id), ['5', '3', '2']); assert.equal(q.total, 3);
});
test('名稱快速路徑：異體字與臺不能漏掉', () => {
  assert.equal(nameKey('臺灣'), '台灣'); assert.equal(nameKey('恒大'), '恆大'); assert.equal(looseKey('大恒股份有限公司'), '大恆');
});
test('公司網址：看不出是網址就不用', () => {
  assert.equal(webUrl('www.a-b.com.tw/　'), 'https://www.a-b.com.tw/'); assert.equal(webUrl('javascript:alert(1)'), ''); assert.equal(webUrl('無'), '');
});
