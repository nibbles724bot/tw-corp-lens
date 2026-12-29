// 發布前替網頁、樣式與程式的網址加上版本號（?v=…）。
// GitHub Pages 會讓瀏覽器暫存 10 分鐘；沒有版本號時，手機可能拿到新網頁配舊樣式，版面就會亂掉。
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';

const V = '(?:\\?v=[\\w-]+)?';
/** 改寫一個檔案的內容；重複執行只會換掉版本號。 */
export function stamp(file, text, v) {
  if (file.endsWith('.html')) return text.replace(new RegExp(`((?:href|src)=")((?!https?:|data:|#)[^"?]+\\.(?:js|json|css|webmanifest|png))${V}"`, 'g'), `$1$2?v=${v}"`);
  if (file.endsWith('.js')) return text.replace(new RegExp(`(from ')(\\.\\.?/[^'?]+\\.js)${V}'`, 'g'), `$1$2?v=${v}'`);
  return text;
}

if (import.meta.filename === process.argv[1]) {
  const root = process.argv[2] ?? join(import.meta.dirname, '../site'), v = process.argv[3] ?? Date.now().toString(36);
  const files = ['index.html', 'app.js', ...(await readdir(join(root, 'lib'))).map((f) => `lib/${f}`)];
  for (const f of files) { const p = join(root, f); await writeFile(p, stamp(f, await readFile(p, 'utf8'), v)); }
  console.log(`版本號 ${v}，共 ${files.length} 個檔`);
}
