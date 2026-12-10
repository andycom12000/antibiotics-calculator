'use strict';
// Run with: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const AntiCalc = require('../calc.js');
const DATA = require('../data.js');
const { build, readGrid } = require('../tools/build-data.js');

const EXPORT = path.join(__dirname, '..', 'tools', 'sheet-export', 'data-area.json');
const SNAPSHOT = require('./fixtures/operation-area-snapshot.json');
const { NONE, HD, CRRT } = AntiCalc.DIALYSIS;
const drug = (name) => DATA.drugs.find(d => d.displayName === name);

// ─── 1. Checked against values the Sheet itself computed ─────

test('data.js matches the Sheet export (rebuild gives the same data)', () => {
    const rebuilt = build(readGrid(EXPORT));
    assert.deepEqual(rebuilt.drugs, DATA.drugs);
    assert.deepEqual(rebuilt.filters, DATA.filters);
    assert.deepEqual(rebuilt.bands, DATA.bands);
});

test('every dose cell (82 rows × 14 columns) equals the Sheet’s own result at the exported inputs', () => {
    // At export: weight 60 kg, no height entered, so 資料區!A7 (BMI) = 20.
    const grid = readGrid(EXPORT);
    const ctx = { weightKg: 60, bmi: 20, adjustedBW: null };
    let checked = 0;
    for (const d of DATA.drugs) {
        for (const r of d.rows) {
            const sheetRow = grid[r.row - 1].cells;
            for (const col of AntiCalc.BAND_COLUMNS) {
                const expected = sheetRow[col] ? sheetRow[col].value : '';
                const got = AntiCalc.doseText(r.doses[col], ctx).text;
                assert.equal(got, expected, `資料區!${col}${r.row}`);
                checked++;
            }
        }
    }
    assert.equal(checked, 82 * 14);
});

test('CrCl and band at the exported inputs equal 操作區!C2 and 資料區!C2', () => {
    const i = SNAPSHOT.inputs;
    const s = AntiCalc.renalStatus({ sex: i.C3_gender, age: i.C4_age, weightKg: i.C5_weightKg, creatinine: i.C6_creatinine, dialysis: i.C7_dialysis });
    assert.equal(s.display, SNAPSHOT.outputs.C2_crcl);
    assert.equal(s.display, SNAPSHOT.data_area.B2);
    const band = DATA.bands.find(b => b.column === s.band);
    assert.equal(band.label, SNAPSHOT.data_area.C2);
});

test('input marks at the exported inputs equal 操作區!E4:E6', () => {
    const i = SNAPSHOT.inputs;
    const w = AntiCalc.inputWarnings({ age: i.C4_age, weightKg: i.C5_weightKg, creatinine: i.C6_creatinine });
    const mark = (b) => (b ? '❗❗' : '✅');
    assert.equal(mark(w.age), SNAPSHOT.outputs.E4_age_mark);
    assert.equal(mark(w.weightKg), SNAPSHOT.outputs.E5_weight_mark);
    assert.equal(mark(w.creatinine), SNAPSHOT.outputs.E6_creatinine_mark);
});

test('Teicoplanin view equals 操作區!G5, G10, F11 and G11 at export', () => {
    const i = SNAPSHOT.inputs;
    const s = AntiCalc.renalStatus({ sex: i.C3_gender, age: i.C4_age, weightKg: i.C5_weightKg, creatinine: i.C6_creatinine, dialysis: i.C7_dialysis });
    const d = drug(i.G3_drug);
    const regs = AntiCalc.regimens(d, s.band, { sex: i.C3_gender, weightKg: i.C5_weightKg, heightCm: null });
    assert.deepEqual(regs.map(r => r.route), SNAPSHOT.outputs.F11_routes);
    assert.deepEqual(regs.map(r => r.text), SNAPSHOT.outputs.G11_doses);
    const notes = AntiCalc.drugNotes(d);
    assert.equal(notes.caution, SNAPSHOT.outputs.G5_caution);
    assert.equal(notes.textNote, SNAPSHOT.outputs.G10_text_note);
});

