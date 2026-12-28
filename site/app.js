import { isoDate, validBan, twDate, twTime } from './lib/normalize.js';
import { createResolver, nameBucket, matchNames, shardOf, banIn, groupBy, findBuyers, parseList, monthsAgo, csvCell } from './lib/search.js';
import { totals } from './lib/announce.js';
import { riskSignals, taxInfo, taxText, ratios, MANUAL_CHECKS, LIMITS } from './lib/risk.js';
import { reconcile } from './lib/reconcile.js';
import { fetchTenders } from './lib/tenders.js';

const view = document.getElementById('view');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const href = (u) => (/^https?:\/\//.test(u ?? '') ? esc(u) : '#');
const ext = (u, t) => (/^https?:\/\//.test(u ?? '') ? `<a href="${href(u)}" target="_blank" rel="noopener">${esc(t)}</a>` : '');
const today = () => twDate();
const newest = (a, b) => (b.date + b.time).localeCompare(a.date + a.time);
const int = (n) => Number(n).toLocaleString('en-US');
const CUR = { TWD: '新台幣', USD: '美元', JPY: '日圓', CNY: '人民幣', EUR: '歐元', MYR: '馬幣', VND: '越南盾', THB: '泰銖', SGD: '新加坡幣', KRW: '韓元', INR: '印度盧比', MXN: '墨西哥披索' };
const money = (v, c = 'TWD') => {
  if (v == null) return '金額未載明';
  const n = v >= 1e12 ? `${+(v / 1e12).toFixed(2)} 兆` : v >= 1e8 ? `${+(v / 1e8).toFixed(2)} 億` : v >= 1e4 ? `${int(+(v / 1e4).toFixed(1))} 萬` : int(v);
  return c === 'TWD' ? `${n}元` : `${CUR[c] ?? c} ${n}`;
};
const sumText = (list) => {
  const t = totals(list), k = Object.keys(t).filter((x) => x !== '?');
  return k.length ? k.map((c) => money(t[c].sum, c)).join('、') : (t['?'] ? '金額未載明' : '0');
};

const get = async (p) => { const r = await fetch(`data/${p}`); if (!r.ok) throw new Error(`${p}：HTTP ${r.status}`); return r.json(); };
let db;
async function load() {
  const obj = (co) => co.rows.map((r) => Object.fromEntries(co.cols.map((c, i) => [c, r[i]])));
  const [meta, listed, ann] = await Promise.all([get('meta.json'), get('listed.json').then(obj), get('announcements.json')]);
  const annByCode = groupBy(ann, (a) => a.code);
  const annById = new Map(ann.map((a) => [a.id, a]));
  db = { meta, ann, annByCode, annById, obj, listed, byCode: new Map(listed.map((c) => [c.code, c])), byId: new Map(listed.map((c) => [c.id, c])), resolve: createResolver(listed) };
  const old = Date.now() - Date.parse(meta.builtAt) > 36 * 3600e3;
  document.getElementById('stamp').innerHTML = `資料更新：${twTime(meta.builtAt)}。${esc(annSpan())}${old ? ' <b class="bad">已超過一天半沒有更新，請留意時效。</b>' : ''}`;
}
/** 十多萬家未上市櫃公司的清單約 4 MB，只有用名稱查或整批比對時才下載。 */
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
const taxOf = async (ban) => (/^\d{8}$/.test(ban) ? taxInfo((await lazy(`tax/${+ban.slice(-3)}.json`))[ban]) : null);
const recOf = async (id) => (await lazy(`shard/${shardOf(id)}.json`))[id] ?? {};
const fromTax = (ban, name, status) => db.byId.get(ban) ?? { id: ban, ban, name, short: '', code: '', market: '', industry: '', factories: 0, penalties: 0, fines: 0, alerts: status ? 1 : 0, watches: 0, late: 0, sameName: 1, tax: status ?? null };
/** 用 id 找公司：依序看已載入的清單、明細檔、稅籍檔，不必下載整份清單。 */
async function byId(id) {
  if (db.byId.has(id)) return db.byId.get(id);
  const [rec, tax] = await Promise.all([recOf(id), taxOf(id).catch(() => null)]);
  if (!rec.name && !tax) return null;
  return { ...fromTax(id, rec.name ?? tax.name, tax?.status), ban: /^\d{8}$/.test(id) ? id : '', sameName: rec.sameName ?? 1 };
}
/** 上市櫃代號與統編直接查；名稱才載入完整清單，沒有確定答案時再查稅籍。 */
async function find(q, limit = 12) {
  let r = db.resolve(q, limit);
  if (['ban', 'code'].includes(r.how)) return r;
  const ban = banIn(q);
  if (ban) { const c = await byId(ban); if (c) return { how: 'ban', hits: [c] }; }
  if (!db.full) { await full(); r = db.resolve(q, limit); }
  if (r.how === 'name' || (r.how === 'short' && r.hits[0].code)) return r;
  const m = matchNames(await lazy(`names/${nameBucket(q)}.json`), q);
  if (m.how === 'none') return r;
  if (r.how === 'partial' && m.how !== 'partial') r.hits = [];
  const all = new Map([...r.hits, ...m.rows.map(([b, n, s]) => fromTax(b, n, s))].map((c) => [c.id, c]));
  const hits = [...all.values()];
  const more = (m.more ?? []).map(([b, n, s]) => fromTax(b, n, s)).filter((c) => !all.has(c.id));
  return { more, how: m.how === 'partial' && r.how === 'short' ? 'short' : m.how, hits: r.how === 'short' && m.how === 'partial' ? r.hits : hits.slice(0, limit), total: r.how === 'short' && m.how === 'partial' ? r.hits.length : hits.length };
}
const gcisUrl = (ban) => `https://data.gcis.nat.gov.tw/od/data/api/5F64D864-61CB-4D0D-8AD9-492047CC1EA6?$format=json&$filter=Business_Accounting_NO%20eq%20${ban}&$skip=0&$top=1`;
const annOf = (c) => (c.code ? db.annByCode.get(c.code) ?? [] : []);
const year = () => monthsAgo(today(), 12);
const span = () => (db.meta.annFrom && db.meta.annFrom <= year() ? '近 12 個月' : `${db.meta.annFrom ?? '今天'} 起`);
const link = (c) => `#/c/${encodeURIComponent(c.id)}`;
const src = (id) => db.meta.sources.find((s) => s.id === id);
const okSrc = (...ids) => ids.every((id) => ['ok', 'partial'].includes(src(id)?.status));
const missing = (...ids) => ids.map(src).filter((s) => s && s.status !== 'ok');
const gap = (...ids) => missing(...ids).map((s) => `<p class="note">「${esc(s.name)}」${s.status === 'partial' ? '有部分檔案這次沒有更新' : '這次沒有取得資料'}，這裡的空白不代表沒有紀錄。${ext(s.page, '到原網站查')}</p>`).join('');

function searchForm(q = '') {
  return `<form id="search"><input id="q" type="search" name="q" value="${esc(q)}" placeholder="公司名、統編或股票代號" aria-label="公司名、統編或股票代號" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search"><button>查詢</button><p id="serr" role="alert" hidden></p></form>`;
}
function bindSearch() {
  // 開始打字就先準備名稱清單，按下查詢時多半已經好了。
  document.getElementById('q').oninput = (e) => { if (/[^\d０-９\s]/.test(e.target.value)) full().catch(() => {}); };
  document.getElementById('search').onsubmit = async (e) => {
    e.preventDefault();
    const q = new FormData(e.target).get('q').trim();
    if (!q) return;
    const b = e.target.querySelector('button'); b.disabled = true; b.textContent = '查詢中…';
    let r;
    const err = document.getElementById('serr'); err.hidden = true;
    try { r = await find(q); } catch { b.disabled = false; b.textContent = '重試'; err.textContent = '資料下載失敗，請檢查網路後再試一次。'; err.hidden = false; return; }
    if (!e.target.isConnected) return; // 等待期間已經換頁
    b.disabled = false; b.textContent = '查詢';
    location.hash = r.hits.length === 1 && r.how !== 'partial' ? link(r.hits[0]) : `#/s/${encodeURIComponent(q)}`;
  };
}

const certain = (r) => r.hits.length === 1 && r.how !== 'partial';
const statusTag = (n) => (n ? ` <span class="tag alert">稅籍${['', '列停業名單', '非營業中'][n]}</span>` : '');
async function home(q, alive = () => true) {
  const recent = db.ann.filter((a) => a.kind === 'equip' && a.status !== 'superseded').sort(newest).slice(0, 8);
  let body;
  if (q) {
    const r = await find(q, 50);
    if (!alive()) return;
    if (certain(r)) return location.replace(link(r.hits[0])); // 分享的查詢網址只對到一家時直接打開
    title(q);
    const li = (c) => `<li><span class="mute">${esc(c.code || '未上市櫃')}</span><div><a href="${link(c)}">${esc(c.name)}</a>${statusTag(c.tax)}<p class="sub">${c.ban ? `統編 ${esc(c.ban)}` : '來源未附統編'}</p></div><span class="mute">工廠 ${int(c.factories)}　裁罰 ${int(c.penalties)}</span></li>`;
    body = r.hits.length
      ? `<h2>${r.how === 'partial' ? `名稱與「${esc(q)}」相近的公司${r.total > r.hits.length ? `（共 ${int(r.total)} 家，先列 ${r.hits.length} 家）` : ''}` : `「${esc(q)}」對到 ${int(r.total ?? r.hits.length)} 家，請選一家${r.total > r.hits.length ? `（先列 ${r.hits.length} 家）` : ''}`}</h2>
        <ul class="rows">${r.hits.map(li).join('')}</ul>${r.more?.length ? `<h2>名稱開頭相同的其他公司（${r.more.length > 50 ? `共 ${int(r.more.length)} 家，先列 50 家` : `${r.more.length} 家`}）</h2><ul class="rows">${r.more.slice(0, 50).map(li).join('')}</ul>` : ''}`
      : `<h2>找不到「${esc(q)}」</h2>${/^\d{8}$/.test(banIn(q)) && !validBan(banIn(q)) ? '<p class="note">這組統編的檢查碼不對，可能打錯了一個數字。</p>' : ''}<p>這裡收錄上市櫃與興櫃公司、有工廠登記或裁罰的公司，以及財政部稅籍資料裡的公司。獨資與合夥商號不在內。可以改用統編或名稱開頭的字查，或到 ${ext('https://findbiz.nat.gov.tw/', '經濟部商工登記公示資料')}確認正式名稱。</p>`;
  } else {
    body = `<h2>最近的設備採購公告</h2>${gap('mops')}${shortSpan()}${annRows(recent, true) || '<p>目前沒有資料。</p>'}<p><a href="#/buyers">依設備名稱找買方</a></p>`;
  }
  view.innerHTML = `<section class="hero wrap"><h1>一家公司的公開紀錄，一頁看完</h1><p>設備採購、工廠登記、裁罰、政府標案，以及貸款審查會看的財務與信用訊號。每一筆都附來源。</p>${searchForm(q)}</section><section class="wrap">${body}</section>`;
  bindSearch();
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
      ${a.basis === 'vendor' ? `<p class="sub"><span class="tag warn">依賣方推測</span>原文沒寫設備種類，賣方是「${esc(a.matched)}」</p>` : ''}${state}
      ${a.quote ? `<p class="sub">金額依據：「${esc(a.quote)}」</p>` : ''}
      <details class="orig"><summary>公告全文</summary><pre>${esc(a.body)}</pre><p class="sub">發言時間 ${esc(a.date)} ${esc(a.time)}，公司代號 ${esc(a.code)}。${ext('https://mops.twse.com.tw/mops/#/web/t05st01', '到公開資訊觀測站核對')}</p></details></div>
      <span class="num">${a.kind === 'equip' ? money(a.amount, a.currency) : ''}</span></li>`;
  }).join('')}</ul>`;
}
const more = (rows, render, n = 20) => (rows.length <= n ? render(rows) : `${render(rows.slice(0, n))}<details><summary>再看 ${int(rows.length - n)} 筆</summary>${render(rows.slice(n))}</details>`);

async function company(id, alive) {
  let tax = null;
  try { tax = await taxOf(id); } catch { /* 稅籍檔沒載到時，其他資料照常顯示 */ }
  const c = await byId(id);
  if (!alive()) return;
  if (!c) return home(id.replace(/^n:/, ''), alive);
  title(c.name);
  view.innerHTML = `<section class="hero wrap"><h1>${esc(c.name)}</h1></section><p class="wrap">載入中…</p>`;
  const rec = await recOf(c.id);
  if (!alive()) return;
  const factories = rec.factories ?? [], penalties = rec.penalties ?? [], ann = [...annOf(c)].sort(newest);
  const eq = ann.filter((a) => a.kind === 'equip'), exp = ann.filter((a) => a.kind === 'plant' || a.kind === 'capex');
  const eqYear = eq.filter((a) => a.date >= year()), penYear = penalties.filter((p) => p.date >= year()).length;
  const fine = penalties.reduce((s, p) => s + (p.fine ?? 0), 0);
  const sig = riskSignals({ ...rec, tax, penalties, announcements: ann, today: today() });
  const f = rec.finance, rt = ratios(f), p1 = (x) => (x == null ? '—' : `${(x * 100).toFixed(1)}%`), k = (x) => (x == null ? '—' : x < 0 ? `-${money(-x * 1000)}` : money(x * 1000));
  const g = rec.registry;
  const risk = `<h2 id="h-risk">貸款風險檢視</h2>
    <p class="mute">只整理公開紀錄，不評分，也不代表能否放款。提醒線由本站設定：負債比 ${LIMITS.debtRatio * 100}%、流動比率 ${LIMITS.currentRatio * 100}%、董監設質 ${LIMITS.pledge}%；一年內在 ${LIMITS.lateBatches} 批以上勞退滯納公布中列名（約每兩個月一批）列為警示。</p>
    ${c.code ? gap('finance', 'pledge', 'trading', 'control', 'gcis') : ''}${gap('tax', 'registry')}
    ${sig.length ? `<ul class="rows">${sig.map((s) => `<li><time>${esc(s.date)}</time><div><span class="tag ${s.level === 'alert' ? 'alert' : 'warn'}">${s.level === 'alert' ? '警示' : '留意'}</span><b>${esc(s.title)}</b><p class="sub">${esc(s.detail)}</p><p class="sub">來源：${ext(src(s.src)?.page, src(s.src)?.name)}</p></div><span></span></li>`).join('')}</ul>` : `<p>已取得的來源裡沒有觸及提醒線的項目。${c.code ? '' : '未上市櫃公司沒有公開財報，請向借款人索取財報與公司登記表。'}</p>`}
    ${f ? `<h3 class="gapt">${f.year} 年第 ${f.quarter} 季財務摘要（累計）</h3><div class="figures small">${[['營業收入', k(f.revenue)], ['本期淨利', k(f.net)], ['負債比', p1(rt.debt)], ['流動比率', p1(rt.current)], ['淨值／股本', p1(rt.equityToCapital)], ['淨利率', p1(rt.margin)]].map(([a, b]) => `<div><span>${a}</span><b>${b}</b></div>`).join('')}</div>` : c.code ? '<p class="mute">沒有這家公司的一般業財報（金融、保險、證券業與興櫃公司未納入）。</p>' : ''}
    ${tax ? `<h3 class="gapt">稅籍登記</h3><p>${esc(taxText(tax))}。${esc(tax.org)}，${tax.since ? `${esc(tax.since)} 設立，` : ''}登記資本額 ${tax.capital ? money(tax.capital) : '未載明'}。${tax.industry ? `${esc(tax.industry)}。` : ''}<br>${esc(tax.address)}</p>${tax.parent ? `<p>這是分支機構，總機構統編 <a href="#/c/${esc(tax.parent)}">${esc(tax.parent)}</a>。裁罰與公告多半記在總機構名下。</p>` : ''}<p class="sub">來源：${ext(src('tax')?.page, src('tax')?.name)}</p>` : ''}
    ${g?.status ? `<h3 class="gapt">公司登記</h3><p>${esc(g.status)}。${g.chair ? `代表人 ${esc(g.chair)}，` : ''}實收資本額 ${g.paid ? money(g.paid) : '未載明'}，最近核准變更 ${esc(isoDate(g.changed) || '未載明')}。</p><p class="sub">來源：${ext(src('gcis')?.page, src('gcis')?.name)}，查詢日 ${esc(g.at)}</p>` : c.ban ? `<p>公司登記現況、負責人與停業復業註記沒有收進本站：${ext(gcisUrl(c.ban), '看經濟部這家公司的即時登記資料')}（原始格式，Case_Status_Desc 是停復業狀態）。</p>` : ''}
    <details class="manual" ${sig.length ? '' : 'open'}><summary>還要自己查的 ${MANUAL_CHECKS.length} 項</summary><ul class="rows">${MANUAL_CHECKS.map((m) => `<li><span></span><div>${ext(m.url, m.name)}<p class="sub">${esc(m.why)}</p></div><span></span></li>`).join('')}</ul></details>`;
  const draw = (tenders, err) => {
    const issues = reconcile({ ...c, tax, registry: rec.registry, filing: rec.filing, factories, penalties, announcements: ann, tenders });
    document.getElementById('issues').innerHTML = issues.length
      ? issues.map((i) => `<div class="issue"><h3>${esc(i.title)}</h3><div><span class="mute">各來源怎麼寫</span><ul>${i.evidence.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div><div><span class="mute">常見原因</span><ul>${i.causes.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div></div>`).join('')
      : '<p>已取得的來源之間沒有發現對不上的地方。</p>';
    const t = document.getElementById('tenders'), n = document.getElementById('tn');
    if (err) { n.textContent = '—'; t.innerHTML = `<p class="note">標案資料暫時連不上（${esc(err)}）。${ext('https://openfunltd.github.io/pcc-viewer/', '改到標案瀏覽網站查')}</p><p><button class="plain" id="tretry">重新查詢標案</button></p>`; document.getElementById('tretry').onclick = ask; return; }
    if (!tenders) return;
    n.textContent = `${int(tenders.total)}`;
    t.innerHTML = tenders.length ? `<p class="mute">共 ${int(tenders.total)} 筆相關公告${tenders.total > tenders.length ? `，先列最近 ${tenders.length} 筆` : ''}。含招標、決標與更正公告。</p>` + more(tenders, (r) => `<ul class="rows">${r.map((x) => `<li><time>${esc(x.date)}</time><div>${ext(x.url, x.title) || esc(x.title)}<p class="sub">${esc(x.unit)}　${esc(x.type)}</p></div><span class="mute">${esc(x.role)}</span></li>`).join('')}</ul>`, 15) : '<p>查無標案紀錄。</p>';
  };
  view.innerHTML = `<section class="hero wrap"><h1>${esc(c.name)}</h1><p>${[c.code && `${esc(c.market)} ${esc(c.code)}`, c.ban ? `統編 ${esc(c.ban)}` : '來源未附統編', esc(c.industry)].filter(Boolean).join('　')}</p>${searchForm()}</section>
  <section class="wrap">
    <div class="tools"><nav aria-label="本頁段落">${[['h-risk', '貸款風險'], ['h-check', '來源核對'], ['h-eq', '設備採購'], ['h-fac', '工廠'], ['h-pen', '裁罰'], ['h-ten', '標案']].map(([i, t]) => `<button class="link" data-to="${i}">${t}</button>`).join('')}</nav><span>${c.ban ? '<button class="link" id="copy">複製統編</button>' : ''}<button class="link" id="print">列印或存成 PDF</button></span></div>
    <div class="figures">
      <div><span>設備採購（${span()}）</span><b>${c.code && eq.length ? sumText(eqYear) : '—'}</b><span>${c.code ? (eq.length ? `${eqYear.filter((a) => a.status !== 'superseded').length} 則公告` : '尚未收到公告') : '未上市櫃，沒有公告義務'}</span></div>
      <div><span>生產中工廠</span><b>${okSrc('factory') ? int(factories.length) : '—'}</b></div>
      <div><span>裁罰紀錄</span><b>${okSrc('labor') || okSrc('moenv') ? int(penalties.length) : '—'}</b><span>${penalties.length ? `近 12 個月 ${int(penYear)} 筆` : ''}${fine ? `，罰鍰合計 ${money(fine)}` : ''}</span></div>
      <div><span>政府標案公告</span><b id="tn">…</b></div>
    </div>
    ${risk}
    <h2 id="h-check">來源核對</h2><div id="issues"></div>
    <h2 id="h-eq">設備採購公告</h2>${gap('mops')}${c.code ? shortSpan() : ''}${eq.length ? more(eq, (r) => annRows(r)) : `<p>${c.code ? '收集期間內沒有設備採購公告。未達公告門檻的採購不會出現在這裡。' : '只有上市、上櫃與興櫃公司需要發布重大訊息。'}</p>`}
    ${exp.length ? `<h2>擴產與建廠公告</h2>${more(exp, (r) => annRows(r))}` : ''}
    <h2 id="h-fac">工廠登記</h2>${gap('factory')}${factories.length ? more(factories, (r) => `<ul class="rows">${r.map((f) => `<li><time>${esc(f.date || '')}</time><div>${esc(f.name)}<p class="sub">${esc(f.address)}</p><p class="sub">${[f.no && `登記編號 ${esc(f.no)}`, esc(f.products || f.industry)].filter(Boolean).join('　')}</p></div><span></span></li>`).join('')}</ul>`) : okSrc('factory') ? '<p>名錄裡沒有這個統編的生產中工廠。</p>' : ''}
    <h2 id="h-pen">裁罰紀錄</h2>${gap('labor', 'moenv', 'sfb')}${penalties.length ? more(penalties, (r) => `<ul class="rows">${r.map((p) => `<li><time>${esc(p.date)}</time><div>${esc(p.fact || p.law)}<p class="sub">${esc(p.law)}</p><p class="sub">${esc(p.agency)}${p.no ? `　${esc(p.no)}` : ''}　處分對象：${esc(p.name)}${p.match === 'name' ? '<span class="tag">僅以名稱比對</span>' : ''}</p><p class="sub">${ext(src(p.src)?.page, src(p.src)?.name)}</p></div><span class="num bad">${p.fine ? money(p.fine) : ''}</span></li>`).join('')}</ul>`) : '<p>已取得的來源裡沒有裁罰紀錄。</p>'}
    ${rec.late ? `<h2>勞工退休金滯納紀錄</h2><p class="mute">共 ${rec.late.length} 筆，以公司名稱比對。這是遲繳加徵的滯納金，不計入裁罰。</p>${more(rec.late, (r) => `<ul class="rows">${r.map(([d, n]) => `<li><time>${esc(d)}</time><div>未按時繳納勞工退休金</div><span class="num">${n ? `${int(n)}元` : ''}</span></li>`).join('')}</ul>`, 6)}` : ''}
    <h2 id="h-ten">政府標案</h2><div id="tenders"><p class="mute">查詢中…</p></div>
  </section>`;
  bindSearch();
  view.querySelectorAll('[data-to]').forEach((b) => { b.onclick = () => { const h = document.getElementById(b.dataset.to); h.tabIndex = -1; h.scrollIntoView(); h.focus({ preventScroll: true }); }; });
  document.getElementById('print').onclick = () => print();
  const cp = document.getElementById('copy');
  if (cp) cp.onclick = async () => { try { await navigator.clipboard.writeText(c.ban); cp.textContent = '已複製'; } catch { cp.textContent = `統編 ${c.ban}`; } setTimeout(() => { cp.textContent = '複製統編'; }, 2000); };
  function ask() {
    document.getElementById('tenders').innerHTML = '<p class="mute">查詢中…</p>'; document.getElementById('tn').textContent = '…';
    fetchTenders(c).then((t) => alive() && draw(t), (e) => alive() && draw(null, e.message));
  }
  draw(null);
  ask();
}

function buyers(q = '') {
  view.innerHTML = `<section class="hero wrap"><h1>誰買了這種設備</h1><p>搜尋近 12 個月上市櫃公司的設備採購公告。</p>
    <form id="bf"><input id="bq" type="search" value="${esc(q)}" placeholder="例如：測試機" aria-label="設備名稱"><button>找買方</button><label class="check"><input id="bv" type="checkbox" checked>原文沒寫種類時，依賣方推測</label></form>
    <div class="chips">${['測試機', '曝光機', '檢測設備', '機器設備'].map((x) => `<a href="#/buyers/${encodeURIComponent(x)}">${x}</a>`).join('')}</div></section><section class="wrap" id="br"></section>`;
  const run = () => {
    const box = document.getElementById('br');
    if (!q) { box.innerHTML = `${gap('mops')}${shortSpan()}<h2>輸入設備名稱開始</h2><p>很多公告只寫「機器設備」，不寫種類。搜尋測試機、曝光機這類設備時，會另外依專門賣方推測，並標示出來。</p>`; return; }
    const r = findBuyers(db.ann, q, { since: year(), vendors: document.getElementById('bv').checked });
    const by = [...groupBy(r, (a) => a.code).values()];
    const all = db.ann.filter((a) => a.kind === 'equip' && a.date >= year());
    box.innerHTML = `${gap('mops')}${shortSpan()}<h2>${r.length ? `${by.length} 家公司，${r.length} 則公告` : `收集到的公告裡沒有提到「${esc(q)}」`}</h2>
      <p class="mute">範圍：${int(all.length)} 則設備公告。</p>
      ${by.sort((a, b) => (totals(b).TWD?.sum ?? 0) - (totals(a).TWD?.sum ?? 0)).map((l) => `<h2>${esc(l[0].company)}（${esc(l[0].code)}）　${sumText(l)}</h2>${annRows(l, true)}`).join('')}`;
  };
  document.getElementById('bf').onsubmit = (e) => { e.preventDefault(); location.hash = `#/buyers/${encodeURIComponent(document.getElementById('bq').value.trim())}`; };
  document.getElementById('bv').onchange = run;
  run();
}

const pool = async (items, n, fn) => { const out = []; let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } })); return out; };
const MAX_LIST = 1000;
let listText = '';
function check() {
  view.innerHTML = `<section class="hero wrap"><h1>整批比對公司名單</h1><p>一行一家，公司名、統編、股票代號都可以混著貼。名單只在你的瀏覽器裡比對，不會上傳。</p>
    <form id="cf"><textarea id="ct" aria-label="公司名單" spellcheck="false" placeholder="台積電&#10;2317&#10;82872427">${esc(listText)}</textarea><button>開始比對</button></form></section><section class="wrap" id="cr" aria-live="polite"></section>`;
  const run = async (tick) => {
    const box = () => document.getElementById('cr'), list = parseList(listText), cut = list.length - MAX_LIST;
    if (!list.length) { box().innerHTML = '<p class="note">請先貼上公司名單。</p>'; return; }
    await full();
    let n = 0;
    const rows = await pool(list.slice(0, MAX_LIST), 8, async (input) => {
      const r = await find(input);
      tick(++n, Math.min(list.length, MAX_LIST));
      // 只有唯一且確定的比對才帶入資料；其他情況請使用者自己選。
      const c = certain(r) ? r.hits[0] : null;
      if (!c) return { input, hits: r.hits };
      const a = annOf(c).filter((x) => x.date >= year() && x.status !== 'superseded');
      return { input, c, eq: a.filter((x) => x.kind === 'equip'), exp: a.filter((x) => x.kind === 'plant' || x.kind === 'capex') };
    });
    if (!box()) return; // 比對期間已經換頁
    const ok = rows.filter((r) => r.c);
    const amount = (r) => (r.c.code ? (r.eq.length ? sumText(r.eq) : '未收到公告') : '未上市櫃');
    box().innerHTML = `${cut > 0 ? `<p class="note">一次最多比對 ${int(MAX_LIST)} 家，後面 ${int(cut)} 家沒有比對，請分批貼上。</p>` : ''}<div class="figures"><div><span>名單</span><b>${rows.length}</b></div><div><span>有擴產訊號</span><b>${ok.filter((r) => r.eq.length + r.exp.length).length}</b></div><div><span>有貸款風險警示</span><b>${ok.filter((r) => r.c.alerts).length}</b></div><div><span>有裁罰紀錄</span><b>${ok.filter((r) => r.c.penalties).length}</b></div><div><span>查無或需要你確認</span><b>${rows.length - ok.length}</b></div></div>
      ${gap('mops', 'tax', 'factory', 'labor', 'moenv', 'sfb')}${shortSpan()}<p><button class="plain" id="csv">下載 CSV</button></p>
      <div class="scroll"><table class="stack"><thead><tr><th scope="col">輸入</th><th scope="col">對到的公司</th><th scope="col" class="num">設備採購（${span()}）</th><th scope="col" class="num">擴產公告</th><th scope="col" class="num">工廠</th><th scope="col" class="num">裁罰</th><th scope="col" class="num">罰鍰合計</th><th scope="col" class="num">風險警示／留意</th></tr></thead><tbody>
      ${rows.map((r) => (r.c ? `<tr><td data-l="輸入">${esc(r.input)}</td><td data-l="對到的公司"><a href="${link(r.c)}">${esc(r.c.name)}</a>${statusTag(r.c.tax)}</td><td class="num" data-l="設備採購">${amount(r)}</td><td class="num" data-l="擴產公告">${r.exp.length}</td><td class="num" data-l="工廠">${r.c.factories}</td><td class="num" data-l="裁罰">${r.c.penalties}</td><td class="num" data-l="罰鍰合計">${r.c.fines ? money(r.c.fines) : ''}</td><td class="num ${r.c.alerts ? 'bad' : ''}" data-l="警示／留意">${r.c.alerts}／${r.c.watches}</td></tr>`
    : `<tr><td data-l="輸入">${esc(r.input)}</td><td data-l="對到的公司" colspan="7">${r.hits.length ? `可能是：${r.hits.slice(0, 5).map((c) => `<a href="${link(c)}">${esc(c.name)}（${esc(c.code || c.ban || '未附統編')}）</a>`).join('、')}` : '<span class="bad">查無此公司</span>'}</td></tr>`)).join('')}</tbody></table></div>`;
    document.getElementById('csv').onclick = () => {
      const head = ['輸入', '公司名稱', '統一編號', '股票代號', '稅籍狀態', `設備採購（${span()}）`, '設備公告數', '擴產公告數', '工廠數', '裁罰數', '罰鍰合計(元)', '風險警示', '風險留意', '勞退滯納筆數', '備註'];
      const out = rows.map((r) => (r.c ? [r.input, r.c.name, r.c.ban, r.c.code, ['營業中', '停業名單', '非營業中'][r.c.tax] ?? '查無', amount(r), r.eq.length, r.exp.length, r.c.factories, r.c.penalties, r.c.fines, r.c.alerts, r.c.watches, r.c.late, r.eq.some((x) => x.status === 'review') ? '金額含待核對公告' : '']
        : [r.input, ...Array(13).fill(''), r.hits.length ? '有多個可能，未比對' : '查無此公司']));
      const url = URL.createObjectURL(new Blob(['\ufeff' + [head, ...out].map((l) => l.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv' }));
      Object.assign(document.createElement('a'), { href: url, download: `名單健檢-${today()}.csv` }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
  };
  document.getElementById('cf').onsubmit = (e) => { e.preventDefault(); listText = document.getElementById('ct').value; go(); };
  const go = async () => { const b = document.querySelector('#cf button'); b.disabled = true; b.textContent = '比對中…'; try { await run((n, all) => { if (n % 20 === 0) b.textContent = `比對中 ${n}／${all}`; }); } catch (e) { const x = document.getElementById('cr'); if (x) x.innerHTML = `<p class="note">比對沒有完成（${esc(e.message)}），請再試一次。</p>`; } b.disabled = false; b.textContent = '開始比對'; };
  if (listText) go();
}

function sources() {
  const eq = db.ann.filter((a) => a.kind === 'equip'), n = (s) => eq.filter((a) => a.status === s).length;
  view.innerHTML = `<section class="hero wrap"><h1>資料從哪裡來</h1><p>每個來源的取得時間、筆數與已知限制。</p></section><section class="wrap">
    <h2>來源</h2><div class="scroll"><table class="stack"><thead><tr><th scope="col">資料</th><th scope="col">機關</th><th scope="col">狀態</th><th scope="col" class="num">筆數</th><th scope="col">限制</th></tr></thead><tbody>
    ${db.meta.sources.map((s) => `<tr><td data-l="資料">${ext(s.page, s.name)}</td><td data-l="機關">${esc(s.agency)}</td><td data-l="狀態">${s.status === 'ok' ? `已取得 ${esc(/T/.test(s.fetchedAt ?? '') ? twTime(s.fetchedAt) : s.fetchedAt ?? '')}` : s.status === 'live' ? '查詢時即時連線' : `<span class="bad">${s.status === 'partial' ? '部分未更新' : '未取得'}</span><br><span class="mute">${(s.failed ?? []).map((x) => esc(`${x.part ? `${x.part}：` : ''}${x.error}${x.stale ? `，沿用 ${twDate(x.stale)} 的資料` : ''}`)).join('<br>')}</span>`}</td><td class="num" data-l="筆數">${s.rows == null ? '' : int(s.rows)}</td><td data-l="限制">${esc(s.note)}</td></tr>`).join('')}</tbody></table></div>
    <h2>金額怎麼避免重複計算</h2>
    <p>有些公司公告的是一年內累計金額，直接加總會重複。目前 ${int(eq.length)} 則設備公告中，${int(n('superseded'))} 則確認重複、未計入合計；${int(n('review'))} 則證據不足，標為「待核對」但仍計入。</p>
    <p>只有這五種情況會排除，排除的公告仍會列出，並附上原因與全文：</p>
    <ul><li>後面有更正公告，而且買方、賣方、事實發生日都相同</li><li>滾動累計：起日相同、期間延長、金額累加</li><li>後一則原文寫明已含前次公告金額</li><li>後一則填報為同一事件，並列出前一則的公告日期</li><li>母、子公司就同一筆交易各自公告</li></ul>
    <p>累計期間涵蓋前一筆，不足以當成重複。依《公開發行公司取得或處分資產處理準則》，已公告的部分免再計入累計，所以前一筆多半是另一筆真的交易。</p>
    ${n('review') ? `<h2>待核對的公告</h2>${more(eq.filter((a) => a.status === 'review').reverse(), (r) => annRows(r, true))}` : ''}</section>`;
}

function route() {
  const [, page = '', arg = ''] = location.hash.split('/');
  let a = arg; try { a = decodeURIComponent(arg); } catch { /* 保留原字串 */ }
  return { page, arg: a };
}
const title = (t) => { document.title = t ? `${t}｜台灣公司公開紀錄` : '台灣公司公開紀錄'; };
let turn = 0;
async function render() {
  const mine = ++turn, alive = () => mine === turn; // 慢的查詢回來時若已換頁，就不要蓋掉新頁面
  const { page, arg } = route();
  const tab = ['buyers', 'check', 'sources'].includes(page) ? page : 'home';
  document.querySelectorAll('nav a').forEach((a) => (a.dataset.tab === tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  try {
    if (!db) await load();
    if (!alive()) return;
    title({ buyers: arg ? `${arg} 設備買方` : '找設備買方', check: '名單健檢', sources: '資料來源' }[page]);
    if (page === 'c') await company(arg, alive);
    else if (page === 's') await home(arg, alive);
    else if (page === 'buyers') buyers(arg);
    else if (page === 'check') check();
    else if (page === 'sources') sources();
    else await home();
  } catch (e) {
    if (!alive()) return;
    view.innerHTML = `<section class="wrap"><h1>資料載入失敗</h1><p>${esc(e.message)}</p><p><button id="again">再試一次</button></p><p>若是在自己的電腦上執行，請先跑 <code>npm run fetch</code> 與 <code>npm run build</code>。</p></section>`;
    document.getElementById('again').onclick = render;
  }
}
// 列印時把收合的紀錄展開，存檔才完整；公告全文與查詢入口除外。
addEventListener('beforeprint', () => view.querySelectorAll('details:not(.orig):not([open])').forEach((d) => { d.open = true; d.dataset.auto = ''; }));
addEventListener('afterprint', () => view.querySelectorAll('details[data-auto]').forEach((d) => { d.open = false; delete d.dataset.auto; }));
document.querySelector('.skip').onclick = (e) => { e.preventDefault(); view.focus(); }; // 網址的 # 用來換頁，不能真的跳過去
addEventListener('hashchange', () => { render(); scrollTo(0, 0); view.focus({ preventScroll: true }); });
render();
