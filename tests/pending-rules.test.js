'use strict';
// Rules waiting for clinical review (pending-rules.js). Expected values are
// worked out by hand from the source tables named in docs/pending-review.md,
// not from the Sheet, which has no data for these cells.
const test = require('node:test');
const assert = require('node:assert/strict');

const C = require('../calc.js');
const P = require('../pending-rules.js');
const DATA = require('../data.js');
const { NONE, HD, CRRT } = C.DIALYSIS;

const drug = (name) => DATA.drugs.find(d => d.name === name);

// Dose text for one Sheet row, at a CrCl typed in by hand, or under dialysis.
function dose(drugName, sheetRow, { crcl = null, dialysis = NONE, weightKg = 60 } = {}) {
    const renal = dialysis === NONE ? C.renalStatus({ dialysis, manualCrcl: crcl }) : C.renalStatus({ dialysis, sex: 'M', age: 60, weightKg, creatinine: 1 });
    const d = drug(drugName);
    const regs = P.fillRegimens(d, C.regimens(d, renal.band, { sex: 'M', weightKg, heightCm: null }), renal, { dialysis, weightKg });
    return regs.find(r => r.sheetRow === sheetRow);
}
const text = (...a) => dose(...a).text;

test('every pending rule sits on a Sheet row whose dose cells are all empty', () => {
    for (const [row, r] of Object.entries(P.DOSE_RULES)) {
        const d = drug(r.drug);
        assert.ok(d, `${r.drug} is in data.js`);
        const sheetRow = d.rows.find(x => x.row === Number(row));
        assert.ok(sheetRow, `資料區 row ${row} belongs to ${r.drug}`);
        assert.deepEqual(sheetRow.doses, {}, `資料區 row ${row} still has no dose data (if the Sheet now has some, review this rule)`);
        assert.ok(r.source);
    }
});

test('results are marked pending, with a source', () => {
    const r = dose('Bobimixyn (Polymyxin B)', 70, { crcl: 50 });
    assert.equal(r.pending, true);
    assert.match(r.source, /Tsuji/);
});

test('a cell the Sheet fills is left alone', () => {
    const fake = { name: 'Cefiderocol', rows: [{ row: 26, route: 'IV', doses: { AI: { t: 'from the Sheet' } } }] };
    const renal = C.renalStatus({ dialysis: NONE, manualCrcl: 45 });
    const regs = P.fillRegimens(fake, C.regimens(fake, renal.band, { weightKg: 60 }), renal, { dialysis: NONE, weightKg: 60 });
    assert.equal(regs[0].text, 'from the Sheet');
    assert.equal(regs[0].pending, undefined);
});

test('weight-based rules ask for a weight', () => {
    const r = dose('Ganciclovir', 96, { crcl: 80, weightKg: null });
    assert.equal(r.missing, 'weightKg');
    assert.equal(r.pending, true);
});

test('Vancomycin IV (AUC): Rybak 2020', () => {
    assert.equal(text('Vancomycin', 48, { crcl: 95 }), '重症 LD 1200~2100mg ST; then 900~1200mg Q8~12H, 依 AUC 400~600 調整');
    assert.equal(text('Vancomycin', 48, { crcl: 95, weightKg: 100 }), '重症 LD 2000~3000mg ST; then 1500~2000mg Q8~12H, 依 AUC 400~600 調整');
    assert.equal(text('Vancomycin', 48, { crcl: 40 }), '重症 LD 1200~2100mg ST; 維持劑量依 AUC 400~600 決定 (指引沒有固定劑量表)');
    assert.equal(text('Vancomycin', 48, { dialysis: HD }), 'HD 後 LD 1500mg; 之後每次 HD 後 450mg (low-permeability) 或 600mg (high-permeability); 依 HD 前濃度調整');
    assert.equal(text('Vancomycin', 48, { dialysis: CRRT }), 'LD 1200~1500mg ST, then 450~600mg Q12H; 24 小時內驗血中濃度');
});

test('Vancomycin IV (Trough): label, 15 × CrCl per day', () => {
    assert.equal(text('Vancomycin', 49, { crcl: 95 }), '500mg Q6H 或 1g Q12H');
    assert.equal(text('Vancomycin', 49, { crcl: 50 }), '首劑至少 900mg, then 每日約 750mg (15 × CrCl), 依 trough 調整');
    assert.equal(text('Vancomycin', 49, { dialysis: HD }), text('Vancomycin', 48, { dialysis: HD }));
});

