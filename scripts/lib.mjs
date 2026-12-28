import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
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
const unescapeNum = (s) => s.replace(/&#(\d{2,6});/g, (m, n) => (+n >= 0x80 && +n <= 0x10ffff ? String.fromCodePoint(+n) : m));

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
