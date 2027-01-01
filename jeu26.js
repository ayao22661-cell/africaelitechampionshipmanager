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
        const list = O.p.filter(free).map(q => [q, met(q.qx, q.qy, bx, by)]).sort((a, b) => a[1] - b[1]);
        const D = list[0] && list[0][0], dD = list[0] ? list[0][1] : 99;
        if (D && dD < 28) {
            used.add(D);
            if (!D.act && !gkHolds && !(six && !f)) {
                const own = (bx - 50) * O.dir < 0, dG = met(bx, by, O.goalX, 50);
                let gap = O.press === 'all' || cp || hunt ? 1.0 : O.press === 'half' ? (own ? 1.2 : 2.8) : (dG < 42 ? 1.2 : 4.5);
                const gx = (O.goalX - bx) * MX, gy = (50 - by) * MY, gl = Math.hypot(gx, gy) || 1;
                // il anticipe la course du porteur
                const px = bx + (f ? 0 : C.vx * 0.25 / MX), py = by + (f ? 0 : C.vy * 0.25 / MY);
                const x = px + gx / gl * gap / MX, y = py + gy / gl * gap / MY;
                const goalSide = ((D.qx - bx) * MX * gx + (D.qy - by) * MY * gy) / gl > 0.4;
                const back = ((x - D.qx) * MX * gx + (y - D.qy) * MY * gy) / gl > 0;       // rejoindre ce point le ferait reculer
                // face au porteur : appuis bas, il cède le terrain lentement et laisse venir le duel
                const hold = goalSide && back && dD < 5;
                D.ai = { x: this.keepOutX(T.goalX, x, y, gkHolds), y, sprint: !hold && dD > 2.6, urgent: true, slow: hold ? (dD < 2.4 ? 0.5 : 0.36) : 1 };
            }
        }
        const cov = list[1] && list[1][1] < 20 ? list[1][0] : null;
        if (cov) used.add(cov);                                                // couverture : consigne d'origine gardée

        // ── marquage : plus on est près du but, plus on colle son homme, côté but
        const rest = O.p.filter(q => free(q) && !used.has(q)), mark = new Map();
        T.p.filter(a => !a.off && a.role !== 'GK' && a !== C).map(a => [a, met(a.qx, a.qy, O.goalX, 50)]).filter(a => a[1] < 46).sort((a, b) => a[1] - b[1]).forEach(([a, dg]) => {
            let best = null, bc = 13;
            rest.forEach(q => {
                if (mark.has(q)) return;
                const c = met(q.qx, q.qy, a.qx, a.qy) + (q.role === 'ATT' ? 9 : q.role === 'MIL' ? 1.5 : 0) - (q.mk === a.i ? 2.5 : 0);
                if (c < bc) { bc = c; best = q; }
            });
            if (best) { mark.set(best, [a, dg]); best.mk = a.i; }
        });
        rest.forEach(q => {
            const kx = q.role === 'ATT' ? 0.22 : 0.4, hx = (q.hx != null ? q.hx : q.x) + (bx - cb.x) * kx, hy = (q.hy != null ? q.hy : q.y) + (by - cb.y) * 0.34;
            let x = hx, y = hy, hot = turned || met(q.qx, q.qy, bx, by) < 22;
            const m = mark.get(q);
            if (m) {
                const a = m[0], dg = m[1], w = cl((48 - dg) / 20, 0.25, 0.95), gap = dg < 20 ? 1.0 : dg < 32 ? 1.8 : 3;
                const gx = (O.goalX - a.qx) * MX, gy = (50 - a.qy) * MY, gl = Math.hypot(gx, gy) || 1, vx = (bx - a.qx) * MX, vy = (by - a.qy) * MY, vl = Math.hypot(vx, vy) || 1;
                const mx = a.qx + (a.vx * 0.2 + gx / gl * gap + vx / vl * 0.5) / MX, my = a.qy + (a.vy * 0.2 + gy / gl * gap + vy / vl * 0.5) / MY;
                x += (mx - x) * w; y += (my - y) * w; hot = hot || dg < 30;
            } else q.mk = null;
            go(q, this.keepOutX(T.goalX, x, y, gkHolds), y, hot);
        });

        // ── attaque : soutien démarqué et appels à la limite du hors-jeu
        let line = null;
        O.p.forEach(o => { if (!o.off && o.role !== 'GK' && (line === null || (o.qx - line) * T.dir > 0)) line = o.qx; });
        const lim = line === null ? T.atkX : (line - bx) * T.dir > 0 ? line - T.dir * 0.4 : bx - T.dir * 0.5;
        const depth = (bx - T.goalX) * T.dir;
        T.p.forEach(q => {
            if (q === C || !free(q)) return;
            const kx = q.role === 'DEF' ? 0.45 : 0.36;
            const hx = (q.hx != null ? q.hx : q.x) + (bx - cb.x) * kx, hy = (q.hy != null ? q.hy : q.y) + (by - cb.y) * 0.16;
            const dB = met(q.qx, q.qy, bx, by), front = q.role === 'ATT' || /^(AIL|MOC|BT)/.test(q.slot || '');
            // appel : il part dans le dos, en diagonale, le long de la ligne
            if (q.appel && t >= q.appel.until) q.appel = null;
            if (!q.appel && front && !gkHolds && depth > 34 && dB > 9 && dB < 42 && t >= (q.apCd || 0)) {
                q.apCd = t + R(2600, 6000);
                if (Math.random() < 0.6) q.appel = { until: t + R(1300, 2200), y: cl(hy + (Math.abs(q.qy - 50) > 16 ? Math.sign(50 - q.qy) * R(8, 20) : R(-16, 16)), 12, 88) };
            }
            if (q.appel) { go(q, lim, q.appel.y, true); q.ai.sprint = true; q.ai.slow = 1; return; }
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
            const gx = (bx - W.goalX) * MX, gy = (by - 50) * MY, l = Math.hypot(gx, gy) || 1, r = l < 16 ? cl(l * 0.22, 1.2, 3) : cl(l * 0.13, 2, 11);
            g.ai = { x: W.goalX + gx / l * r / MX, y: cl(50 + gy / l * r / MY, 38, 62), sprint: false, slow: l < 30 ? 0.85 : 0.5, urgent: l < 30 };
        });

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
    function steer(sim, C, T, dx, sd, t) {
        if (C.plan === 'in' && C.cutIn) C.ai = { x: T.atkX - T.dir * 16 / MX, y: 50 + sd * 5 / MY, sprint: true, urgent: false, slow: 0.95 };
        else if (dx > 9) C.ai = { x: T.atkX - T.dir * 6 / MX, y: 50 + sd * 27.5 / MY, sprint: true, urgent: false, slow: 0.95 };   // le long de la ligne
        else C.ai = { x: T.atkX - T.dir * 5 / MX, y: 50 + sd * 14 / MY, sprint: false, urgent: false, slow: 0.9 };                 // ligne de but : il rentre dans la surface
    }
    // le dribble part du côté voulu : vers l'axe s'il rentre, vers la ligne s'il déborde
    const _drib = M.startDribble;
    M.startDribble = function (key, C, D, t) {
        if (!fga()) return _drib.call(this, key, C, D, t);
        const w = (C.qy - 50) * MY, y0 = C.qy;
        let away = 0;
        if (Math.abs(w) > 12) away = C.cutIn && t - C.cutIn < 600 ? -Math.sign(w) : C.plan === 'line' && Math.abs(w) < 28 ? Math.sign(w) : Math.abs(w) > 28 ? -Math.sign(w) : 0;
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
        if (fga()) beat(this, t);
        const fire = this._fire;
        try { return _phys.call(this, dt, t); } finally { if (this._soft) { this._soft = false; this._fire = fire; } }
    };
    M.resolveActs = function (t, on) { return _res.call(this, t, on && !this._soft); };
    M.checkChance = function (t, on) { return _chk.call(this, t, on && !this._soft); };
    ['startDribble', 'startTackle'].forEach(n => { const g = M[n]; M[n] = function (...a) { if (!this._soft) return g.apply(this, a); }; });

    const _init = M.physInit;
    M.physInit = function () {
        const r = _init.apply(this, arguments);
        this._own = null; this._cb = null; this._turnT = 0;
        ['H', 'A'].forEach(k => this.team(k).p.forEach(p => { p.hx = p.hy = null; p.sup = null; p.plan = null; p.cutIn = 0; p.mk = null; p.appel = null; p.apCd = 0; }));
        return r;
    };
})();
