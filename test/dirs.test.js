import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseDirs } from '../scripts/lib.mjs';

test('董監事檔：保留法人代表與股數，不收訴訟代理人與壞掉的列', async () => {
  const dir = await mkdtemp(join(tmpdir(), 't-')), f = join(dir, 'o');
  try {
    const csv = ['\ufeff"統一編號","公司名稱","職稱","姓名","所代表法人","持有股份數"', '"22099131","台灣積體電路製造股份有限公司","董事","葉某某","行政院國家發展基金管理會","1653709980"', '"22099131","台灣積體電路製造股份有限公司","董事長","魏某某","","7656724"', '"22099131","台灣積體電路製造股份有限公司","訴訟代理人及非訴訟代理人","某某某","","0"', '"12345678","檢查碼不對","董事","某某某","","0"', '"22099131","台灣'].join('\r\n');
    assert.equal(await parseDirs(Readable.from([csv]), f), 2);
    assert.deepEqual((await readFile(f, 'utf8')).trim().split('\n').map((x) => JSON.parse(x)), [['22099131', '董事', '葉某某', '行政院國家發展基金管理會', 1653709980], ['22099131', '董事長', '魏某某', '', 7656724]]);
    await assert.rejects(parseDirs(Readable.from(['"統一編號","別的欄位"\r\n']), f), /欄位/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
