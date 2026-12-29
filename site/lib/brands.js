// 品牌名和公司名不同時，常見的經營公司。本站整理，不是官方資料；只用來提示，不自動帶入。
import { nameKey } from './normalize.js';

const LIST = [
  ['22555003', '7-11', '7-ELEVEN', '7ELEVEN', '小7'], ['16097091', '星巴克', 'STARBUCKS'], ['12411160', '麥當勞', "MCDONALD'S", 'MCDONALDS'],
  ['97161500', '肯德基', 'KFC'], ['23928945', '摩斯', '摩斯漢堡', 'MOS BURGER'], ['16740494', '全聯', '全聯福利中心'], ['96972798', '好市多', 'COSTCO'],
  ['27617149', '85度C', '85C'], ['16606102', 'PCHOME'], ['53926705', 'FOODPANDA', '熊貓外送'], ['84309586', 'IKEA', '宜家'], ['25117554', 'UNIQLO', '優衣庫'],
  ['83076928', 'UBER EATS', 'UBER'], ['84598349', '104', '104人力銀行'], ['84630426', '王品', '王品牛排', '西堤', '陶板屋'], ['86125275', '鼎泰豐'], ['16446274', '高鐵', '台灣高鐵'],
];
const BY = new Map(LIST.flatMap(([ban, ...names]) => names.map((n) => [nameKey(n), ban])));
export const brandBan = (q) => BY.get(nameKey(q)) ?? '';
export const BRAND_BANS = LIST.map((x) => x[0]);
