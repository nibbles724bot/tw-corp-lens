import { readFile } from 'node:fs/promises';
import { existsSync, createReadStream, createWriteStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { join } from 'node:path';
import { isoDate, validBan, nfkc } from '../site/lib/normalize.js';

const raw = join(import.meta.dirname, '../.cache/raw');
export const readRaw = async (id) => (existsSync(join(raw, `${id}.json`)) ? JSON.parse(await readFile(join(raw, `${id}.json`))) : []);

/** RFC 4180 CSV → 物件陣列。 */
export function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  const t = text.replace(/^\ufeff/, '');
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"' && cell === '') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const head = (rows.shift() ?? []).map((h) => h.trim());
  return rows.filter((r) => r.length > 1).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim()])));
}

// 罕用字在部分來源會寫成 &#23791; 這種數字實體。
export const unescapeNum = (s) => s.replace(/&#(\d{2,6});/g, (m, n) => (+n >= 0x80 && +n <= 0x10ffff ? String.fromCodePoint(+n) : m));

/**
 * 登記地址 → 「縣市區|道路門牌」。去掉里鄰、樓層與寫法差異，只用來判斷有沒有搬家。
 */
export function addrKey(s) {
  const D = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
  const t = nfkc(unescapeNum(s)).replace(/臺/g, '台').replace(/\s|\([^)]*\)/g, '').replace(/^桃園縣(.{2})[市鄉鎮]/, '桃園市$1區');
  const m = t.match(/^(.{2}[縣市])(.{1,3}?[區鄉鎮市])(.*)$/);
  if (!m) return '';
  const road = m[3].replace(/^[^\d路街道段巷號]{1,4}[里村](?![路街段巷道])(?=.)/, '').replace(/^\d+鄰/, '').replace(/([一二三四五六七八九十])段/, (x, n) => `${D[n]}段`).replace(/(\d+)號之(\d+)/, '$1-$2號').replace(/(\d+)之(\d+)號/, '$1-$2號').replace(/號.*$/, '號');
  return `${m[1]}${m[2]}|${road}`;
}

/** 證交所用中文欄名（有的帶尾端空白），櫃買用英文欄名；統一取值。 */
export const pick = (r, ...names) => {
  for (const n of names) for (const k of [n, `${n} `, ` ${n}`]) if (r[k] != null && r[k] !== '') return unescapeNum(String(r[k])).trim();
  return '';
};
export const codeOf = (r) => pick(r, '公司代號', 'SecuritiesCompanyCode', '股票代號', 'Code');

export function normalizeAnn(r, market, i = 0) {
  const t = pick(r, '發言時間').padStart(6, '0');
  return {
    code: codeOf(r), company: pick(r, '公司名稱', 'CompanyName'), market, date: isoDate(pick(r, '發言日期')),
    time: `${t.slice(0, 2)}:${t.slice(2, 4)}:${t.slice(4, 6)}`, seq: i + 1, subject: pick(r, '主旨').replace(/\r?\n/g, ''),
    clause: pick(r, '符合條款'), eventDate: pick(r, '事實發生日'), body: pick(r, '說明').replace(/\r\n?/g, '\n'),
  };
}

const INDUSTRY = { '01': '水泥工業', '02': '食品工業', '03': '塑膠工業', '04': '紡織纖維', '05': '電機機械', '06': '電器電纜', '08': '玻璃陶瓷', '09': '造紙工業', 10: '鋼鐵工業', 11: '橡膠工業', 12: '汽車工業', 14: '建材營造業', 15: '航運業', 16: '觀光餐旅', 17: '金融保險業', 18: '貿易百貨業', 20: '其他業', 21: '化學工業', 22: '生技醫療業', 23: '油電燃氣業', 24: '半導體業', 25: '電腦及週邊設備業', 26: '光電業', 27: '通信網路業', 28: '電子零組件業', 29: '電子通路業', 30: '資訊服務業', 31: '其他電子業', 32: '文化創意業', 33: '農業科技業', 35: '綠能環保', 36: '數位雲端', 37: '運動休閒', 38: '居家生活', 80: '管理股票', 91: '存託憑證' };
export async function listed() {
  const out = [];
  for (const [id, market] of [['co_L', '上市'], ['co_O', '上櫃'], ['co_R', '興櫃']]) for (const r of await readRaw(id)) {
    const ban = pick(r, '營利事業統一編號', 'UnifiedBusinessNo.');
    out.push({
      code: codeOf(r), market, name: nfkc(pick(r, '公司名稱', 'CompanyName')), short: nfkc(pick(r, '公司簡稱', 'CompanyAbbreviation')),
      ban: validBan(ban) ? ban : '', industry: INDUSTRY[pick(r, '產業別', 'SecuritiesIndustryCode')] ?? '',
      chair: pick(r, '董事長', 'Chairman'), paid: +pick(r, '實收資本額', 'Paidin.Capital.NTDollars') || null,
    });
  }
  return out;
}
export const listedBans = async () => (await listed()).map((c) => c.ban).filter(Boolean);

