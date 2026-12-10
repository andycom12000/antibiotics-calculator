/**
 * PENDING CLINICAL REVIEW: dose rules that are NOT in the Google Sheet.
 *
 * The Sheet leaves these dose cells empty. Andy asked (2026-12-10) for them
 * to be filled in from the Sheet's own notes, the drug label or a widely used
 * guideline, and will check every rule before it is relied on. Until then:
 *   - every result from here carries `pending: true` and a `source`, and the
 *     page shows it apart from Sheet-derived doses;
 *   - a rule only fills a cell the Sheet leaves empty, so once the Sheet has
 *     data for that cell, the Sheet wins.
 * Each rule, its inputs, source and assumptions are listed in
 * docs/pending-review.md.
 *
 * Works in the browser (window.AntiPending) and in Node.
 */
(function (root, factory) {
    const api = factory(root.AntiCalc || (typeof require === 'function' ? require('./calc.js') : null));
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.AntiPending = api;
})(typeof self !== 'undefined' ? self : this, function (C) {
    'use strict';

    const { NONE, HD, CRRT } = C.DIALYSIS;
    const n = (x) => C.sheetNumberToText(x);
    // "a~b" with each end worked out from the weight; one number when both ends match.
    const range = (a, b) => (n(a) === n(b) ? n(a) : `${n(a)}~${n(b)}`);

    const SOURCES = {
        vancoGuideline: 'Rybak MJ et al. Therapeutic monitoring of vancomycin for serious MRSA infections: revised consensus guideline (ASHP/IDSA/PIDS/SIDP). Am J Health-Syst Pharm 2020;77:835-864. Recommendations 9, 12, 13, 16.',
        vancoLabel: 'Vancomycin Hydrochloride for Injection, USP label (DailyMed setid 8403695c-3614-490b-9797-6c5ebcdeef9b): Patients with impaired renal function and elderly patients.',
        polymyxin: 'Tsuji BT et al. International consensus guidelines for the optimal use of the polymyxins. Pharmacotherapy 2019;39:10-39. Recommendations R8, R9, R12, R14 (colistin) and R15-R18 (polymyxin B).',
        ganciclovir: 'Ganciclovir injection label (DailyMed setid 4f8219ca-6780-4131-8962-9c3fdd0a84dd), Table 1: dose adjustment for renal impairment.',
        amphoB: 'Conventional amphotericin B (deoxycholate) label dosing, as summarized by PDR; AmBisome (liposomal amphotericin B) US prescribing information, dosage table.',
        cefiderocol: 'FETROJA (cefiderocol) US prescribing information: Tables 1-3 (dosage by CLcr, CRRT by effluent flow rate, volume to withdraw).',
    };

    // ─── Vancomycin ──────────────────────────────────────────

    // Rybak 2020 R12: loading 20–35 mg/kg actual BW, not above 3000 mg.
    const vancoLoading = (w) => `重症 LD ${range(Math.min(20 * w, 3000), Math.min(35 * w, 3000))}mg ST`;
    // Rybak 2020 R13 (dose after HD ends, thrice weekly) and R16 (CRRT).
    const vancoHD = (w) => `HD 後 LD ${n(25 * w)}mg; 之後每次 HD 後 ${n(7.5 * w)}mg (low-permeability) 或 ${n(10 * w)}mg (high-permeability); 依 HD 前濃度調整`;
    const vancoCRRT = (w) => `LD ${range(20 * w, 25 * w)}mg ST, then ${range(7.5 * w, 10 * w)}mg Q12H; 24 小時內驗血中濃度`;

    function vancoAUC({ dialysis, band, weightKg: w }) {
        if (dialysis === HD) return vancoHD(w);
        if (dialysis === CRRT) return vancoCRRT(w);
        // R9: 15–20 mg/kg Q8–12H for normal renal function (the Sheet's "Normal Renal Function" column, CrCl ≥ 90).
        if (band === 'AM') return `${vancoLoading(w)}; then ${range(15 * w, 20 * w)}mg Q8~12H, 依 AUC 400~600 調整`;
        // The guideline gives no fixed dose for reduced renal function: AUC-guided (Bayesian or two levels).
        return `${vancoLoading(w)}; 維持劑量依 AUC 400~600 決定 (指引沒有固定劑量表)`;
    }

    function vancoTrough({ dialysis, band, crcl, weightKg: w }) {
        if (dialysis === HD) return vancoHD(w);
        if (dialysis === CRRT) return vancoCRRT(w);
        // Label: usual adult dose 2 g/day as 500 mg Q6H or 1 g Q12H.
        if (band === 'AM') return '500mg Q6H 或 1g Q12H';
        // Label: initial dose no less than 15 mg/kg; daily dose about 15 × CrCl (mL/min), rounded to whole mg.
        if (crcl === null) return null;
        return `首劑至少 ${n(15 * w)}mg, then 每日約 ${n(Math.round(15 * crcl))}mg (15 × CrCl), 依 trough 調整`;
    }

    // ─── Colistin (CMS) IV ───────────────────────────────────

    // Tsuji 2019, daily CMS maintenance table by CrCl, given as two doses 12 hours apart.
    const COLISTIN_DAILY = [
        { below: 5, cba: 130, miu: 3.95 },
        { below: 10, cba: 145, miu: 4.4 },
        { below: 20, cba: 160, miu: 4.85 },
        { below: 30, cba: 175, miu: 5.3 },
        { below: 40, cba: 195, miu: 5.9 },
        { below: 50, cba: 220, miu: 6.65 },
        { below: 60, cba: 245, miu: 7.4 },
        { below: 70, cba: 275, miu: 8.35 },
        { below: 80, cba: 300, miu: 9 },
        { below: 90, cba: 340, miu: 10.3 },
        { below: Infinity, cba: 360, miu: 10.9 },
    ];
    const COLISTIN_LD = 'LD 300mg CBA (≈9 MIU) ST';
    const half = (d) => `${n(d.cba / 2)}mg CBA (≈${n(d.miu / 2)} MIU) Q12H`;

    function colistinIV({ dialysis, crcl }) {
        if (dialysis === HD) {
            return `${COLISTIN_LD}; 12~24H 後 ${half(COLISTIN_DAILY[0])}; HD 日加 40mg CBA (≈1.2 MIU, 3 小時 HD) 或 50mg CBA (≈1.6 MIU, 4 小時 HD), 於 HD 後下一劑一起給`;
        }
        if (dialysis === CRRT) return `${COLISTIN_LD}; 12~24H 後 220mg CBA (≈6.65 MIU) Q12H`;
        if (crcl === null) return null;
        const d = COLISTIN_DAILY.find(r => crcl < r.below);
        return `${COLISTIN_LD}; 12~24H 後 ${half(d)}`;
    }

    // ─── Polymyxin B IV ──────────────────────────────────────

    // Tsuji 2019 R15–R18: total body weight; no renal or RRT adjustment. 1 mg = 10,000 IU.
    function polymyxinB({ weightKg: w }) {
        return `LD ${range(2 * w, 2.5 * w)}mg (${range(20000 * w, 25000 * w)} IU) ST, then ${range(1.25 * w, 1.5 * w)}mg (${range(12500 * w, 15000 * w)} IU) Q12H; 不依腎功能調整`;
    }

    // ─── Ganciclovir IV ──────────────────────────────────────

    // Label Table 1. CrCl < 10 and hemodialysis share the last row.
    const GANCICLOVIR = [
        { atLeast: 70, induction: [5, 'Q12H'], maintenance: [5, 'QD'] },
        { atLeast: 50, induction: [2.5, 'Q12H'], maintenance: [2.5, 'QD'] },
        { atLeast: 25, induction: [2.5, 'QD'], maintenance: [1.25, 'QD'] },
        { atLeast: 10, induction: [1.25, 'QD'], maintenance: [0.625, 'QD'] },
        { atLeast: -Infinity, induction: [1.25, '每週 3 次, HD 後給'], maintenance: [0.625, '每週 3 次, HD 後給'] },
    ];

    function ganciclovir(phase) {
        return function ({ dialysis, crcl, weightKg: w }) {
            if (dialysis === CRRT) return '仿單沒有 CRRT 劑量';
            let row;
            if (dialysis === HD) row = GANCICLOVIR[GANCICLOVIR.length - 1];
            else if (crcl === null) return null;
            else row = GANCICLOVIR.find(r => crcl >= r.atLeast);
            const [mgPerKg, when] = row[phase];
            return `${n(mgPerKg * w)}mg ${when}`;
        };
    }

    // ─── Amphotericin B ──────────────────────────────────────

    // The Sheet's row does not say which product; both are shown. No renal adjustment in either label.
    function amphotericinB({ weightKg: w }) {
        return `Conventional (deoxycholate): ${range(0.25 * w, 0.3 * w)}mg QD 起始, 可加到 ${range(0.5 * w, 0.7 * w)}mg QD (至多 ${n(1 * w)}mg QD 或 ${n(1.5 * w)}mg QOD); ` +
            `Liposomal (AmBisome): ${range(3 * w, 5 * w)}mg QD`;
    }

    // ─── Cefiderocol ─────────────────────────────────────────

    // Label Table 1 (plus 2 g Q6H at CLcr ≥ 120). All doses infused over 3 hours.
    const CEFIDEROCOL = [
        { atLeast: 120, dose: 2, every: 'Q6H' },
        { atLeast: 60, dose: 2, every: 'Q8H' },
        { atLeast: 30, dose: 1.5, every: 'Q8H' },
        { atLeast: 15, dose: 1, every: 'Q8H' },
        { atLeast: -Infinity, dose: 0.75, every: 'Q12H' },
    ];
    // Label Table 3: volume to withdraw (each 1 g vial reconstituted with 10 mL gives 11.2 mL).
    const CEFIDEROCOL_VOLUME = { 2: '22.4 (2 支 vial 各抽 11.2)', 1.5: '16.8 (第 1 支抽 11.2、第 2 支抽 5.6)', 1: '11.2', 0.75: '8.4' };
    const CEFIDEROCOL_CRRT = '依 effluent 流速: ≤2 L/h 1.5g Q12H; 2.1~3 L/h 2g Q12H; 3.1~4 L/h 1.5g Q8H; ≥4.1 L/h 2g Q8H; 每劑輸注 3 小時';

    function cefiderocolChoice({ dialysis, crcl }) {
        if (dialysis === HD) return CEFIDEROCOL[CEFIDEROCOL.length - 1];
        if (dialysis === CRRT) return 'CRRT';
        if (crcl === null) return null;
        return CEFIDEROCOL.find(r => crcl >= r.atLeast);
    }

    function cefiderocol(ctx) {
        const c = cefiderocolChoice(ctx);
        if (c === null) return null;
        if (c === 'CRRT') return CEFIDEROCOL_CRRT;
        const hd = ctx.dialysis === HD ? '; HD 日於 HD 後給' : '';
        return `${n(c.dose)}g ${c.every}, 每劑輸注 3 小時${hd}`;
    }

    // 文字備註產生器 for Cefiderocol: the Sheet's text has "[]" where the volume goes.
    function cefiderocolTextNote(ctx, sheetText) {
        if (!sheetText || sheetText.indexOf('[]') === -1) return null;
        const c = cefiderocolChoice(ctx);
        if (c === null) return null;
        const volume = c === 'CRRT' ? '1.5g: 16.8 / 2g: 22.4 (2 支 vial)' : CEFIDEROCOL_VOLUME[c.dose];
        return sheetText.replace('[]', volume);
    }

    // ─── Registry ────────────────────────────────────────────

    // Keyed by the Sheet row (資料區) whose dose cells are empty.
    const DOSE_RULES = {
        26: { drug: 'Cefiderocol', rule: cefiderocol, source: SOURCES.cefiderocol, usesWeight: false },
        48: { drug: 'Vancomycin', rule: vancoAUC, source: SOURCES.vancoGuideline, usesWeight: true },
        49: { drug: 'Vancomycin', rule: vancoTrough, source: `${SOURCES.vancoLabel} HD/CRRT: ${SOURCES.vancoGuideline}`, usesWeight: true },
        69: { drug: 'Colistin (polymyxin E)', rule: colistinIV, source: SOURCES.polymyxin, usesWeight: false },
        70: { drug: 'Bobimixyn (Polymyxin B)', rule: polymyxinB, source: SOURCES.polymyxin, usesWeight: true },
        90: { drug: 'Amphotericin B', rule: amphotericinB, source: SOURCES.amphoB, usesWeight: true },
        96: { drug: 'Ganciclovir', rule: ganciclovir('induction'), source: SOURCES.ganciclovir, usesWeight: true },
        97: { drug: 'Ganciclovir', rule: ganciclovir('maintenance'), source: SOURCES.ganciclovir, usesWeight: true },
    };

    const TEXT_NOTE_RULES = {
        Cefiderocol: { rule: cefiderocolTextNote, source: SOURCES.cefiderocol },
    };

    const hasWeight = (w) => Number.isFinite(w) && w > 0;

    /**
     * Fill the Sheet's empty dose cells that have a pending rule.
     * `regs` comes from AntiCalc.regimens; `renal` from AntiCalc.renalStatus.
     */
    function fillRegimens(drug, regs, renal, inputs) {
        return regs.map(reg => {
            const r = DOSE_RULES[reg.sheetRow];
            if (!r || r.drug !== drug.name || reg.text || reg.missing || !renal.band) return reg;
            const base = { ...reg, pending: true, source: r.source };
            if (r.usesWeight && !hasWeight(inputs.weightKg)) return { ...base, text: '', missing: 'weightKg' };
            const text = r.rule({ dialysis: inputs.dialysis, band: renal.band, crcl: renal.crcl, weightKg: inputs.weightKg });
            return text ? { ...base, text } : reg;
        });
    }

    function fillTextNote(drug, notes, renal, inputs) {
        const r = TEXT_NOTE_RULES[drug.name];
        if (!r || !renal.band) return notes;
        const text = r.rule({ dialysis: inputs.dialysis, band: renal.band, crcl: renal.crcl }, notes.textNote);
        return text ? { ...notes, textNote: text, textNotePending: true, textNoteSource: r.source } : notes;
    }

    return { DOSE_RULES, TEXT_NOTE_RULES, SOURCES, fillRegimens, fillTextNote };
});
