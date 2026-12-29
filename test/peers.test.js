import test from 'node:test';
import assert from 'node:assert/strict';
import { peerTable, rank, middle, MIN_PEERS } from '../site/lib/peers.js';

test('同業位置：和分界相同的不算贏過，家數太少不列', () => {
  const rows = Array.from({ length: 100 }, (_, i) => ['甲業', (i + 1) * 100, `20${String(i % 26).padStart(2, '0')}-01-01`]);
  const t = peerTable([...rows, ...rows.slice(0, MIN_PEERS - 1).map((r) => ['乙業', r[1], r[2]]), ['甲業', 0, '2020-01-01'], ['', 5, '2020-01-01']]);
  assert.deepEqual(Object.keys(t), ['甲業']);
  const [n, caps] = t['甲業'];
  assert.equal(n, 100); assert.equal(middle(caps), 5100);
  assert.equal(rank(caps, 100), 0); assert.equal(rank(caps, 5100), 45); assert.equal(rank(caps, 99999), 95);
});
