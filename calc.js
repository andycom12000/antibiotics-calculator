/**
 * Calculation logic of the "Anti 自動計算機" Google Sheet, ported as-is.
 *
 * Every rule here mirrors a formula in the Sheet. The cell each rule comes
 * from is named in its comment, so the two can be compared side by side.
 * Known quirks of the Sheet are reproduced on purpose and marked "SHEET QUIRK";
 * change them in the Sheet first, then here, so the two never disagree.
 *
 * Works in the browser (window.AntiCalc) and in Node (require('./calc.js')).
 */
(function (root, factory) {
    const api = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.AntiCalc = api;
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const DIALYSIS = Object.freeze({ NONE: 'Not under dialysis', HD: 'H/D', CRRT: 'CRRT' });

    // 資料區 row 2, columns AB..AO.
    const BAND_COLUMNS = ['AB', 'AC', 'AD', 'AE', 'AF', 'AG', 'AH', 'AI', 'AJ', 'AK', 'AL', 'AM', 'AN', 'AO'];

    // ─── Number formatting ───────────────────────────────────

    /**
     * Number → text the way Sheets does when a number is joined with "&":
     * no thousands separator, no trailing zeros, 15 significant digits
     * (so 7.5 * 62.3 shows as 467.25, not 467.24999999999994).
     */
    function sheetNumberToText(n) {
        if (!Number.isFinite(n)) return String(n);
        return String(Number(n.toPrecision(15)));
    }

    /** 操作區!C2 is displayed with two decimals ("12.50"). */
    function formatCrcl(n) {
        return Number.isFinite(n) ? n.toFixed(2) : '';
    }

    // ─── Renal function ──────────────────────────────────────

    /**
     * 操作區!C2:
     * =SWITCH($C$7, "Not under dialysis",
     *     SWITCH($C$3, "M", ((140-$C$4)*$C$5)/(72*$C$6),
     *                  "F", 0.85*((140-$C$4)*$C$5)/(72*$C$6)),
     *   "H/D", "H/D", "CRRT", "CRRT")
     *
     * Returns a number for "Not under dialysis", the dialysis label otherwise.
     * Returns null when the result would be a Sheets error (#DIV/0!, #N/A)
     * or an input is missing.
     */
    function crclCell({ sex, age, weightKg, creatinine, dialysis }) {
        if (dialysis === DIALYSIS.HD || dialysis === DIALYSIS.CRRT) return dialysis;
        if (dialysis !== DIALYSIS.NONE) return null;
        if (![age, weightKg, creatinine].every(Number.isFinite)) return null;
        if (creatinine === 0) return null; // #DIV/0!
        const base = ((140 - age) * weightKg) / (72 * creatinine);
        if (sex === 'M') return base;
        if (sex === 'F') return 0.85 * base;
        return null; // #N/A
    }

    /**
     * 資料區!C2 — picks the dosage column for the CrCl in 資料區!B2 (= 操作區!C2):
     *   <5 AB · 5~10 AC · 10~15 AD · 15~20 AE · 20~25 AF · 25~30 AG
     *   30~40 AH · 40~50 AI · 50~60 AJ · 60~90 AL · ≥90 AM (only if not on dialysis)
     *   H/D AN · CRRT AO
     *
     * SHEET QUIRK: the 60~90 branch returns $AL$2 ("80~90"), so column AK
     * ("60~80") is never shown, even for a CrCl of 65.
     *
     * Returns the column letter, or null where the Sheet gives #N/A.
     */
    function bandColumn(crcl, dialysis) {
        if (typeof crcl === 'number' && Number.isFinite(crcl)) {
            if (crcl < 5) return 'AB';
            if (crcl < 10) return 'AC';
            if (crcl < 15) return 'AD';
            if (crcl < 20) return 'AE';
            if (crcl < 25) return 'AF';
            if (crcl < 30) return 'AG';
            if (crcl < 40) return 'AH';
            if (crcl < 50) return 'AI';
            if (crcl < 60) return 'AJ';
            if (crcl < 90) return 'AL'; // SHEET QUIRK, see above
            if (dialysis === DIALYSIS.NONE) return 'AM';
        }
        if (dialysis === DIALYSIS.HD) return 'AN';
        if (dialysis === DIALYSIS.CRRT) return 'AO';
        return null;
    }

    /**
     * Whole renal step, as the page needs it.
     * manualCrcl is a page feature (not in the Sheet): it replaces 操作區!C2
     * when the patient is not on dialysis; dialysis still wins, as in the Sheet.
     */
    function renalStatus(inputs) {
        const { dialysis, manualCrcl } = inputs;
        let cell;
        if (dialysis === DIALYSIS.NONE && manualCrcl !== undefined && manualCrcl !== null) {
            cell = Number.isFinite(manualCrcl) ? manualCrcl : null;
        } else {
            cell = crclCell(inputs);
        }
        const isDialysis = typeof cell === 'string';
        return {
            crcl: typeof cell === 'number' ? cell : null,
            display: isDialysis ? cell : (cell === null ? '' : formatCrcl(cell)),
            isDialysis,
            band: cell === null ? null : bandColumn(cell, dialysis),
        };
    }

    /**
     * 操作區!E4:E6 — the ❗❗ marks beside the inputs.
     *   E4 = IF(INT($C$4)<>$C$4, "❗❗", "✅")
     *   E5 = IF(OR($C$5<30, $C$5>150), "❗❗", "✅")
     *   E6 = IF($C$6>10, "❗❗", "✅")
     * They warn only; nothing is blocked.
     */
    function inputWarnings({ age, weightKg, creatinine }) {
        return {
            age: Number.isFinite(age) && Math.floor(age) !== age,
            weightKg: Number.isFinite(weightKg) && (weightKg < 30 || weightKg > 150),
            creatinine: Number.isFinite(creatinine) && creatinine > 10,
        };
    }

    // ─── Body size (used by Amikacin) ────────────────────────

    /**
     * 資料區!A7  BMI  = IF(AND(操作區!G3="Amikacin", 操作區!G4<>""), C5/(G4/100)^2, 20)
     * 資料區!A9  IBW  = IF(G3="Amikacin", SWITCH(C3="M", 0.7*(G4-80), C3="F", 0.6*(G4-70)), "")
     * 資料區!A11 AdjBW = A9 + 0.4*(C5 - A9)
     * (操作區!G4 holds the height in cm; 操作區!C5 the weight.)
     *
     * SHEET QUIRK: the SWITCH in A9 compares TRUE/FALSE with a number, which
     * never matches, so it always falls through to its last argument:
     * IBW = 0.6 × (height − 70) for men and women alike.
     */
    function bodyMetrics({ sex, weightKg, heightCm, drugName }) {
        void sex; // see SHEET QUIRK above: the Sheet's result does not depend on sex
        const isAmikacin = drugName === 'Amikacin';
        const hasHeight = Number.isFinite(heightCm);
        const bmi = isAmikacin && hasHeight ? weightKg / Math.pow(heightCm / 100, 2) : 20;
        const ibw = isAmikacin && hasHeight ? 0.6 * (heightCm - 70) : null;
        const adjustedBW = ibw === null ? null : ibw + 0.4 * (weightKg - ibw);
        return { bmi, ibw, adjustedBW };
    }

    // ─── Dose cell formulas ──────────────────────────────────
    //
    // A small evaluator for the formula subset used in 資料區!AB4:AO240:
    // numbers, "text", &, *, >, (…), IF(…, …, …) and three cell references.

    const REFERENCES = {
        "'操作區'!$C$5": 'weightKg',
        '$A$7': 'bmi',
        '$A$11': 'adjustedBW',
    };

    function tokenize(src) {
        const tokens = [];
        let i = 0;
        while (i < src.length) {
            const ch = src[i];
            if (/\s/.test(ch)) { i++; continue; }
            if (ch === '"') {
                let j = i + 1, s = '';
                while (j < src.length) {
                    if (src[j] === '"' && src[j + 1] === '"') { s += '"'; j += 2; continue; }
                    if (src[j] === '"') break;
                    s += src[j++];
                }
                if (j >= src.length) throw new Error('Unclosed string in ' + src);
                tokens.push({ type: 'str', value: s });
                i = j + 1;
                continue;
            }
            const num = /^\d+(\.\d+)?/.exec(src.slice(i));
            if (num) { tokens.push({ type: 'num', value: Number(num[0]) }); i += num[0].length; continue; }
            const ref = Object.keys(REFERENCES).find(r => src.startsWith(r, i));
            if (ref) { tokens.push({ type: 'ref', value: REFERENCES[ref] }); i += ref.length; continue; }
            if (src.startsWith('IF', i) && /\s*\(/.test(src.slice(i + 2, i + 4))) { tokens.push({ type: 'if' }); i += 2; continue; }
            if ('&*>(),'.includes(ch)) { tokens.push({ type: ch }); i++; continue; }
            throw new Error(`Unsupported formula syntax at "${src.slice(i, i + 20)}" in ${src}`);
        }
        return tokens;
    }

    function parseFormula(formula) {
        const src = formula.replace(/^\s*=/, '');
        const tokens = tokenize(src);
        let pos = 0;
        const peek = () => tokens[pos];
        const take = (type) => {
            const t = tokens[pos];
            if (!t || t.type !== type) throw new Error(`Expected ${type} in ${formula}`);
            pos++;
            return t;
        };
        // Sheets precedence (low → high): comparison, &, *
        function comparison() {
            let left = concat();
            while (peek() && peek().type === '>') { pos++; left = { op: '>', left, right: concat() }; }
            return left;
        }
        function concat() {
            let left = product();
            while (peek() && peek().type === '&') { pos++; left = { op: '&', left, right: product() }; }
            return left;
        }
        function product() {
            let left = atom();
            while (peek() && peek().type === '*') { pos++; left = { op: '*', left, right: atom() }; }
            return left;
        }
        function atom() {
            const t = peek();
            if (!t) throw new Error('Unexpected end of ' + formula);
            if (t.type === 'num' || t.type === 'str') { pos++; return { lit: t.value }; }
            if (t.type === 'ref') { pos++; return { ref: t.value }; }
            if (t.type === '(') { pos++; const e = comparison(); take(')'); return e; }
            if (t.type === 'if') {
                pos++; take('(');
                const cond = comparison(); take(',');
                const then = comparison(); take(',');
                const otherwise = comparison(); take(')');
                return { op: 'IF', cond, then, otherwise };
            }
            throw new Error(`Unexpected ${t.type} in ${formula}`);
        }
        const ast = comparison();
        if (pos !== tokens.length) throw new Error('Trailing tokens in ' + formula);
        return ast;
    }

    function toText(v) { return typeof v === 'number' ? sheetNumberToText(v) : String(v); }
    function toNumber(v) {
        if (typeof v === 'number') return v;
        if (v === '' || v === null) return 0;
        const n = Number(v);
        if (Number.isNaN(n)) throw new Error('#VALUE!');
        return n;
    }

    function evalAst(node, ctx) {
        if ('lit' in node) return node.lit;
        if ('ref' in node) {
            const v = ctx[node.ref];
            if (v === undefined || v === null || !Number.isFinite(v)) {
                const err = new Error('missing ' + node.ref);
                err.missing = node.ref;
                throw err;
            }
            return v;
        }
        switch (node.op) {
            case '&': return toText(evalAst(node.left, ctx)) + toText(evalAst(node.right, ctx));
            case '*': return toNumber(evalAst(node.left, ctx)) * toNumber(evalAst(node.right, ctx));
            case '>': return toNumber(evalAst(node.left, ctx)) > toNumber(evalAst(node.right, ctx));
            case 'IF': return evalAst(node.cond, ctx) ? evalAst(node.then, ctx) : evalAst(node.otherwise, ctx);
        }
        throw new Error('Unknown node');
    }

    const astCache = new Map();
    function evaluateFormula(formula, ctx) {
        if (!astCache.has(formula)) astCache.set(formula, parseFormula(formula));
        return toText(evalAst(astCache.get(formula), ctx));
    }

    /**
     * One dose cell → { text } or { missing: 'weightKg' } when the formula
     * needs a value that was not entered. Empty cells give { text: '' }.
     */
    function doseText(cell, ctx) {
        if (!cell) return { text: '' };
        if (cell.t !== undefined) return { text: cell.t };
        try {
            return { text: evaluateFormula(cell.f, ctx) };
        } catch (e) {
            if (e.missing) return { text: '', missing: e.missing };
            throw e;
        }
    }

    // ─── Filtering ───────────────────────────────────────────

    /**
     * 資料區!B4 — the list behind the drug dropdowns:
     * FILTER($AA$4:$AA$229, one condition per filter column D..X), where an
     * unticked filter matches every row and a ticked one keeps rows whose
     * cell in that column is not empty ("v", "+" and "++" all count).
     * A drug is listed when any of its rows passes.
     *
     * (The Sheet's other branch, IF('操作區'!$B$8=TRUE, ARRAYFORMULA($C$4:$C$220)),
     * points at column C, which holds only the number 2123, so it is not ported.)
     */
    function rowPasses(row, filterColumns) {
        return filterColumns.every(col => {
            const v = row.coverage[col];
            return v !== undefined && v !== null && v !== '';
        });
    }

    function filterDrugs(drugs, filterColumns) {
        return drugs.filter(d => d.rows.some(r => rowPasses(r, filterColumns)));
    }

    /**
     * 操作區!G11 / H11 — every row of the chosen drug (not only the rows that
     * passed the filter), with its route (Z) and the dose in the band column:
     *   G11 = FILTER('資料區'!$Z$4:$Z$114, '資料區'!$AA$4:$AA$114=$G$3)
     *   H11 = FILTER(XLOOKUP('資料區'!$C$2, '資料區'!$AB$2:$AO$2, '資料區'!$AB$4:$AO$231),
     *                '資料區'!$AA$4:$AA$231=$G$3)
     */
    function regimens(drug, band, ctx) {
        const metrics = bodyMetrics({ ...ctx, drugName: drug.name });
        const fullCtx = { weightKg: ctx.weightKg, bmi: metrics.bmi, adjustedBW: metrics.adjustedBW };
        return drug.rows.map(r => ({
            sheetRow: r.row,
            route: r.route,
            ...(band ? doseText(r.doses[band], fullCtx) : { text: '' }),
        }));
    }

    /**
     * 操作區!G5  = XLOOKUP($G$3, '資料區'!$AA$4:$AA$186, '資料區'!$AP$4:$AP$186)   (label F5 "CAUTION!!")
     * 操作區!G10 = XLOOKUP($G$3, '資料區'!$AA$4:$AA$186, '資料區'!$AQ$4:$AQ$186)   (label F10 = 資料區!AQ2)
     * XLOOKUP returns the first row of the drug only.
     */
    function drugNotes(drug) {
        const first = drug.rows[0] || {};
        return { caution: first.other || '', textNote: first.textNote || '' };
    }

    // ─── Coverage gaps (操作區 I2: "What can't be covered by current regimens") ─

    /**
     * For the chosen drugs, which pathogen columns have an entry in any of
     * their rows. Columns with no entry for any drug in the whole Sheet
     * (e.g. GNB) are left out, since the Sheet holds no data for them.
     */
    function coverage(allDrugs, chosen, pathogenFilters) {
        const strength = { '': 0, v: 1, '+': 1, '++': 2 };
        const withData = pathogenFilters.filter(f => allDrugs.some(d => d.rows.some(r => r.coverage[f.column])));
        const covered = [], uncovered = [];
        for (const f of withData) {
            const values = chosen.flatMap(d => d.rows.map(r => r.coverage[f.column] || '')).filter(Boolean);
            if (values.length === 0) { uncovered.push(f); continue; }
            const best = values.reduce((a, b) => ((strength[b] || 1) > (strength[a] || 1) ? b : a));
            covered.push({ ...f, level: best });
        }
        const noData = pathogenFilters.filter(f => !withData.includes(f));
        return { covered, uncovered, noData };
    }

    return {
        DIALYSIS,
        BAND_COLUMNS,
        sheetNumberToText,
        formatCrcl,
        crclCell,
        bandColumn,
        renalStatus,
        inputWarnings,
        bodyMetrics,
        parseFormula,
        evaluateFormula,
        doseText,
        rowPasses,
        filterDrugs,
        regimens,
        drugNotes,
        coverage,
    };
});
