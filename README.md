# UK Fuel Log · 英國入油油耗記錄 Web App

專為英國駕駛者設計嘅輕量級入油與油耗記錄 Web App（支援 PWA 加至手機主畫面），全部資料及相片安全儲存於本地瀏覽器（IndexedDB），透過 GitHub Pages 即可免費託管使用。

## 主要功能

- **多架車 Profile 管理（Car Garage）**：建立車輛品牌／型號、英國車牌（自動格式化顯示黃牌）、油種（Unleaded E10、Super E5、Diesel B7 等）及油缸容量；隨時新增、編輯或刪除 Profile，並提供多車油耗與油費並排對比。
- **入油前後 Dashboard 拍照對比**：入油前影低剩餘油量與咪錶，入油後影低加滿後 Dashboard；支援 **左右並排** 及 **滑動拉桿（Swipe Compare）** 對比，並顯示油錶增幅及續航里程變化。
- **英國油單本地 OCR（Tesseract.js）**：影完 Tesco / Sainsbury's / Costco / Shell / BP / Asda / Esso 等油單後，自動於瀏覽器內進行灰階對比強化與 OCR 識別，提取：
  - 油價（**p/L**，支援 `139.9p` 或 `£1.399/L`）
  - 入油量（**Litres**）
  - 總金額（**£**）
  - 油站與油種
  - 並自動交叉驗算 `總額 ≈ 公升數 × 油價`（改任何兩項會自動計出第三項）。
- **英國標準油耗與成本計算**：
  - **UK Imperial MPG**（採用英國加侖 `1 UK gal = 4.54609 L`）
  - **每哩油費（pence / mile）**
  - **每公升油價（pence / litre）**
  - 支援 Full-to-Full Tank 精準計算（跨多次入油亦會正確合併中間半缸記錄）、Trip Miles 輸入及 SVG 走勢圖。
- **資料備份與匯出**：支援匯出／匯入完整 JSON（含相片）、輕量 JSON 及 CSV 表格。

## 本地開發

```bash
npm install
npm run dev
```

## 建置與 GitHub Pages 自動部署

本專案已內置 [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml)，每當推送至 `main` 分支時會自動建置並部署至 GitHub Pages。
