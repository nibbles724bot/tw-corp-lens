// 把 .cache/raw 與 data/ 整理成 site/data/*.json。不連網，可重複執行。
import { mkdir, readFile, writeFile, readdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzip } from 'node:zlib';
import { promisify } from 'node:util';
import { buildDeals } from './deals.mjs';
import { FILES, GROUPS } from './sources.mjs';
import { sideOf, unglue, caseOf, byCase } from './court.mjs';
import { readRaw, listed, pick, codeOf, penaltyKey, readTax, isStale, partName, plainError } from './lib.mjs';
import { readReg, readHistory, nameHolder, endedKin } from './bulk.mjs';
import { nfkc, nameKey, legalEntity, isoDate, validBan, toInt, twDate, tidy, roomKey, roomBucket, penaltyRemark, areaOf, penalized, sameText, ownUnit, unitName, motherName, shopParts, shopHolder, bossIn, seatOf } from '../site/lib/normalize.js';
import { nameBucket, shardOf, groupBy, monthsAgo } from '../site/lib/search.js';
import { parseAnnouncement, markDuplicates } from '../site/lib/announce.js';
import { peerTable } from '../site/lib/peers.js';
import { debtKind, economy, troubledKin, bandOf, BANDS } from '../site/lib/economy.js';
import { sectorTable } from './sector.mjs';
import { riskSignals, running, healthScore, isBranch, taxInfo, regOk, ORGS, EV } from '../site/lib/risk.js';

const root = join(import.meta.dirname, '..'), out = join(root, 'site/data');
const json = async (p, d) => (existsSync(join(root, p)) ? JSON.parse(await readFile(join(root, p))) : d);
const status = await json('.cache/raw/status.json', {});
const push = (m, k, v) => (m.get(k) ?? m.set(k, []).get(k)).push(v);
const digits = (s) => (s ?? '').replace(/\d+/g, '').trim(); // 產業與產品欄夾著分類代碼
const cut = (s, n) => (s.length > n ? `${s.slice(0, n)}…` : s);
const num = (s) => (s === '' || s == null || !Number.isFinite(+s) ? null : Math.round(+s));

// ── 公司主檔：上市櫃 → 工廠登記的統編 → 只有名稱的裁罰對象
const cos = new Map(), byCode = new Map(), byName = new Map();
const add = (c) => { cos.set(c.id, c); push(byName, nameKey(c.name), c); return c; };
for (const c of await listed()) byCode.set(c.code, add({ ...c, id: c.ban || `c${c.code}`, factories: [], penalties: [] }));

// 上市櫃名單是全站的骨架；抓不到就停在這裡，不要用殘缺的網站蓋掉線上版本。
if (byCode.size < 1500) throw new Error(`上市櫃公司只有 ${byCode.size} 家，資料不完整，停止建置`);

const facOrg = new Map();
for (const f of await readRaw('factory')) {
  const ban = f['統一編號'];
  if (!validBan(ban)) continue;
  const name = nfkc(f['工廠名稱']); facOrg.set(ban, nfkc(f['工廠組織型態']));
  const c = cos.get(ban) ?? add({ id: ban, ban, name: legalEntity(name) || name, short: '', code: '', market: '', industry: '', factories: [], penalties: [] });
  c.factories.push({ name, no: f['工廠登記編號'], address: nfkc(f['工廠地址']), date: isoDate(f['工廠登記核准日期']), industry: digits(f['產業類別']), products: digits(f['主要產品']), boss: nfkc(f['工廠負責人姓名']).replace(/\s/g, ''), ...(f['工廠登記狀態'] && f['工廠登記狀態'] !== '生產中' && { st: nfkc(f['工廠登記狀態']) }) });
}

// ── 稅籍：營業中 > 停業 > 非營業中，同一統編以前面的為準
const tax = new Map(), taxName = new Map();
for (const [id, st] of [['tax_A', 0], ['tax_X', 1], ['tax_Y', 2]]) for await (const [ban, name, addr, cap, date, org, ind, parent, susp, noInv = ''] of readTax(id)) {
  if (tax.has(ban)) continue;
  const o = ORGS.indexOf(org), t = [name, addr.replace(/(?<=[東西南北中]) +(?=區)/, ''), cap, date, o < 0 ? org : o, ind, st, susp, parent, noInv];
  while (t.at(-1) === '') t.pop();
  tax.set(ban, t);
  if (/分公司|辦事處/.test(org)) continue;
  const k = nameKey(name), old = taxName.get(k);
  // 同名時只認唯一一家營業中的；兩家以上營業中就不猜。
  if (!old) taxName.set(k, { ban, st, dup: false, all: [ban] }); else if (old.st === st) { old.dup = true; old.all.push(ban); }
}
// 外國公司在台灣只有分公司有統編；裁罰、判決寫的是外國本公司的名稱，兩者是同一個法人，所以接到那一家分公司。有寫總機構的不算。
{
  const alias = new Map();
  for (const [ban, t] of tax) if (/^外國公司在台之分公司$/.test(ORGS[t[4]] ?? t[4]) && !t[8]) { const m = motherName(t[0]), k = m && nameKey(m); if (!k || taxName.has(k)) continue; const x = alias.get(k), st = t[6] ?? 0; if (!x || st < x.st) alias.set(k, { ban, st, dup: false }); else if (st === x.st) x.dup = true; }
  for (const [k, v] of alias) taxName.set(k, v);
  console.log(`外國公司名稱接到在台分公司 ${alias.size} 家`);
}
const reg = await readReg(join(root, '.cache/raw')), hist = await readHistory(join(root, '.cache/raw')), holder = nameHolder(hist.names, hist.dissolved);
/**
 * 公司名稱 → 統編。有日期時先看經濟部清冊：那一天用這個名稱的是哪一家。
 * 現在用這個名稱的公司，如果當時還沒改成這個名稱（或還沒設立），就不是它。
 */
let renamed = 0, moved = 0;
const fromTax = (name, date) => {
  const t = taxName.get(nameKey(name)), h = holder(name, date);
  if (!t) { if (h.ban) renamed++; return h.ban; }
  // 現在有兩家以上同名：扣掉當時還沒設立或還沒改成這個名稱的，剩一家才算。
  if (t.dup) { const left = date && t.all ? t.all.filter((b) => !lateName(b, name, date)) : []; return left.length === 1 ? left[0] : ''; }
  if (!date || !h.known || h.ban === t.ban || !lateName(t.ban, name, date)) return t.ban;
  moved++; return h.ban;
};
/** 同名的幾個統編裡，稅籍上的本公司（不是分公司或廠）；分不出來就回傳 undefined。 */
const mainOf = (cs, name, date) => { const b = fromTax(name, date), c = b && cs.find((x) => x.ban === b); return c ? [c] : undefined; };
/** 這家公司是在這個日期之後才設立，或之後才改用這個別家用過的名稱。沒有別家用過時，早一點的紀錄仍算它的。 */
const lateName = (ban, name, date) => { const l = hist.names.get(ban), i = l?.findIndex((x) => nameKey(x[0]) === nameKey(name)) ?? -1; return i >= 0 && l[i][1] > date && (i > 0 ? holder(name).n > 1 : l[i][2]); };

// 有工廠登記的商號不是公司：工廠改列在商號頁，不建公司頁，否則會變成「稅籍查無、判決 0 件」的假公司。
// 農會、合作社、學校與稅籍名單裡沒有的商號也一樣，不是公司；記下名稱與組織型態，改用「只有部分紀錄」的頁面。
const shopFac = new Map(), others = new Map();
{
  const want = new Set([...cos.values()].filter((c) => !c.code && !tax.has(c.ban)).map((c) => c.ban));
  const move = (ban) => { const c = cos.get(ban), k = nameKey(c.name), l = byName.get(k).filter((x) => x !== c); shopFac.set(ban, c.factories); cos.delete(ban); want.delete(ban); if (l.length) byName.set(k, l); else byName.delete(k); return c.name; };
  for await (const [ban] of readTax('shops')) if (want.has(ban)) move(ban);
  for (const ban of [...want]) if (!/公司/.test(facOrg.get(ban) + cos.get(ban).name)) others.set(ban, [unitName(move(ban)), facOrg.get(ban).replace(/^其他$/, '')]);
  console.log(`有工廠登記的商號 ${shopFac.size} 家`);
}

// 只有工廠登記的公司，名稱是從廠名推來的；稅籍有正式名稱就改用稅籍的，舊名仍可比對到。
for (const c of cos.values()) {
  const t = !c.code && tax.get(c.ban);
  if (!t || t[0] === c.name) continue;
  const old = nameKey(c.name); c.name = t[0];
  if (nameKey(c.name) !== old) push(byName, nameKey(c.name), c);
}

