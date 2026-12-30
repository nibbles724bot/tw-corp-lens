// 名稱、日期的正規化。瀏覽器與資料建置腳本共用。

/** 來源偶爾把罕見字寫成 HTML 編碼，例如「&#21452;美」是「双美」。 */
const decode = (s) => (s.includes('&') ? s.replace(/&#(\d{2,6});/g, (m, n) => (+n >= 32 && +n < 0x110000 ? String.fromCodePoint(+n) : m)).replace(/&amp;/g, '&') : s);
export const nfkc = (s) => decode(String(s ?? '')).normalize('NFKC').replace(/臺/g, '台').trim();

/** 政府資料裡常見的異體字、誤植字，只用於比對，畫面仍顯示原字。 */
const VARIANTS = { 啓: '啟', 巿: '市', 晧: '皓', 峯: '峰', 献: '獻', 羣: '群', 裏: '裡', 舘: '館', 煇: '輝', 衆: '眾', 滙: '匯', 顕: '顯', 恒: '恆', 銹: '鏽', 産: '產', 户: '戶', 黄: '黃', 勲: '勳', 敍: '敘',
  爲: '為', 悦: '悅', 鋭: '銳', ㄧ: '一', 徳: '德', 内: '內', 温: '溫', 晋: '晉', 姸: '妍', 鷄: '雞', 鉄: '鐵', 寳: '寶', 彦: '彥', 尙: '尚', 頴: '穎', 鎭: '鎮', 敎: '教', 脚: '腳', 眞: '真', 靑: '青', 淸: '清', 説: '說', 税: '稅', 緑: '綠', 録: '錄', 戸: '戶', 卽: '即', 旣: '既', 郞: '郎', 粧: '妝', 册: '冊', 吿: '告', 緖: '緒', 飮: '飲', 愼: '慎', 强: '強', 顔: '顏', 麪: '麵', 囯: '國', 冲: '沖', 净: '淨', 凈: '淨', 况: '況', 减: '減', 决: '決', 壐: '璽' };
// 昇升、豊豐、堃坤、喆哲、菓果、囍喜 這類不收：各有很多不同的公司在用，換掉會把兩家當成一家。
const VARIANT_RE = new RegExp(`[${Object.keys(VARIANTS).join('')}]`, 'g');

const PLAIN = new RegExp(`^(?:(?![臺${Object.keys(VARIANTS).join('')}])[\\u4e00-\\u9fff])+$`);

/** 外國公司登記名稱前面的國別，例如「英屬開曼群島商」。 */
export const withoutOrigin = (s) => nfkc(s).replace(/^(?:英屬(?:開曼|維京|維爾京|百慕達)群島|百慕達|薩摩亞|開曼群島|模里西斯|香港|新加坡|美|日|荷蘭)商(?=.{3})/, '');

/** 比對用的公司名：保留組織型態，因此「有限公司」與「股份有限公司」不會被當成同一家。 */
export function nameKey(s) {
  if (PLAIN.test(s)) return s; // 絕大多數名稱只有一般漢字，不必逐項取代
  return nfkc(s)
    .replace(/\(股\)(?:有限)?公司/g, '股份有限公司')
    .replace(/[\s,.、。·・'"「」]/g, '')
    .replace(VARIANT_RE, (c) => VARIANTS[c])
    .toUpperCase();
}

/** 搜尋用的寬鬆名稱：去掉組織型態。只能用來找候選，不能用來認定同一家公司。 */
export const looseOf = (key) => key.replace(/(?:股份)?有限公司|公司$|(?<=.{2})(?:股份|\([股有]\))$|^\([股有]\)/g, '');
export const looseKey = (s) => looseOf(nameKey(s));

/** 只拿到公司本體名稱：去掉分公司、廠別與括號內的負責人或註記。 */
export function legalEntity(s) {
  const t = nfkc(s).replace(/[\r\n]+/g, '').replace(/\(股\)(?:有限)?公司/g, '股份有限公司'); // 官方資料的名稱中間偶爾有換行
  const m = t.match(/^(.*?(?:股份有限公司|有限公司|無限公司|兩合公司))/);
  return m ? m[1].trim() : t.replace(/\(.*$/, '').trim();
}

/** 處分對象：保留分公司、廠與門市，去掉接在公司名後面的負責人姓名。 */
export function penalized(raw) {
  // 只拿掉公司名後面的括號；「星展(台灣)商業銀行」的括號是名稱的一部分。
  const t = nfkc(raw).replace(/[\r\n]+/g, '').replace(/\(股\)(?:有限)?公司/g, '股份有限公司'), own = legalEntity(t), s = t.startsWith(own) ? own + t.slice(own.length).replace(/\([^)]*\)/g, '').trim() : t.replace(/\([^)]*\)/g, '').trim(), rest = s.startsWith(own) ? s.slice(own.length).trim() : '';
  return /^[\u4e00-\u9fff]{2,4}$/.test(rest) && !/[廠厰店處所部站場院館室課組區心倉庫校屋城園坊局市段線案路房務會號樓]/.test(rest) ? own : s;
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
/** 地址 → 縣市加鄉鎮市區；沒寫區的只取縣市，看不出來就空白。 */
export const areaOf = (addr) => String(addr ?? '').match(/^.{2}市.{1,3}?區|^.{2}縣.{1,3}?[鄉鎮市]|^.{2}[市縣]/)?.[0] ?? '';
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
/** 比對是不是同一張裁處書用：官方重複登打時，常只差句號或多一個括號附註。 */
export const sameText = (s) => nfkc(s).replace(/\([^)]*\)/g, '').replace(/[\s,.;:、。，；：]/g, '');
export const tidy = (s) => String(s ?? '')
  .replace(/\s+/g, ' ')
  .replace(/(?<=[\u4e00-\u9fff、，；。）」]) (?=[\u4e00-\u9fff（「第])/g, '')
  .replace(/ ?; ?/g, '；').replace(/([。；])[；]+/g, '$1')
  .replace(/(?<=[\u4e00-\u9fff）」]),(?=[\u4e00-\u9fff（「])/g, '，')
  .replace(/[；，、\s]+$/, '').trim();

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

/**
 * 同一間辦公室的鍵：門牌加樓層。沒有門牌號就回傳空字串，不拿來比對。
 */
export function roomKey(s) {
  const k = addrKey(s);
  if (!k.endsWith('號')) return '';
  const D = '〇一二三四五六七八九', num = (x) => { const [a, b] = x.includes('十') ? x.split('十') : ['', x]; return String((x.includes('十') ? (a ? D.indexOf(a) : 1) * 10 : 0) + (b ? D.indexOf(b) : 0)); };
  const t = nfkc(unescapeNum(s)).replace(/\s|\([^)]*\)/g, ''), rest = t.slice(t.indexOf('號') + 1).replace(/^之(\d+)(?!樓)/, '-$1');
  return `${k}${rest.replace(/[一二三四五六七八九十]{1,3}(?=樓)/g, num).replace(/(\d+)F/gi, '$1樓')}`;
}
/** 同址檔的分檔。查詢與建置必須用同一個算法。 */
export const roomBucket = (k) => [...k].reduce((h, ch) => (h * 31 + ch.codePointAt(0)) >>> 0, 7) % 1000;

/**
 * 裁罰公告的備註 → {st, fixed, void}。備註混有承辦人姓名與專案名稱，只挑出認得的用語，其餘不顯示。
 * void 只給單純寫「撤銷原處分」的；寫明重新處分的，這一筆可能就是新的處分，仍要計入。
 */
export function penaltyRemark(text) {
  const s = nfkc(text).replace(/\s+/g, ''), out = {};
  const amt = s.match(/(?:正確|實際)[^\d]{0,6}金額(?:應)?為?([\d,.]+)/);
  if (amt) out.fixed = +amt[1].replace(/\D/g, '') || undefined;
  if (/撤銷.{0,4}原處分|原處分.*撤銷|^撤銷$/.test(s)) {
    if (/重新處分|重為處分|另為|另依/.test(s)) out.st = '原處分撤銷後重新處分'; else { out.st = '原處分已撤銷'; out.void = true; }
  } else if (/(救濟|訴訟|訴願|上訴|審理|審議)中|尚未確定|駁回.*提起.{0,2}行政訴訟/.test(s)) out.st = '行政救濟中，尚未確定';
  else if (/(訴願|訴訟|上訴|審議|之訴)(決定)?.*(駁回|不受理)/.test(s)) out.st = '行政救濟已駁回';
  else if (/(訴願|訴訟).*撤回|撤回訴願|撤銷訴願/.test(s)) out.st = '已撤回行政救濟';
  else if (/訴願/.test(s)) out.st = '曾提起訴願';
  return out;
}

/** 統編相同的投保單位是不是公司本身：名稱相同，或是另一個完整的公司名（改過名、缺字）；分公司與廠不算。 */
export const ownUnit = (unit, name) => nameKey(unit) === nameKey(name) || (/公司$/.test(unit) && !/分公司|公司.+公司$/.test(unit));

/** 裁罰名單寫在公司名後面的負責人姓名；沒有寫、遮住或不是人名就回傳空字串。只用來和代表人核對，不顯示。 */
export function bossIn(raw) {
  const t = nfkc(raw).replace(/\s/g, '');
  return t.match(/公司[^()]*\(([\u3400-\u9fff]{2,4})\)$/)?.[1] ?? t.match(/公司([\u3400-\u9fff]{2,4})$/)?.[1] ?? '';
}

/**
 * 董監事欄有時寫的不是人名：缺額、當然解任，或人名後面註記停止職權。回傳 [姓名, 註記]；席次沒有人時姓名是空字串。
 * 「缺額」不能當成人名，否則兩家都有缺額的公司會變成有共同董監事。
 */
export function seatOf(raw) {
  const t = nfkc(raw).trim(), k = t.replace(/\s/g, ''), b = k.replace(/^\(/, '');
  if (/^(?:公司|董事長?|監察人|人)?(?:暫[時列]?|從|懸|空|遺|出|留|各|保留|(?:請辭|辭職|辭任|解任),?)*缺/.test(b)
    || /^(?:自?請辭|辭職|去[逝世]|因死亡|已|董?當然?|董事已死亡)?(?:解任|辭任|辭職|請辭)/.test(b)
    || /^(?:自?\d+年?|限期|未依本府|待補|另行補選|暫?不予?補選|(?:董事|監察人)?委任關係|(?:經|按)?(?:台灣)?.{2,4}法院(?!.*臨時管理人)|負責人\d|註銷)/.test(b)) return ['', '缺額'];
  const m = t.match(/^(\S{2,5})\s+((?:限期|期未改選|\d+年|當然解任|請辭|解任).*)$/) ?? k.match(/^([^(]{2,}?)(?:\((.*(?:停止|停權|解任|裁定|函|不存在).*?)\)?|(限期未改選.*)|君?之(董事(?:委任)?關係.*不存在.*)|(解任))$/);
  return m ? [m[1], m.slice(2).find(Boolean)] : [t, ''];
}

/** 農會、漁會與合作社的工廠名常帶分處：「五結鄉農會二結辦事處」→「五結鄉農會」。 */
export const unitName = (name) => name.match(/^.{2,}?(?:農會|漁會|合作社)/)?.[0] ?? name;

/** 外國公司在台分公司的本公司名稱：「香港商甲乙有限公司台灣分公司」→「香港商甲乙有限公司」；不是這種寫法就回傳空字串。 */
export const motherName = (name) => name.match(/^(.+?(?:股份有限公司|有限公司|公司)).{0,12}分公司$/)?.[1] ?? '';

/** 裁罰名單上的商號：「王小明即甲乙商行」「甲乙商行(王小明)」→ [名稱, 負責人]。負責人只用來比對，不顯示。 */
export function shopParts(raw) {
  const t = nfkc(raw).replace(/\s/g, '');
  const boss = t.match(/^([\u3400-\u9fff]{2,4})即/)?.[1] ?? t.match(/\(([\u3400-\u9fff]{2,4})\)?$/)?.[1] ?? '';
  return [t.replace(/^[^即()]{2,20}即(?=.{2})/, '').replace(/\([^()]*\)?$/, ''), boss];
}

/**
 * 裁罰對到哪一家商號。商號名稱全國可以重複，但同一縣市內依法不得相同，所以要名稱與主管縣市都相同、處分時已經設立，而且只有一家。
 * 中央機關開的沒有寫縣市，負責人要和已經這樣對到的商號相同才算（bossOf：統編 → 負責人集合）。
 * shops：同名商號 [[統編, 縣市, 設立日]…]。對不到或不只一家回傳空字串。
 */
export function shopHolder(shops, agency, date, boss, bossOf) {
  const a = nfkc(agency).replace(/臺/g, '台'), l = shops.filter((x) => !x[2] || x[2] <= date);
  const m = /^[\u3400-\u9fff]{2}[縣市]/.test(a) ? shops.filter((x) => x[1] && a.startsWith(x[1])) : boss ? l.filter((x) => bossOf?.get(x[0])?.has(boss)) : [];
  const ok = m.filter((x) => l.includes(x));
  return m.length === 1 && ok.length === 1 ? m[0][0] : '';
}
