# 待臨床確認的劑量規則

這些規則**不是來自 Google Sheet**。Sheet 裡這幾列的劑量格全是空的，2026-12-10 依 Andy 的要求補上，等 Andy 或藥師逐條確認。

- 程式在 `pending-rules.js`，和照 Sheet 移植的 `calc.js` 分開。
- 網頁上這些劑量旁邊會有紫色「待確認」標籤和虛線底線，滑鼠移上去會顯示出處。
- 只會填 Sheet 空著的格子。Sheet 之後有資料時，Sheet 優先；`tests/pending-rules.test.js` 也會在那時失敗，提醒回來檢查。
- 「CrCl」指網頁上顯示的 CrCl（Sheet 的 Cockcroft-Gault，用實際體重），或手動輸入的值。「體重」指輸入的體重（實際體重）。
- 數字和 Sheet 一樣直接乘出來，不取整到 vial 或錠劑（Vancomycin Trough 的每日量除外，見下）。

確認方式：每個藥看「規則」和「範例」，有問題直接改 `pending-rules.js` 或告訴我。確認後可以把該藥的規則搬進 Sheet，或把「待確認」標籤拿掉。

---

## 1. Vancomycin IV (AUC)（資料區第 48 列）

**出處：** Rybak MJ et al. *Am J Health-Syst Pharm* 2020;77:835-864（ASHP/IDSA/PIDS/SIDP 修訂共識），建議 9、12、13、16。

**規則：**
| 狀況 | 劑量 |
|---|---|
| 非透析，CrCl ≥ 90（Sheet 的 Normal 欄） | 重症 LD 20~35 mg/kg（上限 3000 mg）ST；之後 15~20 mg/kg Q8~12H，依 AUC 400~600 調整 |
| 非透析，CrCl < 90 | 重症 LD 同上；維持劑量依 AUC 決定（指引沒有固定劑量表） |
| H/D | HD 後 LD 25 mg/kg；之後每次 HD 後 7.5 mg/kg（low-permeability）或 10 mg/kg（high-permeability） |
| CRRT | LD 20~25 mg/kg ST，之後 7.5~10 mg/kg Q12H；24 小時內驗血中濃度 |

**假設與要確認的地方：**
- 「Normal」用 Sheet 的 CrCl ≥ 90 界線，指引本身沒有定義。
- LD 只寫「重症」，指引是「可以考慮」，不是每個人都給。
- 指引還有「HD 最後 60~90 分鐘內給」的劑量（LD 30/35 mg/kg，維持 7.5~10 / 10~15 mg/kg），沒有放進來。
- 肥胖病人指引建議 LD 20~25 mg/kg、每日通常不超過 4500 mg，沒有另外處理。

**範例（60 kg）：** CrCl 95 → `重症 LD 1200~2100mg ST; then 900~1200mg Q8~12H`；100 kg → LD `2000~3000mg`（上限）；H/D → `HD 後 LD 1500mg; 之後每次 HD 後 450mg 或 600mg`；CRRT → `LD 1200~1500mg ST, then 450~600mg Q12H`。

## 2. Vancomycin IV (Trough)（第 49 列）

**出處：** Vancomycin Hydrochloride for Injection, USP 仿單（DailyMed setid 8403695c-3614-490b-9797-6c5ebcdeef9b）「Patients with impaired renal function」；H/D、CRRT 同第 1 項的 Rybak 2020。

**規則：**
| 狀況 | 劑量 |
|---|---|
| 非透析，CrCl ≥ 90 | 500 mg Q6H 或 1 g Q12H（仿單成人一般劑量 2 g/day） |
| 非透析，CrCl < 90 | 首劑至少 15 mg/kg；之後每日約 15 × CrCl mg（取整到 mg），依 trough 調整 |
| H/D、CRRT | 同第 1 項 |

