# split-bill worker (segment 3)

LINE 群組分帳機器人：Cloudflare Worker + D1。純 JS（ES module），零 npm 依賴。本機測試用 Node 內建 node:sqlite 模擬 D1。

## 結構
- src/index.mjs：Worker fetch。先驗 X-Line-Signature（HMAC-SHA256，WebCrypto），再處理 events
- src/line.mjs：簽章驗證 + LineClient 介面（reply / getMemberProfile / leave；沒有 push）
- src/parse.mjs：文字轉指令（一般聊天回 null，不回覆）
- src/money.mjs：整數金額、十進位匯率（BigInt，四捨五入 half-up）、均分
- src/settle.mjs：淨額、最多 n-1 筆的貪婪轉帳
- src/service.mjs：指令處理、去重（processed_events）、審計紀錄、寫入一律 D1 batch
- src/replies.mjs：回覆轉接層（引用 ../design/flex-templates.mjs，不改設計檔）
- migrations/0001.sql：schema（audit_log 有 trigger 禁止 UPDATE/DELETE）；0002.sql：支出與還款共用 #N
- sim/：sqlite-d1.mjs（D1 替身）、simulator.mjs（簽章假事件、擷取回覆、可重播對話）、demo.txt
- test/run.mjs：全部測試
- wrangler.toml：部署設定（database_id 是佔位字串，部署前要換）

## 本機執行
    npm test              # 或 node --no-warnings test/run.mjs（需要 Node 24+，用 node:sqlite）
QA fixtures（fixtures_money.json 的 M1～M19、chat_corpus.tsv）不在 repo 裡：放進 test/fixtures/，或用 SPLIT_BILL_QA_DIR=/path/to/qa npm test 指定資料夾。缺檔時這兩段會明確印出 SKIPPED 並跳過、其餘測試照常跑，但整體以非零 exit code 結束；明知是部分測試時用 SPLIT_BILL_ALLOW_SKIP_FIXTURES=1 npm test。見 test/fixtures/README.md。
    npm run sim           # 重播 sim/demo.txt；也可 node --no-warnings sim/simulator.mjs 你的腳本.txt
腳本格式：用戶: 訊息、用戶: @postback act=undo&no=1、@redeliver（重送上一個事件）、@badsig。

## 部署步驟（尚未部署）
前提：已建立 LINE 官方帳號並啟用 Messaging API；已有 Cloudflare 帳號；電腦有 Node 20+。
所有指令都在 worker/ 資料夾裡執行。

1. 登入 Cloudflare（會開瀏覽器，由帳號本人完成）：
       npx wrangler login
2. 建立 D1 資料庫：
       npx wrangler d1 create split-bill
   輸出裡有 database_id（UUID）。打開 wrangler.toml，把 REPLACE_WITH_ID_FROM_wrangler_d1_create 換成它。
3. 套用 migration（遠端）：
       npx wrangler d1 migrations apply split-bill --remote
   會依序執行 0001.sql、0002.sql。確認：
       npx wrangler d1 execute split-bill --remote --command "SELECT name FROM sqlite_master WHERE type='table'"
   應看到 ledgers、rates、members、expenses、settlements、audit_log、processed_events。
4. 設定密鑰。兩個指令都會出現隱藏輸入框，貼上值後按 Enter。值不要寫進程式、不要貼在聊天或 commit：
       npx wrangler secret put LINE_CHANNEL_SECRET
       npx wrangler secret put LINE_CHANNEL_ACCESS_TOKEN
   來源：LINE Developers Console 的 channel。Channel secret 在 Basic settings；Channel access token 在 Messaging API 分頁（Issue）。
   程式讀的就是 env.LINE_CHANNEL_SECRET 和 env.LINE_CHANNEL_ACCESS_TOKEN。
5. 設定網頁版（LIFF）兩個 id，缺了網頁 API 會全部 401、「看帳」也不附連結：
   - 在 LINE Developers Console、與 Messaging API **同一個 provider** 下建 LINE Login channel，在它下面加 LIFF app，Endpoint URL 先填第 6 步部署後的 Worker 網址（https://split-bill.<你的子網域>.workers.dev/app），先部署一次拿到網址再回來填也可以。
   - 打開 wrangler.toml，取消 `[vars]` 註解並填入：
     - `LIFF_ID`：LIFF app 的 id，格式 `1234567890-AbCdEfGh`（Login channel 的 LIFF 分頁）。
     - `LIFF_CHANNEL_ID`：該 LINE Login channel 的 Channel ID，**純數字**（例如 `"1234567890"`）。它不是 LIFF ID，也不是 Messaging API 的 channel id，兩者不要填反。
   - 這兩個不是密鑰，放 wrangler.toml 的 [vars] 即可；Channel secret／access token 仍照第 4 步用 `wrangler secret put`，不要寫進檔案。
