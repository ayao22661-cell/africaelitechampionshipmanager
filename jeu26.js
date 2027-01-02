// ═══ JEU 26 : le jeu sur la pelouse (31 déc. 2026) ═══════════════════════════════════════
// Retour de Yao : « on est à 0,5 % de FM ou SM » — ballon qui ne touche pas les pieds, joueurs qui ne
// réagissent pas, défenseurs qui reculent, pas de frappe enroulée, gardien qui plonge à côté.
// Mesuré avant (tempo Lent) : un tir partait à 17 m/s, une passe à 10 m/s, 18 joueurs sur 22 ne
// recevaient un ordre que toutes les 5,6 s, le défenseur le plus proche était à 7,8 m du porteur.
// Ce module complète MATCHSIM (moteur « fga ») sans toucher au calcul des buts :
//   1. frappes et passes à de vraies vitesses, trajectoires en cloche calculées par la gravité, effet ;
//   2. prise d'élan : le ballon part quand le pied le frappe ;
//   3. les vingt joueurs décident dix fois par seconde : marquage, couverture, soutien, appels ;
//   4. le défenseur ne recule plus sans fin, il tient et ferme ;
//   5. les ailiers débordent, ou rentrent et enroulent au second poteau.
// localStorage « aecm_jeu » = '0' rend l'ancien comportement.
(() => {
    'use strict';
    if (typeof MATCHSIM === 'undefined') return;
    try { if (localStorage.getItem('aecm_jeu') === '0') return; } catch (e) {}
    const M = MATCHSIM, MX = 1.05, MY = 0.68, G = 9.81;
    const cl = (v, a, b) => (v < a ? a : v > b ? b : v), R = (a, b) => a + Math.random() * (b - a);
    const met = (ax, ay, bx, by) => Math.hypot((ax - bx) * MX, (ay - by) * MY);
    const fga = () => M.engine === 'fga';

    // ── 1. FRAPPES ───────────────────────────────────────────────────────────────────────
    // vitesse moyenne du ballon (m/s) selon la façon de frapper
    const SPEED = { power: [27, 31], placed: [20, 24], curl: [20, 23], chip: [12, 14], volley: [24, 28], head: [14, 17], bicycle: [20, 23], none: [23, 27] };
    const _shoot = M.shoot;
    M.shoot = function (key, shooter, o) {
        if (!fga()) return _shoot.call(this, key, shooter, o);
        o = Object.assign({}, o || {});
        const T = this.team(key), from = o.from || { x: shooter.x, y: shooter.y };
        const side = Math.abs(from.y - 50) * MY, d0 = met(from.x, from.y, T.atkX, 50);
        // la façon de frapper vient de la position : excentré à portée → enroulée au second poteau ;
        // de loin dans l'axe → lourde ; près du but → plat du pied
        if (!o.sp && !o.head && !this.psoGoal && !o.stay && (!o.style || (this.lastShot && this.lastShot.pot))) {
            const cut = shooter.cutIn && this.now() - shooter.cutIn < 5000, r = Math.random();
            o.style = d0 > 12 && d0 < 28 && (cut || side > 6) && r < (cut ? 0.9 : 0.7) ? 'curl'
                : d0 > 21 ? (r < 0.65 ? 'power' : 'curl') : d0 < 13 ? (r < 0.6 ? 'placed' : 'power') : r < 0.45 ? 'power' : r < 0.75 ? 'placed' : 'curl';
            o.peak = null; o.curve = null;
            if (this.lastShot) this.lastShot.style = this.lastShot.pot ? o.style : this.lastShot.style;
        }
        // penalty, coup franc : le temps d'une vraie course d'élan avant le geste
        if (o.stay && (o.sp === 'penalty' || o.sp === 'freekick') && o.lead) o.lead = 1050;
        const gz = shooter && shooter.gs && shooter.gs.z ? shooter.gs : null;
        if (gz) { o.style = gz.e.k === 'z1' ? 'curl' : gz.e.k === 'z4' ? 'chip' : o.style === 'curl' ? 'power' : o.style; o.from = gsPos(gz, gz.e.m[1]); }
        _shoot.call(this, key, shooter, o);
        const s = this.shotFly;
        if (!s) return;
        s.sp = o.sp || (this.psoGoal ? 'penalty' : null);
        const v = SPEED[o.head ? 'head' : s.style] || SPEED.none;
        const k = 1 + cl((this.rate(key, shooter, 'sho') - 70) * 0.004, -0.08, 0.1);
        const ms = s.sp === 'penalty' ? R(22, 26) : s.sp === 'freekick' ? R(22, 25) : R(v[0], v[1]) * k;
        s.dur = cl(met(s.fromX, s.fromY, s.toX, s.toY) / ms * 1000, 300, 1700);
        this.eta = s.t0 + s.dur;
        if (this.outcome) shape(this, s);
        const L = window.GESTES26;
        if (L && !gz && !o.sp && !o.head && !o.stay && !this.psoGoal && (o.lead || 0) > 1200 && !/volley|bicycle/.test(s.style || '')) {
            const dri = this.rate(key, shooter, 'dri'), pool = Object.keys(L.l).filter(n => /^z[124]$/.test(L.l[n].k) && 50 + (L.l[n].t - 60) * 0.9 <= dri && (L.l[n].k !== 'z4' || s.style === 'chip'));
            const gx = (T.atkX - s.fromX) * MX, gy = (50 - s.fromY) * MY, gl = Math.hypot(gx, gy) || 1;
            s.zi = shooter.i; s.zc = [];
            for (let i = 0; i < 8 && pool.length; i++) { const b = pool[(Math.random() * pool.length) | 0], m = Math.random() < 0.5 ? 1 : -1, n = m > 0 ? b : b + '_m'; if (L.ok(n)) s.zc.push({ n, e: L.l[b], s: m, sp: 1.12, hx: gx / gl, hy: gy / gl }); }
        }
    };
    // hauteur à l'arrivée, cloche due à la gravité, sens de l'effet
    function shape(sim, s) {
        const o = sim.outcome, st = s.fromZ > 1 ? 'head' : s.style, T = sim.team(s.side), D = sim.psoGoal ? sim.psoGoal.dir : T.dir;
        const sec = s.dur / 1000, wide = (s.fromY - 50) * MY;
        // enroulée depuis le côté : second poteau
        if (st === 'curl' && !s.clear && Math.abs(wide) > 4) {
            const far = wide > 0 ? -1 : 1;
            if (o === 'goal' || o === 'miss') s.toY = 50 + far * Math.abs(s.toY - 50);
        }
        // le vrai montant est à 3,66 m du centre : avant, la frappe « sur le poteau » rebondissait dans le vide à 2,4 m,
        // et des tirs « à côté » passaient à l'intérieur du but
        const sg = Math.sign(s.toY - 50) || 1;
        if (s.post) { s.toX = D > 0 ? 99.78 : 0.22; if (!s.bar) s.toY = 50 + sg * 3.62 / MY; }
        else if (o === 'miss' && !s.clear && Math.abs(s.toY - 50) * MY < 4.05 && Math.random() < 0.6) s.toY = 50 + sg * R(4.05, 5.4) / MY;
        const off = Math.abs(s.toY - 50) * MY;
        let z;
        if (s.bar) z = 2.38;
        else if (s.clear) z = 0.15;
        else if (o === 'miss' && !s.post) z = off < 3.95 ? R(2.75, 3.7) : R(0.15, 2.0);
        else z = s.sp === 'penalty' ? R(0.15, 1.6) : st === 'curl' ? R(0.9, 2.1) : st === 'placed' ? R(0.11, 0.6) : st === 'power' ? R(0.3, 1.9)
            : st === 'chip' ? R(0.9, 1.7) : st === 'head' ? R(0.25, 1.6) : R(0.2, 1.6);
        s.endZ = z;
        s.peak = G * sec * sec / 8;
        if (z < 0.4 && !s.fromZ) s.peak = Math.min(s.peak, 0.12);             // ras de terre
        if (s.sp === 'freekick') s.peak = Math.max(s.peak, 1.75);            // par-dessus le mur, puis il plonge
        if (st === 'chip') s.peak = Math.max(s.peak, 2.1);
        // effet : le ballon part à l'extérieur du but et revient
        const out = Math.sign(s.toY - 50) || 1, dist = met(s.fromX, s.fromY, s.toX, s.toY);
        const mag = s.sp === 'penalty' || st === 'head' ? 0 : st === 'curl' ? cl(dist * 0.105, 1.1, 2.7) : s.sp === 'freekick' ? R(1.5, 2.4) : R(0, 0.45);
        s.curve = D * out * mag;
    }
    const _outcome = M.applyOutcome;
    M.applyOutcome = function () {
        const s = this.shotFly;
        if (fga() && s && this.outcome && this.lastShot && this.lastShot.pot && !this.psoGoal && !s.stay) {
            const g = this.team(this.other(s.side)).p[0];                      // l'arrêt se fait là où est VRAIMENT le gardien
            if (g && g.qx != null) { g.x = g.tx = g.qx; g.y = g.ty = g.qy; }
        }
        _outcome.call(this);
        if (fga() && this.shotFly && this.outcome) shape(this, this.shotFly);
    };

    // ── 2. PASSES ────────────────────────────────────────────────────────────────────────
    const _pass = M.pass;
    M.pass = function (key, toIdx, action, canCut) {
        if (!fga()) return _pass.call(this, key, toIdx, action, canCut);
        // partenaire nettement hors-jeu : le passeur le voit et sert le meilleur joueur en règle
        if (action !== 'throw' && !(this.spot && this.spot.kind === 'corner')) {
            const T0 = this.team(key), R0 = T0.p[toIdx], B0 = this.ball;
            if (R0 && R0.qx != null && this.offsideBy(key, R0) > 1.2) {
                let b = null, bs = 1e9;
                T0.p.forEach(q => { if (q === R0 || q.off || q.role === 'GK' || q.i === B0.idx || this.offsideBy(key, q) > 0) return; const d = met(B0.x, B0.y, q.qx, q.qy); if (d < 5) return; const v = met(q.qx, q.qy, R0.qx, R0.qy) + d * 0.4; if (v < bs) { bs = v; b = q; } });
                if (b) { toIdx = b.i; if (action === 'through') action = 'short'; }
            }
        }
        const T = this.team(key), by = this.ball.idx, P = T.p[by], Q = T.p[toIdx], hand = action === 'throw';
        let ax = null, ay = null;
        if (Q && Q.qx != null && Q.role !== 'GK' && !hand && canCut) {
            // dans la course du receveur ; en profondeur, devant lui
            const d = met(this.ball.x, this.ball.y, Q.qx, Q.qy), sec = cl(d / 15, 0.3, 1.6), deep = action === 'through' ? 4.5 : 0;
            ax = Q.qx + Q.vx * sec * 0.75 / MX + T.dir * deep / MX; ay = Q.qy + Q.vy * sec * 0.75 / MY + (50 - Q.qy) * (deep ? 0.06 : 0);
            if (deep) ax = T.dir > 0 ? Math.min(ax, Math.max(91, Q.qx)) : Math.max(ax, Math.min(9, Q.qx));
            ax = cl(ax, 3, 97); ay = cl(ay, 3, 97);
            Q.tx = ax; Q.ty = ay;
        }
        _pass.call(this, key, toIdx, action, canCut);
        const f = this.ball.fly;
        if (!f || f.by != null) return;
        if (ax != null && f.toX == null) { f.aimX = ax + T.dir * 0.9; f.aimY = ay + 0.4; }
        const ex = f.toX != null ? f.toX : f.aimX != null ? f.aimX : Q ? Q.qx : f.fromX, ey = f.toY != null ? f.toY : f.aimY != null ? f.aimY : Q ? Q.qy : f.fromY;
        const d = met(f.fromX, f.fromY, ex, ey);
        // allure réelle : 13 à 20 m/s au sol, davantage pour un ballon long
        if (!hand) f.dur = Math.min(f.dur, Math.max(260, d / (action === 'recycle' ? 12.5 : 14.5) * 1000 + 180));
        f.act = action;
        // prise d'élan : le ballon reste au pied jusqu'au contact, l'heure d'arrivée ne change pas
        if (!hand && P && !this.ball.fixed) {
            const gk = P.role === 'GK', w = gk ? 640 : Math.round(Math.min(230, f.dur * 0.3));
            f.by = by; f.t0 += w; if (!gk) f.dur = Math.max(220, f.dur - w);
            if (gk && this.gkHas) f.fromZ = action === 'short' || action === 'recycle' ? 1.7 : 0.5;
            const q = this.evq || [];
            for (let i = q.length - 1; i >= 0; i--) if (q[i].type === 'pass' && q[i].side === key && q[i].idx === by) { q[i].hit = w; break; }
        }
    };
    // relance : après un arrêt, le gardien garde le ballon dans les mains (il ne roule plus devant lui)
    const _gkick = M.goalKick;
    M.goalKick = function (key) {
        const has = fga() && this._heldBy === key && this.now() - (this._heldT || 0) < 12000;
        _gkick.call(this, key);
        this._heldBy = null;
        if (has) { const g = this.team(key).p[0]; this.ball.fly = null; this.gkHas = true; g.tx = this.team(key).goalX + this.team(key).dir * 9; }
        else {
            this.gkHas = false;
            // ballon sorti : un autre est posé devant les six mètres (avant, le ballon rentrait tout seul en glissant jusqu'au gardien)
            const f = this.ball.fly, T = this.team(key);
            if (fga() && f && (f.fromX > 99.4 || f.fromX < 0.6)) { f.fromX = T.goalX + T.dir * 5.4; f.fromY = 50 + (f.fromY < 50 ? -1.5 : 1.5); f.t0 = this.now(); f.dur = 420; f.peak = 0; this.ball.x = f.fromX; this.ball.y = f.fromY; this._newBall = this.now(); }
        }
    };
    // après un but : coupure télé, puis l'engagement est prêt (avant, le ballon retraversait seul 50 m depuis le filet)
    // règle de l'engagement : chacun dans son camp, l'adversaire à 9,15 m, jusqu'à ce que le ballon soit joué
    const _targets = M.applyTargets;
    M.applyTargets = function () {
        const r = _targets.apply(this, arguments);
        ownHalf(this);
        return r;
    };
    function ownHalf(sim) {
        if (sim.phase === 'kickoff' && fga()) ['H', 'A'].forEach(k => {
            const T = sim.team(k), own = k === sim.ball.side;
            T.p.forEach(p => {
                if (p.off) return;
                if (own && p.i === sim.ball.idx) { p.tx = 50 - T.dir * 0.9; p.ty = 50; return; }
                let back = 1.2;                                                    // m derrière la ligne médiane
                const dy = (p.ty - 50) * MY;
                if (!own && Math.abs(dy) < 9.8) back = Math.max(back, Math.sqrt(9.8 * 9.8 - dy * dy));
                if ((p.tx - 50) * T.dir * MX > -back) p.tx = 50 - T.dir * back / MX;
            });
        });
    }
    const _go = M.director;
    M.director = function (state) {
        const r = _go.apply(this, arguments), f = this.ball.fly;
        if (state !== 'center' || !fga() || !f || !f.rest) return r;
        ownHalf(this);
        const late = ['H', 'A'].some(k => this.team(k).p.some(p => !p.off && p.qx != null && met(p.qx, p.qy, p.tx, p.ty) > 14));      // trop loin pour revenir à temps
        if (met(f.fromX, f.fromY, 50, 50) < 25 && !late) return r;
        const OUT = 380, IN = 520, side = this.ball.side, idx = this.ball.idx;
        this.placeBall(f.fromX, f.fromY); this.ball.hard = true;
        const S3 = () => (typeof Match3D !== 'undefined' && Match3D._S && Match3D._S.enabled && Match3D._S.ready ? Match3D._S : null), t0 = this.now();
        const pose = () => {
            ownHalf(this);
            ['H', 'A'].forEach(k => this.team(k).p.forEach(p => {
                if (p.off) return;
                p.x = p.px = p.cx = p.tx; p.y = p.py = p.cy = p.ty; p.run = 0;
            }));
            this.tickAt = this.now(); this.curDur = 1; this.snapPhys();
            this.locked = 0;
            this.placeBall(50, 50); this.ball.side = side; this.ball.idx = idx;
            this.holdUntil = this.now() + 900;
        };
        const cut = () => {
            this.note('cut', side, idx, { out: OUT, inn: IN });
            if (this.onCut) { try { this.onCut('out', OUT, IN); } catch (e) {} }
            this.later(OUT, () => {
                pose();
                this.later(140, () => this.note('snap', side, idx));      // l'image revient une fois tout le monde posé
                if (this.onCut) { try { this.onCut('snap', OUT, IN); } catch (e) {} }
            });
        };
        // ordre télé : but, célébration, ralenti, engagement. Tant que le ralenti est attendu, on rentre dans son camp ;
        // tout se met en place pendant qu'il passe. Sans ralenti : fondu tout de suite.
        let seen = 0;
        const wait = () => {
            if (!this.active || this.phase !== 'kickoff') return;
            const S = S3();
            if (S && S.rp && !S.rp.ending) { if (!seen) seen = performance.now(); if (performance.now() - seen < 2600) { setTimeout(wait, 60); return; } }
            if (seen) { pose(); return; }
            if (S && S.recFreezeAt && this.now() - t0 < 5000) { this.holdUntil = this.now() + 600; setTimeout(wait, 60); return; }      // (les minuteries du moteur sont figées pendant le ralenti)
            cut();
        };
        wait();
        return r;
    };
    // ballon repoussé : il part de la hauteur des gants, et de la barre ou du poteau à la vitesse du rebond
    const _parry = M.parry;
    M.parry = function (s) { _parry.call(this, s); const f = this.ball.fly; if (!fga() || !f) return;
        f.fromZ = Math.min(2.4, s.endZ || 0.5);
        // il contourne le poteau (avant, le ballon dévié traversait le coin du but), ou passe au-dessus de la barre
        const D = this.team(s.side).dir, line = D > 0 ? 100 : 0, u = cl((line - f.fromX) / ((f.toX - f.fromX) || 1), 0.15, 0.95), y0 = f.fromY - 50, sg = Math.sign(y0) || 1;
        if (f.fromZ > 1.5 && Math.random() < 0.55) { f.toY = f.fromY + sg * R(1, 5); f.toX = line + D * R(5, 7); f._z = 3.1; }
        else f.toY = cl(50 + y0 + (sg * R(4.5, 6) / MY - y0) / u, 3, 97);
        f.dur = cl(met(f.fromX, f.fromY, f.toX, f.toY) / 11 * 1000, 550, 1100);
    };
    // toutes les trajectoires en l'air (passes, centres, corners, dégagements)
    function prep(sim, f) {
        f._j = true;
        const T = sim.team(f.side || sim.ball.side);
        const ex = f.toX != null ? f.toX : f.aimX != null ? f.aimX : null, ey = f.toY != null ? f.toY : f.aimY;
        let d = 0;
        if (ex != null) d = met(f.fromX, f.fromY, ex, ey);
        else { const q = f.idx != null && T.p[f.idx]; if (q) d = met(f.fromX, f.fromY, q.qx != null ? q.qx : q.x, q.qy != null ? q.qy : q.y); }
        if (f.peak > 1.2) {
            f.endZ = sim.flyEndZ(f);
            f.peak = cl(G * f.dur * f.dur / 8e6, 0.9, 7); f.zMul = 1; if (f._z) f.peak = Math.max(f.peak, f._z - f.fromZ / 2);
            f.bow = (Math.random() < 0.5 ? -1 : 1) * cl(d * 0.035, 0.2, 1.6);
        } else if (f.peak <= 0.4 && !f.fromZ) {                                // au sol : il roule, il ne saute plus
            f.endZ = 0; f.peak = 0.03; f.bow = (Math.random() < 0.5 ? -1 : 1) * cl(d * 0.012, 0, 0.35);
        }
        f.len = d;
    }
    const _now = M.ballNow;
    M.ballNow = function () {
        if (!fga()) return _now.call(this);
        let f = this.ball.fly;
        if (f && !f._j) prep(this, f);
        if (f && f.by != null && this.now() < f.t0) {
            this.sync(); this.runLater();
            if (this.ball.fly !== f || this.now() >= f.t0) return _now.call(this);
            const p = this.playerNow(f.side, f.by), dir = this.team(f.side).dir;
            this.ball.x = f.fromX = p.x + dir * 0.9; this.ball.y = f.fromY = p.y + 0.4; this.ball.z = 0;
            return this.ball;
        }
        const sh0 = this.shotFly, b = _now.call(this);
        if (sh0 && !this.shotFly) { if (this.outcome === 'save' && !sh0.dbl) { this._heldBy = this.other(sh0.side); this._heldT = this.now(); } }
        if (sh0 && sh0.post && this.ball.fly && !this.ball.fly._j) { const q = this.ball.fly; q.fromZ = Math.max(0.1, sh0.endZ || 0.2); q.dur = Math.max(420, met(q.fromX, q.fromY, q.toX, q.toY) / 13 * 1000); }
        if (this.gkHas && this.ball.fly && this.ball.fly.by == null || this.ball.idx !== 0) this.gkHas = false;
        if (f && this.ball.fly === f && f.bow) {
            const a = cl((this.now() - f.t0) / f.dur, 0, 1), dx = (b.x - f.fromX) * MX, dy = (b.y - f.fromY) * MY, l = Math.hypot(dx, dy);
            if (l > 0.5) { const w = f.bow * 4 * a * (1 - a); b.x += -dy / l * w / MX; b.y += dx / l * w / MY; }
        }
        return b;
    };

    // ── 3. LES VINGT JOUEURS ─────────────────────────────────────────────────────────────
    // le placement tactique (commit) reste la base : on retient où était le ballon à ce moment-là
    const _commit = M.commit;
    M.commit = function (a, b) {
        _commit.call(this, a, b);
        if (!fga()) return;
        this._cb = { x: this.ball.x, y: this.ball.y };
        ['H', 'A'].forEach(k => this.team(k).p.forEach(p => { p.hx = p.x; p.hy = p.y; }));
    };
    const _win = M.winBall;
    M.winBall = function (w, p) { this._turnT = this.now(); return _win.call(this, w, p); };
    // allure selon la distance à couvrir : il marche, trottine, court, sprinte
    const go = (p, x, y, hot) => {
        const d = met(p.qx, p.qy, x, y);
        p.ai = { x: cl(x, 1.5, 98.5), y: cl(y, 2, 98), urgent: false, sprint: d > (hot ? 13 : 24), slow: d > (hot ? 8 : 15) ? 0.92 : d > (hot ? 3.5 : 7) ? 0.62 : d > 1.6 ? 0.42 : 0.26 };
    };
    // couloir de passe : distance (m) de l'adversaire le plus proche de la ligne ballon → point
    function lane(O, bx, by, x, y) {
        const vx = (x - bx) * MX, vy = (y - by) * MY, L = vx * vx + vy * vy || 1; let m = 6;
        for (const o of O.p) {
            if (o.off || o.role === 'GK') continue;
            const ox = (o.qx - bx) * MX, oy = (o.qy - by) * MY, u = (ox * vx + oy * vy) / L;
            if (u < 0.08 || u > 1.05) continue;
            m = Math.min(m, Math.hypot(ox - vx * u, oy - vy * u));
        }
        return m;
    }
    const near = (T, x, y) => { let m = 99; for (const o of T.p) if (!o.off && o.role !== 'GK') m = Math.min(m, met(o.qx, o.qy, x, y)); return m; };

    const _ai = M.aiStep;
    M.aiStep = function (t) {
        if (t < (this._aiT || 0)) return;
        _ai.call(this, t);
        if (!fga()) return;
        const key = this.ball.side, ok = this.other(key), T = this.team(key), O = this.team(ok), C = T.p[this.ball.idx];
        if (!C || C.off) return;
        const f = this.ball.fly, aim = f && f.aimX != null;
        const bx = aim ? f.aimX - T.dir * 0.9 : C.qx, by = aim ? f.aimY - 0.4 : C.qy;
        const free = q => !q.off && q.role !== 'GK' && !(q.lunge && t < q.lunge.until) && t >= (q.downUntil || 0) && t >= q.beaten;
        // le receveur va AU ballon
        if (aim && C.role !== 'GK' && free(C)) C.ai = { x: cl(bx, 2, 98), y: cl(by, 2, 98), sprint: met(C.qx, C.qy, bx, by) > 2.5, urgent: true, slow: 1 };
        const gkHolds = !f && C.role === 'GK', six = this.inOwnSix(T.goalX, bx, by), cp = this.cpress && this.cpress[ok] > 0;
        const hunt = !!(this.chance && this.chance.key === ok), turned = t - (this._turnT || 0) < 4500;
        const cb = this._cb || { x: bx, y: by };

        // ── le premier défenseur : il vient, il tient, il ne recule plus sans fin
        const used = new Set();
        const shO = shoutOf(this, ok), shT = shoutOf(this, key), gkP = !!O.pressGK && (bx - T.goalX) * T.dir * MX < 30;
        const list = O.p.filter(free).map(q => [q, met(q.qx, q.qy, bx, by)]).sort((a, b) => a[1] - (a[1] < 13 && RB(a[0]).hunt || 0) - b[1] + (b[1] < 13 && RB(b[0]).hunt || 0));      // stoppeur et récupérateur sortent les premiers
        const D = list[0] && list[0][0], dD = list[0] ? list[0][1] : 99;
        if (D && dD < 28) {
            used.add(D);
            if (!D.act && !gkHolds && !(six && !f)) {
                const own = (bx - 50) * O.dir < 0, dG = met(bx, by, O.goalX, 50);
                let gap = O.press === 'all' || cp || hunt ? 0.6 : O.press === 'half' ? (own ? 0.7 : 4) : (dG < 44 ? 0.8 : own ? 3.5 : 9);
                if (gkP) gap = 0.6; else if (shO === 'demand') gap = Math.min(gap, 1.4); else if (shO === 'calm') gap += 0.6;
                const gx = (O.goalX - bx) * MX, gy = (50 - by) * MY, gl = Math.hypot(gx, gy) || 1;
                // il anticipe la course du porteur
                const px = bx + (f ? 0 : C.vx * 0.25 / MX), py = by + (f ? 0 : C.vy * 0.25 / MY);
                const x = px + gx / gl * gap / MX, y = py + gy / gl * gap / MY;
                const goalSide = ((D.qx - bx) * MX * gx + (D.qy - by) * MY * gy) / gl > 0.4;
                const back = ((x - D.qx) * MX * gx + (y - D.qy) * MY * gy) / gl > 0;       // rejoindre ce point le ferait reculer
                // face au porteur : appuis bas, il cède le terrain lentement et laisse venir le duel
                // (2 janv. 2027, retour de Yao : « il se replie et n'attaque pas ») : il ne temporise qu'un court instant, puis il va au ballon.
                // Un joueur averti ou moins bon défenseur attend un peu plus ; une équipe qui presse n'attend presque pas.
                if (D._hc !== C || dD > 6.5) { D._hc = C; D._ht = 0; }
                if (dD < 5 && !D._ht) D._ht = t;
                const wait = (D.booked ? 900 : 620) * (O.press === 'all' || cp || hunt ? 0.4 : O.press === 'half' ? 0.8 : 1) * cl(1.5 - this.rate(ok, D, 'def') / 130, 0.75, 1.2);
                const engage = !f && D._ht && t - D._ht > wait && !C.act && gap < 3;      // hors de sa zone de pressing, il attend en bloc
                const hold = !engage && goalSide && back && dD < 5;
                D.ai = { x: this.keepOutX(T.goalX, x, y, gkHolds), y, sprint: !hold && dD > 1.8, urgent: true, slow: hold ? (dD < 2.4 ? 0.5 : 0.36) : 1 };
                if (engage) {
                    // il attaque le ballon lui-même, qui est devant le porteur
                    D.ai.x = this.keepOutX(T.goalX, bx + (T.dir * 0.5 + C.vx * 0.22) / MX, by + C.vy * 0.22 / MY, gkHolds); D.ai.y = by + C.vy * 0.22 / MY;
                    if (dD < 2.0 && t >= D.tkCd && !(C.lunge && t < C.lunge.until) && Math.random() < 0.07 * (D.booked ? 0.5 : 1) * (shO === 'calm' ? 0.55 : shO === 'demand' ? 1.3 : 1) * (RB(D).hunt ? 1.25 : 1)) this.startTackle(ok, D, key, C, t);
                }
            }
        }
        const cov = list[1] && list[1][1] < 20 ? list[1][0] : null;
        if (cov) used.add(cov);                                                // couverture : consigne d'origine gardée
        // le deuxième vient fermer l'autre côté : le porteur est pris à deux dans la moitié défensive
        if (cov && !f && !gkHolds && !six && !cov.act) {
            const dG = met(bx, by, O.goalX, 50), zone = O.press === 'all' || cp || hunt ? 70 : O.press === 'half' ? 56 : 44;
            if (dG < zone && list[1][1] < (O.press === 'all' || cp || hunt ? 20 : 15)) {
                const gx = (O.goalX - bx) * MX, gy = (50 - by) * MY, gl = Math.hypot(gx, gy) || 1, nx = -gy / gl, ny = gx / gl;
                const sd = ((cov.qx - D.qx) * MX * nx + (cov.qy - D.qy) * MY * ny) >= 0 ? 1 : -1, g = this.cov26 || 2.1;
                const x = bx + (C.vx * 0.25 + gx / gl * g + nx * sd * 1.5) / MX, y = by + (C.vy * 0.25 + gy / gl * g + ny * sd * 1.5) / MY;
                cov.ai = { x: this.keepOutX(T.goalX, x, y, gkHolds), y: cl(y, 2, 98), sprint: list[1][1] > 5, urgent: true, slow: 1 };
            }
        }

        // ── marquage : plus on est près du but, plus on colle son homme, côté but
        const rest = O.p.filter(q => free(q) && !used.has(q)), mark = new Map();
        // PRESSING TOUT TERRAIN : les solutions courtes du porteur sont prises une par une ; PRESSING BAS : le bloc recule et attend
        const high = (bx - 50) * O.dir > 0, tight = (O.press === 'all' || gkP || (cp && O.press !== 'area')) && high && !gkHolds;
        if (tight) {
            const n = gkP ? 4 : O.press === 'all' ? (O.mentality === 'defensive' ? 2 : O.mentality === 'offensive' ? 4 : 3) : 2;
            T.p.filter(a => !a.off && a.role !== 'GK' && a !== C).map(a => [a, met(a.qx, a.qy, bx, by)]).filter(a => a[1] < 26).sort((a, b) => a[1] - b[1]).slice(0, n).forEach(([a]) => {
                let best = null, bc = 22;
                rest.forEach(q => { if (mark.has(q) || q.slot === 'DC') return; const c = met(q.qx, q.qy, a.qx, a.qy) - (q.mk === a.i ? 2.5 : 0); if (c < bc) { bc = c; best = q; } });
                if (best) { mark.set(best, [a, 24]); best.mk = a.i; }
            });
        }
        const shiftB = !high || gkHolds ? 0 : O.press === 'all' ? 7 : O.press === 'area' ? (O.style === 'counter' ? -9 : -6) : O.style === 'counter' ? -3 : 0, shD = (gkP ? 5 : 0) + (shO === 'demand' ? 4 : shO === 'tighten' ? -4 : 0);
        T.p.filter(a => !a.off && a.role !== 'GK' && a !== C).map(a => { const g = met(a.qx, a.qy, O.goalX, 50); return [a, a.marked ? Math.min(g, 22) : g]; }).filter(a => a[1] < 46).sort((a, b) => a[1] - b[1]).forEach(([a, dg]) => {
            if ([...mark.values()].some(m => m[0] === a)) return;
            let best = null, bc = 13;
            rest.forEach(q => {
                if (mark.has(q)) return;
                const c = met(q.qx, q.qy, a.qx, a.qy) + (q.role === 'ATT' ? 9 : q.role === 'MIL' ? 1.5 : 0) - (q.mk === a.i ? 2.5 : 0);
                if (c < bc) { bc = c; best = q; }
            });
            if (best) { mark.set(best, [a, dg]); best.mk = a.i; }
        });
        // la ligne défensive tient ensemble : haute, elle monte et joue le hors-jeu ; basse, chacun suit son homme
        const bk4 = O.p.filter(q => !q.off && q.role === 'DEF'), lineD = bk4.length ? bk4.reduce((s, q) => s + (q.hx != null ? q.hx : q.x), 0) / bk4.length + (bx - cb.x) * 0.4 : null;      // (décalée plus bas par sh3)
        // BLOC COMPACT (2 janv. 2027, demande de Yao) : les trois lignes montent et descendent ensemble, comme dans le vrai football. Avant, les
        // attaquants restaient plantés 12 m devant le ballon et l'équipe s'étirait sur 60 m. Hauteurs en mètres depuis son propre but.
        const bm = (bx - O.goalX) * O.dir * MX, lvl = r => { const l = O.p.filter(q => !q.off && q.role === r); return l.length ? l.reduce((v, q) => v + ((q.hx != null ? q.hx : q.x) + (bx - cb.x) * (r === 'ATT' ? 0.22 : 0.4) - O.goalX) * O.dir * MX, 0) / l.length : 0; };
        const hL = O.line === 'high' ? 1 : O.line === 'low' ? -1 : 0, cap = (O.press === 'all' ? 84 : O.press === 'area' ? 47 : 62) + hL * 3 + (shO === 'demand' ? 6 : shO === 'tighten' ? -5 : 0);
        const upA = O.style === 'counter' ? 5 : O.style === 'direct' ? 3 : 0;                      // un point d'appui devant pour repartir
        let aT = cl(Math.min(bm - 1, cap) + upA, 36, 88);                                         // première ligne : à hauteur du ballon, jamais au-delà de la zone de pressing
        let dT = Math.min(lvl('DEF') + (O.press === 'all' && bm > 55 ? 4 : O.press === 'area' ? -3 : 0), 52); const lg = O.press === 'all' ? 36 - hL * 3 : 33 - hL * 2; if (O.press === 'all') dT = Math.max(dT, aT - lg); else { const ex = Math.max(0, aT - dT - lg), up = hL < 0 || O.press === 'area' ? 0.15 : 0.5; dT += ex * up; aT -= ex * (1 - up); } dT = Math.min(dT, Math.max(18, bm - 7));
        const mT = dT + (aT - dT) * 0.5, sh3 = { DEF: dT - lvl('DEF'), MIL: cl(mT - lvl('MIL'), -24, 20), ATT: cl(aT - lvl('ATT'), -46, 24) };
        const flat = O.line === 'high' ? 0.15 : O.line === 'low' ? 0.8 : 0.45;
        rest.forEach(q => {
            const kx = q.role === 'ATT' ? 0.22 : 0.4, hx = (q.hx != null ? q.hx : q.x) + (bx - cb.x) * kx + O.dir * ((gkHolds ? shiftB : 0) + (sh3[q.role] || 0) - (RB(q).back || 0) + (gkP ? 5 : 0)) / MX; let hy = (q.hy != null ? q.hy : q.y) + (by - cb.y) * 0.34;
            if (shO === 'tighten') hy += (50 - hy) * 0.14;
            let x = hx, y = hy, hot = turned || met(q.qx, q.qy, bx, by) < 22;
            const m = mark.get(q);
            if (m) {
                const a = m[0], dg = m[1], w = cl((48 - dg) / 20, 0.25, 0.95), gap = (dg < 20 ? 1.0 : dg < 32 ? 1.8 : 3) * (RB(q).gap || 1);
                const gx = (O.goalX - a.qx) * MX, gy = (50 - a.qy) * MY, gl = Math.hypot(gx, gy) || 1, vx = (bx - a.qx) * MX, vy = (by - a.qy) * MY, vl = Math.hypot(vx, vy) || 1;
                const mx = a.qx + (a.vx * 0.2 + gx / gl * gap + vx / vl * 0.5) / MX, my = a.qy + (a.vy * 0.2 + gy / gl * gap + vy / vl * 0.5) / MY;
                x += (mx - x) * w; y += (my - y) * w; hot = hot || dg < 30;
            } else q.mk = null;
            if (q.role === 'DEF' && lineD !== null && (x - lineD - O.dir * sh3.DEF / MX) * O.dir < 0 && met(bx, by, O.goalX, 50) > 24 && !(m && m[1] < 20)) { const l3 = lineD + O.dir * sh3.DEF / MX; x = l3 + (x - l3) * flat; }
            go(q, this.keepOutX(T.goalX, x, y, gkHolds), y, hot);
        });

        // ── attaque : soutien démarqué et appels à la limite du hors-jeu
        let line = null;
        O.p.forEach(o => { if (!o.off && o.role !== 'GK' && (line === null || (o.qx - line) * T.dir > 0)) line = o.qx; });
        const lim = line === null ? T.atkX : (line - bx) * T.dir > 0 ? line - T.dir * 0.4 : bx - T.dir * 0.5;
        // HORS-JEU, vrai placement (2 janv. 2027, demande de Yao : « selon la position du joueur, comme dans le vrai monde ») :
        // chacun se cale sur la ligne telle qu'il la VOIT, avec son temps de réaction. Une ligne qui monte d'un coup peut le surprendre ;
        // un attaquant qui lit bien le jeu se replace tout de suite.
        const H0 = this._ln26 || (this._ln26 = { k: null, h: [] }); if (H0.k !== key) { H0.k = key; H0.h = []; }
        if (line !== null) { H0.h.push([t, line]); while (H0.h.length > 12) H0.h.shift(); }
        const limOf = q => {
            if (line === null) return lim;
            const lag = cl(620 - ((this.rate(key, q, 'sho') + this.rate(key, q, 'pas')) / 2 - 50) * 13, 120, 650); let L0 = line;
            for (const e of H0.h) { if (e[0] <= t - lag) L0 = e[1]; else break; }
            return (L0 - bx) * T.dir > 0 ? L0 - T.dir * 0.25 : bx - T.dir * 0.4;
        };
        const depth = (bx - T.goalX) * T.dir;
        const wings = new Map();
        if (depth > 44) for (const s of [-1, 1]) {
            if (!C || (C.qy - 50) * MY * s > 13 || wideK(T, s) < 0.25) continue;
            let b = null, bv = -1e9;
            T.p.forEach(q => { if (q === C || !free(q)) return; const r = q.slot || '', o = ((q.hy != null ? q.hy : q.y) - 50) * s; if (o < 12 || q.tacRole === 'lat_def') return;
                const v = (/^AIL/.test(r) ? 12 : /^LAT/.test(r) ? 6 : 0) + (q.tacRole === 'lat_off' ? 9 : q.tacRole === 'ail_pure' ? 6 : q.tacRole === 'ail_in' ? -9 : 0) - met(q.qx, q.qy, bx, 50 + s * 26 / MY) * 0.3; if (v > bv) { bv = v; b = q; } });
            if (b) wings.set(b, s);
        }
        // TRANSITION : dès la récupération, l'équipe de contre se projette à plusieurs, chacun dans son couloir ; le jeu direct à deux
        const br = this._br26, runs = new Map();
        if (br && br.key === key && t < br.until && depth < 78 && !gkHolds) {
            const fl = T.chan || 'mixed', lanes = fl === 'middle' ? [0, 9, -9, 16, -16] : fl === 'left' ? [22, 6, 14, -10, -22] : fl === 'right' ? [-22, -6, -14, 10, 22] : fl === 'flanks' ? [25, -25, 2, 14, -14] : [3, 22, -22, 11, -11];
            const pool = T.p.filter(q => q !== C && free(q) && (q.role !== 'DEF' || (/^LAT/.test(q.slot || '') && T.mentality === 'offensive')));
            for (let i = 0; i < br.n && pool.length; i++) {
                const y = 50 + lanes[i] / MY; let b = 0, bd = 1e9;
                pool.forEach((q, j) => { const d = Math.abs(q.qy - y) * MY + Math.max(0, (bx - q.qx) * T.dir * MX) * 0.8 - (q.role === 'ATT' ? 12 : 0); if (d < bd) { bd = d; b = j; } });
                runs.set(pool.splice(b, 1)[0], y);
            }
        }
        T.p.forEach(q => {
            if (q === C || !free(q)) return;
            const lim = limOf(q);
            if (runs.has(q)) { const x = q.qx + T.dir * 16 / MX; q.appel = null; go(q, (x - lim) * T.dir > 0 ? lim : x, runs.get(q), true); q.ai.sprint = true; q.ai.urgent = true; q.ai.slow = 1; return; }
            const kx = q.role === 'DEF' ? 0.45 : 0.36;
            let hx = (q.hx != null ? q.hx : q.x) + (bx - cb.x) * kx, hy = (q.hy != null ? q.hy : q.y) + (by - cb.y) * 0.16;
            // LE RÔLE confié par le coach : où il se place avec le ballon, et les cris du banc
            const R0 = RB(q);
            if (!gkHolds) {
                const upS = q.role === 'DEF' ? 0 : shT === 'demand' ? 4 : shT === 'encourage' ? 2 : shT === 'tighten' ? -4 : 0;
                hx += T.dir * ((R0.up || 0) * cl((depth - 20) / 25, 0, 1) + upS) / MX;
                if (R0.wid) hy += (50 + (Math.sign(hy - 50) || 1) * R0.wid[0] / MY - hy) * R0.wid[1];
                const nr = (R0.near || 0) + (T.pmIdx === q.i ? 0.15 : 0); if (nr) hy += (by - hy) * nr;
                if (R0.box && depth > 66) hx = T.atkX - T.dir * 13 / MX;
                if (R0.last && depth > 30) hx = lim;
                if (q.role !== 'GK' && (hx - lim) * T.dir > 0) hx = lim;
            }
            const dB = met(q.qx, q.qy, bx, by), front = q.role === 'ATT' || /^(AIL|MOC|BT)/.test(q.slot || '') || (q.tacRole === 'lat_off' && depth > 50) || (R0.box && depth > 58);
            // appel : il part dans le dos, en diagonale, le long de la ligne
            if (q.appel && t >= q.appel.until) q.appel = null;
            if (!q.appel && front && !gkHolds && depth > 34 && dB > 9 && dB < 42 && t >= (q.apCd || 0)) {
                q.apCd = t + R(2600, 6000);
                if (Math.random() < 0.6 * (R0.run || 1) * (shT === 'encourage' || shT === 'demand' ? 1.25 : shT === 'calm' ? 0.7 : 1)) q.appel = { until: t + R(1300, 2200), y: cl(hy + (Math.abs(q.qy - 50) > 16 ? Math.sign(50 - q.qy) * R(8, 20) : R(-16, 16)), 12, 88) };
            }
            if (q.appel) { go(q, lim, q.appel.y, true); q.ai.sprint = true; q.ai.slow = 1; return; }
            // largeur : sur chaque aile demandée par la tactique, un joueur tient la ligne et attend le ballon
            if (wings.has(q) && !gkHolds) { const s = wings.get(q); go(q, (bx + T.dir * 9 / MX - lim) * T.dir > 0 ? lim : bx + T.dir * 9 / MX, 50 + s * 26.5 / MY, true); return; }
            // soutien : autour de sa place, le point où la passe peut arriver
            if (!q.sup || t >= q.sup.until || Math.hypot(q.sup.bx - bx, q.sup.by - by) > 9) {
                let best = null, bs = -1e9; const rad = dB < 26 ? 6.5 : 4;
                for (let i = 0; i < 9; i++) {
                    const an = i * Math.PI / 4, r = i === 8 ? 0 : rad;
                    let x = hx + Math.cos(an) * r / MX, y = cl(hy + Math.sin(an) * r / MY, 4, 96);
                    if (q.role !== 'DEF' || dB < 20) if ((x - lim) * T.dir > 0) x = lim;
                    const d = met(x, y, bx, by);
                    const s = lane(O, bx, by, x, y) * 1.3 + Math.min(6, near(O, x, y)) * 0.9 - met(x, y, hx, hy) * 0.3 - Math.max(0, 9 - d) * 1.6
                        - met(x, y, q.qx, q.qy) * 0.12 + (x - hx) * T.dir * 0.1;
                    if (s > bs) { bs = s; best = { x, y }; }
                }
                q.sup = { x: best.x, y: best.y, bx, by, until: t + R(700, 1300) };
            }
            go(q, q.sup.x, q.sup.y, turned || dB < 20);
        });

        // ── gardiens : sur la bissectrice, plus ou moins sortis selon la distance du ballon
        [['H', this.H], ['A', this.A]].forEach(([k, W]) => {
            const g = W.p[0];
            if (!g || g.off || (k === key && C === g)) return;
            const gx = (bx - W.goalX) * MX, gy = (by - 50) * MY, l = Math.hypot(gx, gy) || 1, sw = g.tacRole === 'gk_sweeper', r = l < 16 ? cl(l * (sw ? 0.3 : 0.22), 1.2, sw ? 4 : 3) : cl(l * (sw ? 0.24 : 0.13), 2, sw ? 20 : 11);      // gardien libéro : loin de sa ligne
            g.ai = { x: W.goalX + gx / l * r / MX, y: cl(50 + gy / l * r / MY, 38, 62), sprint: false, slow: l < 30 ? 0.85 : 0.5, urgent: l < 30 };
        });

        if (!f && C.ai && !C.act && C.role !== 'GK') {
            const wc = (C.qy - 50) * MY, dxc = (T.atkX - C.qx) * T.dir * MX;
            // il reste dans le couloir demandé au lieu de toujours revenir dans l'axe
            if (Math.abs(wc) > 9 && dxc > 20 && wideK(T, Math.sign(wc)) >= 0.5 && dD > 2.2) C.ai.y = cl(50 + Math.sign(wc) * Math.min(28, Math.abs(wc) + 5) / MY, 7, 93);
            else if (T.chan === 'middle' && Math.abs(wc) > 7 && dD > 2.2) C.ai.y = 50 + (C.qy - 50) * 0.4;
            if (runs.size && dD > 2.5) { C.ai.sprint = true; C.ai.slow = 1; }
        }
        if (crossing(this, key, T, O, C, f, lim, t)) return;
        // ── 5. LE PORTEUR EXCENTRÉ : déborder, ou rentrer et enrouler ────────────────────
        if (f || C.role === 'GK' || C.act || !C.ai || (C.lunge && t < C.lunge.until)) return;
        // la voie est libre : il accélère balle au pied au lieu de trottiner
        let space = 99; O.p.forEach(q => { if (q.off || q.role === "GK") return; const ax = (q.qx - C.qx) * T.dir * MX; if (ax > -1 && ax < 16 && Math.abs(q.qy - C.qy) * MY < 6) space = Math.min(space, met(q.qx, q.qy, C.qx, C.qy)); });
        if (space > 7 && C.ai && C.role !== "DEF") { C.ai.sprint = true; C.ai.slow = 0.85; }
        if (this._own !== C) { this._own = C; this._ownT = t; C.plan = null; }
        const w = (C.qy - 50) * MY, sd = Math.sign(w) || 1, dx = (T.atkX - C.qx) * T.dir * MX;
        if (Math.abs(w) < 12 || dx > 58) { if (C.plan === 'in' && t - (C.cutIn || 0) < 3500) steer(this, C, T, dx, sd, t); return; }
        if (!C.plan) {
            const role = C.tacRole || '', p = role === 'ail_in' ? 0.85 : role === 'ail_pure' ? 0.2 : /^AIL/.test(C.slot || '') ? 0.55 : C.role === 'DEF' ? 0.12 : 0.4, ft = C.st && C.st.foot;
            // pied fort : l'ailier inversé rentre pour frapper, celui qui est du bon côté déborde et centre
            const p1 = !ft ? p : (ft === 'L') === (w * T.dir < 0) ? p * 0.45 : Math.min(0.92, p + (1 - p) * (0.65 - 0.1 * (C.st.weak || 3)));
            C.plan = Math.random() < p1 ? 'in' : 'line'; C.cutIn = 0;
        }
        const foe = dD < 3.6 && D && (D.qx - C.qx) * T.dir > -0.6;
        if (C.plan === 'in' && !C.cutIn && dx < 33 && (foe || dx < 25)) {
            // le crochet : il repique dans l'axe
            C.cutIn = t;
            if (foe && t >= C.dribCd) { this.startDribble(key, C, D, t); return; }
        }
        if (foe && t < C.dribCd) { C.ai.sprint = false; return; }
        steer(this, C, T, dx, sd, t);
    };
    // ── CENTRES (2 janv. 2027, retour de Yao : « presque pas de centre dans la surface, hormis les corners ») ──
    // L'envie de centrer vient de la tactique : couloir choisi, style, mentalité, rôle du joueur. Dès qu'un joueur déborde, les
    // attaquants remplissent la surface (plus nombreux si l'équipe est offensive), puis le ballon part et se joue de la tête.
    // à quel point l'équipe veut jouer sur ce côté (-1 droite, 1 gauche)
    const wideK = (T, s) => { const ch = T.chan || 'mixed'; return ch === 'flanks' ? 0.8 : ch === 'left' ? (s > 0 ? 0.85 : 0.15) : ch === 'right' ? (s < 0 ? 0.85 : 0.15) : ch === 'middle' ? 0.06 : 0.28; };
    // CE QUE FAIT CHAQUE RÔLE. up : mètres plus haut avec le ballon · back : mètres plus bas sans lui · wid : distance à l'axe visée ·
    // near : se rapproche du ballon · ask : demande le ballon · air : cible des ballons longs · far : portée de ses passes · run : appels ·
    // box : rejoint la surface · last : reste sur la dernière ligne · hunt : sort le premier sur le porteur · gap : marquage plus serré
    const ROLES26 = {
        dc_stopper: { gap: 0.6, hunt: 4 }, dc_builder: { up: 6, ask: 6, far: 6 },
        lat_def: { up: -9, back: 2 }, lat_off: { up: 11, run: 1.2 }, lat_in: { up: 3, wid: [9, 0.6], ask: 3 },
        mdc_anchor: { up: -6, back: 2 }, mdc_regista: { up: -4, near: 0.25, ask: 9, far: 9 },
        mc_b2b: { up: 4, back: 3, box: 1, run: 0.6 }, mc_play: { up: 5, near: 0.15, ask: 7, far: 5 }, mc_winner: { up: -4, hunt: 6, ask: -3 },
        moc_10: { up: 3, near: 0.2, ask: 7 }, moc_shadow: { up: 7, run: 1.6, box: 1, ask: -2 },
        ail_pure: { wid: [27, 0.8], ask: 3 }, ail_in: { wid: [13, 0.6], run: 1.3 }, ail_def: { up: -6, back: 8, run: 0.5 },
        bt_poacher: { last: 1, run: 1.4, back: -5, ask: -3 }, bt_target: { up: -5, ask: 6, air: 12, run: 0.4 }, bt_complete: { near: 0.3, run: 1.2 }
    };
    const NOROLE = {}, RB = q => (q && ROLES26[q.tacRole]) || NOROLE;
    // cri du banc en cours (votre équipe seulement), relu une fois par seconde
    function shoutOf(sim, key) {
        const t = sim.now(), c = sim._sh26 || (sim._sh26 = { t: -1e9 });
        if (t - c.t > 1000 || t < c.t) { c.t = t; c.id = c.key = null; try { const a = window.app, lm = a && a.liveMatch; if (lm && a.activeShout) { c.id = a.activeShout(); c.key = lm.home.isUser ? 'H' : 'A'; } } catch (e) {} }
        return c.id && c.key === key ? c.id : null;
    }
    M.cornerRoutine = function (key) {
        try { const a = window.app, lm = a.liveMatch; if (!(key === 'H' ? lm.home.isUser : lm.away.isUser)) return null; return a.spRoutines && a.spRoutines.corner ? a.setPieceRoutine('corner').id : null; } catch (e) { return null; }
    };
    // IDENTITÉ DE JEU dans le choix de la passe : sa longueur vient du style, son côté vient du couloir choisi
    M.tacPass = function (T, C, q, action) {
        const ax = C.qx != null ? C.qx : C.x, ay = C.qy != null ? C.qy : C.y, x = q.qx != null ? q.qx : q.x, y = q.qy != null ? q.qy : q.y;
        const d = met(ax, ay, x, y), br = this._br26, run = br && T === this.team(br.key) && this.now() < br.until;
        let lim = T.style === 'possession' ? 17 : T.style === 'counter' ? (run ? 30 : 21) : 21;
        if (action === 'long') lim = T.style === 'direct' ? 40 : run ? 36 : 30; else if (action === 'switch') lim = T.style === 'direct' ? 37 : 33; else if (action === 'through') lim += 5;
        const Rq = RB(q), Rc = RB(C), sh = shoutOf(this, T === this.H ? 'H' : 'A');
        lim += (Rc.far || 0) - (sh === 'calm' ? 3 : 0);
        let s = -Math.max(0, d - lim) * 4.5 + (action === 'cross' ? 0 : Rq.ask || 0) + (action === 'long' ? Rq.air || 0 : 0) + (T.pmIdx === q.i ? 4 : 0);
        const ho = this.offsideBy(T === this.H ? 'H' : 'A', q); if (ho > 0.4) s -= Math.min(3, ho - 0.4) * 26;      // nettement hors-jeu : le passeur le voit
        if (run) { const g = (x - ax) * T.dir * MX; s += g > 2 ? 8 + Math.min(26, g) * (T.style === 'counter' ? 1.3 : 0.5) : T.style === 'counter' ? -14 : -4; }      // en transition, vers l'avant d'abord
        const w = (y - 50) * MY, dep = (x - T.goalX) * T.dir, k = cl((dep - 30) / 20, 0, 1);
        if (action !== 'cross' && k) {
            const ch = T.chan || 'mixed', a = Math.abs(w);
            s += k * (ch === 'flanks' ? cl(a - 11, -8, 8) * 2.4 : ch === 'left' ? cl(w - 8, -9, 9) * 2 : ch === 'right' ? cl(-w - 8, -9, 9) * 2 : ch === 'middle' ? cl(11 - a, -9, 8) * 2.2 : 0);
        }
        return s;
    };
    // à la récupération : combien se projettent, et pendant combien de temps
    const _winT = M.winBall;
    M.winBall = function (k) {
        const r = _winT.apply(this, arguments), T = this.team(k);
        if (fga()) {
            const m = T.mentality === 'offensive' ? 1 : T.mentality === 'defensive' ? -1 : 0, n = T.style === 'counter' ? 4 + m : T.style === 'direct' ? 2 + (m > 0 ? 1 : 0) : 0;
            this._br26 = n ? { key: k, n, until: this.now() + (T.style === 'counter' ? 7500 : 4500) } : null;
        }
        return r;
    };
    // part des occasions du match qui se concluent sur un centre (le nombre d'occasions, lui, ne change pas)
    M.crossShare = function (T) { const ch = T.chan || 'mixed'; return cl((ch === 'middle' ? 0.12 : ch === 'mixed' ? 0.36 : 0.6) * (T.style === 'direct' ? 1.15 : T.style === 'possession' ? 0.9 : 1) * (T.p.some(q => !q.off && q.tacRole === 'bt_target') ? 1.15 : 1), 0.08, 0.72); };
    // ÉCARTER LE JEU : passé le milieu, le porteur dans l'axe cherche l'aile selon le couloir choisi par le coach
    const _tickW = M.tick;
    M.tick = function () {
        if (fga() && this.active && !this.ball.fly && !this._fire && !(this.chance && this.chance.key === this.ball.side) && this.aiFree(this.now())) {
            const key = this.ball.side, T = this.team(key), O = this.team(this.other(key)), C = T.p[this.ball.idx], t = this.now();
            if (C && C.role !== 'GK' && !C.act && !C.gs && C.qx != null && Math.abs(C.qy - 50) * MY < 15 && (C.qx - T.goalX) * T.dir > 46 && t >= (this._wideT || 0)) {
                let b = null, bv = 0;
                T.p.forEach(q => {
                    const w = (q.qy - 50) * MY; if (q === C || q.off || q.role === 'GK' || Math.abs(w) < 16 || (q.qx - C.qx) * T.dir * MX < -7) return;
                    const l = lane(O, C.qx, C.qy, q.qx, q.qy), n = near(O, q.qx, q.qy); if (l < 1.3 || n < 1.8 || this.offsideBy(key, q) > 0.5) return;
                    const v = wideK(T, Math.sign(w)) * (1 + Math.min(6, n) * 0.05); if (v > bv) { bv = v; b = q; }
                });
                if (b) { this._wideT = t + 2500; if (Math.random() < bv) {
                    this.ballNow(); this.fstats.wide = (this.fstats.wide || 0) + 1;
                    this.pass(key, b.i, met(C.qx, C.qy, b.qx, b.qy) > 27 ? 'switch' : 'short', true);
                    this.applyTargets(); this.commit(); return;
                } }
            }
        }
        return _tickW.apply(this, arguments);
    };
    function wishCross(T, C) {
        const left = C.qy > 50, ch = T.chan || 'mixed', role = C.tacRole || '';
        const a = ch === 'flanks' ? 0.95 : ch === 'left' ? (left ? 0.95 : 0.4) : ch === 'right' ? (left ? 0.4 : 0.95) : ch === 'middle' ? 0.2 : 0.6;
        const r = role === 'ail_pure' ? 1.3 : role === 'ail_in' ? 0.55 : role === 'lat_off' ? 1.25 : role === 'lat_def' ? 0.6 : role === 'ail_def' ? 0.85 : 1;
        return cl(a * r * (T.style === 'direct' ? 1.2 : T.style === 'possession' ? 0.75 : 1) * (T.mentality === 'offensive' ? 1.1 : T.mentality === 'defensive' ? 0.85 : 1)
            * (T.p.some(q => !q.off && q.tacRole === 'bt_target') ? 1.25 : 1), 0, 0.97);
    }
    function crossing(sim, key, T, O, C, f, lim, t) {
        const flying = f && f.act === 'cross', w = (C.qy - 50) * MY, dx = (T.atkX - C.qx) * T.dir * MX;
        if (!flying) {
            if (C.role === 'GK' || Math.abs(w) < 13 || dx > 40) { C.xw = null; return false; }
            if (!C.xw || C.xw.t < t - 15000) C.xw = { t, on: Math.random() < wishCross(T, C), d: R(11, 27) };
            if (!C.xw.on) return false;
        }
        // la surface se remplit : premier poteau, point de penalty, second poteau, entrée de la surface
        const sd = flying ? sim._xsd || 1 : Math.sign(w) || 1, side = T.chan === 'flanks' || T.chan === 'left' || T.chan === 'right';
        const n = (T.mentality === 'offensive' ? 4 : T.mentality === 'defensive' ? 2 : 3) + (side ? 1 : 0), spots = [[9.5, 0.5], [5.5, sd * 4.5], [6.5, -sd * 6], [17, sd * 3], [10, -sd * 12]];
        const free = T.p.filter(q => q !== C && !q.off && q.role !== 'GK' && q.role !== 'DEF' && !(q.lunge && t < q.lunge.until) && !q.act && (T.atkX - q.qx) * T.dir * MX < 48);
        for (let i = 0; i < n && i < 5 && free.length; i++) {
            let x = T.atkX - T.dir * spots[i][0] / MX; const y = 50 + spots[i][1] / MY;
            if (i !== 3 && (x - lim) * T.dir > 0) x = lim;                                        // jamais hors-jeu
            let b = 0, bd = 1e9; free.forEach((q, j) => { const d = met(q.qx, q.qy, x, y) - (q.role === 'ATT' ? 7 : 0); if (d < bd) { bd = d; b = j; } });
            const q = free.splice(b, 1)[0], d = met(q.qx, q.qy, x, y);
            q.appel = null; q.ai = { x, y, sprint: d > 5, urgent: d < 5, slow: d > 5 ? 1 : 0.6 };
        }
        if (flying) return false;
        if (f || C.act || C.gs || !C.ai || (C.lunge && t < C.lunge.until) || sim._fire || sim.psoGoal || sim._soft) return false;
        C.plan = 'line';
        let nd = 99; O.p.forEach(o => { if (!o.off && o.role !== 'GK') nd = Math.min(nd, met(o.qx, o.qy, C.qx, C.qy)); });
        const inBox = T.p.filter(q => q !== C && !q.off && q.role !== 'GK' && (T.atkX - q.qx) * T.dir * MX < 19 && Math.abs(q.qy - 50) * MY < 17).length;
        if (!inBox || dx < 1.5 || !(dx < C.xw.d || (dx < 31 && nd < 3.4 && inBox > 1))) return false;
        if (t < (C.xt || 0)) return false;
        C.xt = t + 3000; C.xw.on = false;
        const i = C.i; sim._fire = () => { if (sim.ball.side === key && sim.ball.idx === i && !sim.ball.fly && sim.aiFree(sim.now())) cross(sim, key); }; sim._fire.x = true;
        return true;
    }
    function cross(sim, key) {
        const T = sim.team(key), ok = sim.other(key), O = sim.team(ok), C = T.p[sim.ball.idx], t = sim.now(), sd = Math.sign(C.qy - 50) || 1;
        sim.ballNow(); sim._xsd = sd;
        const pas = sim.rate(key, C, 'pas'), at = q => { const sec = cl(met(C.qx, C.qy, q.qx, q.qy) / 17, 0.7, 1.7) + 0.2; return { x: q.qx + q.vx * sec * 0.7 / MX, y: q.qy + q.vy * sec * 0.7 / MY }; };
        // à qui : le mieux placé devant le but, démarqué, costaud
        let A = null, L = null, bs = -1e9;
        T.p.forEach(q => {
            if (q === C || q.off || q.role === 'GK') return;
            const p = at(q), gx = (T.atkX - p.x) * T.dir * MX, gy = Math.abs(p.y - 50) * MY; if (gx > 21 || gy > 15 || sim.offsideBy(key, q) > 0.5) return;
            const s = near(O, p.x, p.y) * 1.2 - Math.abs(gx - 8) * 0.5 - gy * 0.35 + (sim.rate(key, q, 'phy') - 60) * 0.06 + (q.tacRole === 'bt_target' ? 2.5 : 0) + Math.random() * 3;
            if (s > bs) { bs = s; A = q; L = p; }
        });
        if (!A) return;
        L.x = T.dir > 0 ? Math.min(L.x, 100 - 4.5 / MX) : Math.max(L.x, 4.5 / MX); L.y = cl(L.y, 28, 72);
        sim.fstats.crosses = (sim.fstats.crosses || 0) + 1; const cs = sim.fstats.crossBy || (sim.fstats.crossBy = { H: 0, A: 0 }); cs[key]++;
        const g = O.p[0], acc = Math.random() < cl(0.56 + (pas - 62) / 90, 0.3, 0.85), st = { x: sim.ball.x, y: sim.ball.y };
        const send = (x, y, end, o) => {
            const d = met(st.x, st.y, x, y), w = 210, dur = cl(d / 18.5 * 1000 + 330, 750, 1750), fl = { fromX: st.x, fromY: st.y, side: key, idx: A.i, t0: t + w, dur, peak: 2.9, act: 'cross', by: C.i, then: end };
            if (o) { fl.toX = x; fl.toY = y; fl.endSide = ok; fl.endIdx = o.i; } else { fl.aimX = x + T.dir * 0.9; fl.aimY = y + 0.4; }
            sim.note('pass', key, C.i, { to: A.i, action: 'cross', hit: w });
            sim.ball.fixed = false; sim.ball.fly = fl; prep(sim, fl); fl.endZ = o && o.role === 'GK' ? 2.1 : 1.85; fl.bow = -sd * T.dir * cl(d * 0.06, 0.6, 2.2);      // rentrant ou sortant, hauteur de tête
            sim.ball.idx = A.i; sim.ball.side = key; sim.lastAction = 'cross'; sim.phase = 'attack';
            return w + dur;
        };
        // le ballon repoussé retombe à l'entrée de la surface : le plus proche le prend, d'un camp ou de l'autre ; parfois il file en corner
        const clearBall = (D, x, y) => function () {
            sim._cut = null; sim.note('tackle', ok, D.i, { loserSide: key, loser: A.i, intercept: true });
            if (Math.random() < 0.2) {
                const s = y < 50 ? -1 : 1, ox = T.atkX + T.dir * 2.5, oy = cl(50 + s * R(10, 22), 3, 97);
                sim.hold(2600); sim.ball.fly = { fromX: x, fromY: y, fromZ: 1.85, toX: ox, toY: oy, side: key, idx: A.i, t0: sim.now(), dur: cl(met(x, y, ox, oy) * 75, 550, 1200), peak: 1.6, rest: true, hard: true, then: function () { this.cornerFor(key); } };
                sim.fstats.crossCorner = (sim.fstats.crossCorner || 0) + 1; return;
            }
            const px = cl(x - T.dir * R(13, 22) / MX, 4, 96), py = cl(y + R(-14, 14) / MY, 6, 94); let w = null, wk = ok, wd = 1e9;
            [[key, T], [ok, O]].forEach(([k, W]) => W.p.forEach(q => { if (q.off || q.role === 'GK' || q === D) return; const d = met(q.qx, q.qy, px, py) - (k === ok ? 1.5 : 0); if (d < wd) { wd = d; w = q; wk = k; } }));
            sim.winBall(wk, w);
            sim.ball.fly = { fromX: x, fromY: y, fromZ: 1.85, side: wk, idx: w.i, t0: sim.now(), dur: cl(met(x, y, px, py) / 13 * 1000, 700, 1500), peak: 2.2, aimX: px + sim.team(wk).dir * 0.9, aimY: py + 0.4, act: 'clear' };
            if (wk === key) sim.fstats.crossSecond = (sim.fstats.crossSecond || 0) + 1;
        };
        let D = null, dd = 99; O.p.forEach(o => { if (o.off || o.role === 'GK') return; const d = met(o.qx + o.vx * 0.5 / MX, o.qy + o.vy * 0.5 / MY, L.x, L.y); if (d < dd) { dd = d; D = o; } });
        const dg = met(g.qx, g.qy, L.x, L.y), x0 = L.x, y0 = L.y;
        if (!g.off && Math.random() < (dg < 4.5 ? 0.45 : dg < 7 ? 0.18 : 0.02) + (acc ? 0 : 0.12)) {                       // le gardien sort et capte
            const gx = O.goalX + O.dir * R(2, 4.5) / MX, gy = cl(50 + (y0 - 50) * 0.6, 40, 60); g.tx = gx; g.ty = gy;
            sim._cut = { key: ok, i: 0, x: gx, y: gy };
            const at1 = send(gx, gy, function () { sim._cut = null; sim.winBall(ok, g); sim._heldBy = ok; sim._heldT = sim.now(); sim.gkHas = true; sim.note('claim', ok, 0, {}); }, g);
            sim.note('claimrun', ok, 0, { at: at1 }); sim.fstats.crossGk = (sim.fstats.crossGk || 0) + 1; return;
        }
        if (!D) return;
        const duel = sim.rate(key, A, 'phy') - sim.rate(ok, D, 'phy'), pW = acc ? cl(0.34 + duel / 90 + (sim.rate(key, A, 'sho') - 62) / 220 + (A.tacRole === 'bt_target' ? 0.08 : 0) + (dd > 3 ? 0.3 : dd > 1.8 ? 0.1 : 0), 0.12, 0.85) : 0.06;
        D.tx = x0; D.ty = y0;
        if (Math.random() < pW) {
            // il la prend de la tête : reprise au but
            const at1 = send(x0, y0, function () {
                this.ball.idx = A.i; this.ball.side = key; sim._hp = { i: A.i, k: key, t: sim.now() };
                sim.fstats.crossHead = (sim.fstats.crossHead || 0) + 1; if (!sim.potCd) sim.potCd = {}; sim.potCd[key] = sim.now() + 1800;
                // l'équipe devait se créer une occasion : c'est celle-là (une occasion remplacée, pas une de plus)
                const own = sim.chance && sim.chance.key === key; if (own) { sim.chance = null; sim._hp.own = true; }
                if (!sim.chance && !sim.pendingRestart) sim.call('pot', key, { idx: A.i, box: true, blk: 1, alone: false, nd: cl(dd, 0.8, 3) });
            });
            if (dd < 5) sim.note('aerial', ok, D.i, { vsSide: key, vs: A.i, at: at1 });
        } else {
            const at1 = send(x0, y0, clearBall(D, x0, y0), D); sim._cut = { key: ok, i: D.i, x: x0, y: y0 };
            sim.note('aerial', ok, D.i, { vsSide: key, vs: A.i, at: at1 }); sim.note('aerial', key, A.i, { vsSide: ok, vs: D.i, at: at1 + 60 });
            sim.fstats.crossClear = (sim.fstats.crossClear || 0) + 1;
        }
    }
    const _shootX = M.shoot;
    M.shoot = function (k, P, o) {
        const h = this._hp; this._hp = null;
        if (fga() && h && P && h.k === k && h.i === P.i && this.now() - h.t < 500 && this.lastShot && this.lastShot.pot) {
            o = Object.assign({}, o, { head: true, style: 'head', lead: 120 }); this.lastShot.style = 'head'; this.lastShot.quality *= h.own ? 0.85 : 0.5;      // une tête disputée vaut moitié moins qu'une frappe du même endroit
        }
        return _shootX.call(this, k, P, o);
    };
    function steer(sim, C, T, dx, sd, t) {
        if (C.plan === 'in' && C.cutIn) C.ai = { x: T.atkX - T.dir * 16 / MX, y: 50 + sd * 5 / MY, sprint: true, urgent: false, slow: 0.95 };
        else if (dx > 9) C.ai = { x: T.atkX - T.dir * 6 / MX, y: 50 + sd * 27.5 / MY, sprint: true, urgent: false, slow: 0.95 };   // le long de la ligne
        else C.ai = { x: T.atkX - T.dir * 5 / MX, y: 50 + sd * 14 / MY, sprint: false, urgent: false, slow: 0.9 };                 // ligne de but : il rentre dans la surface
    }
    // ── GESTES MAISON (2 janv. 2027) ── 333 gestes et leur symétrique. Le joueur suit exactement le trajet du geste, le ballon aussi.
    // Le choix dépend de son poste, de sa technique, de la place libre et du côté où il veut sortir.
    const posteOf = C => /^AIL/.test(C.slot || '') ? 'AI' : C.role === 'ATT' ? 'AT' : C.role === 'DEF' ? 'DE' : 'MI';
    const gsPos = (g, u) => { const r = g.e.r, n = r.length / 2 - 1, i = cl(u * 15, 0, n), a = Math.floor(i), b = Math.min(a + 1, n), w = i - a, l = -g.s * (r[a * 2] + (r[b * 2] - r[a * 2]) * w), z = r[a * 2 + 1] + (r[b * 2 + 1] - r[a * 2 + 1]) * w;
        return { x: g.x0 + (g.hx * z - g.hy * l) / MX, y: g.y0 + (g.hy * z + g.hx * l) / MY }; };
    function pickGeste(sim, key, C, kinds, away, t, maxMs) {
        const L = window.GESTES26; if (!L || C.role === 'GK') return null;
        const T = sim.team(key), O = sim.team(sim.other(key)), dri = sim.rate(key, C, 'dri'), me = posteOf(C), drib = kinds[0] === 'drib';
        const pool = [];
        for (const n in L.l) { const e = L.l[n]; if (!kinds.includes(e.k) || !e.r || 50 + (e.t - 60) * 0.9 > dri || (drib && e.p !== me && !(Math.random() < 0.12))) continue; pool.push(n); }
        if (!pool.length) return null;
        // dans sa course, ramenée vers le but adverse s'il part à l'envers
        let hx = C.vx, hy = C.vy, v = Math.hypot(hx, hy);
        if (v < 1.2) { hx = T.dir; hy = 0; } else { hx /= v; hy /= v; }
        if (hx * T.dir < 0.25) { hx = T.dir * 0.5; hy = (Math.sign(hy) || 1) * 0.87; }
        const sp = cl(1.06 + (dri - 60) * 0.005, 1.04, 1.24), foes = O.p.filter(o => !o.off && met(o.qx, o.qy, C.qx, C.qy) < 9);
        let best = null, bs = -1e9;
        for (let i = 0; i < 16; i++) {
            const b = pool[(Math.random() * pool.length) | 0], e = L.l[b];
            if (C.gsLast && C.gsLast.includes(b)) continue;
            for (const s of [1, -1]) {
                const n = s > 0 ? b : b + '_m'; if (!L.ok(n)) continue;
                const g = { n, e, s, sp, t0: t, x0: C.qx, y0: C.qy, hx, hy, end: t + e.m[0] / sp * 1000 - 70, hit: t + e.m[1] / sp * 1000 };
                if (g.end - t > maxMs) continue;
                let m = 9, q = null, bad = false;
                for (let u = 0.2; u <= e.m[0]; u += 0.2) {
                    q = gsPos(g, u); if (q.x < 1.5 || q.x > 98.5 || q.y < 2.5 || q.y > 97.5) { bad = true; break; }
                    for (const o of foes) m = Math.min(m, met(q.x, q.y, o.qx + o.vx * Math.min(u, 0.4) * 0.6 / MX, o.qy + o.vy * Math.min(u, 0.4) * 0.6 / MY));
                }
                if (bad || !q) continue;
                const fw = (q.x - C.qx) * T.dir * MX, lt = (q.y - C.qy) * MY * away;
                const sc = Math.min(m, 1.3) * 3.2 + Math.min(fw, 4) * 0.45 + (away ? cl(lt, -2, 2) * 0.7 : 0) + Math.random() * 2.2;
                if (sc > bs) { bs = sc; best = g; best.near = m; }
            }
        }
        return best && best.near > 0.45 ? best : null;
    }
    function startGeste(sim, key, C, g, D, t) {
        const ok = sim.other(key);
        C.gs = g; g.key = key; g.z = g.e.k !== 'drib'; C.gsLast = [g.n.replace(/_m$/, '')].concat(C.gsLast || []).slice(0, 6);
        C.lunge = { vx: C.vx, vy: C.vy, until: g.end };
        C.dribCd = g.end + R(500, 1500);
        sim.fstats.dribbles++; sim.fstats.gestes = (sim.fstats.gestes || 0) + 1;
        sim.note('drib', key, C.i, { defSide: ok, def: D ? D.i : 0, lat: -g.s, trick: 'cut', ges: { n: g.n, s: g.s, sp: g.sp, t0: g.t0, hx: g.hx, hy: g.hy, qx: C.qx, qy: C.qy, z: g.z, hit: g.hit } });
    }
    // à chaque pas : le corps suit le trajet du geste ; ballon perdu, il s'arrête
    function gsStep(sim, t) {
        ['H', 'A'].forEach(k => sim.team(k).p.forEach(p => {
            const g = p.gs; if (!g) return;
            const own = sim.ball.side === k && sim.ball.idx === p.i && (!sim.ball.fly || sim.ball.fly.by === p.i);
            if (t >= g.end || p.off || (!own && !(g.z && g.fired))) { p.gs = null; if (p.lunge && p.lunge.until === g.end) p.lunge = null; if (p.act && p.act.ges === g) p.act = null; return; }
            const u = (t - g.t0) / 1000 * g.sp, a = gsPos(g, u), b = gsPos(g, u + 0.06), e = Math.exp(-(t - g.t0) / 260);
            p.qx = a.x + (g.ox || 0) * e; p.qy = a.y + (g.oy || 0) * e;
            const vx = (b.x - a.x) * MX / 0.06 * g.sp, vy = (b.y - a.y) * MY / 0.06 * g.sp;
            p.vx = vx * (1 - e) + p.vx * e; p.vy = vy * (1 - e) + p.vy * e; p.run = cl(Math.hypot(p.vx, p.vy) / 6.5, 0, 1);
            if (p.lunge) { p.lunge.vx = p.vx; p.lunge.vy = p.vy; }
            if (g.z && !g.fired && t >= g.hit - g.lead) { g.fired = true; if (p.act && p.act.ges === g) p.act = null; if (own) g.fire(); }
        }));
    }
    const _tick = M.tick;
    M.tick = function () {
        const C = fga() && this.team(this.ball.side).p[this.ball.idx];
        if (C && C.gs && !C.gs.fired && this.active && !this.ball.fly) { this.ballNow(); return; }      // on ne coupe pas un geste en cours
        return _tick.apply(this, arguments);
    };
    // FINIR LE DRIBBLE : la frappe (ou le centre, la passe) déjà décidée part au bout d'un geste. Même nombre de tirs, mêmes chances.
    const _ai3 = M.aiStep;
    M.aiStep = function (t) {
        const f0 = this._fire, d0 = this.decideNow, r = _ai3.call(this, t);
        if (!fga() || this._soft || this.ball.fly || !window.GESTES26 || this.psoGoal) return r;
        const shot = this._fire && this._fire !== f0 && !this.chance, pas = !shot && this.decideNow && !d0 && !this._fire;
        if (!shot && !pas) return r;
        const key = this.ball.side, T = this.team(key), C = T.p[this.ball.idx];
        if (!C || C.off || C.role === 'GK' || C.act || C.gs || (C.lunge && t < C.lunge.until)) return r;
        let D = null, n = 99; this.team(this.other(key)).p.forEach(q => { if (q.off || q.role === 'GK') return; const d = met(q.qx, q.qy, C.qx, C.qy); if (d < n && (q.qx - C.qx) * T.dir > -0.8) { n = d; D = q; } });
        const dri = this.rate(key, C, 'dri'), w = Math.abs(C.qy - 50) * MY, dx = (T.atkX - C.qx) * T.dir * MX;
        if (n < 1.1 || n > 5.5 || Math.random() > cl((dri - 48) / 45, 0.1, 0.65) * (pas ? 0.5 : 1)) return r;
        const kinds = shot && this._fire.x ? ['z3'] : shot ? (n > 3 && dx < 15 ? ['z2', 'z4', 'z1'] : ['z1', 'z2']) : w > 16 && dx < 28 ? ['z3'] : dx < 70 ? ['z5'] : null;
        const g = kinds && pickGeste(this, key, C, kinds, 0, t, 2300); if (!g) return r;
        if (shot && !this._fire.x && (T.atkX - gsPos(g, g.e.m[1]).x) * T.dir * MX < 5) return r;                  // trop près de la ligne : il frappe tout de suite
        if (shot) { const fn = this._fire; this._fire = null; g.lead = 260; g.fire = () => { this._fire = fn; }; }
        else { this.decideNow = false; g.lead = 210; g.fire = () => { this.decideNow = true; }; }
        startGeste(this, key, C, g, D, t); C.act = { kind: 'z', hit: 1e15, ges: g };
        return r;
    };
    // le dribble part du côté voulu : vers l'axe s'il rentre, vers la ligne s'il déborde
    const _drib = M.startDribble;
    M.startDribble = function (key, C, D, t) {
        if (!fga()) return _drib.call(this, key, C, D, t);
        const w = (C.qy - 50) * MY, y0 = C.qy;
        let away = 0;
        if (Math.abs(w) > 12) away = C.cutIn && t - C.cutIn < 600 ? -Math.sign(w) : C.plan === 'line' && Math.abs(w) < 28 ? Math.sign(w) : Math.abs(w) > 28 ? -Math.sign(w) : 0;
        if (window.GESTES26 && !this.mvOnly) {
            const g = pickGeste(this, key, C, ['drib'], away || Math.sign(C.qy - D.qy) || 1, t, 2450);
            if (g) {
                startGeste(this, key, C, g, D, t);
                C.act = { kind: 'drib', hit: t + (g.end - t) * 0.62, key, ok: this.other(key), def: D.i, ges: g };
                D.tkCd = Math.max(D.tkCd || 0, C.act.hit + 60);
                if (!D.act) D.lunge = { vx: 0, vy: g.s * g.hx * 1.6, until: t + 260 };      // il mord un instant à la feinte
                return;
            }
        }
        if (away) C.qy = D.qy + away * 0.01;                                   // le geste d'origine lit le côté dans l'écart de position
        // GESTES (1er janv. 2027) : au lieu d'un seul écart en diagonale, un enchaînement. Chaque temps = [fin en ms, vers l'avant m/s, vers le côté de sortie m/s].
        const tech = this.rate(key, C, 'dri'), G = GESTES, pool = ['stopgo', 'croqueta', 'semelle'];
        if (tech >= 62) pool.push('passement', 'croqueta');
        if (tech >= 72) pool.push('elastico', 'passement', 'serpentin');
        if (tech >= 78) pool.push('serpentin', 'elastico');
        let mv = pool[(Math.random() * pool.length) | 0]; if (mv === C.lastMv) mv = pool[(Math.random() * pool.length) | 0];
        if (this.mvOnly) mv = this.mvOnly;
        const note = this.note; let keep = false;
        this.note = function (a, b, c, e) { if (a === 'drib' && e) { keep = /^(nutmeg|sombrero|roulette)$/.test(e.trick); if (!keep) e.mv = mv; } return note.apply(this, arguments); };
        try { _drib.call(this, key, C, D, t); } finally { this.note = note; C.qy = y0; }
        if (!C.lunge || !C.act || keep) return;
        const T = this.team(key), o = Math.sign(C.lunge.vy) || 1, k = cl(this.spdOf(key, C, true) / 7.5, 0.85, 1.15), ph = G[mv].map(p => [t + p[0], p[1] * k * T.dir, p[2] * k * o]), last = ph[ph.length - 1][0];
        C.lastMv = mv; C.lunge = { vx: ph[0][1], vy: ph[0][2], until: last, ph };
        C.act.hit = (ph.length > 1 ? ph[ph.length - 2][0] : t) + 130;
        C.dribCd = last + (tech >= 76 ? R(250, 900) : R(800, 1700));                        // le technicien enchaîne sur le suivant
        D.tkCd = Math.max(D.tkCd || 0, C.act.hit + 60);                                     // le duel se joue sur le geste, pas avant
        if (/passement|elastico|serpentin/.test(mv) && !D.act) D.lunge = { vx: 0, vy: -o * 2.2, until: t + 300 };   // le défenseur mord à la feinte
    };
    const GESTES = {
        croqueta: [[230, 2.4, 4.8], [680, 6.6, 1.6]],
        passement: [[430, 3.0, -1.3], [860, 6.0, 4.2]],
        elastico: [[220, 2.6, -2.8], [680, 5.6, 5.2]],
        serpentin: [[270, 3.4, 3.6], [540, 3.4, -3.8], [810, 3.4, 3.8], [1200, 6.6, -3.0]],
        stopgo: [[360, 0.4, 0], [860, 7.4, 1.8]],
        semelle: [[330, -1.0, 0.6], [800, 5.0, 5.4]]
    };
    function beat(sim, t) {                                                                 // le temps en cours du geste
        ['H', 'A'].forEach(k => sim.team(k).p.forEach(p => {
            const L = p.lunge; if (!L || !L.ph) return;
            const q = L.ph.find(a => t < a[0]); if (q) { L.vx = q[1]; L.vy = q[2]; }
        }));
    }
    // CONDUITE EN COURBES : le porteur ne file plus tout droit. Il change d'angle toutes les 0,5 à 1,2 s, plus
    // fort quand un adversaire approche et quand il est technique, et il change de rythme.
    const _ai2 = M.aiStep;
    M.aiStep = function (t) {
        const due = t >= (this._aiT || 0), rr = _ai2.call(this, t);
        if (!fga() || !due || this.ball.fly) return rr;
        const key = this.ball.side, T = this.team(key), C = T && T.p[this.ball.idx];
        if (!C || C.off || C.role === 'GK' || !C.ai || C.act || (C.lunge && t < C.lunge.until)) return rr;
        const dx = (C.ai.x - C.qx) * MX, dy = (C.ai.y - C.qy) * MY, d = Math.hypot(dx, dy);
        if (d < 6) return rr;
        let n = 99; this.team(this.other(key)).p.forEach(q => { if (!q.off) n = Math.min(n, met(q.qx, q.qy, C.qx, C.qy)); });
        const k = cl((this.rate(key, C, 'dri') - 50) / 35, 0.25, 1), W = C.wv || (C.wv = { s: Math.random() < 0.5 ? 1 : -1, until: 0, a: 0, v: 1 });
        if (t >= W.until) {
            W.s = -W.s; W.a = W.s * (n < 9 ? R(0.45, 0.8) : R(0.2, 0.42)) * k; W.v = n < 9 ? R(0.74, 1.04) : R(0.92, 1.04);
            W.until = t + (n < 9 ? R(450, 850) : R(800, 1300));
        }
        const c = Math.cos(W.a), e = Math.sin(W.a);
        C.ai.x = C.qx + (dx * c - dy * e) / MX; C.ai.y = cl(C.qy + (dx * e + dy * c) / MY, 5, 95); C.ai.slow = (C.ai.slow || 1) * W.v;
        return rr;
    };
    // tacle : il va là où le porteur SERA, pas là où il était (sinon le pied arrive toujours derrière)
    const _tkl = M.startTackle;
    M.startTackle = function (ok, D, key, C, t) {
        if (fga()) {
            const px = (C.qx - D.qx) * MX + C.vx * 0.3, py = (C.qy - D.qy) * MY + C.vy * 0.3;
            if (Math.hypot(px, py) > 2.3) return;                              // hors de portée : il continue à courir au lieu de se jeter
        }
        _tkl.call(this, ok, D, key, C, t);
        if (!fga() || !D.lunge) return;
        const px = (C.qx - D.qx) * MX + C.vx * 0.3, py = (C.qy - D.qy) * MY + C.vy * 0.3, d = Math.hypot(px, py) || 1, v = Math.min(D.act && D.act.slide ? 7 : 5.8, d / 0.24);
        D.lunge.vx = px / d * v; D.lunge.vy = py / d * v;
    };
    // Pause du moteur (tour sauté, attente courte) alors que le ballon vit toujours : avant, les 22 s'arrêtaient net.
    // Ils continuent maintenant à se déplacer, mais sans rien décider : ni passe, ni tacle, ni dribble (occasions inchangées).
    const _free = M.aiFree, _phys = M.physStep, _res = M.resolveActs, _chk = M.checkChance;
    const alive = t => {
        if (M.phase !== 'buildup' && M.phase !== 'attack' && M.phase !== 'transition') return false;
        if (M.shotFly || M.spot || M.pendingRestart || M.pendingGoalKick || M.ball.fixed) return false;
        if (t < (M.sceneUntil || 0) || t < (M.regainUntil || 0)) return false;
        const f = M.ball.fly;
        return !(f && (f.toX != null || f.hard || f.rest || f.endSide));
    };
    M.aiFree = function (t) { return this._soft ? true : _free.call(this, t); };
    M.physStep = function (dt, t) {
        ownHalf(this);
        this._soft = fga() && !_free.call(this, t) && alive(t);
        if (fga()) { beat(this, t); quickKick(this, t); sceneGes(this, t); }
        const fire = this._fire;
        try { const q = _phys.call(this, dt, t); if (fga()) { gsStep(this, t); offsideEye(this, t); } return q; } finally { if (this._soft) { this._soft = false; this._fire = fire; } }
    };
    M.resolveActs = function (t, on) { if (!on && fga()) { sceneDef(this, t); sceneRun(this, t); } return _res.call(this, t, on && !this._soft); };
    // SCÈNE D'ATTAQUE ÉCRITE (les 2 à 5 s qui mènent à un tir) : avant, toute la défense rentrait à sa place sans regarder le
    // porteur. Les trois plus proches vont maintenant sur lui et sur le ballon. Ils gênent, ils ne décident rien : le tir part pareil.
    function sceneDef(sim, t) {
        if (/^(kickoff|setpiece|celebration|shot)$/.test(sim.phase) && !(sim.phase === 'shot' && sim.shotFly && t < sim.shotFly.t0) || sim.ball.fixed || sim.spot || sim.psoGoal || sim.pendingRestart || sim.pendingGoalKick) return;
        const key = sim.ball.side, ok = sim.other(key), T = sim.team(key), O = sim.team(ok), C = T.p[sim.ball.idx], f = sim.ball.fly, sh = sim.shotFly;
        if (!C || C.off || C.role === 'GK' || C.qx == null || (sh && (t >= sh.t0 || sh.stay || sh.sp))) return;
        if (f && (f.rest || f.endSide || (f.toX != null && (f.toX < 2 || f.toX > 98 || f.toY < 2 || f.toY > 98)))) return;
        const bx = f && f.toX != null ? f.toX : f && f.aimX != null ? f.aimX : C.qx, by = f && f.toX != null ? f.toY : f && f.aimY != null ? f.aimY : C.qy;
        if (sim.inOwnSix(T.goalX, bx, by)) return;
        const gx = (O.goalX - bx) * MX, gy = (50 - by) * MY, gl = Math.hypot(gx, gy) || 1, nx = -gy / gl, ny = gx / gl, vx = f ? 0 : C.vx * 0.3, vy = f ? 0 : C.vy * 0.3;
        const L = O.p.filter(q => !q.off && q.role !== 'GK' && q.qx != null && t >= q.beaten && t >= (q.downUntil || 0) && !(q.lunge && t < q.lunge.until)).map(q => [q, met(q.qx, q.qy, bx, by)]).sort((a, b) => a[1] - b[1]);
        // la tactique décide : pressing haut, trois joueurs partout ; médian, deux (trois près du but) ; bas, un seul tant que le but est loin
        const n = O.press === 'all' ? 3 : O.press === 'half' ? (gl < 32 ? 3 : 2) : gl < 30 ? 2 : 1, loose = O.press === 'area' && gl > 38 ? 1.6 : 0;
        for (let i = 0; i < n && i < L.length; i++) {
            const [q, d] = L[i]; if (d > (i ? 16 : 26)) break;
            // le premier ferme le chemin du but à un mètre, un peu décalé (la frappe passe) ; les deux autres arrivent de chaque côté
            const side = ((q.qx - bx) * MX * nx + (q.qy - by) * MY * ny) >= 0 ? 1 : -1, g = [1.15, 1.5, 3.4][i] + loose, l = [0.55, 1.7, 2.4][i] * (i === 2 && L[1] && L[1][0]._sd === side ? -side : side);
            q._sd = side;
            q.ai = { x: bx + (vx + gx / gl * g + nx * l) / MX, y: cl(by + (vy + gy / gl * g + ny * l) / MY, 2, 98), sprint: d > 2.5, urgent: true, slow: 1 };
        }
    }
    // ENGAGEMENT : dès que chacun est dans son camp, on joue (avant, on attendait le tour suivant, 3 à 5 s)
    function quickKick(sim, t) {
        if (sim.phase !== 'kickoff' || sim.ball.fly || sim.locked > 0 || t < (sim.holdUntil || 0) || sim._fire) { sim._koT = t; return; }
        const S = typeof Match3D !== 'undefined' && Match3D._S;
        if (S && (S.rp || S.cel || S.recFreezeAt || S.camHook)) { sim._koT = t; return; }
        if (t - (sim._koT || t) > 900) { sim._koT = t + 4000; sim._fire = () => { if (sim.phase === 'kickoff' && !sim.ball.fly) sim.tick(true); }; }
    }
    // TIR PRÉPARÉ : quand le tireur arrive balle au pied à l'endroit prévu, il y arrive par un geste qui finit en frappe
    function sceneGes(sim, t) {
        const h = sim.shotFly; if (!h || !h.zc || t >= h.t0) return;
        const k = h.side, C = sim.team(k).p[h.zi], b = sim.ball; if (!C || C.gs || b.side !== k || b.idx !== h.zi || b.fly) return;
        for (const g of h.zc) {
            const t0 = h.t0 - g.e.m[1] / g.sp * 1000; if (t < t0 || t > t0 + 60) continue;
            g.t0 = t; g.x0 = g.y0 = 0;
            const q = gsPos(g, g.e.m[1]), x0 = h.fromX - q.x, y0 = h.fromY - q.y;
            if (met(C.qx, C.qy, x0, y0) > 1.5) continue;
            g.x0 = x0; g.y0 = y0; g.ox = C.qx - x0; g.oy = C.qy - y0; g.end = t + g.e.m[0] / g.sp * 1000 - 70; g.hit = h.t0; g.fired = true; h.zc = null;
            startGeste(sim, k, C, g, null, t); sim.fstats.gesTir = (sim.fstats.gesTir || 0) + 1; return;
        }
    }
    // ══ HORS-JEU : position au départ du ballon, rien d'autre ══════════════════════════════
    // De combien de mètres q est au-delà de l'avant-dernier adversaire, du ballon et de la ligne médiane (≤ 0 : en jeu)
    M.offsideBy = function (key, q) {
        const T = this.team(key), O = this.team(this.other(key)); let a = -1e9, b = -1e9;
        O.p.forEach(o => { if (o.off) return; const d = ((o.qx != null ? o.qx : o.x) - T.goalX) * T.dir; if (d > a) { b = a; a = d; } else if (d > b) b = d; });
        return (((q.qx != null ? q.qx : q.x) - T.goalX) * T.dir - Math.max(b, 50, (this.ball.x - T.goalX) * T.dir)) * MX;
    };
    const _noteH = M.note;
    M.note = function (type, key, i, e) {
        if (type === 'pass' && fga() && !this.psoGoal) {
            const P = this.team(key).p[i], sp = this.spot;
            // ni touche, ni corner, ni sortie de but
            const ex = !e || e.to == null || e.to < 0 || e.action === 'throw' || (sp && sp.kind === 'corner') || this.phase === 'setpiece' || this.phase === 'kickoff' || (P && P.role === 'GK' && !this.gkHas);
            this._pk26 = ex ? null : { key, to: e.to, by: i, t: this.now() };
        }
        return _noteH.apply(this, arguments);
    };
    function offsideEye(sim, t) {
        const k = sim._pk26; if (!k) return;
        const f = sim.ball.fly;
        if (t - k.t > 3000) { sim._pk26 = null; return; }
        if (!f || f.side !== k.key || f.idx !== k.to || t < f.t0) return;
        sim._pk26 = null;
        if (f.rest || f.endSide) return;                                  // coupée ou sortie : rien à juger
        const q = sim.team(k.key).p[k.to]; if (!q || q.off) return;
        const m = sim.offsideBy(k.key, q), st = sim.fstats; st.judged = (st.judged || 0) + 1;
        const toShot = sim.shotFly && sim.shotFly.side === k.key && sim.lastShooter === k.to;
        if (toShot && sim._noOfs26) return;
        if (toShot) { st.judgedShot = (st.judgedShot || 0) + 1; }
        if (m <= 0.1) return;
        const o = { key: k.key, i: k.to, m, x: q.qx, y: q.qy, line: q.qx - sim.team(k.key).dir * m / MX, t };
        // action de but : on laisse finir, le drapeau se lève après (but refusé)
        if (toShot) { sim._ofs26 = o; if (sim.outcome === 'parry') sim.setShotOutcome('save'); st.offShot = (st.offShot || 0) + 1; return; }
        f.then = function () { whistleOff(this, o); };
    }
    function whistleOff(sim, o) {
        const ok = sim.other(o.key), q = sim.team(o.key).p[o.i], D = sim.nearestTo(sim.team(ok), { x: q.qx, y: q.qy }, p => p.role !== 'GK' && !p.off), x = cl(sim.ball.x, 2, 98), y = cl(sim.ball.y, 2, 98);
        sim.fstats.offside = (sim.fstats.offside || 0) + 1; (sim.fstats.offM || (sim.fstats.offM = [])).push(+o.m.toFixed(1));
        sim._cut = null; sim._br26 = null; sim._fire = null; sim.brk[o.key] = 0; q.appel = null;
        sim.placeBall(x, y); sim.ball.hard = true; if (D) { sim.ball.side = ok; sim.ball.idx = D.i; }
        sim.deadBall = sim.now(); sim.phase = 'buildup';
        sim.applyTargets();
        ['H', 'A'].forEach(k => sim.team(k).p.forEach(p => { const n = sim.playerNow(k, p.i); p.tx = n.x; p.ty = n.y; }));
        sim.commit(800, 1); sim.holdUntil = sim.now() + 2200; sim.holdScene(1000);
        sim.note('offside', o.key, o.i, { m: o.m, line: o.line });
        sim.call('offside', o.key, { idx: o.i, m: o.m });
        sim.later(1000, () => { sim.ball.hard = false; sim.restart({ kind: 'foul', key: ok, x, y }); });
    }
    // le match demande si l'action de but était hors-jeu (une seule fois)
    M.takeOffside = function (key) { const o = this._ofs26; this._ofs26 = null; return o && o.key === key && this.now() - o.t < 9000 ? o : null; };
    // but refusé : le ballon revient à l'endroit du hors-jeu, coup franc pour la défense
    M.offsideAfterGoal = function (o) {
        const ok = this.other(o.key);
        this.holdUntil = this.now() + 4200;
        this.later(1900, () => {
            this.pendingGoalKick = null; this.pendingRestart = null; this.shotFly = null; this.outcome = null; this.ball.fixed = false; this.ball.hard = false;
            const D = this.nearestTo(this.team(ok), { x: o.x, y: o.y }, p => p.role !== 'GK' && !p.off); if (D) { this.ball.side = ok; this.ball.idx = D.i; }
            this.phase = 'buildup'; this.holdUntil = this.now() + 2600;
            this.ball.fly = { fromX: this.ball.x, fromY: this.ball.y, toX: o.x, toY: o.y, side: this.ball.side, idx: this.ball.idx, t0: this.now(), dur: cl(met(this.ball.x, this.ball.y, o.x, o.y) * 60, 500, 1500), peak: 0.8, rest: true, hard: true,
                then: function () { this.ball.hard = false; this.restart({ kind: 'foul', key: ok, x: o.x, y: o.y }); } };
        });
    };
    // action de but écrite : le tireur reste à hauteur de la ligne tant que la passe n'est pas partie (avant, il courait se placer derrière la défense)
    function sceneRun(sim, t) {
        const h = sim.shotFly; if (!h || h.sp || h.stay || t >= h.t0 || sim.lastShooter == null || sim.psoGoal || sim.spot) return;
        const k = h.side, b = sim.ball, q = sim.team(k).p[sim.lastShooter]; if (!q || q.off || q.qx == null || b.side !== k || b.idx === q.i || b.fly) return;
        const T = sim.team(k), O = sim.team(sim.other(k)); let a = -1e9, c = -1e9;
        O.p.forEach(o => { if (o.off) return; const d = (o.qx - T.goalX) * T.dir; if (d > a) { c = a; a = d; } else if (d > c) c = d; });
        const L = sim._sl26 && sim._sl26.q === q ? sim._sl26 : (sim._sl26 = { q, h: [] }); L.h.push([t, c]); while (L.h.length > 24) L.h.shift();
        const lag = cl(620 - ((sim.rate(k, q, 'sho') + sim.rate(k, q, 'pas')) / 2 - 50) * 13, 120, 650); let see = c; for (const e of L.h) { if (e[0] <= t - lag) see = e[1]; else break; }
        const mx = Math.max(see - 0.25, (b.x - T.goalX) * T.dir, 50);
        if ((q.x - T.goalX) * T.dir > mx) q.ai = { x: T.goalX + T.dir * mx, y: q.y, sprint: true, urgent: true, slow: 1 };
    }
    M.checkChance = function (t, on) { return _chk.call(this, t, on && !this._soft); };
    ['startDribble', 'startTackle'].forEach(n => { const g = M[n]; M[n] = function (...a) { if (!this._soft) return g.apply(this, a); }; });

    const _init = M.physInit;
    M.physInit = function () {
        const r = _init.apply(this, arguments);
        this._own = null; this._cb = null; this._turnT = 0;
        ['H', 'A'].forEach(k => this.team(k).p.forEach(p => { p.hx = p.hy = null; p.gs = null; p._ht = 0; p.sup = null; p.plan = null; p.cutIn = 0; p.mk = null; p.appel = null; p.apCd = 0; }));
        return r;
    };

    // CHRONO QUI TOURNE (2 janv. 2027, retour de Yao : « action dangereuse : tout semble bloqué, le chrono »). La minute attend la fin
    // d'une occasion (aucun tirage en plus, donc mêmes chances), mais les secondes, elles, ne s'arrêtent plus à l'écran.
    const CK = { m: -1, s: 0, t: 0 };
    function clock() {
        const a = window.app, lm = a && a.liveMatch, el = document.getElementById('live-time'), t = performance.now(), dt = Math.min(1000, t - (CK.t || t)); CK.t = t;
        if (!lm || !el || !lm.minute || lm.minute >= lm.maxMinute || el.textContent === 'FIN' || typeof a.matchClock !== 'function') return;
        if (CK.lm !== lm || CK.m !== lm.minute) { CK.lm = lm; CK.m = lm.minute; CK.s = 0; }
        else if (lm.interval && !lm.paused && !document.hidden) {
            const wait = M.active && (M.sceneBusy() || (M.chance && !M.chance.self)), T = typeof MATCH_TEMPOS !== 'undefined' && MATCH_TEMPOS[a.getTempo()], ms = (T && T.clock) || 2500;
            CK.s = Math.min(59, CK.s + Math.min(wait ? (59.9 - CK.s) * dt / 14000 : 1e9, dt / ms * 60));
        }
        const s = a.matchClock().replace("'", '') + ':' + String(Math.floor(CK.s)).padStart(2, '0');
        const n = el.firstChild;
        if (n && n.nodeType === 3 && !n.nextSibling) { if (n.data !== s) n.data = s; } else el.textContent = s;
    }
    setInterval(() => {
        const a = window.app; if (!a) return;
        if (!a._ck26 && a._tickLiveMatchInner) { a._ck26 = true; const g = a._tickLiveMatchInner; a._tickLiveMatchInner = function () { const r = g.apply(this, arguments); try { clock(); } catch (e) {} return r; }; }
        if (a.liveMatch) try { clock(); } catch (e) {}
    }, 200);
})();
