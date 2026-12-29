// 失竊查詢的中繼程式（Cloudflare Workers，整份貼上就能用）。
// 警政署提供參數查詢，但沒有允許其他網站的瀏覽器程式讀結果，所以由這支程式代問。
// 只問警政署這一個網址；不記錄、不保存車牌。
const ORIGINS = ['https://nibbles724bot.github.io'];
const API = 'https://eze8.npa.gov.tw/E82OpendataWebE/veh/query_veh';

/** 警政署回傳的 CSV → {plate, result, at, stolen}。stolen 為 null 代表看不懂，不能當成沒有失竊。 */
export function readCsv(text, plate) {
  const row = text.split(/\r?\n/).map((l) => l.split(',').map((x) => x.trim())).find((r) => r[1] === plate && r.length >= 4);
  if (!row) return null;
  return { plate, result: row[2], at: row[3], stolen: row[2] === '查無資料' ? false : /失竊/.test(row[2]) ? true : null };
}

export async function handle(req, get = fetch) {
  const from = req.headers.get('origin'), ok = ORIGINS.includes(from);
  const send = (code, body) => new Response(JSON.stringify(body), { status: code, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', vary: 'Origin', ...(ok && { 'access-control-allow-origin': from }) } });
  if (!ok) return send(403, { error: '不接受這個網站的查詢' });
  if (req.method !== 'GET') return send(405, { error: '只接受 GET' });
  const q = new URL(req.url).searchParams, type = q.get('type') ?? '', plate = q.get('plate') ?? '';
  if (!/^[ABC]$/.test(type) || !/^[A-Z0-9]{2,4}-[A-Z0-9]{2,4}$/.test(plate)) return send(400, { error: '車牌格式不正確' });
  try {
    const r = await get(`${API}?vehType=${type}&vehNumber=${plate}`, { signal: AbortSignal.timeout(15e3) });
    if (!r.ok) return send(502, { error: `警政署回應 ${r.status}` });
    const x = readCsv(await r.text(), plate);
    return x ? send(200, x) : send(502, { error: '警政署回傳的格式不對' });
  } catch { return send(502, { error: '警政署沒有回應' }); }
}
export default { fetch: (req) => handle(req) };
