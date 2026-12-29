// AECM 26 — ce qui coupait le joueur dans son élan (26 déc. 2026, chargé après ads26.js) :
//  1. bouton Retour d'Android : ferme la fenêtre ouverte ou revient à l'écran d'avant (il sortait du jeu) ;
//  2. après un match, les fenêtres attendent leur tour : le résultat d'abord, puis presse, bilan du mois… ;
//  3. un titulaire blessé, suspendu ou en sélection est remplacé avant les compositions (il jouait quand même).
(function () {
    'use strict';
    if (typeof GameManager === 'undefined') return;
    const G = GameManager.prototype;
    const T = s => (typeof window.t === 'function' ? window.t(s) : s);

    // la fenêtre plein écran la plus haute, s'il y en a une
    function top() {
        let best = null, bz = -1;
        document.querySelectorAll('body > div, body > section').forEach(e => {
            const s = getComputedStyle(e);
            if (s.position !== 'fixed' || s.display === 'none' || s.visibility === 'hidden' || s.pointerEvents === 'none') return;
            const r = e.getBoundingClientRect();
            if (r.width < innerWidth * 0.6 || r.height < innerHeight * 0.6) return;
            const z = +s.zIndex || 0;
            if (z >= bz) { bz = z; best = e; }
        });
        return best;
    }

    // ── 1. bouton Retour ── true = géré ; false = MainActivity met le jeu en arrière-plan
    const CLOSE = () => ['Fermer', 'Retour', 'Annuler', 'Plus tard', 'Non merci', 'Régler d\'abord', 'Continuer', 'Passer'].reduce((a, k) => a.concat(k, T(k)), []).map(s => s.toLowerCase());
    let lastBack = 0;
    const twice = () => { const n = Date.now(), ok = n - lastBack < 2000; lastBack = n; return !ok; };   // rien à fermer : deux appuis pour sortir
    window.AECMBack = function () {
        try {
            const a = window.app;
            if (!a) return false;
            const setup = document.getElementById('setup-modal');
            if (setup && !setup.classList.contains('hidden') && getComputedStyle(setup).display !== 'none') {
                if (+(setup.dataset.step || 1) > 1) { a.setupStep(-1); return true; }
                return twice();
            }
            const el = top();
            if (el) {
                if (el.id === 'pm-report') { a.abortPreMatch(); return true; }
                if (el.id === 'lineups') { a.closeLineups(); return true; }
                const btns = [...el.querySelectorAll('button')].filter(b => b.offsetParent !== null && !b.disabled);
                const words = CLOSE();
                const label = b => (b.innerText || '').replace(/[›»\n]/g, ' ').trim().toLowerCase();
                const b = btns.find(x => words.includes((x.getAttribute('aria-label') || '').toLowerCase()))
                    || words.map(w => btns.find(x => label(x) === w)).find(Boolean);
                if (b) { b.click(); return true; }
                const back = el.querySelector('[onclick*="lose"],[onclick*="remove()"]');   // fond cliquable
                if (back && back.tagName !== 'BUTTON') { back.click(); return true; }
                return twice();                                       // une décision est attendue : on ne la prend pas à sa place
            }
            if (a.liveMatch || document.documentElement.classList.contains('in-match')) return twice();
            const dash = document.getElementById('view-dashboard');
            if (dash && dash.classList.contains('hidden-view')) {
                const h = document.getElementById('sm-back');
                const before = document.querySelector('[id^="view-"]:not(.hidden-view)');
                if (h) h.click();
                if (document.querySelector('[id^="view-"]:not(.hidden-view)') === before) a.switchView('dashboard');
                return true;
            }
            return false;
        } catch (e) { return false; }
    };

    // ── 2. une fenêtre à la fois ──
    const queue = [];
    let loop = 0, calm = 0;
    G.whenCalm = function (fn, dropInMatch) {
        queue.push({ fn, dropInMatch });
        if (loop) return;
        calm = 0;
        loop = setInterval(() => {
            if (!queue.length) { clearInterval(loop); loop = 0; return; }
            if (this.liveMatch || document.getElementById('pm-report')) {
                for (let i = queue.length - 1; i >= 0; i--) if (queue[i].dropInMatch) queue.splice(i, 1);
                calm = 0; return;
            }
            if (top()) { calm = 0; return; }
            if (++calm < 3) return;                                   // le tirage de coupe s'ouvre 0,3 s après les notes
            calm = 0;
            try { queue.shift().fn(); } catch (e) { console.warn('[fluide]', e); }
        }, 200);
    };
    window.AECMCalm = () => !queue.length && !top();

    // ── 3. titulaires indisponibles ──
    G.replaceUnavailable26 = function () {
        const sq = this.userSquad || [], done = [];
        for (let i = 0; i < 11 && i < sq.length; i++) {
            const out = sq[i];
            if (!out || this.isAvailable(out)) continue;
            let best = -1, bv = -1e9;
            for (let j = 11; j < sq.length; j++) {
                const p = sq[j];
                if (!this.isAvailable(p) || (p.position === 'GB') !== (out.position === 'GB')) continue;
                const v = (p.ovr || 60) - (p.position === out.position ? 0 : 8) - ((p.energy ?? 100) < 55 ? 12 : 0);
                if (v > bv) { bv = v; best = j; }
            }
            if (best < 0) continue;
            sq[i] = sq[best]; sq[best] = out;
            done.push(sq[i].name + ' ' + T('entre à la place de') + ' ' + out.name);
        }
        if (!done.length) return;
        try { this.updateUserClubForce(); } catch (e) {}
        this.showNotification(done.join(' · '), 'info');
    };
    // ── 4. l'appli passe en arrière-plan : Android peut la fermer à tout moment, on sauvegarde ──
    document.addEventListener('visibilitychange', () => {
        const a = window.app;
        if (!document.hidden || !a || !a.userClubName || !a.userSquad || a.liveMatch || !SaveStore.read()) return;
        try { a.saveGame(); } catch (e) {}
    });

    // ── 5. un titulaire part (vente, contrat, clause) : chacun garde son poste ──
    // Avant : la liste se décalait d'un cran, un défenseur pouvait se retrouver gardien.
    let xi = null;
    G.keepXI26 = function () {
        const sq = this.userSquad;
        if (!Array.isArray(sq) || this.liveMatch) return;
        const now = () => ({ club: this.userClubName, season: this.currentSeason || 1, p: sq.slice(0, 11).map(p => ({ id: p.id, pos: p.position })) });
        if (xi && xi.club === this.userClubName && xi.p.length === 11 && sq.length >= 11) {
            const ids = new Set(sq.map(p => p.id)), lost = xi.p.filter(o => !ids.has(o.id)).length;
            if (lost && lost < 7) {
                const kept = new Set(xi.p.filter(o => ids.has(o.id)).map(o => o.id));
                const rest = sq.filter(p => !kept.has(p.id));
                const eleven = xi.p.map(o => sq.find(p => p.id === o.id) || null);
                eleven.forEach((v, i) => {
                    if (v) return;
                    const pos = xi.p[i].pos;
                    let b = -1, bv = -1e9;
                    rest.forEach((p, j) => {
                        const s = (p.ovr || 60) - (p.position === pos ? 0 : (p.position === 'GB') !== (pos === 'GB') ? 60 : 8) - (this.isAvailable(p) ? 0 : 40);
                        if (s > bv) { bv = s; b = j; }
                    });
                    eleven[i] = rest.splice(b, 1)[0];
                });
                sq.splice(0, sq.length, ...eleven, ...rest);
            }
        }
        xi = now();
    };
    // plus aucun gardien disponible : la direction en recrute un, sinon un joueur de champ gardait le but
    G.ensureKeeper26 = function () {
        const sq = this.userSquad || [];
        if (!sq.some(p => p.position === 'GB' && this.isAvailable(p))) {
            const ovr = Math.max(55, ((this.getMyClub() || {}).force || 65) - 8);
            sq.push(Generator.randomPlayer('GB', (this.globalData[this.userLeagueId] || {}).region || 'francophone', ovr, ovr + 8));
            const m = tf("Effectif sous le seuil critique : la direction a recruté {n} joueur(s) d'urgence pour compléter le groupe.", { n: 1 });
            this.showNotification(m, 'info');
        }
        if (sq[0] && sq[0].position !== 'GB') {
            let b = -1;
            sq.forEach((p, i) => { if (p.position === 'GB' && this.isAvailable(p) && (b < 0 || (p.ovr || 0) > (sq[b].ovr || 0))) b = i; });
            if (b > 0) { const o = sq[0]; sq[0] = sq[b]; sq[b] = o; }
        }
    };
    const _save = G.saveGame;
    G.saveGame = function () {
        try {
            if (!this._friendly26) {
                this.keepXI26();
                // l'effectif enregistré est celui du club : après une vente en Europe, le joueur vendu y restait
                const c = this.getMyClub();
                if (c && Array.isArray(this.userSquad)) c.squad = this.userSquad;
            }
        } catch (e) { console.warn('[fluide]', e); }
        return _save.apply(this, arguments);
    };

    const _line = G.showLineups;
    G.showLineups = function () {
        try { this.keepXI26(); this.ensureKeeper26(); this.replaceUnavailable26(); } catch (e) { console.warn('[fluide]', e); }
        return _line.apply(this, arguments);
    };
})();
