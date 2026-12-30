import { rank, middle } from './lib/peers.js';
import { economy, outlook, provenOf, PROVEN, STRESS } from './lib/economy.js';
import { motherName, isoDate, nameKey, validBan, twDate, twTime, looseKey, roomKey, roomBucket, areaOf, nfkc } from './lib/normalize.js';
import { createResolver, nameBucket, matchNames, shardOf, banIn, formerOf, groupBy, parseList, monthsAgo, besides, agrees } from './lib/search.js';
import { brandBan } from './lib/brands.js';
import { plainCode, toTrad } from './lib/variant.js';
import { totals } from './lib/announce.js';
import { closest, other } from './lib/nearby.js';
import { place } from './lib/address.js';
import { KINDS, find as findCar, load as loadCars, middle as midOf, monthsOld, priceAt, quotes, range } from './lib/cars.js';
import { FIELDS, LINES, amount, analyse, conflicts } from './lib/calc.js';
import { CHECKS, km, ownerMsg, plateText, readOwner, lostOf, lostUrls, readKm, readPlate, verdict as carVerdict } from './lib/plate.js';
import { classText } from './lib/marks.js';
import { CREDIT, LEVELS, NEED, STANDARD, rate } from './lib/rating.js';
import { riskSignals, running, bigChanges, healthScore, isBranch, POINTS, CHECKED, COVER, coverOf, isLaw, EV, regInfo, regOk, taxInfo, taxText, ratios, ASK_FOR, askText, MANUAL_CHECKS, courtUrl, LIMITS } from './lib/risk.js';
import { reconcile } from './lib/reconcile.js';
import { lifeData, lifeSvg } from './lib/life.js';
import { xlsx } from './lib/xlsx.js';
import { fetchTenders } from './lib/tenders.js';
import { PING, MIN_DEALS, HOUSE, HOUSE_HINT, LAND, H, G, AGES, noteTexts, roadOf, roadKey, ageOf, floors, summary, alike, topRoads, FEN, pickDeals, halves } from './lib/deals.js';

const view = document.getElementById('view');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]).replace(/[\ue000-\uf8ff\u{f0000}-\u{10ffff}]/gu, '〓'); // 戶政造字沒有字型可顯示，用缺字符號代替，不留空白
const map = (a) => `<span class="nw">${ext(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(a)}`, '看地圖')}</span>`;
const href = (u) => (/^https?:\/\//.test(u ?? '') ? esc(u) : '#');
const ext = (u, t) => (/^https?:\/\//.test(u ?? '') ? `<a href="${href(u)}" target="_blank" rel="noopener" class="ext">${esc(t)}</a>` : '');
const today = () => twDate();
const newest = (a, b) => (b.date + b.time).localeCompare(a.date + a.time);
const int = (n) => Number(n).toLocaleString('en-US');
const CUR = { TWD: '新台幣', USD: '美元', JPY: '日圓', CNY: '人民幣', EUR: '歐元', MYR: '馬幣', VND: '越南盾', THB: '泰銖', SGD: '新加坡幣', KRW: '韓元', INR: '印度盧比', MXN: '墨西哥披索' };
/** 去掉名稱開頭重複的公司全名，只留廠名或分支名稱。 */
const bare = (name, own) => (name.startsWith(own) && name.length > own.length ? name.slice(own.length).trim() : name);
const money = (v, c = 'TWD') => {
  if (v == null) return '金額未載明';
  const n = v >= 1e12 ? `${int(+(v / 1e12).toFixed(2))} 兆` : v >= 1e8 ? `${int(+(v / 1e8).toFixed(2))} 億` : v >= 1e4 ? `${int(+(v / 1e4).toFixed(1))} 萬` : int(v);
  return c === 'TWD' ? `${n}元` : `${CUR[c] ?? c} ${n}`;
};
const sumText = (list) => {
  const t = totals(list), k = Object.keys(t).filter((x) => x !== '?');
  return k.length ? k.map((c) => money(t[c].sum, c)).join('、') : (t['?'] ? '金額未載明' : '0');
};

/** 發布時加上的版本號；資料檔跟著用，才不會新程式配到舊資料。 */
const V = new URL(import.meta.url).search;
const get = async (p) => {
  const zipped = /\/|^others/.test(p), r = await fetch(`data/${p}${zipped ? '.gz' : ''}${V}`, { signal: AbortSignal.timeout(60e3) });
  if (!r.ok) throw new Error(`${p}：HTTP ${r.status}`);
  if (!zipped) return r.json();
  const b = await r.arrayBuffer(), h = new Uint8Array(b, 0, Math.min(2, b.byteLength));
  if (h[0] !== 0x1f || h[1] !== 0x8b) return JSON.parse(new TextDecoder().decode(b)); // 有的伺服器會先幫忙解開
  if (!('DecompressionStream' in window)) throw new Error('這個瀏覽器版本太舊，請更新後再試（iPhone 需要 iOS 16.4 以上）');
  let t; try { t = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).text(); } catch { throw new SyntaxError('gzip'); }
  return JSON.parse(t);
};
/** 瀏覽器的英文錯誤訊息改成看得懂的原因。 */
const why = (e) => (e.name === 'TimeoutError' ? '等了一分鐘還沒下載完，網路可能太慢' : /fetch|network|load failed/i.test(e.message) ? (navigator.onLine === false ? '目前沒有網路' : '網路連線中斷') : e instanceof SyntaxError ? '資料檔不完整' : e instanceof TypeError ? '程式錯誤，不是網路問題' : e.message);
let db;
async function load() {
  // 直接寫出每個欄位，比逐欄指定快很多；十多萬家時手機感受得到。
  const obj = ({ cols, rows }) => {
    const i = Object.fromEntries(cols.map((c, n) => [c, n])), t = (r, n) => (n === undefined ? '' : r[n]);
    return rows.map((r) => ({ id: r[i.id], ban: r[i.ban], name: r[i.name], short: t(r, i.short), code: t(r, i.code), market: t(r, i.market), industry: t(r, i.industry), factories: r[i.factories], penalties: r[i.penalties], fines: r[i.fines], alerts: r[i.alerts], watches: r[i.watches], late: r[i.late], sameName: r[i.sameName], tax: r[i.tax], score: r[i.score], cover: r[i.cover], stress: r[i.stress] ?? 0, en: t(r, i.en), web: t(r, i.web), since: t(r, i.since), nofine: r[i.nofine] ?? 0, area: meta.areas?.[r[i.area]] ?? '' }));
  };
  const [meta, raw, ann] = await Promise.all([get('meta.json'), get('listed.json'), get('announcements.json')]);
  const listed = obj(raw);
  const annByCode = groupBy(ann, (a) => a.code);
  const annById = new Map(ann.map((a) => [a.id, a]));
  db = { meta, ann, annByCode, annById, obj, listed, byCode: new Map(listed.map((c) => [c.code, c])), byId: new Map(listed.map((c) => [c.id, c])), resolve: createResolver(listed) };
  const old = Date.now() - Date.parse(meta.builtAt) > 36 * 3600e3;
  const st = (id) => meta.sources.find((x) => x.id === id)?.rows;
  document.getElementById('strip').innerHTML = [['公司稅籍', 'tax'], ['登記變更', 'history'], ['勞動裁罰', 'labor'], ['工廠', 'factory'], ['進出口', 'trade']].filter(([, id]) => st(id)).map(([t, id]) => `<span>${t}<b>${int(st(id))}</b></span>`).join('') + `<span>更新<b>${twTime(meta.builtAt)}</b></span>`;
  document.getElementById('stamp').innerHTML = `資料更新：${twTime(meta.builtAt)}。${old ? ' <b class="bad">已超過一天半沒有更新，請留意時效。</b>' : ''}`;
}
/** 十多萬家未上市櫃公司的清單約 3 MB（壓縮後），只有用名稱查或整批比對時才下載。 */
async function full() {
  if (db.full) return;
  const rest = db.obj(await lazy('others.json'));
  if (db.full) return;
  const companies = db.listed.concat(rest);
  db.byId = new Map(companies.map((c) => [c.id, c]));
  db.resolve = createResolver(companies);
  db.full = true;
}
const annSpan = () => (db.meta.annFrom ? `重大訊息從 ${db.meta.annFrom} 開始收集，目前到 ${db.meta.annTo}，共 ${int(db.meta.annDays)} 天有公告。` : '還沒有收集到重大訊息。');
/** 收集未滿 12 個月時，必須說清楚空白不代表沒有。 */
const shortSpan = () => (!db.meta.annFrom || db.meta.annFrom > year() ? `<p class="note">${annSpan()}官方開放資料只給當日公告，所以還不滿 12 個月。更早的公告請到 ${ext('https://mops.twse.com.tw/mops/#/web/t05st01', '公開資訊觀測站歷史重大訊息')}查。</p>` : '');
// ── 用到才下載的檔案；下載失敗的不記住，下次會重試
const files = new Map();
const lazy = (p) => { if (!files.has(p)) files.set(p, get(p).catch((e) => { files.delete(p); throw e; })); return files.get(p); };
const isBan = (id) => /^\d{8}$/.test(id);
const taxRow = async (ban) => (isBan(ban) ? (await lazy(`tax/${+ban.slice(-3)}.json`))[ban] : null);
/** 獨資與合夥商號，只有稅籍資料。 */
const shopOf = async (ban) => {
  const r = isBan(ban) && (await lazy(`shops/${+ban.slice(-3)}.json`))[ban];
  if (r) return { id: ban, ban, name: r[0], address: r[1], capital: r[2], since: r[3], org: r[4], industry: r[5], noInvoice: r[6], shop: 1, kind: '商號' };
  // 公司與商號名單都沒有，但其他官方資料裡有這個統編。
  const u = isBan(ban) && (await bizOf(ban)).un;
  return u ? { id: ban, ban, name: u[0] || `統編 ${ban}`, noName: !u[0], org: u[1], shop: 1, none: 1, kind: u[1] || '不在名單' } : null;
};
async function shopsBy(q) {
  if (looseKey(q).length < 2) return [];
  const m = matchNames(await lazy(`shopn/${nameBucket(q)}.json`), q);
  return [...m.rows, ...(m.more ?? [])].map(([ban, name, , ar, kind = '商號']) => ({ id: ban, ban, name, tax: 0, shop: 1, kind, area: db.meta.areas?.[ar] ?? '' }));
}
const taxOf = async (ban) => taxInfo(await taxRow(ban));
/** 登記狀態、變更紀錄、健保、採購、職災、進出口與補助。 */
const bizOf = async (ban) => (isBan(ban) ? (await lazy(`biz/${+ban.slice(-3)}.json`))[ban] ?? {} : {});
const recOf = async (id) => (await lazy(`shard/${shardOf(id)}.json`))[id] ?? {};
/** sum：建置時算好的 [警示, 留意, 分數, 資料類別數, 資金壓力 0–2]；沒有寫就是沒有任何訊號。 */
const fromTax = (ban, name, status, sum) => { const [alerts, watches, score, cover, stress = 0] = sum ?? [0, 0, 100, 5, 0]; return db.byId.get(ban) ?? { id: ban, ban: isBan(ban) ? ban : '', name, short: '', code: '', market: '', industry: '', factories: 0, penalties: 0, fines: 0, nofine: 0, alerts, watches, late: 0, sameName: 1, tax: status ?? null, score, cover, stress }; };
const nameRow = ([b, n, st, ar, ...sum]) => { const c = fromTax(b, n, st, sum.length ? sum : null); c.area ??= db.meta.areas?.[ar] ?? ''; return c; };
/** 找不到時，從後面一個字一個字拿掉，列出名稱開頭最接近的公司。 */
async function nearest(q, n = 5) {
  const k = [...looseKey(q)];
  if (k.length < 3 || /^[\d-]/.test(k.join(''))) return [];
  const alt = other(q), [rows, more] = await Promise.all([lazy(`names/${nameBucket(k.join(''))}.json`), alt ? lazy(`names/${nameBucket(alt)}.json`) : []]);
  const m2 = alt ? matchNames(more, alt) : { how: 'none' }, like = [...(m2.how === 'short' || m2.how === 'name' ? m2.rows : []), ...closest(rows, q, n)];
  if (like.length) return [...new Map(like.map((x) => [x[0], x])).values()].slice(0, n).map(nameRow);
  for (let i = k.length - 1; i >= 2; i--) { const m = matchNames(rows, k.slice(0, i).join('')); if (m.how !== 'none') return [...m.rows, ...(m.more ?? [])].sort((a, b) => a[2] - b[2]).slice(0, n).map(nameRow); }
  return [];
}
/** 用 id 找公司：依序看已載入的清單、明細檔、稅籍檔，不必下載整份清單。 */
async function byId(id) {
  if (db.byId.has(id)) return db.byId.get(id);
  let fail; const [rec, row] = await Promise.all([recOf(id), taxRow(id).catch((e) => { fail = e; return null; })]), tax = taxInfo(row);
  if (!rec.name && !tax) { if (fail) throw fail; return null; } // 檔案沒載到時不能說成「找不到」
  return { ...fromTax(id, rec.name ?? tax.name, tax?.status, row?.[10]), ban: isBan(id) ? id : '', sameName: rec.sameName ?? 1, area: areaOf(tax?.address) };
}
/** 上市櫃代號與統編直接查；名稱才載入完整清單，沒有確定答案時再查稅籍。 */
/** 使用者要求連名稱中間的字也找的查詢。 */
const deep = new Set();
async function find(q, limit = 12, quick = false) {
  q = plainCode(q.normalize('NFKC'));
  // 貼上簡體字時，先確定沒有真的用這個字的公司，再換成正體字找，並在結果上說明。
  const t = toTrad(q);
  if (t !== q && !db.resolve(q, 1).hits.length && matchNames(await lazy(`names/${nameBucket(q)}.json`), q).how === 'none') { const r = await findBy(t, limit, quick); if (r.hits.length) return { ...r, as: t }; }
  const r = await findBy(q, limit, quick);
  if (!r.clash && ['name', 'ban', 'code'].includes(r.how)) return r;
  // 改過名的公司：依登記清冊（2013 年以前靠健保名單）上的舊名找現在的公司。
  const old = formerOf(await lazy(`old/${nameBucket(q)}.json`).catch((e) => { if (r.how === 'none') throw e; return []; }), q, r);
  if (!old.length) return r;
  if (r.clash) return { how: 'ban', hits: r.hits };
  const hits = (await Promise.all(old.map(byId))).filter(Boolean);
  return hits.length ? { how: 'old', hits, total: hits.length } : r;
}
async function findBy(q, limit, quick) {
  q = q.normalize('NFKC').trim().replace(/^\([股有]\)\s*/, '').replace(/金控(?=(?:公司)?$)/, '金融控股');
  const fin = q.match(/^(.+)金融控股(?:公司)?$/)?.[1]; // 「中信金控」的簡稱是「中信金」
  if (fin) { const l = db.listed.filter((c) => c.short.replace(/控$/, '') === `${nfkc(fin)}金`); if (l.length === 1) return { how: 'name', hits: l }; }
  const host = q.match(/^(?:https?:\/\/)?(?:www\.)?((?:[a-z\d-]+\.)+[a-z]{2,})(?:\/.*)?$/i)?.[1].toLowerCase();
  if (host) { const l = db.listed.filter((c) => c.web && c.web.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0] === host); if (l.length) return { how: 'name', hits: l }; }
  let r = db.resolve(q, limit), light = false;
  if (r.how === 'short' && r.hits.length > 1) { const own = (c) => (c.web ?? '').toLowerCase().includes(`${q.toLowerCase()}.`); r.hits.sort((a, b) => own(b) - own(a)); } // 英文簡稱相同時，網址也用這個簡稱的排前面
  if (r.clash || ['ban', 'code'].includes(r.how)) return r;
  if (deep.has(q)) { await full(); const x = db.resolve(q, 200, true), m = matchNames(await lazy(`names/${nameBucket(q)}.json`), q), all = [...new Map([...x.hits, ...[...m.rows, ...(m.more ?? [])].map(nameRow)].map((c) => [c.id, c])).values()].sort((a, b) => (a.tax ?? 0) - (b.tax ?? 0)); if (all.length) return { how: 'partial', wide: true, hits: all.slice(0, Math.max(limit, 50)), total: all.length }; }
  const ban = banIn(q);
  if (ban) { const c = await byId(ban); if (c) return agrees(besides(q, ban), c) ? { how: 'ban', hits: [c] } : { how: 'partial', clash: true, hits: [c], total: 1 }; }
  if (!db.full) {
    // 全名只對到一家時直接用，不必下載整份清單。
    if (r.how === 'none' && /公司/.test(q)) {
      const x = matchNames(await lazy(`names/${nameBucket(q)}.json`), q);
      if (x.how === 'name' && x.rows.length === 1) { const c = await byId(x.rows[0][0]); if (c) return { how: 'name', hits: [c] }; }
    }
    // 名稱開頭就對得到時，只用一個小檔回答；其他的由使用者決定要不要下載整份清單。
    const enough = quick && (r.how === 'name' || (r.how === 'short' && r.hits[0].code) || matchNames(await lazy(`names/${nameBucket(q)}.json`), q).how !== 'none');
    if (enough) light = true; else { await full(); r = db.resolve(q, limit); }
  }
  if (r.how === 'short' && r.hits[0].code) return r;
  if (r.how === 'name') {
    // 整份清單沒有收「只有稅籍」的公司；名稱完全相同的可能不只一家，要一起列出來讓人選。
    if (r.hits.some((c) => c.code)) return r;
    const m = matchNames(await lazy(`names/${nameBucket(q)}.json`), q), have = new Set(r.hits.map((c) => c.id)), twin = m.how === 'name' ? m.rows.filter((x) => !have.has(x[0])).map(nameRow) : [];
    return twin.length ? { ...r, hits: [...r.hits, ...twin].sort((a, b) => (a.tax ?? 0) - (b.tax ?? 0)).slice(0, limit), total: r.hits.length + twin.length } : r;
  }
  const m = matchNames(await lazy(`names/${nameBucket(q)}.json`), q);
  if (m.how === 'none') return r;
  if (r.how === 'partial' && m.how !== 'partial') r.hits = [];
  const all = new Map([...r.hits, ...m.rows.map(nameRow)].map((c) => [c.id, c]));
  const hits = [...all.values()];
  // 上市櫃的排最前面，才不會被幾百家同樣開頭的公司淹沒。
  const key = looseKey(q), top = m.more?.length ? db.listed.filter((c) => !all.has(c.id) && nameKey(c.name).startsWith(key)) : [];
  const more = [...new Map([...top, ...(m.more ?? []).map(nameRow).filter((c) => !all.has(c.id))].map((c) => [c.id, c])).values()];
  return { more, light, how: m.how === 'partial' && r.how === 'short' ? 'short' : m.how, hits: r.how === 'short' && m.how === 'partial' ? r.hits : hits.slice(0, limit), total: r.how === 'short' && m.how === 'partial' ? r.hits.length : hits.length };
}
const findbiz = 'https://findbiz.nat.gov.tw/';
const gcisUrl = (ban) => `https://data.gcis.nat.gov.tw/od/data/api/5F64D864-61CB-4D0D-8AD9-492047CC1EA6?$format=json&$filter=Business_Accounting_NO%20eq%20${ban}&$skip=0&$top=1`;
const annOf = (c) => (c.code ? db.annByCode.get(c.code) ?? [] : []);
const year = () => monthsAgo(today(), 12);
const span = () => (db.meta.annFrom && db.meta.annFrom <= year() ? '近 12 個月' : `${db.meta.annFrom ?? '今天'} 起`);
const link = (c) => `#/c/${encodeURIComponent(c.id)}`;
const src = (id) => db.meta.sources.find((s) => s.id === id);
const okSrc = (...ids) => ids.every((id) => ['ok', 'partial'].includes(src(id)?.status));
const missing = (...ids) => ids.map(src).filter((s) => s && s.status !== 'ok');
const gap = (...ids) => missing(...ids).map((s) => `<p class="note">「${esc(s.name)}」${s.status === 'partial' ? '有部分檔案這次沒有更新' : '這次沒有取得資料'}，這裡的空白不代表沒有紀錄。${ext(s.page, '到原網站查')}</p>`).join('');

/** 打字時的建議：上市櫃依簡稱、名稱或代號，其他公司依名稱開頭。 */
async function suggest(v) {
  v = plainCode(v.normalize('NFKC')); if (toTrad(v) !== v && matchNames(await lazy(`names/${nameBucket(v)}.json`), v).how === 'none') v = toTrad(v);
  const q = v.toUpperCase(), isNum = /^\d+$/.test(q);
  const l = db.listed.filter((c) => (isNum ? c.code.startsWith(q) || c.ban.startsWith(q) : c.short.toUpperCase().includes(q) || c.name.includes(q) || c.en?.toUpperCase().startsWith(q))).sort((a, b) => (isNum ? b.code.startsWith(q) - a.code.startsWith(q) : 0) || a.code.length - b.code.length || a.code.localeCompare(b.code)).slice(0, isNum ? 6 : 3);
  if (isNum) return l;
  const m = matchNames(await lazy(`names/${nameBucket(v)}.json`), v), ids = new Set(l.map((c) => c.ban));
  return [...l, ...[...m.rows, ...(m.more ?? [])].filter((r) => !ids.has(r[0])).sort((a, b) => a[2] - b[2]).slice(0, 7 - l.length).map(([ban, name, tax, ar]) => ({ id: ban, ban: isBan(ban) ? ban : '', name, code: '', tax, area: db.meta.areas?.[ar] ?? '' }))];
}

function searchForm(q = '') {
  return `<form id="search"><input id="q" type="search" name="q" value="${esc(q)}" placeholder="公司名、統編或股票代號" aria-label="公司名、統編或股票代號" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search"><button aria-label="查詢"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/></svg></button><p id="serr" role="alert" hidden></p><ul id="sug" aria-label="建議公司" hidden></ul></form>`;
}
function bindSearch() {
  const box = document.getElementById('q'), sug = document.getElementById('sug');
  let timer, seq = 0;
  const hide = () => { seq++; sug.hidden = true; };
  // 邊打邊列出名稱開頭相同的公司；只抓一個小檔。
  box.oninput = () => {
    clearTimeout(timer); const v = box.value.trim(), my = ++seq;
    if (v.length < 2) return hide();
    timer = setTimeout(async () => {
      try {
        const l = await suggest(v);
        if (my !== seq || !sug.isConnected) return;
        sug.innerHTML = l.map((c) => `<li><a href="${link(c)}">${esc(c.name)}<span>${c.tax ? `${c.tax === 1 ? '列停業名單' : '非營業中'}　` : ''}${esc(c.code || c.area || c.ban)}</span></a></li>`).join('');
        sug.hidden = !l.length;
      } catch { hide(); }
    }, 180);
  };
  const form = document.getElementById('search');
  form.onkeydown = (e) => {
    if (e.key === 'Escape' && !sug.hidden) { e.preventDefault(); hide(); box.focus(); return; }
    if (sug.hidden || !/^Arrow(Up|Down)$/.test(e.key)) return;
    const a = [...sug.querySelectorAll('a')], i = a.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1);
    e.preventDefault(); (a[i] ?? (i < 0 ? box : a.at(-1))).focus();
  };
  form.addEventListener('focusout', (e) => { if (!form.contains(e.relatedTarget)) setTimeout(() => { if (!form.contains(document.activeElement)) hide(); }, 200); });
  document.getElementById('search').onsubmit = async (e) => {
    e.preventDefault(); clearTimeout(timer); hide();
    const q = new FormData(e.target).get('q').trim();
    if (!q) { box.focus(); return; }
    const b = e.target.querySelector('button'); b.disabled = true; b.classList.add('busy');
    let r;
    const err = document.getElementById('serr'); err.hidden = true;
    try { r = await find(q, 12, true); } catch { b.disabled = false; b.classList.remove('busy'); err.textContent = '資料下載失敗，請檢查網路後再試一次。'; err.hidden = false; return; }
    if (!e.target.isConnected) return; // 等待期間已經換頁
    b.disabled = false; b.classList.remove('busy');
    location.hash = certain(r, q) ? link(r.hits[0]) : `#/s/${encodeURIComponent(q)}`;
  };
}

