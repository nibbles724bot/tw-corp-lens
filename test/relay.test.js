import test from 'node:test';
import assert from 'node:assert/strict';
import { makeHandler, ORIGINS } from '../relay/handler.mjs';

const basic = [{ Company_Status_Desc: '核准設立', Case_Status_Desc: '復業', Sus_App_Date: '', Sus_Beg_Date: '', Sus_End_Date: '' }];
const board = [{ Person_Position_Name: '董事', Person_Name: '王小明', Juristic_Person_Name: '', Person_Shareholding: 9000000 }];
const req = (q, o = ORIGINS[0], method = 'GET') => new Request(`http://x/${q}`, { method, headers: { origin: o } });
const fake = (a, b, log = []) => async (u) => { log.push(u); return new Response(u.includes('5F64D864') ? a : b); };

test('整理董監事與停復業，同一家只查一次', async () => {
  const log = [], h = makeHandler({ get: fake(JSON.stringify(basic), JSON.stringify(board), log) });
  const [r] = await Promise.all([h(req('?ban=82872427')), h(req('?ban=82872427'))]), j = await r.json();
  assert.equal(r.headers.get('access-control-allow-origin'), ORIGINS[0]);
  assert.deepEqual([j.found, j.status, j.case, j.suspended], [true, '核准設立', '復業', null]);
  assert.deepEqual(j.board, [{ title: '董事', name: '王小明', of: null, amount: 9000000 }]);
  assert.equal(log.length, 2);
});
test('查無資料與查詢失敗要分開', async () => {
  const none = await makeHandler({ get: fake('', '') })(req('?ban=82872427'));
  assert.deepEqual([none.status, (await none.json()).found], [200, false]);
  let n = 0;
  const h = makeHandler({ get: async (u) => (n++ < 2 ? new Response('超出本日最大介接次數。') : fake(JSON.stringify(basic), '[]')(u)) });
  const bad = await h(req('?ban=82872427'));
  assert.equal(bad.status, 502); assert.match((await bad.json()).error, /超出本日/);
  assert.equal((await h(req('?ban=82872427'))).status, 200); // 失敗沒有被存起來
});
test('只接受本站、GET 與正確的統編', async () => {
  const log = [], h = makeHandler({ get: fake('[]', '[]', log) });
  assert.equal((await h(req('?ban=82872427', 'https://evil.example'))).status, 403);
  assert.equal((await h(req('?ban=82872427', ORIGINS[0], 'POST'))).status, 405);
  for (const q of ['', '?ban=1', '?ban=82872428', '?ban=82872427%20or%201']) assert.equal((await h(req(q))).status, 400, q);
  assert.equal(log.length, 0);
});
