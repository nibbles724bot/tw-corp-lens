// 名稱、日期的正規化。瀏覽器與資料建置腳本共用。

export const nfkc = (s) => String(s ?? '').normalize('NFKC').replace(/臺/g, '台').trim();

/** 政府資料裡常見的異體字、誤植字，只用於比對，畫面仍顯示原字。 */
const VARIANTS = { 啓: '啟', 巿: '市', 晧: '皓', 峯: '峰', 献: '獻', 羣: '群', 裏: '裡', 舘: '館', 煇: '輝', 衆: '眾', 滙: '匯', 顕: '顯', 恒: '恆', 銹: '鏽', 産: '產', 户: '戶', 黄: '黃', 勲: '勳', 敍: '敘' };
const VARIANT_RE = new RegExp(`[${Object.keys(VARIANTS).join('')}]`, 'g');

/** 外國公司登記名稱前面的國別，例如「英屬開曼群島商」。 */
export const withoutOrigin = (s) => nfkc(s).replace(/^(?:英屬(?:開曼|維京|維爾京|百慕達)群島|百慕達|薩摩亞|開曼群島|模里西斯|香港|新加坡|美|日|荷蘭)商(?=.{3})/, '');

/** 比對用的公司名：保留組織型態，因此「有限公司」與「股份有限公司」不會被當成同一家。 */
export function nameKey(s) {
  return nfkc(s)
    .replace(/\(股\)(?:有限)?公司/g, '股份有限公司')
    .replace(/[\s,.、。·・'"「」]/g, '')
    .replace(VARIANT_RE, (c) => VARIANTS[c])
    .toUpperCase();
}

/** 搜尋用的寬鬆名稱：去掉組織型態。只能用來找候選，不能用來認定同一家公司。 */
export const looseKey = (s) => nameKey(s).replace(/(?:股份)?有限公司|公司$/g, '');

/** 只拿到公司本體名稱：去掉分公司、廠別與括號內的負責人或註記。 */
export function legalEntity(s) {
  const t = nfkc(s).replace(/\(股\)(?:有限)?公司/g, '股份有限公司');
  const m = t.match(/^(.*?(?:股份有限公司|有限公司|無限公司|兩合公司))/);
  return m ? m[1].trim() : t.replace(/\(.*$/, '').trim();
}

/** 公司名稱後面的廠別／分公司，例如「某某股份有限公司新竹廠」→「新竹廠」。 */
export function siteSuffix(s) {
  const t = nfkc(s).replace(/\(股\)(?:有限)?公司/g, '股份有限公司');
  const rest = t.slice(legalEntity(s).length).replace(/\([^)]*\)/g, '').replace(/^[\s\-－_,、]+/, '').trim();
  return /(廠|分公司|營業所|辦事處)$/.test(rest) ? rest : '';
}

/** 民國或西元日期 → YYYY-MM-DD；看不懂就回傳空字串，不猜。 */
export function isoDate(s) {
  const t = nfkc(s);
  let m = t.match(/^(?:民國)?\s*(\d{2,4})\s*[\/\-.年]\s*(\d{1,2})\s*[\/\-.月]\s*(\d{1,2})/);
  if (!m) m = t.match(/^(\d{4})(\d{2})(\d{2})(?!\d)/) || t.match(/^(\d{2,3})(\d{2})(\d{2})(?!\d)/);
  if (!m) return '';
  let y = +m[1];
  const mo = +m[2], d = +m[3];
  if (y < 1000) y += 1911;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return '';
  return dt.toISOString().slice(0, 10);
}

/** 時刻 → 台灣日期 YYYY-MM-DD，或加上時分。伺服器在 UTC，直接切字串會差一天。 */
const tw = (t) => new Date(new Date(t).getTime() + 8 * 3600e3).toISOString();
export const twDate = (t = Date.now()) => tw(t).slice(0, 10);
export const twTime = (t) => tw(t).slice(0, 16).replace('T', ' ');

export const toInt = (s) => {
  const t = nfkc(s).replace(/[,\s元]/g, '');
  return /^\d+(\.\d+)?$/.test(t) ? Math.round(+t) : null;
};

/** 統一編號檢查碼（含 2023 年起改以 5 整除的新制）。 */
export function validBan(s) {
  if (!/^\d{8}$/.test(s) || s === '00000000') return false;
  const w = [1, 2, 1, 2, 1, 2, 4, 1];
  const sum = [...s].reduce((a, c, i) => { const p = +c * w[i]; return a + Math.floor(p / 10) + (p % 10); }, 0);
  return sum % 5 === 0 || (s[6] === '7' && (sum + 1) % 5 === 0);
}

/** 顯示用的標點整理：半形分號、換行、中文字間空白、結尾多餘標點。只動標點與空白，不動文字與數字。 */
export const tidy = (s) => String(s ?? '')
  .replace(/\s+/g, ' ')
  .replace(/(?<=[\u4e00-\u9fff、，；。）」]) (?=[\u4e00-\u9fff（「第])/g, '')
  .replace(/ ?; ?/g, '；').replace(/([。；])[；]+/g, '$1')
  .replace(/(?<=[\u4e00-\u9fff）」]),(?=[\u4e00-\u9fff（「])/g, '，')
  .replace(/[；，、\s]+$/, '').trim();
