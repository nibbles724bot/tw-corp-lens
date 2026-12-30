import test from 'node:test';
import assert from 'node:assert/strict';
import { penaltyRemark as r, ownUnit, nameKey, bossIn, seatOf, unitName, motherName, shopParts, shopHolder } from '../site/lib/normalize.js';
import { unglue, byCase, sideOf } from '../scripts/court.mjs';
import { decode } from '../scripts/lib.mjs';
import { matchNames, formerOf } from '../site/lib/search.js';
import { reconcile } from '../site/lib/reconcile.js';
import { ratios, healthScore, isBranch, riskSignals, bigChanges, EV } from '../site/lib/risk.js';

test('備註的更正金額', () => {
  assert.equal(r('正確處分金額為300000元。').fixed, 300000);
  assert.equal(r('正確處分金額為150.000').fixed, 150000);
  assert.equal(r('正確金額應為100000元').fixed, 100000);
  assert.equal(r('裁罰金額為300000元').fixed, undefined);
});
test('只有單純撤銷才不計入', () => {
  assert.equal(r('撤銷原處分').void, true);
  assert.equal(r('依臺中高等行政法院111年2月17日110年度訴字第219號判決訴願及原處分違反勞動基準法第49條第1項規定撤銷').void, true);
  for (const s of ['撤銷原處分重新處分', '依訴願決定撤銷原處分，另依行政罰法第8條但書及第18條第3項規定，予以減輕罰鍰', '公司自行撤銷訴願', '訴願駁回(原處分維持)']) assert.equal(r(s).void, undefined, s);
});
test('救濟狀態', () => {
  assert.match(r('行政救濟中').st, /尚未確定/);
  assert.match(r('訴願駁回;訴訟中').st, /尚未確定/);
  assert.match(r('訴願駁回(原處分維持)，再提起行政訴訟。').st, /尚未確定/);
  assert.equal(r('訴願不受理').st, '行政救濟已駁回');
  assert.equal(r('訴願自行撤回').st, '已撤回行政救濟');
  assert.equal(r('1150921提起訴願').st, '曾提起訴願');
  for (const s of ['王小明', '', undefined, '無', '勞檢處移案(申訴)', '職業災害']) assert.deepEqual(r(s), {}, String(s));
});
test('已撤銷的裁罰不算筆數', () => {
  const p = { group: 'labor', date: '2026-10-01', fine: 1e5 }, o = { today: '2026-12-28', ban: '1' };
  assert.equal(healthScore([], { ...o, penalties: [p] }).fines, 1);
  assert.equal(healthScore([], { ...o, penalties: [{ ...p, void: 1 }] }).fines, 0);
});
test('工廠負責人不同時提醒，且不帶出姓名', () => {
  const c = { name: '甲有限公司', factories: [{ name: '甲有限公司一廠', no: '99000001', alt: 1 }, { name: '甲有限公司二廠', no: '99000002' }] };
  const hit = reconcile(c).find((x) => x.type === 'factory-head');
  assert.deepEqual(hit.evidence, ['一廠（登記編號 99000001）']);
  assert.equal(reconcile({ ...c, factories: [c.factories[1]] }).some((x) => x.type === 'factory-head'), false);
});
test('毛利率與營業利益率', () => {
  const r = ratios({ revenue: 200, gross: 50, operating: -20, net: 10 });
  assert.deepEqual([r.gross, r.operating, r.margin], [0.25, -0.1, 0.05]);
  assert.equal(ratios({ revenue: 0, gross: 5 }).gross, null);
});
test('兩種以上的重大變動才放在一起提醒', () => {
  const t = '2026-12-28', ev = [['2026-04-27', EV.up, 1e6, 9e6], ['2025-04-11', EV.rep | EV.zone], ['2019-05-16', EV.start, 0, 1e6]];
  assert.deepEqual(bigChanges(ev, t), [['2025-04-11', '換代表人，搬到別區'], ['2026-04-27', '資本額增為 9 倍']]);
  assert.deepEqual(bigChanges([ev[0]], t), []);
  assert.deepEqual(bigChanges([['2026-04-27', EV.rep], ['2025-04-11', EV.rep]], t), []);
  assert.deepEqual(bigChanges([['2026-04-27', EV.rep], ['2026-01-11', EV.up, 1e6, 1.5e6]], t), []);
  assert.deepEqual(bigChanges([['2026-04-27', EV.rep], ['2023-01-11', EV.zone]], t), []);
});

