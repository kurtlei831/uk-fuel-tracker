# UK Fuel Log · 英國入油油耗記錄 Web App

專為英國駕駛者設計嘅入油與油耗記錄 Web App，支援 **Google 帳戶安全登入與多裝置即時雲端同步**（手機、iPad、電腦即時同步車輛 Profile、入油記錄與 Dashboard／油單相片）。

## 主要功能

- **多裝置即時雲端同步**：使用 Google 帳戶一鍵登入後，你兩架或以上車輛嘅所有 Profile、入油記錄與壓縮相片會自動同步至所有裝置，並設嚴格個人擁有權存取保護。
- **多架車 Profile 管理（Car Garage）**：建立車輛品牌／型號、英國車牌（自動顯示黃牌）、油種（Unleaded E10、Super E5、Diesel B7 等）及油缸容量；隨時新增、編輯或刪除 Profile，並提供多車油耗與油費並排對比。
- **入油前後 Dashboard 拍照對比**：入油前影低剩餘油量與咪錶，入油後影低加滿後 Dashboard；支援 **左右並排** 及 **滑動拉桿（Swipe Compare）** 對比，並顯示油錶增幅及續航里程變化。
- **英國油單本地 OCR（Tesseract.js）**：影完 Tesco / Sainsbury's / Costco / Shell / BP / Asda / Esso 等油單後，自動提取油價（**p/L**）、入油量（**Litres**）、總金額（**£**）及油站名稱，並自動交叉驗算。
- **英國標準油耗與成本計算**：採用英國加侖（`1 UK gal = 4.54609 L`）計算 **UK Imperial MPG**、**每哩油費（pence / mile）** 及 **油價（pence / litre）**，附 SVG 走勢圖及 JSON／CSV 匯出匯入。

## 本地開發

```bash
npm install
npm run dev
```

## 建置與啟動

```bash
npm run build
npm start
```
