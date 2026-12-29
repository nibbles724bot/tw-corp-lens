// 從裁判書開頭的當事人欄找出公司。只取公司名稱與稱謂，不取自然人姓名，也不保存內文。
import { nfkc, legalEntity } from '../site/lib/normalize.js';

const PARTY = '再審原告|再審被告|反訴原告|反訴被告|追加原告|追加被告|視同上訴人|被上訴人|上訴人|再抗告人|抗告人|相對人|聲請人|聲明異議人|異議人|原告|被告|債權人|債務人|參加人|受參加人|第三人|第三債務人|受刑人|受處分人|自訴人|告訴人|被害人|沒收參與人|參與人|附帶民事訴訟原告|附帶民事訴訟被告|原處分機關|受裁定人|受輔助人|關係人|利害關係人|拍定人|承當訴訟人|移送機關|被付懲戒人|破產人|清算人|具保人';
const ROLE = new RegExp(`^(?:兼|即)?(?:(?:${PARTY})(?:即|兼|暨|、|\\/)*)+`);
const HELPER = /^(?:共同|上列|兼|前列|上)*(?:[一二三四五六七八九十]人)?(?:共同|之)?(?:法定代理人|代表人|訴訟代理人|複代理人|代理人|送達代收人|選任辯護人|指定辯護人|辯護人|輔佐人|特別代理人|管理人|破產管理人|重整人|法定代表人|公訴人|檢察官|非訟代理人|律師|代收人)/;
const END = /^(?:上列|上開|前列|右列|本院|主文|事實|理由|一、|壹、|當事人間)/;

/** 回傳 [[公司名稱, 稱謂]]；同一家公司同一稱謂只列一次。 */
export function parties(full) {
  const out = new Map();
  let role = '';
  for (const raw of String(full ?? '').slice(0, 20000).split(/\r?\n/).slice(0, 400)) {
    const s = nfkc(raw).replace(/\s/g, '');
    if (!s) continue;
    if (role && END.test(s)) break;
    if (HELPER.test(s)) continue;
    const m = s.match(ROLE);
    if (m) role = m[0].replace(/[兼暨、/]+$/, '').replace(/^[兼即]+|即$/g, '');
    if (!role) continue;
    let name = (m ? s.slice(m[0].length) : s).replace(/^[:：]/, '').replace(/^\d+[.、)]/, '');
    if (!/公司/.test(name) || /^(?:設|住|居|址|送達|統一編號|同上)/.test(name)) continue;
    name = legalEntity(name.replace(/[（(].*?[)）]/g, ''));
    if (!/公司$/.test(name) || name.length < 5 || name.length > 40 || /[，。；：:○]/.test(name)) continue;
    out.set(`${name}|${role}`, [name, role]);
  }
  return [...out.values()];
}
// 裁判書的欄位常黏在公司名前面：「上債權人聲請對於債務人」「與被告」「即原審原告」、編號，或兩欄排版斷開的「債」「權人」。
const WORDS = '被上訴人|上訴人|抗告人|相對人|聲請人|原告|被告|債權人|債務人|參加人|參加訴訟人|訴訟人|受告知人|受扣押人|第三人';
const LEAD = new RegExp(`^(.{0,24}?(?:${WORDS}))+(?:即|與|因|:)?`), JUNK = /^(?:[()\d.、]+|債|權人|告|人|與|即|因遺失|.{2,4}律師即)/;
/**
 * 名稱對不到公司時，把黏在前面的欄位文字拿掉再試；剩下的要剛好是一家登記公司（known 回傳 true）才算。
 * 回傳 [名稱, 稱謂]；拿掉的文字裡有稱謂時，以最靠近公司名的為準。都對不到就回傳 null。
 */
export function unglue(name, role, known) {
  const m = name.match(LEAD);
  if (m) { const rest = name.slice(m[0].length); if (known(rest)) return [rest, m[1].match(new RegExp(`(?:${WORDS})$`))[0]]; }
  const j = name.match(JUNK);
  if (j) { const rest = name.slice(j[0].length); if (known(rest)) return [rest, role]; }
  return null;
}
/** 同一個案號可能有好幾份裁判書（更正、補費、分次裁定），只算一件：[[jid, 法院, 案由, 稱謂, 份數]]，新到舊。 */
export const caseOf = (jid) => jid.split(',').slice(0, 4).join();
export function byCase(rows) {
  const g = new Map(), day = (r) => r[0].split(',')[4];
  for (const r of [...rows].sort((a, b) => (day(a) < day(b) ? 1 : day(a) > day(b) ? -1 : +b[0].split(',')[5] - +a[0].split(',')[5]))) { const k = caseOf(r[0]), x = g.get(k); if (x) x[4]++; else g.set(k, [...r, 1]); }
  return [...g.values()].map((r) => (r[4] > 1 ? r : r.slice(0, 4)));
}
/** 0＝提出的一方，1＝被提出的一方，2＝上訴、抗告或其他，看稱謂分不出來。 */
// 消費者債務清理案件（消債）的債務人依法是自然人，公司寫成相對人時是債權人。
export const sideOf = (role, word = '') => (/消債/.test(word) && /^相對人$/.test(role) ? 0 : /債務人|(?<!非)被告/.test(role) && !/反訴|第三債務人/.test(role) ? 1 : /債權人|原告|自訴人|告訴人/.test(role) && !/反訴/.test(role) ? 0 : /上訴人|抗告人|參加人|參與人|第三|關係人|異議人|反訴/.test(role) ? 2 : /聲請人/.test(role) ? 0 : /相對人|受裁定人|受刑人|受處分人/.test(role) ? 1 : 2);
/** 「臺灣臺北地方法院民事」→「臺北地院」 */
export const courtName = (dir) => String(dir).replace(/(民事|刑事|行政|懲戒|家事|訴願|其他)+$/, '').replace(/^臺灣(?=.+(地方|高等))/, '').replace(/地方法院/, '地院').replace(/高等法院/, '高院');
