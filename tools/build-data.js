#!/usr/bin/env node
/**
 * Builds data.js from a Google Sheets export of the 資料區 tab.
 *
 *   node tools/build-data.js [tools/sheet-export/data-area.json] [data.js]
 *
 * The export is the JSON that the Sheets API returns for
 * spreadsheets.get(includeGridData=true, ranges=['資料區!A1:BF240'],
 * fields=userEnteredValue,formattedValue), wrapped with a little metadata.
 * To refresh the data after editing the Sheet: export again, run this
 * script, run `node --test tests/`, and commit both files.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const AntiCalc = require('../calc.js');

const ROOT = path.join(__dirname, '..');
const input = process.argv[2] || path.join(__dirname, 'sheet-export', 'data-area.json');
const output = process.argv[3] || path.join(ROOT, 'data.js');

// ─── Sheet layout ────────────────────────────────────────────

const FIRST_DATA_ROW = 4;
// 操作區!G11 reads routes from rows 4..114 only; other formulas read further.
const LAST_ROW_ALL_FORMULAS_READ = 114;

// 資料區 row 1 links each filter column to a checkbox on 操作區;
// the label is the text beside that checkbox.
const CHECKBOX_LABELS = {
    "'操作區'!$A$10": ['spectrum', 'Streptococcus'],
    "'操作區'!$A$11": ['spectrum', 'S. aureus (MSSA)'],
    "'操作區'!$A$12": ['spectrum', 'E. faecalis'],
    "'操作區'!$A$13": ['spectrum', 'E. faecium'],
    "'操作區'!$A$14": ['spectrum', 'GNB'],
    "'操作區'!$A$15": ['spectrum', 'Enterobacteriaceae'],
    "'操作區'!$A$16": ['spectrum', 'PsA.'],
    "'操作區'!$A$17": ['spectrum', 'A.b.'],
    "'操作區'!$A$18": ['spectrum', 'Anaerobic'],
    "'操作區'!$A$19": ['spectrum', 'Atypical'],
    "'操作區'!$A$20": ['spectrum', 'Stenotrophomonas m.'],
    "'操作區'!$A$21": ['spectrum', 'Candida glabrata'],
    "'操作區'!$C$10": ['resistance', 'MRSA'],
    "'操作區'!$C$11": ['resistance', 'ESBL'],
    "'操作區'!$C$12": ['resistance', 'VRE'],
    "'操作區'!$C$13": ['resistance', 'MDRAB'],
    "'操作區'!$C$14": ['resistance', 'CRKP'],
    "'操作區'!$C$17": ['penetration', '過BBB'],
    "'操作區'!$C$18": ['penetration', '攝護腺炎 Prostatitis / 附睾炎 Epididymo-orchitis'],
    "'操作區'!$C$19": ['penetration', '眼內炎 Endophthalmitis'],
    "'操作區'!$C$21": ['penetration', 'UTI'],
};

const DOSE_COLUMNS = AntiCalc.BAND_COLUMNS;
const FORMULA_REFERENCE = /'操作區'!|\$A\$\d+/;

// ─── Helpers ─────────────────────────────────────────────────

function colName(i) {
    let s = '';
    i += 1;
    while (i > 0) { const r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26); }
    return s;
}

function readGrid(file) {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    return raw.rowData.map((row, r) => {
        const cells = {};
        (row.values || []).forEach((v, c) => {
            const uev = v.userEnteredValue || {};
            cells[colName(c)] = {
                formula: uev.formulaValue,
                value: v.formattedValue === undefined ? '' : v.formattedValue,
            };
        });
        return { row: r + 1, cells };
    });
}

const text = (cells, col) => (cells[col] ? cells[col].value : '');

// ─── Build ───────────────────────────────────────────────────

function build(grid) {
    const header1 = grid[0].cells;
    const header2 = grid[1].cells;

    const filters = [];
    for (let c = 3; c <= 23; c++) { // D..X
        const col = colName(c);
        const link = (header1[col] && header1[col].formula || '').replace(/^=/, '').trim();
        const known = CHECKBOX_LABELS[link];
        if (!known) throw new Error(`資料區!${col}1 links to ${link || 'nothing'}; update CHECKBOX_LABELS`);
        filters.push({ column: col, group: known[0], label: known[1], sheetHeader: text(header2, col) || null });
    }

    const bands = DOSE_COLUMNS.map(col => ({ column: col, label: text(header2, col) }));

    const drugs = [];
    const byName = new Map();
    let category = null;
    let blockHasLabel = false;
    let pendingRows = [];
    const warnings = [];

    const flushBlock = () => {
        for (const d of pendingRows) d.category = category || 'Uncategorised';
        pendingRows = [];
        blockHasLabel = false;
        category = null;
    };

    for (const { row, cells } of grid.slice(FIRST_DATA_ROW - 1)) {
        const name = text(cells, 'AA');
        if (!name) { flushBlock(); continue; }
        if (row > LAST_ROW_ALL_FORMULAS_READ) warnings.push(`row ${row} is past row ${LAST_ROW_ALL_FORMULAS_READ}; 操作區!G11 will not show its route`);

        const label = text(cells, 'Y');
        if (label && !blockHasLabel) { category = label.trim(); blockHasLabel = true; }

        const coverage = {};
        for (const f of filters) {
            const v = text(cells, f.column);
            if (v !== '') coverage[f.column] = v;
        }

        const doses = {};
        for (const col of DOSE_COLUMNS) {
            const cell = cells[col];
            if (!cell) continue;
            if (cell.formula && FORMULA_REFERENCE.test(cell.formula)) {
                AntiCalc.parseFormula(cell.formula); // fails loudly on unsupported syntax
                doses[col] = { f: cell.formula.trim() };
            } else if (cell.value !== '') {
                doses[col] = { t: cell.value };
            }
        }

        const entry = {
            row,
            route: text(cells, 'Z'),
            coverage,
            doses,
            other: text(cells, 'AP'),
            textNote: text(cells, 'AQ'),
        };

        let drug = byName.get(name);
        if (!drug) {
            drug = { name, displayName: name.trim(), category: null, rows: [] };
            byName.set(name, drug);
            drugs.push(drug);
            pendingRows.push(drug);
        }
        drug.rows.push(entry);
    }
    flushBlock();

    return { filters, bands, drugs, warnings };
}

function main() {
    const grid = readGrid(input);
    const meta = JSON.parse(fs.readFileSync(input, 'utf8'));
    const { filters, bands, drugs, warnings } = build(grid);
    const data = {
        source: {
            spreadsheetId: meta.spreadsheetId,
            sheet: meta.sheet,
            range: meta.range,
            exportedAt: meta.exportedAt,
        },
        filters,
        bands,
        drugs,
    };
    const banner = '// AUTO-GENERATED by tools/build-data.js from tools/sheet-export/data-area.json.\n' +
        '// Do not edit by hand: change the Google Sheet, export it again and rebuild.\n';
    const body = `(function (root) {\n    const DATA = ${JSON.stringify(data, null, 1)};\n` +
        `    if (typeof module !== 'undefined' && module.exports) module.exports = DATA;\n` +
        `    else root.ANTI_DATA = DATA;\n})(typeof self !== 'undefined' ? self : this);\n`;
    fs.writeFileSync(output, banner + body);
    for (const w of warnings) console.warn('warning:', w);
    console.log(`wrote ${path.relative(ROOT, output)}: ${drugs.length} drugs, ${drugs.reduce((n, d) => n + d.rows.length, 0)} rows`);
}

if (require.main === module) main();
module.exports = { build, readGrid };
