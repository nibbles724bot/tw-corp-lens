// 內政部實價登錄（買賣）：每季一個壓縮檔，加上每月 1、11、21 日的補充檔。只留近三年。
import { mkdir, readFile, writeFile, rename, rm, mkdtemp, readdir } from 'node:fs/promises';
import { existsSync, createReadStream } from 'node:fs';
import { execFile } from 'node:child_process';
import { createInterface } from 'node:readline';
import { createGunzip, gzipSync } from 'node:zlib';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseCsv } from './lib.mjs';
import { nfkc, twDate } from '../site/lib/normalize.js';
import { noteBits, landType, houseType } from '../site/lib/deals.js';

const BASE = 'https://plvr.land.moi.gov.tw/', SEASONS = 12, VER = 1;
const CITY = { a: '台北市', b: '台中市', c: '基隆市', d: '台南市', e: '高雄市', f: '新北市', g: '宜蘭縣', h: '桃園市', i: '嘉義市', j: '新竹縣', k: '苗栗縣', m: '南投縣', n: '彰化縣', o: '新竹市', p: '雲林縣', q: '嘉義縣', t: '屏東縣', u: '花蓮縣', v: '台東縣', w: '金門縣', x: '澎湖縣', z: '連江縣' };
/** 畫面上由北到南排列。 */
const ORDER = ['台北市', '新北市', '基隆市', '桃園市', '新竹市', '新竹縣', '苗栗縣', '台中市', '彰化縣', '南投縣', '雲林縣', '嘉義市', '嘉義縣', '台南市', '高雄市', '屏東縣', '宜蘭縣', '花蓮縣', '台東縣', '澎湖縣', '金門縣', '連江縣'];
const num = (s) => +(+s || 0).toFixed(2);
/** 民國年月日 1150715 → 20260715；格式不對回傳 0。 */
export const rocNum = (s) => { const m = /^(\d{2,3})(\d{2})(\d{2})$/.exec(s ?? ''); return m && +m[2] >= 1 && +m[2] <= 12 ? (+m[1] + 1911) * 1e4 + +m[2] * 100 + +m[3] : 0; };

/** 官方一列 → [編號, 縣市, 區, 土地 1／房子 0, 精簡列]；只買車位或沒有日期、總價的回傳 null。 */
export function dealRow(r, city) {
  const date = rocNum(r['交易年月日']), kind = r['交易標的'], total = +r['總價元'] || 0;
  if (!date || !total || !kind || kind === '車位') return null;
  const dist = nfkc(r['鄉鎮市區']), full = nfkc(r['土地位置建物門牌']).replace(/[\s\x00-\x1f\x7f]/g, ''), pre = [city + dist, dist, city].find((x) => full.startsWith(x)) ?? '';
  const addr = full.slice(pre.length), unit = Math.round(+r['單價元平方公尺'] || 0), bits = noteBits(r['備註'] ?? '');
  const n = (r['交易筆棟數'] ?? '').match(/土地(\d+)建物(\d+)車位(\d+)/) ?? [0, 1, 1, 0];
  if (kind === '土地') {
    const zone = nfkc(r['都市土地使用分區'] || r['非都市土地使用編定'] || r['非都市土地使用分區']).replace(/^都市:其他:/, '');
    return [r['編號'], city, dist, 1, [date, addr, landType(zone), zone.slice(0, 40), num(r['土地移轉總面積平方公尺']), total, unit, +n[1], bits]];
  }
  const cp = +r['車位總價元'] || 0, ca = +r['車位移轉總面積平方公尺'] || 0, park = +n[3] > 0 || ca > 0 || cp > 0;
  const rooms = ['房', '廳', '衛'].map((k) => +r[`建物現況格局-${k}`] || 0), built = rocNum(r['建築完成年月']);
  const type = houseType(r['建物型態']), use = r['主要用途'] ?? '';
  return [r['編號'], city, dist, 0, [date, addr, type, num(r['建物移轉總面積平方公尺']), num(r['土地移轉總面積平方公尺']), total, unit, r['總樓層數'] ?? '', Math.floor(built / 100), /^住家用$/.test(use) ? '' : use,
    rooms.some(Boolean) ? rooms.join('-') : '', r['電梯'] === '有' ? 1 : 0, cp, park ? (cp && (ca || !unit) ? 1 : 2) : 0, +n[2], bits]];
}

