# 社交心任務（React版）

社交技巧桌遊：擲骰子、走格子、抽題卡，在遊戲裡練習和人相處的方法。3D 棋盤、動物棋子、注音字型與語音朗讀，同一台輪流玩與每人一台的跨裝置房間共用同一套規則（`server/game.mjs`）。

## 開發

```bash
pnpm install --frozen-lockfile --ignore-scripts
pnpm run dev      # 開發伺服器
pnpm run build    # 前端建置檢查（正式站用 pnpm run build:worker 再 wrangler deploy）
pnpm test         # 遊戲規則與骰面驗證
```

## 專案結構

```
src/
├─ domain/          棋盤幾何、主題、題庫登錄與健康度檢查、動物棋子
├─ data/            內建 A／B 卷（示範題庫）
├─ lib/             語音朗讀、注音字型
├─ screens/
│   ├─ Setup        首頁與同一台輪流玩的開局設定
│   └─ Online       3D 棋盤、遊戲畫面（兩種玩法共用）、跨裝置房間
└─ styles/          game.css
server/             遊戲規則、跨裝置房間（Cloudflare Workers ＋ Durable Objects）、Google 試算表寫入
```

## 同一台輪流玩（試玩版）

題目可以用內建的 A、B 卷，或老師自己的 Google 試算表（[說明頁](public/sheet-guide.html)：設成知道連結的任何人可檢視，用「套組」欄分組，瀏覽器直接向 Google 讀取，不用登入）。全部在瀏覽器裡執行，不呼叫平台伺服器。可以輸入玩家名字、選回合數；作答紀錄只存在這台裝置的這一局，結算時從選單下載 CSV。舊版的本機教師後台（PIN 0000、自訂題庫、本機學習記錄）已移除，老師自訂題庫與平台題庫的規劃見 [題庫與後台規劃](docs/plans/2026-12-03-question-bank.md)。

## 已知簡化範圍

以下項目在架構書中列為 P2 或選用功能，本版尚未實作，供後續開發參考：

- 圖卡題（picture）的選項圖片
- 任務卡列印 PDF
## 跨裝置連線

教師開房、學生用自己的裝置和代號加入。每間房間預設可有 10 位學生，教師另有觀察席。學生輪流擲骰、選擇答案或口頭分享，教師在自己的畫面給回饋。房間狀態保留 24 小時。

本機以 Cloudflare Wrangler 啟動完整版：

```bash
pnpm run build:worker
wrangler dev
```

在網頁點「進入跨裝置房間」。用不同瀏覽器工作階段分別開教師與學生畫面。可執行 `node server/smoke.mjs http://127.0.0.1:8787` 驗證十人入座、同步遊玩與重連。

正式部署使用 `wrangler.jsonc`，在有 Workers 與 SQLite Durable Objects 權限的 Cloudflare 帳號部署。調整 `vars.PLAYER_LIMIT` 後重新部署會改變新房間的容量。舊房間保留原本的容量。GitHub Actions（`.github/workflows/ci.yml`）只在 PR 與 main 上跑測試和建置，不部署；沒有 GitHub Pages 版。

詳見[跨裝置房間驗收規劃](docs/plans/online-rooms.md)。

## 授權

© 2026 Cyclone。本專案分兩部分授權：

| 部分 | 範圍 | 授權 |
| --- | --- | --- |
| 程式 | 程式碼、版面、文件（題目與插圖以外的全部） | [GNU AGPL-3.0](LICENSE) 或更新版本 |
| 教學內容與插圖 | 題目 `src/data/deckA.json`、`src/data/deckB.json`，情境圖 `public/scenes/`，背景圖 `src/assets/bg-cats.jpg` | [CC BY-NC-SA 4.0](LICENSE-CONTENT)（姓名標示－非商業性－相同方式分享） |

- 可以：免費使用、fork、修改，拿去自己的班級或學校用。
- 程式（AGPL）：改過的程式只要公開分享，或架成網站讓別人使用，就要用 AGPL 公開完整原始碼，並保留原作者署名。
- 題目與插圖（CC BY-NC-SA）：要署名 Cyclone、附上本 repo 連結並說明改了什麼；不能用於營利，例如收費課程、販售或付費服務；改過的內容公開時用同樣授權。
- 自己架站時，請保留網站上指向原始碼的連結（隱私權政策頁的「原始碼與授權」）。

React、three.js、zustand 等第三方套件維持各自的授權（MIT）。想做授權範圍以外的使用，請先聯絡作者。
