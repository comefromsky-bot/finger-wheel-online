# 數指轉盤多人版

## 部署到 Render
1. 在 Mac 解壓縮專案。到 https://github.com/new 建立 finger-wheel-online 儲存庫。
2. 在儲存庫使用 Upload files，把解壓後資料夾裡的全部檔案拖入並 Commit changes。請確認儲存庫首頁可直接看到 package.json 和 server.js。
3. 到 https://dashboard.render.com 選 New → Web Service，連接上述 GitHub 儲存庫。選 Node、Root Directory 留白、Build Command 填 npm install、Start Command 填 npm start、Instance Type 選 Free。建立服務，等待 Live。
4. 開啟 Render 提供的 HTTPS 網址。選 1 或 3 分鐘並建立房間，分享房內的連結或 QR Code。大家準備好後由房主開始倒數。
5. 每人輸入暱稱、選 1～5 並送出。封盤後，房主選起點、開始數指。每人用自己的手機或獨立瀏覽器，房主也可出指。同一瀏覽器在該房間限送一次。已送出者依加入順序排列，起點算第 1 下。再玩一輪請回首頁開新房。

## 本機試玩
安裝 Node.js 後，在專案目錄執行 npm start，用瀏覽器開啟 http://localhost:3000 。部署到 Render 後可跨網路分享房間。
房間僅存在單一服務程序的記憶體中，重啟或重新部署會清除房間。房間建立約 6 小時後自動清除。
