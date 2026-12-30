import { slimBad, slimGood, slimOsha, slimTrade, slimCitd, slimMkt, slimOversea, slimNhi, slimLienTpe, slimLienNtp, slimBoard, slimRev, slimPub, slimCar, slimMoto, slimTruck, slimCarBrand, slimCarSeries, slimPlateWaste, slimPlateToxic, slimPlateKid, slimFood } from './slim.mjs';
import { slimTnn } from './lien-tnn.mjs';
import { slimSector, slimTsic } from './sector.mjs';
import { twDate } from '../site/lib/normalize.js';

// 所有來源。url 為函式時，執行期向 data.gov.tw 查目前的官方下載網址。
const TWSE = 'https://openapi.twse.com.tw/v1/opendata/', TPEX = 'https://www.tpex.org.tw/openapi/v1/';
const MOL = 'https://apiservice.mol.gov.tw/OdService/download/';
const ds = (n) => `https://data.gov.tw/dataset/${n}`;

export async function fromCatalog(id, format, index = 0) {
  const r = await fetch(`https://data.gov.tw/api/v2/rest/dataset/${id}`, { signal: AbortSignal.timeout(30e3) });
  const d = (await r.json()).result.distribution.filter((x) => x.resourceFormat === format);
  if (!d[index]) throw new Error(`data.gov.tw 資料集 ${id} 沒有第 ${index + 1} 個 ${format}`);
  return d[index].resourceDownloadUrl;
}

/** 經濟部「公司登記資料」：10 個地區 × 11 個行業。 */
export const REG_IDS = [44676, 44692, 45644, 45662, 53662, 53664, 54285, 54286, 54287, 54289, 54290, 54291, 54293, 54294, 54295, 54296, 54297, 54298, 91680, 91681, 91682, 91683, 91685, 91686, 91687, 91688, 91689, 91690, 91691, 91692, 91693, 91694, 91695, 91696, 91697, 91698, 91699, 91700, 91701, 91702, 91703, 91704, 91705, 91706, 91709, 91711, 91712, 91713, 91714, 91715, 91716, 91717, 91718, 91719, 91720, 91722, 91723, 91724, 91725, 91726, 91727, 91728, 91729, 91730, 91731, 91732, 108336, 108338, 108341, 108342, 108343, 108347, 108351, 108354, 108363, 108367, 108370, 108371, 108374, 108382, 108383, 108385, 108386, 108389, 108390, 108395, 132183, 132184, 132185, 132186, 132187, 132188, 132189, 132190, 145482, 145483, 145484, 145485, 145486, 145487, 145488, 145489, 145490, 145491, 145492, 145493, 145494, 145495, 145496, 145497];
/** 逐月清冊的資料集編號。 */
export const MONTHLY = { chg: 6048, new: 6047, dis: 6049 };

/** 目錄裡所有（或說明符合條件的）檔案網址。 */
async function allFiles(id, format, re = /./) {
  const r = await fetch(`https://data.gov.tw/api/v2/rest/dataset/${id}`, { signal: AbortSignal.timeout(30e3) });
  const u = (await r.json()).result.distribution.filter((x) => x.resourceFormat === format && re.test(x.resourceDescription ?? '')).map((x) => x.resourceDownloadUrl);
  if (!u.length) throw new Error('政府開放資料目錄裡找不到這個檔案');
  return u;
}
/** 健保檔一年一檔；取今年與去年（民國年）。 */
const nhiYears = () => { const y = +twDate().slice(0, 4) - 1911; return new RegExp(`(?:${y}|${y - 1})\\s*$`); };

export function withKey(url, key) {
  if (!key?.trim()) return url;
  const u = new URL(url); u.searchParams.set('api_key', key.trim());
  return u.href;
}