test('a second Sheet view (original Branch sheet: F, 71 y, 34.6 kg, Cr 0.58, Ciprofloxacin) matches', () => {
    const snap = require('./fixtures/operation-area-original-branch.json');
    const i = snap.inputs;
    const s = AntiCalc.renalStatus({ sex: i.C3_gender, age: i.C4_age, weightKg: i.C5_weightKg, creatinine: i.C6_creatinine, dialysis: i.C7_dialysis });
    assert.equal(s.display, snap.outputs.C2_crcl);
    assert.equal(DATA.bands.find(b => b.column === s.band).label, snap.expectedBand);
    const w = AntiCalc.inputWarnings({ age: i.C4_age, weightKg: i.C5_weightKg, creatinine: i.C6_creatinine });
    const mark = (b) => (b ? '❗❗' : '✅');
    assert.deepEqual([mark(w.age), mark(w.weightKg), mark(w.creatinine)],
        [snap.outputs.E4_age_mark, snap.outputs.E5_weight_mark, snap.outputs.E6_creatinine_mark]);
    const d = drug(i.G3_drug);
    const regs = AntiCalc.regimens(d, s.band, { sex: i.C3_gender, weightKg: i.C5_weightKg, heightCm: null });
    assert.deepEqual(regs.map(r => r.route), snap.outputs.F11_routes);
    assert.deepEqual(regs.map(r => r.text), snap.outputs.G11_doses);
    const notes = AntiCalc.drugNotes(d);
    assert.equal(notes.caution, snap.outputs.G5_caution);
    assert.equal(notes.textNote, snap.outputs.G10_text_note);
});

test('with no filter ticked, the list holds every drug in 資料區!AA (as 資料區!B4 did)', () => {
    const names = AntiCalc.filterDrugs(DATA.drugs, []).map(d => d.name);
    const grid = readGrid(EXPORT);
    const sheetNames = [...new Set(grid.slice(3).map(r => (r.cells.AA ? r.cells.AA.value : '')).filter(Boolean))];
    assert.deepEqual(names, sheetNames);
});

// ─── 2. Worked from the formula text (no Sheet run behind these) ─

test('C2: Cockcroft-Gault, ×0.85 for F, dialysis passes through', () => {
    const base = { age: 65, weightKg: 60, creatinine: 1 };
    assert.equal(AntiCalc.crclCell({ ...base, sex: 'M', dialysis: NONE }), (75 * 60) / 72);
    assert.equal(AntiCalc.crclCell({ ...base, sex: 'F', dialysis: NONE }), 0.85 * (75 * 60) / 72);
    assert.equal(AntiCalc.crclCell({ ...base, sex: 'M', dialysis: HD }), HD);
    assert.equal(AntiCalc.crclCell({ ...base, sex: 'M', dialysis: CRRT }), CRRT);
    assert.equal(AntiCalc.crclCell({ ...base, creatinine: 0, sex: 'M', dialysis: NONE }), null); // #DIV/0!
    assert.equal(AntiCalc.crclCell({ ...base, sex: '', dialysis: NONE }), null); // #N/A
    assert.ok(AntiCalc.crclCell({ ...base, age: 150, sex: 'M', dialysis: NONE }) < 0);
});

test('資料區!C2 band edges, including the 60~90 → "80~90" quirk', () => {
    const cases = [
        [-3, 'AB'], [0, 'AB'], [4.99, 'AB'], [5, 'AC'], [9.99, 'AC'], [10, 'AD'], [14.99, 'AD'],
        [15, 'AE'], [20, 'AF'], [25, 'AG'], [29.99, 'AG'], [30, 'AH'], [40, 'AI'], [50, 'AJ'],
        [59.99, 'AJ'], [60, 'AL'], [65, 'AL'], [89.99, 'AL'], [90, 'AM'], [200, 'AM'],
    ];
    for (const [crcl, col] of cases) assert.equal(AntiCalc.bandColumn(crcl, NONE), col, `CrCl ${crcl}`);
    assert.equal(AntiCalc.bandColumn(HD, HD), 'AN');
    assert.equal(AntiCalc.bandColumn(CRRT, CRRT), 'AO');
    // Column AK ("60~80") is never chosen.
    for (let c = 0; c <= 300; c += 0.25) assert.notEqual(AntiCalc.bandColumn(c, NONE), 'AK');
});

test('manual CrCl (page feature) bands like C2; dialysis still wins', () => {
    assert.equal(AntiCalc.renalStatus({ dialysis: NONE, manualCrcl: 45 }).band, 'AI');
    assert.equal(AntiCalc.renalStatus({ dialysis: NONE, manualCrcl: 45 }).display, '45.00');
    assert.equal(AntiCalc.renalStatus({ dialysis: HD, manualCrcl: 45 }).band, 'AN');
    assert.equal(AntiCalc.renalStatus({ dialysis: NONE, manualCrcl: NaN }).band, null);
});

test('E4:E6 marks', () => {
    assert.equal(AntiCalc.inputWarnings({ age: 65.5 }).age, true);
    assert.equal(AntiCalc.inputWarnings({ weightKg: 29.9 }).weightKg, true);
    assert.equal(AntiCalc.inputWarnings({ weightKg: 30 }).weightKg, false);
    assert.equal(AntiCalc.inputWarnings({ weightKg: 150 }).weightKg, false);
    assert.equal(AntiCalc.inputWarnings({ weightKg: 150.1 }).weightKg, true);
    assert.equal(AntiCalc.inputWarnings({ creatinine: 10 }).creatinine, false);
    assert.equal(AntiCalc.inputWarnings({ creatinine: 10.1 }).creatinine, true);
});

