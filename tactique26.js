/* AECM 26 — Tactique › Consignes en images : votre onze sur la pelouse, chaque choix est un petit terrain dessiné. */
(function () {
    'use strict';
    if (typeof GameManager === 'undefined') return;
    const G = GameManager.prototype, T = k => t(k);
    const O = '#f97316';
    const grass = (w, h, n) => {
        let s = `<rect width="${w}" height="${h}" fill="#1d6b3f"/>`;
        for (let i = 0; i < n; i += 2) s += `<rect x="${i * w / n}" width="${w / n}" height="${h}" fill="#237a49"/>`;
        return s + `<g fill="none" stroke="#fff" stroke-opacity=".32" stroke-width="${w / 130}"><rect x="${w * .025}" y="${h * .04}" width="${w * .95}" height="${h * .92}"/><path d="M${w / 2} ${h * .04}V${h * .96}"/><circle cx="${w / 2}" cy="${h / 2}" r="${h * .14}"/><rect x="${w * .025}" y="${h * .26}" width="${w * .13}" height="${h * .48}"/><rect x="${w * .845}" y="${h * .26}" width="${w * .13}" height="${h * .48}"/></g>`;
    };
    const svg = (body, cls) => `<svg viewBox="0 0 100 64" class="${cls || 'tk-pic'}" aria-hidden="true">${grass(100, 64, 8)}${body}</svg>`;
    const dots = (a, c) => a.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.4" fill="${c || '#fff'}"/>`).join('');
    const arr = (x1, y1, x2, y2, bend) => {
        const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2 + (bend || 0), a = Math.atan2(y2 - cy, x2 - cx), p = d => `${(x2 - 8 * Math.cos(a + d)).toFixed(1)} ${(y2 - 8 * Math.sin(a + d)).toFixed(1)}`;
        return `<path d="M${x1} ${y1}Q${cx} ${cy} ${x2} ${y2}M${p(.6)}L${x2} ${y2}L${p(-.6)}" fill="none" stroke="${O}" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>`;
    };
    const zone = (x, w) => `<rect x="${x}" width="${w}" height="64" fill="${O}" opacity=".5"/>`;
    const back = x => `<path d="M${x} 5V59" stroke="#38bdf8" stroke-width="3.2" stroke-linecap="round"/>` + dots([[x, 12], [x, 25], [x, 39], [x, 52]]);
    const bloc = x => dots([[x, 14], [x, 32], [x, 50], [x + 14, 22], [x + 14, 42], [x + 27, 32]]);
    const PIC = {
        mentality: { defensive: () => bloc(14) + `<path d="M56 8v48" stroke="${O}" stroke-width="4" stroke-linecap="round"/>`, balanced: () => bloc(32), offensive: () => bloc(46) + arr(78, 14, 94, 14) + arr(78, 50, 94, 50) },
        style: {
            possession: () => `<path d="M24 18L46 32L24 48M46 32L70 16L74 46Z" fill="none" stroke="${O}" stroke-width="3" stroke-linejoin="round"/>` + dots([[24, 18], [24, 48], [46, 32], [70, 16], [74, 46]]),
            counter: () => dots([[14, 20], [14, 44], [26, 32]]) + arr(30, 34, 90, 26, -34), direct: () => dots([[20, 20], [20, 44]]) + arr(26, 20, 86, 20) + arr(26, 44, 86, 44)
        },
        attackSide: { mixed: () => arr(28, 12, 86, 12) + arr(28, 32, 86, 32) + arr(28, 52, 86, 52), middle: () => arr(20, 32, 88, 32), flanks: () => arr(20, 11, 88, 11) + arr(20, 53, 88, 53), left: () => arr(20, 11, 88, 11), right: () => arr(20, 53, 88, 53) },
        pressing: { area: () => zone(74, 26) + dots([[76, 20], [76, 44]]), half: () => zone(50, 50) + dots([[56, 14], [56, 50], [72, 32]]), all: () => zone(0, 100) + dots([[22, 32], [46, 14], [46, 50], [72, 20], [72, 44]]) },
        line: { low: () => back(20), normal: () => back(38), high: () => back(58) }
    };
    const half = body => `<svg viewBox="0 0 100 64" class="tk-pic is-half" aria-hidden="true"><rect width="100" height="64" fill="#1d6b3f"/><path d="M0 0h20v64H0zM40 0h20v64H40zM80 0h20v64H80z" fill="#237a49"/><g fill="none" stroke="#fff" stroke-opacity=".4" stroke-width="1"><path d="M94 0V64M94 10H62V54H94M94 21H81V43H94"/></g><path d="M94 24h5v16h-5" fill="none" stroke="#fff" stroke-width="2.2"/>${body}</svg>`;
    const ball = (x, y) => `<circle cx="${x}" cy="${y}" r="3.6" fill="#fff" stroke="#0a0e17" stroke-width="1.4"/>`;
    const SP = {
        far: () => dots([[84, 18], [79, 24]]) + arr(90, 58, 87, 17) + ball(92, 60), near: () => dots([[84, 44], [78, 40]]) + arr(91, 60, 88, 43) + ball(92, 60),
        short: () => dots([[72, 57]]) + arr(89, 60, 76, 58) + ball(92, 60), edge: () => dots([[56, 32], [82, 26], [82, 38]]) + arr(90, 58, 60, 34) + ball(92, 60),
        direct: () => dots([[66, 26], [66, 32], [66, 38]], '#94a3b8') + arr(46, 32, 92, 27, -34) + ball(45, 33), cross: () => dots([[80, 18], [84, 28], [76, 26]]) + arr(48, 56, 82, 22, -10) + ball(47, 56), play: () => dots([[52, 20], [68, 34]]) + arr(40, 40, 50, 24) + arr(56, 21, 66, 31) + ball(38, 42)
    };

    // ── choix : cinq thèmes, une image par option ──
    const ROWS = () => [
        ['mentality', 'Mentalité', [['defensive', 'Défensive'], ['balanced', 'Équilibrée'], ['offensive', 'Offensive']]],
        ['style', 'Style', [['possession', 'Possession'], ['counter', 'Contre'], ['direct', 'Direct']]],
        ['attackSide', 'Couloir', [['mixed', 'Mixte'], ['middle', 'Axe'], ['flanks', 'Ailes'], ['left', 'Gauche'], ['right', 'Droite']]],
        ['pressing', 'Pressing', [['area', 'Bas'], ['half', 'Moyen'], ['all', 'Partout']]],
        ['line', 'Ligne', [['low', 'Basse'], ['normal', 'Normale'], ['high', 'Haute']]]
    ];
    const DEF = { mentality: 'balanced', style: 'possession', attackSide: 'mixed', pressing: 'half', line: 'normal' };
    G.setTacCat = function (k, btn) {
        this._tacCat = k;
        const box = btn && btn.closest('.tk'); if (!box) return;
        box.querySelectorAll('[data-k]').forEach(e => e.classList.toggle('is-on', e.dataset.k === k));
        try { SFX.select(); } catch (e) {}
    };
    G.tacRowsHTML = function (tac, live) {
        tac = tac || this.userTactics || {};
        const cat = this._tacCat || 'mentality', val = k => tac[k] || DEF[k];
        const call = (k, v) => live ? `app.setLiveInstruction('${k}','${v}')` : (k === 'mentality' || k === 'style') ? `app.setTactic('${k}','${v}')` : `app.setInstruction('${k}','${v}')`;
        const rows = ROWS();
        return `<div class="tk"><div class="tk-cats">${rows.map(([k, lab, o]) => `<button type="button" data-k="${k}" class="tk-cat${k === cat ? ' is-on' : ''}" onclick="app.setTacCat('${k}',this)">${svg((PIC[k][val(k)] || PIC[k][DEF[k]])())}<small>${T(lab)}</small><b>${T((o.find(x => x[0] === val(k)) || o[0])[1])}</b></button>`).join('')}</div>
            ${rows.map(([k, , o]) => `<div class="tk-opts n${o.length}${k === cat ? ' is-on' : ''}" data-k="${k}">${o.map(([v, l]) => `<button type="button" class="tk-o${val(k) === v ? ' is-sel' : ''}" onclick="${call(k, v)}">${svg(PIC[k][v]())}<b>${T(l)}</b></button>`).join('')}</div>`).join('')}</div>`;
    };

    // ── la pelouse : réglages dessinés + les visages du onze ──
    G.tacBoardSVG = function (tac, faces) {
        tac = tac || this.userTactics || {};
        const lineX = { low: 48, normal: 68, high: 90 }[tac.line] || 68, pw = { area: 56, half: 100, all: 200 }[tac.pressing] || 100;
        const sh = tac.mentality === 'offensive' ? 14 : tac.mentality === 'defensive' ? -12 : 0;
        const lanes = { mixed: [28, 65, 102], middle: [65], flanks: [20, 110], right: [110], left: [20] }[tac.attackSide] || [28, 65, 102];
        const st = tac.style || 'possession', x0 = 116 + sh, x1 = 186;
        const ar = y => { const head = `M${x1 - 9} ${y - 6}L${x1} ${y}L${x1 - 9} ${y + 6}`;
            const d = st === 'possession' ? `M${x0} ${y}l12 -7l12 7l12 -7l12 7l6 -3.5` : st === 'counter' ? `M${x0 - 26} ${y + 9}Q${x0 + 18} ${y - 17} ${x1} ${y}${head}` : `M${x0} ${y}H${x1}${head}`;
            return `<path d="${d}" fill="none" stroke="${O}" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>`; };
        const pos = (FORMATIONS_MAP[tac.formation] || FORMATIONS_MAP['4-4-2']).map(([x, y]) => [x <= 6 ? 13 : Math.min(188, 10 + (x / 50) * (lineX + 60) + sh * .6), 11 + y / 100 * 108]);
        const s = `<svg viewBox="0 0 200 130" class="tb-svg" preserveAspectRatio="xMidYMid meet">${grass(200, 130, 10)}<rect x="${200 - pw}" width="${pw}" height="130" fill="${O}" opacity=".2"/><path d="M${lineX} 7V123" stroke="#38bdf8" stroke-width="3" stroke-linecap="round" stroke-dasharray="1 6"/>${lanes.map(ar).join('')}${faces ? '' : pos.map(([x, y]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.6" fill="#fff"/>`).join('')}</svg>`;
        if (!faces) return s;
        const xi = (this.userSquad || []).slice(0, 11);
        return s + pos.map(([x, y], i) => xi[i] ? `<span class="tk-man" style="left:${(x / 2).toFixed(1)}%;top:${(y / 1.3).toFixed(1)}%"><i>${playerFaceSVG(xi[i])}</i><b>${String(xi[i].name).split(' ').pop()}</b></span>` : '').join('');
    };

    // ── cinq portes en images, une seule ouverte ──
    const DOORS = [['opp-instr-panel-acc', 'target', 'Adversaire'], ['presets-panel-acc', 'clip', 'Plans de jeu'], ['sp-routines-panel-acc', 'ball', 'Coups de pied arrêtés'], ['player-roles-panel-acc', 'kit', 'Rôles individuels'], ['acc-o-roles', 'crown', 'Tireurs & capitaine']];
    G.openTacDoor = function (id) {
        const d0 = document.getElementById(id), on = d0 && !d0.open;
        this._tacDoor = on ? id : null;
        DOORS.forEach(([x]) => { const d = document.getElementById(x); if (d) d.open = on && x === id; });
        document.querySelectorAll('#tk-doors button').forEach(b => b.classList.toggle('is-on', on && b.dataset.d === id));
        if (on) setTimeout(() => { const b = document.getElementById('tk-doors'); if (b) b.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, 60);
        try { SFX.select(); } catch (e) {}
    };
    G.renderTacBoard = function () {
        const body = document.querySelector('#acc-o-play .acc-body'); if (!body) return;
        ['acc-o-formation', 'acc-o-play'].forEach(i => { const d = document.getElementById(i); if (d) d.open = true; });
        let el = document.getElementById('tac-board');
        if (!el) { el = document.createElement('div'); el.id = 'tac-board'; el.className = 'tb'; body.insertBefore(el, body.firstChild); }
        el.innerHTML = `<div class="tb-pitch">${this.tacBoardSVG(null, true)}</div><div class="tb-rows">${this.tacRowsHTML(this.userTactics, false)}</div>`;
        let bar = document.getElementById('tk-doors');
        if (!bar) { bar = document.createElement('div'); bar.id = 'tk-doors'; el.insertAdjacentElement('afterend', bar); }
        bar.innerHTML = DOORS.map(([id, img, l]) => `<button type="button" data-d="${id}" class="${this._tacDoor === id ? 'is-on' : ''}" onclick="app.openTacDoor('${id}')"><i style="background-image:url(img/r3/${img}.webp)"></i><b>${T(l)}</b></button>`).join('');
    };

    G.renderOppInstructions = function () {
        const box = this.ensurePanel('opp-instr-panel', "Consignes contre l'adversaire", 'Neutraliser un adversaire précis'); if (!box) return;
        const im = { markKey: 'target', pressGK: 'glove', blockDead: 'shield' };
        box.innerHTML = `<div class="tk-grid">${this.OPP_INSTRUCTIONS().map(x => { const on = this.oppInstrOn(x.id); return `<button type="button" class="tk-card${on ? ' is-sel' : ''}" aria-pressed="${on}" onclick="app.toggleOppInstruction('${x.id}')"><i style="background-image:url(img/r3/${im[x.id] || 'target'}.webp)"></i><b>${T(x.name)}</b><small>${T(x.effect)}</small><em>${on ? T('Activée') : T('Activer')}</em></button>`; }).join('')}</div>`;
    };
    G.renderPresets = function () {
        const box = this.ensurePanel('presets-panel', 'Plans de jeu', 'Trois configurations enregistrées'); if (!box) return;
        box.innerHTML = `<div class="tk-grid">${this.tacticPresets().map((pr, i) => `<div class="tk-card is-plan${pr ? '' : ' is-free'}"><div class="tk-thumb">${pr ? this.formationThumb((pr.tactics || {}).formation, false) : '<i style="background-image:url(img/r3/clip.webp)"></i>'}</div><b>${T('Plan')} ${i + 1}</b><small>${pr ? pr.name : T('Emplacement libre')}</small><span>${pr ? `<button type="button" class="is-go" onclick="app.loadPreset(${i})">${T('Appliquer')}</button>` : ''}<button type="button" onclick="app.savePreset(${i})">${T('Enregistrer')}</button></span></div>`).join('')}</div>`;
    };
    G.renderSetPieceRoutines = function () {
        const box = this.ensurePanel('sp-routines-panel', 'Routines de coups de pied arrêtés', 'Corners et coups francs'); if (!box) return;
        const block = (kind, list, title) => { const cur = this.setPieceRoutine(kind);
            return `<div class="tk-h">${T(title)}</div><div class="tk-opts is-on n${list.length}">${list.map(r => `<button type="button" class="tk-o${r.id === cur.id ? ' is-sel' : ''}" onclick="app.setSetPieceRoutine('${kind}','${r.id}')">${half((SP[r.id] || SP.far)())}<b>${T(r.name)}</b></button>`).join('')}</div><p class="tk-p">${T(cur.desc)} ${T(this.routineVerdict(cur))}</p>`; };
        box.innerHTML = block('corner', CORNER_ROUTINES, 'Corners') + block('freekick', FREEKICK_ROUTINES, 'Coups francs');
    };
})();
