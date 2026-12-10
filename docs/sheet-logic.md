# Anti 自動計算機 Sheet 計算邏輯

來源：Google Sheet「Anti 自動計算機_Beta_2.3_Branch 的副本」，2026-12-10 匯出。
網頁版的 `calc.js` 逐條對應以下公式，每個函式的註解都寫了它來自哪一格。

## 分頁

| 分頁 | 用途 | 網頁版 |
|---|---|---|
| 操作區 | 輸入病人資料、勾選篩選、選藥，顯示劑量與備註 | `index.html` + `script.js` |
| 資料區 | 每列一個給藥方案：抗菌譜、各腎功能區間劑量、備註、副作用 | `data.js`（由 `tools/build-data.js` 產生） |
| 工作表3 | 熱病式的詳細抗菌譜對照表（尚未被任何公式引用） | 未使用 |
| Empiric | 經驗性用藥小表（只有 Biliary tract 一列，未被引用） | 未使用 |
| antibiotics | 某次匯出殘留（`v` 被取代成 `true`，例如 "Letrueofloxacin"） | 未使用 |
| 樞紐分析表 1、dosage_form、Claude Cache | 輔助或空白 | 未使用 |

## 1. 輸入（操作區 C3:C7）

- C3 Gender：`M` / `F`
- C4 Age、C5 Weight (kg)、C6 Creatinine (mg/dL)
- C7 Dialysis：`Not under dialysis` / `H/D` / `CRRT`
- G4：身高 (cm)，只在 G3 選 Amikacin 時被用到（見第 5 節）

輸入旁的檢查（只提示，不阻擋）：

| 格 | 公式 | 意義 |
|---|---|---|
| E4 | `IF(INT(C4)<>C4, "❗❗", "✅")` | 年齡不是整數 |
| E5 | `IF(OR(C5<30, C5>150), "❗❗", "✅")` | 體重 < 30 或 > 150 |
| E6 | `IF(C6>10, "❗❗", "✅")` | Creatinine > 10 |

## 2. CrCl（操作區 C2）

```
=SWITCH(C7,
  "Not under dialysis", SWITCH(C3, "M", ((140-C4)*C5)/(72*C6),
                                   "F", 0.85*((140-C4)*C5)/(72*C6)),
  "H/D", "H/D",
  "CRRT", "CRRT")
```

Cockcroft-Gault，用實際體重；女性 × 0.85。洗腎時 C2 直接顯示洗腎狀態。顯示到小數第二位，分段用的是未四捨五入的值。
Creatinine = 0 會得到 #DIV/0!；年齡 > 140 會得到負值，落在 `<5`。

## 3. 腎功能區間（資料區 C2）

| CrCl | 使用的劑量欄 |
|---|---|
| < 5 | AB `<5` |
| 5 ~ <10 | AC `5~10` |
| 10 ~ <15 | AD `10~15` |
| 15 ~ <20 | AE `15~20` |
| 20 ~ <25 | AF `20~25` |
| 25 ~ <30 | AG `25~30` |
| 30 ~ <40 | AH `30~40` |
| 40 ~ <50 | AI `40~50` |
| 50 ~ <60 | AJ `50~60` |
| **60 ~ <90** | **AL `80~90`**（見問題 1） |
| ≥ 90 且未洗腎 | AM `Normal Renal Function` |
| H/D | AN `H/D; AD=After Dialysis` |
| CRRT | AO `CRRT` |

每個區間是「下限含、上限不含」。

## 4. 篩選（資料區 B4）

資料區 D:X 每欄對應操作區一個勾選框（資料區第 1 列的 `='操作區'!$A$10` 等）：

- Spectrum（A10:A21）：Streptococcus、MSSA、E. faecalis、E. faecium、GNB、Enterobacteriaceae、PsA.、A.b.、Anaerobic、Atypical、Stenotrophomonas m.、Candida glabrata → 資料區 D:O
- Resistance（C10:C14）：MRSA、ESBL、VRE、MDRAB、CRKP → P:T
- Penetration（C17:C19、C21）：過BBB、攝護腺炎/附睾炎、眼內炎、UTI → U:X（「Biliary tract」只有標籤，沒有勾選框）

規則：勾了的每一欄都必須「不是空白」（`v`、`+`、`++` 都算），沒勾的欄不限制，彼此是 AND。
結果是符合的列的藥名（會重複），當作 G3 下拉選單的選項。

## 5. 選藥後的顯示（操作區 F:G 欄）

