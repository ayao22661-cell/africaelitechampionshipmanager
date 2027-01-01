// ═══════════════════════════════════════════════════════════════════════════
// PIED FORT (demande de Yao, 31 déc. 2026)
// Chaque joueur a un pied fort et une note de pied faible (1 à 5). Rien n'est ajouté à la sauvegarde :
// le pied se déduit de l'identifiant du joueur, il est donc le même à chaque partie, anciennes comprises.
// Proportions du vrai football : environ un joueur sur quatre est gaucher, surtout dans le couloir gauche.
// En match : pied de frappe à l'écran (match3d.js), ailier qui rentre ou déborde (jeu26.js).
// Les occasions et les buts attendus ne changent pas.
// ═══════════════════════════════════════════════════════════════════════════
(function () {
    'use strict';
    const LEFT = { DG: 0.82, MOG: 0.42, DD: 0.03, MOD: 0.3, DC: 0.22, MDC: 0.17, MC: 0.2, MOC: 0.27, BT: 0.2, G: 0.12 };
    const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); return (h ^ (h >>> 15)) >>> 0; };
    window.footOf = function (p) {
        if (!p) return { foot: 'R', weak: 3 };
        const h = hash('pied:' + (p.id != null ? p.id : p.name)), u = (h % 10007) / 10007, w = ((h >>> 9) % 1009) / 1009;
        const q = LEFT[p.exactPosition];
        return { foot: u < (q == null ? 0.22 : q) ? 'L' : 'R', weak: w < 0.1 ? 1 : w < 0.4 ? 2 : w < 0.78 ? 3 : w < 0.95 ? 4 : 5 };
    };
    window.footLabel = function (p) {
        const f = window.footOf(p), T = typeof t === 'function' ? t : x => x;
        return (f.weak === 5 ? T('Ambidextre') : T(f.foot === 'L' ? 'Gaucher' : 'Droitier')) + ' · ' + T('Pied faible') + ' ' + f.weak + '/5';
    };
    const G = typeof GameManager !== 'undefined' && GameManager.prototype;
    if (G && G.simStatsOf) {
        const _s = G.simStatsOf;
        G.simStatsOf = function (list) {
            const r = _s.apply(this, arguments);
            try { if (Array.isArray(r)) r.forEach((s, i) => { const p = list && list[i]; if (s && p) { const f = window.footOf(p); s.foot = f.foot; s.weak = f.weak; } }); } catch (e) {}
            return r;
        };
    }

    // ── La gauche à gauche ─────────────────────────────────────────────────
    // Le moteur dessinait les deux équipes avec la même largeur : celle qui attaque vers la droite avait
    // son latéral gauche sur le côté droit. On retourne sa formation (et le couloir choisi) pour cette équipe.
    if (typeof MATCHSIM === 'undefined') return;
    const M = MATCHSIM, flip = { left: 'right', right: 'left' };
    const orient = T => {
        if (!T || !(T.dir > 0) || !T.form || T.form === T._mf) return false;
        T.form = T._mf = T.form.map(f => [f[0], 100 - f[1]].concat(f.slice(2)));
        T.chan0 = T.chan; T.chan = flip[T.chan] || T.chan;
        T.p.forEach(p => { p.slot = M.slotOf(p.i, T.form); });
        return true;
    };
    const _init = M.init, _tg = M.applyTargets;
    M.init = function () {
        const r = _init.apply(this, arguments);
        try { ['H', 'A'].forEach(k => { const T = this.team(k); if (T._turned) return; if (T.dir > 0) { orient(T); T._turned = true; T.p.forEach(p => { ['y', 'py', 'ty', 'qy'].forEach(q => { if (typeof p[q] === 'number') p[q] = 100 - p[q]; }); }); } }); } catch (e) { console.warn('[AECM] côtés', e); }
        return r;
    };
    M.applyTargets = function () { try { orient(this.team('H')); orient(this.team('A')); } catch (e) {} return _tg.apply(this, arguments); };
})();
