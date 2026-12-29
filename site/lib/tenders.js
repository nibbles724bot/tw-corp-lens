// 政府標案：查詢時由瀏覽器直接向 OpenFun 標案 API（電子採購網資料）取得。
import { nfkc, nameKey } from './normalize.js';
const API = 'https://pcc-api.openfun.app/api/';
export const tenderSearchUrl = (c) => (c.ban ? `${API}searchbycompanyid?query=${c.ban}` : `${API}searchbycompanyname?query=${encodeURIComponent(c.name)}`);

/** 標案內容頁。編號有特殊字元時，瀏覽網站會讀錯，就不給連結。 */
const viewer = (unit, job) => (/^[\w.-]+$/.test(unit ?? '') && /^[\w.-]+$/.test(job ?? '') ? `https://openfunltd.github.io/pcc-viewer/tender.html?unit_id=${unit}&job_number=${job}` : '');
/** 把 API 紀錄整理成畫面用的格式。得標與否只在紀錄有寫明時標示。 */
export function mapTenders(j, c) {
  const rows = (j.records ?? []).map((r) => {
    const co = r.brief?.companies ?? {}, d = String(r.date ?? '');
    const mine = [...(co.id_key?.[c.ban] ?? []), ...Object.entries(co.name_key ?? {}).filter(([n]) => nameKey(n) === nameKey(c.name)).flatMap(([, v]) => v)].join(' ');
    const i = (co.ids ?? []).indexOf(c.ban);
    return {
      date: /^\d{8}$/.test(d) ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}` : d, title: nfkc(r.brief?.title), type: nfkc(r.brief?.type), unit: nfkc(r.unit_name),
      vendor: i >= 0 ? co.names?.[i] ?? '' : '', role: /未得標/.test(mine) ? '未得標' : /得標/.test(mine) ? '得標' : '',
      url: /^https:\/\//.test(r.url ?? '') ? r.url : viewer(r.unit_id, r.job_number),
    };
  }).sort((a, b) => b.date.localeCompare(a.date));
  rows.total = j.total_records ?? rows.length;
  return rows;
}
const cache = new Map();
/** 同一家公司在這次瀏覽中只查一次，避免來回切換頁面就被限流；失敗的不記。 */
export function fetchTenders(c) {
  if (!cache.has(c.id)) cache.set(c.id, query(c).catch((e) => { cache.delete(c.id); throw e; }));
  return cache.get(c.id);
}
async function query(c) {
  let r;
  try { r = await fetch(tenderSearchUrl(c), { signal: AbortSignal.timeout(20000) }); } catch (e) { throw new Error(e.name === 'TimeoutError' ? '對方超過 20 秒沒有回應' : '對方拒絕連線或網路中斷'); }
  if (r.status === 429) throw new Error('查詢太頻繁，請稍後再試');
  if (!r.ok) throw new Error(`對方回傳錯誤 ${r.status}`);
  return mapTenders(await r.json(), c);
}