- F11 劑型：`FILTER(資料區!Z, 資料區!AA = G3)`
- G11 劑量：`FILTER(XLOOKUP(資料區!C2, 區間標題, 劑量欄), 資料區!AA = G3)`
  → 顯示這個藥**所有列**的劑型與該區間劑量，包括沒有通過篩選的那幾列（例如勾 MDRAB 時，Unasyn 兩列都會出現）。
- G5「CAUTION!!」：`XLOOKUP(G3, 資料區!AA, 資料區!AP)` → 只取這個藥第一列的 OTHER 備註。
- G10「文字備註產生器」：同上，取 AQ 欄第一列。

### 體重計算的劑量

部分劑量格是公式，例如 Teicoplanin `=6*'操作區'!$C$5 & " Q12H x3 doses then " & 6*'操作區'!$C$5 & "mg Q3D"`。用到體重的列：Teicoplanin（4 列）、Daptomycin IV (Bacteremia:VRE) 的 Normal 欄、Amikacin（Loading、一天一次、一天數次）、Baktar（2 列）、Metronidazole、Voriconazole IV、Acyclovir IV。
數字接成文字時沿用 Sheets 的格式（不補零、15 位有效數字）。

### Amikacin 的肥胖調整（資料區 A7:A11）

```
A7  BMI   = IF(AND(G3="Amikacin", G4<>""), C5/(G4/100)^2, 20)
A9  IBW   = IF(G3="Amikacin", SWITCH(C3="M", 0.7*(G4-80), C3="F", 0.6*(G4-70)), "")
A11 AdjBW = A9 + 0.4*(C5 - A9)
```

只有 Amikacin「IV (一天一次)」的 `<5` 欄使用：`IF(A7>30, 3*A11 …, 3*C5 …)`。其他欄都用實際體重。

## 6. 目前 Sheet 裡值得確認的地方

網頁版**照 Sheet 原樣**實作了這些行為，測試也鎖住了它們。若要改，建議先改 Sheet，再重新匯出。

1. **60~80 欄永遠不會被用到。** 資料區 C2 的 `AND(B2<90, B2>=60)` 回傳 `$AL$2`（80~90），所以 CrCl 65 也顯示 80~90 欄的劑量。AK（60~80）欄的內容目前看不到。資料區的條件格式反而是 CrCl 60~80 標紅 AK、80~90 標紅 AL，所以作者原意很可能是分兩段，C2 少寫了一段。目前只有 Teicoplanin 兩欄不同：60~80 欄的維持劑量是 QOD，80~90 欄是 QD，所以 CrCl 60~80 的病人在 Sheet 上會看到 QD。
2. **IBW 不分性別。** A9 的 `SWITCH(C3="M", …)` 拿 TRUE/FALSE 去比數字，永遠不相等，結果一律走最後的 `0.6*(G4-70)`。男性應該是 `0.7*(G4-80)` 的話，要改成 `IF(C3="M", 0.7*(G4-80), 0.6*(G4-70))`。
3. **只有 Amikacin 的 `<5` 欄會用 AdjBW**，其他 CrCl 區間即使 BMI > 30 也用實際體重。
4. **Daptomycin 備註寫「劑量以 Ideal BW 計算」**，但劑量公式用的是實際體重（C5）。
5. **GNB、Enterobacteriaceae、A.b. 三欄整欄空白**，勾了就沒有任何藥。網頁版把這三個勾選框設為不可勾，並在覆蓋分析中略過。
6. **操作區 B8 的勾選框**會讓清單改抓資料區 C 欄，但 C 欄只有一個數字 2123，勾了清單就壞掉。網頁版沒有做這個開關（不勾任何篩選本來就會列出全部）。
7. **範圍不一致：** F11 只讀到第 114 列、G5/G10 讀到 186、B4 讀到 229、G11 讀到 231。目前資料到第 98 列所以沒事，再加 16 列以上劑型就會對不上。`tools/build-data.js` 會在超過 114 列時警告。
8. **很多藥沒有劑量資料**（整列空白）：Cefuroxime、Ceftobiprole、Cefiderocol、Doripenem、Nemonoxacin、Vancomycin (AUC/Trough)、Erythromycin、Azithromycin、Clindamycin、Colistin IV、Polymyxin B、Rifampin、Fosfomycin、Flucytosine、Isavuconazole、Amphotericin B、Ganciclovir、Peramivir。網頁版顯示「—」。
9. **CRRT 欄**多數藥是空白。
10. **Cefiderocol 的文字備註**有 `[]` 空位（「抽 [] ml 的溶液」），看起來是要填計算值但還沒做。
11. **操作區 I2:I7「What can't be covered by current regimens」**只有選藥，沒有輸出公式。網頁版右側的 Covered / Not covered 依資料區 D:T 計算：選的藥任一列有值就算覆蓋。
12. **Daptomycin 的文字備註產生器是「1」**（資料區 AQ51），看起來是誤填；網頁版照樣顯示。
13. 資料區 AR:BB 的 Toxicity（副作用）沒有在操作區顯示，網頁版目前也沒顯示，資料仍在匯出檔裡。