export function plan(today) {
  const y = +today.slice(0, 4) - 1911, q = Math.ceil(+today.slice(5, 7) / 3), seasons = [];
  for (let i = 0, a = y, b = q; i <= SEASONS; i++) { seasons.push(`${a}S${b}`); if (!--b) { b = 4; a--; } }
  return seasons;
}
/** 某一季的檔案登記到季末前 20 天，之後要靠下一季第一天起的補充檔。 */
export const issuesAfter = (season, today) => {
  const [a, b] = season.split('S').map(Number), out = [];
  for (let y = a + 1911 + (b === 4), m = b === 4 ? 1 : b * 3 + 1; ; m++) {
    if (m > 12) { m = 1; y++; }
    for (const d of ['01', '11', '21']) { const s = `${y}-${String(m).padStart(2, '0')}-${d}`; if (s > today) return out; out.push(s.replace(/-/g, '')); }
  }
};

async function grab(url, file) {
  const r = await fetch(url, { signal: AbortSignal.timeout(300e3) }), buf = Buffer.from(await r.arrayBuffer());
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  if (buf.subarray(0, 2).toString() !== 'PK') return null; // 還沒有這一期時，官方回傳一頁說明
  const dir = await mkdtemp(join(tmpdir(), 'deal-'));
  try {
    await writeFile(join(dir, 'a.zip'), buf);
    await promisify(execFile)('unzip', ['-qo', join(dir, 'a.zip'), '?_lvr_land_a.csv', 'build_time.xml', '-d', dir]);
    const out = [];
    for (const f of (await readdir(dir)).filter((x) => /^[a-z]_lvr_land_a\.csv$/.test(x))) {
      if (!CITY[f[0]]) throw new Error(`不認得的縣市代碼 ${f[0]}`);
      // 第二列是英文欄名
      for (const r of parseCsv(await readFile(join(dir, f), 'utf8'))) { const x = r['編號'] && dealRow(r, CITY[f[0]]); if (x) out.push(JSON.stringify(x)); }
    }
    if (out.length < 500) throw new Error(`筆數異常：${out.length}`);
    const span = (await readFile(join(dir, 'build_time.xml'), 'utf8')).match(/登記日期\s*(\d+)年(\d+)月(\d+)日至\s*(\d+)年(\d+)月(\d+)日之買賣/)?.slice(1).map(Number);
    await writeFile(`${file}.tmp`, gzipSync(out.join('\n'))); await rename(`${file}.tmp`, file);
    const iso = (a, b, c) => `${a + 1911}-${String(b).padStart(2, '0')}-${String(c).padStart(2, '0')}`;
    return { rows: out.length, from: span && iso(...span.slice(0, 3)), to: span && iso(...span.slice(3)) };
  } finally { await rm(dir, { recursive: true, force: true }); }
}