const f = (id, group, url, type, page, extra = {}) => ({ id, group, url, type, page, ...extra });
const TII = 'https://openapi.tii.org.tw/TIIOPENDATA/API/CSV_EXPORT?TableID=';
const TRADE = 'https://www.trade.gov.tw/OpenData/getOpenData.aspx?oid=';
export const FILES = [
  f('co_L', 'listed', TWSE + 't187ap03_L', 'json', ds(18419)),
  f('co_O', 'listed', TPEX + 'mopsfin_t187ap03_O', 'json', ds(25036)),
  f('co_R', 'listed', 'https://mopsfin.twse.com.tw/opendata/t187ap03_R.csv', 'csv', ds(28568)),
  f('ann_L', 'mops', TWSE + 't187ap04_L', 'json', ds(18415)),
  f('ann_O', 'mops', TPEX + 'mopsfin_t187ap04_O', 'json', ds(18418)),
  f('bs_L', 'finance', TWSE + 't187ap07_L_ci', 'json', ds(94831), { label: '資產負債表' }),
  f('is_L', 'finance', TWSE + 't187ap06_L_ci', 'json', ds(91998), { label: '綜合損益表' }),
  f('bs_O', 'finance', TPEX + 'mopsfin_t187ap07_O_ci', 'json', ds(91967), { label: '資產負債表' }),
  f('is_O', 'finance', TPEX + 'mopsfin_t187ap06_O_ci', 'json', ds(94853), { label: '綜合損益表' }),
  f('rev_L', 'revenue', TWSE + 't187ap05_L', 'json', 'https://openapi.twse.com.tw/', { slim: slimRev }),
  f('rev_O', 'revenue', TPEX + 'mopsfin_t187ap05_O', 'json', 'https://www.tpex.org.tw/openapi/', { slim: slimRev }),
  f('rev_P', 'revenue', TWSE + 't187ap05_P', 'json', 'https://openapi.twse.com.tw/', { slim: slimRev }),
  f('pub', 'revenue', TWSE + 't187ap03_P', 'json', 'https://openapi.twse.com.tw/', { slim: slimPub, aux: true }),
  // 對方傳得很慢（約 20 分鐘），一個月抓一次。
  f('food', 'food', 'https://data.fda.gov.tw/data/opendata/export/97/csv', 'csvzip', ds(8938), { slim: slimFood, maxAgeH: 24 * 27, timeout: 2100e3 }),
  // 有車牌的官方名單，收車檢查用來比對。環境部一次最多給 1,000 筆，要分頁。
  f('plate_waste', 'plate', async () => withKey(await fromCatalog(16023, 'JSON'), process.env.MOENV_API_KEY), 'json', ds(16023), { slim: slimPlateWaste, pages: 1000, key: 'plateno', maxAgeH: 24 * 27 }),
  f('plate_toxic', 'plate', async () => withKey(await fromCatalog(34858, 'JSON'), process.env.MOENV_API_KEY), 'json', ds(34858), { slim: slimPlateToxic, pages: 1000, key: 'plateno', maxAgeH: 24 * 27 }),
  f('plate_kidA', 'plate', () => fromCatalog(135142, 'CSV'), 'csv', ds(135142), { slim: slimPlateKid, maxAgeH: 24 * 6 }),
  f('plate_kidD', 'plate', () => fromCatalog(129831, 'CSV'), 'csv', ds(129831), { slim: slimPlateKid, maxAgeH: 24 * 6 }),
  f('car_J01', 'car', TII + 'J01', 'csv', ds(156804), { slim: slimCar }),
  f('car_J02', 'car', TII + 'J02', 'csv', ds(156805), { slim: slimTruck }),
  f('car_J04', 'car', TII + 'J04', 'csv', ds(156806), { slim: slimMoto }),
  f('car_J03', 'car', TII + 'J03', 'csv', ds(156807), { slim: slimCarSeries, aux: true }),
  f('car_J05', 'car', TII + 'J05', 'csv', ds(156807), { slim: slimCarBrand, aux: true }),
  f('pledge_L', 'pledge', TWSE + 't187ap09_L', 'json', 'https://openapi.twse.com.tw/'),
  f('pledge_O', 'pledge', TPEX + 'mopsfin_t187ap09_O', 'json', 'https://www.tpex.org.tw/openapi/'),
  f('alter_L', 'trading', 'https://openapi.twse.com.tw/v1/exchangeReport/TWT85U', 'json', 'https://openapi.twse.com.tw/'),
  f('alter_O', 'trading', TPEX + 'tpex_cmode', 'json', 'https://www.tpex.org.tw/openapi/'),
  f('control_L', 'control', TWSE + 't187ap24_L', 'json', ds(31613)),
  f('control_O', 'control', TPEX + 'mopsfin_t187ap24_O', 'json', ds(44112)),
  f('sfb_L', 'sfb', TWSE + 't187ap22_L', 'json', ds(22817)),
  f('sfb_O', 'sfb', TPEX + 'mopsfin_t187ap22_O', 'json', ds(22818)),
  f('disc_L', 'sfb', TWSE + 't187ap23_L', 'json', ds(24280)),
  f('disc_O', 'sfb', TPEX + 'mopsfin_t187ap23_O', 'json', ds(24281)),
  f('factory', 'factory', 'https://www.ida.gov.tw/opendata/02/SDD6569.csv', 'factoryzip', ds(6569)),
  f('lab_lsa', 'labor', MOL + 'A17000000J-030225-svj', 'csv', ds(109896)),
  f('lab_osh', 'labor', MOL + 'A17000000J-030466-h0a', 'csv', ds(155978)),
  f('lab_gender', 'labor', MOL + 'A17000000J-030226-sop', 'csv', ds(109897)),
  f('lab_pension', 'labor', MOL + 'A17000000J-030227-POn', 'csv', ds(109898)),
  f('lab_job', 'labor', MOL + 'A17000000J-030228-p2G', 'csv', ds(110908)),
  f('lab_accident', 'labor', MOL + 'A17000000J-030471-WCv', 'csv', ds(156800)),
  f('lab_age', 'labor', MOL + 'A17000000J-030472-56W', 'csv', ds(156904)),
  f('lab_union', 'labor', MOL + 'A17000000J-030542-tEK', 'csv', ds(166670)),
  // 稅籍檔很大（最大約 370 MB），逐行處理，只留公司組織。
  f('tax_A', 'tax', 'https://eip.fia.gov.tw/data/BGMOPEN1.zip', 'taxzip', ds(9400), { shops: true }),
  f('tax_X', 'tax', 'https://eip.fia.gov.tw/data/BGMOPEN1X.csv', 'taxcsv', ds(75140)),
  f('tax_Y', 'tax', 'https://eip.fia.gov.tw/data/BGMOPEN1Y.csv', 'taxcsv', ds(75141), { maxAgeH: 24 * 20 }),
  // 目錄上的金鑰是所有人共用，每日 5,000 次常被用完；有設 MOENV_API_KEY 就用自己的。
  f('moenv', 'moenv', async () => withKey(await fromCatalog(10165, 'JSON'), process.env.MOENV_API_KEY), 'json', ds(10165)),
  // 經濟部大批檔案由 bulk.mjs 處理。
  f('reg_all', 'reg', null, 'bulk', ds(91681)),
  f('hist_all', 'history', null, 'bulk', ds(6048)),
  // 每月更新一次，檔案大、傳輸慢。
  f('dirs', 'dirs', 'https://data.gcis.nat.gov.tw/od/file?oid=7E5201D9-CAD2-494E-8920-5319D66F66A1', 'dircsv', ds(96731), { maxAgeH: 24 * 12 }),
  // 內政部實價登錄由 deals.mjs 處理。
  f('deal', 'deal', null, 'bulk', 'https://plvr.land.moi.gov.tw/DownloadOpenData'),
  f('pcc_bad', 'pccbad', 'https://web.pcc.gov.tw/vms/rvlm/rvlmPublicSearch/queryRVFile/json', 'json', ds(5988), { slim: slimBad }),
  f('pcc_good', 'award', 'https://web.pcc.gov.tw/vms/emlm/emlmPublicSearch/queryEMFile/xml', 'xml', ds(6411), { slim: slimGood }),
  f('osha', 'osha', () => allFiles(126835, 'CSV'), 'csv', ds(126835), { slim: slimOsha }),
  f('trade', 'trade', TRADE + '678DFEBC68102C72', 'csv', ds(79641), { slim: slimTrade, maxAgeH: 24 * 6 }),
  f('sub_citd', 'subsidy', 'https://www.ida.gov.tw/opendata/03/CITD22377_1.csv', 'csv', ds(22377), { label: '傳統產業技術開發', slim: slimCitd, maxAgeH: 24 * 6 }),
  f('sub_mkt', 'subsidy', TRADE + 'F76DE2E5DF89B3E0', 'csv', ds(146650), { label: '海外市場開發', slim: slimMkt, maxAgeH: 24 * 6 }),
  f('sub_oversea', 'subsidy', TRADE + 'DA883A820CCFC8E2', 'csv', ds(179522), { label: '海外市場開發（其他計畫）', slim: slimOversea, maxAgeH: 24 * 6 }),
  f('nhi_close', 'nhi', () => allFiles(26767, 'ODS', nhiYears()), 'ods', ds(26767), { slim: slimNhi, maxAgeH: 24 * 3 }),
  // 今年累計與去年全年；資料集一年一檔。
  f('sector', 'sector', async () => (await Promise.all([161861, 161864].map((i) => allFiles(i, 'CSV').then((l) => l.slice(-2))))).flat(), 'csv', ds(161861), { slim: slimSector, v: 1, maxAgeH: 24 * 6 }),
  f('tsic', 'sector', 'https://service.mof.gov.tw/public/Data/statistic/class/tsic.csv', 'csv', ds(28483), { slim: slimTsic, v: 1, maxAgeH: 24 * 20 }),
  f('lien_A', 'lien', () => fromCatalog(121574, 'CSV'), 'csv', ds(121574), { slim: slimLienTpe }),
  f('lien_F', 'lien', 'https://data.ntpc.gov.tw/api/datasets/5a6fda8d-c383-42de-a309-67df68d85495/csv/file', 'csv', ds(124012), { slim: slimLienNtp }),
  f('lien_D', 'lien', async () => (await Promise.all([139900, 150785, 163922, 168956, 172978, 176747].map((i) => allFiles(i, 'CSV')))).flat(), 'csv', ds(176747), { slim: slimTnn, v: 2, maxAgeH: 24 * 6 }),
  f('board_L', 'board', TWSE + 't187ap11_L', 'json', ds(22811), { slim: slimBoard }),
  f('board_O', 'board', TPEX + 'mopsfin_t187ap11_O', 'json', ds(22812), { slim: slimBoard }),
  f('board_R', 'board', TPEX + 'mopsfin_t187ap11_R', 'json', ds(107015), { slim: slimBoard }),
  f('nhi_open', 'nhi', () => allFiles(26769, 'ODS', nhiYears()), 'ods', ds(26769), { slim: slimNhi, maxAgeH: 24 * 3 }),
];