**假設與要確認的地方：**
- 仿單的表是 Moellering 公式（CrCl 100 → 1545 mg/24h），這裡用仿單文字的「約 15 倍 CrCl」。
- 2020 指引已不建議只用 trough 監測。這一列是照 Sheet 保留「Trough」這個劑型。
- 仿單在無尿時寫「1000 mg 每 7~10 天」，這裡 H/D 改用 Rybak 2020 的 HD 劑量。

**範例（60 kg）：** CrCl 50 → `首劑至少 900mg, then 每日約 750mg (15 × CrCl)`。

## 3. Colistin (polymyxin E) IV（第 69 列）

**出處：** Tsuji BT et al. International consensus guidelines for the optimal use of the polymyxins. *Pharmacotherapy* 2019;39:10-39，R8、R9、R12、R14 與維持劑量表。Sheet 備註的換算（1 vial = 2 百萬單位 = CMS 160mg = Colistin 66.8mg）沒有用來計算，只留在 CAUTION。

**規則：** LD 300 mg CBA（約 9 MIU）ST，12~24 小時後開始維持劑量，每日量分兩次 Q12H。

| CrCl | mg CBA/day | MIU/day | 每劑 Q12H |
|---|---|---|---|
| < 5 | 130 | 3.95 | 65 mg CBA |
| 5~<10 | 145 | 4.40 | 72.5 |
| 10~<20 | 160 | 4.85 | 80 |
| 20~<30 | 175 | 5.30 | 87.5 |
| 30~<40 | 195 | 5.90 | 97.5 |
| 40~<50 | 220 | 6.65 | 110 |
| 50~<60 | 245 | 7.40 | 122.5 |
| 60~<70 | 275 | 8.35 | 137.5 |
| 70~<80 | 300 | 9.00 | 150 |
| 80~<90 | 340 | 10.3 | 170 |
| ≥ 90 | 360 | 10.9 | 180 |
| H/D | 130（非 HD 日） | 3.95 | 65；HD 日加 40 mg CBA（3 小時 HD）或 50 mg CBA（4 小時 HD），和 HD 後下一劑一起給 |
| CRRT | 440 | 13.3 | 220 |

**假設與要確認的地方：**
- 指引建議 CrCl 用**校正體重**估算；網頁的 CrCl 用實際體重。肥胖病人的維持劑量可能偏高。
- 表中第一列在指引是「CrCl 0」，這裡當作 < 5。
- 只顯示 mg CBA 和 MIU，沒有換成 vial 數。

**範例：** CrCl 45 → `LD 300mg CBA (≈9 MIU) ST; 12~24H 後 110mg CBA (≈3.325 MIU) Q12H`；CRRT → `220mg CBA (≈6.65 MIU) Q12H`。

## 4. Bobimixyn (Polymyxin B) IV（第 70 列）

**出處：** Tsuji 2019，R15~R18。

**規則：** LD 2~2.5 mg/kg（實際體重）ST，之後 1.25~1.5 mg/kg Q12H，每劑輸注 1 小時。不依腎功能或透析調整。1 mg = 10,000 IU（依指引成對列出的數字推得）。

**要確認的地方：** 指引說肥胖病人不設 mg 上限，但 > 200 mg 的經驗有限；這裡沒有上限。

**範例（60 kg）：** `LD 120~150mg (1200000~1500000 IU) ST, then 75~90mg (750000~900000 IU) Q12H`。

## 5. Ganciclovir IV induction / maintenance（第 96、97 列）

**出處：** Ganciclovir injection 仿單（DailyMed setid 4f8219ca-6780-4131-8962-9c3fdd0a84dd），Table 1。

**規則：**
| CrCl | Induction | Maintenance |
|---|---|---|
| ≥ 70 | 5 mg/kg Q12H | 5 mg/kg QD |
| 50~69 | 2.5 mg/kg Q12H | 2.5 mg/kg QD |
| 25~49 | 2.5 mg/kg QD | 1.25 mg/kg QD |
| 10~24 | 1.25 mg/kg QD | 0.625 mg/kg QD |
| < 10 或 H/D | 1.25 mg/kg 每週 3 次，HD 後給 | 0.625 mg/kg 每週 3 次，HD 後給 |
| CRRT | 仿單沒有 | 仿單沒有 |

