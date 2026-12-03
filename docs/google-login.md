# 老師用 Google 登入、紀錄寫進老師的試算表

平台只是練習的殼。老師用 Google 登入後，平台在老師自己的雲端硬碟建立「社交心任務學習紀錄」試算表：

- 「學習紀錄」：每次作答一列（只有遊戲代號與作答，不含姓名、聲音或開放題原文）。
- 「學生名單」：老師從 A2 起一列填一個代號，開房時自動帶入，學生加入時點選自己的代號。
- 「學生摘要」：以公式自動統計。

權限只有 `openid`（認得是同一位老師）與 `https://www.googleapis.com/auth/drive.file`（只能使用平台自己建立的檔案，看不到老師雲端硬碟的其他檔案）。`drive.file` 是 Google 歸類的非敏感權限。

## 運作方式

```text
老師按「用 Google 登入」 → Google 同意畫面 → /api/auth/google/callback
  → 伺服器用授權碼換 token（PKCE），只取 Google 帳號編號（sub）
  → 該老師的 Teacher（Durable Object）加密保存 refresh token，第一次登入時建立試算表
  → 這台裝置拿到簽章的登入 cookie（30 天，只含 sub）
老師開房 → 房間記下是哪位老師 → 大廳讀「學生名單」
學生作答 → 房間保存一份（24 小時，可下載 CSV） → Teacher 佇列 → 約 15 秒一批寫入試算表
```

- 寫入用 Sheets API `values.append`，以 `RAW` 寫入，學生填的文字不會被當成公式。
- 寫入失敗就保留，以 1、2、4……最多 30 分鐘的間隔重試。寫入結果不確定（逾時、Google 5xx）時，下次先讀「學習紀錄」A 欄核對事件編號，不會重複一列。
- 老師在 Google 帳戶移除平台授權後，寫入暫停、紀錄保留；老師重新登入後自動補寫。
- 「登出這台裝置」只清掉這台裝置的登入狀態。「解除與 Google 的連結」會撤銷授權、刪除平台保存的資料；試算表留在老師的雲端硬碟。
- Sheets API 每個 Google Cloud 專案每分鐘 300 次寫入（所有老師共用），所以每位老師的紀錄累積約 15 秒才寫一次。同時上課的班級很多時，可到 Cloud Console 申請提高配額。

## 平台管理者設定（一次）

1. 在 Google Cloud Console 建立專案，啟用「Google Sheets API」。
2. 「Google 驗證平台 → 品牌」：填應用程式名稱、支援電子郵件、首頁與隱私權政策網址（`/privacy`，原始檔在 `public/privacy.html`，改資料處理方式時要一起改）、授權網域。沒填首頁與隱私權政策，「發布應用程式」按鈕不能按。
3. 「目標對象」：使用者類型選「外部」。測試期間只有加進「測試使用者」的帳號能登入，而且授權 7 天後失效；正式給老師用前要「發布應用程式」。
   正式站的專案（`social-monopoly-516607`，在 Cyclone 的個人 Google 帳號）已於 2026-12-03 發布為「實際運作中」。
4. 「資料存取」：只加 `openid` 與 `.../auth/drive.file` 兩個範圍。
5. 「用戶端 → 建立用戶端 → 網頁應用程式」，已授權的重新導向 URI 填 `https://<網站網域>/api/auth/google/callback`。Google 只接受 https（`http://localhost` 例外）。
   目前正式網站是 `https://social-monopoly.cyclonetw-4d7.workers.dev`（Worker 在學校的 Cloudflare 帳號；自訂網域必須和 Worker 在同一個 Cloudflare 帳號，所以沒有用個人帳號的網域）。
   `workers.dev` 的子網域無法在 Search Console 證明擁有權，所以不做品牌驗證：只用非敏感權限的應用程式仍可發布，同意畫面只顯示網域、不顯示名稱與標誌。有網友回報 Google 不接受 `workers.dev` 當重新導向網址；若這一步被拒，改用和 Worker 同帳號的自訂網域。
6. 把設定交給 Worker。用戶端編號不是秘密，其餘三項用 secret，不要寫進 `wrangler.jsonc` 或 git：

   ```sh
   pnpm exec wrangler secret put GOOGLE_CLIENT_ID
   pnpm exec wrangler secret put GOOGLE_CLIENT_SECRET
   pnpm exec wrangler secret put SESSION_KEY   # 隨機字串，至少 32 字元，簽登入 cookie
   pnpm exec wrangler secret put TOKEN_KEY     # 另一組隨機字串，加密 refresh token
   ```

   四項都設好，開房頁才會出現「用 Google 登入」；缺任何一項就維持「紀錄只保存在房間 24 小時」。更換 `SESSION_KEY` 會讓所有老師需要重新登入；更換 `TOKEN_KEY` 會讓已保存的授權失效，老師要重新登入。

## 本機測試

`scripts/mock-google-server.mjs` 是模擬的 Google（同意畫面直接放行、Sheets API 存在記憶體）。`DEV_GOOGLE_ORIGIN` 只接受本機位址，正式環境不要設定。

```sh
node scripts/mock-google-server.mjs 8799 local-client
pnpm build:worker
pnpm exec wrangler dev --port 8787 \
  --var DEV_GOOGLE_ORIGIN:http://127.0.0.1:8799 --var GOOGLE_CLIENT_ID:local-client \
  --var GOOGLE_CLIENT_SECRET:x --var SESSION_KEY:<32 字以上> --var TOKEN_KEY:<32 字以上>
```

`GET http://127.0.0.1:8799/_state` 可看模擬試算表的內容。單元測試在 `server/google.test.mjs`。