const LAWS = { lab_lsa: '勞動基準法', lab_osh: '職業安全衛生法', lab_gender: '性別平等工作法', lab_pension: '勞工退休金條例', lab_job: '就業服務法', lab_accident: '勞工職業災害保險及保護法', lab_age: '中高齡者及高齡者就業促進法', lab_union: '工會法' };
const seen = new Set();
let dropped = 0;
let revoked = 0, amended = 0, twice = 0;
const papers = new Map(), bosses = new Map(), small = [];
function penalize(rawName, p, remark) {
  const name = legalEntity(rawName);
  if (!/公司$/.test(name)) { if (p.src === 'labor' && !/公司/.test(rawName)) small.push([...shopParts(rawName), p, remark]); return; } // 商號另外用「名稱＋縣市」比對
  const boss = bossIn(rawName); if (boss) push(bosses, nameKey(name), boss);
  const site = penalized(rawName);
  const dup = penaltyKey(rawName, p);
  if (seen.has(dup)) { dropped++; return; }
  seen.add(dup);
  // 名單上的公司若是處分之後才改用這個名稱，就不是它。
  let same = (byName.get(nameKey(name)) ?? []).filter((c) => (c.ban || c.code) && !(c.ban && lateName(c.ban, name, p.date)));
  const co = same.filter((c) => c.code);
  // 中油、台糖這類公司，廠區另有統編但名稱相同；紀錄算在稅籍上的本公司，不要每個廠都掛一次。
  if (same.length > 1 && !co.length) same = mainOf(same, name, p.date) ?? same;
  // 公司名稱依法不得相同；同名不同統編多半是分公司，因此有上市櫃公司時歸給本公司。
  const ban = same.length ? '' : fromTax(name, p.date), id = ban || `n:${nameKey(name)}`;
  const hits = co.length === 1 ? co : same.length ? same : [cos.get(id) ?? add({ id, ban, name: ban ? tax.get(ban)?.[0] ?? hist.names.get(ban)?.at(-1)[0] ?? name : name, short: '', code: '', market: '', industry: '', factories: [], penalties: [] })];
  const { st, fixed, void: gone } = penaltyRemark(remark), fix = { ...(st && { st }), ...(gone && { void: 1 }), ...(fixed && p.fine && fixed !== p.fine && { fine: fixed, was: p.fine }) };
  if (gone) revoked++; if (fix.was) amended++;
  // 勞退金滯納是遲繳，不是裁罰；分開放，才不會灌大裁罰數。
  for (const c of hits) if (p.late) { if (!fix.void) (c.late ??= []).push([p.date, fix.fine ?? p.fine]); } else {
    // 同一張裁處書列了兩次：文號、日期、法條、事由、處分對象都相同，金額相同或其中一筆沒寫。只算一次，並在那一筆註明。
    const o = { ...p, ...fix, name: site, match: 'name' }, k = p.no && [c.id, p.date, tidy(p.no), sameText(p.law), sameText(p.fact), site].join('|'), old = k && papers.get(k)?.find((x) => x.fine === o.fine || x.fine == null || o.fine == null);
    if (old) { old.rep = (old.rep ?? 1) + 1; if (old.fine == null && o.fine != null) old.fine = o.fine; twice++; continue; }
    if (k) push(papers, k, o);
    c.penalties.push(o);
  }
}
for (const [id, law] of Object.entries(LAWS)) for (const r of await readRaw(id)) penalize(pick(r, '事業單位名稱或負責人'), {
  group: 'labor', src: 'labor', date: isoDate(pick(r, '處分日期')) || isoDate(pick(r, '公告日期')), agency: pick(r, '主管機關'), no: pick(r, '處分字號'),
  law: cut(pick(r, '違法法規法條') || law, 120), fact: cut(pick(r, '違反法規內容').replace(/\s+/g, ' '), 160), fine: toInt(pick(r, '罰鍰金額', '處分金額或滯納金')),
  hurt: +pick(r, '職業災害之罹災人數') || undefined, hurtOn: (+pick(r, '職業災害之罹災人數') && isoDate(pick(r, '職業災害之發生日期'))) || undefined,
  late: /未按時繳納.*滯納金/.test(pick(r, '違反法規內容')),
}, r['備註說明']);
console.log(`裁罰備註：已撤銷 ${revoked}，依備註更正金額 ${amended}，同一張裁處書重複 ${twice}`);
for (const r of await readRaw('moenv')) penalize(pick(r, 'name'), {
  group: 'moenv', src: 'moenv', date: isoDate(pick(r, 'date')), agency: '環境部', no: pick(r, 'no'), law: cut(pick(r, 'low'), 120), fact: cut((pick(r, 'fact') || pick(r, 'case')).replace(/[（(]身分證[^）)]*[）)]/g, ''), 160), fine: toInt(pick(r, 'fine')),
}, [pick(r, 'result'), pick(r, 'appeal') === '是' ? '提起訴願' : ''].filter(Boolean).join('；'));
for (const id of ['sfb_L', 'sfb_O', 'disc_L', 'disc_O']) for (const r of await readRaw(id)) {
  const c = byCode.get(codeOf(r));
  if (!c) continue;
  const wan = pick(r, '裁罰金額(萬)', '裁罰金額');
  c.penalties.push({
    group: 'sfb', src: 'sfb', match: 'code', name: c.name, date: isoDate(pick(r, '發函日期')), agency: id.startsWith('sfb') ? '金管會證期局' : c.market === '上市' ? '證交所' : '櫃買中心', no: '',
    law: cut(pick(r, '違反法規') || [pick(r, '違反資訊申報作業辦法條款'), pick(r, '違反重大訊息之查證暨公開處理程序條款')].filter(Boolean).join('；'), 160),
    fact: cut(`${pick(r, '違規事由')}${pick(r, '裁處情形') ? ` 裁處：${pick(r, '裁處情形')}` : ''}`.replace(/\s+/g, ' '), 400), fine: id.startsWith('disc') && +wan ? Math.round(+wan * 1e4) : null,
  });
}

// 商號的勞動裁罰：只留對得到唯一一家的。
const shopPen = new Map(); let shopInTnn;
{
  const want = new Map(); for (const [n] of small) want.set(nameKey(n), []);
  for (const [who] of await readRaw('lien_D')) if (who.startsWith('s:')) want.set(nameKey(who.slice(2)), []);
  shopInTnn = (name, date) => shopHolder(want.get(nameKey(name)), '台南市', date, '');
  for await (const [ban, n, addr, , since] of readTax('shops')) want.get(nameKey(n))?.push([ban, areaOf(addr).slice(0, 3), since]);
  const bossOf = new Map(), had = new Set(), left = []; let n = 0;
  const give = (ban, [name, , p, remark]) => {
    const k = [ban, p.date, tidy(p.no), sameText(p.law), sameText(p.fact), p.fine].join('|'); if (had.has(k)) return; had.add(k);
    const { st, fixed, void: gone } = penaltyRemark(remark), fine = fixed && p.fine ? fixed : p.fine, o = shopPen.get(ban) ?? shopPen.set(ban, { pen: [], late: [] }).get(ban);
    if (p.late) { if (!gone) o.late.push([p.date, fine]); } else o.pen.push({ ...p, name, fine, ...(st && { st }), ...(gone && { void: 1 }), match: 'name' });
    n++;
  };
  for (const x of small) { const l = want.get(nameKey(x[0])), ban = l.length && shopHolder(l, x[2].agency, x[2].date, ''); if (!ban) { if (l.length && x[1]) left.push(x); continue; } if (x[1]) (bossOf.get(ban) ?? bossOf.set(ban, new Set()).get(ban)).add(x[1]); give(ban, x); }
  for (const x of left) if (!/^..[縣市]/.test(x[2].agency.replace(/臺/g, '台'))) { const ban = shopHolder(want.get(nameKey(x[0])), x[2].agency, x[2].date, x[1], bossOf); if (ban) give(ban, x); }
  for (const o of shopPen.values()) { o.pen.sort((a, b) => b.date.localeCompare(a.date)); o.late.sort((a, b) => b[0].localeCompare(a[0])); }
  console.log(`商號的勞動裁罰 ${n} 筆，${shopPen.size} 家`);
}