// 公司名在「股份有限公司」前換行，不要從中間斷開。
const coName = (s) => esc(s).replace(/(股份有限公司|有限公司)/, '<wbr><span>$1</span>');
const td = (label, html, cls = '') => `<td data-l="${label}" class="${cls}${html === '' ? ' empty' : ''}"><div>${html}</div></td>`;
/** 只用顏色提示扣分多寡，不下好壞結論。 */
const tone = (n) => (n < 60 ? 'bad' : n < 80 ? 'mid' : '');
/** 沒有稅籍、登記與財報，又沒有查到扣分項目時，100 分沒有意義，不評分。 */
const rated = (c) => c.cover >= (c.code ? 3 : 4) || c.score < 100;
const zero = (n) => (n ? int(n) : '<span class="nil">0</span>');
/** 最近看過的公司，只存在這台裝置的瀏覽器。 */
const seen = {
  get() { try { return JSON.parse(localStorage.getItem('recent')) ?? []; } catch { return []; } },
  add(c) { try { localStorage.setItem('recent', JSON.stringify([{ id: c.id, name: c.short || c.name }, ...seen.get().filter((x) => x.id !== c.id)].slice(0, 6))); } catch { /* 無痕模式可能不能存 */ } },
  clear() { try { localStorage.removeItem('recent'); } catch { /* 同上 */ } },
};
/** 只有一家確定對到才自動帶入。只寫簡稱時，如果還有其他開頭相同的公司、那家已停業，或是品牌名，就讓使用者自己選。 */
const certain = (r, q) => (!r.as || r.how === 'name') && r.hits.length === 1 && r.how !== 'partial' && r.how !== 'old' && (r.how !== 'short' || !!r.hits[0].code || !(r.more?.length || r.hits[0].tax || brandBan(q)));
const statusTag = (n) => (n ? ` <span class="tag alert">稅籍${['', '列停業名單', '非營業中'][n]}</span>` : '');
const big = (n) => (n >= 1e4 ? `${int(+(n / 1e4).toFixed(n >= 1e6 ? 0 : 1))} 萬` : int(n));
/** 搜尋結果清單。完全相符的都已停業、但有名稱相近的營業中公司時，營業中的排前面。 */
function result(box, r, q, li) {
  const t = esc(q), more = r.more ?? [], shut = r.hits.every((c) => c.tax) && more.some((c) => !c.tax);
  const groups = r.how === 'old' ? [[`以前用過「${t}」這個名稱的公司`, r.hits]] : r.how === 'partial' ? [[r.shop ? `名稱開頭是「${t}」的${r.hits.some((x) => x.kind === '公司') ? '公司、' : ''}商號或單位` : r.clash ? '名稱和號碼對不上，這個號碼是' : r.wide ? `名稱含有「${t}」的公司` : r.light ? `名稱開頭是「${t}」的公司` : `名稱與「${t}」相近的公司`, r.hits]]
    : shut ? [[`名稱開頭是「${t}」的公司`, more], [`名稱就叫「${t}」，但已經沒有營業`, r.hits]] : [[/^[\x20-\x7e]+$/.test(q) ? `「${t}」對到的公司` : `名稱就叫「${t}」的公司`, r.hits], ['名稱開頭相同的其他公司', more]];
  const all = groups.flatMap((g) => g[1]), city = [...groupBy(all.filter((c) => c.area), (c) => c.area.slice(0, 3))].sort((a, b) => b[1].length - a[1].length);
  let at = '', n = 50;
  const paint = () => {
    const show = groups.map(([h, l]) => [h, at ? l.filter((c) => c.area?.startsWith(at)) : l]).filter((g) => g[1].length);
    box.querySelector('.hits').innerHTML = show.map(([h, l], i) => `<h2${i ? ' class="gapt"' : ''}>${h}${r.clash ? '' : `<span class="nw">（${int(l.length)} 家）</span>`}</h2><ul class="rows found">${l.slice(0, n).map(li).join('')}</ul>${l.length > n ? `<p class="deep"><button class="plain" data-more>再看 ${Math.min(50, l.length - n)} 家</button><span class="sub">已列 ${int(n)} 家。多打幾個字可以縮小範圍</span></p>` : ''}`).join('');
    box.querySelectorAll('[data-more]').forEach((b) => { b.onclick = () => { const ul = b.closest('p').previousElementSibling, was = ul.children.length; n += 50; paint(); box.querySelectorAll('ul')[[...show.keys()].find((i) => show[i][1].length > was) ?? 0]?.children[was]?.querySelector('a')?.focus({ preventScroll: true }); }; });
  };
  box.innerHTML = `${all.length > 10 && city.length > 1 ? `<p class="pickone"><label for="city">依縣市篩選</label><select id="city"><option value="">全部（${int(all.length)}）</option>${city.map(([c, l]) => `<option value="${esc(c)}">${esc(c)}（${int(l.length)}）</option>`).join('')}</select></p>` : ''}<div class="hits"></div>`;
  const s = box.querySelector('select'); if (s) s.onchange = () => { at = s.value; n = 50; paint(); };
  paint();
}
const ICON = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
async function home(q, alive = () => true) {
  let body, paint, wireShops;
  if (q) {
    const r = await find(q, Infinity, true), num = q.normalize('NFKC').replace(/[\s-]/g, '');
    if (!alive()) return;
    if (certain(r, q)) return location.replace(link(r.hits[0])); // 分享的查詢網址只對到一家時直接打開
    if (!r.hits.length && banIn(q)) { const s = await shopOf(banIn(q)); if (!alive()) return; if (s) return location.replace(link(s)); }
    title(q);
    const typed = r.as ? q : ''; q = r.as ?? q; // 簡體字換成正體字後，下面的按鈕也用正體字
    const li = (c) => `<li><div><a href="${link(c)}">${esc(c.name)}</a>${statusTag(c.tax)}<p class="sub">${c.code ? `${esc(c.code)}　` : ''}${c.ban ? `統編 ${esc(c.ban)}` : '來源未附統編'}${c.area ? `　${esc(c.area)}` : ''}</p></div>${c.shop ? `<span class="mute">${esc(c.kind)}</span>` : `<span class="mute">${rated(c) ? `健檢 <b class="${tone(c.score)}">${c.score}</b>` : c.cover === 0 ? '分公司，不評分' : '資料太少，未評分'}</span>`}</li>`;
    const own = brandBan(q) || brandBan(toTrad(q)), brand = own && await byId(own), shops = r.hits.length || brand ? [] : await shopsBy(q), near = r.hits.length || brand || shops.length ? [] : await nearest(q);
    if (!alive()) return;
    const brandNote = brand ? `<h2>「${esc(q)}」是品牌名，常見的經營公司是</h2><ul class="rows found">${li(brand)}</ul><p class="note">這是本站整理的對照，不是官方資料，加盟店也可能是別家公司。要確定是哪一家，請看發票或收據上的公司名稱與統編。</p>` : '';
    const paintShops = (box, l) => result(box, { how: 'partial', shop: 1, hits: l }, q, li);
    if (r.hits.length) paint = () => result(document.getElementById('hits'), r, q, li);
    else if (shops.length) paint = () => paintShops(document.getElementById('hits'), shops);
    wireShops = () => { const b = document.getElementById('shopb'); if (b) b.onclick = async () => { b.disabled = true; try { const l = await shopsBy(q), box = b.closest('.deep'); if (l.length) { const d = document.createElement('div'); box.replaceWith(d); paintShops(d, l); } else box.textContent = `沒有名稱開頭是「${q}」的商號。`; } catch { b.disabled = false; b.textContent = '下載失敗，再試一次'; } }; };
    body = r.hits.length
      ? (brand ? brandNote : '') + (typed ? `<p class="note">「${esc(typed)}」是簡體字，已改用「${esc(q)}」查。</p>` : '') + '<div id="hits"></div>' + (r.light ? `<p class="deep"><button class="plain" id="deep">也找名稱中間有「${esc(q)}」的公司</button><span class="sub">多下載約 3 MB，只含上市櫃、有工廠登記或裁罰的公司</span></p>` : '') + (looseKey(q).length > 1 && !r.clash ? `<p class="deep"><button class="plain" id="shopb">也找獨資、合夥商號</button><span class="sub">商行、企業社、小吃店等，不是公司</span></p>` : '')
      : brand ? brandNote : shops.length ? `<p class="note">${shops.some((x) => x.kind === '公司') ? '公司稅籍名單裡沒有這個名稱，以下是其他官方名單裡的。' : '沒有這個名稱的公司，以下是商號或其他單位。'}</p><div id="hits"></div>` : `<h2>找不到「${esc(q)}」</h2>${/^\d{8}$/.test(banIn(q)) && !validBan(banIn(q)) ? '<p class="note">這組統編的檢查碼不對，可能打錯了一個數字。</p>' : /^\d{7}$|^\d{9,10}$/.test(num) ? `<p class="note">統編是 8 碼，你輸入了 ${num.length} 碼。</p>` : looseKey(q).length < 2 ? '<p class="note">這個字太籠統，請加上公司名稱的前兩個字。</p>' : ''}${near.length ? `<p>名稱最接近的是：</p><ul class="rows found">${near.map(li).join('')}</ul>` : ''}<p>這裡收錄上市櫃與興櫃公司、有工廠登記或裁罰的公司，以及財政部稅籍資料裡的公司與營業中的商號。可以改用統編或名稱開頭的字查，或到 ${ext('https://findbiz.nat.gov.tw/', '經濟部商工登記公示資料')}確認正式名稱。</p>`;
  } else {
    const last = seen.get(), recent = db.ann.filter((a) => a.kind === 'equip' && a.status !== 'superseded').sort(newest).slice(0, 8);
    body = `<div class="ways"><a href="#/check">${ICON('M9 6h11M9 12h11M9 18h11M3 6l1 1 2-2M3 12l1 1 2-2M3 18l1 1 2-2')}<b>名單健檢</b><span>貼上一串公司，一次比對分數與風險</span></a><a href="#/calc">${ICON('M6 3h12v18H6zM9 7h6M9 12h1M14 12h1M9 16h1M14 16h1')}<b>財報試算</b><span>填入對方給的報表數字，自動算財務狀況</span></a><a href="#/deal">${ICON('M4 11l8-7 8 7M6 10v10h12V10M10 20v-6h4v6')}<b>成交行情</b><span>各地房子和土地近三年的成交價</span></a><a href="#/car">${ICON('M3 16v-4l2-6h14l2 6v4zM3 12h18M6 16v3M18 16v3')}<b>收車檢查</b><span>輸入車牌查失竊，順便推估車價</span></a><a href="#/sources">${ICON('M4 6c0-4 16-4 16 0v12c0 4-16 4-16 0zM4 6c0 4 16 4 16 0M4 12c0 4 16 4 16 0')}<b>資料來源</b><span>更新時間、筆數與已知限制</span></a></div>
      ${last.length ? `<div><h2>最近看過</h2><div class="chips">${last.map((c) => `<a href="${link(c)}">${esc(c.name)}</a>`).join('')}<button class="link" id="forget">清除</button></div></div>` : ''}
      ${recent.length ? `<div class="wide"><h2>最近的設備採購公告</h2>${gap('mops')}${annRows(recent, true)}${shortSpan()}</div>` : ''}`;
    // 收錄量放最前面，像儀表板一樣先看到資料規模與狀態
    body = `<div class="bare kpis">${[['tax', '公司稅籍', '家'], ['history', '登記變更', '筆'], ['labor', '勞動裁罰與滯納', '筆'], ['factory', '生產中工廠', '座'], ['trade', '進出口廠商', '家'], ['moenv', '環境部裁罰', '筆']].map(([id, t, u]) => { const x = src(id); return x ? `<div class="kpi ${x.status === 'ok' ? 'ok' : x.status === 'missing' ? 'no' : 'hm'}"><span>${t}</span><b>${x.rows ? `${big(x.rows)}<small>${u}</small>` : '—'}</b><p>${x.status === 'ok' ? (/T/.test(x.fetchedAt ?? '') ? `${twTime(x.fetchedAt).slice(5, 10)} 更新` : '已取得') : x.status === 'missing' ? '這次未取得' : '部分未更新'}</p></div>` : ''; }).join('')}</div>${body}`;
  }
  view.innerHTML = q ? `<section class="hero mini wrap">${searchForm(q)}</section><section class="body sheet"><h1 class="who">搜尋公司</h1><div>${body}</div></section>`
    : `<section class="hero front wrap"><h1><span>一家公司，</span><span>一頁看完公開紀錄</span></h1><p>登記變更、裁罰、停權、工廠與標案。上市櫃和未上市櫃公司都查得到，每一筆都附來源。</p>${searchForm()}<p class="eg"><span class="mute">例如</span><a href="#/c/22099131">2330</a><a href="#/s/%E5%8F%B0%E7%A9%8D%E9%9B%BB">台積電</a><a href="#/c/82872427">82872427</a><a href="#/c/94002678">94002678</a></p></section><section class="body sheet home2">${body}</section>`;
  bindSearch();
  if (paint) paint();
  wireShops?.();
  const dp = document.getElementById('deep'); if (dp) dp.onclick = async () => { dp.disabled = true; dp.textContent = '搜尋中…'; deep.add(q); try { await home(q, () => dp.isConnected); } catch { deep.delete(q); dp.disabled = false; dp.textContent = '下載失敗，再試一次'; } };
  const fg = document.getElementById('forget'); if (fg) fg.onclick = () => { seen.clear(); home(); };
}

function annRows(list, showCo) {
  if (!list.length) return '';
  return `<ul class="rows">${list.map((a) => {
    const c = db.byCode.get(a.code);
    const other = db.annById.get(a.supersededBy ?? a.reviewWith);
    const state = a.status === 'superseded' ? `<p class="sub"><span class="tag">未計入合計</span>${esc(a.reason)}${other ? `，見 ${esc(other.date)} ${esc(other.time)} 公告` : ''}</p>`
      : a.status === 'review' ? `<p class="sub"><span class="tag warn">待核對</span>${esc(a.reason)}${other ? `，請對照 ${esc(other.date)} ${esc(other.time)} 公告` : ''}</p>` : '';
    const when = a.start ? (a.range ? `${a.start} 至 ${a.end}` : a.start) : '';
    return `<li class="${a.status === 'superseded' ? 'off' : ''}"><time>${esc(a.date)}</time><div>${showCo ? `<a href="${c ? link(c) : '#/'}">${esc(a.company)}（${esc(a.code)}）</a> ` : ''}<span class="title">${esc(a.subject)}</span>
      <p class="sub">${[a.asset && `標的：${esc(a.asset)}`, a.counterparty && `賣方：${esc(a.counterparty)}`, when && `事實發生日：${esc(when)}${a.range ? '（累計期間）' : ''}`].filter(Boolean).join('　')}</p>
${state}
      ${a.quote ? `<p class="sub">金額依據：「${esc(a.quote)}」</p>` : ''}
      <details class="orig"><summary>公告全文</summary><pre tabindex="0">${esc(a.body)}</pre><p class="sub">發言時間 ${esc(a.date)} ${esc(a.time)}，公司代號 ${esc(a.code)}。${ext('https://mops.twse.com.tw/mops/#/web/t05st01', '到公開資訊觀測站核對')}</p></details></div>
      <span class="num">${a.kind === 'equip' ? money(a.amount, a.currency) : ''}</span></li>`;
  }).join('')}</ul>`;
}
const more = (rows, render, n = 5) => (rows.length <= n + 2 ? render(rows) : `${render(rows.slice(0, n))}<details><summary>再看 ${int(rows.length - n)} 筆</summary>${render(rows.slice(n))}</details>`);

/** 裁判書：本站先算好件數，再附司法院連結。沒查到只代表收錄的月份裡沒有。 */
const jidUrl = (id) => `https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=${encodeURIComponent(id)}`;
function courtSec(c, jud, ok, old, tax, nm) {
  // 外國公司的在台分公司沒有總公司頁；裁判書寫的是外國本公司的名稱，用那個名稱查。
  const solo = /^外國公司在台之分公司$/.test(tax?.org) && !tax.parent, branch = !solo && /分公司|辦事處|營業所$/.test(c.name), who = (solo && motherName(c.name)) || c.name;
  const k = db.meta.court, has = ok && k && c.ban, all = jud?.side ? jud.side.reduce((a, b) => a + b, 0) : 0;
  const range = k && (k.n > 1 ? `${k.from} 到 ${k.to}` : k.from);
  const rows = (r) => `<ul class="rows">${r.map(([id, court, title, role, n]) => { const [, y, w, no, d] = id.split(','); return `<li><time>${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}</time><div>${ext(jidUrl(id), title || '（沒有案由）')}<p class="sub">${esc(court)}　${esc(`${y} 年度${w}字第 ${no} 號`)}${n ? `　共 ${n} 份，列最新一份` : ''}</p></div><span class="num">${esc(role)}</span></li>`; }).join('')}</ul>`;
  const sides = all && [['被告、相對人或債務人', jud.side[1]], ['原告、聲請人或債權人', jud.side[0]], ['上訴、抗告或其他', jud.side[2]]].filter((x) => x[1]);
  const top = !has ? '<p class="mute">這家公司的件數本站沒有算到，請用下面的連結查。</p>'
    : jud?.same ? `<p><b>同名公司不只一家，無法判斷。</b>${range} 公開的裁判書中，有 ${int(jud.same)} 件的當事人叫這個名稱，但裁判書沒有寫統一編號，請點下面的連結核對。</p>`
    : all ? `<dl class="court">${sides.map(([t, n]) => `<div><dt>${t}</dt><dd>${int(n)} 件</dd></div>`).join('')}</dl>
      <p class="mute">${range} 公開的裁判書中，以這家公司為當事人的共 ${int(all)} 件${jud.docs ? `（${int(jud.docs)} 份裁判書，同一案號只算一件）` : ''}。上訴後案號不同，會另算一件。有案件不代表有過失${c.code ? '，不計入健檢分數' : '；健檢分數只看近一年被追討借款或票據的案件'}。</p>
      ${jud.t.length > 1 ? `<p class="sub">常見案由：${jud.t.map(([t, n]) => `<span class="nw">${esc(t || '沒有案由')} ${int(n)}</span>`).join('、')}</p>` : ''}
      ${more(jud.r, rows, 5)}${all > jud.r.length ? `<p class="mute">只列最近 ${jud.r.length} 件，其餘到司法院看。</p>` : ''}`
      : branch ? `<p><b>分公司的案件算在總公司。</b>請查總公司的頁面，或用下面的連結查。</p>`
      : `<p><b>${old ? '用現在的名稱沒有查到。' : '沒有查到。'}</b>${range} 公開的裁判書中，沒有以這家公司為當事人的案件。更早、最近三個月、${esc(db.meta.histFrom ?? '')} 以前的舊名或不公開的不在內。</p>`;
  // 只有真的查過、確定沒有才寫 0；同名無法判斷、分公司、沒算到的都不能寫成 0。
  const zero = has && !all && !jud?.same && !old && !branch;
  const tw = who.replace(/台/g, '臺');
  const links = `<ul class="outs"><li><a href="${esc(courtUrl(who))}" target="_blank" rel="noopener"><b>到司法院查全部年份</b><span>內文提到公司名就會列出，不一定是當事人；顯示「查無資料」就是沒有</span></a></li>${tw !== who ? `<li><a href="${esc(courtUrl(tw))}" target="_blank" rel="noopener"><b>改用「臺」字再查</b><span>判決書可能寫成${esc(tw)}</span></a></li>` : ''}</ul>`;
  const nmLinks = nm?.length ? `<p class="sub">用登記過的其他名稱查：${nm.slice(0, 4).map(([t]) => `<a href="${esc(courtUrl(t))}" target="_blank" rel="noopener">${esc(t)}</a>`).join('、')}${has ? '。上面的件數已經包含這些名稱' : ''}</p>` : '';
  return { hid: 'h-court', tab: '判決', html: `<h2 id="h-court">法院判決${all || zero ? `（${int(all)}）` : ''}</h2>${top}${old ? `<p class="note">另外有當事人用的是別的名稱：${old.map(([t, n, why]) => `<a href="${esc(courtUrl(t))}" target="_blank" rel="noopener">${esc(t)}</a>（${int(n)} 件，${why === 2 ? '只差組織型態' : '健保名單上同一個統編'}）`).join('、')}。裁判書沒有寫統編，所以沒有算進件數。</p>` : ''}${nmLinks}${links}` };
}

