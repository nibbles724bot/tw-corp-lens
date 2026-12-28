import test from 'node:test';
import assert from 'node:assert/strict';
import { capitalSteps, lifeData, lifeSvg } from '../site/lib/life.js';
import { EV } from '../site/lib/risk.js';
const ev = [['2026-04-27', EV.up, 1e6, 9e6], ['2025-04-11', EV.rep | EV.zone], ['2019-05-16', EV.start, 0, 1e6]];
const base = { ev, since: '2019-05-16', from: '2013-02', capital: 9e6, today: '2026-12-28' };

test('歷程圖：資本額階梯用紀錄裡的原資本額起算', () => {
  assert.deepEqual(capitalSteps(ev, { start: '2019-05-16', now: 9e6 }), [['2019-05-16', 1e6], ['2026-04-27', 9e6]]);
  assert.deepEqual(capitalSteps([], { start: '2019-05-16', now: 5 }), [['2019-05-16', 5]]);
});
test('歷程圖：起點不早於紀錄開始的月份，並標明是否完整', () => {
  assert.equal(lifeData(base).full, true);
  const old = lifeData({ ...base, since: '1990-01-01' });
  assert.equal(old.start, '2013-02-01'); assert.equal(old.full, false);
});
test('歷程圖：沒有變更、或沒有變更紀錄來源時不畫', () => {
  assert.equal(lifeData({ ...base, ev: [] }), null);
  assert.equal(lifeData({ ...base, from: null }), null);
  assert.equal(lifeData({ ...base, since: '2026-12-01', ev: ev.slice(0, 1) }), null);
});
test('歷程圖：裁罰同一天只畫一點，SVG 沒有壞掉的數字', () => {
  const d = lifeData({ ...base, penalties: [{ date: '2024-01-01' }, { date: '2024-01-01' }, { date: '2010-01-01' }] });
  assert.deepEqual(d.lanes.at(-1), ['裁罰', ['2024-01-01'], 0]);
  for (const w of [280, 700]) { const s = lifeSvg(d, w, (v) => `${v / 1e4} 萬元`); assert.ok(!/NaN|Infinity|undefined/.test(s)); assert.match(s, /900 萬元/); }
});
test('沒有稅籍資料時，稅籍狀態回傳空字串，不能讓整頁打不開', async () => {
  const { taxText } = await import('../site/lib/risk.js');
  assert.equal(taxText(null), ''); assert.equal(taxText({ status: 0 }), '營業中');
});
test('歷程圖：小幅減資時，最新金額的標籤不能被前一段的線穿過', () => {
  const svg = lifeSvg({ start: '2013-02-01', end: '2026-12-28', steps: [['2013-02-01', 23395], ['2025-08-01', 21508]], lanes: [] }, 340, (v) => `${v} 萬元`);
  const y = +svg.match(/y="([\d.]+)">21508/)[1], line = +svg.match(/class="ln" d="M[\d.]+ ([\d.]+)/)[1];
  assert.ok(y - 12 > line || y + 2 < line, `${y} ${line}`);
});