// ── 風險相關
const extra = new Map(), ex = (id) => extra.get(id) ?? extra.set(id, {}).get(id);
for (const m of ['L', 'O']) {
  const inc = new Map((await readRaw(`is_${m}`)).map((r) => [codeOf(r), r]));
  for (const b of await readRaw(`bs_${m}`)) {
    const c = byCode.get(codeOf(b)); if (!c) continue;
    const y = pick(b, '年度', 'Year'), q = pick(b, '季別', 'Season'), i0 = inc.get(c.code);
    const i = i0 && pick(i0, '年度', 'Year') === y && pick(i0, '季別', 'Season') === q ? i0 : {}; // 期別不同就不混用
    ex(c.id).finance = {
      year: +y, quarter: +q, assets: num(b['資產總計']), currentAssets: num(b['流動資產']), currentLiabilities: num(b['流動負債']), liabilities: num(b['負債總計']), equity: num(b['權益總計']), capital: num(b['股本']),
      revenue: num(i['營業收入']), operating: num(i['營業利益（損失）']), net: num(i['本期淨利（淨損）']), gross: num(i['營業毛利（毛損）淨額'] ?? i['營業毛利（毛損）']), eps: /\d/.test(i['基本每股盈餘（元）'] ?? '') ? +i['基本每股盈餘（元）'] : null,
    };
  }
  for (const r of await readRaw(`pledge_${m}`)) for (const x of pick(r, '公司名稱', 'CompanyName').matchAll(/(\d{4,6})\s+\S+\s+([\d.]+)/g)) {
    const c = byCode.get(x[1]); if (c) ex(c.id).pledge = { pct: +x[2], date: isoDate(pick(r, '出表日期', 'Date')) };
  }
  for (const r of await readRaw(`control_${m}`)) { const c = byCode.get(codeOf(r)); if (c) ex(c.id).control = { date: isoDate(pick(r, '經營權異動日期')), detail: cut(pick(r, '經營權異動說明').replace(/\s+/g, ' '), 240) }; }
}
const biz = new Map(), bz = (ban) => biz.get(ban) ?? biz.set(ban, {}).get(ban);
// 每月營收（千元）；上市櫃用代號接，公開發行公司用統編接。
{
  const dir = join(root, 'data/revenue'), old = new Map(), pub = new Map(await readRaw('pub'));
  for (const f of existsSync(dir) ? (await readdir(dir)).sort() : []) old.set(f.slice(0, 7), JSON.parse(await readFile(join(dir, f))));
  let lost = 0;
  for (const id of ['rev_L', 'rev_O', 'rev_P']) for (const [code, ym, cur, prev, ly, cum, cumLy, note] of await readRaw(id)) {
    const c = byCode.get(code), ban = id === 'rev_P' ? pub.get(code) : '';
    if (!c && !ban) { lost++; continue; }
    const more = [...old].filter(([m]) => m < ym).map(([m, x]) => [m, x[code]]).filter((x) => x[1] != null).slice(-24);
    (c ? ex(c.id) : bz(ban)).rev = { ym, cur, prev, ly, cum, cumLy, ...(note && { note }), ...(more.length && { more }) };
  }
  if (lost) console.log(`每月營收對不到公司 ${lost} 家`);
}
for (const id of ['board_L', 'board_O', 'board_R']) for (const [code, ym, ...r] of await readRaw(id)) {
  const c = byCode.get(code); if (!c) continue;
  const b = (ex(c.id).board ??= { ym: `${+ym.slice(0, 3) + 1911}-${ym.slice(3)}`, rows: [] });
  if (!b.rows.some((x) => x.join() === r.join())) b.rows.push(r);
}
const trade = (code, t) => { const c = byCode.get(code); if (c) (ex(c.id).trading ??= []).push(t); };
const altDate = status.alter_L?.fetchedAt ? twDate(status.alter_L.fetchedAt) : '';
for (const r of await readRaw('alter_L')) if (codeOf(r)) trade(codeOf(r), { title: '列為變更交易方法股票', detail: '財務或資訊揭露未達交易所標準時會被列入', date: altDate });
for (const r of await readRaw('alter_O')) {
  const yes = (k) => /[YＹ]/i.test(pick(r, k)), date = isoDate(pick(r, 'Date'));
  if (yes('SuspensionOfTrading')) trade(codeOf(r), { title: '停止買賣', date });
  if (yes('AlteredTrading')) trade(codeOf(r), { title: '列為變更交易方法股票', detail: '財務或資訊揭露未達櫃買中心標準時會被列入', date });
  if (yes('ManagedStock')) trade(codeOf(r), { title: '列為管理股票', date });
}
/** 公司名稱 → 統編；同名的有兩家以上就不猜。 */
const banOf = (name) => { const cs = byName.get(nameKey(name))?.filter((c) => c.ban), one = cs?.filter((c) => c.code); return one?.length === 1 ? one[0].ban : cs?.length === 1 ? cs[0].ban : cs?.length ? mainOf(cs, name)?.[0].ban ?? '' : fromTax(name); };
// ── 每個統編的公開事實：登記狀態、變更、健保、採購、職災、進出口、補助
// 稅籍名單沒有、但經濟部有登記過的公司，也有自己的頁面。
const regOnly = (ban) => !tax.has(ban) && !cos.has(ban) && hist.names.has(ban) && validBan(ban), paged = (ban) => (tax.has(ban) || cos.has(ban) || regOnly(ban) ? 1 : 0);
for (const [ban, r] of reg) bz(ban).reg = r;
for (const [ban, e] of hist.ev) {
  const known = e.filter((x) => x[1]), blank = e.length - known.length;
  if (known.length) bz(ban).ev = known.slice(0, tax.get(ban)?.[6] === 2 ? 3 : 12);
  if (blank) bz(ban).evx = blank;
}
// 代表人的登記日和最近一筆變更相同時只存姓名，省空間。
for (const [ban, [name, date]] of hist.rep) if (!hist.dissolved.has(ban) && biz.has(ban)) { const b = bz(ban); b.rep = b.ev?.[0]?.[0] === date ? name : [name, date]; }
const list = async (id, key, latest = 0) => { for (const [ban, ...r] of await readRaw(id)) (bz(ban)[key] ??= []).push(r); if (latest) for (const b of biz.values()) b[key]?.sort((a, c) => (a[0] < c[0] ? 1 : -1)); };
for (const [id, key] of [['pcc_bad', 'bad'], ['osha', 'osha'], ['pcc_good', 'good'], ['sub_citd', 'sub'], ['sub_mkt', 'sub'], ['sub_oversea', 'sub']]) await list(id, key);
for (const b of biz.values()) for (const k of ['osha', 'sub', 'good']) if (b[k]?.length > 1) b[k].sort((x, y) => (x[0] < y[0] ? 1 : -1));
for (const [ban, ...r] of await readRaw('trade')) bz(ban).trade = r;
// 動產擔保：到期的不列；台南只有名稱，對到唯一一家公司或台南唯一一家商號才算。
const now = twDate(), lienSeen = new Set(); let tnnShop = 0;
for (const id of ['lien_A', 'lien_F', 'lien_D']) for (const [who, ...r] of await readRaw(id)) {
  const ban = who.startsWith('n:') ? fromTax(who.slice(2)) : who.startsWith('s:') ? shopInTnn(who.slice(2), r[0]) : who, k = `${ban}|${r.join('|')}`;
  if (!/^\d{8}$/.test(ban) || (r[5] && r[5] < now) || lienSeen.has(k)) continue; // 不是公司的，輸出時只留商號
  lienSeen.add(k); (bz(ban).lien ??= []).push(r); if (who.startsWith('s:')) tnnShop++;
}
console.log(`台南動產擔保對到商號 ${tnnShop} 筆`);
for (const b of biz.values()) b.lien?.sort((x, y) => (x[0] < y[0] ? 1 : -1));
// 食品業者登錄的場所：[地址, 種類…]；連鎖店家數很多，明細最多存 60 處。
// 負責人姓名不留。
for (const [ban, o] of shopPen) for (const k of ['pen', 'late']) if (o[k].length) bz(ban)[k] = o[k];
for (const [ban, l] of shopFac) bz(ban).fac = l.map(({ boss, ...x }) => ({ ...x, address: tidy(x.address) })).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
// 同一地址登錄好幾種用途只算一處；最多列 60 處。
{ const by = new Map(); for (const [ban, at, kind] of await readRaw('food')) { const m = by.get(ban) ?? by.set(ban, new Map()).get(ban); push(m, at, kind); }
  for (const [ban, m] of by) { const b = bz(ban); b.food = [...m].slice(0, 60).map(([at, k]) => [at, ...k]); if (m.size > 60) b.foodN = m.size; } }