const lawOf = (p) => (p.src === 'sfb' ? '證券法令與資訊申報' : p.law.replace(/^\d+[.、]\s*/, '').match(/^[^第\d\s;；、,，]*?(?:法|條例|規則|標準|辦法)/)?.[0].replace(/^勞基法$/, '勞動基準法') ?? '其他');
/** 依法規篩選：四種以內用按鈕，更多就用選單，手機上才不會佔掉好幾行。 */
const lawPick = (list) => {
  const g = [...groupBy(list, lawOf)].sort((a, b) => b[1].length - a[1].length);
  if (g.length < 2) return '';
  if (g.length < 5) return `<div class="filter" role="group" aria-label="依法規篩選"><button data-law="">全部 ${list.length}</button>${g.map(([l, r]) => `<button data-law="${esc(l)}">${esc(l)} ${r.length}</button>`).join('')}</div>`;
  return `<p class="pickone"><label for="law">依法規篩選</label><select id="law"><option value="">全部（${list.length}）</option>${g.map(([l, r]) => `<option value="${esc(l)}">${esc(l)}（${r.length}）</option>`).join('')}</select></p>`;
};
const penRows = (own) => (r) => `<ul class="rows">${r.map((p) => `<li${p.void ? ' class="off"' : ''}><time>${esc(p.date)}</time><div>${esc(p.fact || p.law)}<p class="sub">${p.fact ? `${esc(p.law)}　` : ''}${esc(p.agency)}${p.no ? `　${esc(p.no)}` : ''}</p>${nameKey(p.name) === nameKey(own) ? '' : `<p class="sub">處分對象：${esc(bare(p.name, own))}</p>`}${p.rep ? `<p class="sub"><span class="tag">來源列了 ${p.rep} 次，只算 1 次</span></p>` : ''}${p.hurt ? `<p class="sub"><span class="tag warn">職災 ${int(p.hurt)} 人受災</span>${p.hurtOn ? `${esc(p.hurtOn)} 發生` : ''}</p>` : ''}${p.st ? `<p class="sub"><span class="tag${p.void ? ' good' : /尚未/.test(p.st) ? ' warn' : ''}">${esc(p.st)}</span></p>` : ''}${p.was ? `<p class="sub">金額依公告備註更正，原列 ${money(p.was)}</p>` : ''}</div>${p.fine ? `<span class="num ${p.void ? 'mute' : 'bad'}">${money(p.fine)}</span>` : '<span class="sub">未列金額</span>'}</li>`).join('')}</ul>`;
/** 頁首的複製統編、分享與匯出 PDF。textOf 在按下時才組出要分享的摘要。 */
function bindActs(c, textOf) {
  wirePrint();
  document.getElementById('share').onclick = async (e) => {
    const b = e.target, text = textOf();
    if (navigator.share) { try { await navigator.share({ title: c.name, text, url: location.href }); } catch { /* 使用者取消 */ } return; }
    try { await navigator.clipboard.writeText(`${text}\n${location.href}`); b.textContent = '已複製摘要'; } catch { b.textContent = '無法複製'; }
    setTimeout(() => { b.textContent = '分享'; }, 2000);
  };
  const cp = document.getElementById('copy');
  if (cp) cp.onclick = async () => { try { await navigator.clipboard.writeText(c.ban); cp.textContent = '已複製'; } catch { cp.textContent = '無法複製'; } setTimeout(() => { cp.textContent = '複製統編'; }, 2000); };
}
/** 裁罰清單與依法規篩選。 */
function bindPen(penalties, own) {
  const pl = document.getElementById('pl');
  const showPen = (law) => {
    pl.innerHTML = more(law ? penalties.filter((p) => lawOf(p) === law) : penalties, penRows(own));
    view.querySelectorAll('[data-law]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.law === (law ?? ''))));
  };
  if (pl) { showPen(); view.querySelectorAll('[data-law]').forEach((b) => { b.onclick = () => showPen(b.dataset.law || undefined); }); const ls = document.getElementById('law'); if (ls) ls.onchange = () => showPen(ls.value || undefined); }
}
/** 歷程圖依寬度重畫。 */
let drawLife = () => {}, lifeW = 0;
addEventListener('resize', () => { if (lifeW !== innerWidth) { lifeW = innerWidth; drawLife(); } });
/** 捲動時標示目前看到哪一段。 */
let watcher, picked = '';
for (const e of ['wheel', 'touchmove', 'keydown']) addEventListener(e, () => { picked = ''; }, { passive: true });
function watchSections() {
  watcher?.disconnect();
  const bs = [...view.querySelectorAll('[data-to]')], hs = bs.map((b) => document.getElementById(b.dataset.to)), nav = view.querySelector('.tools'), wide = matchMedia('(min-width:981px)').matches;
  let cur = -1; picked = '';
  const mark = () => {
    // 剛點過的章節優先：右欄和頁尾的段落捲不到最上面，只看位置會標錯。
    const at = picked ? bs.findIndex((b) => b.dataset.to === picked) : hs.reduce((best, h, i) => { const y = h.getBoundingClientRect().top; return h.offsetParent && y < 190 && !(wide && h.closest('.side')) && (best < 0 || y > hs[best].getBoundingClientRect().top) ? i : best; }, -1);
    if (at === cur) return; cur = at;
    bs.forEach((b, i) => (i === at ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current')));
    // 目前段落的按鈕捲進可見範圍，手機才看得到自己在哪。
    if (bs[at] && nav.scrollWidth > nav.clientWidth) nav.scrollTo({ left: bs[at].offsetLeft - nav.clientWidth / 3 });
  };
  // 每次捲動都重算，停下來時標示才會剛好是眼前這一段。
  let due = 0; const onScroll = () => { due ||= requestAnimationFrame(() => { due = 0; if (nav.isConnected) mark(); }); };
  addEventListener('scroll', onScroll, { passive: true });
  watcher = { disconnect: () => removeEventListener('scroll', onScroll) }; mark();
}

const years = (d) => { const [y, m, x] = d.split('-').map(Number), [Y, M, X] = today().split('-').map(Number); return Y - y - (M < m || (M === m && X < x) ? 1 : 0); };
/** 和同業比的長條；位置每 5% 一格，所以寫「約」。 */
const peerHtml = (t, [n, caps, dates]) => {
  const bar = (name, val, k, say, mid) => `<li><div class="pk"><span>${name}</span><b>${val}</b></div><svg class="pb" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true"><rect width="100" height="6"/><rect class="on" width="${Math.max(k, 2)}" height="6"/><rect class="md" x="49.7" width=".6" height="6"/></svg><p class="sub">${say}　${mid}</p></li>`;
  const c = rank(caps, t.capital), later = dates.filter((x) => x > t.since).length * 5;
  return `<h2 id="h-peer">和同業比</h2><p class="mute">稅籍營業項目同為「${esc(t.industry)}」的營業中公司，共 ${int(n)} 家。</p><ul class="peer">${bar('稅籍資本額', money(t.capital), c, c ? `約比 ${c}% 的同業高` : '在同業最低的 5% 左右', `同業中間值 ${money(middle(caps))}`)}${bar('稅籍登記', `滿 ${years(t.since)} 年`, later, later ? `約比 ${later}% 的同業早登記` : '在同業最晚登記的 5% 左右', `同業中間值滿 ${years(middle(dates))} 年`)}</ul><p class="sub">資本額是登記的數字，不代表營收或實際規模；這項不影響健檢分數。</p>${from('tax')}`;
};
/** 稅籍營業項目 → 同業行情；對不到行業時沒有 row，仍可看規模相近的公司。 */
const sectorFor = async (t) => { if (!t?.industry || t.status) return null; const s = await lazy('sector.json'), k = s.i[t.industry]; return { ...s, row: k ? s.g[k] : null }; };
/** 同業行情。收掉的比例只有公司的，商號不列。 */
const mktHtml = (t, sec, shop) => {
  const yuan = (k) => money(k * 1000), city = areaOf(t?.address ?? '').slice(0, 3), up = (v) => (Math.abs(v) < 0.005 ? '差不多' : `${v > 0 ? '多' : '少'} ${Math.abs(v * 100).toFixed(1)}%`);
  const [name = '', avg, n, grow1, firms, cities = {}] = sec.row ?? [], o = shop ? null : outlook(sec.x, t.industry, t.capital);
  const like = o && { both: `營業項目同為「${esc(t.industry)}」、資本額也在「${o.band}」`, trade: `營業項目同為「${esc(t.industry)}」`, cap: `資本額同樣在「${o.band}」` }[o.how];
  if (!sec.row && !o) return '';
  return `${o ? `<h3>條件相近的公司</h3><p><b class="${o.pct >= o.all * 1.4 ? 'bad' : ''}">${o.pct}%</b> 在兩年內解散或停業，全體公司是 ${o.all}%。</p><p class="sub">${like}的 ${int(o.n)} 家公司。這是同一類公司的整體比例，不是這家公司的預測，不影響健檢分數。</p>` : ''}
    ${sec.row ? `<h3>同業行情 <small>${esc(name)}</small></h3>${facts([['全國平均', `約 ${yuan(avg)}`, `${sec.y} 年每家的年營業額，${int(n)} 家平均，含商號`], [`${city}平均`, cities[city] && `約 ${yuan(cities[city])}`], ['今年景氣', grow1 != null && `<span class="${grow1 < -0.05 ? 'bad' : ''}">比去年同期${up(grow1)}</span>`, `${sec.now} 年 1 到 ${sec.m} 月的行業總營業額`], ['同業家數', firms != null && `比去年同期${up(firms)}`]])}<p class="sub">這是整個行業的數字，不是這家${shop ? '商號' : '公司'}的。平均會被少數大公司拉高。對方說的營業額和行情差很多時，請他用 401${shop ? '／403' : ''} 申報書說明。</p>${from('sector')}` : ''}`;
};
/** 未上市櫃公司與商號的經濟狀況：資金壓力、營運跡象、同業行情。 */
const ecoHtml = (e, t, sec, court, shop) => {
  const say = `${e.level ? '' : '公開紀錄'}${STRESS[e.level]}`, row = (tag, cls, h, d) => `<li><div><span class="tag ${cls}">${tag}</span><b>${h}</b>${d ? `<p class="sub">${d}</p>` : ''}</div></li>`;
  const bad = e.bad.map(([k, lv, h, d]) => row(lv === 2 ? '嚴重' : '留意', lv === 2 ? 'alert' : 'warn', h, `${k === 'kin' ? `${d.slice(0, 5).map(([b, t, a, l]) => `<a href="#/c/${esc(b)}">${esc(t)}</a>（${[a && `被追討借款或票據 ${int(a)} 件`, l && `退休金遲繳 ${int(l)} 批`].filter(Boolean).join('、')}）`).join('、')}${d.length > 5 ? '等' : ''}。代表人同名，登記在同一個門牌，很可能是同一位，請向對方確認。` : esc(d)}${/^owe/.test(k) ? '　<button class="link" data-to="h-court">看判決</button>' : k === 'late' && !shop ? '　<button class="link" data-to="h-late">看明細</button>' : ''}`)).join('');
  const good = e.good.map(([k, h, d]) => row('有', 'good', h, k === 'up' ? `${money(d[0])} → ${money(d[1])}` : k === 'fac' ? `${int(d)} 座` : k === 'sub' ? `${int(d)} 次` : k === 'food' ? `${int(d)} 處` : '')).join('');
  const mkt = sec ? mktHtml(t, sec, shop) : '';
  return `<h2 id="h-eco">經濟狀況</h2><p class="mute">看不到財報，所以從公開紀錄找線索，判斷有沒有付不出錢，以及生意有沒有在做。</p>
    <h3>資金壓力：<span class="${e.level === 2 ? 'bad' : e.level ? 'mid' : ''}">${say}</span></h3>${bad ? `<ul class="rows eco">${bad}</ul>` : `<p class="mute">${shop ? '沒有查到員工退休金遲繳。' : '沒有查到被追討欠款、員工退休金遲繳或停業，同一位代表人、同一個門牌的其他公司也沒有。'}沒有查到不代表沒有欠錢，銀行借款和退票都不公開。</p>`}
    ${e.bad.some((x) => x[0] === 'owe0') ? `<p class="sub">回頭驗證過：2024 年被追討借款或票據的公司，到現在有 ${CHECKED.debtOnce[0]}% 到 ${CHECKED.debtMany[0]}% 已解散或停業，全體公司是 ${CHECKED.all[0]}%。被追討不代表一定欠錢，同一筆債也可能有好幾件。</p>` : ''}${shop ? '<p class="sub">判決只寫商號名稱，分不出是哪一家，所以看不出有沒有被追討欠款。請到司法院查。</p>' : court ? '' : '<p class="sub">這次沒有判決資料，看不出有沒有被追討欠款。</p>'}
    <h3>營運跡象</h3>${good ? `<ul class="rows eco">${good}</ul>` : `<p class="mute">沒有查到${shop ? '' : '增資、'}工廠、進出口、補助或食品場所。很多服務業本來就不會有這些紀錄。</p>`}${mkt || ''}`;
};
/** 增減幅度；十倍以上改寫成倍數，比百分比好懂。 */
const grow = (b, a) => (b / a >= 10 ? `${int(Math.round(b / a))} 倍` : `${int(Math.abs(Math.round((b / a - 1) * 100)))}%`);
const amt = (a, b, by) => `<span class="nw">${money(a)} →</span> <span class="nw">${money(b)} ${by}</span>`;
/** 一筆變更 → [顏色, 標籤, 說明]；同一天改了幾件事就分開列。 */
const evParts = ([day, k, a, b], names, cur) => {
  const x = k & (EV.name | EV.org) && (names?.find((n) => n[2] === day) ?? (names?.some((n) => n[1] === day) && [cur])), from = x ? `原名 ${esc(x[0])}` : '';
  const pct = a && b ? Math.abs(Math.round((b / a - 1) * 100)) : 0, by = pct ? `<small>${b > a ? '▲' : '▼'} ${grow(b, a)}</small>` : '';
  return [
    k & EV.start && ['', '設立', b ? `資本額 ${money(b)}` : ''],
    k & EV.name && ['hm', '改名', from], k & EV.org && ['', '改組織', from],
    k & EV.up && ['up', '增資', amt(a, b, by)], k & EV.down && ['down', '減資', amt(a, b, by)],
    k & EV.rep && ['hm', '換代表人', ''], k & EV.zone ? ['hm', '搬到別區', ''] : k & EV.addr && ['', '搬遷', ''],
  ].filter(Boolean);
};
const evRows = (r, names, cur) => `<ul class="tl">${r.map((e) => { const p = evParts(e, names, cur); return `<li class="${p[0]?.[0] ?? ''}"><time>${esc(e[0])}</time><div>${p.map(([c, t, d]) => `<p><b class="ev ${c}">${t}</b>${d}</p>`).join('')}</div></li>`; }).join('')}</ul>`;
const WIDE = ['營業項目', '進出口', '地址', '網站'];
const facts = (list) => `<dl class="facts">${list.filter((x) => x && x[1]).map(([k, v, sub]) => `<div${WIDE.includes(k) ? ' class="wide"' : ''}><dt>${k}</dt><dd>${v}${sub ? `<span class="sub">${sub}</span>` : ''}</dd></div>`).join('')}</dl>`;
/** 來源連結。一個來源有好幾份檔案時，連到這家公司所在市場的那一份，讀者才對得回原文。 */
const linksOf = (id, part) => { const x = src(id), t = x.name.split('：')[0], l = x.files ?? [], own = part ? l.filter((f) => f[0] === part) : []; return (own.length ? own : l.some((f) => f[1]) ? l : [['', '', x.page]]).map(([p, k, u]) => ext(u, `${k && !own.length ? k : t}${own.length ? `（${[p, k].filter(Boolean).join('')}）` : ''}`)); };
const fromOf = (part, ...ids) => (!ids.some((x) => src(x)) ? '' : `<p class="sub from">來源：${ids.filter((x) => src(x)).flatMap((x) => linksOf(x, part)).join('、')}</p>`);
const from = (...ids) => fromOf('', ...ids);
/** 動產擔保每個市各有一份檔，台南每年一份。 */
const LIEN_TNN = { 2021: 139900, 2022: 150785, 2023: 163922, 2024: 168956, 2025: 172978, 2026: 176747 };
const lienFrom = (rows, c) => {
  const url = new Map(); for (const [d, , , , , , city] of rows) { const y = d.slice(0, 4), t = city === '台南市' ? `${city} ${+y - 1911} 年` : city, f = src('lien')?.files?.find((x) => x[0] === city)?.[2]; url.set(t, city === '台南市' && LIEN_TNN[y] ? `https://data.gov.tw/dataset/${LIEN_TNN[y]}` : f); }
  const cities = new Set(rows.map((r) => r[6])), ntp = cities.has('台北市') || cities.has('新北市'), tn = cities.has('台南市');
  const key = [ntp && `統編 <b>${esc(c.ban)}</b>`, tn && `${ntp ? '台南市搜尋' : ''}${c.shop ? '商號' : '公司'}名稱`].filter(Boolean).join('，');
  return `<p class="sub">來源：${[...url].map(([t, u]) => ext(u, `${t}動產擔保登記清冊`)).join('、')}</p><p class="sub">核對方法：下載檔案，搜尋${key}${cities.has('台北市') ? '。台北市的日期是民國年，2025-12-05 會寫成 1141205' : ''}。</p>`;
};

/** 內容來自 biz 檔的段落；那個檔沒載到時不能寫「沒有」。 */
const BIZ_SEC = new Set(['h-ev', 'h-pre', 'h-osha', 'h-bad', 'h-lien', 'h-tm', 'h-shop', 'h-good']);
const lostNote = (l) => (l.length ? `<p class="note"><b class="mid">這次沒有載入成功：${l.join('、')}。</b>沒有列出不代表沒有紀錄。<button type="button" class="link" data-again>重新載入</button></p>` : '');
view.addEventListener('click', (e) => { if (e.target.closest('[data-again]')) render(); });
/** 用統編對得準的紀錄：公司與商號共用同一種呈現。 */
const lienHtml = (biz, c) => `<p>${c.noName ? '這個統編' : esc(c.name)}是<b>債務人</b>。沒有還錢時，下面的債權人可以取回或拍賣擔保品。</p>${more(biz.lien, (r) => `<ul class="liens">${r.map(([d, kd, who, amt, start, end, city, no, what, owner, worth]) => `<li><div class="lh"><div><span class="tag">${['動產抵押', '附條件買賣', '信託占有'][kd] ?? '動產擔保'}</span><b>${esc(who)}</b><small>債權人</small></div>${amt ? `<div class="num"><b>${money(amt)}</b><small>擔保額度</small></div>` : ''}</div>
      <dl>${[['擔保品', what && esc(what)], ['登記價值', worth && money(worth)], ['登記日期', esc(d)], ['登記編號', `${esc(city)} ${esc(no)}`], ['契約期間', end && `${esc(start)} 到 ${esc(end)}`]].filter((x) => x[1]).map(([t, v]) => `<div${t === '契約期間' ? ' class="long"' : ''}><dt>${t}</dt><dd>${v}</dd></div>`).join('')}</dl>${owner ? `<p class="own">擔保品的主人是${owner === '個人' ? '個人' : `<a href="#/s/${encodeURIComponent(owner)}">${esc(owner)}</a>`}，不是這家公司。</p>` : ''}</li>`).join('')}</ul>`, 6)}<details><summary>怎麼看這些登記</summary><ul class="tips"><li>這種登記很常見，不計入健檢分數。</li>${biz.lien.some((x) => x[1] >= 0) ? '<li>擔保額度是登記的上限，不是目前欠款。</li><li>契約期間通常設得很長，不是還款期限。</li><li>同一筆債權可能登記好幾次，所以不加總。</li>' : ''}${biz.lien.some((x) => x[1] < 0) ? '<li>台南市的清冊沒有金額、到期與註銷資料，列出的可能已經結清。</li>' : ''}</ul></details>${lienFrom(biz.lien, c)}`;
const oshaHtml = (biz) => `<ul class="rows">${biz.osha.map(([d, t, m, w]) => `<li><time>${esc(d)}</time><div>${esc(t)}<p class="sub">${esc(w)}</p></div><span class="num">${m ? `罹災 ${int(m)} 人` : ''}</span></li>`).join('')}</ul>${from('osha')}`;
const badHtml = (biz) => `<ul class="rows">${biz.bad.map(([a, b, why, org, cs]) => `<li><time>${esc(a)}</time><div>${esc(why)}<p class="sub">${esc(cs)}</p><p class="sub">${esc(org)}刊登，停權到 ${esc(b)}</p></div><span></span></li>`).join('')}</ul>${from('pccbad')}`;
const goodOf = (biz) => [...(biz.good ?? []).map(([a, b, why, org]) => [a, `政府採購優良廠商`, `${why}。${org}，獎勵到 ${b}`, null]), ...(biz.sub ?? []).map(([y, t, n]) => [String(y), t, '政府補助', n])];
const goodHtml = (biz, good) => more(good, (r) => `<ul class="rows">${r.map(([d, t, w, m]) => `<li><time>${esc(d)}</time><div>${esc(t)}<p class="sub">${esc(w)}</p></div><span class="num">${m ? money(m) : ''}</span></li>`).join('')}</ul>`, 6) + from(...(biz.sub ? ['subsidy'] : []), ...(biz.good ? ['award'] : []));
const tradeOf = (biz) => biz.trade && (biz.trade[1] || biz.trade[2] ? `有${biz.trade[1] ? '進口' : ''}${biz.trade[1] && biz.trade[2] ? '、' : ''}${biz.trade[2] ? '出口' : ''}資格` : '曾登記，目前沒有進出口資格');

const facHtml = (l, name) => more(l, (r) => `<ul class="rows">${r.map((x) => `<li><time>${esc(x.date || '')}</time><div>${esc(bare(x.name, name))}${x.st ? ` <span class="tag alert">${esc(x.st.replace('-', '：'))}</span>` : ''}<p class="sub">${esc(x.address)}</p><p class="sub">${[x.no && `登記編號 ${esc(x.no)}`, esc(x.products || x.industry), x.boss && `<span class="nw">負責人 ${esc(x.boss)}</span>`, x.address && map(x.address)].filter(Boolean).join('　')}</p></div><span></span></li>`).join('')}</ul>`, 6) + from('factory');
const foodHtml = (biz) => `<p class="mute">業者向食藥署登錄的門市、賣場與工廠，可能沒有即時更新。</p>${more(biz.food, (r) => `<ul class="rows found">${r.map(([at, ...k]) => `<li><div>${esc(at)}<p class="sub">${k.map((x) => esc(x.replace('工廠/製造場所', '製造場所'))).join('、')}</p></div><span class="num">${map(at)}</span></li>`).join('')}</ul>`, 6)}${biz.foodN ? `<p class="mute">只列前 ${biz.food.length} 處。</p>` : ''}${from('food')}`;
/** 名單裡沒有對到公司的，再看是不是商號：統編要相同，或名稱完全相同。只有一家時附上有寫統編的紀錄。 */
async function shopFor(input) {
  const ban = banIn(input), l = ban ? [await shopOf(ban)].filter(Boolean) : (await shopsBy(input)).filter((x) => nameKey(x.name) === nameKey(input));
  if (!l.length) return null;
  const b = l.length === 1 ? await bizOf(l[0].ban) : {}, live = (b.bad ?? []).some((x) => x[1] >= today());
  return { shops: l, pen: b.pen?.length, late: b.late?.length, had: [live && ['停權中', 1], b.pen && [`勞動裁罰 ${int(b.pen.length)} 筆`, 1], b.osha && [`重大職災 ${int(b.osha.length)} 件`, 1], b.lien && [`動產擔保 ${int(b.lien.length)} 筆`], b.fac && [`工廠 ${int(b.fac.length)} 座`], b.food && [`食品場所 ${int(b.foodN ?? b.food.length)} 處`]].filter(Boolean) };
}
/** 代表人同名、門牌相同的已結束公司。只列事實，不扣分。 */
const preHtml = (l, all, since) => `<p>代表人和這家公司<b>同名</b>，登記在<b>同一個門牌</b>，但已經解散或廢止。很可能是同一位代表人，請向對方確認。</p><ul class="rows found">${l.map(([b, t, end, page, pen, jud, late, bad]) => {
  const near = since && /^\d/.test(end) && Math.abs(Date.parse(end) - Date.parse(since)) < 366 * 864e5;
  const had = [bad && '<b class="bad">政府採購停權</b>', pen && `裁罰 ${int(pen)} 筆`, late && `勞退滯納 ${int(late)} 筆`, jud && `判決 ${int(jud)} 件`].filter(Boolean).join('、');
  return `<li><div>${page ? `<a href="#/c/${esc(b)}">${esc(t)}</a>` : `<b>${esc(t)}</b>`}<p class="sub">統編 ${esc(b)}</p>${had ? `<p class="sub">留下的紀錄：${had}</p>` : ''}${near ? '<p class="clue"><span class="tag warn">和這家公司設立相隔不到一年</span></p>' : ''}</div><span class="mute">${/^\d/.test(end) ? `${esc(end)} 解散` : esc(end)}</span></li>`;
}).join('')}</ul>${all ? `<p class="mute">共 ${int(all)} 家，只列最近 ${l.length} 家。</p>` : ''}<p class="sub">結束公司有很多正常原因，例如合併或換行業，所以不扣分。</p>`;
const lateHtml = (l, by) => `<p class="mute">以${by}名稱比對。這是遲繳加徵的滯納金，不計入裁罰。</p>${more(l, (r) => `<ul class="rows">${r.map(([d, m]) => `<li><time>${esc(d)}</time><div>未按時繳納勞工退休金</div><span class="num">${m ? `${int(m)}元` : ''}</span></li>`).join('')}</ul>`)}`;
/** 總公司頁的分公司清單。紀錄掛在分公司統編底下的，不會算進總公司的件數，所以在這裡標出來。 */
const branchHtml = ([open, shut, l], name) => `<p>營業中 ${int(open)} 家${shut ? `，停業或已結束 ${int(shut)} 家` : ''}。</p>${l.some((r) => r[5]) ? '<p class="mute">有標記的，紀錄是登記在分公司的統編底下，沒有算進這一頁的件數與分數。</p>' : ''}${more(l, (r) => `<ul class="rows">${r.map(([ban, nm, area, since, st, f]) => `<li><time>${esc(since)}</time><div><b><a href="#/c/${esc(ban)}">${esc(bare(nm, name))}</a></b><p class="sub">統編 ${esc(ban)}${area ? `　${esc(area)}` : ''}${statusTag(st)}</p>${f ? `<p class="sub">${[f[0] && '<b class="bad">政府採購停權中</b>', f[1] && `<b class="bad">重大職災 ${int(f[1])} 件</b>`, f[2] && `動產擔保 ${int(f[2])} 筆`, f[3] && `工廠 ${int(f[3])} 座`].filter(Boolean).join('、')}</p>` : ''}</div><span></span></li>`).join('')}</ul>`, 6)}${open + shut > l.length ? `<p class="mute">只列 ${int(l.length)} 家：先列有紀錄的，再列營業中、最近設立的。</p>` : ''}${from('tax')}`;
/** 商號頁：名稱全國可以重複，不接以名稱比對的裁罰與判決。 */
function shopPage(s, biz, fail, sec) {
  const co = s.none && s.org === '公司', reg = regInfo(biz.reg), good = goodOf(biz), n = (l) => `（${int(l.length)}）`, had = [biz.pen && [`勞動裁罰${n(biz.pen)}`, `<p class="mute">勞動部名單沒有統編，是用商號名稱加主管縣市比對；同一縣市的商號依法不得同名。</p>${lawPick(biz.pen)}<div id="pl"></div>${from('labor')}`], biz.late && [`勞退滯納${n(biz.late)}`, lateHtml(biz.late, '商號') + from('labor')], biz.lien && [`動產擔保登記${n(biz.lien)}`, lienHtml(biz, s)], biz.bad && ['政府採購停權紀錄', badHtml(biz)], biz.osha && [`重大職業災害${n(biz.osha)}`, oshaHtml(biz)], good.length && [`政府補助與獎勵${n(good)}`, goodHtml(biz, good)], biz.fac && [`工廠登記${n(biz.fac)}`, facHtml(biz.fac, s.name)], biz.food && [`餐飲與食品場所（${int(biz.foodN ?? biz.food.length)}）`, foodHtml(biz)]].filter(Boolean);
  // 商號的負責人自己負擔債務，同業行情與退休金遲繳一樣能看。
  const eco = s.none ? '' : ecoHtml(economy({ biz, late: biz.late, factories: biz.fac?.length ?? 0, today: today() }), s, sec, false, true);
  if (co && biz.ev) had.unshift([`登記變更紀錄${n(biz.ev)}`, `<p class="mute">和前一次登記比較得出，只收 ${esc(db.meta.histFrom)} 之後。</p>${more(biz.ev, (r) => evRows(r, biz.nm, s.name), 6)}${from('history')}`]);
  const sum = [biz.pen && `・勞動裁罰 ${int(biz.pen.length)} 筆`, biz.late && `・勞退滯納 ${int(biz.late.length)} 筆`, biz.bad && '・政府採購停權紀錄', biz.osha && `・重大職業災害 ${int(biz.osha.length)} 件`, biz.lien && `・動產擔保 ${int(biz.lien.length)} 筆`].filter(Boolean);
  title(s.name); seen.add(s);
  view.innerHTML = `<section class="hero mini wrap">${searchForm()}</section><section class="wrap">${paperHead(s.none ? '公開紀錄報告' : '商號公開紀錄報告')}<div class="who"><div><h1>${esc(s.name)}</h1><p class="mute">${s.none ? `${esc(s.org ? `${s.org}　` : '')}${s.noName ? '名稱不詳' : `統編 ${esc(s.ban)}`}` : `${esc(s.org)}商號　統編 ${esc(s.ban)}`}</p></div><div class="acts"><button id="copy">複製統編</button><button id="share">分享</button><button data-print>匯出 PDF</button></div></div></section>
    <section class="body sheet">${lostNote(fail ? ['動產擔保、停權、職災、補助、進出口、工廠與食品登錄'] : [])}${s.none ? `<div><h2>${co ? '稅籍查無' : '只有部分紀錄'}</h2><p>${co ? `經濟部有這家公司的登記紀錄，但財政部的公司稅籍名單裡沒有它${biz.dis || reg && !regOk(reg.status) ? '，公司已經結束' : `。可能還沒辦稅籍、稅籍已經註銷，或是早就結束${reg ? '' : '；公開資料看不出目前是否還在，請用下面的連結查現況'}`}。沒有稅籍就不能正常開統一發票，交易前請先問清楚。` : `這個統編不在財政部的公司稅籍與營業中商號名單裡，但其他官方資料有它的紀錄，列在下面。常見原因是已經歇業的商號，或農會、學校、醫院這類不是公司的單位。`}</p>${facts([['公司登記', reg ? esc(reg.status) : co && !biz.dis ? '現況不明' : ''], ['設立', esc(reg?.since ?? '')], ['資本額', reg?.capital ? money(reg.capital) : ''], ['用過的名稱', biz.nm?.map((x) => `<span class="nw">${esc(x[0])}</span>`).join('<br>')], ['核准解散', esc(biz.dis ?? '')], ['進出口', esc(tradeOf(biz) || '')]])}</div>` : `<div><h2>稅籍資料</h2>${facts([['稅籍', '營業中'], ['設立', esc(s.since)], ['資本額', s.capital ? money(s.capital) : ''], ['統一發票', s.noInvoice ? '免用' : '使用', s.noInvoice ? '通常是每月營業額不到 20 萬元的小店' : ''], ['營業項目', esc(s.industry)], ['進出口', esc(tradeOf(biz) || '')], ['地址', s.address && `${esc(s.address)} ${map(s.address)}${nearDeal(s.address)}`]])}${from('shops')}</div>${fail ? '' : `<div>${eco}</div>`}`}${had.map(([h, x]) => `<div><h2>${h}</h2>${x}</div>`).join('')}
    ${s.none ? '' : `<div><h2>和公司不一樣的地方</h2><ul><li>${s.org === '有限合夥' ? '有限合夥有法人資格，由普通合夥人負無限責任。' : s.org === '合夥' ? '商號不是法人，合夥財產不夠還債時，由全體合夥人連帶負責。' : '商號不是法人，債務由負責人自己負責。'}</li><li>商號名稱全國可以重複，所以勞動裁罰只列名稱和縣市都對得上、而且只有一家的；判決分不出是哪一家的，不列。也不給健檢分數。</li><li>有寫統編的紀錄（動產擔保、政府採購停權、重大職災、補助、工廠、食品登錄）才會列出。沒有列出不代表沒有紀錄；動產擔保只收台北、新北、台南，其中台南的清冊沒有寫統編，是用商號名稱比對。</li></ul></div>`}
    <div><h2>自己查</h2><ul class="outs">${s.noName ? '' : `<li><a href="${esc(courtUrl(s.name))}" target="_blank" rel="noopener"><b>到司法院查判決</b><span>同名的也會出現，請核對地址或負責人</span></a></li>`}<li><a href="${findbiz}" target="_blank" rel="noopener"><b>到商工登記公示資料查${s.noName ? '名稱與' : ''}負責人</b><span>用統編 ${esc(s.ban)} 查，${s.none ? '「公司」和「商業」都勾選，並包含已歇業的' : '勾選「商業」'}</span></a></li></ul></div></section>`;
  bindSearch(); bindActs(s, () => [`${s.name}（統編 ${s.ban}）`, co ? '稅籍名單查無這家公司' : s.none ? '只有部分官方紀錄' : `${s.org}商號，不評分`, ...sum].join('\n')); bindPen(biz.pen ?? [], s.name);
}
async function company(id, alive) {
  let tax = null, biz = {}, bizOk = true;
  const lost = []; // 這次沒有載到的資料；空白不能當成沒有紀錄
  // 三個檔一起開始下載，後面依序取用時不必再等。
  if (isBan(id)) { recOf(id).catch(() => {}); bizOf(id).catch(() => {}); }
  try { tax = await taxOf(id); } catch { lost.push('稅籍'); }
  const c = await byId(id);
  if (!alive()) return;
  const from = (...ids) => fromOf(c.market, ...ids);
  if (!c) { const [s, b] = await Promise.all([shopOf(id), bizOf(id).catch(() => null)]); if (!alive()) return; const sec = s && !s.none ? await sectorFor(s).catch(() => null) : null; if (!alive()) return; return s ? shopPage(s, b ?? {}, !b, sec) : home(id.replace(/^n:/, ''), alive); }
  title(c.name); seen.add(c);
  view.innerHTML = `<section class="hero mini wrap">${searchForm()}</section><section class="wrap"><div class="who"><h1>${coName(c.name)}</h1></div><p class="loading">載入中…</p></section>`;
  const room = tax ? roomKey(tax.address) : '';
  // 後面要用的檔先一起開始下載，不要一個等一個。
  for (const p of [`shard/${shardOf(c.id)}.json`, isBan(c.ban) && `biz/${+c.ban.slice(-3)}.json`, 'peers.json', room && `room/${roomBucket(room)}.json`]) if (p) lazy(p).catch(() => {});
  // 董監事與職稱表；沒載到時不影響其他資料，但不能說成沒有。
  let folk = null; // 代表人同名的公司：[姓名, 全台同名家數, 可列家數, 明細]
  const dirs = src('dirs')?.rows && tax && !tax.status ? await Promise.all([lazy(`dirs/${+id.slice(-3)}.json`), lazy('titles.json')]).then(([d, t]) => { folk = d[`k${id}`] ?? null; return (d[id] ?? []).map(([k, name, sh, corp, memo]) => ({ memo, title: /請選擇/.test(t[k]) ? '' : t[k], name, sh, corp: corp ?? '' })); }, () => { lost.push('董監事與代表人同名的公司'); return null; }) : null;
  if (!alive()) return;
  let near = null;
  const peersOf = async () => { const t = await taxOf(c.ban); return t && !t.status && t.capital > 0 && t.since && !/分公司|辦事處/.test(t.org) ? (await lazy('peers.json'))[t.industry] ?? null : null; };
  let mkt = null; // 同業行情，載不到不影響其他段落
  const sectorOf = async () => { if (!c.code) mkt = await sectorFor(await taxOf(c.ban)); };
  const [rec, peer] = await Promise.all([recOf(c.id), peersOf().catch(() => { if (!lost.includes('稅籍')) lost.push('同業比較'); return null; }), room && lazy(`room/${roomBucket(room)}.json`).then((x) => { near = x[room] ?? [0, []]; }, () => { lost.push('同一地址的公司'); }), bizOf(c.ban).then((b) => { biz = b; }, () => { bizOk = false; lost.push('公司登記與變更、判決、擔保、職災、停權、商標、食品場所、進出口與補助'); }), sectorOf().catch(() => { if (src('sector')) lost.push('同業行情'); })]);
  const branch = isBranch(tax), head = branch ? await byId(tax.parent).catch(() => null) : null;
  if (!alive()) return;
  const factories = [...(rec.factories ?? [])].sort((a, b) => (b.date || '').localeCompare(a.date || '')), penalties = rec.penalties ?? [], ann = [...annOf(c)].sort(newest);
  const eq = ann.filter((a) => a.kind === 'equip'), exp = ann.filter((a) => a.kind === 'plant' || a.kind === 'capex');
  const eqYear = eq.filter((a) => a.date >= year()), penYear = penalties.filter((p) => !p.void && p.date >= year()).length;
  const valid = penalties.filter((p) => !p.void), fined = valid.filter((p) => p.fine), fine = fined.reduce((s, p) => s + p.fine, 0), unsaid = valid.length - fined.length;
  const gone = rec.dissolved ?? biz.dis, [sig, hs] = healthOf(c, rec, biz, tax, bizOk), pts = (key) => hs.items.find((x) => x.key === key)?.points;
  const f = rec.finance, rt = ratios(f), p1 = (x) => (x == null ? '—' : `${(x * 100).toFixed(1)}%`), k = (x) => (x == null ? '—' : x < 0 ? `-${money(-x * 1000)}` : money(x * 1000));
  const g = rec.registry, reg = regInfo(biz.reg), since = c.since || reg?.since || tax?.since, taxSince = !c.since && !reg?.since && !(biz.ev ?? []).some((e) => e[1] & EV.start), ev = biz.ev ?? [];
  const noted = new Set(hs.items.map((x) => x.key)), fines = hs.fines, finesText = `近 12 個月有 ${int(fines)} 筆勞動或環保裁罰`;
  const law = sig.filter((x) => isLaw(x.key)), money1 = sig.filter((x) => !isLaw(x.key)), lawN = law.length + (fines ? 1 : 0);
  const sigRow = (s) => `<li><time>${esc(s.date)}</time><div>${isLaw(s.key) ? '' : `<span class="tag ${s.level === 'alert' ? 'alert' : 'warn'}">${s.level === 'alert' ? '警示' : '留意'}</span>`}<b>${esc(s.title)}</b><p class="sub">${esc(s.detail)}</p><p class="sub">來源：${src(s.src) ? linksOf(s.src, c.market).join('、') : ''}</p></div><span class="num">${noted.has(s.key) && pts(s.key) ? `−${pts(s.key)} 分` : ''}</span></li>`;

  const scored = rated({ code: c.code, score: hs.score, cover: hs.cover.length });
  const alertN = sig.filter((x) => x.level === 'alert').length;
  const found = money1.length, cut = 100 - hs.score, noFin = hs.missing.includes('財務報表'), lack = hs.missing.filter((x) => x !== '財務報表');
  const mix = c.code ? [] : bigChanges(ev, today());
  const proven = scored && !c.code && !branch && !gone && !tax?.status ? provenOf(hs.score, tax?.capital) : null;
  const risk = `<h2 id="h-risk">要注意的事</h2><div class="score">
      <p class="say">${found ? `${!alertN ? `查到 ${found} 件` : alertN === found ? `查到 ${found} 件，${found > 1 ? '都' : ''}比較嚴重` : `查到 ${found} 件，其中 ${alertN} 件比較嚴重`}。${branch ? '' : cut ? `健檢分數扣 ${cut} 分。` : '不一定是壞事，所以沒有扣分。'}` : mix.length ? '沒有要扣分的事，但有幾個變動值得一起看。' : lawN ? '沒有查到要扣分的事，只有下面的守法紀錄。' : branch ? '這個分公司的統編底下沒有查到要注意的事。' : scored ? '公開紀錄裡沒有查到。' : '能查的資料太少，所以沒有評分。沒有查到不代表沒有問題。'}</p>${scored ? `<svg class="meter" aria-hidden="true"><rect class="full" width="100%" height="6"/><rect class="got ${tone(hs.score)}" width="${hs.score}%" height="6" rx="3"/></svg>` : ''}
      <p class="sub">${branch ? '分公司不單獨評分，因為裁罰、判決、財報和登記狀態都在總公司。' : ''}${cut || !scored ? '' : '100 分只代表公開紀錄沒有扣分的項目，不代表公司安全。'}${proven ? `<b>2024 年底同樣是${proven.say}的公司，約 ${Math.round(proven.pct)}% 在兩年內出事</b>（解散、停業，或又被追討借款或票據），全部未上市櫃公司約 15%。` : ''}${noFin ? `<b class="mid">看不到財報，所以不知道賺不賺錢、欠多少債</b>，分數也沒有算進去。${!c.code && c.ban ? `<a href="#/calc/${c.ban}">拿到財報可以自己試算</a>。` : ''}` : cut ? '分數只看公開紀錄，不代表全部的狀況。' : ''}${lack.length ? `這次也沒有${esc(lack.join('、'))}的資料。` : ''}<a href="#/sources/score">分數怎麼算</a></p></div>
    ${mix.length ? `<div class="mix"><b>近兩年的變動，放在一起看</b><ol>${mix.map(([d, t]) => `<li><time>${esc(d)}</time><span>${esc(t)}</span></li>`).join('')}</ol><p>每一件單獨看都很常見。一起出現時，經營的人或做的生意可能已經不同，建議問清楚現在由誰經營、主要做什麼。</p></div>` : ''}
    ${money1.length ? `<ul class="rows sig">${money1.map(sigRow).join('')}</ul>` : ''}
    ${lawN ? `<h3 class="law">守法紀錄 <small>和財務沒有直接關係，不扣分</small></h3><ul class="rows sig">${law.map(sigRow).join('')}${fines ? `<li><time></time><div><b>${esc(finesText)}</b><p class="sub">明細見下方裁罰紀錄</p></div><span class="num"></span></li>` : ''}</ul>` : ''}
    ${rec.now ? `<p class="note">${rec.now[2] === 2 ? '名稱只差「有限」與「股份有限」的公司是' : '健保名單上，這個名稱現在的公司是'}<a href="#/c/${esc(rec.now[0])}">${esc(rec.now[1])}</a>（統編 ${esc(rec.now[0])}）。${rec.now[3] ? '裁罰名單上的負責人和現在的代表人同名，應該是同一家。' : rec.now[2] === 2 ? '可能是同一家改過組織，請核對負責人。' : ''}</p>` : ''}
    ${biz.ex ? `<p class="note">「${esc(c.name)}」這個名稱以前是別家公司在用：${biz.ex.map(([k, t, to, page, same]) => `${page ? `<a href="#/c/${esc(k)}">${esc(t)}</a>` : esc(t)}（統編 ${esc(k)}，用到 ${esc(to)}${same ? '，<b>代表人和這家同名</b>' : ''}）`).join('、')}。那段時間的裁罰與判決算在那一家，沒有算進這一頁。</p>` : ''}
    ${biz.nx ? `<p class="note">這家公司用過的名稱，現在是別家公司在用：${biz.nx.map(([k, t, same]) => `<a href="#/c/${esc(k)}">${esc(t)}</a>（統編 ${esc(k)}${same ? '，<b>代表人和這家同名</b>' : ''}）`).join('、')}。兩家是不同的公司，簽約時請核對統編。</p>` : ''}
    ${[1, 2].map((why) => { const l = (biz.was ?? []).filter((x) => (x[4] ?? 1) === why); return l.length ? `<p class="note">${why === 2 ? '名稱只差「有限」與「股份有限」的另有' : '健保名單上，這個統編用過別的名稱'}：${l.map(([k, t, p, d, , sure]) => `<a href="#/c/${encodeURIComponent(k)}">${esc(t)}</a>（${[p && `裁罰 ${int(p)} 筆`, d && `勞退滯納 ${int(d)} 筆`, sure && '負責人同名'].filter(Boolean).join('、')}）`).join('、')}。${why === 2 ? (l.every((x) => x[5]) ? '應該是改組織前的紀錄。' : '可能是改組織前的紀錄，請核對負責人。') : ''}那些紀錄沒有寫統編，所以沒有算進這一頁的件數與分數。</p>` : ''; }).join('')}
    ${lostNote(lost)}`;
  // 稅籍檔的資本額常沒跟著更新；沒有登記現況時，以最近一次增減資後的金額為準。
  const lastCap = ev.find((e) => e[1] & (EV.up | EV.down)), cap = g?.paid || reg?.paid || reg?.capital || lastCap?.[3] || tax?.capital;
  const regNow = gone ? '已解散' : g?.status || reg?.status || (tax ? taxText(tax) : '查無'), kp = (cls, t, v, sub = '') => `<div class="kpi ${cls}"><span>${t}</span><b>${v}</b>${sub ? `<p>${sub}</p>` : ''}</div>`;
  const pct = lastCap && Math.round((lastCap[3] / lastCap[2] - 1) * 100);
  const tiles = `<div class="kpis">
    ${!scored ? kp('main', '健檢分數', '—', branch ? '分公司不評分' : '資料太少，未評分') : kp(`main ${hs.score < 60 ? 'no' : hs.score < 80 ? 'hm' : 'ok'}`, '健檢分數', `<span class="${tone(hs.score)}">${hs.score}</span><small>／100</small>`, noFin ? '不含財報' : `用到 ${hs.cover.length}／${hs.total} 類資料`)}
    ${kp('in', '資本額', cap ? `<span class="nw">${money(cap).replace(/^(\d,\d{3})\.\d+/, '$1')}</span>` : '—', lastCap ? `<span class="${pct > 0 ? 'up' : 'down'}">${pct > 0 ? '▲' : '▼'} ${Math.abs(pct) >= 1 ? grow(lastCap[3], lastCap[2]) : '不到 1%'}</span>　${esc(lastCap[0].slice(0, 7))}` : cap && c.ban && db.meta.histFrom && bizOk ? '沒有 1% 以上的增減資' : '')}
    ${kp(regNow === '查無' ? '' : gone || tax?.status || ((g?.status || reg?.status) && !regOk(regNow)) ? 'no' : 'ok', '登記狀態', !gone && tax?.status ? esc(taxText(tax)) : esc(regNow), since ? gone || tax?.status ? `${taxSince ? '稅籍登記' : '設立'} ${esc(since)}` : `${taxSince ? '稅籍登記' : '設立'}${years(since) ? `滿 ${years(since)} 年` : '未滿 1 年'}` : '')}
    ${branch && !penalties.length ? kp('', '裁罰', '—', '記在總公司') : kp(penYear ? 'no' : penalties.length ? 'hm' : okSrc('labor') && okSrc('moenv') ? 'ok' : '', '裁罰', okSrc('labor') || okSrc('moenv') ? `${int(penalties.length)}<small>筆</small>` : '—', penalties.length ? `${fine ? `${unsaid ? `${int(fined.length)} 筆有金額，<span class="nw">共` : '<span class="nw">合計'} ${money(fine)}</span><br>` : '來源沒寫金額<br>'}近 12 個月 ${penYear ? `${int(penYear)} 筆` : '沒有'}` : okSrc('moenv') ? '' : '環境部這次未取得')}
    ${kp(factories.length ? (gone || tax?.status ? 'hm' : 'ok') : '', '生產中工廠', okSrc('factory') ? `${int(running(factories).length)}<small>座</small>` : '—', factories.length && (gone || tax?.status) ? '工廠登記還沒註銷' : factories.some((x) => x.st) ? `另有 ${factories.filter((x) => x.st).length} 座被要求停工` : '')}
    ${c.code ? kp(eq.length ? 'ok' : '', '設備採購', eq.length ? sumText(eqYear) : '—', eq.length ? span() : `${span()}未收到公告`) : ''}
    <div class="kpi"><span>政府標案</span><b id="tn">…</b><p id="td"></p></div></div>`;
  const trade = tradeOf(biz);
  const taxS = tax && (tax.status ? `<span class="bad">${esc(taxText(tax))}</span>` : esc(taxText(tax))), regS = g?.status || reg?.status;
  const rep = g?.chair ? [g.chair, isoDate(g.changed ?? '')] : Array.isArray(biz.rep) ? biz.rep : biz.rep ? [biz.rep, ev[0]?.[0]] : null;
  const olds = (biz.nm ?? []).filter((x) => x[2]), lately = (biz.nm ?? []).find((x) => !x[2]);
  const about = `${facts([
    ['稅籍', taxS ?? '查無'],
    ['公司登記', regS && `<span class="${regOk(regS) ? '' : 'bad'}">${esc(regS)}</span>`, g?.changed ? `最近核准變更 ${esc(isoDate(g.changed))}` : ''],
    [taxSince ? '稅籍登記日' : '設立', since && `${esc(since)}`, since && `${years(since) ? `滿 ${years(since)} 年` : '未滿 1 年'}${taxSince ? '，公司可能更早就成立' : ''}`],
    [g?.paid || reg?.paid ? '資本總額' : reg?.capital ? '登記資本額' : '稅籍資本額', (reg?.capital || tax?.capital) && money(reg?.capital || tax.capital)],
    ['實收資本額', (g?.paid || reg?.paid) && money(g?.paid || reg.paid)],
    ['代表人', rep && esc(rep[0]), rep?.[1] ? `依 ${esc(rep[1])} 的登記` : ''],
    ['最新登記名稱', lately && esc(lately[0]), lately && `${esc(lately[1])} 起。財政部的稅籍名單還沒更新`],
    ['用過的名稱', olds.length && olds.map((x) => `<span class="nw">${esc(x[0])}</span>`).join('<br>'), `依經濟部登記清冊，只收 ${esc(db.meta.histFrom)} 之後`],
    ['停復業註記', g?.case && esc(g.case)],
    ['組織', tax?.org && esc(tax.org)],
    ['營業項目', tax?.industry && esc(tax.industry)],
    ['統一發票', tax?.noInvoice && '免用統一發票', '多半是每月營業額很小的營業人'],
    ['進出口', trade && esc(trade), biz.trade?.[0] ? `${esc(biz.trade[0])} 首次登記` : ''],
    ['地址', tax?.address && esc(tax.address), tax?.address && `${map(tax.address)}${nearDeal(tax.address)}`],
    ['電話', rec.tel && `<a href="tel:${esc(rec.tel.replace(/(?:#|轉|分機).*$/, '').replace(/[^\d+]/g, ''))}">${esc(rec.tel)}</a>`],
    [`${c.market || '上市'}日期`, rec.on && esc(rec.on)],
    ['網站', c.web && ext(c.web, c.web.replace(/^https?:\/\/(www\.)?|\/$/g, ''))],
  ])}${tax?.parent ? `<p>這是分支機構，總機構是 <a href="#/c/${esc(tax.parent)}">${esc(head?.name ?? `統編 ${tax.parent}`)}</a>。</p>` : ''}
    ${c.code || !c.ban || rep || !db.meta.histFrom ? '' : `<p class="sub">查不到代表人：${esc(db.meta.histFrom)} 之後沒有設立或變更登記，可到${ext(findbiz, '商工登記公示資料')}查。</p>`}${from(...(tax ? ['tax'] : []), ...(g?.status ? ['gcis'] : reg ? ['reg'] : []), ...(rep && !g?.chair ? ['history'] : []), ...(trade ? ['trade'] : []))}`;
  const fin = f ? `<div class="figures small">${[['營業收入', k(f.revenue)], ['本期淨利', k(f.net), f.net < 0], ['負債比', p1(rt.debt), rt.debt > LIMITS.debtRatio], ['流動比率', p1(rt.current), rt.current != null && rt.current < LIMITS.currentRatio], ['淨值／股本', rt.equityToCapital >= 10 ? `${rt.equityToCapital.toFixed(1)} 倍` : p1(rt.equityToCapital), rt.equityToCapital != null && rt.equityToCapital < 0.5], ['毛利率', p1(rt.gross)], ['營業利益率', p1(rt.operating)], ['淨利率', p1(rt.margin)], ['每股盈餘', f.eps == null ? '—' : `${f.eps.toFixed(2)} 元`]].filter((x) => x[1] !== '—').map(([a, b, bad]) => `<div><span>${a}</span><b${bad ? ' class="bad"' : ''}>${b}</b>${bad ? '<span>觸及提醒線</span>' : ''}</div>`).join('')}</div>` : '';
  const good = goodOf(biz);

  // 有內容才成段落；沒有的收進「查過了，沒有紀錄」，不佔版面。
  const none = [];
  const sec = (hid, tab, head, html, empty, srcs = []) => {
    const bad = missing(...srcs);
    if (html) return { hid, tab, html: `<h2 id="${hid}">${head}</h2>${bad.map((s) => gap(s.id)).join('')}${html}` };
    // 來源全都沒抓到時，不能說「沒有」
    if (!bizOk && BIZ_SEC.has(hid)) { none.push([tab, '這次沒有載入，不知道有沒有', []]); return null; }
    if (empty) none.push([tab, srcs.length && srcs.every((id) => src(id)?.status === 'missing') ? '沒有資料可查' : empty, bad]);
    return null;
  };
  const n = (x) => (x ? `（${int(x)}）` : '');
  const nearN = near ? Math.max(0, near[0] - (near[1].some((x) => x[0] === c.ban) || (!tax.status && !/分公司|辦事處/.test(tax.org)) ? 1 : 0)) : 0;
  // 同址又同代表人的排最前面。
  const nearRows = near ? near[1].filter((x) => x[0] !== c.ban) : [], kin = nearRows.filter((x) => x[3] && x[3] === rep?.[0]), myMove = ev.find((e) => e[1] & EV.zone && !(e[1] & EV.start))?.[0];
  const gapOf = (x) => (x[4] && myMove ? Math.round(Math.abs(Date.parse(x[4]) - Date.parse(myMove)) / 864e5) : 99), mates = nearRows.filter((x) => gapOf(x) <= 30), first = [...new Set([...kin, ...mates])], nearList = [...first, ...nearRows.filter((x) => !first.includes(x)).slice(0, 30)];
  const put = (dirs ?? []).reduce((a, x) => a + x.sh, 0);
  const rv = rec.rev ?? biz.rev;
  const life = lifeData({ ev, since, from: bizOk && db.meta.histFrom, capital: g?.paid || reg?.paid || reg?.capital || tax?.capital, today: today(), penalties });
  const lienCity = /^(?:台|臺)北市/.test(tax?.address ?? '') ? '台北市' : /^新北市/.test(tax?.address ?? '') ? '新北市' : /^(?:台|臺)南市/.test(tax?.address ?? '') ? '台南市' : '';
  const eco = !c.code && !branch && bizOk && c.ban ? economy({ biz, tax, late: rec.late, factories: running(factories).length, gone, today: today() }) : null;
  const peerSec = peer && { hid: 'h-peer', tab: '同業', html: peerHtml(tax, peer) };
  const secs = [
    { hid: 'h-risk', tab: '風險', o: 1, html: risk },
    life && { hid: 'h-life', tab: '歷程', o: 2, html: `<h2 id="h-life">資本額與重要變更</h2><div class="life" id="life"></div>${life.full ? '' : `<p class="sub">從 ${esc(life.start.slice(0, 7))} 畫起，更早的變更沒有資料。</p>`}` },
    eco && { hid: 'h-eco', tab: '經濟狀況', o: 1, html: ecoHtml(eco, tax, mkt, !biz.jud?.same && db.meta.court) },
    { ...sec('h-about', '概況', '公司概況', about), side: 1, o: 3 },
    !c.code && peerSec,
    sec('h-fin', '財報', f ? `民國 ${f.year} 年第 ${f.quarter} 季財務摘要（累計）` : '', fin && fin + from('finance'), c.code ? '金融、保險、證券業與興櫃公司的財報未納入' : '', ['finance']),
    sec('h-rev', '營收', rv ? `每月營收（${+rv.ym.slice(0, 4)} 年 ${+rv.ym.slice(5)} 月）` : '', rv && revHtml(rv) + from('revenue'), c.code ? '沒有這家公司的每月營收（興櫃沒有開放資料）' : '', ['revenue']),
    c.code && peerSec,
    sec('h-ev', '變更', `登記變更紀錄${n(ev.length)}`, ev.length && `<p class="mute">和前一次登記比較得出，只收 ${esc(db.meta.histFrom)} 之後。${biz.evx ? `另有 ${int(biz.evx)} 次變更看不出改了什麼（例如章程、董監事或沒有前一筆可比）。` : ''}</p>${more(ev, (r) => evRows(r, biz.nm, c.name), 6)}${from('history')}`, bizOk && c.ban && db.meta.histFrom ? (biz.evx ? `${db.meta.histFrom} 之後辦過 ${int(biz.evx)} 次，資本額、代表人與地址看不出變動` : `${db.meta.histFrom} 之後沒有變更登記`) : ''),
    { hid: 'h-check', tab: '對不上', dyn: 1, html: '<h2 id="h-check">來源核對</h2><div id="issues"></div>' },
    c.code && sec('h-eq', '設備採購', '設備採購公告', eq.length && more(eq, (r) => annRows(r)) + shortSpan(), `${span()}沒有。未達公告門檻的採購不會公告`, ['mops']),
    sec('h-exp', '擴產', '擴產與建廠公告', exp.length && more(exp, (r) => annRows(r))),
    sec('h-pen', '裁罰', `裁罰紀錄${n(penalties.length)}`, penalties.length && `<p class="mute">${fine ? `${unsaid ? `有寫金額的 ${int(fined.length)} 筆` : '罰鍰'}合計 ${money(fine)}。` : ''}${unsaid ? `<b class="mid">${fine ? '另外' : ''} ${int(unsaid)} 筆來源沒寫金額</b>，實際罰鍰${fine ? '可能更高' : '不明'}。` : ''}${valid.length < penalties.length ? `已撤銷的 ${int(penalties.length - valid.length)} 筆照列，但不計入金額與分數。` : ''}${penalties.some((p) => p.match === 'name') ? '勞動與環保裁罰沒有附統編，是以處分當時的公司全名比對，改名前的也算在內。' : ''}</p>${lawPick(penalties)}<div id="pl"></div>${from(...new Set(penalties.map((p) => p.src)))}`, branch ? '記在總公司' : '已取得的來源裡沒有', ['labor', 'moenv', ...(c.code ? ['sfb'] : [])]),
    courtSec(c, biz.jud, bizOk, biz.judOld, tax, biz.nm),
    sec('h-late', '勞退滯納', `勞工退休金滯納紀錄${n(rec.late?.length)}`, rec.late && lateHtml(rec.late, '公司'), branch ? '記在總公司' : '沒有列名'),
    sec('h-osha', '職災', `重大職業災害${n(biz.osha?.length)}`, biz.osha && oshaHtml(biz), '沒有列名', ['osha']),
    sec('h-bad', '停權', '政府採購停權紀錄', biz.bad && badHtml(biz), biz.br?.[2].some((r) => r[5]?.[0]) ? '總公司沒有，但有分公司停權中，見「分公司」' : '目前沒有被停權', ['pccbad']),
    sec('h-fac', '工廠', `工廠登記${n(factories.length)}`, factories.length && facHtml(factories, c.name), '沒有生產中的工廠', ['factory']),
    biz.br && sec('h-br', '分公司', `分公司（${int(biz.br[0] + biz.br[1])}）`, branchHtml(biz.br, c.name)),
    sec('h-lien', '擔保', `動產擔保登記${n(biz.lien?.length)}`, biz.lien && lienHtml(biz, c), lienCity ? `${lienCity}的清冊沒有列名` : '', ['lien']),
    rec.board && sec('h-board', '董監事', `董監事持股（${int(rec.board.rows.length)}）`, `<p class="mute">${esc(rec.board.ym)} 申報。設質是把股票拿去擔保借款。</p>${more(rec.board.rows, (r) => `<ul class="rows found">${r.map(([t, nm, sh, pl]) => `<li><div>${esc(nm)}<p class="sub">${esc(t)}</p></div><span class="num">${!sh && /法人代表人/.test(t) ? '<span class="mute">由法人持股</span>' : `${int(sh)} 股`}${pl ? `<p class="sub mid">設質 ${sh ? `${Math.round((pl / sh) * 100)}%` : `${int(pl)} 股`}</p>` : ''}</span></li>`).join('')}</ul>`, 8)}${from('board')}`),
    !rec.board && dirs?.length && sec('h-board', '董監事', `董監事與${tax.org === '有限公司' ? '出資' : '持股'}（${int(dirs.filter((x) => x.name).length)}${dirs.some((x) => !x.name) ? '，另有缺額' : ''}）`, `<p class="mute">經濟部登記資料，每月更新。${tax.org === '有限公司' ? '金額是登記的出資額。' : '股數是登記時的數字，不一定是現在的持股。'}沒有當董監事的股東不在裡面。</p>${tax.org === '有限公司' && put && tax.capital >= put ? `<p>名單上的人合計出資 ${money(put)}，占資本額 ${+(put / tax.capital * 100).toFixed(1)}%${put < tax.capital ? '，其餘是其他股東出資' : ''}。</p>` : ''}${more(dirs, (r) => `<ul class="rows found">${r.map((x) => `<li><div>${x.name ? esc(x.name) : '<span class="mute">缺額，目前沒有人</span>'}${x.name && rep?.[0] === x.name ? ' <span class="tag">代表人</span>' : ''}<p class="sub">${esc(x.title)}${x.corp ? `　代表 <a href="#/s/${encodeURIComponent(x.corp)}">${esc(x.corp)}</a>` : ''}</p>${x.memo ? `<p class="sub">登記註記：${esc(x.memo)}</p>` : ''}</div><span class="num">${!x.name ? '' : tax.org === '有限公司' ? (x.sh ? money(x.sh) : '<span class="mute">沒有登記出資</span>') : `${int(x.sh)} 股`}</span></li>`).join('')}</ul>`, 8)}${from('dirs')}`),
    biz.pre && sec('h-pre', '前公司', `代表人同名、已結束的公司${n(biz.preN ?? biz.pre.length)}`, preHtml(biz.pre, biz.preN, since) + from('history', 'reg')),
    folk && sec('h-kin', '關聯', `代表人同名的公司（${int(folk[2])}）`, `<p>代表人都叫 <b>${esc(folk[0])}</b>。同名不一定是同一個人${folk[3].some((x) => x[4]) ? '；有其他線索的排在前面，關係比較確定' : '，請向對方確認'}。</p>${folk[1] > 6 ? `<p class="mute">全台有 ${int(folk[1])} 家營業中公司的代表人叫這個名字，這裡只列還有其他線索的。</p>` : ''}<ul class="rows found">${folk[3].map(([b, nm, cap, at, clue, shops]) => `<li><div><a href="#/c/${esc(b)}">${esc(nm)}</a><p class="sub">${[`統編 ${esc(b)}`, esc(at), shops && `食品場所 ${int(shops)} 處`].filter(Boolean).join('　')}</p>${clue ? `<p class="clue">${[clue & 1 && '同一地址', clue & 2 && '一方拿設備替另一方擔保', clue & 4 && '還有其他董監事同名'].filter(Boolean).map((t) => `<span class="tag warn">${t}</span>`).join('')}</p>` : ''}</div><span class="num">${cap ? money(cap) : ''}<small>資本額</small></span></li>`).join('')}</ul>${folk[2] > folk[3].length ? `<p class="mute">只列前 ${folk[3].length} 家。</p>` : ''}${from('dirs')}`),
    sec('h-tm', '品牌', `註冊商標${n(biz.tmN ?? biz.tm?.length)}`, (biz.tm || biz.tmOld) && `${biz.tm ? `<p class="mute">有效期內、登記在這家公司名下的商標，可以看出它經營哪些品牌。</p>${more(biz.tm, (r) => `<ul class="rows">${r.map(([nm, on, end, cls, no]) => `<li><time>${esc(on)}</time><div><b>${esc(nm)}</b><p class="sub">${esc(classText(cls))}</p><p class="sub">註冊號 ${esc(no)}，到期 ${esc(end)}</p></div><span></span></li>`).join('')}</ul>`, 6)}${biz.tmN ? `<p class="mute">只列最近註冊的 ${biz.tm.length} 件。</p>` : ''}` : '<p>登記在現在名稱底下的沒有查到。</p>'}${biz.tmOld ? `<p class="note">另外有登記在別的名稱底下：${biz.tmOld.map(([t, n, why]) => `${esc(t)}（${int(n)} 件，${why === 2 ? '只差組織型態' : '健保名單上同一個統編'}）`).join('、')}。可能是還沒辦理變更，沒有算進件數。</p>` : ''}${from('tmark')}`, src('tmark')?.part ? `已收錄的 ${src('tmark').part}% 裡沒有，其他還在補` : '沒有登記在公司名下的（可能在個人名下）', ['tmark']),
    sec('h-shop', '場所', `餐飲與食品場所${n(biz.foodN ?? biz.food?.length)}`, biz.food && foodHtml(biz), '沒有登錄（做食品生意才需要）', ['food']),
    near && sec('h-near', '同址', `同一地址的其他公司${n(nearN)}`, nearN && `<p class="mute">門牌與樓層都相同的營業中公司。${nearN >= 20 ? '家數很多，常見於商務中心、會計事務所或共用辦公室。' : '可能是關係企業，也可能只是鄰居或前任租客。'}${kin.length ? `<b class="mid">其中 ${int(kin.length)} 家的代表人也同名</b>，很可能是關係企業。` : ''}${mates.length ? `<b class="mid">${int(mates.length)} 家和這家公司在 30 天內先後搬到別區</b>，可以問對方兩邊的關係。` : ''}</p>${more(nearList, (r) => `<ul class="rows found">${r.map(([b, nm, d, rn, mv]) => `<li><div><a href="#/c/${esc(b)}">${esc(nm)}</a><p class="sub">統編 ${esc(b)}${rn && rn === rep?.[0] ? `　<b class="mid">代表人同為 ${esc(rn)}</b>` : ''}</p>${gapOf([b, nm, d, rn, mv]) <= 30 ? `<p class="sub"><b class="mid">${esc(mv)} 也搬到別區</b>，${mv === myMove ? '同一天' : `相差 ${gapOf([b, nm, d, rn, mv])} 天`}</p>` : ''}</div><span class="mute">${d ? `${esc(String(d).slice(0, 7))} 設立` : ''}</span></li>`).join('')}</ul>`, 5)}${nearN > nearList.length ? `<p class="sub">其他公司只列最近設立的 30 家。</p>` : ''}${from('tax', ...(first.length ? ['history'] : []))}`, '沒有其他公司', ['tax']),
    { hid: 'h-ten', tab: '標案', dyn: 1, html: '<h2 id="h-ten">政府標案</h2><div id="tenders"></div>' },
    sec('h-good', '補助獎勵', `政府補助與獎勵${n(good.length)}`, good.length && goodHtml(biz, good), '沒有列名（SBIR 未納入）', ['subsidy', 'award']),
  ].filter(Boolean);
  // 收到文件時可以對照的登記資料。
  const lenders = [...new Set((biz.lien ?? []).map((x) => x[2]).filter((x) => x !== '個人'))], capNow = reg?.capital || lastCap?.[3] || tax?.capital;
  const seeAlso = {
    tax: tax && [['稅籍', taxText(tax)], ['稅籍地址', tax.address]],
    debt: lenders.length && [['動產擔保登記的債權人', lenders.slice(0, 5).join('、') + (lenders.length > 5 ? `等 ${lenders.length} 家` : '')]],
    reg: [['代表人', rep?.[0]], ['資本額', capNow && money(capNow)], ['最近變更', ev[0]?.[0]]],
  };
  const askHtml = c.code ? '' : `<h2 id="h-ask">請對方提供的文件</h2><p class="mute">未上市櫃公司沒有公開財報，要靠這些文件判斷。</p>${c.ban ? `<p><a class="try" href="#/calc/${c.ban}"><b>拿到財報了？填數字自動算</b><span>負債、週轉、獲利一次看，數字不會上傳</span></a></p>` : ''}
    <div class="acts ask">${navigator.share ? '<button id="askshare" class="go">傳給對方</button>' : ''}<button id="askcopy"${navigator.share ? '' : ' class="go"'}>複製訊息</button></div>
    <ol class="docs">${ASK_FOR.map((a) => { const v = (seeAlso[a.key] || []).filter((x) => x[1]); return `<li><b>${esc(a.name)}</b><p class="sub">${esc(a.why)}</p>${a.url ? `<p class="sub">${ext(a.url, '申請網站')}</p>` : ''}${v.length ? `<dl class="match">${v.map(([k, t]) => `<div><dt>${k}</dt><dd>${esc(t)}</dd></div>`).join('')}</dl>` : ''}</li>`; }).join('')}</ol>
    <details class="manual"><summary>先看訊息內容</summary><pre tabindex="0">${esc(askText(c.name, c.ban))}</pre></details>`;
  const go = (l) => `<ul class="outs">${l.map((m) => `<li><a href="${esc(m.url)}" target="_blank" rel="noopener"${m.byBan ? ' data-copy' : ''}><b>${esc(m.name)}</b><span>${esc(m.why)}</span></a></li>`).join('')}</ul>`;
  const byBan = c.ban ? MANUAL_CHECKS.filter((m) => m.byBan) : [], left = MANUAL_CHECKS.filter((m) => !m.byBan && (c.code || !m.asked));
  const self = `<h2 id="h-self">到官方網站查</h2>${byBan.length ? `<p class="mute">前 ${byBan.length} 項點開時會先複製統編，到對方網站貼上就能查。</p>` : ''}${go([...byBan, ...left])}`;
  secs.push({ hid: 'h-none', tab: '無紀錄', side: 1, o: 8, html: '<h2 id="h-none">' + (bizOk ? '查過了，沒有紀錄' : '沒有紀錄或沒有載入') + '</h2><ul class="checked" id="none"></ul>' }, ...(askHtml ? [{ hid: 'h-ask', tab: '文件', o: 9, html: askHtml }] : []), { hid: 'h-self', tab: '自己查', o: 9, html: self });
  let ten = '查詢中…';
  const paintNone = (issues) => {
    const l = [...none]; if (ten) l.push(['政府標案', ten, []]); if (!issues.length) l.push(['來源核對', '沒有對不上的地方', []]);
    document.getElementById('none').innerHTML = l.map(([t, w, bad]) => `<li${bad.length ? ' class="part"' : ''}><b>${esc(t)}</b><span>${esc(w)}${bad.map((s) => `。這次${s.status === 'partial' ? '有部分' : ''}沒取得「${esc(s.name)}」，${ext(s.page, '到原網站查')}`).join('')}</span></li>`).join('');
  };
  const show = (hid, on) => { document.getElementById(hid).parentElement.hidden = !on; view.querySelector(`[data-to=${hid}]`).hidden = !on; };
  const draw = (tenders, err) => {
    const issues = reconcile({ ...c, tax, registry: rec.registry, reg, filing: rec.filing, factories, penalties, announcements: ann, tenders });
    show('h-check', issues.length); document.getElementById('h-check').textContent = `來源核對（${issues.length} 項對不上）`;
    document.getElementById('issues').innerHTML = issues.map((i) => `<div class="issue"><h3>${esc(i.title)}</h3><div><span class="mute">各來源怎麼寫</span><ul>${i.evidence.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div><div><span class="mute">常見原因</span><ul>${i.causes.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div></div>`).join('');
    const t = document.getElementById('tenders'), tn = document.getElementById('tn') ?? {}, last = document.getElementById('td') ?? {};
    last.textContent = err ? '暫時連不上' : tenders?.length ? `最近一筆 ${tenders[0].date.slice(0, 7)}` : '';
    show('h-ten', err || tenders?.length); ten = err || tenders?.length ? '' : tenders ? '查無標案紀錄' : '查詢中…'; paintNone(issues);
    if (err) { tn.textContent = '—'; t.innerHTML = `<p class="note">標案資料暫時連不上（${esc(err)}）。${ext('https://openfunltd.github.io/pcc-viewer/', '改到標案瀏覽網站查')}</p><p><button class="plain" id="tretry">重新查詢標案</button></p>`; document.getElementById('tretry').onclick = ask; return; }
    if (!tenders) return;
    tn.textContent = `${int(tenders.total)}`;
    if (tenders.length) t.innerHTML = `<p class="mute">共 ${int(tenders.total)} 筆相關公告${tenders.total > tenders.length ? `，先列最近 ${tenders.length} 筆` : ''}。含招標、決標與更正公告。點標案名稱可看金額與得標廠商。</p>` + more(tenders, (r) => `<ul class="rows">${r.map((x) => `<li><time>${esc(x.date)}</time><div>${ext(x.url, x.title) || esc(x.title)}<p class="sub">${esc(x.unit)}　${esc(x.type)}</p></div><span>${x.role ? `<span class="tag${x.role === '得標' ? ' good' : ''}">${esc(x.role)}</span>` : ''}</span></li>`).join('')}</ul>`);
  };
  view.innerHTML = `<section class="hero mini wrap">${searchForm()}</section>
  <section class="body">
    ${paperHead('公司公開紀錄報告')}
    <div class="who"><div><h1>${coName(c.name)}</h1><p class="id">${[c.code && `${esc(c.market)} ${esc(c.code)}`, c.ban ? `統編 ${esc(c.ban)}` : '來源未附統編', esc(c.industry)].filter(Boolean).map((x) => `<span>${x}</span>`).join('')}</p></div>
      <div class="acts">${c.ban ? '<button id="copy">複製統編</button>' : ''}<button id="share">分享</button><button data-print>匯出 PDF</button></div></div>
    ${branch ? `<p class="note">這是<b>分公司</b>，和總公司是同一個法人。${head ? `總公司是 <a href="${link(head)}">${esc(head.name)}</a>${statusTag(head.tax)}（${[rated(head) && `健檢 ${head.score} 分`, `裁罰 ${int(head.penalties)} 筆`].filter(Boolean).join('、')}）` : `總公司<a href="#/c/${esc(tax.parent)}">統編 ${esc(tax.parent)}</a>`}。裁罰、判決、董監事和財報都記在總公司，請到那一頁看。</p>` : ''}
    ${tiles}
    <div class="tools"><nav aria-label="本頁段落">${secs.filter((x) => x.tab).map((x) => `<button class="link" data-to="${x.hid}"${x.dyn ? ' hidden' : ''}>${x.tab}</button>`).join('')}</nav></div>
    <div class="co">${[0, 1].map((k) => `<div class="col${k ? ' side' : ''}">${secs.filter((x) => !!x.side === !!k).map((x) => `<div class="sec${x.o ? ` o${x.o}` : ''}"${x.dyn ? ' hidden' : ''}>${x.html}</div>`).join('')}</div>`).join('')}</div>
  </section>`;
  bindSearch();
  drawLife = (w) => { const el = document.getElementById('life'); if (life && el) el.innerHTML = lifeSvg(life, w || el.clientWidth, money); };
  drawLife();
  const jump = (h) => { h.tabIndex = -1; h.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); h.focus({ preventScroll: true }); };
  view.querySelectorAll('[data-to]').forEach((b) => { b.onclick = () => { jump(document.getElementById(b.dataset.to)); picked = b.dataset.to; dispatchEvent(new Event('scroll')); }; });
  // 上方的摘要卡片也能點；那一段沒有資料時，跳到「查過了，沒有紀錄」。
  const GO = { 健檢分數: ['h-risk'], 資本額: ['h-life', 'h-ev', 'h-about'], 登記狀態: ['h-about'], 裁罰: ['h-pen'], 生產中工廠: ['h-fac'], 設備採購: ['h-eq'], 政府標案: ['h-ten'] };
  view.querySelectorAll('.kpi').forEach((k) => {
    const name = k.querySelector('span').textContent, go = () => { const h = [...(GO[name] ?? []), 'h-none'].map((x) => document.getElementById(x)).find((x) => x && !x.parentElement.hidden); if (h) jump(h); };
    k.setAttribute('role', 'button'); k.tabIndex = 0; k.classList.add('go');
    k.onclick = go; k.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } };
  });
  bindActs(c, () => `${c.name}${c.ban ? `（統編 ${c.ban}）` : ''}\n${scored ? `健檢 ${hs.score} 分，用到 ${hs.cover.length}／${hs.total} 類資料` : branch ? '分公司不評分' : '能查的資料太少，未評分'}${sig.length || fines ? `\n${[...money1, ...law, ...(fines ? [{ key: 'osha', title: finesText }] : [])].map((s) => `・${isLaw(s.key) ? '守法紀錄' : s.level === 'alert' ? '警示' : '留意'}：${s.title}`).join('\n')}` : '，公開紀錄裡沒有風險訊號'}${lost.length ? '\n（有部分資料這次沒有載入）' : ''}`);
  // 點開官方查詢網站時順便複製統編，對方網站直接貼上。
  view.querySelectorAll('a[data-copy]').forEach((a) => a.addEventListener('click', () => { navigator.clipboard?.writeText(c.ban).catch(() => {}); }));
  const msg = askText(c.name, c.ban), ac = document.getElementById('askcopy'), as = document.getElementById('askshare');
  if (ac) ac.onclick = async () => { try { await navigator.clipboard.writeText(msg); ac.textContent = '已複製'; } catch { ac.textContent = '無法複製'; } setTimeout(() => { ac.textContent = '複製訊息'; }, 2000); };
  if (as) as.onclick = () => navigator.share({ text: msg }).catch(() => { /* 使用者取消 */ });
  function ask() {
    draw(null);
    fetchTenders(c).then((t) => alive() && draw(t), (e) => alive() && draw(null, why(e)));
  }
  bindPen(penalties, c.name);
  ask();
  watchSections();
}

