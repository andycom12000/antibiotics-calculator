# Antibiotics Dosage Calculator

這個計算機會根據多重過濾條件，提供建議的抗生素施打劑量及建議。
[原始資料參考表單](https://docs.google.com/spreadsheets/d/1EuLjXpxsH09rv67WEvhjbKCvarg31_GrjJXeJnY4Ok0/edit?gid=1812450353#gid=1812450353)

## 計算機的結構

計算機是純前端頁面，不需要後端就能使用：

- `calc.js`：Sheet 的計算邏輯（CrCl、腎功能區間、篩選、體重劑量公式），每條規則都註明來自哪一格。
- `data.js`：由 Sheet 的「資料區」自動產生，不要手動修改。
- `script.js`：頁面互動。
- `pending-rules.js`：Sheet 劑量格空白、依仿單或指引補上的規則（Vancomycin、Colistin IV、Polymyxin B、Ganciclovir IV、Amphotericin B、Cefiderocol），**尚待臨床確認**，網頁上標示「待確認」。說明見 [docs/pending-review.md](docs/pending-review.md)。
- 邏輯說明與 Sheet 待確認事項：[docs/sheet-logic.md](docs/sheet-logic.md)

### 更新資料

1. 改 Google Sheet。
2. 用 Sheets API 匯出「資料區」`A1:BF240`（`includeGridData=true`，欄位 `userEnteredValue,formattedValue`），存成 `tools/sheet-export/data-area.json`。
3. `node tools/build-data.js`
4. `node --test tests/*.test.js`：測試會把每一格劑量和 Sheet 自己算出的值比對。

`backend/` 與 `admin.html` 目前不供計算機使用，資料也還是 2024 年的舊版。

## 基本使用流程

- 提供計算CrCl值所需的基本資訊(或是直接提供CrCl)
- 選取當前是否有洗腎(Dialysis)
- 勾選病原菌及抗藥性篩選 (可多選)
- 選取篩選出適合的抗生素種類 (可多選)
- 顯示選取的抗生素建議施打劑量及文字備註

## 細節需求

- 若有選洗腎狀態，則將CrCl計算值的框框改為顯示洗腎狀態的值，並將底色改為黃色
- 參照原表單將抗生素分類，可用底色區分或做成兩階清單
- 紀錄查詢歷史，自動帶入所有欄位的值(cookie? 後端?)
- 要有可以直接輸入CrCl值的地方，參照目前版本的做法
- 輸入框加入驗證/限制
    - 年齡只能輸入正整數
    - 體重 < 30 或 > 150要上色warning
    - Creatine > 10 要上色warning
- RWD要確認手機不會跑版

## 待新增功能

### 反查抗菌譜

- 獨立開另一個頁面
- 選取多個抗生素
- 根據選擇顯示那些菌株有被cover哪些沒有

### 權限系統

- 要有一般user及管理員兩種身分組
    - 一般user只能查詢
    - 管理員可以在後台維護資料

### 後臺系統

- 管理員可以點進後台系統
- 後台需要可以匯入抗生素 (by excel?)
- 可以手動在後台上編輯資料
    - 可以勾選抗菌譜/抗藥性
    - 新增/編輯/刪除抗生素
    - 新增/編輯/刪除抗菌譜/抗藥性/抗生素種類?
    - 編輯文字備註
    - 修改抗生素種類的底色