// 改名前的名稱：健保名單寫著名稱與統編。目前全國還有公司用這個名稱、或對到兩個以上統編的不算。
const prior = new Map();
for (const id of ['nhi_close', 'nhi_open']) for (const [ban, , name] of await readRaw(id)) if (tax.has(ban) && /公司$/.test(name) && !name.includes('?')) { const k = nameKey(name); if (!taxName.has(k)) { const x = prior.get(k) ?? prior.set(k, [name, new Set()]).get(k); x[1].add(ban); } }
const formerBan = (name) => { const b = prior.get(nameKey(name))?.[1]; return b?.size === 1 ? [...b][0] : ''; };
// 只差「有限／股份有限」：公司改組織時統編不變，多半是同一家；但也可能是後來沿用名稱的另一家，所以只連結、不併入。那家公司要全國只有一家，而且在事件發生前就已設立。
const noOrg = (k) => k.replace(/(?:股份)?有限公司$/, ''), byBase = new Map();
for (const [ban, t] of tax) if (/有限公司$/.test(t[0])) { const b = noOrg(nameKey(t[0])); byBase.set(b, byBase.has(b) ? '' : ban); }
const orgBan = (name, date) => { const k = nameKey(name); if (taxName.has(k) || !/有限公司$/.test(k)) return ''; const b = byBase.get(noOrg(k)); return b && date && tax.get(b)[3] && tax.get(b)[3] <= date ? b : ''; };
/** 舊名稱 → [統編, 依據]；依據 1＝健保名單，2＝只差組織型態。 */
const formerly = (name, date) => { const a = formerBan(name); if (a) return [a, 1]; const b = orgBan(name, date); return b ? [b, 2] : null; };
// 註冊商標：名稱對到唯一一家公司才算。
let marks = 0;
{
  const dir = join(root, '.cache/raw/tmark'), had = new Set();
  const oldTm = new Map();
  for (const f of existsSync(dir) ? (await readdir(dir)).filter((x) => /^\d+\.json$/.test(x)) : []) for (const [no, name, who, , on, end, cls] of JSON.parse(await readFile(join(dir, f)))) {
    const ban = end < now ? '' : banOf(who); if (!ban && end >= now) { const f = formerly(who, on); if (f) { const x = oldTm.get(who) ?? oldTm.set(who, [f, new Set()]).get(who); x[1].add(no); } } if (!ban || had.has(`${no}|${ban}`)) continue;
    had.add(`${no}|${ban}`); (bz(ban).tm ??= []).push([name, on, end, cls, no]); marks++;
  }
  for (const b of biz.values()) if (b.tm) { b.tm.sort((x, y) => (x[1] < y[1] ? 1 : -1)); if (b.tm.length > 40) { b.tmN = b.tm.length; b.tm.length = 40; } }
  for (const [name, [[ban, why], nos]] of oldTm) (bz(ban).tmOld ??= []).push([name, nos.size, why]);
  console.log(`註冊商標對到公司 ${marks} 件；登記在舊名稱的 ${oldTm.size} 個名稱`);
}
// 裁判書：以公司名稱比對當事人。名稱依法不得相同，但同名（多半已解散）有兩家以上時不猜，不列。
const courtIdx = await json('data/court/index.json', { months: {} }), court = { months: Object.keys(courtIdx.months).sort(), all: 0, corp: 0, unsure: 0 };
{
  const by = new Map(), same = new Map(), hit = new Map(), past = new Map(); let glued = 0;
  // 裁判書的名稱在解析時去掉了括號，「星展(台灣)商業銀行」要用去掉括號的寫法對；只對得到一家才算。
  const open = new Map(); for (const [k, t] of taxName) if (k.includes('(') && !t.dup) { const x = k.replace(/\(.*?\)/g, ''); if (!taxName.has(x)) open.set(x, open.has(x) ? '' : t.ban); }
  const firmOf = (raw, day) => {
    const name = raw.replace(/股份有公司$|股份有限公$/, '股份有限公司'); // 裁判書漏字
    const k = nameKey(name), cs = byName.get(k)?.filter((c) => c.ban && !lateName(c.ban, name, day)), one = cs?.filter((c) => c.code);
    const ban = one?.length === 1 ? one[0].ban : cs?.length === 1 ? cs[0].ban : cs?.length ? mainOf(cs, name, day)?.[0].ban ?? '' : fromTax(name, day) || open.get(k) || '';
    return { ban, known: !!(ban || cs?.length || taxName.has(k)) };
  };
  for (const ym of court.months) {
    court.all += courtIdx.months[ym].all;
    for (const l of gunzipSync(await readFile(join(root, `data/court/${ym}.ndjson.gz`))).toString().split('\n')) {
      if (!l) continue;
      const [jid, where, title, who] = JSON.parse(l), seenHere = new Map(); court.corp++;
      const day = jid.split(',')[4].replace(/^(\d{4})(\d\d)/, '$1-$2-');
      for (const [raw, said] of who) {
        let name = raw, role = said, { ban, known } = firmOf(name, day);
        if (!ban && !known && !formerly(name, day)) { const x = unglue(raw, said, (t) => firmOf(t, day).known); if (x) { [name, role] = x; ({ ban, known } = firmOf(name, day)); glued++; } }
        const count = (m) => { const k = nameKey(name); (m.get(k) ?? m.set(k, new Set()).get(k)).add(caseOf(jid)); };
        if (!ban) { court.unsure++; if (known) count(same); else { const f = formerly(name, day); if (f) (past.get(name) ?? past.set(name, [f, new Set()]).get(name))[1].add(caseOf(jid)); } continue; }
        if (!seenHere.has(ban)) { seenHere.set(ban, role); count(hit); }
      }
      for (const [ban, role] of seenHere) push(by, ban, [jid, where, title, role]);
    }
  }
  const owedFrom = monthsAgo(twDate(), 36); let owed = 0;
  for (const [ban, docs] of by) {
    const r = byCase(docs), n = docs.length;
    const side = [0, 0, 0], t = {}; for (const x of r) { side[sideOf(x[3], x[0].split(',')[2])]++; t[x[2]] = (t[x[2]] ?? 0) + 1; }
    // 近三年被人求償的欠款案件，公司頁與健檢分數用。
    const owe = r.filter((x) => sideOf(x[3], x[0].split(',')[2]) === 1).map((x) => [x[0].split(',')[4].replace(/^(\d{4})(\d\d)/, '$1-$2-'), debtKind(x[2])]).filter((x) => x[1] >= 0 && x[0] >= owedFrom);
    if (owe.length) { bz(ban).owe = owe.slice(0, 200); owed++; }
    bz(ban).jud = { side, t: Object.entries(t).sort((a, b) => b[1] - a[1]).slice(0, 6), r: r.slice(0, 40), ...(n > r.length && { docs: n }) };
  }
  console.log(`近三年有被追討欠款案件的公司 ${owed} 家`);
  // 當事人是改名前的名稱：不併入件數，另外註明。
  for (const [name, [[ban, why], ids]] of past) (bz(ban).judOld ??= []).push([name, ids.size, why]);
  console.log(`裁判書當事人欄拆開後對到 ${glued} 次`);
  console.log(`裁判書當事人是舊名 ${past.size} 個`);
  // 同名而分不出是哪一家的，要在那幾家的頁面說明，不能顯示成「沒有查到」。
  let twins = 0;
  if (same.size + hit.size) for (const [ban, t] of tax) { const n = !by.has(ban) && (same.get(nameKey(t[0])) ?? hit.get(nameKey(t[0])))?.size; if (n) { bz(ban).jud = { same: n }; twins++; } }
  console.log(`裁判書 ${court.months.length} 個月，公司當事人 ${court.corp} 件，對到 ${by.size} 家，名稱對不到或不只一家 ${court.unsure} 次，同名待確認 ${twins} 家`);
}
// 健保：統編相同、單位名稱是公司（不是分公司或廠）才算；名稱不同的多半是改過名或缺字，要把名單上的名稱一起存。之後（同月或更晚）又成立的不列。
const opened = new Map();
for (const [ban, ym] of await readRaw('nhi_open')) if (!(opened.get(ban) >= ym)) opened.set(ban, ym);
for (const [ban, d, name] of await readRaw('nhi_close')) {
  const t = tax.get(ban);
  if (t && d >= monthsAgo(twDate(), 12) && ownUnit(name, t[0]) && !(opened.get(ban) >= d.slice(0, 7)) && !(biz.get(ban)?.nhi >= d)) { const b = bz(ban); b.nhi = d; if (nameKey(name) === nameKey(t[0])) delete b.nhiAs; else b.nhiAs = name; }
}
// 裁罰名單只有舊名、對不到統編的公司：健保名單若寫明那個名稱的統編，兩頁互相連結。舊名可能被別家用過，所以不併入件數與分數；目前全國還有公司用這個名稱的不連。
{
  let n = 0; const byWhy = [0, 0, 0];
  for (const c of cos.values()) {
    const f = !c.ban && !c.code && formerly(c.name, [...c.penalties.map((p) => p.date), ...(c.late ?? []).map((x) => x[0])].filter(Boolean).sort()[0]);
    if (!f) continue;
    const [ban, why] = f, rep = hist.rep.get(ban)?.[0], sure = rep && bosses.get(nameKey(c.name))?.includes(rep) ? 1 : 0; ex(c.id).now = [ban, tax.get(ban)[0], why, sure]; byWhy[why]++; if (sure) byWhy[0]++; (bz(ban).was ??= []).push([c.id, c.name, c.penalties.length, c.late?.length ?? 0, why, sure]); n++;
  }
  console.log(`只有舊名的裁罰，找到現在的公司 ${n} 家：健保名單 ${byWhy[1]}、只差組織 ${byWhy[2]}；負責人也相同 ${byWhy[0]}`);
}
// 解散後又恢復登記的，以現在的登記狀態為準。
const gcis = await json('data/gcis.json', {}), dissolvedAt = (ban) => { const d = hist.dissolved.get(ban); return d && !regOk(gcis[ban]?.status ?? reg.get(ban)?.[0] ?? '') ? d : undefined; };
for (const c of cos.values()) {
  if (gcis[c.ban]?.name) ex(c.id).registry = gcis[c.ban];
  if (c.chair || c.paid) ex(c.id).filing = { chair: c.chair, paid: c.paid };
  const d = c.ban && dissolvedAt(c.ban); if (d) ex(c.id).dissolved = d;
}

