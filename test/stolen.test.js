import test from 'node:test';
import assert from 'node:assert/strict';
import { handle, readCsv } from '../relay/stolen.js';

const csv = (r) => `\ufeff注意事項：「…」。\n\n車型,車牌,失車查詢結果,查詢時間\n重機車,JFC-961,${r},115/12/29 15:02:37\n`;
const req = (q, o = 'https://nibbles724bot.github.io') => new Request(`https://x/?${q}`, { headers: { origin: o } });
test('失竊結果：看不懂的不能當成沒有失竊', () => {
  assert.deepEqual(['車輛失竊', '車牌失竊', '查無資料', '系統忙碌'].map((r) => readCsv(csv(r), 'JFC-961').stolen), [true, true, false, null]);
  assert.equal(readCsv(csv('查無資料'), 'ABC-1235'), null, '不是同一塊車牌就不採用');
});
test('中繼只問警政署、只收本站與正確車牌；出錯要說出錯', async () => {
  const log = [], get = async (u) => { log.push(u); return new Response(csv('車輛失竊')); };
  assert.equal((await (await handle(req('type=B&plate=JFC-961'), get)).json()).stolen, true);
  assert.deepEqual(log, ['https://eze8.npa.gov.tw/E82OpendataWebE/veh/query_veh?vehType=B&vehNumber=JFC-961']);
  assert.equal((await handle(req('type=B&plate=JFC-961', 'https://evil.example'), get)).status, 403);
  for (const q of ['', 'type=Z&plate=JFC-961', 'type=B&plate=JFC961', 'type=B&plate=A%26x-1']) assert.equal((await handle(req(q), get)).status, 400, q);
  assert.equal((await handle(req('type=B&plate=JFC-961'), async () => new Response('x', { status: 500 }))).status, 502);
  assert.equal((await handle(req('type=B&plate=JFC-961'), async () => new Response('<html>'))).status, 502);
  assert.equal(log.length, 1);
});
