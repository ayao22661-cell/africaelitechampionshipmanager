// AECM 26 — numéros de maillot (chargé après scenes26.js).
// Chaque joueur a un numéro unique dans son club (p.num, 1 à 99), attribué selon le poste :
// gardien 1, défenseurs 2 à 5, milieux 6, 8, 10, attaquants 9, 11, 7… Les titulaires choisissent
// en premier. On le change depuis la fiche du joueur (échange si le numéro est déjà pris).
// Affiché dans l'effectif, la fiche, les compositions, les pions du terrain 2D et dans le dos en 3D.
(function () {
    'use strict';
    if (typeof GameManager === 'undefined') return;
    const G = GameManager.prototype;
    const PREF = { GB: [1, 16, 30, 23, 40], DEF: [2, 3, 4, 5, 6, 12, 13, 15, 22, 24, 25, 33], MIL: [8, 6, 10, 14, 17, 18, 20, 21, 26, 28], ATT: [9, 11, 7, 19, 27, 29, 99] };

    G.ensureNumbers = function (squad) {
        if (!Array.isArray(squad)) return;
        const used = new Set();
        squad.forEach(p => { if (!p) return; if (p.num >= 1 && p.num <= 99 && !used.has(p.num)) used.add(p.num); else p.num = 0; });
        squad.forEach(p => {
            if (!p || p.num) return;
            let n = (PREF[p.position] || []).find(x => !used.has(x));
            if (!n) { n = 2; while (used.has(n) && n < 99) n++; }
            p.num = n; used.add(n);
        });
    };
    G.numberAll = function () {
        try {
            this.ensureNumbers(this.userSquad);
            Object.values(this.globalData || {}).forEach(lg => (lg.standings || []).forEach(c => { if (c.squad && c.squad !== this.userSquad) this.ensureNumbers(c.squad); }));
        } catch (e) {}
    };
    // numéros des onze sur le terrain 3D (index = place dans le onze)
    G.push3DNumbers = function () {
        const lm = this.liveMatch, sl = lm && lm.simSlots;
        if (!sl || !window.Match3D || !Match3D.setNumbers) return;
        Match3D.setNumbers({ H: (sl.H || []).map(p => (p && p.num) || 0), A: (sl.A || []).map(p => (p && p.num) || 0) });
    };
    G.setShirtNumber = function (id, n) {
        n = Math.round(+n);
        const sq = this.userSquad || [], p = sq.find(x => x.id === id);
        if (!p || !(n >= 1 && n <= 99) || p.num === n) return;
        const other = sq.find(x => x.num === n);
        if (other) other.num = p.num;               // échange
        p.num = n;
        this.showNotification(other ? tf('{a} prend le {n}, {b} récupère le {m}.', { a: p.name, n, b: other.name, m: other.num }) : tf('{a} portera le numéro {n}.', { a: p.name, n }), 'success');
        this.saveGame();
        try { this.renderSquad(); } catch (e) {}
        this.openPlayerCard(id);
    };

    // ── à quels moments on (re)numérote ──
    const after = (name, fn) => { const o = G[name]; if (!o) return; G[name] = function () { const r = o.apply(this, arguments); try { fn.apply(this, arguments); } catch (e) {} return r; }; };
    after('loadGame', function () { this.numberAll(); });
    after('startGame', function () { this.numberAll(); });
    const _save = G.saveGame;
    G.saveGame = function () { try { this.ensureNumbers(this.userSquad); } catch (e) {} return _save.apply(this, arguments); };
    const _run = G.runLiveMatch;
    G.runLiveMatch = function (home, away) {
        try { this.ensureNumbers(home && home.squad); this.ensureNumbers(away && away.squad); } catch (e) {}
        const r = _run.apply(this, arguments);
        try { this.push3DNumbers(); } catch (e) {}
        return r;
    };
    after('simReplace', function () { this.push3DNumbers(); });
    // l'effectif s'affiche avec les numéros à jour
    const _sq = G.renderSquad;
    G.renderSquad = function () { try { this.ensureNumbers(this.userSquad); } catch (e) {} return _sq.apply(this, arguments); };

    // ── fiche du joueur : le numéro, et pour vos joueurs le choix du numéro ──
    const _card = G.openPlayerCard;
    G.openPlayerCard = function (id) {
        _card.apply(this, arguments);
        const m = document.getElementById('player-card-modal');
        const mine = (this.userSquad || []).find(x => x.id === id);
        let p = mine;
        if (!p) { try { Object.values(this.globalData || {}).some(lg => (lg.standings || []).some(c => (p = (c.squad || []).find(x => x.id === id)))); } catch (e) {} }
        if (!m || !p) return;
        if (mine) this.ensureNumbers(this.userSquad);
        const host = m.firstElementChild && m.firstElementChild.nextElementSibling || m.firstElementChild;
        const head = host && host.firstElementChild;
        if (!head || head.querySelector('.n26-num')) return;
        const badge = document.createElement('span');
        badge.className = 'n26-num'; badge.textContent = p.num || '–';
        head.insertBefore(badge, head.firstChild);
        if (mine) {
            const used = new Set(this.userSquad.filter(x => x.id !== id).map(x => x.num));
            const sel = document.createElement('select');
            sel.className = 'n26-sel'; sel.setAttribute('aria-label', t('Numéro de maillot'));
            sel.innerHTML = Array.from({ length: 99 }, (_, i) => i + 1).map(n => `<option value="${n}"${n === p.num ? ' selected' : ''}>${n}${used.has(n) ? ' · ' + t('échange') : ''}</option>`).join('');
            sel.onchange = () => this.setShirtNumber(id, sel.value);
            sel.onclick = e => e.stopPropagation();
            badge.after(sel);
        }
    };

    const css = `
.pnum{display:inline-flex;align-items:center;justify-content:center;min-width:22px;height:18px;margin-inline-end:6px;padding:0 4px;border-radius:5px;background:#1f2937;color:#f97316;font:700 13px Teko,Impact,sans-serif;font-style:normal;vertical-align:1px}
.n26-num{display:inline-flex;align-items:center;justify-content:center;flex:none;min-width:40px;height:40px;padding:0 6px;border-radius:10px;background:#f97316;color:#fff;font:700 28px/1 Teko,Impact,sans-serif}
.n26-sel{flex:none;width:52px;height:28px;border:0;border-radius:8px;background:#1f2937;color:#fff;font:700 12px Inter,sans-serif;padding:0 4px}`;
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
})();