test('處分對象：去掉負責人姓名，保留分公司與門市', async () => {
  const { penalized, nfkc } = await import('../site/lib/normalize.js');
  for (const [a, b] of [['星展(台灣)商業銀行股份有限公司(林○○)', '星展(台灣)商業銀行股份有限公司'], ['己科技(股)公司王小明', '己科技股份有限公司'], ['(馬宗)毅通運有限公司(王○○)', '(馬宗)毅通運有限公司'], ['花旗商業銀行股份有限\n公司', '花旗商業銀行股份有限公司'], ['南山人壽保險股份有限公司陳棠', '南山人壽保險股份有限公司'], ['甲有限公司(王小明)', '甲有限公司'], ['乙股份有限公司斗六民生店', '乙股份有限公司斗六民生店'], ['丙有限公司新竹廠', '丙有限公司新竹廠'], ['丁股份有限公司企業工會', '丁股份有限公司企業工會'], ['戊有限公司', '戊有限公司']]) assert.equal(penalized(a), b);
  assert.equal(nfkc('&#21452;美生物科技'), '双美生物科技');
  assert.equal(nfkc('A&B 股份'), 'A&B 股份');
});
test('同一張裁處書重複登打：只差標點或括號附註的視為相同', async () => {
  const { sameText } = await import('../site/lib/normalize.js');
  assert.equal(sameText('職業安全衛生法第6條第1項（職業安全衛生法第40條）'), sameText('職業安全衛生法第6條第1項'));
  assert.equal(sameText('工資未全額直接給付給勞工。'), sameText('工資未全額直接給付給勞工'));
  assert.notEqual(sameText('勞動基準法第24條'), sameText('勞動基準法第32條'));
});
test('被勒令停工的工廠不算生產中，並列為守法紀錄、不扣分', async () => {
  const { running } = await import('../site/lib/risk.js');
  const f = [{ name: '一廠' }, { name: '二廠', st: '勒令停工-環保主管機關' }, { name: '三廠', st: '部分停工-環保主管機關' }];
  assert.deepEqual(running(f).map((x) => x.name), ['一廠', '三廠']);
  const s = riskSignals({ factories: f }); assert.equal(s.length, 1); assert.match(s[0].title, /2 座/); assert.equal(healthScore(s, {}).score, 100);
});

test('健保投保單位：統編相同時，改過名或缺字仍算公司本身，分公司不算', () => {
  assert.ok(ownUnit('甲科技有限公司', '甲科技股份有限公司'));
  assert.ok(ownUnit('?沁科技有限公司', '鋭沁科技有限公司'));
  assert.ok(ownUnit('甲有限公司台中分公司', '甲有限公司台中分公司'));
  assert.ok(!ownUnit('甲有限公司台中分公司', '甲有限公司'));
  assert.ok(!ownUnit('甲有限公司二廠', '甲有限公司'));
  const say = riskSignals({ biz: { nhi: '2026-08-27', nhiAs: '?沁科技有限公司' }, tax: null, today: '2026-12-29' }).find((x) => x.key === 'nhi').detail;
  assert.match(say, /「\?沁科技有限公司」，統編相同/);
});

test('用舊名找現在的公司：全名要完全相同，簡稱要沒有別的結果', () => {
  const old = [['愛吃魚國際事業有限公司', '83052192'], ['甲乙有限公司', '10000000']], none = { how: 'none', hits: [] };
  assert.deepEqual(formerOf(old, '愛吃魚國際事業有限公司', none), ['83052192']);
  assert.deepEqual(formerOf(old, '愛吃魚國際事業有限公司', { how: 'partial', hits: [{}] }), ['83052192']);
  assert.deepEqual(formerOf(old, '愛吃魚國際事業', none), ['83052192']);
  assert.deepEqual(formerOf(old, '甲乙', { how: 'short', hits: [{}] }), []);
  assert.deepEqual(formerOf(old, '愛吃魚', none), []);
  const clash = { clash: true, how: 'partial', hits: [{ ban: '83052192' }] };
  assert.deepEqual(formerOf(old, '愛吃魚國際事業有限公司 83052192', clash), ['83052192']);
  assert.deepEqual(formerOf(old, '甲乙有限公司 83052192', clash), []);
});

test('只差異體字的算同一個名稱；不同公司各自在用的字不混', () => {
  for (const [a, b] of [['睿為科技股份有限公司', '睿爲科技股份有限公司'], ['金悦軒餐飲股份有限公司', '金悅軒餐飲股份有限公司'], ['ㄧ直播有限公司', '一直播有限公司'], ['君頴有限公司', '君穎有限公司']]) assert.equal(nameKey(a), nameKey(b));
  for (const [a, b] of [['日昇有限公司', '日升有限公司'], ['大豊有限公司', '大豐有限公司'], ['明喆有限公司', '明哲有限公司']]) assert.notEqual(nameKey(a), nameKey(b));
});

