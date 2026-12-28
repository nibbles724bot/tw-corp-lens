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

/** 逐月檔案取最新的第 n 個。目錄的排列順序會變，所以看說明欄的年月，不看位置。 */
export const latestMonth = (dist, n = 0) => dist.filter((x) => x.resourceFormat === 'CSV' && /\d{4}年\d{2}月/.test(x.resourceDescription ?? '')).sort((a, b) => b.resourceDescription.localeCompare(a.resourceDescription))[n]?.resourceDownloadUrl;
async function dissolvedUrl(n) {
  const r = await fetch('https://data.gov.tw/api/v2/rest/dataset/6049', { signal: AbortSignal.timeout(30e3) });
  const u = latestMonth((await r.json()).result.distribution, n);
  if (!u) throw new Error('解散清冊目錄裡找不到月份檔');
  return u;
}

export function withKey(url, key) {
  if (!key?.trim()) return url;
  const u = new URL(url); u.searchParams.set('api_key', key.trim());
  return u.href;
}

const f = (id, group, url, type, page, extra = {}) => ({ id, group, url, type, page, ...extra });
export const FILES = [
  f('co_L', 'listed', TWSE + 't187ap03_L', 'json', ds(18419)),
  f('co_O', 'listed', TPEX + 'mopsfin_t187ap03_O', 'json', ds(25036)),
  f('co_R', 'listed', 'https://mopsfin.twse.com.tw/opendata/t187ap03_R.csv', 'csv', ds(28568)),
  f('ann_L', 'mops', TWSE + 't187ap04_L', 'json', ds(18415)),
  f('ann_O', 'mops', TPEX + 'mopsfin_t187ap04_O', 'json', ds(18418)),
  f('bs_L', 'finance', TWSE + 't187ap07_L_ci', 'json', ds(94831)),
  f('is_L', 'finance', TWSE + 't187ap06_L_ci', 'json', ds(91998)),
  f('bs_O', 'finance', TPEX + 'mopsfin_t187ap07_O_ci', 'json', ds(91967)),
  f('is_O', 'finance', TPEX + 'mopsfin_t187ap06_O_ci', 'json', ds(94853)),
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
  f('tax_A', 'tax', 'https://eip.fia.gov.tw/data/BGMOPEN1.zip', 'taxzip', ds(9400)),
  f('tax_X', 'tax', 'https://eip.fia.gov.tw/data/BGMOPEN1X.csv', 'taxcsv', ds(75140)),
  f('tax_Y', 'tax', 'https://eip.fia.gov.tw/data/BGMOPEN1Y.csv', 'taxcsv', ds(75141), { maxAgeH: 24 * 20 }),
  // 目錄上的金鑰是所有人共用，每日 5,000 次常被用完；有設 MOENV_API_KEY 就用自己的。
  f('moenv', 'moenv', async () => withKey(await fromCatalog(10165, 'JSON'), process.env.MOENV_API_KEY), 'json', ds(10165)),
  f('diss_0', 'registry', () => dissolvedUrl(0), 'csv', ds(6049)),
  f('diss_1', 'registry', () => dissolvedUrl(1), 'csv', ds(6049)),
];

/** 畫面上「資料來源」頁的分組說明。 */
export const GROUPS = [
  { id: 'listed', name: '上市、上櫃、興櫃公司基本資料', agency: '金管會證期局', page: ds(18419), note: '' },
  { id: 'mops', name: '重大訊息（設備採購、擴產與信用事件）', agency: '證交所、櫃買中心', page: 'https://mops.twse.com.tw/', note: '官方開放資料只提供當日公告，因此從開始收集那天起逐日累積。興櫃公司尚未納入。' },
  { id: 'finance', name: '最近一季資產負債表與綜合損益表', agency: '證交所、櫃買中心', page: ds(94831), note: '只含一般業；金融、保險、證券業的報表結構不同，未納入。' },
  { id: 'pledge', name: '董監事持股設質比例', agency: '證交所、櫃買中心', page: 'https://openapi.twse.com.tw/', note: '官方彙總表，更新較慢，請看每筆的資料日期。' },
  { id: 'trading', name: '變更交易、管理股票與停止買賣', agency: '證交所、櫃買中心', page: 'https://openapi.twse.com.tw/', note: '' },
  { id: 'control', name: '經營權異動', agency: '證交所、櫃買中心', page: ds(31613), note: '' },
  { id: 'sfb', name: '證券法令與資訊申報裁罰', agency: '金管會證期局、證交所、櫃買中心', page: ds(22817), note: '來源只列近期案件，不是完整歷史。' },
  { id: 'gcis', name: '公司登記現況（上市櫃與興櫃）', agency: '經濟部商業發展署', page: 'https://findbiz.nat.gov.tw/', note: '每天分批更新。未上市櫃公司請到商工登記公示資料查詢。' },
  { id: 'registry', name: '公司解散登記清冊', agency: '經濟部商業發展署', page: ds(6049), note: '只收最近兩個月並逐月累積，不含更早的解散，也不含廢止或撤銷。' },
  { id: 'tax', name: '全國營業（稅籍）登記：營業中、停業、非營業中', agency: '財政部財政資訊中心', page: ds(9400), note: '只收公司組織，獨資與合夥商號未納入。「非營業中」清單每月更新一次。' },
  { id: 'factory', name: '登記工廠名錄', agency: '經濟部產業發展署', page: ds(6569), note: '只收生產中的工廠，已歇業的不在裡面。' },
  { id: 'labor', name: '違反勞動法令事業單位', agency: '勞動部', page: 'https://announcement.mol.gov.tw/', note: '來源沒有統一編號，以公司全名比對。個人商號不列。' },
  { id: 'moenv', name: '環境部裁罰處分', agency: '環境部', page: ds(10165), note: '只有中央環境部的裁處；地方環保局的裁處要到環境部列管污染源資料查詢系統查。' },
];
