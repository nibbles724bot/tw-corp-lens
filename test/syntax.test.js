import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

// 畫面程式只在瀏覽器裡跑，其他測試不會載入它；語法錯了整個網站會打不開，所以在這裡擋下。
test('網頁上的每一支程式語法都正確', () => {
  const site = join(import.meta.dirname, '../site');
  for (const f of ['app.js', 'boot.js', 'theme.js', ...readdirSync(join(site, 'lib')).map((x) => `lib/${x}`)]) assert.doesNotThrow(() => execFileSync(process.execPath, ['--check', join(site, f)], { stdio: 'pipe' }), f);
});
