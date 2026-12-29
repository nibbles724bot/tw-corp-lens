# 失竊查詢中繼程式

警政署的「車輛竊盜、車牌失竊資料查詢」提供參數查詢，但瀏覽器不能從別的網站讀結果。`stolen.js` 代為詢問並整理成 JSON，不記錄車牌。目前部署在 <https://stolen.nibbles724bot.workers.dev/>，改了 `stolen.js` 要重新貼上部署。

1. 到 <https://dash.cloudflare.com/> 註冊免費帳號，開 **Workers** → **Create Worker**。
2. 按 **Edit code**，把 `stolen.js` 整份貼上，按 **Deploy**。
3. 把得到的網址（`https://….workers.dev`）填進 `site/lib/plate.js` 的 `RELAY`，並加進 `site/index.html` 的 `connect-src`。

`GET /?type=A&plate=ABC-1235`（A 汽車、B 重機車、C 輕機車），只接受本站發出的查詢。回傳 `stolen: true / false`；`null` 或 HTTP 502 代表沒查到結果，不能當成沒有失竊。
