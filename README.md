# 社交心任務（React 重構版）

以《社交心任務 系統架構書 v2.1》為依據、以 `大富翁demo.html` 的玩法與視覺為基礎，用 React + TypeScript 重構的五色任務大富翁。本版新增完整的**教師後台**（題庫 CRUD、鷹架編輯、主題名稱設定、遊戲設定、JSON／CSV 匯入匯出、學習記錄、資料維護）。

## 開發

```bash
npm install
npm run dev      # 開發伺服器
npm run build    # 型別檢查 + 正式建置（輸出於 dist/）
npm run preview  # 預覽正式建置結果
```

## 專案結構

```
src/
├─ domain/          純邏輯：地圖產生、移動、抽卡、計分、鷹架、匯入驗證、健康度檢查
├─ data/            內建 A／B 卷（各 40 張任務卡）、圖示與角色頭像
├─ repositories/    localStorage 存取（存檔、自訂題庫、教師設定、學習記錄）
├─ store/           Zustand：遊戲回合狀態機
├─ components/      Board／Passport／Leaderboard／TaskCard 等遊戲端元件
├─ screens/
│   ├─ Setup / Game / Result      遊戲三個畫面
│   └─ TeacherConsole             教師後台 T-00～T-08
└─ styles/          game.css（遊戲端 Claymorphism 視覺）、teacher.css（後台介面）
```

## 教師後台

於開始頁右下角齒輪圖示進入（或 `Ctrl+Shift+T`）。預設 PIN 為 `0000`，可於「資料維護」變更或關閉。遊戲進行中無法進入後台。

## 已知簡化範圍

以下項目在架構書中列為 P2 或選用功能，本版尚未實作，供後續開發參考：

- 圖卡題（picture）的圖片上傳／壓縮管線（可透過 JSON 匯入內嵌 dataURL 圖片）
- 任務卡列印 PDF
- 編輯器每 10 秒自動草稿暫存
- 連線多人對戰（架構已預留 Repository 介面）