/** 畫面上「資料來源」頁的分組說明。 */
export const GROUPS = [
  { id: 'listed', name: '上市、上櫃、興櫃公司基本資料', agency: '金管會證期局', page: ds(18419), note: '' },
  { id: 'mops', name: '重大訊息（設備採購、擴產與信用事件）', agency: '證交所、櫃買中心', page: 'https://mops.twse.com.tw/', note: '官方開放資料只提供當日公告，因此從開始收集那天起逐日累積。興櫃公司尚未納入。' },
  { id: 'finance', name: '最近一季資產負債表與綜合損益表', agency: '證交所、櫃買中心', page: ds(94831), note: '只含一般業；金融、保險、證券業的報表結構不同，未納入。' },
  { id: 'revenue', name: '每月營業收入', agency: '證交所、櫃買中心', page: 'https://mops.twse.com.tw/', note: '上市、上櫃與公開發行公司每月自己申報，約次月 10 日更新，未經會計師查核。官方只提供最新一個月，更早的從 2026 年 11 月起逐月累積。興櫃公司沒有開放資料。' },
  { id: 'pledge', name: '董監事持股設質比例', agency: '證交所、櫃買中心', page: 'https://openapi.twse.com.tw/', note: '官方彙總表，更新較慢，請看每筆的資料日期。' },
  { id: 'trading', name: '變更交易、管理股票與停止買賣', agency: '證交所、櫃買中心', page: 'https://openapi.twse.com.tw/', note: '' },
  { id: 'control', name: '經營權異動', agency: '證交所、櫃買中心', page: ds(31613), note: '' },
  { id: 'sfb', name: '證券法令與資訊申報裁罰', agency: '金管會證期局、證交所、櫃買中心', page: ds(22817), note: '來源只列近期案件，不是完整歷史。' },
  { id: 'gcis', name: '公司登記現況（上市櫃與興櫃）', agency: '經濟部商業發展署', page: 'https://findbiz.nat.gov.tw/', note: '每天分批更新。未上市櫃公司看公司登記資料與變更清冊。' },
  { id: 'lien', name: '動產擔保登記（設備抵押、附條件買賣）', agency: '台北市、新北市、台南市政府', page: ds(124012), note: '只有這三個市公開債務人名稱。台北、新北只列還沒到期也沒註銷的；台南沒有金額、到期日與註銷資料，以公司名稱比對。其他縣市與科學園區要到動產擔保公示查詢網站查。' },
  { id: 'board', name: '董監事持股與設質明細', agency: '證交所、櫃買中心', page: ds(22811), note: '只有上市、上櫃與興櫃公司，每月更新。' },
  { id: 'dirs', name: '全國公司董監事與持股', agency: '經濟部商業發展署', page: ds(96731), note: '每月更新，只收營業中的公司，不含訴訟代理人。沒有當董監事的股東不在裡面。公司頁會列出代表人同名的公司，但不提供直接用人名搜尋。' },
  { id: 'reg', name: '公司登記資料：登記狀態與實收資本額', agency: '經濟部商業發展署', page: ds(91681), note: '只含稅籍還在營業的公司，每週更新。不含負責人，也看不出過去曾停業或復業。' },
  { id: 'history', name: '公司設立、變更與解散清冊', agency: '經濟部商業發展署', page: ds(6048), note: '2013 年 2 月起逐月公布。每次變更只列變更後的內容，本站和前一筆比較才知道改了什麼；第一筆沒有前一筆可比。一個月內多次變更只看得到一次。' },
  { id: 'court', name: '法院裁判書（當事人是公司）', agency: '司法院', page: 'https://opendata.judicial.gov.tw/', note: '司法院約晚三個月才整批提供。以公司名稱比對當事人，不含不公開的裁判，也不含改名前的案件；當事人由程式從裁判書開頭抽出，試算時約有 1% 沒抽到；只存案由、字號與稱謂，不存自然人姓名與內文。' },
  { id: 'nhi', name: '健保投保單位成立與停歇業', agency: '衛福部健保署', page: ds(26767), note: '只取今年與去年，用統編比對；單位名稱和公司現在的名稱不同時會標出來，分公司與廠不列。公司可能有好幾個投保單位，註銷其中一個不代表沒有員工。' },
  { id: 'pccbad', name: '政府採購拒絕往來廠商', agency: '公共工程委員會', page: ds(5988), note: '只列目前仍在停權期間的廠商。這和銀行票據的「拒絕往來戶」是兩回事。政府電子採購網偶爾抓不到，請以原網站為準。' },
  { id: 'osha', name: '重大職業災害', agency: '勞動部職業安全衛生署', page: ds(126835), note: '以統編比對；早年部分案件沒有統編，不會列出。' },
  { id: 'trade', name: '出進口廠商登記', agency: '經濟部國際貿易署', page: ds(79641), note: '有登記資格不代表實際有進出口。' },
  { id: 'subsidy', name: '政府補助：傳統產業技術開發、海外市場開發', agency: '經濟部產業發展署、國際貿易署', page: ds(146650), note: '只含三項計畫，SBIR 等其他補助未納入。' },
  { id: 'award', name: '政府採購優良廠商', agency: '公共工程委員會', page: ds(6411), note: '只列獎勵期間內的廠商。' },
  { id: 'tax', name: '全國營業（稅籍）登記：營業中、停業、非營業中', agency: '財政部財政資訊中心', page: ds(9400), note: '公司組織的部分。「非營業中」清單每月更新一次。' },
  { id: 'sector', name: '同業營業額：各行業銷售額與家數', agency: '財政部統計處', page: ds(161861), note: '只有整個行業的合計，沒有個別公司的營業額。平均含商號，會被少數大公司拉高；行業分到三碼，比稅籍的營業項目粗。' },
  { id: 'shops', name: '獨資與合夥商號（營業中）', agency: '財政部財政資訊中心', page: ds(9400), note: '只有稅籍資料。商號名稱全國可以重複，所以裁罰、判決等以名稱比對的資料不接到商號。' },
  { id: 'deal', name: '不動產買賣實價登錄（近三年）', agency: '內政部', page: 'https://plvr.land.moi.gov.tw/DownloadOpenData', note: '成交後要過一段時間才會公布，最近一兩個月的筆數會偏少。單獨買賣的車位、租賃與尚未交屋的預售屋不收。官方文字備註可能有人名，只標示「另有文字備註」。' },
  { id: 'tmark', name: '註冊商標（公司持有、有效期內）', agency: '經濟部智慧財產局', page: ds(30117), note: '由新到舊分批收錄，用公司全名比對；登記在個人名下的商標不收。' },
  { id: 'food', name: '食品業者登錄（餐飲、販售與製造場所）', agency: '衛生福利部食品藥物管理署', page: ds(8938), note: '每月更新。只有做食品生意的公司，場所由業者自己登錄，可能沒更新。' },
  { id: 'plate', name: '有車牌的官方名單（清運車、毒化物運送車、幼童車）', agency: '環境部、台北市與台南市教育局', page: ds(16023), note: '收車檢查用車牌比對。只有這幾種特定用途的車，一般自用車不會在裡面；查不到不代表沒有紀錄。' },
  { id: 'car', name: '汽車、機車與貨車重置價格', agency: '金管會保險局、保險事業發展中心', page: ds(156804), note: '保險公司算保額用的新車價，由保發中心向車商蒐集，每月更新。不是中古車成交價，也可能和實際新車售價不同。' },
  { id: 'factory', name: '登記工廠名錄', agency: '經濟部產業發展署', page: ds(6569), note: '只收生產中的工廠，已歇業的不在裡面。少數被機關要求停工的會另外標示。' },
  { id: 'labor', name: '違反勞動法令事業單位', agency: '勞動部', page: 'https://announcement.mol.gov.tw/', note: '來源沒有統一編號，以公司全名比對。商號用名稱加主管縣市比對，只收對得到唯一一家的；個人不列。' },
  { id: 'moenv', name: '環境部裁罰處分', agency: '環境部', page: ds(10165), note: '只有中央環境部的裁處；地方環保局的裁處要到環境部列管污染源資料查詢系統查。' },
];