**假設與要確認的地方：**
- 仿單沒說用哪種體重，這裡用實際體重。
- 仿單的區間是整數（50~69、70 以上），CrCl 69.5 這裡算進 50~69。
- 維持劑量仿單另有「6 mg/kg QD，每週 5 天」的選項，沒有放進來。
- CRRT 顯示「仿單沒有 CRRT 劑量」，需要時請提供院內用法。

**範例（60 kg）：** CrCl 80 → `300mg Q12H` / `300mg QD`；CrCl 30 → `150mg QD` / `75mg QD`；H/D → `75mg 每週 3 次, HD 後給` / `37.5mg …`。

## 6. Amphotericin B（第 90 列）

**出處：** 傳統劑型（deoxycholate）仿單劑量（PDR 摘要）；AmBisome 美國仿單劑量表。

**規則：** Sheet 這一列沒寫是哪一種劑型，所以兩種都列：
- Conventional：0.25~0.3 mg/kg QD 起始，可加到 0.5~0.7 mg/kg QD，至多 1 mg/kg QD 或 1.5 mg/kg QOD。
- Liposomal（AmBisome）：3~5 mg/kg QD。
- 兩者仿單都沒有依腎功能調整，所以每個 CrCl 區間和透析都一樣。

**要確認的地方：**
- 院內用的是哪一種？確定後可以只留一種。
- 傳統劑型仿單建議先給 1 mg test dose，這裡沒寫。AmBisome 的經驗性治療（3 mg/kg）和 HIV 隱球菌腦膜炎（6 mg/kg）沒有分開列。
- 兩種劑型不能以 mg 對 mg 互換。傳統劑型的仿單警語：處方超過 1.5 mg/kg 時要再確認產品和劑量。

**範例（60 kg）：** `Conventional (deoxycholate): 15~18mg QD 起始, 可加到 30~42mg QD (至多 60mg QD 或 90mg QOD); Liposomal (AmBisome): 180~300mg QD`。

## 7. Cefiderocol（第 26 列）與它的文字備註產生器

**出處：** FETROJA 美國仿單，Table 1~3。

**規則：** 每劑輸注 3 小時。
| 狀況 | 劑量 |
|---|---|
| CrCl ≥ 120 | 2 g Q6H |
| 60~<120 | 2 g Q8H |
| 30~<60 | 1.5 g Q8H |
| 15~<30 | 1 g Q8H |
| < 15 或 H/D | 0.75 g Q12H（H/D 日於 HD 後給） |
| CRRT | 依 effluent 流速：≤ 2 L/h 1.5 g Q12H；2.1~3 L/h 2 g Q12H；3.1~4 L/h 1.5 g Q8H；≥ 4.1 L/h 2 g Q8H |

**文字備註產生器：** Sheet 的泡藥說明寫「抽 [] ml」。依仿單 Table 3 填入要抽的量：2 g → 22.4（2 支 vial 各抽 11.2）；1.5 g → 16.8（第 1 支抽 11.2、第 2 支抽 5.6）；1 g → 11.2；0.75 g → 8.4。CRRT 時兩種可能劑量都列出。

**要確認的地方：**
- 網頁沒有 CRRT 流速欄位，所以 CRRT 只列出整張表。需要的話可以加一個流速輸入。
- Sheet 原文說「注入一內含 100 mL 的 0.9% 生理食鹽水袋」，2 g 要用兩支 vial，原文沒寫，這裡在括號裡補上。

**範例：** CrCl 45 → `1.5g Q8H, 每劑輸注 3 小時`，備註變成「…抽 16.8 (第 1 支抽 11.2、第 2 支抽 5.6) ml的溶液…」。