## 7. 重新檢查（2026-12-10）：劑型、劑量、備註

查過的範圍：所有分頁（含隱藏的 Claude Cache）、命名範圍（沒有）、資料驗證、條件格式、合併儲存格、保護範圍、儲存格註解（沒有）、檔案留言（沒有）、隱藏列欄（沒有）、Apps Script（API 讀不到 Apps Script 本身，但公式只用內建函式，除了 Claude Cache 給 `=CLAUDE` 用的快取，所以計算不依賴 Apps Script）。
原始的「Anti 自動計算機_Beta_2.3_Branch」和這份副本比對過：資料區 A1:BF240 每一格相同，操作區公式相同，只有輸入值不同。Drive 裡的 calculator.zip 是更早的原型（12 個藥、沒有劑量），沒有額外邏輯。

**劑型（資料區 Z 欄）：** 每一列就是一種劑型或適應症，例如 `PO (500/125)`、`IV (Loading)`、`IV (Extended infusion)`、`PO(XR)(Cystitis)`。Sheet 不換算劑型，只把該藥所有列列出來。網頁版一樣。dosage_form 分頁是空的。

**Loading 與維持劑量：** 全部寫在劑量格裡，Sheet 沒有另外的邏輯。
- 依體重計算：Teicoplanin（`x3 doses then …`）、Amikacin `IV (Loading)`、Voriconazole IV（`ST*2, then …`）。
- 固定文字：Amox-Clav IV、Levofloxacin、Minocycline、Tigecycline、Anidulafungin。

**劑量上限、取整到 vial 或錠劑、單位換算：** Sheet 沒有。乘出來的數字直接顯示（例如 7.5 × 34.6 = 259.5mg）。Colistin 的單位換算（1 vial = 2 百萬單位 = CMS 160mg = Colistin 66.8mg）只寫在備註裡，沒有被計算。

**透析：** 只靠 H/D（AN 欄）和 CRRT（AO 欄）兩欄的文字，例如「Q3D and AD」「於洗腎日在洗腎後給予」「+ extra … AD」。H/D 和 CRRT 不計算 CrCl。

**給醫師與給護理師的備註：** Sheet 只有兩格。
- 「CAUTION!!」（G5，資料區 AP 欄，表頭叫 OTHER）是給開藥的人看的注意事項，例如 QTc、valproate 交互作用、目標 trough。
- 「文字備註產生器」（G10，資料區 AQ 欄）照名稱是要貼進醫囑備註給護理師的文字，但整欄只有兩格有值：Cefiderocol 的泡藥步驟（有 `[]` 空位）和 Daptomycin 的「1」。
- 其他泡藥、稀釋、輸注時間的說明其實寫在 CAUTION 裡，例如 Baktar 每 5ml 加 75ml D5W、Isavuconazole 泡法、Minocycline 輸注 > 60 分鐘。
網頁版照 Sheet 分成這兩塊顯示，標題相同。

**Sheet 沒有做、看起來需要額外處理的藥：** Vancomycin（AUC/Trough）、Colistin IV、Polymyxin B、Ganciclovir IV、Amphotericin B、Cefiderocol 的劑量格都是空的，只有備註。這些通常需要 loading dose、AUC 或 mg/kg 依腎功能調整，Sheet 目前沒有任何公式，網頁版也沒有自行補上。

## 8. 網頁版多出的功能

- 手動輸入 CrCl（README 的需求）：取代 C2 的計算值；洗腎狀態仍然優先。體重仍需輸入，因為部分劑量要用。
- 可同時選多個藥。
- 自動記住上次輸入（瀏覽器 localStorage）。
- 沒有輸入體重時，體重公式的劑量顯示「需輸入體重」，而不是像 Sheet 一樣算成 0。