test('當事人欄黏在公司名前面時拆開；剩下的不是登記公司就不接', () => {
  const known = (t) => ['甲乙有限公司', '丙丁股份有限公司'].includes(t), f = (n, r = '債權人') => unglue(n, r, known);
  assert.deepEqual(f('上債權人聲請對於債務人甲乙有限公司'), ['甲乙有限公司', '債務人']);
  assert.equal(sideOf(f('以上債權人與債務人甲乙有限公司')[1]), 1);
  assert.deepEqual(f('與被告丙丁股份有限公司', '原告'), ['丙丁股份有限公司', '被告']);
  assert.deepEqual(f('附帶被上訴人甲乙有限公司'), ['甲乙有限公司', '被上訴人']);
  assert.deepEqual(f('債丙丁股份有限公司', '聲請人'), ['丙丁股份有限公司', '聲請人']);
  assert.deepEqual(f(')甲乙有限公司'), ['甲乙有限公司', '債權人']);
  assert.deepEqual([sideOf('相對人', '司執消債清'), sideOf('相對人', '司票'), sideOf('債務人', '消債更')], [0, 1, 1]);
  assert.equal(f('大甲乙有限公司'), null);
  assert.equal(f('上債權人聲請對於債務人戊己有限公司'), null);
});

test('同一案號的多份裁判書只算一件，列最新一份', () => {
  const r = byCase([['TYDV,112,國,20,20240913,4', '桃園地院', 'a', '原告'], ['TYDV,112,國,20,20241212,8', '桃園地院', 'a', '原告'], ['TPSV,114,台聲,1,20251008,1', '最高法院', 'b', '聲請人'], ['TYDV,112,國,20,20241105,5', '桃園地院', 'a', '原告'], ['TYDV,112,國,20,20241105,6', '桃園地院', 'a', '原告']]);
  assert.deepEqual(r, [['TPSV,114,台聲,1,20251008,1', '最高法院', 'b', '聲請人'], ['TYDV,112,國,20,20241212,8', '桃園地院', 'a', '原告', 4]]);
});

test('裁罰名單上的負責人姓名：只在公司名後面、沒有遮住時才取', () => {
  assert.equal(bossIn('甲乙有限公司(王小明)'), '王小明');
  assert.equal(bossIn('甲乙有限公司台中廠(王小明)'), '王小明');
  assert.equal(bossIn('甲乙有限公司王小明'), '王小明');
  assert.equal(bossIn('甲乙有限公司(王○明)'), '');
  assert.equal(bossIn('星展(台灣)商業銀行股份有限公司'), '');
});

test('董監事欄的缺額不是人名；停止職權的註記和姓名分開', () => {
  for (const x of ['缺額', '(缺額)', '缺 額', '暫缺', '(從缺)', '缺額一名,另行補選', '辭任缺額', '解任', '當然解任(1100417已殁)', '115年2月14日起委任關係不存在', '自115年3月25日起委任關係不存在', '(1110110委任關係不存在)', '限期未改選董監事,自111年1月22日起當然解任', '待補', '(已解任)', '請辭缺額暫不補選', '未依本府104年6月9號高市府經商公1045220240號函於104年9月15日前完成改選董事', '(監察人暫缺1位)', '人缺暫不補選', '出缺一名', '暫不補選', '(董事缺一席)', '董當解任']) assert.equal(seatOf(x)[0], '', x);
  assert.deepEqual(seatOf('邱泰源(停權)'), ['邱泰源', '停權']);
  assert.deepEqual(seatOf('楊修惠限期未改選董監事,自109年10月11日起當然解任'), ['楊修惠', '限期未改選董監事,自109年10月11日起當然解任']);
  assert.deepEqual(seatOf('方瑞傳之董事關係不存在'), ['方瑞傳', '董事關係不存在']);
  assert.deepEqual(seatOf('林瑞田  解任'), ['林瑞田', '解任']);
  for (const x of ['王小明', '???', '葉吳缺', '台灣高雄地方法院111年度字第26號裁定選任陳韋樵律師為臨時管理人', '高橋 弘樹', 'Jason N Block', '張日鳳(Jang I1 Bong)', '解大同', '田偉\uf5da', '甲乙投資有限公司', '元大']) assert.deepEqual(seatOf(x), [x, '']);
});

test('Big5 的官方檔案能讀；UTF-8 檔案內文偶有壞字時不誤判', () => {
  assert.equal(decode(Buffer.from([0xa5, 0x44, 0xba, 0xde, 0x2c, 0x41, 0x0a, 0xa5, 0x44])), '主管,A\n主');
  assert.equal(decode(Buffer.concat([Buffer.from('\ufeff機關,名稱\n甲'), Buffer.from([0xff])])), '機關,名稱\n甲\ufffd');
});

