# QA fixtures（不在 repo 裡）

`npm test` 會找這個資料夾裡的兩個檔案：

- `fixtures_money.json` — 金額情境 M1～M19（04 測試計畫 A 節）
- `chat_corpus.tsv` — 聊天語料

這兩個檔案目前不在 repo 裡。沒有它們時，`npm test` 會明確印出
`SKIPPED SECTIONS: ...` 並跳過這兩段，其餘測試照常跑，但**整體以非零
exit code 結束**（跳過不算通過，CI 不能因此綠燈）。明知是部分測試、仍要
讓它以 0 結束時，明確設定：

    SPLIT_BILL_ALLOW_SKIP_FIXTURES=1 npm test

要跑完整版，二選一：

1. 把兩個檔案放進這個資料夾（`worker/test/fixtures/`），或
2. 用環境變數指到檔案所在的資料夾：
   `SPLIT_BILL_QA_DIR=/path/to/split-bill-qa npm test`
