import test from 'node:test';
import assert from 'node:assert/strict';
import { fingerprint, inputFiles } from '../scripts/inputs.mjs';

test('只改畫面不算改資料；整理資料用到的程式都要算進去', () => {
  const l = inputFiles();
  for (const f of ['scripts/build.mjs', 'scripts/fetch.mjs', 'scripts/slim.mjs', 'scripts/sources.mjs', 'site/lib/risk.js', 'site/lib/normalize.js', 'site/lib/deals.js']) assert.ok(l.includes(f), f);
  for (const f of ['site/app.js', 'site/style.css', 'site/lib/plate.js', 'site/lib/rating.js', 'scripts/stamp.mjs']) assert.ok(!l.includes(f), f);
  assert.match(fingerprint(), /^[0-9a-f]{16}$/);
});
