// 中繼程式：公司頁傳統編過來，向經濟部查董監事與停復業，整理後回傳。
// 只轉查這兩支官方 API，不接受任意網址。上線前必須先向官方提出使用告知，見 relay/README.md。
import { validBan, isoDate, nfkc } from '../site/lib/normalize.js';

const API = 'https://data.gcis.nat.gov.tw/od/data/api/';
const BASIC = '5F64D864-61CB-4D0D-8AD9-492047CC1EA6', BOARD = '4E5F7653-1B91-4DDC-99D5-468530FAE396';
export const ORIGINS = ['https://nibbles724bot.github.io'];
const DAY = 864e5, MAX = 5000;

const url = (id, ban, top) => `${API}${id}?$format=json&$filter=Business_Accounting_NO%20eq%20${ban}&$skip=0&$top=${top}`;

/** 官方查無資料時回空字串；超量、維護或未授權時回一般文字。兩者不能混為一談。 */
async function ask(get, id, ban, top) {
  const r = await get(url(id, ban, top), { signal: AbortSignal.timeout(15e3) });
  if (!r.ok) throw new Error(`經濟部回應 ${r.status}`);
  const t = (await r.text()).trim();
  if (!t) return [];
  let j; try { j = JSON.parse(t); } catch { throw new Error(t.startsWith('<') ? '經濟部回傳的是網頁，不是資料' : t.slice(0, 80)); }
  if (!Array.isArray(j)) throw new Error('經濟部回傳的格式不對');
  return j;
}

export function shape(ban, basic, board, at) {
  const b = basic[0], d = (x) => isoDate(x ?? '') || null;
  return {
    ban, at, found: !!b,
    status: b ? nfkc(b.Company_Status_Desc) : null, case: b ? nfkc(b.Case_Status_Desc) || null : null,
    suspended: b && (b.Sus_App_Date || b.Sus_Beg_Date) ? { approved: d(b.Sus_App_Date), from: d(b.Sus_Beg_Date), to: d(b.Sus_End_Date) } : null,
    board: board.map((x) => ({ title: nfkc(x.Person_Position_Name), name: nfkc(x.Person_Name), of: nfkc(x.Juristic_Person_Name) || null, amount: Number.isFinite(+x.Person_Shareholding) ? +x.Person_Shareholding : null })),
  };
}

/** 回傳 (Request) => Response。同一家公司一天只向官方查一次；同時多人查同一家也只查一次。 */
export function makeHandler({ get = fetch, now = Date.now, origins = ORIGINS } = {}) {
  const cache = new Map();
  return async (req) => {
    const from = req.headers.get('origin'), ok = origins.includes(from);
    const send = (code, body, age = 0) => new Response(body === null ? null : JSON.stringify(body), { status: code, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': age ? `public, max-age=${age}` : 'no-store', vary: 'Origin', ...(ok && { 'access-control-allow-origin': from }) } });
    if (!ok) return send(403, { error: '不接受這個網站的查詢' });
    if (req.method !== 'GET') return send(405, { error: '只接受 GET' });
    const ban = new URL(req.url).searchParams.get('ban') ?? '';
    if (!validBan(ban)) return send(400, { error: '統編不正確' });
    let hit = cache.get(ban);
    if (!hit || now() - hit.t > DAY) {
      hit = { t: now(), p: Promise.all([ask(get, BASIC, ban, 1), ask(get, BOARD, ban, 100)]).then(([a, b]) => shape(ban, a, b, new Date(now()).toISOString())) };
      cache.delete(ban); cache.set(ban, hit);
      if (cache.size > MAX) cache.delete(cache.keys().next().value);
    }
    try { return send(200, await hit.p, 3600); } catch (e) {
      if (cache.get(ban) === hit) cache.delete(ban); // 失敗不留著，下次再查
      return send(502, { error: e.name === 'TimeoutError' ? '經濟部沒有回應' : e.message });
    }
  };
}