// 代表人同名、門牌也相同，但已經解散或廢止的公司。
{
  const ended = new Map(); for (const [ban, d] of hist.dissolved) if (dissolvedAt(ban)) ended.set(ban, d);
  for (const [ban, r] of reg) if (!ended.has(ban) && /^(?:解散|撤銷|廢止)/.test(r[0])) ended.set(ban, r[0]);
  const kin = endedKin(hist.rep, ended, (ban) => tax.has(ban) && !tax.get(ban)[6]);
  for (const [ban, l] of kin) {
    const r = l.map((b) => [b, tax.get(b)?.[0] ?? hist.names.get(b)?.at(-1)[0] ?? '', ended.get(b), paged(b), cos.get(b)?.penalties.filter((p) => !p.void).length ?? 0, biz.get(b)?.jud?.side?.reduce((x, y) => x + y, 0) ?? 0, cos.get(b)?.late?.length ?? 0, biz.get(b)?.bad?.length ?? 0]).filter((x) => x[1]).sort((a, b) => (a[2] < b[2] ? 1 : -1));
    if (!r.length) continue;
    bz(ban).pre = r.slice(0, 10); if (r.length > 10) bz(ban).preN = r.length;
  }
  console.log(`代表人同名、同一門牌有已結束公司的 ${kin.size} 家`);
}

// 代表人同名、門牌相同的其他公司付款有問題：[統編, 名稱, 近 12 個月追討借款票據件數, 退休金遲繳批數]。
{
  const y1 = monthsAgo(twDate(), 12), trouble = new Map(), at = (ban) => trouble.get(ban) ?? trouble.set(ban, [0, 0]).get(ban);
  for (const [ban, b] of biz) { const n = (b.owe ?? []).filter((x) => x[1] === 0 && x[0] >= y1).length; if (n) at(ban)[0] = n; }
  for (const [ban, c] of cos) { const n = new Set((c.late ?? []).filter((x) => x[0] >= y1).map((x) => x[0])).size; if (n > 1 && /^\d{8}$/.test(ban)) at(ban)[1] = n; }
  const kin = troubledKin(hist.rep, trouble); let n = 0;
  for (const [ban, l] of kin) if (tax.has(ban) || cos.has(ban)) { bz(ban).kin = l.map((b) => [b, tax.get(b)?.[0] ?? hist.names.get(b)?.at(-1)[0] ?? b, ...trouble.get(b)]).sort((a, b) => b[2] - a[2] || b[3] - a[3]).slice(0, 10); n++; }
  console.log(`付款有問題的 ${trouble.size} 家，牽連到同代表人、同門牌的 ${n} 家`);
}

// ── 重大訊息
const dir = join(root, 'data/announcements'), rows = [];
for (const f of existsSync(dir) ? (await readdir(dir)).sort() : []) rows.push(...JSON.parse(await readFile(join(dir, f))));
const ann = markDuplicates(rows.map((r) => parseAnnouncement(r)).filter(Boolean));
const annBy = groupBy(ann, (a) => a.code);

