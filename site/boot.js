// 網頁程式沒有跑起來時的保險：剛好碰到換版，或網路漏掉一個檔，畫面會一直停在「載入資料中」。
// 自動重新載入一次；還是不行就說明原因並給按鈕，不讓人一直等。
(() => {
  const up = () => 'up' in document.documentElement.dataset, KEY = 'boot';
  const again = () => location.replace(`${location.pathname}?r=${Date.now()}${location.hash}`); // 換網址才不會又拿到暫存的舊網頁
  const say = (t) => {
    const p = document.querySelector('#view .loading'); if (!p || p.nextElementSibling) return;
    const d = document.createElement('div'), b = document.createElement('button'), m = document.createElement('p');
    d.className = 'wrap'; m.textContent = t; b.textContent = '重新載入'; b.onclick = again; d.append(m, b); p.after(d);
  };
  let done = false;
  const broken = () => {
    if (up() || done) return; done = true;
    let last = 0; try { last = +sessionStorage.getItem(KEY) || 0; sessionStorage.setItem(KEY, Date.now()); } catch { last = Date.now(); }
    if (Date.now() - last > 60e3) setTimeout(again, 1500); else say('網頁沒有完整載入，可能正在更新版本。請等一分鐘再重新載入。');
  };
  // 程式檔下載失敗或新舊版本不合，都會在這裡收到
  addEventListener('error', (e) => { if (!e.target?.tagName || e.target.tagName === 'SCRIPT') broken(); }, true);
  setTimeout(() => say('比平常久。可能是網路比較慢，可以再等一下，或重新載入。'), 8000);
})();
// 直接打開公司頁、收車檢查或成交行情時，先開始下載那一頁的資料，不必等程式跑起來。
(() => {
  const v = new URL(document.currentScript.src).search, [, page, id] = location.hash.split('/'), n = /^\d{8}$/.test(id) ? +id.slice(-3) : -1;
  const files = page === 'c' && n >= 0 ? [...['shard', 'biz', 'tax', 'dirs'].map((d) => `${d}/${n}.json.gz`), 'titles.json', 'peers.json'] : page === 'car' ? ['car/all.json.gz', 'car/plates.json.gz'] : page === 'deal' ? ['deals.json'] : [];
  for (const f of files) { const l = document.createElement('link'); l.rel = 'preload'; l.as = 'fetch'; l.crossOrigin = 'anonymous'; l.href = `data/${f}${v}`; document.head.append(l); }
})();
