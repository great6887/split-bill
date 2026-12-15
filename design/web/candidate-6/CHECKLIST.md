# 候選 6：skill 原汁原味（活力色塊 Vibrant & Block-based）

依據：skill 產品列 #112「Expense Splitter」首推 Flat + Vibrant & Block-based；風格列 `vibrant-and-block-based` 的實作清單；`--design-system --variance 9 --motion 8` 推薦的字型 Fredoka + Nunito。
產生器：`app6.mjs`（重用候選 5 的畫面內容，只換風格層），所以候選 5 的檢查結果在這裡都還成立。下面只列這版多出來或不同的部分。

## 風格實作清單（styles.csv）
- [x] 色塊版面，區塊間距 48px（各大標題上方）
- [x] 大字 32px 以上：區塊標題 32px、餘額 72px、金額輸入 80px
- [x] 螢光色 5 色：#39FF14 綠（要收）、#FF1493 粉（要付）、#00FFFF 青、#FFAA00 橘、#BF00FF 紫；結清用 skill 產品列指定的中性灰
- [x] 背景有持續移動的幾何圖紋（點＋斜線，18 秒一圈）
- [x] 捲動吸附（scroll-snap proximity）
- [~] 對比 7:1 以上：黑字配螢光綠 15.5、青 16.8、橘 11.0；**粉色塊上的小字只有 5.8:1**（大字達 AAA，小字只達 AA）。紫色只用在圖表和頭像，不放文字段落。
- [x] 幾何圖形裝飾（色塊右上圓形、右下三角形）
- [x] 轉場 250ms、進場依序浮現 500ms

## Pre-Delivery Checklist 重跑
- [x] 7 頁 × 320／375／667／768 × 字級 100／150／200% × 淺／深 = 168 組，沒有橫向捲動
- [x] reduced-motion：背景圖紋、進場動畫、捲動吸附、轉場全部關閉
- [x] 深色模式色塊保持螢光（黑字），底色 #0A0A0A；次要文字 8.6:1
- [x] 一畫面一個實心主要按鈕（黑底白字）；中間＋為外框圓鈕
- [x] 圖示仍是單色線條 SVG
- [x] 正負金額：淺色 #00661A 7.2:1／#B0005A 7.0:1；深色 #39FF14／#FF5CAD

## 和團隊規則或效能的取捨
- 字型已內嵌：Fredoka 42 KB＋Nunito 21 KB（woff2，只留用到的拉丁字元與數字，base64 寫進 f-app.html），整個檔案 154 KB，不連任何外部網址。斷網測試兩個字型都是 loaded。
- 中文字仍是系統字（Fredoka／Nunito 沒有中文字）。

## 順手修正
- 候選 5 的圓餅 class `.dn2` 和結算頁「已還」列撞名，害那一列變成圓圈；兩版都改名成 `.donut`。
