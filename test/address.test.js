import test from 'node:test';
import assert from 'node:assert/strict';
import { place } from '../site/lib/address.js';

const C = [['台北市', [['大安區', 1], ['中山區', 2]]], ['基隆市', [['中山區', 3]]], ['新北市', [['板橋區', 4]]], ['新竹市', [['新竹市', 5]]]];
const f = (t, a) => { const p = place(t, C, a); return [p.city, p.dist, p.road].join('|'); };
test('整串地址拆成縣市、行政區與路名', () => {
  assert.equal(f('106臺北市大安區復興南路1段100號'), '台北市|大安區|復興南路一段100號');
  assert.equal(f('新北市 板橋區 文化路一段'), '新北市|板橋區|文化路一段');
  assert.equal(f('新竹市東區光復路2段'), '新竹市|新竹市|光復路二段');
  assert.equal(f('板橋區文化路'), '新北市|板橋區|文化路');
});
test('分不出是哪裡就不猜；一般路名原樣保留', () => {
  assert.equal(f('中山區民生路'), '||中山區民生路'); assert.equal(f('中山區民生路', '基隆市中山區'), '基隆市|中山區|民生路');
  assert.equal(f('復兴南路'), '||復興南路'); assert.equal(f('學府段1小段'), '||學府段一小段'); assert.equal(f('板橋區'), '||板橋區'); assert.equal(f(''), '||');
});
