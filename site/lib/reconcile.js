// 來源核對：不同機關的紀錄對不上時標出來。只陳述差異與常見原因，不判定誰對誰錯。
import { taxText } from './risk.js';
import { nameKey as fullKey, legalEntity, siteSuffix, nfkc, withoutOrigin } from './normalize.js';

const nameKey = (s) => fullKey(withoutOrigin(s));
const person = (s) => fullKey(nfkc(s).replace(/[(:].*$/, '').replace(/代表人.*$/, ''));
// 一邊多寫了法人名稱或稱謂時，仍視為同一人。
const samePerson = (a, b) => { const x = person(a), y = person(b), p = fullKey(a), q = fullKey(b); return x === y || p.includes(q) || q.includes(p); };
const atPlant = (p) => /廠$/.test(siteSuffix(p.name));
const MAKERS = /水泥|食品|塑膠|紡織|電機|電器|化學|生技|玻璃|造紙|鋼鐵|橡膠|汽車|半導體|電腦|光電|通信|電子零組件|其他電子|綠能|運動|居家/;

/** c: {tax, registry, filing, name, ban, code, industry, factories[], penalties[], announcements[], tenders[]|null, sameName} */
export function reconcile(c) {
  const out = [];
  const add = (type, title, evidence, causes) => out.push({ type, title, evidence, causes });
  const own = nameKey(c.name);
  const fac = c.factories ?? [], pen = c.penalties ?? [], ann = c.announcements ?? [], ten = c.tenders ?? [];

  const g = c.registry, f0 = c.filing;
  if (g?.name && nameKey(g.name) !== own) add('name-registry', '公司登記與公開資訊的名稱不同', [`經濟部登記：${g.name}`, `公開資訊觀測站：${c.name}`],
    ['剛更名，其中一邊還沒更新', '外國公司的中文名稱與登記名稱寫法不同']);
  if (g?.chair && f0?.chair && !samePerson(g.chair, f0.chair)) add('chair', '公司登記代表人與公開資訊的董事長不同', [`經濟部登記：${g.chair}`, `公開資訊觀測站：${f0.chair}`],
    ['董事長剛改選，變更登記還在辦理', '法人董事長與其代表人的寫法不同', '外國人姓名的譯名不同', '罕用字被拆開寫，例如「双」寫成「又又」']);
  if (g?.paid && f0?.paid && Math.abs(g.paid - f0.paid) / f0.paid > 0.01) add('capital', '實收資本額相差超過 1%', [`經濟部登記：${g.paid.toLocaleString('en-US')} 元`, `公開資訊觀測站：${f0.paid.toLocaleString('en-US')} 元`],
    ['增資、減資或庫藏股註銷的變更登記有時間差', '可轉換公司債或員工認股權轉換後，尚未辦理登記']);

  const t = c.tax;
  if (t?.status && fac.length) add('tax-factory', '稅籍已停業或非營業中，工廠登記卻還在生產中', [`財政部稅籍：${taxText(t)}`, `工廠登記：生產中 ${fac.length} 筆`],
    ['停業後工廠登記沒有跟著辦理歇業', '公司已合併或改組，工廠登記還掛在舊統編', '兩個機關的更新時間不同']);
  const rc = c.reg?.paid || c.reg?.capital; // 股份有限公司的稅籍資本額是實收，不是授權總額
  if (!c.code && rc && t?.capital && Math.abs(rc - t.capital) / rc > 0.01) add('capital-tax', '公司登記與稅籍的資本額不同', [`經濟部登記：${rc.toLocaleString('en-US')} 元`, `財政部稅籍：${t.capital.toLocaleString('en-US')} 元`],
    ['增資或減資後，其中一邊還沒更新', '兩個機關的更新時間不同']);
  if (t?.name && c.code && nameKey(legalEntity(t.name)) !== own) add('name-tax', '稅籍登記與公開資訊的名稱不同', [`財政部稅籍：${t.name}`, `公開資訊觀測站：${c.name}`],
    ['剛更名，稅籍還沒更新', '用字或外國公司國別的寫法不同']);

  const names = (rows, get) => [...new Set(rows.map((r) => legalEntity(get(r))).filter((n) => /公司$/.test(n) && nameKey(n) !== own))];
  const facNames = names(fac, (f) => f.name);
  if (facNames.length) add('name-factory', '同一統編，工廠登記的名稱不同', [`公司登記：${c.name}`, ...facNames.map((n) => `工廠登記：${n}`)],
    ['公司更名後，工廠登記尚未辦理變更', '工廠登記只寫廠名，沒寫公司全名', '用字不同（例如「台／臺」以外的異體字）']);
  const tenNames = names(ten, (t) => t.vendor || '');
  if (tenNames.length) add('name-tender', '同一統編，標案得標廠商的名稱不同', [`公司登記：${c.name}`, ...tenNames.map((n) => `政府採購：${n}`)],
    ['標案保留決標當時的舊名', '機關承辦人輸入錯字或簡稱']);

  if (!fac.length && MAKERS.test(c.industry ?? '')) add('no-factory', '屬製造相關產業，但查不到生產中的工廠', [`產業別：${c.industry}`, '工廠登記：0 筆'],
    ['工廠登記在子公司名下', '設計公司或委外代工，本來就沒有工廠', '廠區在海外', '工廠已歇業，或登記在舊統編']);

  if (!fac.length && pen.some(atPlant)) {
    add('site-missing', '裁罰對象寫有廠區，但查不到工廠登記', pen.filter(atPlant).slice(0, 5).map((p) => `${p.date} ${p.name}`),
      ['該廠已歇業或遷廠（名錄只收生產中的工廠）', '裁罰用的是公司內部廠名，和登記廠名不同']);
  }

  const alt = fac.filter((f) => f.alt);
  if (alt.length) add('factory-head', '工廠登記的負責人和公司代表人不同', alt.slice(0, 5).map((f) => `${f.name.startsWith(c.name) && f.name.length > c.name.length ? f.name.slice(c.name.length) : f.name}（登記編號 ${f.no}）`),
    ['公司換了代表人，工廠登記還沒變更', '工廠登記的是廠長或其他負責人', '用字不同（異體字或外文譯名）']);

  const byName = pen.filter((p) => p.match === 'name');
  if (byName.length && c.sameName > 1) add('ambiguous', '有同名公司，裁罰可能不屬於這一家', [`同名公司共 ${c.sameName} 家`, `僅以名稱比對的裁罰：${byName.length} 筆`],
    ['裁罰公告沒有附統一編號，只能用名稱比對', '分公司有自己的統編，名稱與本公司相同', '解散後由他人用同名重新設立']);

  const eq = ann.filter((a) => a.kind === 'equip');
  for (const a of eq.filter((x) => x.status === 'review')) add('amount-review', '設備公告可能重複計算，需要對原文', [`${a.date} ${a.subject}`, a.reason],
    ['公告金額是一年內累計數', '同一賣方、不同訂單', '重複上傳']);
  const noAmt = eq.filter((a) => a.status !== 'superseded' && a.amount == null);
  if (noAmt.length) add('amount-missing', '設備公告抓不到總金額，未計入合計', noAmt.slice(0, 5).map((a) => `${a.date} ${a.subject}`),
    ['公告只寫單價與數量', '格式特殊，程式不敢判讀']);
  const subs = [...new Set(eq.filter((a) => nameKey(a.actor) !== own && nfkc(a.actor) !== nfkc(a.company)).map((a) => a.actor))];
  if (subs.length) add('subsidiary', '公告的買方是子公司，工廠與裁罰不會列在本公司名下', subs.map((s) => `買方：${s}`),
    ['上市櫃公司須代重要子公司公告', '要看該廠的登記或裁罰，請改查子公司名稱']);
  return out;
}