// ── 輸出
const today = twDate();
await rm(out, { recursive: true, force: true });
await mkdir(join(out, 'shard'), { recursive: true });
// 分檔與大檔先壓縮再存，網站才放得下（GitHub Pages 上限 1 GB）；瀏覽器用 app.js 的 get() 解開。
const zip = promisify(gzip), put = async (p, text) => (/\/|^others/.test(p) ? writeFile(join(out, `${p}.gz`), await zip(text, { level: 7 })) : writeFile(join(out, p), text));
const each = async (fn) => { for (let i = 0; i < 1000; i += 50) await Promise.all(Array.from({ length: 50 }, (_, k) => fn(i + k))); };
await mkdir(join(out, 'deal'), { recursive: true });
const deals = await buildDeals(join(root, '.cache/raw'), put);
// 用過的名稱：給公司頁顯示，也讓人用舊名搜尋。以經濟部清冊為準，健保名單補 2013 年以前的。
{
  const sameRep = (a, b) => (hist.rep.has(a) && hist.rep.get(a)[0] === hist.rep.get(b)?.[0] ? 1 : 0);
  const olds = Array.from({ length: 1000 }, () => []), had = new Set(), put1 = (n, ban) => { const k = nameKey(n) + ban; if (/分公司$/.test(n) || had.has(k)) return; had.add(k); olds[nameBucket(n)].push([n, ban]); };
  for (const [ban, l] of hist.names) {
    const cur = tax.get(ban)?.[0] ?? l.at(-1)[0], k = nameKey(cur), r = l.map(([n, from, born], i) => [n, i || born ? from : '', l[i + 1]?.[1] ?? '']).filter((x) => nameKey(x[0]) !== k && nameKey(x[0]) !== nameKey(motherName(cur)));
    // 原公司已解散、名稱由另一家接用。
    const gone = hist.dissolved.get(ban), heir = gone && taxName.get(k);
    if (heir && !heir.dup && heir.ban !== ban && hist.names.get(heir.ban)?.some((x, i) => nameKey(x[0]) === k && (i || x[2]) && x[1] >= gone)) { (bz(heir.ban).ex ??= []).push([ban, cur, gone, paged(ban), sameRep(ban, heir.ban)]); }
    if (!r.length) continue;
    if (paged(ban)) bz(ban).nm = r.reverse();
    if (tax.has(ban) || cos.has(ban)) for (const x of r) put1(x[0], ban);
    // 現在用這個名稱的是另一家：在那一家的頁面註明，才不會把兩家當成同一家。
    for (const [n, , to] of r) { const t = taxName.get(nameKey(n)); if (to && t && !t.dup && t.ban !== ban) { (bz(t.ban).ex ??= []).push([ban, cur, to, paged(ban), sameRep(ban, t.ban)]); (bz(ban).nx ??= []).push([t.ban, n, sameRep(ban, t.ban)]); } }
  }
  for (const [n, b] of prior.values()) if (b.size === 1) put1(n, ...b);
  await mkdir(join(out, 'old'), { recursive: true });
  // 名單健檢用：名稱以前是別家在用的 [統編, 名稱, 用到哪天, 頁面, 代表人同名]，與前公司家數。
  const x = {}, p = {}; for (const [ban, b] of biz) { if (b.ex) x[ban] = b.ex; if (b.pre) p[ban] = b.preN ?? b.pre.length; }
  await put('old/notes.json', JSON.stringify({ x, p }));
  await each((i) => put(`old/${i}.json`, JSON.stringify(olds[i])));
  console.log(`用過的名稱 ${had.size} 個；依當時名稱對到的 ${renamed} 筆，改歸原公司或不歸現在公司的 ${moved} 筆`);
}
if (deals) await put('deals.json', JSON.stringify(deals));
// 有車牌的官方名單：整份給瀏覽器自己比對，車牌不會傳出去。
{
  const L = [['plate_waste', '事業廢棄物清運車'], ['plate_toxic', '毒性化學物質運送車'], ['plate_kidA', '台北市幼兒園幼童專用車'], ['plate_kidD', '台南市幼兒園幼童專用車']], p = {}, got = L.map(() => 0);
  for (const [i, [id]] of L.entries()) for (const [key, who, what, made, date] of await readRaw(id)) { got[i]++; const l = (p[key] ??= []); if (!l.some((x) => x[0] === i && x[1] === who)) l.push([i, who, what, made, date]); }
  await mkdir(join(out, 'car'), { recursive: true });
  await put('car/plates.json', JSON.stringify({ l: L.map(([id, t], i) => [t, FILES.find((f) => f.id === id).page, got[i]]), p }));
  console.log(`有車牌的名單 ${Object.keys(p).length} 台`);
}
// 車輛重置價格：五欄是「前四年度～本年度」，本年度是哪一年從只有本年度價格的新車款建檔年推得。
{
  const [j1, j2, j4, series, brands] = await Promise.all(['J01', 'J02', 'J04', 'J03', 'J05'].map((x) => readRaw(`car_${x}`)));
  if (j1.length && brands.length) {
    const fresh = {}; for (const r of j1) if (r[4][4] && !r[4].slice(0, 4).some(Boolean)) { const y = r[5].slice(0, 4); fresh[y] = (fresh[y] ?? 0) + 1; }
    const base = +(Object.entries(fresh).sort((a, b) => b[1] - a[1])[0]?.[0] ?? today.slice(0, 4));
    const B = new Map(brands), S = new Map(series.map(([b, s, n]) => [b + s, n])), bs = [], ss = [], at = (l, v) => { const i = l.indexOf(v); return i < 0 ? l.push(v) - 1 : i; };
    const c = [[0, j1], [1, j4], [2, j2]].flatMap(([k, l]) => l.map(([b, s, code, name, price, filed, note, from, last]) => [k, at(bs, B.get(b) ?? '其他'), at(ss, S.get(b + s) ?? ''), code, name, price, filed, from, last, ...(note ? [note] : [])]));
    await mkdir(join(out, 'car'), { recursive: true });
    await put('car/all.json', JSON.stringify({ base, b: bs, s: ss, c }));
    console.log(`車輛重置價格 ${c.length} 款，本年度 ${base}`);
  }
}
const shards = Array.from({ length: 1000 }, () => ({}));
const cols = ['id', 'ban', 'name', 'short', 'code', 'market', 'industry', 'factories', 'penalties', 'fines', 'alerts', 'watches', 'late', 'sameName', 'tax', 'score', 'cover', 'en', 'web', 'since', 'nofine', 'area', 'stress'];
// 縣市鄉鎮市區只存編號，對照表放 meta.json。
const areas = new Map(), area = (ban) => { const a = areaOf(tax.get(ban)?.[1]); if (!a) return -1; if (!areas.has(a)) areas.set(a, areas.size); return areas.get(a); };
const L = [], O = [];
let bossDiff = 0;
for (const c of cos.values()) {
  // 去重與計分都算完原文後，最後才整理標點。
  for (const p of c.penalties) { p.law = tidy(p.law); p.fact = tidy(p.fact); p.no = tidy(p.no); }
  // 工廠負責人和目前代表人不同時，可能是前任，只記「不同」不留姓名；查不到代表人的公司才列出姓名，獨資與合夥商號不列。
  const br = biz.get(c.ban)?.rep, head = nfkc(extra.get(c.id)?.registry?.chair || c.chair || (Array.isArray(br) ? br[0] : br) || '').replace(/\s/g, '');
  for (const x of c.factories) {
    x.address = tidy(x.address);
    if (!x.boss) delete x.boss; else if (head) { if (!head.includes(x.boss) && !x.boss.includes(head)) { x.alt = 1; bossDiff++; } delete x.boss; } else if (!/公司/.test(c.name)) delete x.boss;
  }
  c.penalties.sort((a, b) => b.date.localeCompare(a.date));
  c.late?.sort((a, b) => b[0].localeCompare(a[0]));
  const x = extra.get(c.id) ?? {}, n = shardOf(c.id);
  const tx = taxInfo(tax.get(c.ban)), h = (sig) => healthScore(sig, { ...x, biz: biz.get(c.ban), history: hist.from, ban: c.ban, tax: tx, code: c.code, penalties: c.penalties, today });
  const sig = riskSignals({ ...x, factories: c.factories, biz: biz.get(c.ban), code: c.code, tax: tx, today, late: c.late, penalties: c.penalties, announcements: annBy.get(c.code) ?? [] });
  const same = c.code ? 1 : new Set(byName.get(nameKey(c.name))).size;
  const hs = h(sig);
  const cnt = (l) => sig.filter((s) => s.level === l).length;
  (c.code ? L : O).push([c.id, c.ban, c.name, c.short, c.code, c.market, c.industry, running(c.factories).length, c.penalties.length, c.penalties.reduce((s, p) => s + (p.void ? 0 : p.fine ?? 0), 0), cnt('alert'), cnt('watch'), c.late?.length ?? 0, same, tax.get(c.ban)?.[6] ?? null, hs.score, hs.cover.length, c.en ?? '', c.web ?? '', c.since ?? '', c.penalties.filter((p) => !p.void && !p.fine).length, area(c.ban), c.code || isBranch(tx) ? null : economy({ biz: biz.get(c.ban), tax: tx, late: c.late, gone: dissolvedAt(c.ban), today }).level]);
  // 未上市櫃公司把名稱也放進明細檔，打開公司頁就不必先下載整份清單。
  const rec = { ...(!c.code && { name: c.name, sameName: same }), ...x, ...(c.code && { tel: c.tel, on: c.on }), ...(c.factories.length && { factories: c.factories }), ...(c.penalties.length && { penalties: c.penalties }), ...(c.late && { late: c.late }) };
  if (Object.keys(rec).length) shards[n][c.id] = rec;
}
for (const v of biz.values()) {
  for (const r of v.bad ?? []) { r[2] = tidy(r[2]).replace(/；\d+ ?/g, '；'); r[4] = tidy(r[4]); }
  for (const r of v.osha ?? []) r[3] = tidy(r[3]);
}
const write = (p, d) => put(p, JSON.stringify(d));
await each((i) => write(`shard/${i}.json`, shards[i]));
console.log(`工廠負責人和公司代表人不同 ${bossDiff} 座`);
await write('listed.json', { cols, rows: L });
// 未上市櫃公司沒有簡稱、代號、市場與產業；整欄空白就不寫，手機少下載一些。
const used = cols.map((_, i) => i).filter((i) => O.some((r) => r[i] !== ''));
await write('others.json', { cols: used.map((i) => cols[i]), rows: O.map((r) => used.map((i) => r[i])) });
await write('announcements.json', ann);

