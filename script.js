/* Page wiring only. Every calculation lives in calc.js (AntiCalc), and all
 * clinical data comes from data.js, which is generated from the Google Sheet.
 * pending-rules.js (AntiPending) fills a few empty Sheet cells with rules that
 * are still waiting for clinical review; those are shown marked 待確認. */
(function () {
    'use strict';

    const DATA = window.ANTI_DATA;
    const C = window.AntiCalc;
    const P = window.AntiPending;
    const STORAGE_KEY = 'anti-calc-state-v2';

    const CATEGORY_CSS = {
        'Penicillins': 'penicillin',
        'Cephalosporins': 'cephalosporin',
        'Carbapenems': 'carbapenem',
        'Fluoroquinolone': 'quinolone',
        'Glyco/Lipo': 'glycopeptide',
        'Oxazolid': 'glycopeptide',
    };
    const cssFor = (drug) => CATEGORY_CSS[drug.category] || 'other';

    const $ = (id) => document.getElementById(id);
    const el = {
        manualToggle: $('manual-crcl-toggle'),
        wrapper: $('patient-inputs-wrapper'),
        gender: $('gender'),
        age: $('age'),
        weight: $('weight'),
        creatinine: $('creatinine'),
        manual: $('manual-crcl'),
        height: $('height'),
        heightGroup: document.querySelector('.height-input'),
        dialysis: $('dialysis'),
        crclBox: document.querySelector('.crcl-display'),
        crclValue: $('crcl-value'),
        crclUnit: document.querySelector('.crcl-display .unit'),
        bandChip: $('band-chip'),
        filterCount: $('filter-count'),
        multiselect: $('antibiotic-multiselect'),
        msHeader: document.querySelector('.multiselect-header'),
        msDropdown: document.querySelector('.multiselect-dropdown'),
        msOptions: $('multiselect-options'),
        selectedCount: $('selected-count'),
        search: $('antibiotic-search'),
        selectAll: $('select-all-btn'),
        reset: $('reset-btn'),
        results: $('results-area'),
        covered: $('covered-pathogens'),
        uncovered: $('uncovered-pathogens'),
        mobileSummary: $('mobile-coverage-summary'),
        mobileCovered: $('mobile-covered'),
        mobileUncovered: $('mobile-uncovered'),
        dataVersion: $('data-version'),
    };

    const selected = new Set(); // drug.name (exact Sheet text)
    const filterBoxes = new Map(); // column → checkbox
    let listed = DATA.drugs;

    const escapeHtml = (s) => String(s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    const num = (input) => (input.value.trim() === '' ? NaN : Number(input.value));

    // ─── Build filter checkboxes from the data ───────────────

    const columnsWithData = new Set(DATA.filters
        .filter(f => DATA.drugs.some(d => d.rows.some(r => r.coverage[f.column])))
        .map(f => f.column));

    for (const f of DATA.filters) {
        const grid = document.querySelector(`[data-filter-group="${f.group}"]`);
        const label = document.createElement('label');
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.value = f.column;
        if (!columnsWithData.has(f.column)) {
            box.disabled = true;
            label.classList.add('no-data');
            label.title = '表單此欄沒有資料';
        }
        label.append(box, ' ' + f.label);
        grid.appendChild(label);
        filterBoxes.set(f.column, box);
        box.addEventListener('change', update);
    }

    // ─── State ───────────────────────────────────────────────

    function readInputs() {
        const manualOn = el.manualToggle.checked;
        return {
            sex: el.gender.value,
            age: num(el.age),
            weightKg: num(el.weight),
            creatinine: num(el.creatinine),
            heightCm: num(el.height),
            dialysis: el.dialysis.value,
            manualCrcl: manualOn ? num(el.manual) : undefined,
        };
    }

    const tickedColumns = () => [...filterBoxes].filter(([, b]) => b.checked).map(([c]) => c);

    function save() {
        const state = {
            manual: el.manualToggle.checked,
            gender: el.gender.value, age: el.age.value, weight: el.weight.value,
            creatinine: el.creatinine.value, manualCrcl: el.manual.value, height: el.height.value,
            dialysis: el.dialysis.value, filters: tickedColumns(), selected: [...selected],
        };
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* private mode */ }
    }

    function restore() {
        let s;
        try { s = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'); } catch { s = null; }
        if (!s) return;
        el.manualToggle.checked = !!s.manual;
        if (['M', 'F'].includes(s.gender)) el.gender.value = s.gender;
        el.age.value = s.age || '';
        el.weight.value = s.weight || '';
        el.creatinine.value = s.creatinine || '';
        el.manual.value = s.manualCrcl || '';
        el.height.value = s.height || '';
        if ([...el.dialysis.options].some(o => o.value === s.dialysis)) el.dialysis.value = s.dialysis;
        for (const col of s.filters || []) if (filterBoxes.has(col) && !filterBoxes.get(col).disabled) filterBoxes.get(col).checked = true;
        for (const name of s.selected || []) if (DATA.drugs.some(d => d.name === name)) selected.add(name);
    }

    // ─── Rendering ───────────────────────────────────────────

    function renderRenal(inputs, renal) {
        el.wrapper.classList.toggle('manual-on', el.manualToggle.checked);
        el.crclBox.classList.toggle('dialysis-warning', renal.isDialysis);
        el.crclValue.textContent = renal.display || '--';
        el.crclUnit.textContent = renal.isDialysis ? '' : 'ml/min';
        const band = DATA.bands.find(b => b.column === renal.band);
        el.bandChip.textContent = band && !renal.isDialysis ? band.label : '';

        const warn = C.inputWarnings(inputs);
        document.querySelectorAll('[data-warn]').forEach(g => g.classList.toggle('input-warning', !!warn[g.dataset.warn]));
    }

    function renderOptions() {
        el.filterCount.textContent = tickedColumns().length ? `${listed.length}` : '';
        const query = el.search.value.trim().toLowerCase();
        el.msOptions.innerHTML = '';
        if (listed.length === 0) {
            el.msOptions.innerHTML = '<div class="multiselect-empty">沒有符合的抗生素</div>';
            return;
        }
        let lastCategory = null;
        for (const drug of listed) {
            if (query && !drug.displayName.toLowerCase().includes(query)) continue;
            if (drug.category !== lastCategory) {
                const h = document.createElement('div');
                h.className = `multiselect-group category-${cssFor(drug)}`;
                h.textContent = drug.category;
                el.msOptions.appendChild(h);
                lastCategory = drug.category;
            }
            const option = document.createElement('label');
            option.className = `multiselect-option category-${cssFor(drug)}`;
            option.classList.toggle('selected', selected.has(drug.name));
            option.setAttribute('role', 'option');
            const box = document.createElement('input');
            box.type = 'checkbox';
            box.checked = selected.has(drug.name);
            box.addEventListener('change', () => {
                if (box.checked) selected.add(drug.name); else selected.delete(drug.name);
                update();
            });
            option.append(box, ' ' + drug.displayName);
            el.msOptions.appendChild(option);
        }
    }

    const PENDING_BADGE = '<span class="pending-badge">待確認</span>';

    function doseHtml(reg, renal) {
        if (!renal.band) return '<span class="dose dose-empty">—</span>';
        const badge = reg.pending ? PENDING_BADGE : '';
        const title = reg.pending ? ` title="${escapeHtml(reg.source)}"` : '';
        if (reg.missing === 'weightKg') return `<span class="dose dose-missing">需輸入體重</span>${badge}`;
        if (!reg.text) return '<span class="dose dose-empty">—</span>';
        return `<span class="dose${reg.pending ? ' dose-pending' : ''}"${title}>${escapeHtml(reg.text)}</span>${badge}`;
    }

    function renderResults(inputs, renal) {
        const shown = DATA.drugs.filter(d => selected.has(d.name));
        el.selectedCount.textContent = shown.length ? `已選擇 ${shown.length} 個` : '尚未選擇';
        el.heightGroup.hidden = !shown.some(d => d.name === 'Amikacin');

        if (shown.length === 0) {
            el.results.innerHTML = '<div class="empty-state">選擇抗生素以顯示劑量</div>';
            return;
        }
        const band = DATA.bands.find(b => b.column === renal.band);
        const ctx = { sex: inputs.sex, weightKg: inputs.weightKg, heightCm: inputs.heightCm };

        el.results.innerHTML = shown.map(drug => {
            const regs = P.fillRegimens(drug, C.regimens(drug, renal.band, ctx), renal, inputs);
            const notes = P.fillTextNote(drug, C.drugNotes(drug), renal, inputs);
            const rows = regs.map(r => `
                <div class="dosage-item">
                    <span class="indication">${escapeHtml(r.route || '')}</span>
                    ${doseHtml(r, renal)}
                </div>`).join('');
            const caution = notes.caution ? `
                <div class="comments-section caution">
                    <h5>CAUTION!!</h5>
                    <p>${escapeHtml(notes.caution.trim())}</p>
                </div>` : '';
            const textNote = notes.textNote ? `
                <div class="comments-section${notes.textNotePending ? ' pending' : ''}"${notes.textNotePending ? ` title="${escapeHtml(notes.textNoteSource)}"` : ''}>
                    <h5>文字備註產生器${notes.textNotePending ? PENDING_BADGE : ''}</h5>
                    <p>${escapeHtml(String(notes.textNote).trim())}</p>
                </div>` : '';
            return `
                <article class="anti-card category-${cssFor(drug)}">
                    <h4>${escapeHtml(drug.displayName)}</h4>
                    <div class="dosage-section">
                        <h5>${band ? escapeHtml(band.label) : '請輸入 CrCl 所需資料'}</h5>
                        ${rows}
                    </div>
                    ${caution}
                    ${textNote}
                </article>`;
        }).join('');
    }

    function renderCoverage() {
        const shown = DATA.drugs.filter(d => selected.has(d.name));
        const pathogenFilters = DATA.filters.filter(f => f.group !== 'penetration');
        if (shown.length === 0) {
            el.covered.innerHTML = el.uncovered.innerHTML = '<p class="empty-hint">—</p>';
            el.mobileSummary.style.display = 'none';
            return;
        }
        const res = C.coverage(DATA.drugs, shown, pathogenFilters);
        const tag = (f, cls) => `<span class="pathogen-tag ${cls}">${escapeHtml(f.label)}${f.level && f.level !== 'v' ? `<span class="coverage-level">${escapeHtml(f.level)}</span>` : ''}</span>`;
        el.covered.innerHTML = res.covered.map(f => tag(f, 'covered')).join('') || '<p class="empty-hint">—</p>';
        el.uncovered.innerHTML = res.uncovered.map(f => tag(f, 'uncovered')).join('') || '<p class="empty-hint">—</p>';
        el.mobileSummary.style.display = '';
        el.mobileCovered.innerHTML = res.covered.map(f => tag(f, 'covered')).join('');
        el.mobileUncovered.innerHTML = res.uncovered.map(f => tag(f, 'uncovered')).join('');
    }

    function update() {
        const inputs = readInputs();
        const renal = C.renalStatus(inputs);
        listed = C.filterDrugs(DATA.drugs, tickedColumns());
        const listedNames = new Set(listed.map(d => d.name));
        for (const name of [...selected]) if (!listedNames.has(name)) selected.delete(name);

        renderRenal(inputs, renal);
        renderOptions();
        renderResults(inputs, renal);
        renderCoverage();
        el.selectAll.textContent = listed.length && listed.every(d => selected.has(d.name)) ? '取消全選' : '全選';
        save();
    }

    // ─── Events ──────────────────────────────────────────────

    [el.gender, el.dialysis].forEach(i => i.addEventListener('change', update));
    [el.age, el.weight, el.creatinine, el.manual, el.height].forEach(i => i.addEventListener('input', update));
    el.manualToggle.addEventListener('change', () => {
        update();
        if (el.manualToggle.checked) el.manual.focus();
    });

    el.search.addEventListener('input', renderOptions);

    el.selectAll.addEventListener('click', () => {
        const all = listed.every(d => selected.has(d.name));
        listed.forEach(d => (all ? selected.delete(d.name) : selected.add(d.name)));
        update();
    });

    const toggleDropdown = (open) => {
        const show = open === undefined ? el.msDropdown.style.display !== 'block' : open;
        el.msDropdown.style.display = show ? 'block' : 'none';
        el.msHeader.setAttribute('aria-expanded', String(show));
        if (show) {
            const rect = el.msDropdown.getBoundingClientRect();
            el.msDropdown.style.maxHeight = Math.max(200, window.innerHeight - rect.top - 16) + 'px';
            el.search.focus();
        }
    };
    el.msHeader.addEventListener('click', () => toggleDropdown());
    el.msHeader.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleDropdown(); }
        if (e.key === 'Escape') toggleDropdown(false);
    });
    document.addEventListener('click', (e) => { if (!el.multiselect.contains(e.target)) toggleDropdown(false); });

    el.reset.addEventListener('click', () => {
        el.manualToggle.checked = false;
        el.gender.value = 'M';
        [el.age, el.weight, el.creatinine, el.manual, el.height, el.search].forEach(i => { i.value = ''; });
        el.dialysis.value = C.DIALYSIS.NONE;
        filterBoxes.forEach(b => { b.checked = false; });
        selected.clear();
        update();
    });

    document.querySelectorAll('.collapsible .section-header').forEach(header => {
        const toggle = () => {
            const section = header.closest('.collapsible');
            section.classList.toggle('collapsed');
            header.setAttribute('aria-expanded', String(!section.classList.contains('collapsed')));
        };
        header.addEventListener('click', toggle);
        header.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); }
        });
    });

    el.dataVersion.textContent = DATA.source.exportedAt;
    restore();
    update();
})();
