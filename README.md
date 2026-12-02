# 博物館檢索系統（THE MUSEUM ARCHIVE）

純靜態、零建置、**無須 GitHub Actions** 即可直接部署至 GitHub Pages 的世界觀檔案庫。

## 目錄結構

- `index.html` — 主頁面
- `css/style.css` — 惡靈古堡實體檔案紙張與終端機待機畫面樣式
- `js/config.js` — GitHub 同步與留言板網址設定（只需填這支檔案）
- `js/app.js` — 前端系統核心（閱讀、排序、直接編輯、GitHub 同步）
- `data/archive.json` — 完整世界觀資料庫（已收錄全部 154 份檔案與草稿）
- `assets/portraits/` — 放置人事檔案大頭照（自動套用黑白泛黃老照片濾鏡）
- `extras/google-apps-script.gs` — 免費免登入訪客留言後端程式碼

## 一、部署至 GitHub Pages（免 Actions）

1. 在 GitHub 建立一個公開 Repository（例如 `museum-archive`）。
2. 將本資料夾內的所有檔案上傳至 `main` 分支根目錄。
3. 到 Repository 的 **Settings → Pages → Build and deployment**：
   - Source 選 **Deploy from a branch**
   - Branch 選 **`main`** / **`/(root)`**，按 Save。
4. 約 1 分鐘後即可透過 `https://<你的帳號>.github.io/<repo名稱>/` 開啟！

## 二、開啟「A」網頁直接編輯並同步（訪客零權限）

1. 先編輯 `js/config.js`，填入你的 `githubOwner` 與 `githubRepo`。
2. 到 GitHub → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**：
   - Repository access 選 **Only select repositories**（只勾選這個檔案庫）
   - Permissions → **Contents** 選 **Read and write**
   - 產生後複製 `github_pat_...`。
3. 打開你的網站，點右上角 **`[A]`** 貼上 Token 登入。
4. 修改完點上方 **「儲存並同步 GitHub」** 就會直接寫回 `data/archive.json` 並自動更新網站！

## 三、啟用免登入訪客留言（選用）

1. 新建 Google 試算表 → **擴充功能 → Apps Script** → 貼上 `extras/google-apps-script.gs` 並存檔。
2. 點右上角 **部署 → 新增部署作業 → 網頁應用程式**（執行身分「我」、存取權限「所有人」）。
3. 複製網址貼到 `js/config.js` 的 `commentsApiUrl`。
