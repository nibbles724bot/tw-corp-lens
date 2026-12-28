import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { xlsx } from '../site/lib/xlsx.js';

test('Excel 檔：zip 結構完整，統編保留開頭 0，公式字串只是文字', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'x-')), f = join(dir, 'a.xlsx');
  try {
    await writeFile(f, xlsx([['統編', '數量', '備註'], ['04541302', 15, '=1+1'], ['<a&b>', 0, '壞\u0001字元']], '名單/健檢'));
    execFileSync('unzip', ['-tq', f]);
    const s = execFileSync('unzip', ['-p', f, 'xl/worksheets/sheet1.xml']).toString();
    assert.match(s, /t="inlineStr"><is><t xml:space="preserve">04541302</);
    assert.match(s, /<c r="B2" s="2"><v>15<\/v>/);
    assert.ok(s.includes('>=1+1<') && !s.includes('<f>'));
    assert.ok(s.includes('&lt;a&amp;b&gt;') && s.includes('壞字元'));
  } finally { await rm(dir, { recursive: true }); }
});
