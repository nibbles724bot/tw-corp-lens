// 成交行情的路名欄：貼整串地址也看得懂。
import { nfkc } from './normalize.js';
import { toTrad } from './variant.js';

const NUM = '一二三四五六七八九';
const tidy = (s) => toTrad(nfkc(s ?? '')).replace(/\s/g, '').replace(/臺/g, '台').replace(/^\d{3}(?:\d{2,3})?(?=\D)/, '').replace(/([1-9])(?=小?段)/g, (_, n) => NUM[n - 1]);

/**
 * 輸入的文字 → { city, dist, road }。開頭有寫縣市與行政區時才會有 city、dist；
 * 同名的行政區（例如中山區）只寫區名時分不出是哪個縣市，就不猜。cities 是 [[縣市, [[行政區, 代號]…]]…]。
 */
export function place(text, cities, area = '') {
  let t = tidy(text), city = '', dist = '';
  const c = cities.find(([n]) => t.startsWith(n));
  if (c) {
    const rest = t.slice(c[0].length), one = c[1].length === 1 && c[1][0][0] === c[0], d = one ? c[1][0] : c[1].find(([n]) => rest.startsWith(n));
    if (d) { [city, dist, t] = [c[0], d[0], one ? rest.replace(/^\D{1,2}區/, '') : rest.slice(d[0].length)]; }
  } else {
    const all = cities.flatMap(([n, l]) => l.filter(([x]) => x !== n && t.startsWith(x)).map(([x]) => [n, x])), here = all.find(([n, x]) => n + x === area), d = here ?? (all.length === 1 ? all[0] : null);
    // 只打了區名、後面沒有字時還可能在輸入，先不動。
    if (d && t.length > d[1].length) [city, dist, t] = [d[0], d[1], t.slice(d[1].length)];
  }
  return { city, dist, road: t };
}
