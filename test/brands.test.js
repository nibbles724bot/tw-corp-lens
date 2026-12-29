import test from 'node:test';
import assert from 'node:assert/strict';
import { brandBan, BRAND_BANS } from '../site/lib/brands.js';
import { validBan } from '../site/lib/normalize.js';

test('品牌對照：統編有效、不重複，大小寫與全形都認得', () => {
  assert.ok(BRAND_BANS.every(validBan));
  assert.equal(new Set(BRAND_BANS).size, BRAND_BANS.length);
  assert.equal(brandBan('星巴克'), '16097091');
  assert.equal(brandBan('ｋｆｃ'), brandBan('肯德基'));
  assert.equal(brandBan('台積電'), '');
});