test('Colistin IV: 300 mg CBA load, then half the daily table dose Q12H', () => {
    const ld = 'LD 300mg CBA (≈9 MIU) ST; 12~24H 後 ';
    assert.equal(text('Colistin (polymyxin E)', 69, { crcl: 95 }), `${ld}180mg CBA (≈5.45 MIU) Q12H`);
    assert.equal(text('Colistin (polymyxin E)', 69, { crcl: 89.9 }), `${ld}170mg CBA (≈5.15 MIU) Q12H`);
    assert.equal(text('Colistin (polymyxin E)', 69, { crcl: 60 }), `${ld}137.5mg CBA (≈4.175 MIU) Q12H`);
    assert.equal(text('Colistin (polymyxin E)', 69, { crcl: 45 }), `${ld}110mg CBA (≈3.325 MIU) Q12H`);
    assert.equal(text('Colistin (polymyxin E)', 69, { crcl: 4 }), `${ld}65mg CBA (≈1.975 MIU) Q12H`);
    assert.match(text('Colistin (polymyxin E)', 69, { dialysis: HD }), /65mg CBA .* HD 日加 40mg CBA/);
    assert.equal(text('Colistin (polymyxin E)', 69, { dialysis: CRRT }), `${ld}220mg CBA (≈6.65 MIU) Q12H`);
});

test('Polymyxin B: mg/kg total body weight, same for every renal state', () => {
    const expected = 'LD 120~150mg (1200000~1500000 IU) ST, then 75~90mg (750000~900000 IU) Q12H; 不依腎功能調整';
    assert.equal(text('Bobimixyn (Polymyxin B)', 70, { crcl: 95 }), expected);
    assert.equal(text('Bobimixyn (Polymyxin B)', 70, { crcl: 8 }), expected);
    assert.equal(text('Bobimixyn (Polymyxin B)', 70, { dialysis: CRRT }), expected);
});

test('Ganciclovir IV: label Table 1', () => {
    const both = (opts) => [text('Ganciclovir', 96, opts), text('Ganciclovir', 97, opts)];
    assert.deepEqual(both({ crcl: 80 }), ['300mg Q12H', '300mg QD']);
    assert.deepEqual(both({ crcl: 60 }), ['150mg Q12H', '150mg QD']);
    assert.deepEqual(both({ crcl: 30 }), ['150mg QD', '75mg QD']);
    assert.deepEqual(both({ crcl: 12 }), ['75mg QD', '37.5mg QD']);
    assert.deepEqual(both({ crcl: 5 }), ['75mg 每週 3 次, HD 後給', '37.5mg 每週 3 次, HD 後給']);
    assert.deepEqual(both({ dialysis: HD }), ['75mg 每週 3 次, HD 後給', '37.5mg 每週 3 次, HD 後給']);
    assert.deepEqual(both({ dialysis: CRRT }), ['仿單沒有 CRRT 劑量', '仿單沒有 CRRT 劑量']);
});

test('Amphotericin B: both products, no renal adjustment', () => {
    assert.equal(text('Amphotericin B', 90, { crcl: 50 }),
        'Conventional (deoxycholate): 15~18mg QD 起始, 可加到 30~42mg QD (至多 60mg QD 或 90mg QOD); Liposomal (AmBisome): 180~300mg QD');
});

test('Cefiderocol: label Table 1, CRRT by effluent rate, and the volume for 文字備註產生器', () => {
    assert.equal(text('Cefiderocol', 26, { crcl: 130 }), '2g Q6H, 每劑輸注 3 小時');
    assert.equal(text('Cefiderocol', 26, { crcl: 100 }), '2g Q8H, 每劑輸注 3 小時');
    assert.equal(text('Cefiderocol', 26, { crcl: 45 }), '1.5g Q8H, 每劑輸注 3 小時');
    assert.equal(text('Cefiderocol', 26, { crcl: 20 }), '1g Q8H, 每劑輸注 3 小時');
    assert.equal(text('Cefiderocol', 26, { crcl: 10 }), '0.75g Q12H, 每劑輸注 3 小時');
    assert.equal(text('Cefiderocol', 26, { dialysis: HD }), '0.75g Q12H, 每劑輸注 3 小時; HD 日於 HD 後給');
    assert.match(text('Cefiderocol', 26, { dialysis: CRRT }), /^依 effluent 流速/);

    const d = drug('Cefiderocol');
    const note = (crcl) => P.fillTextNote(d, C.drugNotes(d), C.renalStatus({ dialysis: NONE, manualCrcl: crcl }), { dialysis: NONE });
    assert.match(note(45).textNote, /抽 16\.8 \(第 1 支抽 11\.2、第 2 支抽 5\.6\) ml/);
    assert.match(note(10).textNote, /抽 8\.4 ml/);
    assert.equal(note(45).textNotePending, true);
    assert.doesNotMatch(note(130).textNote, /\[\]/);
});