const cov = await json('data/coverage.json', {});
const days = [...new Set(Object.values(cov).flat())].sort();
// 獨資與合夥商號：和公司分開存，查公司時不會被淹沒。
await mkdir(join(out, 'shops'), { recursive: true }); await mkdir(join(out, 'shopn'), { recursive: true });
let shopCount = 0; const shopTrades = new Set(), shopBiz = new Map(), shopIds = new Set(), KEEP = ['lien', 'bad', 'osha', 'good', 'sub', 'trade', 'food', 'foodN', 'fac', 'pen', 'late'], keepOf = (o, l) => Object.fromEntries(l.filter((k) => o[k]).map((k) => [k, o[k]]));
{
  const a = Array.from({ length: 1000 }, () => []), b = Array.from({ length: 1000 }, () => []), at = (addr) => { const x = areaOf(addr); if (!x) return -1; if (!areas.has(x)) areas.set(x, areas.size); return areas.get(x); };
  for await (const [ban, name, addr, ...r] of readTax('shops')) {
    if (tax.has(ban)) continue;
    shopTrades.add(r[3]);
    // 商號只收官方有寫統編的紀錄，不用名稱比對。
    shopIds.add(ban); const own = biz.get(ban), kept = own && keepOf(own, KEEP); if (kept && Object.keys(kept).length) shopBiz.set(ban, kept);
    shopCount++; a[+ban.slice(-3)].push(`${JSON.stringify(ban)}:${JSON.stringify([name, tidy(addr), ...r])}`); b[nameBucket(name)].push([ban, name, 0, at(addr)]);
  }
  // 官方紀錄裡有、但公司與商號名單都沒有的統編（歇業的商號、農會、學校、醫院等）：紀錄照樣列出，不能說找不到。
  for (const id of ['nhi_close', 'nhi_open']) for (const [ban, , name] of await readRaw(id)) if (!others.has(ban) && name && !name.includes('?')) others.set(ban, [name, '']);
  let extraN = 0;
  for (const ban of hist.names.keys()) if (regOnly(ban)) bz(ban);
  let regN = 0;
  for (const [ban, own] of biz) {
    if (tax.has(ban) || cos.has(ban) || shopIds.has(ban) || !validBan(ban)) continue;
    const co = regOnly(ban), kept = keepOf(own, co ? [...KEEP, 'ev', 'evx', 'nm', 'nx', 'ex'] : KEEP); if (!co && !Object.keys(kept).length) continue;
    if (co) regN++;
    const [name = '', org = ''] = co ? [hist.names.get(ban).at(-1)[0], '公司'] : others.get(ban) ?? [], d = hist.dissolved.get(ban);
    shopBiz.set(ban, { un: [name, org], ...kept, ...keepOf(own, ['reg']), ...(d && { dis: d }) }); extraN++;
    if (name) b[nameBucket(name)].push([ban, name, 0, -1, org || '其他']);
  }
  console.log(`不在公司與商號名單、但有官方紀錄的統編 ${extraN} 個，其中經濟部登記過的公司 ${regN} 家`);
  await Promise.all(a.map((x, i) => put(`shops/${i}.json`, `{${x.join(',')}}`)));
  await Promise.all(b.map((x, i) => put(`shopn/${i}.json`, JSON.stringify(x))));
  console.log(`獨資與合夥商號 ${shopCount} 家`);
}
const sources = GROUPS.map((g) => {
  if (g.id === 'shops') return { ...g, status: shopCount ? 'ok' : 'missing', rows: shopCount, fetchedAt: status.tax_A?.fetchedAt };
  if (g.id === 'deal') { const s = status.deal; return { ...g, status: !deals ? 'missing' : s?.ok ? 'ok' : 'partial', rows: deals ? deals.houses + deals.lands : 0, fetchedAt: s?.fetchedAt, failed: deals && !s?.ok ? [{ id: 'deal', part: '部分期別', error: s?.error ?? '', stale: s?.fetchedAt ?? null }] : [], note: `${deals ? `收錄 ${deals.from} 以後成交、${deals.to} 前完成登記的案件。` : ''}${g.note}` }; }
  if (g.id === 'tmark') { const s = status.tmark, part = s?.got < s?.all; return { ...g, status: !marks ? 'missing' : s?.ok ? 'ok' : 'partial', rows: marks, fetchedAt: s?.fetchedAt, failed: marks && !s?.ok ? [{ id: 'tmark', part: '', error: plainError(s?.error), stale: s?.fetchedAt ?? null }] : [], part: part ? Math.floor(s.got / s.all * 100) : null, note: `${part ? `已收錄 ${Math.floor(s.got / s.all * 100)}%，較早註冊的還在補。` : ''}${g.note}` }; }
  if (g.id === 'gcis') { const v = Object.values(gcis); return { ...g, status: v.length ? 'ok' : 'missing', rows: v.length, fetchedAt: v.map((x) => x.at).sort().at(-1) }; }
  if (g.id === 'court') return { ...g, status: court.months.length ? 'ok' : 'missing', rows: court.corp, fetchedAt: courtIdx.at, note: `${court.months.length ? `收錄 ${court.months[0]} 到 ${court.months.at(-1)}，共 ${court.months.length} 個月。` : ''}${g.note}` };
  const fs = FILES.filter((f) => f.group === g.id), got = fs.filter((f) => status[f.id]?.rows), bad = fs.filter((f) => isStale(f, status[f.id]));
  // 一個來源由好幾個檔案組成時，附上每個檔案自己的頁面；讀者才會打開正確的那一份。
  const files = [...new Map(fs.filter((f) => !f.aux && f.page).map((f) => [f.page, [partName(f.id), f.label ?? '', f.page]])).values()];
  return {
    ...g, ...(files.length > 1 && g.id !== 'mops' ? { files } : {}), status: !got.length ? 'missing' : bad.length ? 'partial' : 'ok', rows: g.id === 'mops' ? ann.length : got.filter((f) => !f.aux).reduce((s, f) => s + status[f.id].rows, 0),
    fetchedAt: got.map((f) => status[f.id].fetchedAt).sort()[0], failed: bad.map((f) => ({ id: f.id, part: partName(f.id), error: plainError(status[f.id]?.error), stale: status[f.id]?.fetchedAt ?? null })),
  };
});
sources.push({ id: 'tender', name: '政府標案', agency: '公共工程委員會（經 OpenFun 標案 API）', page: 'https://pcc-api.openfun.app/', status: 'live', rows: null, note: '民間整理的電子採購網資料，查公司時由瀏覽器即時連線。訪客查太頻繁會被暫時拒絕。' });
// 稅籍：統編後三碼一檔；名稱索引依前兩字分檔，供瀏覽器查詢主檔以外的公司。
await mkdir(join(out, 'tax'), { recursive: true }); await mkdir(join(out, 'names'), { recursive: true });
const taxShard = Array.from({ length: 1000 }, () => []), names = Array.from({ length: 1000 }, () => []);
let flagged = 0;
// 主檔公司的分數也寫進名稱索引；少了它，搜尋清單會把有裁罰的公司顯示成 100 分。
const done = new Map([...L, ...O].map((r) => [r[0], [r[10], r[11], r[15], r[16], r[22] ?? 0]])), clean = (s) => (s && s.join() !== '0,0,100,5,0' ? s : null);
for (const r of O) if (!tax.has(r[1])) names[nameBucket(r[2])].push([r[0], r[2], null, -1, ...(clean(done.get(r[0])) ?? [])]);
for (const [ban, t] of tax) {
  // 主檔以外的公司：先算好分數，搜尋與名單健檢才不必逐家下載明細。沒有訊號的不寫，省空間。
  const b = biz.get(ban), d = dissolvedAt(ban), tx = taxInfo(t);
  let s = clean(done.get(ban));
  if (!cos.has(ban)) {
    const sig = riskSignals({ biz: b, tax: tx, dissolved: d, today }), h = healthScore(sig, { biz: b, history: hist.from, ban, tax: tx, today }), al = sig.filter((x) => x.level === 'alert').length;
    s = [al, sig.length - al, h.score, h.cover.length, isBranch(tx) ? 0 : economy({ biz: b, tax: tx, gone: d, today }).level];
    if (s.join() === '0,0,100,5,0') s = null; else if (sig.length) flagged++;
  }
  if (d) bz(ban).dis = d;
  taxShard[+ban.slice(-3)].push(`${JSON.stringify(ban)}:${JSON.stringify(s ? [...Array.from({ length: 10 }, (_, i) => t[i] ?? ''), s] : t)}`);
  names[nameBucket(t[0])].push([ban, t[0], t[6], area(ban), ...(s ?? [])]);
}
await write('meta.json', { builtAt: new Date().toISOString(), histFrom: hist.from, court: court.months.length ? { from: court.months[0], to: court.months.at(-1), n: court.months.length } : null, annFrom: days[0] ?? null, annTo: days.at(-1) ?? null, annDays: days.length, areas: [...areas.keys()], sources });
await each((i) => Promise.all([put(`tax/${i}.json`, `{${taxShard[i].join(',')}}`), write(`names/${i}.json`, names[i])]));
{
  const t = sectorTable(await readRaw('sector'), await readRaw('tsic'), new Set([...[...tax.values()].filter((x) => !x[6]).map((x) => x[5]), ...shopTrades].filter(Boolean)));
  // 各營業項目兩年內解散或停業的比例；兩年前就設立的公司才算，不到 100 家的不列。
  const from = monthsAgo(twDate(), 24), x = {}, all = [0, 0], cap = BANDS.map(() => [0, 0]);
  for (const [ban, r] of tax) {
    if (r[8] || /分公司|辦事處/.test(ORGS[r[4]] ?? r[4]) || (r[3] && r[3] >= from)) continue;
    const d = dissolvedAt(ban), stop = r[6] === 1 && r[7]; if ((d && d < from) || (stop && stop < from) || (r[6] === 2 && !d)) continue;
    const out = d || stop ? 1 : 0, g = (x[r[5]] ??= [0, 0, BANDS.map(() => [0, 0])]); for (const v of [g, g[2][bandOf(r[2])], all, cap[bandOf(r[2])]]) { v[0]++; v[1] += out; }
  }
  const rate = (v) => [v[0], v[0] ? +((v[1] / v[0]) * 100).toFixed(1) : 0];
  if (t) { t.x = { from, all: rate(all)[1], cap: cap.map(rate), by: Object.fromEntries(Object.entries(x).filter(([k, v]) => k && v[0] >= 100).map(([k, v]) => [k, [...rate(v), v[2].map((y) => (y[0] >= 100 ? rate(y) : 0))]])) }; console.log(`兩年內解散或停業 ${t.x.all}%（${all[0]} 家），${Object.keys(t.x.by).length} 種營業項目`); }
  if (t) { await write('sector.json', t); console.log(`同業行情 ${Object.keys(t.g).length} 個行業，對到 ${Object.keys(t.i).length} 種營業項目，全年用 ${t.y} 年，今年到 ${t.now} 年 ${t.m} 月`); }
}
await write('peers.json', peerTable([...tax.values()].filter((t) => !t[6] && !/分公司|辦事處/.test(ORGS[t[4]] ?? t[4])).map((t) => [t[5], t[2], t[3]])));
// 同一門牌與樓層的營業中公司（不含分公司）。只列兩家以上的，每處最多存 30 家。
const rooms = new Map();
for (const [ban, t] of tax) if (!t[6] && !/分公司|辦事處/.test(ORGS[t[4]] ?? t[4])) { const k = roomKey(t[1]); if (k) push(rooms, k, [ban, t[0], t[3] ?? '']); }
const roomShard = Array.from({ length: 1000 }, () => ({}));
let shared = 0;
let kin = 0, together = 0;
for (const [k, v] of rooms) if (v.length > 1) {
  shared += v.length;
  v.sort((a, b) => String(b[2]).localeCompare(String(a[2])));
  // 同一處有兩家以上代表人同名時才存姓名；這些公司就算不是最近設立的也列入。
  const by = groupBy(v.filter((x) => hist.rep.has(x[0])), (x) => hist.rep.get(x[0])[0]);
  for (const [name, l] of by) if (l.length > 1) { kin += l.length; for (const x of l) x[3] = name; }
  // 二十家以上多半是商務中心，先後搬來是常態，不標。
  if (v.length < 20) {
    const mv = v.map((x) => [x, hist.ev.get(x[0])?.find((e) => e[1] & EV.zone && !(e[1] & EV.start))?.[0]]).filter((x) => x[1]).sort((a, b) => a[1].localeCompare(b[1]));
    const near = (a, b) => a && b && Date.parse(b[1]) - Date.parse(a[1]) <= 30 * 864e5;
    mv.forEach((m, i) => { if (near(mv[i - 1], m) || near(m, mv[i + 1])) { m[0][3] ??= ''; m[0][4] = m[1]; together++; } });
  }
  roomShard[roomBucket(k)][k] = [v.length, [...v.slice(0, 31), ...v.slice(31).filter((x) => x[3]).slice(0, 60)]];
}
await mkdir(join(out, 'room'), { recursive: true });
await each((i) => write(`room/${i}.json`, roomShard[i]));
console.log(`和別家公司同一門牌樓層的公司 ${shared}，其中代表人也同名 ${kin}，30 天內先後搬到別區 ${together}`);
// 分公司：稅籍寫明總機構統編的，列在總公司頁。有停權、職災、擔保等紀錄的排前面，再來是營業中、最近設立的；最多存 40 家。
{
  const by = new Map(); let n = 0, marked = 0;
  for (const [ban, t] of tax) if (t[8] && t[8] !== ban && tax.has(t[8]) && /分公司|辦事處/.test(ORGS[t[4]] ?? t[4])) push(by, t[8], [ban, t]);
  for (const [head, l] of by) {
    const rows = l.map(([ban, t]) => { const b = biz.get(ban) ?? {}; return [ban, t[0], areaOf(t[1]), t[3] ?? '', t[6] ?? 0, [b.bad?.some((x) => x[1] >= today) ? 1 : 0, b.osha?.length ?? 0, b.lien?.length ?? 0, cos.get(ban)?.factories.length ?? 0]]; });
    const w = (r) => (r[5][0] ? 8 : 0) + (r[5][1] ? 4 : 0) + (r[5][2] ? 2 : 0) + (r[5][3] ? 1 : 0);
    rows.sort((x, y) => w(y) - w(x) || (x[4] ? 1 : 0) - (y[4] ? 1 : 0) || (x[3] < y[3] ? 1 : -1));
    n += rows.length; marked += rows.filter(w).length;
    bz(head).br = [rows.filter((r) => !r[4]).length, rows.filter((r) => r[4]).length, rows.slice(0, 40).map((r) => (w(r) ? r : r.slice(0, 5)))];
  }
  console.log(`列在總公司頁的分公司 ${n} 家（總公司 ${by.size} 家），其中有停權、職災、擔保或工廠 ${marked} 家`);
}
const bizShard = Array.from({ length: 1000 }, () => []);
for (const [ban, b] of biz) if (tax.has(ban) || cos.has(ban)) bizShard[+ban.slice(-3)].push(`${JSON.stringify(ban)}:${JSON.stringify(b)}`);
for (const [ban, b] of shopBiz) if (!cos.has(ban)) bizShard[+ban.slice(-3)].push(`${JSON.stringify(ban)}:${JSON.stringify(b)}`);
console.log(`商號有統編紀錄 ${shopBiz.size} 家`);
// 董監事：只收營業中的公司；同一人同職稱重複列的只留一筆。職稱存編號。
{
  const shard = Array.from({ length: 1000 }, () => new Map()), T = [], tNo = new Map(); let n = 0, same = 0, cmp = 0;
  for await (const [ban, t, raw, corp, sh] of readTax('dirs')) {
    if (!tax.has(ban) || tax.get(ban)[6]) continue;
    if (!tNo.has(t)) { tNo.set(t, T.length); T.push(t); }
    const m = shard[+ban.slice(-3)], l = m.get(ban) ?? m.set(ban, []).get(ban), [name, memo] = seatOf(raw), row = [tNo.get(t), name, sh, ...(corp || (name && memo) ? [corp] : []), ...(name && memo ? [memo] : [])];
    if (!l.some((x) => x.join() === row.join())) { l.push(row); n++; }
  }
  // 代表人同名的公司。常見姓名會撞名：全台六家以內才全列，更多時只列還有其他線索的。
  const boss = new Map(), crew = new Map(), byBoss = new Map(), pledge = new Set();
  for (const m of shard) for (const [ban, l] of m) {
    const all = [...new Set(l.map((x) => x[1]).filter(Boolean))], chair = l.find((x) => T[x[0]] === '董事長')?.[1], act = [...new Set(l.filter((x) => /^(?:董事|執行業務股東)$/.test(T[x[0]])).map((x) => x[1]).filter(Boolean))];
    const who = hist.rep.get(ban)?.[0] ?? chair ?? (act.length === 1 ? act[0] : ''); crew.set(ban, all);
    if (who && who.length > 1 && !/公司|分公司$/.test(who)) { boss.set(ban, who); push(byBoss, who, ban); }
  }
  for (const [ban, b] of biz) for (const x of b.lien ?? []) { const o = x[9] && x[9] !== '個人' ? banOf(x[9]) : ''; if (o && o !== ban) { pledge.add(`${ban}|${o}`); pledge.add(`${o}|${ban}`); } }
  let linked = 0;
  for (const [who, l] of byBoss) if (l.length > 1 && l.length <= 3000) {
    const room = new Map(l.map((b) => [b, roomKey(tax.get(b)[1])]));
    for (const a of l) {
      const mine = crew.get(a).filter((x) => x !== who), rows = [];
      for (const b of l) {
        if (a === b) continue;
        const clue = (room.get(a) && room.get(a) === room.get(b) ? 1 : 0) | (pledge.has(`${a}|${b}`) ? 2 : 0) | (mine.some((x) => crew.get(b).includes(x)) ? 4 : 0);
        if (!clue && l.length > 6) continue;
        const t = tax.get(b), fd = biz.get(b)?.food; rows.push([b, t[0], t[2] ?? 0, areaOf(t[1]), clue, ...(fd ? [biz.get(b).foodN ?? fd.length] : [])]);
      }
      if (rows.length) { linked++; rows.sort((x, y) => (y[4] ? 1 : 0) - (x[4] ? 1 : 0) || y[2] - x[2]); shard[+a.slice(-3)].set(`k${a}`, [who, l.length, rows.length, rows.slice(0, 20)]); }
    }
  }
  console.log(`有代表人同名公司可列的 ${linked} 家`);
  let firms = 0;
  await mkdir(join(out, 'dirs'), { recursive: true });
  for (const m of shard) for (const [ban, l] of m) { if (ban[0] === 'k') continue; firms++; const rep = hist.rep.get(ban)?.[0]; if (rep) { cmp++; if (l.some((x) => x[1] === rep)) same++; } }
  await each((i) => put(`dirs/${i}.json`, JSON.stringify(Object.fromEntries(shard[i]))));
  await write('titles.json', T);
  console.log(`董監事 ${n} 筆、${firms} 家；代表人在名單裡的 ${same}／${cmp}`);
}
await mkdir(join(out, 'biz'), { recursive: true });
await each((i) => put(`biz/${i}.json`, `{${bizShard[i].join(',')}}`));
console.log(`稅籍公司 ${tax.size}；登記狀態 ${reg.size}；變更紀錄 ${hist.ev.size} 家，從 ${hist.from}；主檔外有訊號 ${flagged}`);
const alertN = L.filter((r) => r[10]).length;
console.log(`裁罰完全相同而略過 ${dropped} 筆`);
console.log(`公司 ${L.length} 上市櫃興櫃 + ${O.length} 其他；公告 ${ann.length}；有警示的上市櫃公司 ${alertN}`);
for (const s of sources) console.log(`${s.status.padEnd(8)} ${s.id} ${s.rows ?? ''} ${(s.failed ?? []).map((f) => `${f.id}: ${f.error}`).join('；')}`);
