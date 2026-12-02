# 博物館檢索系統（THE MUSEUM ARCHIVE）

## 目錄結構

- `index.html` — 主頁面
- `css/style.css` — 畫面樣式
- `js/config.js` — GitHub 同步、留言板網址設定
- `js/app.js` — 前端
- `data/archive.json` — 資料庫
- `assets/portraits/` — 大頭照（自動套用濾鏡）
- `extras/google-apps-script.gs` — 訪客留言後端

## 啟用免登入訪客留言（選用）

1. 新建 Google 試算表 → **擴充功能 → Apps Script** → 貼上 `extras/google-apps-script.gs` 並存檔。
2. **部署 → 新增部署作業 → 網頁應用程式**（執行身分「我」、存取權限「所有人」）。
3. 複製網址貼到 `js/config.js` 的 `commentsApiUrl`。
