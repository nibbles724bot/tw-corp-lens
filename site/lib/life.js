// 公司歷程圖：資本額的階梯面積圖，加上換代表人、搬遷、裁罰的時間點。只負責算位置與產生 SVG 字串。
import { EV } from './risk.js';

const t = (d) => Date.parse(d.length === 7 ? `${d}-01` : d);

/** 把變更紀錄還原成 [[起日, 資本額]]，舊到新。第一次增減資之前，用它記載的原資本額。 */
export function capitalSteps(ev, { start, now }) {
  const ch = [...ev].reverse().filter((e) => e[1] & (EV.up | EV.down));
  if (!ch.length) return now ? [[start, now]] : [];
  return [[start, ch[0][2]], ...ch.map((e) => [e[0], e[3]])];
}

/**
 * ev 新到舊；since 設立日；from 變更紀錄從哪個月開始收；marks: [[名稱, [日期…]]]。
 * 起點取「設立日」與「紀錄開始」較晚者，圖上才不會暗示更早的時期沒有變動。
 */
export function lifeData({ ev = [], since, from, capital, today, penalties = [] }) {
  const oldest = ev.length >= 12 ? ev.at(-1)[0] : `${from}-01`;
  const start = since && since > oldest ? since : oldest;
  if (!from || t(today) - t(start) < 90 * 864e5) return null;
  const at = (k) => ev.filter((e) => e[1] & k && e[0] >= start).map((e) => e[0]);
  const lanes = [['換代表人', at(EV.rep), 1], ['搬到別區', at(EV.zone), 1], ['改名', at(EV.name), 1], ['裁罰', [...new Set(penalties.map((p) => p.date))].filter((d) => d >= start), 0]].filter((l) => l[1].length);
  const steps = capitalSteps(ev.filter((e) => e[0] >= start), { start, now: capital });
  if (!steps.length || (steps.length < 2 && !lanes.length)) return null;
  return { start, end: today, steps, lanes, full: start === since };
}

/** w：畫面寬度（px）；money：金額格式。 */
export function lifeSvg(d, w, money) {
  const L = 4, R = 4, top = 34, H = d.steps.length > 1 ? 176 : 100, lane = 34, x0 = t(d.start), x1 = t(d.end), W = w - L - R;
  const x = (s) => L + ((t(s) - x0) / (x1 - x0)) * W, max = Math.max(...d.steps.map((s) => s[1])), y = (v) => top + (H - top) * (1 - v / max * 0.92), base = H;
  const n = (v) => +v.toFixed(1);
  // 每一段依「增資、減資」上色；第一段是起始資本額，用中性色。
  const cls = (i) => (!i ? '' : d.steps[i][1] > d.steps[i - 1][1] ? ' up' : ' down'), last = cls(d.steps.length - 1);
  const xs = d.steps.map(([s], i) => [x(s), i + 1 < d.steps.length ? x(d.steps[i + 1][0]) : x(d.end)]);
  const area = d.steps.map(([, v], i) => `<path class="ar${cls(i)}" d="M${n(xs[i][0])} ${base}V${n(y(v))}H${n(xs[i][1])}V${base}Z"/>`).join('');
  const line = d.steps.map(([, v], i) => `<path class="ln${cls(i)}" d="M${n(xs[i][0])} ${n(y(i ? d.steps[i - 1][1] : v))}V${n(y(v))}H${n(xs[i][1])}"/>`).join('');
  const grid = [0.25, 0.5, 0.75, 1].map((k) => `<line class="grid" x1="${L}" x2="${w - R}" y1="${n(y(max * k))}" y2="${n(y(max * k))}"/>`).join('');
  const dot = `<circle class="now${last}" cx="${n(x(d.end) - 3)}" cy="${n(y(d.steps.at(-1)[1]))}" r="4.5"/>`;
  // 資本額標籤：最新一筆一定標，其餘由新到舊，會疊到就不標。
  const used = [], labels = [];
  for (let i = d.steps.length - 1; i >= 0; i--) {
    const [s, v] = d.steps[i], text = money(v), tw = [...text].reduce((a, c) => a + (c.charCodeAt(0) > 255 ? 15 : 9), 0) + 6;
    const isLast = i === d.steps.length - 1, a = Math.min(Math.max(isLast ? Math.max(x(s), x(d.end) - Math.max(tw, x(d.end) - x(s))) : x(s) + (i && v < d.steps[i - 1][1] ? 7 : 0), L), w - R - tw), top0 = y(v) - 9;
    // 前一段比較高、又在標籤旁邊時，線會穿過文字；改標在線下。
    const ly = isLast && d.steps.some(([, v2], j) => j < i && xs[j][1] > a - 4 && y(v2) < top0 + 4 && y(v2) > top0 - 16) ? y(v) + 18 : top0;
    // 右邊有更高的階梯時，標籤會壓在色塊上，就不標（明細仍在變更紀錄裡）。
    if (!isLast && d.steps.some(([s2, v2], j) => j > i && x(s2) < a + tw && y(v2) < ly + 4)) continue;
    if (used.some(([p, q]) => a < q + 8 && p < a + tw + 8)) continue;
    used.push([a, a + tw]); labels.push(`<text class="cap" x="${n(a)}" y="${n(ly)}">${text}</text>`);
  }
  const y0 = +d.start.slice(0, 4), y1 = +d.end.slice(0, 4), step = Math.ceil((y1 - y0 + 1) / Math.max(2, Math.floor(W / 64))), ticks = [];
  for (let k = y1; k > y0; k -= step) { const p = x(`${k}-01-01`); if (p > 24 && p < w - 20) ticks.push(`<line x1="${n(p)}" x2="${n(p)}" y1="${base}" y2="${base + 6}"/><text class="yr" x="${n(p)}" y="${base + 22}" text-anchor="middle">${k}</text>`); }
  const lanes = d.lanes.map(([name, dates, tone], i) => {
    const cy = base + 58 + i * lane;
    return `<line class="rail" x1="${L + 74}" x2="${w - R}" y1="${cy}" y2="${cy}"/><text class="lane" x="${L}" y="${cy + 5}">${name}</text>${dates.map((s) => { const p = Math.max(x(s), L + 82); if (dates.length > 6) return `<rect x="${n(Math.min(p, w - R - 3) - 1.5)}" y="${cy - 8}" width="3" height="16" rx="1.5" class="l${tone}${dates.length > 40 ? ' many' : ''}"><title>${s} ${name}</title></rect>`;
      return `<circle cx="${n(Math.min(p, w - R - 7))}" cy="${cy}" r="6" class="l${tone}"><title>${s} ${name}</title></circle>`; }).join('')}`;
  }).join('');
  const h = base + 30 + (d.lanes.length ? 14 + d.lanes.length * lane : 0);
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="資本額與重要變更的時間圖，明細見登記變更紀錄">${grid}${area}${line}<line class="base" x1="${L}" x2="${w - R}" y1="${base}" y2="${base}"/>${ticks.join('')}${dot}${labels.join('')}${lanes}</svg>`;
}