/** 裁罰去重用的鍵。同一文號可以有多筆不同金額，所以每個欄位都相同才算重複。 */
export const penaltyKey = (name, p) => JSON.stringify([nfkc(name), p.src, p.date, p.no, p.law, p.fact, p.fine]);

/**
 * 這次沒抓到、而且手上也沒有一天內的舊檔，才算「未更新」。
 * 每日公告與停止買賣例外：當天每次抓都可能有新內容，失敗一定要標出來。
 */
export function isStale(f, st, now = Date.now()) {
  if (st?.ok) return false;
  if (f.type === 'bulk') return true; // 分多個檔下載，缺任何一個都要標出來
  return !st?.fetchedAt || ['mops', 'trading'].includes(f.group) || now - Date.parse(st.fetchedAt) > 24 * 3600e3;
}
const PART = { L: '上市', O: '上櫃', R: '興櫃', A: '營業中', X: '停業', Y: '非營業中' };
export const partName = (id) => PART[id.split('_')[1]] ?? '';
/** 錯誤訊息轉成看得懂的話；不認得的照原文。 */
export const plainError = (e = '尚未抓取') => (/terminated|fetch failed|aborted|timeout|ECONN|HTTP 5/i.test(e) ? '對方網站中途斷線或沒有回應，下次更新會重抓' : e);

/**
 * 稅籍 CSV 串流 → 每行一筆 [統編, 名稱, 地址, 資本額, 設立日, 組織別, 行業, 總機構統編, 停業日, 免用發票]。
 * 只留公司組織；回傳筆數。
 */
export async function parseTax(stream, file) {
  const out = createWriteStream(file);
  let head, n = 0;
  for await (const line of createInterface({ input: stream, crlfDelay: Infinity })) {
    const v = [...line.replace(/^\ufeff/, '').matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map((m) => (m[1] != null ? m[1].replace(/""/g, '"') : m[2]).trim());
    if (!head) { head = Object.fromEntries(v.map((h, i) => [h, i])); if (head['統一編號'] == null || head['組織別名稱'] == null) throw new Error('稅籍檔欄位與預期不同'); continue; }
    const g = (k) => v[head[k]] ?? '', ban = g('統一編號').padStart(8, '0');
    if (!/公司/.test(g('組織別名稱')) || !validBan(ban)) continue;
    const rec = [ban, nfkc(unescapeNum(g('營業人名稱'))), nfkc(unescapeNum(g('營業地址'))).replace(/(?<=[\u4e00-\u9fff])\s+(?=[\u4e00-\u9fff])/g, ''), +g('資本額') || 0, isoDate(g('設立日期')), g('組織別名稱'), g('名稱'), g('總機構統一編號'), isoDate(g('停業日期')), /^N/i.test(g('使用統一發票')) ? 1 : ''];
    n++;
    if (!out.write(JSON.stringify(rec) + '\n')) await once(out, 'drain');
  }
  out.end(); await once(out, 'finish');
  return n;
}
export async function* readTax(id) {
  const f = join(raw, `${id}.ndjson`);
  if (existsSync(f)) for await (const l of createInterface({ input: createReadStream(f) })) yield JSON.parse(l);
}