const pool = async (items, n, fn) => { const out = []; let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } })); return out; };
const MAX_LIST = 1000;
/** 名單留在這個分頁裡，重新整理不會不見；關掉分頁就清除。 */
const keep = { get() { try { return sessionStorage.getItem('list') ?? ''; } catch { return ''; } }, set(v) { try { v ? sessionStorage.setItem('list', v) : sessionStorage.removeItem('list'); } catch { /* 無痕模式 */ } } };
let listText = keep.get();
function check() {
  view.innerHTML = `<section class="head wrap"><h1>整批比對公司名單</h1><p>一行一家，公司名、統編、股票代號都可以混著貼。名單只在你的瀏覽器裡比對，不會上傳。</p></section><section class="body"><div class="card">
    <form id="cf"><textarea id="ct" aria-label="公司名單" spellcheck="false" placeholder="台積電&#10;2317&#10;82872427">${esc(listText)}</textarea><button>開始比對</button><button type="button" class="link" id="demo">填入範例</button><button type="button" class="link" id="wipe">清空</button><span class="mute" id="cn" aria-live="polite"></span></form></div></section><section class="body sheet" id="cr" aria-live="polite"></section>`;
  const run = async (tick) => {
    const box = () => document.getElementById('cr'), list = parseList(listText), cut = list.length - MAX_LIST;
    if (!list.length) { box().innerHTML = '<p class="note">請先貼上公司名單。</p>'; return; }
    await full();
    let n = 0;
    const dataOf = (c) => { const a = annOf(c).filter((x) => x.date >= year() && x.status !== 'superseded'); return { c, eq: a.filter((x) => x.kind === 'equip'), exp: a.filter((x) => x.kind === 'plant' || x.kind === 'capex') }; };
    /** 同營業項目、同資本額規模的公司兩年內收掉的比例；上市櫃、分公司與非營業中的不列。 */
    const peerOf = async (c) => { if (c.code || !c.ban || c.cover === 0) return null; const t = await taxOf(c.ban).catch(() => null), s = await sectorFor(t).catch(() => null); return s && outlook(s.x, t.industry, t.capital); };
    const rows = await pool(list.slice(0, MAX_LIST), 8, async (input) => {
      const r = await find(input);
      tick(++n, Math.min(list.length, MAX_LIST));
      // 只有唯一且確定的比對才帶入資料；其他情況請使用者自己選。
      // 舊名只對到一家：登記清冊有寫統編，直接用，並標明已改名。
      const renamed = r.how === 'old' && r.hits.length === 1 && /公司/.test(input);
      const c = certain(r, input) || renamed ? r.hits[0] : null, br = !c && brandBan(input) && await byId(brandBan(input));
      if (br) return { input, hits: [br, ...r.hits.filter((x) => x.id !== br.id)] };
      // 完全同名的都停業時，把名稱相近、營業中的放前面。
      const open = r.hits.length && !r.clash && (r.how === 'short' || r.hits.every((x) => x.tax)) ? (r.more ?? []).filter((x) => !x.tax) : [];
      const sh = !c && !r.hits.length && await shopFor(input).catch(() => ({ fail: 1 }));
      if (sh) return { input, hits: [], ...sh };
      if (!c) return r.hits.length ? { input, clash: r.clash, old: r.how === 'old', hits: r.hits.every((x) => x.tax) ? [...open.slice(0, 3), ...r.hits] : [...r.hits, ...open.slice(0, 4)] } : { input, hits: await nearest(input, 3), far: true };
      // 用名稱對到、而這個名稱以前是別家在用：提醒核對統編。輸入統編的不必提醒。
      const notes = await lazy('old/notes.json').catch(() => null), ex = !renamed && r.how !== 'ban' && r.how !== 'code' && !banIn(input) ? notes?.x[c.ban] : null;
      return { input, ...dataOf(c), renamed, ex, pre: notes?.p[c.ban], peer: await peerOf(c) };
    });
    const twice = () => { const had = new Set(); for (const r of rows) { r.dup = !!r.c && had.has(r.c.id); if (r.c) had.add(r.c.id); } };
    twice();
    if (!box()) return; // 比對期間已經換頁
    const amount = (r) => (r.c.code ? (r.eq.length ? sumText(r.eq) : '未收到公告') : '未上市櫃');
    /** 上市櫃公司看財報，分公司看總公司，都不判斷資金壓力。 */
    const stress = (r) => (!r.c || r.c.code || !r.c.ban || r.c.cover === 0 ? null : r.c.stress);
    const FILTERS = [['名單', () => true], ['資金壓力偏高', (r) => stress(r) === 2], ['有風險警示', (r) => r.c?.alerts], ['有擴產訊號', (r) => r.c && r.eq.length + r.exp.length], ['有裁罰紀錄', (r) => r.c?.penalties || r.pen], ['查無或需要你確認', (r) => !r.c && r.shops?.length !== 1]];
    // [表頭, 手機標籤, 排序值, 內容]；沒有排序值的欄位不能排序。
    const COLS = [
      ['健檢分數', '健檢分數', (r) => (rated(r.c) ? -r.c.score : -101), (r) => (!rated(r.c) ? '<span class="nil">未評分</span>' : `<b class="${tone(r.c.score)}">${r.c.score}</b> <span class="nil">${r.c.cover}／${coverOf(r.c.code).length}</span>`)],
      ['資金壓力', '資金壓力', (r) => stress(r) ?? -1, (r) => (stress(r) == null ? '<span class="nil">—</span>' : stress(r) ? `<b class="${stress(r) === 2 ? 'bad' : 'mid'}">${STRESS[stress(r)]}</b>` : `<span class="nil">${STRESS[0]}</span>`)],
      ['同類收掉', '同類收掉', (r) => r.peer?.pct ?? -1, (r) => (r.peer ? `<span class="${r.peer.pct >= r.peer.all * 1.4 ? 'bad' : ''}">${r.peer.pct}%</span>` : '<span class="nil">—</span>')],
      ['警示', '警示', (r) => r.c.alerts, (r) => (r.c.alerts ? `<b class="bad">${r.c.alerts}</b>` : zero(0))],
      [`設備採購（${span()}）`, '設備採購', (r) => totals(r.eq).TWD?.sum ?? 0, (r) => (r.eq.length ? amount(r) : `<span class="nil">${amount(r)}</span>`)],
      ['擴產公告', '擴產公告', (r) => r.exp.length, (r) => zero(r.exp.length)],
      ['工廠', '工廠', (r) => r.c.factories, (r) => zero(r.c.factories)],
      ['裁罰', '裁罰', (r) => r.c.penalties, (r) => zero(r.c.penalties)],
      ['罰鍰合計', '罰鍰合計', (r) => r.c.fines, (r) => (r.c.fines ? `${money(r.c.fines)}${r.c.nofine ? '<small class="mute">＋</small>' : ''}` : r.c.nofine ? '<span class="mute">未列</span>' : '')],
    ];
    let filter = 0, sort = -1, turn = 0;
    box().innerHTML = `${cut > 0 ? `<p class="note">一次最多比對 ${int(MAX_LIST)} 家，後面 ${int(cut)} 家沒有比對，請分批貼上。</p>` : ''}
      <div class="bare figures pick" role="group" aria-label="篩選結果">${FILTERS.map(([t, f], i) => `<button data-f="${i}"><span>${t}</span><b>${int(rows.filter(f).length)}</b></button>`).join('')}</div>
      <div><div class="bar"><p class="mute" id="shown"></p><label class="sort by">排序 <select id="by"><option value="-1">貼上的順序</option>${COLS.map(([, t], i) => `<option value="${i}">${t}</option>`).join('')}</select></label><button class="plain" id="xls">下載 Excel</button></div>
      <p class="mute">健檢分數滿分 100，後面是用到幾類資料；未上市櫃公司沒有財報，分數高不代表財務健全。${rows.some((r) => r.peer) ? `「同類收掉」是營業項目和資本額相近的公司，兩年內解散或停業的比例，全體是 ${rows.find((r) => r.peer).peer.all}%；不是這家公司的預測，也不影響分數。排序的數字相同時，比例高的排前面。` : ''}${rows.some((r) => r.c?.nofine) ? '罰鍰後面有「＋」的，表示還有裁罰沒寫金額。' : ''}<a href="#/sources/score">扣分標準</a></p>
      <div class="scroll"><table class="stack brief"><thead><tr><th scope="col">輸入</th><th scope="col">對到的公司</th>${COLS.map(([t], i) => `<th scope="col" class="num"><button data-s="${i}">${t}</button></th>`).join('')}</tr></thead><tbody></tbody></table></div>
      ${gap('mops', 'tax', 'reg', 'history', 'factory', 'labor', 'moenv', 'sfb')}${shortSpan()}</div>`;
    const paint = () => {
      let list = rows.filter(FILTERS[filter][1]);
      // 沒對到的公司沒有數字可比，排序時一律放最後。
      if (sort >= 0) list = list.filter((r) => r.c).sort((a, b) => COLS[sort][2](b) - COLS[sort][2](a) || (b.peer?.pct ?? -1) - (a.peer?.pct ?? -1)).concat(list.filter((r) => !r.c));
      const tr = (r) => `<tr>${td('輸入', esc(r.input), `in${r.c && nameKey(r.input) === nameKey(r.c.name) ? ' same' : ''}`)}${r.c ? td('公司', `<a href="${link(r.c)}">${coName(r.c.name)}</a>${statusTag(r.c.tax)}${r.renamed ? ' <span class="tag warn">已改名</span>' : ''}${r.dup ? ' <span class="tag">重複</span>' : ''}${r.was ? ` <button type="button" class="link redo" data-undo="${rows.indexOf(r)}">重選</button>` : ''}${r.ex ? `<p class="sub">這個名稱以前是<a href="#/c/${esc(r.ex[0][0])}">${esc(r.ex[0][1])}</a>在用（到 ${esc(r.ex[0][2])}），請核對統編 ${esc(r.c.ban)}</p>` : ''}${r.pre ? `<p class="sub">代表人同名、同門牌有 ${int(r.pre)} 家已結束的公司</p>` : ''}`) + COLS.map(([, l, v, f], i) => td(l, f(r), `num${i ? (v(r) ? '' : ' zero') : ' pt'}`)).join('')
        : `<td data-l="公司" colspan="${COLS.length + 1}"><div>${r.shops?.length === 1 ? `<a href="${link(r.shops[0])}">${esc(r.shops[0].name)}</a> <span class="tag">${esc(r.shops[0].kind)}</span><p class="sub">${['統編 ' + esc(r.shops[0].ban), ...r.had.map(([t, bad]) => (bad ? `<b class="bad">${t}</b>` : t))].join('、')}。${r.shops[0].kind === '公司' ? '<b class="bad">稅籍名單查無這家公司</b>，請打開看登記狀態' : '不是登記中的公司，所以不評分'}；判決要另外查。</p>` : r.shops ? `同名的商號有 ${int(r.shops.length)} 家，請核對統編：<ul class="maybe">${r.shops.slice(0, 5).map((x) => `<li><a href="${link(x)}">${esc(x.name)}</a><span class="sub">${esc([x.area, x.ban].filter(Boolean).join(' '))}</span></li>`).join('')}</ul>` : r.hits.length ? `${r.far ? '<span class="bad">查無此公司</span>。名稱最接近的是：' : r.clash ? '<span class="bad">名稱和號碼對不上</span>。這個號碼是：' : r.old ? '以前用過這個名稱的是：' : '可能是：'}<ul class="maybe">${r.hits.slice(0, 5).map((c, i) => `<li><a href="${link(c)}">${esc(c.name)}</a>${statusTag(c.tax)}<span class="sub">${esc(c.code || [c.area, c.ban].filter(Boolean).join(' ') || '未附統編')}</span><button type="button" class="plain" data-pick="${rows.indexOf(r)}-${i}" aria-label="選${esc(c.name)}">選這家</button></li>`).join('')}</ul>` : r.fail ? '資料這次沒有載入，還不知道有沒有。請再比對一次。' : '<span class="bad">查無此公司</span>'}</div></td>`}</tr>`;
      // 一次畫幾百列會讓手機停住；先畫看得到的，其餘分批補上。
      const tb = box().querySelector('tbody'), my = ++turn, put = (i) => { if (my !== turn || !tb.isConnected) return; tb.insertAdjacentHTML('beforeend', list.slice(i, i + 40).map(tr).join('')); if (i + 40 < list.length) setTimeout(put, 16, i + 40); };
      tb.innerHTML = ''; put(0);
      const dups = list.filter((r) => r.dup).length;
      box().querySelectorAll('[data-f] b').forEach((b, i) => { b.textContent = int(rows.filter(FILTERS[i][1]).length); });
      document.getElementById('shown').textContent = `顯示 ${int(list.length)} 家${dups ? `，其中 ${int(dups)} 家和前面重複` : ''}${sort >= 0 ? `，依${COLS[sort][1]}由${sort ? '多到少' : '低到高'}` : '，依貼上的順序'}`;
      box().querySelectorAll('[data-f]').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.f === filter)));
      document.getElementById('by').value = String(sort);
      box().querySelectorAll('[data-s]').forEach((b) => { const th = b.closest('th'); if (+b.dataset.s === sort) th.setAttribute('aria-sort', sort ? 'descending' : 'ascending'); else th.removeAttribute('aria-sort'); });
    };
    box().querySelectorAll('[data-f]').forEach((b) => { b.onclick = () => { filter = +b.dataset.f; paint(); }; });
    box().querySelectorAll('[data-s]').forEach((b) => { b.onclick = () => { sort = sort === +b.dataset.s ? -1 : +b.dataset.s; paint(); }; });
    document.getElementById('by').onchange = (e) => { sort = +e.target.value; paint(); };
    paint();
    // 選定候選公司後留在名單上；列是分批畫的，所以在整張表上接收點擊。
    const tb0 = box().querySelector('tbody');
    tb0.onclick = (e) => {
      const p = e.target.closest('[data-pick]'), u = e.target.closest('[data-undo]'); if (!p && !u) return;
      const [k, i] = p ? p.dataset.pick.split('-').map(Number) : [+u.dataset.undo], r = rows[k], y = scrollY;
      if (p) Object.assign(r, dataOf(r.hits[i]), { was: true }); else for (const x of ['c', 'eq', 'exp', 'was', 'renamed', 'ex', 'pre', 'peer']) delete r[x];
      twice(); paint(); scrollTo(0, y);
      if (p) { const c = r.c; peerOf(c).then((x) => { if (x && r.c === c && tb0.isConnected) { r.peer = x; const at = scrollY; paint(); scrollTo(0, at); } }); }
      box().querySelector(p ? `[data-undo="${k}"]` : `[data-pick^="${k}-"]`)?.focus({ preventScroll: true });
    };
    document.getElementById('xls').onclick = () => {
      const head = ['輸入', '公司名稱', '統一編號', '股票代號', '稅籍狀態', '健檢分數', '分數用到的資料類別', '資金壓力', '同類公司兩年內收掉(%)', '同類公司家數', `設備採購（${span()}）`, '設備採購新台幣合計(元)', '設備公告數', '擴產公告數', '工廠數', '裁罰數', '罰鍰合計(元)', '未列金額的裁罰數', '風險警示', '風險留意', '勞退滯納筆數', '備註'];
      const out = rows.map((r) => (r.c ? [r.input, r.c.name, r.c.ban, r.c.code, ['營業中', '停業名單', '非營業中'][r.c.tax] ?? '查無', rated(r.c) ? r.c.score : '未評分', `${r.c.cover}/${coverOf(r.c.code).length}`, STRESS[stress(r)] ?? '', r.peer?.pct ?? '', r.peer?.n ?? '', amount(r), totals(r.eq).TWD?.sum ?? '', r.eq.length, r.exp.length, r.c.factories, r.c.penalties, r.c.fines, r.c.nofine, r.c.alerts, r.c.watches, r.c.late, [r.was && '由你選定', r.renamed && '輸入的是舊名，已改名', r.ex && `這個名稱以前是${r.ex[0][1]}（${r.ex[0][0]}）在用，到 ${r.ex[0][2]}，請核對統編`, r.pre && `代表人同名、同門牌有 ${r.pre} 家已結束的公司`, r.dup && '和前面重複', r.eq.some((x) => x.status === 'review') && '金額含待核對公告'].filter(Boolean).join('；')]
        : r.shops?.length === 1 ? [r.input, r.shops[0].name, r.shops[0].ban, '', r.shops[0].kind === '商號' ? '營業中' : '查無', '未評分', ...Array(9).fill(''), r.pen ?? 0, '', '', '', '', r.late ?? 0, [r.shops[0].kind === '公司' ? '稅籍名單查無這家公司，判決要另外查' : `${r.shops[0].kind}，判決要另外查`, ...r.had.map((x) => x[0])].join('；')]
        : [r.input, ...Array(20).fill(''), r.shops ? `同名的商號有 ${r.shops.length} 家：${r.shops.slice(0, 5).map((x) => `${x.name}（${x.ban}）`).join('、')}${r.shops.length > 5 ? '等' : ''}` : r.hits.length ? `${r.far ? '查無此公司，名稱最接近的是' : r.clash ? '名稱和號碼對不上，未比對。這個號碼是' : r.old ? '未比對。以前用過這個名稱的是' : '未比對，可能是'}：${r.hits.slice(0, 5).map((c) => `${c.name}${c.ban ? `（${c.ban}）` : ''}`).join('、')}${r.hits.length > 5 ? '等' : ''}` : r.fail ? '資料沒有載入，請再比對一次' : '查無此公司']));
      const url = URL.createObjectURL(new Blob([xlsx([head, ...out], '名單健檢')], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      const a = Object.assign(document.createElement('a'), { href: url, download: `名單健檢-${today()}.xlsx` });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
  };
  document.getElementById('cf').onsubmit = (e) => { e.preventDefault(); const box = document.getElementById('ct'); listText = box.value; box.scrollTop = 0; keep.set(listText); go().then(() => { const r = document.getElementById('cr'); if (r?.firstElementChild && r.getBoundingClientRect().top > innerHeight * 0.6) r.scrollIntoView({ block: 'start' }); }); };
  const ct = document.getElementById('ct'), count = () => { const n = parseList(ct.value).length; document.getElementById('cn').textContent = n ? `${int(n)} 家${n > MAX_LIST ? `，一次最多 ${int(MAX_LIST)} 家` : ''}` : ''; };
  ct.oninput = count; count();
  document.getElementById('demo').onclick = () => { ct.value = '台積電\n2317\n82872427\n94002678'; count(); ct.focus(); };
  document.getElementById('wipe').onclick = () => { ct.value = listText = ''; keep.set(''); count(); document.getElementById('cr').innerHTML = ''; ct.focus(); };
  const go = async () => { const b = document.querySelector('#cf button'); b.disabled = true; b.textContent = '比對中…'; try { await run((n, all) => { if (n % 20 === 0) b.textContent = `比對中 ${n}／${all}`; }); } catch (e) { const x = document.getElementById('cr'); if (x) x.innerHTML = `<p class="note">比對沒有完成（${esc(why(e))}），請再試一次。</p>`; } b.disabled = false; b.textContent = '開始比對'; };
  if (listText) return go();
}

// ── 成交行情：內政部實價登錄
const nearDeal = (a) => { const x = areaOf(nfkc(a ?? '')); return /.[區鄉鎮市]$/.test(x) ? `<a class="nw nearby" href="#/deal/${encodeURIComponent(x)}">附近成交行情</a>` : ''; };
const wan = (v) => (v >= 1e8 ? `${int(+(v / 1e8).toFixed(2))} 億` : v >= 1e5 ? `${int(+(v / 1e4).toFixed(1))} 萬` : v >= 1e4 ? `${int(+(v / 1e4).toFixed(2))} 萬` : `${int(Math.round(v))} `);
/** 同單位的範圍只寫一次單位：98.7～153 萬。 */
const wanRange = (a, b) => { if (b >= 1e7 && b < 1e8) { a = Math.round(a / 1e4) * 1e4; b = Math.round(b / 1e4) * 1e4; } const x = wan(a), y = wan(b), ux = x.split(' ')[1], uy = y.split(' ')[1]; return ux === uy ? `${x.split(' ')[0]}～${y}` : `${x}${ux ? '' : '元'}～${y}`; };
const day = (n) => `${String(n).slice(0, 4)}-${String(n).slice(4, 6)}-${String(n).slice(6)}`;
const ping = (m2) => +(m2 / PING).toFixed(m2 < 33 ? 2 : 1);
const yearsAgo = (n) => +today().replace(/-/g, '') - n * 10000;
/** 每月營收：千元。去年同月是 0 或空白時不算百分比。 */
function revHtml(r) {
  const k = (v) => (v == null ? '—' : v < 0 ? `-${money(-v * 1000)}` : money(v * 1000));
  const rate = (a, b) => { if (a == null || !(b > 0)) return '—'; const x = a / b - 1; return `<span class="${x < 0 ? 'down' : 'up'}">${x < 0 ? '▼' : '▲'} ${Math.abs(x) >= 5 ? `${int(Math.round(x + 1))} 倍` : `${(Math.abs(x) * 100).toFixed(1)}%`}</span>`; };
  const m = +r.ym.slice(5), shift = (n) => { const d = new Date(Date.UTC(+r.ym.slice(0, 4), m - 1 + n, 1)); return d.toISOString().slice(0, 7); };
  const months = new Map([[shift(-12), r.ly], ...(r.more ?? []), [shift(-1), r.prev], [r.ym, r.cur]].filter((x) => x[1] != null));
  return `<div class="figures rev">${[['當月營收', k(r.cur)], ['比去年同月', rate(r.cur, r.ly)], ['比上個月', rate(r.cur, r.prev)], [`1 到 ${m} 月累計`, k(r.cum)], ['比去年同期', rate(r.cum, r.cumLy)]].map(([t, v]) => `<div><span>${t}</span><b>${v}</b></div>`).join('')}</div>
    <table class="half"><thead><tr><th scope="col">月份</th><th scope="col" class="num">營收</th></tr></thead><tbody>${[...months].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([t, v]) => `<tr><td>${t}</td><td class="num">${k(v)}</td></tr>`).join('')}</tbody></table>
    ${r.note ? `<p>公司說明：「${esc(r.note)}」</p>` : ''}<p class="mute">公司自己申報，沒有經過會計師查核。單月常受出貨時間和假期影響，看累計比較準。</p>`;
}
/** 公司頁與財報試算共用，兩邊的健檢分數才會一樣。 */
function healthOf(c, rec, biz, tax, bizOk) {
  const f = { ...rec, biz, code: c.code, ban: c.ban, tax, penalties: rec.penalties ?? [], dissolved: rec.dissolved ?? biz.dis, today: today() };
  const sig = riskSignals({ ...f, announcements: annOf(c) });
  return [sig, healthScore(sig, { ...f, history: bizOk && db.meta.histFrom })];
}
/** 填到一半換頁再回來時保留；只在記憶體裡，關掉或重新整理就清掉。 */
const blankSheet = (ban) => ({ ban, now: {}, before: {}, credit: {}, unit: 1, months: 12 });
let sheet = blankSheet(null);
const UNITS = [[1, '元'], [1e3, '千元'], [1e4, '萬元']];
/** 六大項評分：每項一條長條，展開看怎麼算的。 */
function ratingHtml(m, show) {
  if (!m.parts.some((x) => x.seen)) return '';
  const val = (i) => (i.value == null ? '沒有資料' : i.kind === 'text' ? i.value : i.kind === 'score' ? `${i.value} 分` : i.value === Infinity ? (i.key === 'cover' ? '沒有利息' : '沒有流動負債') : i.key === 'roe' && i.value === -1 ? '淨值是負的' : show(i.kind, i.value));
  const pt = (x) => +x.toFixed(1), miss = m.parts.filter((x) => x.points == null).map((x) => x.name);
  const say = m.why === 'broken' ? '先不算總分：填的數字彼此對不起來，修正後才會分級。' : m.why === 'few' ? `先不算總分：100 分裡只評得到 ${m.of} 分的項目，至少要 ${NEED} 分，請再多填一些。` : m.capped.length ? `${m.capped.join('、')}，所以不管總分多少，至少列為高風險。` : '';
  return `<div class="rate"><h2>財務評分</h2>${m.why ? '' : `<p class="tot"><b>${m.score}</b><span>/ 100</span><span class="tag ${m.level[2]}">${m.level[1]}</span></p>`}
    ${say ? `<p class="note">${esc(say)}</p>` : ''}
    <ul class="peer">${m.parts.map((x) => { const r = x.points == null ? 0 : x.points / x.max; return `<li><div class="pk"><span>${x.name}</span><b${x.points == null ? ' class="nil"' : ''}>${x.points == null ? '無法評分' : `${x.points}<small> / ${x.max} 分</small>`}</b></div><svg class="pb" viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true"><rect width="100" height="6"/>${r ? `<rect class="${r >= 0.6 ? 'hi' : r >= 0.4 ? 'me' : 'lo'}" width="${r * 100}" height="6"/>` : ''}</svg></li>`; }).join('')}</ul>
    ${miss.length ? `<p class="mute">${esc(miss.join('、'))}資料不夠，沒有算進去。${m.why ? '' : `有評的 ${m.of} 分裡拿到 ${m.got} 分，換算成 ${m.score} 分。`}</p>` : ''}
    <details><summary>看每一項怎麼算</summary><ul class="rows calcs">${m.parts.flatMap((x) => x.items.map((i) => `<li><div>${esc(i.name)}<p class="sub">${x.name}</p></div><span class="num">${esc(val(i))}<small>${i.points == null ? `這項 ${i.max} 分，沒有算` : `${pt(i.points)} / ${i.max} 分`}</small></span></li>`)).join('')}</ul></details></div>`;
}
/** 給分標準：和計算用同一份數字，不會寫的和算的不一樣。 */
const standardHtml = (() => {
  const u = (k, v) => ({ pct: `${+(v * 100).toFixed(1)}%`, times: `${v} 倍`, month: `${v} 個月`, change: `${v > 0 ? '+' : ''}${+(v * 100).toFixed(1)}%`, point: v ? `${+(v * 100).toFixed(1)} 個百分點` : '沒有下滑', score: `${v} 分` }[k]);
  const doc = (k) => CREDIT.find((c) => c[0] === k)?.[2].map(([, t, x]) => `${t}：${x === 1 ? '滿分' : x ? `${x * 100}%` : '0 分'}`).join('；');
  return `<div><h2>評分怎麼訂</h2><p>${LEVELS.map(([n, t], i) => `${n}～${i ? LEVELS[i - 1][0] - 1 : 100} 分${t}`).join('、')}。淨值是負的、有未清償退票或逾期借款，至少列為高風險。</p><p class="mute">六大項的配分是設定好的，給分標準是本站自己訂的參考，不是銀行或法規標準。一大項的資料不到一半就不評，不會當成 0 分。</p>
    <details><summary>看給分標準</summary><ul class="rows calcs">${STANDARD.flatMap(([, name, , l]) => l.map(([k, t, w, lo, hi, kind]) => `<li><div>${t}<p class="sub">${name}。${doc(k) ?? (kind === 'score' ? '照公司頁的健檢分數換算' : `${u(kind, lo)}${k === 'debt' ? '以上' : '以下'} 0 分，${u(kind, hi)}${kind === 'point' ? '就' : k === 'debt' ? '以下' : '以上'}滿分，中間照比例`)}</p></div><span class="num">${w} 分</span></li>`)).join('')}</ul></details></div>`;
})();
async function calc(ban, alive) {
  const c = isBan(ban) ? await byId(ban) : null, found = c ? await bizOf(ban).catch(() => null) : null, biz = found ?? {}, tax = c ? await taxOf(ban).catch(() => null) : null, rec = c ? await recOf(c.id).catch(() => null) : null, sec = c && !c.code ? await sectorFor(tax).catch(() => null) : null;
  if (!alive()) return;
  const pubs = rec && found ? healthOf(c, rec, biz, tax, true)[1] : null, open = pubs && rated({ code: c.code, score: pubs.score, cover: pubs.cover.length }) ? pubs.score : null;
  if (sheet.ban !== ban) sheet = blankSheet(ban);
  const reg = regInfo(biz.reg), regCap = reg?.paid || reg?.capital || tax?.capital || 0, s = sheet;
  title(c ? `${c.name}財報試算` : '財報試算');
  const cell = (side, key, name, neg) => `<input data-side="${side}" data-key="${key}" aria-label="${side === 'now' ? '本期' : '前一期'}${esc(name)}" type="text" inputmode="${neg ? 'text' : 'decimal'}" autocomplete="off" value="${esc(s[side][key] ?? '')}">`;
  view.innerHTML = `<section class="head wrap"><h1>財報試算</h1><p>${c ? `<a href="#/c/${esc(ban)}">${esc(c.name)}</a>。` : ''}照著對方給的報表填，有幾格填幾格。數字只在你的瀏覽器裡計算，不會上傳，也不會存起來。</p></section>
    <section class="body calc"><form class="card${Object.values(s.before).some(Boolean) ? ' two' : ''}" id="kf">
      <div class="deal"><label>報表單位<select id="ku">${UNITS.map(([v, t]) => `<option value="${v}"${v === s.unit ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
      <label>損益表涵蓋幾個月<select id="km">${[12, 9, 6, 3].map((v) => `<option value="${v}"${v === s.months ? ' selected' : ''}>${`${v} 個月`}</option>`).join('')}</select></label></div>
      <p class="kacts"><button type="button" class="link" id="k2">加填前一期</button>${c ? '' : '<button type="button" class="link" id="kd">填入範例</button>'}<button type="button" class="link" id="kc">清空</button></p>
      <p class="mute">虧損填負號或括號都可以，例如 -500 或 (500)。前一期可以不填，填了會多比較變化。</p>
      ${FIELDS.map(([t, l]) => `<fieldset><legend>${t}</legend><div class="gr hd"><span></span><span>本期</span><span>前一期</span></div>${l.map(([key, name, hint, neg]) => `<div class="gr"><span>${name}${hint ? `<small>${hint}</small>` : ''}</span>${cell('now', key, name, neg)}${cell('before', key, name, neg)}</div>`).join('')}</fieldset>`).join('')}
      <fieldset><legend>信用文件</legend><div class="deal">${CREDIT.map(([k, t, l]) => `<label>${t}<select data-doc="${k}"><option value="">還沒看到文件</option>${l.map(([v, x]) => `<option value="${v}"${s.credit[k] === v ? ' selected' : ''}>${x}</option>`).join('')}</select></label>`).join('')}</div></fieldset>
    </form><div class="sheet" id="kr" aria-live="polite"></div></section>`;
  const $ = (id) => document.getElementById(id), box = $('kr');
  const show = (kind, v) => ({ money: () => (v < 0 ? `-${money(Math.round(-v * s.unit))}` : money(Math.round(v * s.unit))), pct: () => `${(v * 100).toFixed(1)}%`, month: () => `${v < 0 ? '—' : `${+v.toFixed(1)} 個月`}`, times: () => `${+v.toFixed(1)} 倍`, day: () => `${int(Math.round(v))} 天`, change: () => `${v < 0 ? '▼' : '▲'} ${(Math.abs(v) * 100).toFixed(1)}%`, point: () => `${v < 0 ? '▼' : '▲'} ${(Math.abs(v) * 100).toFixed(1)} 個百分點` }[kind]());
  /** 填入的營業額換算成一年，和同業平均比。 */
  const versus = (rev) => {
    if (!(rev > 0) || !sec?.row) return '';
    const [name, avg, , , , cities] = sec.row, city = areaOf(tax?.address ?? '').slice(0, 3), base = (cities[city] ?? avg) * 1000, year = (rev * s.unit * 12) / s.months, x = year / base, times = x >= 1.1 ? `約是同業平均的 ${+x.toFixed(x < 10 ? 1 : 0)} 倍` : x > 0.9 ? '和同業平均差不多' : `約是同業平均的 ${Math.max(1, Math.round(x * 100))}%`;
    return `<div><h2>營業額和同業比</h2>${facts([['對方的年營業額', money(Math.round(year)), s.months === 12 ? '' : `用 ${s.months} 個月的數字換算`], [`${cities[city] ? city : '全國'}同業平均`, money(base), `${esc(name)}，${sec.y} 年每家平均，含商號`], ['比較', times]])}<p class="sub">平均會被少數大公司拉高，低於平均很常見。${x > 5 ? '高出很多時，請用 401 申報書確認營業額是真的。' : ''}</p>${from('sector')}</div>`;
  };
  const paint = () => {
    const wrong = [], read = (side) => Object.fromEntries(FIELDS.flatMap((x) => x[1]).map(([key, name]) => { const v = amount(s[side][key], s.unit); if (Number.isNaN(v)) wrong.push(`${side === 'now' ? '本期' : '前一期'}「${name}」`); return [key, Number.isNaN(v) ? null : v]; }));
    const now = read('now'), before = read('before'), bad = conflicts(now, { regCap, unit: s.unit }), old = conflicts(before, { unit: s.unit }).filter((x) => !x.soft), items = analyse(now, before, { months: s.months });
    view.querySelectorAll('#kf input').forEach((e) => { const x = Number.isNaN(amount(e.value, s.unit)); e.toggleAttribute('aria-invalid', x); });
    const mark = rate(now, before, { months: s.months, credit: s.credit, open, broken: bad.some((x) => !x.soft) });
    if (!items.length && !bad.length && !wrong.length && !Object.values(s.credit).some(Boolean) && now.cfo == null && !versus(now.rev)) { box.innerHTML = `<div><h2>結果會出現在這裡</h2><p>至少填「資產總計」和「負債總計」，就能算負債比。要看賺不賺錢，再填營業收入、營業利益和稅後淨利。</p></div>`; return; }
    const asks = [...bad.map((x) => (x.soft ? `${x.title}，原因是什麼？` : `報表${x.title}，請確認數字。`)), ...items.filter((x) => x.ask).map((x) => x.ask)], n = asks.length;
    const row = (x) => `<li><div><b>${esc(x.name)}</b>${x.level === 'watch' ? ' <span class="tag warn">要問</span>' : ''}<p class="sub">${esc(x.say)}</p></div><span class="num">${show(x.kind, x.value)}${x.prev != null ? `<small>前一期 ${show(x.kind, x.prev)}</small>` : ''}</span></li>`;
    const filled = FIELDS.flatMap((x) => x[1]).filter(([key]) => now[key] != null || before[key] != null), val = (v) => (v == null ? '—' : v.toLocaleString('en-US'));
    box.innerHTML = `<div class="paper">${paperHead('財報試算')}<h1>${esc(c ? c.name : '財報試算')}</h1><p class="mute">${c ? `統編 ${esc(ban)}。` : ''}數字由對方提供，沒有經過查證。</p></div>
      ${ratingHtml(mark, show)}
      <div><div class="bar"><h2>${n ? `有 ${n} 件事要問清楚` : items.length ? '沒有超過提醒線的項目' : '先看看填的數字'}</h2><span class="btns">${n ? '<button class="plain" id="ka">複製問題</button>' : ''}<button class="plain" data-print>匯出 PDF</button></span></div>
      ${wrong.length ? `<p class="note">看不懂這幾格的數字，先略過：${esc(wrong.join('、'))}。</p>` : ''}
      ${n ? `<ol class="asks">${asks.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>` : ''}
      <p class="mute">這是對方自己給的數字，沒有經過查證，所以不算進健檢分數。有會計師簽證，或和 401／403 申報書對得起來的，比較可信。</p></div>
      ${bad.length || old.length ? `<div><h2>數字對不起來</h2><ul class="rows calcs">${[...bad, ...old.map((x) => ({ ...x, title: `前一期：${x.title}` }))].map((x) => `<li><div><b>${esc(x.title)}</b><p class="sub">${esc(x.say)}</p></div></li>`).join('')}</ul></div>` : ''}
      ${items.length ? `<div><h2>財務狀況</h2><ul class="rows calcs">${items.map(row).join('')}</ul></div>` : ''}
      ${versus(now.rev)}
      ${c && regCap ? `<div><h2>官方登記的資料</h2>${facts([['登記資本額', money(regCap)], ['設立', esc(reg?.since || tax?.since || '')], ['營業項目', esc(tax?.industry ?? '')]])}</div>` : ''}
      <div class="paper"><h2>填入的數字（${UNITS.find((x) => x[0] === s.unit)[1]}）</h2><table><thead><tr><th>項目</th><th class="num">本期</th><th class="num">前一期</th></tr></thead><tbody>${filled.map(([key, name]) => `<tr><td>${name}</td><td class="num">${val(now[key])}</td><td class="num">${val(before[key])}</td></tr>`).join('')}</tbody></table></div>
      <div><h2>提醒線怎麼訂</h2><p>負債比超過 ${LIMITS.debtRatio * 100}%、流動比率低於 ${LIMITS.currentRatio * 100}%、扣掉存貨後低於 ${LINES.quick * 100}%、現金不到 ${LINES.cashMonths} 個月開銷、利息保障倍數低於 ${LINES.cover} 倍、收款超過 ${LINES.arDays} 天、存貨超過 ${LINES.invDays} 天、營收減少超過 ${LINES.drop * 100}%、毛利率下滑超過 ${LINES.gross * 100} 個百分點。</p><p class="mute">這是本站自己訂的參考，不是銀行或法規標準。不同行業差很多，超過只代表值得問，不代表有問題。</p></div>${standardHtml}`;
    if ($('ka')) $('ka').onclick = async () => { const b = $('ka'); try { await navigator.clipboard.writeText(`您好，看過${c ? `${c.name}的` : ''}財務報表後，想請教幾個問題：\n${asks.map((x, i) => `${i + 1}. ${x}`).join('\n')}\n謝謝。`); b.textContent = '已複製'; } catch { b.textContent = '無法複製'; } setTimeout(() => { b.textContent = '複製問題'; }, 2000); };
    wirePrint();
  };
  let wait;
  $('kf').onsubmit = (e) => e.preventDefault();
  $('kf').oninput = (e) => { const d = e.target.dataset; if (!d.key) return; s[d.side][d.key] = e.target.value; clearTimeout(wait); wait = setTimeout(paint, 300); };
  view.querySelectorAll('[data-doc]').forEach((e) => { e.onchange = () => { s.credit[e.dataset.doc] = e.value; paint(); }; });
  $('ku').onchange = (e) => { s.unit = +e.target.value; paint(); };
  $('km').onchange = (e) => { s.months = +e.target.value; paint(); };
  const fill = (a, b, d = {}) => { s.now = a; s.before = b; s.credit = d; view.querySelectorAll('[data-doc]').forEach((e) => { e.value = d[e.dataset.doc] ?? ''; }); $('kf').classList.toggle('two', Object.keys(b).length > 0); view.querySelectorAll('#kf input').forEach((e) => { e.value = s[e.dataset.side][e.dataset.key] ?? ''; }); paint(); };
  $('kc').onclick = () => fill({}, {});
  $('k2').onclick = () => { $('kf').classList.add('two'); view.querySelector('#kf fieldset').scrollIntoView(); };
  if ($('kd')) $('kd').onclick = () => fill({ cash: '300,000', ar: '4,200,000', inv: '3,100,000', ca: '8,000,000', assets: '12,000,000', cl: '8,600,000', liab: '9,000,000', cap: '5,000,000', eq: '3,000,000', rev: '20,000,000', gp: '4,000,000', op: '-600,000', interest: '250,000', net: '150,000', cfo: '-900,000', capex: '400,000', vat: '17,000,000' }, { cash: '1,200,000', ar: '2,500,000', inv: '2,400,000', ca: '6,500,000', assets: '10,800,000', cl: '5,900,000', liab: '6,900,000', cap: '5,000,000', eq: '3,900,000', rev: '26,000,000', gp: '6,500,000', op: '900,000', interest: '180,000', net: '700,000' }, { note: 'ok' });
  paint();
}
/** 收車前要查的事：[名稱, 要看什麼, 官方網址, 需要什麼]。 */
const CARASK = ['行照、新領牌照登記書正本，車主和賣方是同一人', '引擎號碼、車身號碼和行照相同', '原廠或保養廠的維修紀錄', '有沒有出過重大事故或泡過水，寫進合約', '貸款清償證明（曾經分期或抵押的車）', '第三方驗車報告'];
let carForm = { id: '', ym: '', kind: 0, q: '', ask: '', seen: '', plate: '', km: '', km0: '', who: '', role: '', firm: null, lost: null, done: {} }, carList = null;
async function car(alive) {
  const [, , id0 = '', ym0 = ''] = location.hash.split('/'), [d, known] = await Promise.all([lazy('car/all.json'), lazy('car/plates.json').catch(() => null)]); if (!alive()) return;
  carList ??= loadCars(d);
  const byCar = new Map(carList.map((c) => [c.id, c])), s = carForm, now = today(), thisYear = +now.slice(0, 4);
  if (byCar.has(id0)) { if (s.id !== id0) { s.ask = ''; s.seen = ''; s.q = ''; } s.id = id0; s.kind = byCar.get(id0).kind; } else s.id = '';
  if (/^\d{4}-\d{2}$/.test(ym0)) s.ym = ym0;
  const opt = (l, v) => l.map(([k, t]) => `<option value="${k}"${String(k) === String(v) ? ' selected' : ''}>${t}</option>`).join('');
  view.innerHTML = `<section class="head wrap"><h1>收車檢查</h1><p>輸入車牌和車款，自動比對公開名單、推估車價，再把官方查詢結果整理成一份車輛背景報告。</p></section>
    <section class="body calc carpage"><div class="side"><form class="card cform" id="cf">
      <p class="mute">知道多少填多少，每一格都可以不填。</p>
      <fieldset><legend>車子</legend>
        <label class="full">車牌<input type="text" id="cl" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="12" placeholder="例如 ABC-1235" value="${esc(s.plate)}"><small>會自動比對公開名單，並送到警政署查失竊。不會存起來。</small></label>
        <label class="kind">種類<select id="ck">${opt(KINDS.map((t, i) => [i, t]), s.kind)}</select></label><label>出廠年<select id="cy">${opt([['', '選擇'], ...Array.from({ length: 30 }, (_, i) => [thisYear - i, `${thisYear - i} 年`])], s.ym.slice(0, 4))}</select></label><label>出廠月<select id="cm">${opt(Array.from({ length: 12 }, (_, i) => [String(i + 1).padStart(2, '0'), `${i + 1} 月`]), s.ym.slice(5) || '01')}</select></label>
        <label class="full" id="cql">車款<input type="search" id="cq" autocomplete="off" enterkeyhint="search" placeholder="例如 豐田 altis 豪華" value="${esc(s.q)}"><small>照行照選。官方沒有免費開放用車牌查車款。</small></label>
        <div class="full" id="cr" aria-live="polite"></div>
        <label class="half2">儀表板里程<input type="text" inputmode="decimal" id="ce" autocomplete="off" placeholder="例如 85000 公里" value="${esc(s.km)}"></label><label class="half2">上次驗車里程<input type="text" inputmode="decimal" id="cg" autocomplete="off" placeholder="例如 78000 公里" value="${esc(s.km0)}"></label>
      </fieldset>
      <fieldset><legend>車主</legend>
        <label class="full">姓名或統編<input type="text" id="cw" autocomplete="off" maxlength="40" placeholder="照行照填姓名；公司車填統編" value="${esc(s.who)}"><small>填統編會自動查公司登記狀態。不用填身分證號。</small></label>
        <label class="full">賣方是車主本人嗎<select id="cp">${opt([['', '還沒確認'], ['self', '是本人（或車主公司）'], ['agent', '不是，受車主委託代賣'], ['other', '不是，也沒有委託']], s.role)}</select></label>
      </fieldset>
      <fieldset><legend>價格（萬元）</legend>
        <label class="full">賣方開價<input type="text" inputmode="decimal" id="ca" autocomplete="off" placeholder="例如 42" value="${esc(s.ask)}"></label>
        <label class="full">你查到的行情<input type="text" id="cs" autocomplete="off" placeholder="例如 40、43.5、45" value="${esc(s.seen)}"><small>到中古車網站找同年份、同車款、里程相近的車，填幾個價格。只在你的瀏覽器裡計算。</small></label>
      </fieldset>
    </form><div class="more"><details open><summary>請賣方提供</summary><h3 class="paper">請賣方提供</h3><ul>${CARASK.map((x) => `<li>${x}</li>`).join('')}</ul><p class="mute">賣方是車行或公司的話，<a href="#/">先查這家公司</a>有沒有裁罰、判決或停業。</p></details><details><summary>價格怎麼算的</summary><h3 class="paper">價格怎麼算的</h3><p>新車價是保險業共用的「重置價格」，由保險事業發展中心向車商蒐集，每月更新。同一台車的每個等級、限量版各一筆，停產的也會留著。官方沒有標明停售時間，上市和最後變動的年份是從登錄、調價和換款的日期推出來的；沒有變動不代表停售。推估範圍用車體險條款的折舊：每年減 25%（常見，較低的數字）和每年減 15%（較高的數字），未滿一年按月平均。</p>
      <p class="mute">來源：${ext('https://data.gov.tw/dataset/156804', '汽車重置價格資料')}、${ext('https://www.cathay-ins.com.tw/cathayins/-/media/e6b1d22e426449fc8aed363c16559543.pdf', '25% 折舊條款')}、${ext('https://www.ctbcins.com/uploads/files/86dceea5ea9b49418ca464ce50202cfe.pdf', '15% 折舊條款')}</p></details></div></div><div class="sheet" id="cb" aria-live="polite"></div></section>`;
  const $ = (x) => document.getElementById(x), short = (c) => `${c.maker ? `${c.maker.split(' ')[0]} ` : ''}${c.model}`, full = (c) => `${short(c)}${c.spec ? ` ${c.spec}` : ''}`;
  let wide = false, shown = 30;
  const paint = () => {
    const c = byCar.get(s.id), year = +s.ym.slice(0, 4) || 0, m = s.ym ? monthsOld(s.ym, now) : null, p = c && priceAt(c, year, d.base), q = quotes(s.seen), a = quotes(s.ask), ask = a.ok.length === 1 && !a.bad.length ? a.ok[0] : null, mid = midOf(q.ok);
    const url = c ? `#/car/${c.id}${s.ym ? `/${s.ym}` : ''}` : '#/car'; if (location.hash !== url) { history.replaceState({ seen: 1 }, '', url); here = location.hash; }
    const est = p && m != null && m >= 0 && c.kind === 0 ? range(p.price, m).map((v) => Math.round(v / 1e3) * 1e3) : null;
    const bad = [...(s.ask && ask == null ? [`開價「${s.ask}」`] : []), ...q.bad.map((x) => `行情「${x}」`), ...[s.km, s.km0].filter((x) => x.trim() && km(x) == null).map((x) => `里程「${x}」`)], far = c && year && year < c.from, gone = c && year && year > c.last + 1;
    const pl = readPlate(s.plate, { kind: s.kind, ym: s.ym }), hit = pl.ok ? known?.p[pl.key] ?? [] : [], run = readKm(km(s.km), km(s.km0), m);
    const made = hit.map((x) => x[3]).find(Boolean), auto = [...pl.notes, ...hit.map(([i, who, what, mk, date]) => ({ level: 'ask', title: `登記過${known.l[i][0]}`, say: `${who}${what ? `，${what}` : ''}${mk ? `，${mk} 出廠` : ''}${date ? `，資料日期 ${date}` : ''}。特殊用途的車磨耗比較大，請問清楚使用情形。`, src: known.l[i][1] })), ...(made && s.ym && made !== s.ym ? [{ level: 'ask', title: '出廠年月和官方名單不同', say: `名單寫 ${made}，你選的是 ${s.ym}，請對照行照。` }] : []), ...(run ? [run] : []), ...readOwner(s.who, s.role, s.firm)];
    // 出廠未滿五年還沒驗過車，里程不用查。
    const skip = m != null && m >= 0 && m < 60 ? ['km'] : []; $('cg').parentElement.hidden = !!skip.length && !s.km0.trim();
    const v = carVerdict(s.done, auto, skip), any = pl.ok || v.n || run || s.who.trim() || s.role, tone = { stop: 'alert', ask: 'warn', open: '', ok: 'good' }[v.level];
    const lists = { no: known?.l.filter((l, i) => l[2] && !hit.some((h) => h[0] === i)) ?? [], miss: known?.l.filter((l) => !l[2]) ?? [] }, notes = auto.filter((x) => !x.level);
    const report = `<div class="crep"><div class="bar"><h2>車輛背景報告</h2><span class="btns">${any || c ? '<button class="plain" data-print>匯出 PDF</button>' : ''}</span></div>
      ${s.plate.trim() && !pl.ok ? '<p class="note">看不懂這個車牌，請再確認。例如 ABC-1235 或 1235-AB。</p>' : ''}
      ${!any ? '<p>先輸入車牌，系統會自動查失竊、比對官方名單。再選出廠年月和車款，就會推估車價。</p>' : `<div class="vd ${tone}"><b>${v.title}</b><progress max="${v.total}" value="${v.n}" aria-hidden="true"></progress><span>官方項目查了 ${v.n} / ${v.total} 項${v.left ? `，還有 ${v.left} 項沒查，不能當成沒問題` : ''}</span></div>
      ${v.issues.length ? `<ol class="asks">${v.issues.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>` : ''}
      <div class="onpaper"><h3>官方項目</h3><ul class="chk">${CHECKS.map(([k, t, , , , , good, no]) => { const r = skip.includes(k) ? ['good', '不用查'] : s.done[k] === 'bad' ? ['alert', no] : s.done[k] ? ['good', good] : ['', k === 'lost' && s.lost?.run ? '查詢中…' : '還沒查']; return `<li><span>${t}</span><span class="tag ${r[0]}">${r[1]}</span></li>`; }).join('')}</ul>${s.lost?.say ? `<p class="mute">${esc(s.lost.say)}</p>` : ''}</div>`}</div>`;
    const found = !any ? '' : `<div class="crep">${pl.ok ? `<h3>特殊用途車名單</h3>${known ? `<p>${hit.length ? `<b>在 ${new Set(hit.map((h) => h[0])).size} 份名單裡查到這個車牌。</b>` : ''}${lists.no.length ? `${lists.no.length} 份名單${hit.length ? '沒有' : '都沒有這個車牌'}。` : ''}${lists.miss.length ? `${lists.miss.length} 份這次沒有取得，還沒比對。` : ''}</p>
      <details><summary>看是哪些名單</summary><ul class="rows calcs">${known.l.map(([t, u, n], i) => `<li><div><b>${esc(t)}</b><p class="sub">${hit.some((h) => h[0] === i) ? '有這個車牌。' : n ? `${int(n)} 台裡沒有這個車牌。` : '這次沒有取得，還沒比對。'}　${ext(u, '來源')}</p></div></li>`).join('')}</ul></details>` : '<p>名單暫時下載不到，沒有比對。</p>'}<p class="mute">一般自用車不會在這些名單裡，沒有列名不代表沒有事故或抵押。</p>` : ''}
      ${notes.length ? `<h3>從你填的資料看</h3><ul class="rows calcs">${notes.map((x) => `<li><div><b>${esc(x.title)}</b><p class="sub">${esc(x.say)}</p></div></li>`).join('')}</ul>` : ''}
      ${s.who.trim() || s.role ? `<h3>車主</h3><dl class="kv">${[[s.firm?.name ? '公司' : '車主', esc(s.firm?.name || s.who.trim() || '沒有填')], s.firm?.name && ['統編', `${esc(s.firm.ban)}　<a href="#/c/${esc(s.firm.ban)}">看公司資料</a>`], s.firm?.name && ['登記狀態', esc(s.firm.status)], s.firm?.error && ['查詢結果', esc(s.firm.error)], ['賣方', { self: s.firm?.name ? '車主公司' : '車主本人', agent: '受委託代賣', other: '不是車主' }[s.role] ?? '還沒確認'], ['要核對', s.firm?.name ? '公司大小章、負責人證件' : '行照、身分證正本']].filter(Boolean).map(([t, x]) => `<div><dt>${t}</dt><dd>${x}</dd></div>`).join('')}</dl>` : ''}</div>`;
    const gap = ask && mid ? ask / mid - 1 : null, pc = (x) => `${Math.abs(x * 100).toFixed(0)}%`;
    const verdict = gap != null ? (Math.abs(gap) < 0.05 ? '開價和你查到的行情差不多。' : gap < -0.2 ? `開價比行情的中間值低 ${pc(gap)}。便宜太多，要問清楚原因，特別是事故、泡水和貸款。` : `開價比行情的中間值${gap > 0 ? '高' : '低'} ${pc(gap)}。`)
      : ask && est ? (ask > est[1] ? '開價比推估範圍高。熱門車款常常這樣，請再填幾筆中古車網站的價格比較。' : ask < est[0] ? '開價比推估範圍低，要問清楚原因。' : '開價在推估範圍內。') : '';
    box.innerHTML = `<div class="paper">${paperHead('車輛背景報告')}<h1>${pl.ok ? `${esc(plateText(s.plate))}　` : ''}${c ? esc(full(c)) : '車輛背景報告'}</h1>${s.ym ? `<p class="mute">${year} 年 ${+s.ym.slice(5)} 月出廠。</p>` : ''}${s.who.trim() ? `<p class="mute">車主：${esc(s.firm?.name ? `${s.firm.name}（統編 ${s.who.trim()}）` : s.who.trim())}</p>` : ''}</div>
      ${report}
      <div class="each"><div class="bar"><h2>逐項結果</h2>${ownerMsg('', s.done, skip) ? '<span class="btns"><button type="button" class="plain" id="co">複製給車主的訊息</button></span>' : ''}</div><p class="mute">失竊由系統自動查，其他要本人證號、登入或驗證碼。最省事的方法：複製訊息傳給車主，收到截圖後在這裡點結果。</p><ul class="rows carq">${CHECKS.map(([k, t, say, u, site, need, good, no, , , extra = []]) => {
    const r = s.done[k], sys = k === 'lost' && (s.lost?.run || (r && s.lost?.say)), tag = (c, x) => `<span class="tag ${c}">${x}</span>`;
    if (skip.includes(k)) return `<li><div class="hd"><b>${t}</b>${tag('good', '不用查')}</div><p class="sub">出廠未滿五年還沒驗過車，直接看儀表板和保養紀錄。</p></li>`;
    return `<li${r && !(k === 'lost' && s.lost?.err) ? ' class="set"' : ''}><div class="hd"><b>${t}</b>${sys ? tag(s.lost.run ? '' : r === 'bad' ? 'alert' : 'good', s.lost.run ? '查詢中…' : r === 'bad' ? no : good) : `<span class="yn" role="group" aria-label="${t}的結果">${[['ok', good], ['bad', no]].map(([v, x]) => `<button type="button" data-res="${k}" data-v="${v}" aria-pressed="${r === v}">${x}</button>`).join('')}</span>`}</div>
      <p class="sub">${k === 'lost' && s.lost?.say ? esc(s.lost.say) : say}</p>
      ${sys && !s.lost.run ? '<p class="go"><button type="button" class="link" id="cz">再查一次</button></p>' : sys ? '' : `<p class="go">${k === 'lost' && pl.ok ? `<button type="button" class="link" id="cz">${s.lost ? '再查一次' : '現在查'}</button>` : ''}${[[site, u], ...extra].map(([n, h]) => `<a href="${esc(h)}" target="_blank" rel="noopener" class="ext" data-go>${esc(n)}</a>`).join('')}<span>需要${need}</span></p>`}</li>`;
  }).join('')}</ul></div>
      ${c || bad.length ? `<div><div class="bar"><h2>大概值多少</h2></div>
      ${bad.length ? `<p class="note">看不懂${esc(bad.join('、'))}，先略過。價格填萬元，例如 42；里程填公里，例如 85000。</p>` : ''}
      ${!c ? '<p>選好車款，就會推估車價。</p>' : !p ? '<p>這款車沒有價格資料。</p>' : `<div class="figures rev">${[
    mid && ['你查到的行情', q.ok.length > 1 ? `${wanRange(q.ok[0], q.ok.at(-1))}元` : `${wan(mid)}元`], mid && q.ok.length > 1 && ['行情中間值', `${wan(mid)}元`],
    est && ['用保險折舊推估', `${wanRange(...est)}元`], ask && ['賣方開價', `${wan(ask)}元`], [p.year ? `${p.year} 年新車價` : '新車價', `${wan(p.price)}元`], m >= 0 && m != null && ['車齡', m < 12 ? `${m} 個月` : `${Math.floor(m / 12)} 年${m % 12 ? ` ${m % 12} 個月` : ''}`],
  ].filter(Boolean).map(([t, v]) => `<div><small>${t}</small><b>${v}</b></div>`).join('')}</div>
      ${verdict ? `<p><b>${verdict}</b></p>` : ''}${s.ym ? '' : '<p>再選出廠年月，才能推估現在的車價。</p>'}${m < 0 ? '<p class="note">出廠年月還沒到，請確認。</p>' : ''}
      ${c.note ? `<p class="note">${esc(c.note)}。</p>` : ''}${far ? `<p class="note">這款車 ${c.from} 年才有資料，和 ${year} 年出廠的可能不是同一款，請再確認。</p>` : gone ? `<p class="note">這款車最近一次登錄是 ${c.last} 年，${year} 年可能已經停售，請再確認車款。</p>` : year && p.year && !p.exact ? `<p class="mute">沒有 ${year} 年的價格，用最接近的 ${p.year} 年。</p>` : ''}
      ${m >= 120 ? '<p class="note">車齡超過 10 年，車況的影響比年份大，請以實際看車和查到的行情為準。</p>' : ''}
      <p class="mute">${c.kind === 0 ? '推估範圍不是中古車成交價，沒有算進里程、車況和事故。熱門車款常常比較高，冷門車款可能更低。' : `${KINDS[c.kind]}沒有找到可以引用的折舊規則，所以不推估，請填查到的行情比較。`}政府沒有公開中古車成交價。</p>`}</div>` : ''}
      ${found.includes('<h3>') ? found : ''}
`;
    wirePrint();
    box.querySelectorAll('[data-res]').forEach((e) => { e.onclick = () => { const { res, v } = e.dataset; s.done[res] = s.done[res] === v ? '' : v; if (res === 'lost') s.lost = null; paint(); box.querySelector(`[data-res=${res}][data-v=${v}]`).focus({ preventScroll: true }); }; }); // 再點一次就取消
    if ($('cz')) $('cz').onclick = lost;
    if ($('co')) $('co').onclick = async () => { const b = $('co'); try { await navigator.clipboard.writeText(ownerMsg(pl.ok ? plateText(s.plate) : '', s.done, skip)); b.textContent = '已複製，貼給車主'; } catch { b.textContent = '無法複製'; } setTimeout(() => { b.textContent = '複製給車主的訊息'; }, 2500); };
    box.querySelectorAll('[data-go]').forEach((e) => { e.onclick = () => { if (pl.ok) navigator.clipboard?.writeText(plateText(s.plate)).catch(() => {}); }; });
  };
  const box = $('cb');
  // 問警政署。重查會先清掉舊結果，查不到就說沒查到；查的時候換了車牌，舊結果就丟掉。
  const lost = async () => {
    const plate = plateText(s.plate), me = s.lost = { run: 1 }; delete s.done.lost; calm();
    const l = await Promise.all(lostUrls(plate).map((u) => fetch(u, { signal: AbortSignal.timeout(20e3) }).then((r) => (r.ok ? r.json() : null)).catch(() => null)));
    if (s.lost !== me) return;
    const r = lostOf(plate, l);
    if (r) { s.done.lost = r.bad ? 'bad' : 'ok'; s.lost = { say: r.say }; } else s.lost = { err: 1, say: '這次沒有查到結果，不能當成沒有失竊。請再查一次，或到警政署網站查。' };
    if (alive()) calm();
  };
  // 手指還按著按鈕時先不重畫，否則那一下會落空。
  const calm = () => { if (box.querySelector('button:active,a:active')) setTimeout(() => alive() && calm(), 200); else paint(); };
  // 車牌打完就自動查；停一下才問，免得把打到一半的車牌送出去。同一塊車牌不重複問。
  const autoLost = () => { if (alive() && !s.lost && !s.done.lost && readPlate(s.plate).ok) lost(); };
  const pick = (c) => `<div class="chosen"><div><b>${esc(short(c))}</b><p class="sub">${esc([c.brand, c.spec].filter(Boolean).join('　'))}</p></div><button type="button" class="link" id="cx">換車款</button></div>${c.was.length ? `<details class="was"><summary>官方也用過這些名稱</summary><p class="sub">${esc([...new Set(c.was)].join('、'))}</p></details>` : ''}`;
  const search = () => {
    const c = byCar.get(s.id); $('cql').hidden = !!c; $('cr').classList.toggle('on', !!c);
    if (c) { $('cr').innerHTML = pick(c); $('cx').onclick = () => { s.id = ''; search(); paint(); $('cq').focus(); }; return; }
    const w = s.q.trim(), y = +s.ym.slice(0, 4) || 0, r = findCar(carList, w, { kind: s.kind, year: y });
    const G = y ? [['now', `${y} 年有上市或調價`], ['prev', `${y} 年沒有變動，最後一次調價或上市在 ${y - 1} 年`], ['old', `${y - 1} 年以前就沒有變動，${y} 年可能已經停售`], ['later', `${y} 年之後才上市`]] : [['now', '']];
    const near = r.now.length + r.prev.length, open = wide || !near, l = G.flatMap(([k, t]) => (open || k === 'now' || k === 'prev' ? r[k].map((x) => [t, x]) : [])), rest = r.old.length + r.later.length, many = new Set(l.map(([, x]) => x.brand)).size > 1;
    let head = '';
    const row = ([t, x]) => { const p = priceAt(x, y, d.base), g = t || `${x.last} 年登錄`, h = g === head ? '' : `<li class="yr">${g}${t ? `（${int(l.filter((e) => e[0] === t).length)}）` : ''}</li>`; head = g; return `${h}<li><button type="button" data-id="${esc(x.id)}"><span>${esc(short(x))}<small>${esc([many && x.brand, x.spec, x.from === x.last ? `${x.from} 年上市` : `${x.from} 年上市，${x.last} 年最後變動`].filter(Boolean).join('　'))}</small></span><b>${p ? `${wan(p.price)}元` : ''}</b></button></li>`; };
    $('cr').innerHTML = !w ? '' : !l.length ? '<p>找不到這個車款。少打幾個字，或換英文車名試試。</p>' : `<p class="mute">${y && !near ? `沒有 ${y} 年前後的車款，先列出其他年份。` : ''}每個等級、限量版各算一款，價格是${y ? ` ${y} 年` : ''}新車價。${y ? '前兩組都可能是你要找的車，請照行照選。' : '先選出廠年，會把那一年最可能在賣的排在前面。'}資料來自${ext('https://data.gov.tw/dataset/156804', '保險事業發展中心')}。</p>
      ${r.gen ? '<p class="mute">官方資料沒有寫第幾代，請用上市年份分辨。</p>' : ''}<ul class="picks" tabindex="0" aria-label="車款清單">${l.slice(0, shown).map(row).join('')}</ul>
      <p>${l.length > shown ? `<button type="button" class="link" id="cn">再看 ${Math.min(50, l.length - shown)} 款</button>` : ''}${rest && !open ? `<button type="button" class="link" id="cf2">沒有找到？再列其他年份的 ${int(rest)} 款</button>` : ''}</p>`;
    const again = (f) => () => { const at = $('cr').querySelector('.picks').scrollTop; f(); search(); $('cr').querySelector('.picks').scrollTop = at; };
    if ($('cn')) $('cn').onclick = again(() => { shown += 50; });
    if ($('cf2')) $('cf2').onclick = again(() => { wide = true; });
    $('cr').querySelectorAll('[data-id]').forEach((b) => { b.onclick = () => { s.id = b.dataset.id; search(); paint(); if (innerWidth < 1000) box.scrollIntoView(); }; });
  };
  const wait = {}, later = (k, f, ms = 250) => { clearTimeout(wait[k]); wait[k] = setTimeout(f, ms); }; // 搜尋和重算各自計時，才不會互相取消
  $('cf').onsubmit = (e) => { e.preventDefault(); document.activeElement?.blur(); };
  const fresh = () => { wide = false; shown = 30; };
  $('ck').onchange = (e) => { fresh(); s.kind = +e.target.value; s.id = ''; search(); paint(); };
  $('cy').onchange = $('cm').onchange = () => { fresh(); s.ym = $('cy').value ? `${$('cy').value}-${$('cm').value}` : ''; search(); paint(); };
  $('cq').oninput = (e) => { s.q = e.target.value; later('q', () => { const had = s.id; s.id = ''; fresh(); search(); if (had) paint(); }); };
  // 換一台車就重新開始，前一台的查詢結果不能留著。
  const upper = (e) => { const t = e.target, at = t.selectionStart, v = t.value.toUpperCase(); if (v !== t.value) { t.value = v; t.setSelectionRange(at, at); } };
  $('cl').onchange = (e) => { const p = readPlate(e.target.value); if (p.ok) s.plate = e.target.value = plateText(e.target.value); if (!s.lost) later('z', autoLost, 400); }; // 等一下才重畫，否則離開欄位時按的那一下會落空 // 離開欄位時補上橫線
  $('cl').addEventListener('compositionend', (e) => { upper(e); s.plate = e.target.value; });
  $('cl').oninput = (e) => { if (!e.isComposing) upper(e); const old = readPlate(s.plate).key, was = plateText(s.plate); s.plate = e.target.value; if (old && readPlate(s.plate).key !== old) s.done = {}; if (plateText(s.plate) !== was) s.lost = null; later('p', paint); later('z', autoLost, 1500); };
  // 統編：查稅籍與公開事實。查不到就說查不到，不當成沒有問題。
  const firmOf = async () => {
    const ban = nfkc(s.who).trim(); if (s.firm?.ban === ban) return;
    s.firm = null; if (!isBan(ban)) return;
    try { const [t, b] = await Promise.all([taxOf(ban), bizOf(ban)]); if (nfkc(s.who).trim() !== ban) return; s.firm = t ? { ban, name: t.name, status: b.dis ? '已解散' : ['營業中', '停業', '非營業中'][t.status ?? 0], gone: !!(b.dis || t.status), liens: b.lien ?? [] } : null; if (!t) { const sh = await shopOf(ban); if (nfkc(s.who).trim() !== ban) return; s.firm = sh ? { ban, name: sh.name, status: sh.none ? '不在公司與營業中商號名單，請先確認身分' : `營業中（${sh.org}商號）`, gone: false, liens: b.lien ?? [] } : { ban, error: '查不到這個統編，請確認號碼。' }; } } catch { s.firm = { ban, error: '公司資料暫時載不到，還沒查。' }; }
  };
  $('cw').oninput = (e) => { s.who = e.target.value; later('w', async () => { await firmOf(); if (alive()) paint(); }); };
  $('cp').onchange = (e) => { s.role = e.target.value; paint(); };
  $('ce').oninput = (e) => { s.km = e.target.value; later('p', paint); };
  $('cg').oninput = (e) => { s.km0 = e.target.value; later('p', paint); };
  $('ca').oninput = (e) => { s.ask = e.target.value; later('p', paint); };
  $('cs').oninput = (e) => { s.seen = e.target.value; later('p', paint); };
  search(); paint();
}
const PER = 20;
/** 要列出的頁碼；0 是省略號。頭尾一定在，中間是目前頁的前後。 */
const pageNums = (p, last) => { const l = [...new Set([1, p - 1, p, p + 1, last])].filter((x) => x >= 1 && x <= last); return l.flatMap((x, i) => (i && x - l[i - 1] === 2 ? [x - 1, x] : i && x - l[i - 1] > 2 ? [0, x] : [x])); };
async function deal(alive) {
  const [, , a0 = '', k0 = '', r0 = '', q0 = ''] = location.hash.split('/'), dec = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
  const idx = await lazy('deals.json');
  if (!alive()) return;
  const want = nfkc(dec(a0)), c0 = idx.cities.find(([c]) => want.startsWith(c)), all = new Map(idx.cities);
  // 路名與坪數留在網址或畫面上，換條件時不必重填。
  const st = { city: c0?.[0] ?? '', dist: c0?.[1].find(([d]) => d === c0[0] || d === want.slice(c0[0].length))?.[0] ?? '', land: k0 === 'land', road: dec(r0), type: -1, age: 0, years: 1, size: '', sort: '', page: { use: 1, skip: 1 }, key: '' };
  { const q = new URLSearchParams(q0), n = (k, max) => (/^\d$/.test(q.get(k) ?? '') && +q.get(k) <= max ? +q.get(k) : null); st.type = n('t', 7) ?? -1; st.age = n('a', AGES.length - 1) ?? 0; st.years = n('y', 3) || 1; if (+q.get('s') > 0) st.size = q.get('s'); if (/^(?:hi|lo|like)$/.test(q.get('o'))) st.sort = q.get('o'); if (/^\d{1,4}$/.test(q.get('p') ?? '')) st.page.use = +q.get('p'); }
  const opt = (list, v) => list.map(([k, t]) => `<option value="${esc(k)}"${String(k) === String(v) ? ' selected' : ''}>${esc(t)}</option>`).join('');
  view.innerHTML = `<section class="head wrap"><h1>成交行情</h1><p>房子和土地近三年的實際成交，資料來自內政部實價登錄。這是別人的成交價，不是估價結果。</p></section>
    <section class="body"><form class="card deal" id="df">
      <label>縣市<select id="dc"><option value="">選擇縣市</option>${opt(idx.cities.map(([c]) => [c, c]), st.city)}</select></label>
      <label>行政區<select id="dd"></select></label>
      <label>種類<select id="dk">${opt([['house', '房子'], ['land', '土地']], st.land ? 'land' : 'house')}</select></label>
      <label>成交期間<select id="dy">${opt([[1, '近 1 年'], [2, '近 2 年'], [3, '近 3 年']], st.years)}</select></label>
      <label class="grow"><span id="drl"></span><input type="search" id="dr" list="drs" autocomplete="off" enterkeyhint="search" value="${esc(st.road)}"></label><datalist id="drs"></datalist>
      <label id="dal" class="xtra">屋齡<select id="da">${opt(AGES.map(([t], i) => [i, t]), st.age)}</select></label>
      <label class="xtra">坪數（選填）<input type="number" id="ds" min="0.1" max="100000" step="any" inputmode="decimal" placeholder="例如 30" value="${esc(st.size)}"></label>
      <button type="button" class="link" id="dm" aria-expanded="false">更多條件</button>
    </form></section><section class="body sheet" id="dres" aria-live="polite"></section>`;
  const $ = (id) => document.getElementById(id), box = $('dres');
  // 手機先收起次要條件，結果才不用滑很久；已經有設定時直接展開。
  const extra = (on) => { $('df').classList.toggle('all', on); $('dm').setAttribute('aria-expanded', on); $('dm').textContent = on ? '收起條件' : '更多條件'; };
  $('dm').onclick = () => extra(!$('df').classList.contains('all'));
  if (st.age || st.size) extra(true);
  const hot = idx.cities.flatMap(([c, l]) => l.map(([d, , n]) => [d === c ? c : c + d, n])).sort((a, b) => b[1] - a[1]).slice(0, 8);
  let turn = 0;
  const dists = () => { const l = all.get(st.city) ?? []; $('dd').innerHTML = `<option value="">${st.city ? '選擇行政區' : '先選縣市'}</option>${opt(l.map(([d]) => [d, d === st.city ? '全市（官方未分區）' : d]), st.dist)}`; $('dd').disabled = !st.city; };
  const paint = async () => {
    const my = ++turn, cell = (all.get(st.city) ?? []).find(([d]) => d === st.dist), land = st.land, X = land ? G : H, area = st.dist === st.city ? st.city : st.city + st.dist;
    $('drl').textContent = land ? '地段（選填）' : '路名（選填）'; $('dr').placeholder = land ? '例如 光華段' : '路名，或貼上整串地址'; $('dal').hidden = land;
    // 條件都放在網址，重新整理、上一頁或分享給別人時不會跑掉。
    const link = (road, p = 1) => { const q = new URLSearchParams(Object.entries({ y: st.years > 1 && st.years, a: !land && st.age, t: st.type >= 0 && String(st.type), s: +st.size > 0 && st.size, o: st.sort, p: p > 1 && p }).filter((x) => x[1])).toString(); return `#/deal/${encodeURIComponent(area)}/${land ? 'land' : 'house'}${road || q ? `/${encodeURIComponent(road)}` : ''}${q ? `/${q}` : ''}`; };
    // 換了任何條件就回到第一頁；第一次載入用網址帶的頁碼。
    const key = `${area} ${link(st.road)}`; if (st.key && st.key !== key) st.page = { use: 1, skip: 1 }; st.key = key;
    const url = cell ? link(st.road, st.page.use) : '#/deal';
    if (location.hash !== url) { history.replaceState({ seen: 1 }, '', url); here = location.hash; }
    if (!cell) { box.innerHTML = `<div><h2>${st.city ? '再選行政區' : '先選縣市和行政區'}</h2>${st.city ? `<p class="chips">${(all.get(st.city) ?? []).map(([d]) => `<a href="#/deal/${encodeURIComponent(d === st.city ? d : st.city + d)}/${land ? 'land' : 'house'}">${esc(d)}</a>`).join('')}</p>` : `<p class="mute">成交最多的地方</p><p class="chips">${hot.map(([n]) => `<a href="#/deal/${encodeURIComponent(n)}/${land ? 'land' : 'house'}">${esc(n)}</a>`).join('')}</p>`}<p class="mute">收錄 ${int(idx.houses)} 筆房子、${int(idx.lands)} 筆土地，成交日從 ${idx.from} 起，${idx.to} 前完成登記。</p></div>`; delete box.dataset.area; title('成交行情'); return; }
    let rows;
    box.setAttribute('aria-busy', 'true'); if (!box.firstElementChild || !box.dataset.area) box.innerHTML = '<p class="loading">載入成交紀錄…</p>';
    try { rows = await lazy(`deal/${cell[1]}${land ? 'l' : 'h'}.json`); } catch (e) { if (my === turn && alive()) box.innerHTML = `<p class="note">成交紀錄載入失敗（${esc(why(e))}）。</p><p><button id="dagain">再試一次</button></p>`; if ($('dagain')) $('dagain').onclick = paint; return; }
    if (my !== turn || !alive()) return;
    box.removeAttribute('aria-busy');
    if (box.dataset.area !== area + land) {
      const n = new Map(); for (const r of rows) { const x = roadOf(r[X.a], land); if (x) n.set(x, (n.get(x) ?? 0) + 1); }
      $('drs').innerHTML = [...n].sort((a, b) => b[1] - a[1]).slice(0, 400).map(([k, v]) => `<option value="${esc(k)}">${v} 筆</option>`).join('');
      box.dataset.area = area + land;
    }
    const from = yearsAgo(st.years), base = { land, age: st.age, from }, NAMES = land ? LAND : HOUSE;
    // 門牌多半沒有成交，退一步列同一條路，並在畫面上寫清楚。
    const said = roadKey(st.road, area), wider = said && roadOf(said, land), some = (r) => { const x = pickDeals(rows, { ...base, road: r }); return x.use.length + x.skip.length ? x : null; }, exact = some(said);
    const near = exact || (wider && wider !== said && some(wider)) || { use: [], skip: [] }, road = !exact && near.use.length + near.skip.length ? wider : said, count = NAMES.map((_, t) => near.use.filter((r) => r[X.t] === t).length + near.skip.filter(([r]) => r[X.t] === t).length);
    const type = st.type >= 0 && count[st.type] ? st.type : Math.max(0, count.indexOf(Math.max(...(land && count.slice(0, 5).some(Boolean) ? count.slice(0, 5) : count)))); // 土地先看能用的分區，不從道路用地開始
    const only = (l) => ({ use: l.use.filter((r) => r[X.t] === type), skip: l.skip.filter(([r]) => r[X.t] === type) });
    const got = only(near), wide = road ? only(pickDeals(rows, base)).use : null, whole = !land && type === 3; // 透天厝含整塊土地，看總價比每坪準
    const val = (r) => (whole ? r[X.p] : r[X.u] * PING), sum = summary(got.use.map(val)), per = whole ? summary(got.use.map((r) => r[X.u] * PING)) : null, ws = wide && summary(wide.map(val));
    const cond = [area, road, NAMES[type], !land && st.age ? `屋齡 ${AGES[st.age][0]}` : '', `近 ${st.years} 年`].filter(Boolean).join('・');
    title(`${area}${road}${NAMES[type]}成交行情`);
    const u = '元', size = +st.size > 0 ? +st.size : 0, est = size && !whole && sum.mid;
    const tile = (cls, t, v, sub) => `<div class="kpi ${cls}"><span>${t}</span><b>${v}</b><p>${sub}</p></div>`;
    const m2 = (a) => (a < PING ? `${int(a)} 平方公尺` : `${int(ping(a))} 坪`);
    const li = (r, reasons) => {
      const extra = noteTexts(r[X.m]).filter((t) => !reasons?.includes(t));
      const facts = land ? [m2(r[G.l]), r[G.z], r[G.n] > 1 ? `${r[G.n]} 筆土地合併買賣` : ''] : [m2(r[H.b]), type === 3 && r[H.l] ? `土地 ${m2(r[H.l])}` : '', r[H.y] ? (ageOf(r) <= 0 ? '新成屋或預售' : `屋齡 ${ageOf(r)} 年`) : '', floors(r[H.f]) ? `共 ${floors(r[H.f])} 層` : '', r[H.r] ? r[H.r].replace(/^(\d+)-(\d+)-(\d+)$/, '$1 房 $2 廳 $3 衛') : '', r[H.w], r[H.n] > 1 ? `${r[H.n]} 戶合併買賣` : '', r[H.k] === 1 ? `含車位 ${wan(r[H.c])}元` : ''];
      return `<li><time>${day(r[X.d])}</time><div><b>${land ? esc(r[X.a]) : ext(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(area + r[X.a])}`, r[X.a])}</b><p class="sub fl"><span class="dt">${day(r[X.d])}</span>${facts.filter(Boolean).map((t) => `<span>${esc(t)}</span>`).join('')}</p>${reasons || extra.length ? `<p class="sub nt">${(reasons ?? []).map((t) => `<span class="tag warn">${esc(t)}</span>`).join('')}${extra.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</p>` : ''}</div><span class="num">${wan(r[X.p])}元${r[X.u] ? `<small>每坪 ${wan(r[X.u] * PING)}元</small>` : ''}</span></li>`;
    };
    const hv = halves(got.use, land).filter(([, s]) => s.mid), few = !sum.mid, half = (d) => `${Math.floor(d / 1e4)} ${d % 1e4 < 701 ? '上' : '下'}半年`, nowD = +today().replace(/-/g, '');
    const near2 = size && !whole ? summary(alike(got.use, size, land).map(val)) : null, roads = road || whole ? [] : topRoads(got.use, land);
    const topSkip = [...got.skip.reduce((m, [, w]) => (w.forEach((x) => m.set(x, (m.get(x) ?? 0) + 1)), m), new Map())].sort((a, b) => b[1] - a[1]);
    const pv = (r) => r[X.l && land ? X.l : X.b] / PING, sorted = st.sort === 'like' && !size ? got.use : { hi: () => [...got.use].sort((a, b) => val(b) - val(a)), lo: () => [...got.use].sort((a, b) => val(a) - val(b)), like: () => [...got.use].sort((a, b) => Math.abs(pv(a) - size) - Math.abs(pv(b) - size)) }[st.sort]?.() ?? got.use;
    box.innerHTML = `${road !== said ? `<p class="note">近 ${st.years} 年沒有「${esc(said)}」的成交，改列「${esc(road)}」整條路的。</p>` : ''}<div class="bare figures pick" data-n="${count.filter(Boolean).length}" role="group" aria-label="${land ? '土地分區' : '房屋型態'}">${NAMES.map((t, i) => (count[i] ? `<button data-t="${i}" aria-pressed="${i === type}"${land ? '' : ` title="${HOUSE_HINT[i]}"`}><span>${t === '道路與公共設施' ? '道路公設' : t}</span><b>${int(count[i])}</b></button>` : '')).join('')}</div>
      ${!near.use.length && !near.skip.length ? `<div><h2>沒有符合的成交紀錄</h2><p>${road ? `「${esc(road)}」在${esc(area)}近 ${st.years} 年沒有符合條件的成交。${idx.cities.some(([, l]) => l.some(([d]) => road.startsWith(d))) ? '好幾個縣市都有同名的區，請先選縣市和行政區。' : '可以改短路名、清空路名看全區，或把期間拉長。'}` : '把期間拉長，或把屋齡改成不限再看看。'}</p></div>` : `
      <div class="paper">${paperHead('成交行情報告')}<h1>${esc(cond)}</h1><p class="mute">資料來源：內政部實價登錄，${esc(idx.to)} 前完成登記的案件。這是別人的成交價，不是估價結果。</p></div>
      <div class="bare kpis">${tile('main', whole ? '總價中間值' : '每坪中間值', few ? '筆數太少' : `${wan(sum.mid)}<small>${u}</small>`, few ? `只有 ${sum.n} 筆可比，少於 ${MIN_DEALS} 筆不給數字` : '一半比這個高，一半比這個低')}
      ${tile('in', whole ? '常見總價' : '每坪常見範圍', few ? '—' : `${wanRange(sum.low, sum.high)}<small>${u}</small>`, few ? '' : '中間一半的成交落在這裡')}
      ${whole && per.mid ? tile('in', '每坪中間值', `${wan(per.mid)}<small>元</small>`, '總價除以建物坪數，已含土地價') : ''}
      ${tile(few ? 'no' : sum.n < 10 ? 'hm' : 'ok', '計入筆數', `${int(sum.n)}<small>筆</small>`, `${got.skip.length ? `另有 ${int(got.skip.length)} 筆不計入，${topSkip.length > 1 ? '最多是' : '原因是'}「${esc(topSkip[0][0])}」` : '沒有排除任何一筆'}${!few && sum.n < 10 ? '，筆數偏少' : ''}`)}
      ${road ? tile('in', whole ? '全區同類總價' : '全區同類每坪', ws.mid ? `${wan(ws.mid)}<small>${u}</small>` : '筆數太少', `${esc(st.dist)}共 ${int(ws.n)} 筆`) : ''}
      ${est ? tile('in', `${int(size)} 坪換算`, `${wanRange(Math.round(sum.low * size / 1e4) * 1e4, Math.round(sum.high * size / 1e4) * 1e4)}<small>元</small>`, `${near2?.n ? `坪數乘上常見範圍${land ? '' : '，不含車位'}；不是估價` : '沒有坪數相近的成交，這個數字參考價值低'}`) : ''}
      ${near2 ? tile('in', '坪數相近的每坪', near2.mid ? `${wan(near2.mid)}<small>元</small>` : '筆數太少', `${int(Math.round(size * 0.7))}～${int(Math.round(size * 1.3))} 坪共 ${int(near2.n)} 筆`) : ''}
      ${land && type === 3 && !few ? tile('in', '每分中間值', `${wan(sum.mid * FEN)}<small>元</small>`, '一分約 293.4 坪') : ''}</div>
      <div><div class="bar"><h2 class="cond">${cond.split('・').map((t) => `<span class="nw">${esc(t)}</span>`).join('・<wbr>')}</h2><span class="btns"><button class="plain" id="dx">下載 Excel</button><button class="plain" data-print>匯出 PDF</button></span></div>
      <p class="mute">${few ? '筆數太少，中間值沒有參考價值。' : ''}${size && whole ? '透天厝的價格主要看土地，不用坪數換算。' : ''}${land ? '土地的單價受臨路、地形和分區影響很大，只能當起點。' : '每坪價格用權狀面積算，車位有另列價格的已經扣掉。'}實價登錄約晚一到兩個月，最近的筆數會偏少。</p>
      ${few && (st.years < 3 || road) ? `<p class="btns">${st.years < 3 ? '<button class="plain" data-wide="y">改看近 3 年</button>' : ''}${road ? '<button class="plain" data-wide="r">改看全區</button>' : ''}</p>` : ''}
      <div class="duo">${hv.length > 1 && !whole ? `<table class="half"><thead><tr><th scope="col">成交時間</th><th scope="col" class="num">每坪中間值</th><th scope="col" class="num">筆數</th></tr></thead><tbody>${hv.map(([k, s]) => `<tr><td>${k}${k === half(from) && ![101, 701].includes(from % 1e4) ? `<span class="mute">（${day(from).slice(5)} 起）</span>` : k === half(nowD) ? '<span class="mute">（還在增加）</span>' : ''}</td><td class="num">${wan(s.mid)}元</td><td class="num">${int(s.n)}</td></tr>`).join('')}</tbody></table>` : ''}
      ${roads.length > 1 ? `<table class="half"><thead><tr><th scope="col">成交最多的${land ? '地段' : '路段'}</th><th scope="col" class="num">每坪中間值</th><th scope="col" class="num">筆數</th></tr></thead><tbody>${roads.map(([k, l]) => `<tr><td><a href="${esc(link(k))}">${esc(k)}</a></td><td class="num">${wan(summary(l.map(val)).mid)}元</td><td class="num">${int(l.length)}</td></tr>`).join('')}</tbody></table>` : ''}</div></div>
      <div><div class="bar"><h2>計入的成交（${int(got.use.length)}）</h2>${got.use.length > 1 ? `<label class="sort"><select id="so" aria-label="排序">${opt([['', '最新的在前'], ['hi', whole ? '總價高到低' : '每坪高到低'], ['lo', whole ? '總價低到高' : '每坪低到高'], ...(size ? [['like', '坪數最接近']] : [])], st.sort)}</select></label>` : ''}</div>${sorted.length ? '<div data-list="use"></div>' : '<p class="mute">沒有可以計入的成交。</p>'}</div>
      ${got.skip.length ? `<div><h2>不計入的成交（${int(got.skip.length)}）</h2><p class="mute">價格可能不是一般市價，或沒辦法換算成可比的單價。只有官方欄位或備註寫明的才排除，原因寫在每一筆下面。</p><p>${topSkip.map(([t, n]) => `<span class="nw">${esc(t)} ${int(n)} 筆</span>`).join('、')}</p><details><summary>看這 ${int(got.skip.length)} 筆</summary><div data-list="skip"></div></details></div>` : ''}
      <div><h2>怎麼對回原始資料</h2><p>到${ext('https://lvr.land.moi.gov.tw/', '內政部實價登錄查詢網')}，用同樣的行政區、路名和成交年月查，就能找到同一筆。原始檔在${ext('https://plvr.land.moi.gov.tw/DownloadOpenData', '實價登錄資料下載')}。</p><p>這裡查不到產權和抵押權，要用地號或建號申請${ext('https://ep.land.nat.gov.tw/', '地政電子謄本')}。</p></div>`}`;
    box.querySelectorAll('[data-t]').forEach((b) => { b.onclick = () => { st.type = +b.dataset.t; paint(); }; });
    if ($('so')) $('so').onchange = (e) => { st.sort = e.target.value; paint().then(() => $('so')?.focus({ preventScroll: true })); };
    box.querySelectorAll('[data-wide]').forEach((b) => { b.onclick = () => { if (b.dataset.wide === 'y') { st.years = 3; $('dy').value = 3; } else { st.road = ''; $('dr').value = ''; } paint(); }; });
    const L = { use: [sorted, (r) => li(r)], skip: [got.skip, ([r, w]) => li(r, w)] };
    const turnTo = (id, n, jump) => {
      const [l, draw] = L[id], last = Math.ceil(l.length / PER), el = box.querySelector(`[data-list=${id}]`); if (!el) return;
      const p = st.page[id] = Math.min(Math.max(1, n), last);
      el.innerHTML = `<ul class="rows deals">${l.slice((p - 1) * PER, p * PER).map(draw).join('')}</ul>${last > 1 ? `<nav class="pages" aria-label="${id === 'use' ? '計入的成交' : '不計入的成交'}分頁"><button class="plain" data-p="${p - 1}"${p === 1 ? ' disabled' : ''}>上一頁</button>${pageNums(p, last).map((x) => (x ? `<button class="plain" data-p="${x}" aria-label="第 ${x} 頁"${x === p ? ' aria-current="page"' : ''}>${x}</button>` : '<span>…</span>')).join('')}<button class="plain" data-p="${p + 1}"${p === last ? ' disabled' : ''}>下一頁</button></nav><p class="mute pageno">第 ${int((p - 1) * PER + 1)}～${int(Math.min(p * PER, l.length))} 筆，共 ${int(l.length)} 筆</p>` : ''}`;
      el.querySelectorAll('[data-p]').forEach((b) => { b.onclick = () => turnTo(id, +b.dataset.p, true); });
      if (id === 'use') { history.replaceState({ seen: 1 }, '', link(st.road, p)); here = location.hash; }
      if (jump) { const h = el.closest('#dres>div'); h.scrollIntoView(); el.querySelector('[aria-current]')?.focus({ preventScroll: true }); }
    };
    turnTo('use', st.page.use); turnTo('skip', st.page.skip);
    if ($('dx')) $('dx').onclick = () => {
      const all = [...got.use.map((r) => [r, null]), ...got.skip], bill = (w) => (w ? `不計入：${w.join('、')}` : '計入');
      const sheet = land ? [['成交日', '縣市區', '地段地號', '分區分類', '使用分區', '土地面積(坪)', '總價(元)', '單價(元/坪)', '土地筆數', '是否計入', '備註'], ...all.map(([r, w]) => [day(r[G.d]), area, r[G.a], LAND[r[G.t]], r[G.z], ping(r[G.l]), r[G.p], r[G.u] ? Math.round(r[G.u] * PING) : '', r[G.n], bill(w), noteTexts(r[G.m]).join('、')])]
        : [['成交日', '縣市區', '地址', '型態', '建物面積(坪)', '土地面積(坪)', '總價(元)', '單價(元/坪)', '屋齡(年)', '總樓層', '格局(房-廳-衛)', '用途', '車位價(元)', '戶數', '是否計入', '備註'], ...all.map(([r, w]) => [day(r[H.d]), area, r[H.a], HOUSE[r[H.t]], ping(r[H.b]), ping(r[H.l]), r[H.p], r[H.u] ? Math.round(r[H.u] * PING) : '', ageOf(r) ?? '', r[H.f], r[H.r], r[H.w], r[H.c] || '', r[H.n], bill(w), noteTexts(r[H.m]).join('、')])];
      saveXlsx(sheet, '成交行情', `成交行情-${area}${road}-${NAMES[type]}-${today()}`);
    };
    wirePrint();
  };
  $('df').onsubmit = (e) => { e.preventDefault(); $('dr').blur(); };
  $('dc').onchange = (e) => { Object.assign(st, { city: e.target.value, dist: '', road: '', type: -1 }); $('dr').value = ''; delete box.dataset.area; dists(); paint(); };
  $('dd').onchange = (e) => { Object.assign(st, { dist: e.target.value, road: '', type: -1 }); $('dr').value = ''; paint(); };
  $('dk').onchange = (e) => { Object.assign(st, { land: e.target.value === 'land', road: '', type: -1 }); $('dr').value = ''; paint(); };
  $('da').onchange = (e) => { st.age = +e.target.value; paint(); };
  $('dy').onchange = (e) => { st.years = +e.target.value; paint(); };
  let wait; const later = (fn) => { clearTimeout(wait); wait = setTimeout(fn, 300); };
  $('dr').oninput = (e) => {
    // 貼整串地址時，連縣市和行政區一起選好。
    const p = place(e.target.value, idx.cities, st.city === st.dist ? st.city : st.city + st.dist);
    st.road = p.road;
    later(() => { if (p.city && (p.city !== st.city || p.dist !== st.dist)) { Object.assign(st, { city: p.city, dist: p.dist, type: -1 }); $('dc').value = p.city; delete box.dataset.area; dists(); } return paint(); });
  };
  $('ds').oninput = (e) => { st.size = e.target.value; later(paint); };
  dists(); await paint();
}
/** 只在列印時出現的報告抬頭。 */
const paperHead = (kind) => `<div class="paper rep"><b>台灣公司公開紀錄</b><span>${kind}</span><time>${today()}</time></div>`;
/** 用瀏覽器的列印功能存成 PDF：文字可以選取，也不必另外下載中文字型。 */
const wirePrint = () => view.querySelectorAll('[data-print]').forEach((b) => { b.onclick = () => print(); });
function saveXlsx(rows, sheet, name) {
  const url = URL.createObjectURL(new Blob([xlsx(rows, sheet)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: `${name}.xlsx` });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function sources() {
  const eq = db.ann.filter((a) => a.kind === 'equip'), n = (s) => eq.filter((a) => a.status === s).length;
  const miss = db.meta.sources.filter((x) => !/ok|live/.test(x.status)).length;
  view.innerHTML = `<section class="head wrap"><h1>資料從哪裡來</h1><p>${db.meta.sources.length} 個來源${miss ? `，這次有 ${miss} 個沒有完整取得，排在最前面，其他都已取得` : '，這次全部取得'}。</p><p><a href="#/sources/score">健檢分數怎麼算</a></p></section><section class="body sheet"><div><h2>來源</h2><div class="scroll"><table class="stack plain"><thead><tr><th scope="col">資料</th><th scope="col">機關</th><th scope="col">狀態</th><th scope="col" class="num">筆數</th><th scope="col">限制</th></tr></thead><tbody>
    ${[...db.meta.sources].sort((a, b) => /ok|live/.test(a.status) - /ok|live/.test(b.status)).map((s) => `<tr${/ok|live/.test(s.status) ? ' class="fine"' : ''}>${td('資料', ext(s.page, s.name))}${td('機關', esc(s.agency))}${td('狀態', s.status === 'ok' ? `<span class="tag good">已取得</span> <span class="mute">${esc(/T/.test(s.fetchedAt ?? '') ? twTime(s.fetchedAt) : s.fetchedAt ?? '')}</span>` : s.status === 'live' ? '<span class="tag">即時連線</span>' : `<span class="tag ${s.status === 'partial' ? 'warn' : 'alert'}">${s.status === 'partial' ? '部分未更新' : '未取得'}</span><p class="sub">${(s.failed ?? []).map((x) => esc(`${x.part ? `${x.part}：` : ''}${x.error}${x.stale ? `，沿用 ${twDate(x.stale)} 的資料` : ''}`)).join('<br>')}</p>`)}${td('筆數', s.rows == null ? '' : int(s.rows), 'num')}${td('限制', esc(s.note))}</tr>`).join('')}</tbody></table></div></div>
    <div><h2 id="score">健檢分數怎麼算</h2>
    <p>滿分 100，從公開紀錄裡找到下列情況就扣分，最低 0 分。同一類只扣最重的一項，避免同一件事重複扣。</p>
    <p>勞動、環保、證券裁罰與重大職災屬於守法紀錄，和財務沒有直接關係，會列出但不扣分。勞工退休金滯納是該付的錢晚付，被追討借款或票據可能是付不出錢，所以會扣分。</p>
    <p>這些分數由本站設定，沒有用實際違約資料驗證過，因為違約不公開。部分項目用解散、停業與被追討欠款回頭驗證過，結果列在表格右邊：和全體差不多的情況就不扣分，差越多扣越多。沒取得的資料不扣分，所以每個分數都會標明用了幾類資料：${COVER.join('、')}（判決只用在未上市櫃公司，最後一類只有上市櫃公司才有）。負債比提醒線 ${LIMITS.debtRatio * 100}%、流動比率 ${LIMITS.currentRatio * 100}%、董監設質 ${LIMITS.pledge}%。</p>
    <div class="scroll"><table class="pts"><thead><tr><th scope="col">類別</th><th scope="col">情況</th><th scope="col" class="num">扣分</th><th scope="col" class="num">之後出事</th></tr></thead><tbody>${Object.entries(POINTS).filter(([k, x]) => x[1] || CHECKED[k]).map(([k, [g, n, t]]) => `<tr><td>${g}</td><td>${t}</td><td class="num">${n || '不扣'}</td><td class="num">${CHECKED[k] ? `${CHECKED[k][1]}%` : ''}</td></tr>`).join('')}</tbody></table></div><p class="sub">「之後出事」：2024 年有這種情況的公司，2025 年到 2026 年 12 月解散、停業，或又被追討借款或票據的比例。全體 75.9 萬家公司是 ${CHECKED.all[1]}%，和它差不多的就不扣分。空白的是沒辦法用過去的資料驗證，由本站訂。</p></div>
    <div><h2>分數準不準</h2>
    <p>用 2024 年底當時看得到的資料，替未上市櫃公司重算分數，再看到 2026 年 12 月有多少公司出事（解散、停業，或又被追討借款或票據）。分數越低，出事的越多。</p>
    <div class="scroll"><table class="pts"><thead><tr><th scope="col">當時的分數</th><th scope="col" class="num">家數</th><th scope="col" class="num">之後出事</th><th scope="col" class="num">換 2023 年再驗</th></tr></thead><tbody>${PROVEN.map(([, t, k, a, b]) => `<tr><td>${t}</td><td class="num">${int(k)}</td><td class="num">${a}%</td><td class="num">${b}%</td></tr>`).join('')}</tbody></table></div>
    <p class="sub">扣分標準是看 2024 年的資料訂的，所以另外用 2023 年驗一次，順序相同。兩年的比例不能直接相比，因為越早收掉的公司，現在的名單留下越少。「又被追討」可能是同一筆債的後續程序，低分公司的比例會因此偏高。</p>
    <p class="sub"><b>100 分不代表安全。</b>大部分公司都是 100 分，因為公開紀錄查不到事情。其中資本額 100 萬元以下的仍有約 19% 出事，超過 3,000 萬元的約 6%。</p></div>
    <div><h2>金額怎麼避免重複計算</h2>
    <p>有些公司公告的是一年內累計金額，直接加總會重複。目前 ${int(eq.length)} 則設備公告中，${int(n('superseded'))} 則確認重複、未計入合計；${int(n('review'))} 則證據不足，標為「待核對」但仍計入。</p>
    <p>只有這五種情況會排除，排除的公告仍會列出，並附上原因與全文：</p>
    <ul><li>後面有更正公告，而且買方、賣方、事實發生日都相同</li><li>滾動累計：起日相同、期間延長、金額累加</li><li>後一則原文寫明已含前次公告金額</li><li>後一則填報為同一事件，並列出前一則的公告日期</li><li>母、子公司就同一筆交易各自公告</li></ul>
    <p>累計期間涵蓋前一筆，不足以當成重複。依《公開發行公司取得或處分資產處理準則》，已公告的部分免再計入累計，所以前一筆多半是另一筆真的交易。</p>
    ${n('review') ? `</div><div><h2>待核對的公告</h2>${more(eq.filter((a) => a.status === 'review').reverse(), (r) => annRows(r, true))}` : ''}</div></section>`;
}

function route() {
  const [, page = '', arg = ''] = location.hash.split('/');
  let a = arg; try { a = decodeURIComponent(arg); } catch { /* 保留原字串 */ }
  return { page, arg: a };
}
const title = (t) => { document.title = t ? `${t}｜台灣公司公開紀錄` : '台灣公司公開紀錄'; };
const PAGES = new Set(['', 'home', 'c', 's', 'check', 'deal', 'calc', 'car', 'sources']);
let turn = 0;
async function render() {
  const mine = ++turn, alive = () => mine === turn; // 慢的查詢回來時若已換頁，就不要蓋掉新頁面
  const { page, arg } = route();
  const tab = ['check', 'deal', 'car', 'sources'].includes(page) ? page : 'home';
  document.querySelectorAll('nav a').forEach((a) => (a.dataset.tab === tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  const front = page === '' || page === 'home';
  document.body.dataset.page = front ? 'home' : 'in';
  // 手機瀏覽器的狀態列跟著頁面底色
  document.querySelector('meta[name=theme-color]').content = getComputedStyle(document.querySelector('header')).backgroundColor;
  try {
    if (!PAGES.has(page)) { history.replaceState({ seen: 1 }, '', '#/'); here = location.hash; } // 打錯的網址回到首頁，網址也一起改
    if (!db) await load();
    if (!alive()) return;
    title({ check: '名單健檢', deal: '成交行情', calc: '財報試算', car: '收車檢查', sources: '資料來源' }[page]);
    if (page === 'c') await company(arg, alive);
    else if (page === 's') await home(arg, alive);
    else if (page === 'check') await check();
    else if (page === 'deal') await deal(alive);
    else if (page === 'calc') await calc(arg, alive);
    else if (page === 'car') await car(alive);
    else if (page === 'sources') { sources(); if (arg === 'score') document.getElementById('score').scrollIntoView(); }
    else await home();
  } catch (e) {
    if (!alive()) return;
    view.innerHTML = `<section class="head wrap"><h1>資料載入失敗</h1><p>${esc(why(e))}</p><p><button id="again">再試一次</button></p>${/^(localhost|127\.)/.test(location.hostname) ? '<p>在自己的電腦上執行時，請先跑 <code>npm run fetch</code> 與 <code>npm run build</code>。</p>' : ''}</section>`;
    document.getElementById('again').onclick = render;
  }
}
// 列印時把收合的紀錄展開，存檔才完整；公告全文與查詢入口除外。
// 報告要先看公司概況，圖表也要重畫成紙張的寬度；印完再放回原位。
let unprint = null;
addEventListener('beforeprint', () => {
  view.querySelectorAll('details:not(.orig):not([open])').forEach((d) => { d.open = true; d.dataset.auto = ''; });
  const about = document.getElementById('h-about')?.closest('.sec'), co = view.querySelector('.co');
  if (unprint || !about || !co) return;
  const spot = document.createComment(''); about.before(spot); co.before(about); drawLife?.(900);
  unprint = () => { if (spot.isConnected) spot.replaceWith(about); drawLife?.(); unprint = null; };
});
addEventListener('afterprint', () => unprint?.());
addEventListener('afterprint', () => view.querySelectorAll('details[data-auto]').forEach((d) => { d.open = false; delete d.dataset.auto; }));
document.getElementById('theme').onclick = () => {
  const on = document.documentElement.dataset.theme !== 'dark';
  if (on) document.documentElement.dataset.theme = 'dark'; else delete document.documentElement.dataset.theme;
  try { localStorage.setItem('theme', on ? 'dark' : 'light'); } catch { /* 無痕模式 */ }
  document.querySelector('meta[name=theme-color]').content = getComputedStyle(document.querySelector('header')).backgroundColor;
};
document.querySelector('.skip').onclick = (e) => { e.preventDefault(); view.focus(); }; // 網址的 # 用來換頁，不能真的跳過去
// 按「/」直接跳到搜尋框
addEventListener('keydown', (e) => { if (e.key === '/' && !e.ctrlKey && !e.metaKey && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) { const q = view.querySelector('input[type=search],textarea'); if (q) { e.preventDefault(); q.focus(); } } });
// 按上一頁回到搜尋結果或名單時，回到原本的位置；點連結進新頁才從頂端開始。
const spots = new Map(), opened = new Map();
// 記得展開過哪幾段：同樣的標題用第幾個來分。
const folds = () => { const n = {}; return [...view.querySelectorAll('details')].map((d) => { const t = d.querySelector('summary')?.textContent ?? ''; n[t] = (n[t] ?? 0) + 1; return [`${t}#${n[t]}`, d]; }); };
view.addEventListener('toggle', (e) => { if (location.hash === here && !e.target.dataset.auto) opened.set(here, new Set(folds().filter(([, d]) => d.open).map(([k]) => k))); }, true);
let here = location.hash, back = false;
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
addEventListener('scroll', () => { if (location.hash === here) spots.set(here, scrollY); }, { passive: true });
addEventListener('popstate', () => { back = !!history.state?.seen; });
addEventListener('hashchange', async () => {
  const y = back ? spots.get(location.hash) ?? 0 : 0, was = back && opened.get(location.hash);
  here = location.hash; back = false; history.replaceState({ seen: 1 }, '');
  scrollTo(0, 0); await render();
  if (was && location.hash === here) for (const [k, d] of folds()) if (was.has(k)) d.open = true;
  if (y && location.hash === here) scrollTo(0, y); else view.focus({ preventScroll: true });
});
document.documentElement.dataset.up = ''; // 告訴 boot.js 程式已經跑起來
history.replaceState({ seen: 1 }, '', location.search ? location.pathname + location.hash : undefined);
render();