test('農會與合作社去掉分處，其他名稱不動', () => {
  assert.equal(unitName('五結鄉農會二結辦事處'), '五結鄉農會');
  assert.equal(unitName('有限責任台灣省青果運銷合作社台中分社'), '有限責任台灣省青果運銷合作社');
  assert.equal(unitName('新和春醬油漬物工廠'), '新和春醬油漬物工廠');
});

test('外國公司在台分公司的本公司名稱', () => {
  assert.equal(motherName('香港商甲乙事業有限公司台灣分公司'), '香港商甲乙事業有限公司');
  assert.equal(motherName('美商丙丁股份有限公司台灣分公司'), '美商丙丁股份有限公司');
  assert.equal(motherName('甲乙有限公司'), '');
});

test('有總公司的分公司不評分；外國公司的在台分公司照常評分', () => {
  const sig = [{ key: 'pccBad', level: 'alert' }], h = (tax) => healthScore(sig, { ban: '12345678', history: '2013-02', tax });
  assert.equal(isBranch({ org: '本國公司設立之分公司', parent: '22555003' }), true);
  assert.deepEqual([h({ org: '本國公司設立之分公司', parent: '22555003' }).score, h({ org: '本國公司設立之分公司', parent: '22555003' }).cover.length], [100, 0]);
  assert.equal(h({ org: '外國公司在台之分公司', parent: '' }).score, 80);
});

test('搜尋外國公司全名，直接找到它的在台分公司', () => {
  const rows = [['1', '香港商甲乙有限公司台北分公司', 0], ['2', '香港商甲乙有限公司台灣分公司', 0], ['3', '香港商甲乙有限公司台中分公司', 0]];
  assert.deepEqual(matchNames(rows, '香港商甲乙有限公司'), { how: 'name', rows: [rows[1]] });
  assert.equal(matchNames(rows, '香港商甲乙').rows.length, 3);
});

test('分公司可以只打前半段，或省略「股份有限公司」', () => {
  const rows = [['1', '甲乙股份有限公司', 0], ['2', '甲乙股份有限公司羅東分公司', 0], ['3', '甲乙股份有限公司台北市第一分公司', 0]];
  assert.deepEqual(matchNames(rows, '甲乙股份有限公司台北市第一').rows.map((x) => x[0]), ['3']);
  assert.deepEqual(matchNames(rows, '甲乙羅東分公司').rows.map((x) => x[0]), ['2']);
  assert.equal(matchNames(rows, '甲乙花蓮分公司').how, 'none');
});

test('舊名只打前半段：沒有別的結果時才找', () => {
  const old = [['甲乙國際人壽保險股份有限公司', '1'], ['甲丙有限公司', '2']];
  assert.deepEqual(formerOf(old, '甲乙國際人壽', { how: 'none', hits: [] }), ['1']);
  assert.deepEqual(formerOf(old, '甲乙國際人壽', { how: 'partial', hits: [] }), []);
  assert.deepEqual(formerOf(old, '甲乙', { how: 'none', hits: [] }), [], '兩個字太短，要完全相同');
});

test('商號裁罰：名稱加縣市要剛好一家，中央機關要負責人相符', () => {
  assert.deepEqual(shopParts('王小明即甲乙商行'), ['甲乙商行', '王小明']);
  assert.deepEqual(shopParts('甲乙商行 (王小明)'), ['甲乙商行', '王小明']);
  assert.deepEqual(shopParts('甲乙商行'), ['甲乙商行', '']);
  const l = [['1', '台北市', '2010-01-01'], ['2', '台中市', '2015-01-01'], ['3', '高雄市', ''], ['4', '高雄市', '2012-01-01']];
  assert.equal(shopHolder(l, '臺中市政府', '2020-01-01', ''), '2');
  assert.equal(shopHolder(l, '台中市', '2014-01-01', ''), '', '處分時還沒設立');
  assert.equal(shopHolder(l, '高雄市', '2020-01-01', ''), '', '同縣市有兩家');
  assert.equal(shopHolder(l, '花蓮縣', '2020-01-01', ''), '');
  const boss = new Map([['1', new Set(['王小明'])]]);
  assert.equal(shopHolder(l, '勞動部勞工保險局', '2020-01-01', '王小明', boss), '1');
  assert.equal(shopHolder(l, '勞動部勞工保險局', '2020-01-01', '李大華', boss), '');
  assert.equal(shopHolder(l, '勞動部勞工保險局', '2020-01-01', '', boss), '');
});