test('weight-based doses follow the cell formula for other weights', () => {
    const teico = drug('Teicoplanin').rows[0];
    assert.equal(AntiCalc.doseText(teico.doses.AB, { weightKg: 72.5 }).text, '435 Q12H x3 doses then 435mg Q3D');
    const amikacinDaily = drug('Amikacin').rows[1]; // 資料區 row 73
    assert.equal(amikacinDaily.row, 73);
    assert.equal(AntiCalc.doseText(amikacinDaily.doses.AF, { weightKg: 62.3 }).text, '467.25mg QOD'); // 7.5 × 62.3
    assert.equal(AntiCalc.sheetNumberToText(7.5 * 62.3), '467.25');
    assert.deepEqual(AntiCalc.doseText(teico.doses.AB, {}), { text: '', missing: 'weightKg' });
});

test('Amikacin <5: AdjBW only when BMI > 30, IBW = 0.6 × (height − 70) for both sexes (sheet quirk)', () => {
    const amikacin = drug('Amikacin');
    const lean = AntiCalc.regimens(amikacin, 'AB', { sex: 'M', weightKg: 60, heightCm: 170 });
    assert.equal(lean[1].text, '180mg Q3D and AD'); // BMI 20.8 → 3 × 60
    const noHeight = AntiCalc.regimens(amikacin, 'AB', { sex: 'M', weightKg: 100, heightCm: null });
    assert.equal(noHeight[1].text, '300mg Q3D and AD'); // A7 defaults to 20
    for (const sex of ['M', 'F']) {
        const obese = AntiCalc.regimens(amikacin, 'AB', { sex, weightKg: 100, heightCm: 160 });
        // BMI 39.1; IBW 0.6 × 90 = 54; AdjBW 54 + 0.4 × 46 = 72.4; 3 × 72.4
        assert.equal(obese[1].text, '217.2mg Q3D and AD', sex);
    }
    // Other columns use the actual weight even when obese.
    assert.equal(AntiCalc.regimens(amikacin, 'AC', { sex: 'M', weightKg: 100, heightCm: 160 })[1].text, '300mg Q3D and AD');
    // Height is only used for Amikacin (資料區!A7 checks 操作區!G3="Amikacin").
    assert.equal(AntiCalc.bodyMetrics({ drugName: 'Vancomycin', weightKg: 100, heightCm: 160 }).bmi, 20);
});

test('filters: AND across ticked columns; any non-empty cell counts; a drug shows all its rows', () => {
    const names = (cols) => AntiCalc.filterDrugs(DATA.drugs, cols).map(d => d.displayName);
    assert.deepEqual(names(['R']), ['Daptomycin', 'Linezolid (ZYVOX)', 'Tigecycline']); // VRE
    assert.deepEqual(names(['P', 'R']), ['Daptomycin', 'Linezolid (ZYVOX)', 'Tigecycline']); // MRSA + VRE
    assert.deepEqual(names(['S']), ['Unasyn = Amsulber (Ampicillin + Sulbactam)', 'Brosym (cefoperazone + sulbactam)(3°)',
        'Ertapenem', 'Culin (Imipenem + Cilastatin)', 'Meropenem', 'Doripenem', 'Colistin (polymyxin E)']); // MDRAB
    // Unasyn row 7 alone carries MDRAB, but both Unasyn rows are shown, as in 操作區!F11:G11.
    const unasyn = AntiCalc.filterDrugs(DATA.drugs, ['S'])[0];
    assert.equal(AntiCalc.regimens(unasyn, 'AM', { weightKg: 60 }).length, 2);
    // GNB, Enterobacteriaceae and A.b. have no entries in the Sheet, so ticking one empties the list.
    for (const col of ['H', 'I', 'K']) assert.deepEqual(names([col]), [], col);
});

test('coverage gaps leave out columns the Sheet has no data for', () => {
    const pathogenFilters = DATA.filters.filter(f => f.group !== 'penetration');
    const res = AntiCalc.coverage(DATA.drugs, [drug('Meropenem')], pathogenFilters);
    assert.deepEqual(res.noData.map(f => f.column), ['H', 'I', 'K']);
    assert.ok(res.covered.some(f => f.column === 'J' && f.level === '+'));
    assert.ok(res.uncovered.some(f => f.column === 'P')); // MRSA
});

test('every formula in data.js parses and needs only weight, BMI or AdjBW', () => {
    for (const d of DATA.drugs) for (const r of d.rows) for (const cell of Object.values(r.doses)) {
        if (cell.f) assert.doesNotThrow(() => AntiCalc.evaluateFormula(cell.f, { weightKg: 70, bmi: 35, adjustedBW: 60 }), cell.f);
    }
});