const age = (f) => (f ? (Date.now() - Date.parse(f.at)) / 864e5 : Infinity);
/** 補齊缺的檔案；已有的每 30 天重抓一次，因為官方會更正或撤銷。 */
export async function syncDeals(raw, log = console.log) {
  const dir = join(raw, 'deal'), sf = join(raw, 'deal.json'); await mkdir(dir, { recursive: true });
  let st = existsSync(sf) ? JSON.parse(await readFile(sf)) : {}; if (st.ver !== VER) st = { ver: VER, files: {} };
  const today = twDate(), F = st.files, errors = []; let got = 0, renew = 0;
  const take = async (key, url) => {
    try { const x = await grab(url, join(dir, `${key}.gz`)); if (x) { F[key] = { ...x, at: new Date().toISOString() }; got++; await writeFile(sf, JSON.stringify(st)); } return !!x; } catch (e) { errors.push(`${key}：${e.message}`); return key in F; } finally { await new Promise((r) => setTimeout(r, 500)); }
  };
  const seasons = [];
  for (const s of plan(today)) {
    if (seasons.length === SEASONS) break;
    const old = age(F[s]);
    if (old === Infinity || (old > 30 && renew++ < 3)) { if (await take(s, `${BASE}DownloadSeason?season=${s}&type=zip&fileName=lvr_landcsv.zip`)) seasons.push(s); } else seasons.push(s);
  }
  if (!seasons.length) return { ok: false, rows: 0, error: errors[0] ?? '沒有取得任何一季' };
  const issues = issuesAfter(seasons[0], today), have = [];
  for (const d of issues) if (F[d] || await take(d, `${BASE}DownloadHistory?type=history&fileName=${d}`)) have.push(d);
  // 最新一期還不在歷史檔裡，要從首頁下載；換期之後會由上面的歷史檔取代。
  if (age(F.cur) > 0.8) await take('cur', `${BASE}Download?type=zip&fileName=lvr_landcsv.zip`);
  const keep = [...seasons.reverse(), ...have, ...(F.cur && !have.some((d) => F[d].to >= F.cur.to) ? ['cur'] : [])];
  for (const k of Object.keys(F)) if (!keep.includes(k)) { delete F[k]; await rm(join(dir, `${k}.gz`), { force: true }); }
  st.order = keep; await writeFile(sf, JSON.stringify(st));
  // 每一段登記日期要接得起來，中間缺一期就說清楚。
  const gaps = keep.slice(1).filter((k, i) => Date.parse(F[k].from) - Date.parse(F[keep[i]].to) > 864e5).map((k) => F[k].from);
  log(`實價登錄 下載 ${got}，共 ${keep.length} 個檔${errors.length ? `，失敗 ${errors.join('；')}` : ''}${gaps.length ? `，中斷於 ${gaps.join('、')}` : ''}`);
  const err = errors[0] ?? (gaps.length ? `登記日期 ${gaps[0]} 之前缺一段` : seasons.length < SEASONS ? `只有 ${seasons.length} 季` : undefined);
  return { ok: !err, rows: keep.reduce((s, k) => s + F[k].rows, 0), fetchedAt: keep.map((k) => F[k].at).sort().at(-1), error: err };
}

/** 依縣市區分檔寫出，並回傳索引。同一編號以較新的檔案為準。 */
export async function buildDeals(raw, put, today = twDate()) {
  const sf = join(raw, 'deal.json'); if (!existsSync(sf)) return null;
  const st = JSON.parse(await readFile(sf)), seen = new Set(), g = new Map(), min = +today.replace(/-/g, '') - 30000, max = +today.replace(/-/g, '');
  const box = [0, 0]; let old = 0, dup = 0;
  for (const k of [...(st.order ?? [])].reverse()) {
    for await (const l of createInterface({ input: createReadStream(join(raw, 'deal', `${k}.gz`)).pipe(createGunzip()) })) {
      const [id, city, dist, land, r] = JSON.parse(l);
      if (seen.has(id)) { dup++; continue; } seen.add(id);
      if (r[0] < min || r[0] > max) { old++; continue; }
      const key = `${city}|${dist}`; if (!g.has(key)) g.set(key, [[], []]);
      g.get(key)[land].push([r[0], JSON.stringify(r)]); box[land]++;
    }
  }
  const cities = ORDER.map((c) => [c, []]), at = new Map(cities);
  let i = 0;
  for (const [key, sets] of [...g].sort((a, b) => b[1][0].length + b[1][1].length - a[1][0].length - a[1][1].length)) {
    const [city, dist] = key.split('|');
    for (const land of [0, 1]) await put(`deal/${i}${land ? 'l' : 'h'}.json`, `[${sets[land].sort((a, b) => b[0] - a[0]).map((x) => x[1]).join(',')}]`);
    at.get(city).push([dist, i++, sets[0].length, sets[1].length]);
  }
  const F = st.files, o = st.order;
  console.log(`實價登錄 房子 ${box[0]}、土地 ${box[1]}，${i} 個行政區；超過三年或日期有誤 ${old}，重複編號 ${dup}`);
  return { from: `${String(min).slice(0, 4)}-${String(min).slice(4, 6)}-${String(min).slice(6)}`, to: F[o.at(-1)].to, regFrom: F[o[0]].from, houses: box[0], lands: box[1], cities: cities.filter((c) => c[1].length) };
}
