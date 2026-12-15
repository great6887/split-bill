# 分帳 App 畫面規範（候選 5，覆寫 MASTER.md）

> 這份覆寫 `../MASTER.md`。MASTER 是 ui-ux-pro-max 依「Expense Splitter / Bill Split」產生的原始輸出；其中的 landing page 區塊（Product Demo + Features）不適用本 App，以本頁為準。
> 畫面原型：`design/web/candidate-5/f-app.html`（產生器 `app5.mjs`）

## 風格（skill 產品列 #112）
- Flat Design + Vibrant & Block-based，輔以 Swiss 的留白與對齊
- 無陰影；用色塊和 1px 線分層；150ms 顏色轉場；按下時只變透明度（不縮放、不位移）
- 字型：Inter → 系統無襯線（PingFang TC / Noto Sans TC），數字一律 `tabular-nums`
- 字級用 rem（跟著系統字級放大），已測到 200% 不爆版

## 顏色 tokens
| token | 淺色 | 深色 | 用途 |
|---|---|---|---|
| --bg | #FFFFFF | #09090B | 頁面底 |
| --sf | #F4F4F5 | #18181B | 卡片、輸入框 |
| --tx | #18181B | #FAFAFA | 主文字 (17.7 / 19.1:1) |
| --mt | #52525B | #A1A1AA | 次要文字 (7.0 / 6.9:1 on sf) |
| --ln | #E4E4E7 | #3F3F46 | 分隔線（裝飾用，不承載資訊）|
| --pri | #18181B | #FAFAFA | 唯一主要按鈕 |
| --g / --gi | #10B981 / #052E16 | 同左 | 要收的色塊 (5.9:1) |
| --r / --ri | #FEE2E2 / #7F1D1D | #3B0A0A / #FECACA | 要付的色塊 (8.2 / 11.8:1) |
| --pos / --neg | #047857 / #DC2626 | #34D399 / #F87171 | 正負金額 (≥4.8:1) |
| --k1…k6 | 綠/藍/琥珀/粉/紫/灰 | 同左 | 分類色（圓餅、分類圖示）|

## 版面
- 手機單欄，最大寬 430px 置中；左右 16px；間距 4/8 系統（8/12/16/24）
- 圓角：色塊 28px、卡片 20px、輸入 14px、膠囊 999px
- 底部分頁列 5 格：總覽／明細／＋記一筆／結算／紀錄；帳本切換放左上（次要導覽）
- 固定列（分頁列、儲存列）都加 `env(safe-area-inset-bottom)`；內容底部留 120px 不被遮住

## 團隊硬規則
1. 一個畫面只有一個實心主要按鈕（中間＋是外框圓鈕，屬導覽，不算主要按鈕）
2. 圖示：單色線條 SVG，24px 視窗、線寬 1.8；尺寸只用 16 / 20 / 24
3. 分類用圓餅（甜甜圈）圖，中間寫總花費；旁邊每類都直接寫名稱＋金額＋百分比，不只靠顏色
4. 總覽最上面是個人化摘要（「小明，大家要還你 NT$8,400」）
5. 有「更動紀錄」頁：時間軸、依人／類型篩選、來源標籤、刪除項目可展開看原內容

## 互動與無障礙
- 觸控目標 ≥44px，相鄰 ≥8px；`touch-action: manipulation`
- 篩選膠囊、分類格、付款人都是 `<button aria-pressed>`；群組有 `role=group` + 名稱
- 裝飾圖示 `aria-hidden`；純圖示按鈕有 `aria-label`；每頁有 `h1`（視覺隱藏）
- `prefers-reduced-motion` 時關閉轉場