6. 部署：
       npx wrangler deploy
   記下網址，格式 https://split-bill.<你的子網域>.workers.dev 。若 LIFF Endpoint URL 還沒填，現在回 LINE Developers Console 補上（網址 + `/app`）。
7. LINE 設定：
   - LINE Official Account Manager：設定 → 回應設定：關閉「自動回應訊息」，開啟「Webhook」；聊天模式可保持。
   - 設定 → 帳號設定：允許「加入群組或多人聊天」（讓機器人能被邀進群組）。
   - LINE Developers Console → Messaging API：Webhook URL 填第 6 步的網址，按 Verify（應顯示 Success），開啟 Use webhook。
8. 把機器人加為好友，邀進測試群組，照下面清單檢查。

### 上線後檢查清單（smoke test）
- [ ] LINE 的 Verify 顯示 Success（代表簽章與網址正確）。
- [ ] 沒開帳時打「看帳」：回「這個群組還沒有帳本，打『開帳 名稱』開始」；打「拉麵 1500」：沒有回應。
- [ ] 「開帳 測試」：回已開帳。
- [ ] 另一位成員說一句話：沒有回應，但之後「看帳」看得到他。
- [ ] 「匯率 JPY 0.21」，再「拉麵 1250 jpy」：回 #1，約 NT$263。
- [ ] 「晚餐 3000 小明付」：付款人是小明。
- [ ] 「拉麵 1500 JPN」：回「不支援的幣別」；「拉麵 abc」「我等等 5」：沒有回應。
- [ ] 「看帳」「結算」：數字合理。
- [ ] 「刪 #1」按確定：已刪除；「紀錄」看得到。
- [ ] 按記帳確認的「記錯了，取消」：該筆取消。
- [ ] 「刪帳本」按確定：已刪除；再打「看帳」回沒有帳本；「開帳」可以重新開始。
- [ ] 私訊機器人：回說明。
- [ ] Cloudflare 後台 Workers → split-bill → Logs 沒有錯誤；D1 裡有資料。

之後更新：改程式後重跑 npm test，再 npx wrangler deploy。有新的 migration 時再跑第 3 步。

## 規則備忘（PM 定案）
- 先換算（結算幣別整數，half-up）再均分。餘數：付款人有分攤，由付款人吸收；付款人沒分攤，依加入順序從名單最早加入的人開始每人多 1 元。沒參加的付款人不分攤任何金額（阿華付「門票 1001 只有 小明 小美」，小明先加入：小明 501、小美 500、阿華 0）。
- 淨額 = 已付 − 應分擔 + 已還出 − 已收到；總和必為 0。
- 改金額沿用凍結匯率；改幣別用目前匯率；audit_log 記下使用的匯率。
- 去重：webhookEventId 與金額/審計寫在同一個 batch；已處理過的事件（含 isRedelivery）略過。
- 編號：支出和還款共用一套 #N。「刪 #N」兩種都能刪；「改 #N 金額 X」可改還款金額。
- 刪帳本：確認後軟刪除，操作紀錄保留在資料庫。沒有使用中的帳本時打「紀錄」，顯示這個群組最近一本已刪除帳本的紀錄：第一行「已刪除的帳本：<名稱>」，之後跟平常的「紀錄」一樣由新到舊列出（最多 10 筆），標題下面第一筆就是誰、何時（UTC+8）刪除帳本。群組從未開過帳本時，「紀錄」回沒有帳本的提示。
- 沒有帳本時（從未開帳，或已刪帳本）：明確指令（看帳、結算、還款、改、刪、刪帳本、匯率、結清、改名、加人、移除及其變形）回「這個群組還沒有帳本，打『開帳 名稱』開始」；記帳句型和聊天不回覆。
- 幣別不分大小寫，但只認支援清單（TWD、JPY、KRW、USD、EUR、HKD、CNY、THB）：「拉麵 1500 jpy」記成 JPY。「拉麵 1500 abc」當聊天不回覆。「拉麵 1500 JPN」（大寫、不支援）回「不支援的幣別」。其他含小寫英文的句子一律當聊天。
- 金額上限：換算成結算幣別後最多 100,000,000（1億），剛好 1億 可以。超過回「金額太大」，不寫入。適用於新支出、改 #N 金額、改 #N 幣別、還款與改還款金額。外幣還沒設匯率時，先回「還沒設定匯率」；只有數字超過安全整數範圍（9,007,199,254,740,991）才直接回「金額太大」。以 0 開頭的長數字（電話、時間）仍當聊天。
- 負數金額（拉麵 -5、改 #1 金額 -5、還款 小明 -5）回「金額要大於 0」。
- 時間顯示固定 UTC+8。LINE 顯示名稱的空白會被移除。
