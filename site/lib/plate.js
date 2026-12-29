// 車牌：只在瀏覽器裡解讀與比對，不送出、不寫進網址。
import { nfkc } from './normalize.js';

/** 「abc－1234」「ABC 1234」→ ABC1234 */
export const plateKey = (s) => nfkc(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
/** 照號牌的樣子補上中間的橫線。 */
export const plateShow = (k) => { for (const r of [/^([A-Z]{3})(\d{4})$/, /^([A-Z\d]{2})(\d{4})$/, /^(\d{4})([A-Z\d]{2})$/, /^([A-Z\d]{3})([A-Z\d]{3})$/, /^(\d{3})([A-Z\d]{2})$/, /^([A-Z\d]{2})(\d{3})$/]) { const m = r.exec(k); if (m) return `${m[1]}-${m[2]}`; } return k; };
/** 查官方網站用的寫法：自己打的橫線位置優先，沒打才照規則補。 */
export const plateText = (s) => { const t = nfkc(s ?? '').toUpperCase().replace(/\s/g, '').replace(/[‐-―−]/g, '-'); return /^[A-Z0-9]{2,4}-[A-Z0-9]{2,4}$/.test(t) ? t : plateShow(plateKey(t)); };
/** 查失竊的中繼程式（relay/stolen.js），由它向警政署詢問。 */
export const RELAY = 'https://stolen.nibbles724bot.workers.dev/';
/** 汽車、重機車、輕機車都問：種類選錯時官方只會回「查無資料」，不能因此當成沒有失竊。 */
export const lostUrls = (plate) => (/^[A-Z0-9]{2,4}-[A-Z0-9]{2,4}$/.test(plate) ? ['A', 'B', 'C'].map((t) => `${RELAY}?type=${t}&plate=${plate}`) : []);
/** 三個回覆合成一個結果。有一個列為失竊就是失竊；要全部都查無資料才算沒有。其他情況回 null，代表沒查到結果。 */
export function lostOf(plate, l) {
  const a = l.filter((x) => x?.plate === plate), hit = a.find((x) => x.stolen === true), clean = a.length === 3 && a.every((x) => x.stolen === false);
  if (!hit && !clean) return null;
  const x = hit ?? a[2], at = String(x.at ?? '').replace(/^(\d{2,3})\/(\d+)\/(\d+) (\d+:\d+).*$/, (_, y, m, d, t) => `${+y + 1911}-${m.padStart(2, '0')}-${d.padStart(2, '0')} ${t}`);
  return { bad: !!hit, say: `警政署 ${at} 回覆 ${plate}：${x.result}` };
}
/** 七碼號牌 2012 年底才開始發。 */
export const NEW_FROM = '2012-12';

/** 車牌本身看得出來的事：[{level: 'bad'|'ask'|'', title, say}]。kind 0 汽車、1 機車、2 貨車；ym 出廠年月。 */
export function readPlate(input, { kind = 0, ym = '' } = {}) {
  const key = plateKey(input), out = [], add = (level, title, say) => out.push({ level, title, say });
  if (!key) return { key: '', ok: false, notes: [] };
  if (!/^(?=.*[A-Z])(?=.*\d)[A-Z0-9]{4,7}$/.test(key)) return { key, ok: false, notes: [] };
  const seven = /^[A-Z]{3}\d{4}$/.test(key);
  if (key.length === 7 && !seven) return { key, ok: false, notes: [] };
  if (seven && /[IO]/.test(key)) add('ask', '車牌有英文字母 I 或 O', '七碼車牌的英文不會用 I 和 O，請確認是不是數字 1 和 0 看錯。');
  if (seven && kind === 0 && key[0] === 'R') add('ask', '這是租賃車的車牌', 'R 開頭的七碼車牌發給租賃小客車。里程通常比較高，請問清楚用途和保養紀錄。');
  if (seven && kind === 0 && key[0] === 'T') add('ask', '這是營業小客車的車牌', 'T 開頭的七碼車牌發給計程車這類營業小客車。里程通常很高，賣掉前也要先辦異動。');
  if (seven && ym && ym < NEW_FROM) add('ask', '車牌比車子新，換過牌', `這種七碼車牌 2012 年底才開始發，這台車更早就出廠。換牌很常見，例如過戶重新選號或舊牌遺失，請問清楚原因。`);
  if (!seven && ym && +ym.slice(0, 4) >= 2016) add('ask', '車子比較新，卻掛舊式車牌', '七碼車牌從 2012 年底開始發，之後的新車多半是七碼。請核對行照上的車牌和出廠年月。');
  return { key, ok: true, seven, notes: out };
}

/** 里程數字；看不懂回傳 null。 */
export const km = (s) => { const t = nfkc(s ?? '').replace(/[,\s]|公里|km/gi, ''); const m = /^(\d+(?:\.\d+)?)(萬)?$/.exec(t); return m ? Math.round(+m[1] * (m[2] ? 1e4 : 1)) : null; };
/** 儀表板里程和驗車紀錄比、和車齡比。 */
export function readKm(now, last, months) {
  if (now == null) return null;
  if (last != null && now < last) return { level: 'bad', title: '里程比驗車紀錄少', say: `上次驗車 ${last.toLocaleString('en-US')} 公里，現在只有 ${now.toLocaleString('en-US')} 公里，很可能調過表。先確認有沒有抄錯，沒抄錯就不要收。` };
  const year = months >= 12 ? now / (months / 12) : null;
  if (year > 30000) return { level: 'ask', title: '每年跑得比較多', say: `平均一年約 ${Math.round(year / 1000) * 1000 / 1e4} 萬公里，可能是營業或長途使用，請問清楚用途。` };
  if (year != null && year < 3000 && months >= 36) return { level: 'ask', title: '里程偏少', say: `平均一年約 ${Math.round(year / 100) * 100} 公里。可能真的少開，也可能調過表，請對照驗車和保養紀錄。` };
  return { level: '', title: last != null ? '里程比驗車紀錄多，合理' : '里程', say: `${now.toLocaleString('en-US')} 公里${year != null ? `，平均一年約 ${Math.round(year / 100) * 100} 公里` : ''}。${last == null ? '還沒和驗車紀錄比對。' : ''}` };
}

/** 要到官方網站查的項目：[代號, 名稱, 說明, 網址, 網站, 要準備, 沒問題的說法, 有問題的說法, 有問題時怎麼辦, 嚴重] */
export const CHECKS = [
  ['base', '車籍資料', '核對廠牌、出廠年月、牌照狀態和行照是不是一樣。不花錢的方法：請車主登入「監理服務」App，打開名下車輛給你看。車主不在場，再用付費查詢。', 'https://mvdvan.mvdis.gov.tw/mvdvan/mvdvan', '付費查詢（每筆 2 元）', '車牌', '和行照一樣', '和行照不一樣', '行照和車籍對不起來，先弄清楚原因再談價錢。', 1],
  ['lost', '失竊車與失竊車牌', '輸入車牌就會自動問警政署，並填好結果。', 'https://eze8.npa.gov.tw/E82OpendataWebE/veh', '警政署', '車牌', '沒有失竊', '列為失竊', '這台車或車牌列為失竊，不要收，並通知警察。', 1],
  ['ins', '強制險', '看保險還有沒有效、到哪一天。要輸入圖形驗證碼，所以要自己查。公司車用統編，個人的車請車主輸入證號。', 'https://ecard.cali.org.tw/PPCP_QRY/', '強制險保險證查詢', '車牌、車主證號或統編', '有效', '查不到或已過期', '強制險沒有效力時不能上路，過戶前要先投保。', 0],
  ['lien', '動產擔保', '車子可能還在分期或已經抵押，沒還清前債權人可以把車取回，也不能過戶。官方只開放在網頁上逐筆查，所以要自己查：用車主的姓名和證號，公司用統編。也可以一起到監理所查。', 'https://ppstrq.nat.gov.tw/', '動產擔保公示查詢', '車主姓名與證號', '沒有設定', '有設定，還沒塗銷', '車子還有擔保，等債權人塗銷後再付款。', 1],
  ['fine', '罰單、燃料費與牌照稅', '有欠繳就不能過戶，先講好誰付。要車主證號、生日和驗證碼，請車主自己查。牌照稅請車主向地方稅務局查。', 'https://www.mvdis.gov.tw/m3-emv-vil/vil/penaltyQueryPay', '查罰單', '車主證號、生日', '沒有欠繳', '有欠繳', '還有欠繳，繳清才能過戶，先講好誰付。', 0, [['查燃料費', 'https://www.mvdis.gov.tw/m3-emv-fee/fee/fuelFee']]],
  ['km', '驗車里程', '用「監理服務」App 查最近兩次驗車的里程，再填到左邊比對。出廠未滿五年還沒驗過車，查不到。', 'https://www.thb.gov.tw/News_Content_table.aspx?n=87&s=62360', '公路局說明', '車牌、出廠年月', '里程越來越多', '里程變少', '里程變少就是調過表，不要收。', 1],
  ['recall', '召回', '看這款車有沒有被召回，請車主附原廠改正紀錄。官方網站不讓程式查，所以要自己查。', 'https://www.car-safety.org.tw/car_safety/SearchCarCycleRecall', '車輛安全資訊網', '廠牌、車型', '沒有，或已改正', '還沒改正', '還有召回沒做，請車主先回原廠免費改正。', 0],
];

/** 車主看得出來的事。who 照行照填；role 賣方和車主的關係；firm 是用統編查到的公司 {name, status, gone, liens}。 */
export function readOwner(who, role, firm) {
  const out = [], add = (level, title, say) => out.push({ level, title, say });
  if (role === 'agent') add('ask', '賣方不是車主，是代賣', '請拿車主的委託書和雙證件影本，並直接打電話和車主確認。');
  if (role === 'other') add('ask', '賣方不是行照上的車主', '可能還沒過戶就轉賣。請先過戶到賣方名下，或請車主本人出面簽約。');
  if (!firm) return out;
  if (firm.gone) add('ask', '車主公司已不在營業', `${firm.name}目前是「${firm.status}」，先確認誰有權賣這台車。`);
  return out;
}

/** 傳給車主的訊息：需要本人證號或登入的項目，請車主自己查好再截圖。done 已有結果的不再問，skip 不用查的不列。 */
export function ownerMsg(plate, done = {}, skip = []) {
  const at = (k) => CHECKS.find((c) => c[0] === k), want = (k) => !done[k] && !skip.includes(k);
  const l = [
    want('base') && '「監理服務」App 裡這台車的資料',
    want('ins') && `強制險有效期限：${at('ins')[3]}`,
    want('lien') && `有沒有貸款或抵押（動產擔保）：${at('lien')[3]}\n   曾經貸款的話，請附清償證明`,
    want('fine') && `罰單：${at('fine')[3]}\n   燃料費：${at('fine')[10][0][1]}\n   牌照稅：請附繳納證明`,
    want('km') && '「監理服務」App 裡最近兩次驗車的里程',
    want('recall') && '有召回過的話，請附原廠改正紀錄',
  ].filter(Boolean);
  return l.length ? `您好，想確認${plate ? ` ${plate} ` : '這台車'}的資料，麻煩您查好後截圖給我：\n\n${l.map((x, i) => `${i + 1}. ${x}`).join('\n')}\n\n身分證號請自己輸入，不用傳給我。截圖裡的證號也請遮起來。謝謝。` : '';
}

/** 整份報告的結論。done：{代號: 'ok'|'bad'}；extra：車牌與里程看出來的事、名單比對。 */
export function verdict(done, extra = [], skip = []) {
  const need = CHECKS.filter((c) => !skip.includes(c[0])), bad = need.filter((c) => done[c[0]] === 'bad'), stop = bad.filter((c) => c[9]).map((c) => c[1]), hard = extra.filter((x) => x.level === 'bad').map((x) => x.title);
  const n = need.filter((c) => done[c[0]]).length, left = need.length - n;
  const issues = [...bad.map((c) => c[8]), ...extra.filter((x) => x.level).map((x) => `${x.title}。${x.say}`)];
  const level = stop.length || hard.length ? 'stop' : bad.length || extra.some((x) => x.level) ? 'ask' : left ? 'open' : 'ok';
  return { level, n, left, total: need.length, issues, title: { stop: '有嚴重問題，先不要收', ask: '有事情要先問清楚', open: n ? '查過的都沒問題，還有項目沒查' : '還沒開始查', ok: '該查的都查過，沒有發現問題' }[level] };
}
