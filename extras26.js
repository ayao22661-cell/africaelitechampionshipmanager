// AECM 26 — compléments de carrière (chargé après app.js) :
//   1. Coupe du monde : éliminatoires de la zone Afrique, puis le Mondial avec la sélection ;
//   2. les binationaux : convaincre un joueur né en Europe de choisir votre sélection ;
//   3. la salle des trophées en 3D (titres, maillots retirés, statues) ;
//   4. les supporters réagissent dans leur langue sur le fil d'actu ;
//   5. le tifo des ultras pour les grands matchs à domicile ;
//   6. l'hommage aux légendes : jubilé, maillot retiré, statue.
// Tout est rangé dans app.ext26 (sauvegardé avec la carrière).
(function () {
    'use strict';
    if (typeof GameManager === 'undefined') return;
    const G = GameManager.prototype;
    const uid = () => Math.random().toString(36).slice(2, 9);
    const pick = a => a[Math.floor(Math.random() * a.length)];
    const esc = s => String(s == null ? '' : s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));

    // ══ Nations hors d'Afrique (Mondial) : écart de niveau avec la meilleure sélection africaine ══
    const WORLD = {
        FRA: ['France', 8], BRA: ['Brésil', 7], ARG: ['Argentine', 7.5], ESP: ['Espagne', 7], ENG: ['Angleterre', 6.5], GER: ['Allemagne', 6],
        POR: ['Portugal', 6], NED: ['Pays-Bas', 5], BEL: ['Belgique', 4], ITA: ['Italie', 4.5], CRO: ['Croatie', 3.5], URU: ['Uruguay', 3],
        COL: ['Colombie', 2.5], DEN: ['Danemark', 2.5], SUI: ['Suisse', 2], JPN: ['Japon', 1.5], MEX: ['Mexique', 1], USA: ['États-Unis', 1],
        SRB: ['Serbie', 1], KOR: ['Corée du Sud', 0.5], POL: ['Pologne', 0.5], ECU: ['Équateur', 0.5], CAN: ['Canada', 0], AUS: ['Australie', -1],
        IRN: ['Iran', -1.5], KSA: ['Arabie saoudite', -3], QAT: ['Qatar', -3.5]
    };
    window.ntName = function (n) { return (typeof NT_NATIONS !== 'undefined' && NT_NATIONS[n]) || (WORLD[n] && WORLD[n][0]) || n; };

    G.x26 = function () {
        if (!this.ext26) this.ext26 = {};
        const x = this.ext26;
        x.trophyCase = x.trophyCase || []; x.legends = x.legends || []; x.tributes = x.tributes || [];
        return x;
    };

    // ═════════════════════════════════════════════════════════════════════
    // 1. COUPE DU MONDE
    // Tous les 4 ans, à la fin des saisons 3, 7, 11… Les éliminatoires se jouent pendant les
    // fenêtres internationales des deux saisons impaires d'avant : 4 matchs dans une poule de 5,
    // le premier est qualifié. 32 nations au Mondial (dont 5 africaines), 8 poules puis 8es.
    // ═════════════════════════════════════════════════════════════════════
    const wcSeasonFor = s => { let S = s; while (S % 4 !== 3) S++; return S; };
    const WC_KO = ['Huitième de finale', 'Quart de finale', 'Demi-finale', 'Finale'];

    G.wcStr = function (n) {
        if (WORLD[n]) {
            const best = this._wcBest || (this._wcBest = Math.max(...Object.keys(NT_NATIONS).map(k => this.ntStrength(k))));
            return best + WORLD[n][1];
        }
        const job = this.nationalJob;
        return job && n === job.nat ? this.ntStrength(n, this.ntSquad()) : this.ntStrength(n);
    };
    G.wcqRecordRow = function (q, a, b, x, y) {
        const A = q.table[a], B = q.table[b]; A.p++; B.p++; A.gf += x; A.ga += y; B.gf += y; B.ga += x;
        if (x > y) { A.w++; B.l++; A.pts += 3; } else if (x < y) { B.w++; A.l++; B.pts += 3; } else { A.d++; B.d++; A.pts++; B.pts++; }
    };
    G.wcqRank = function (q) {
        return q.group.slice().sort((a, b) => (q.table[b].pts - q.table[a].pts) || ((q.table[b].gf - q.table[b].ga) - (q.table[a].gf - q.table[a].ga)) || (q.table[b].gf - q.table[a].gf));
    };
    G.wcqEnsure = function () {
        const job = this.nationalJob; if (!job) return null;
        const x = this.x26(), S = wcSeasonFor(this.currentSeason || 1);
        if (x.wcq && x.wcq.wc === S && x.wcq.nat === job.nat) return x.wcq;
        // poule de 5 : votre sélection + 4 adversaires tirés dans des chapeaux de niveau
        const others = Object.keys(NT_NATIONS).filter(n => n !== job.nat).map(n => ({ n, s: this.ntStrength(n) + Math.random() * 3 })).sort((a, b) => b.s - a.s);
        const pots = [others.slice(0, 5), others.slice(5, 11), others.slice(11, 17), others.slice(17)];
        const opps = pots.map(p => pick(p).n);
        const group = [job.nat].concat(opps);
        const table = {}; group.forEach(n => table[n] = { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 });
        const o = opps.slice().sort(() => Math.random() - 0.5);
        // les 6 autres rencontres de la poule, réparties sur les 4 journées
        const pairs = []; for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) pairs.push([o[i], o[j]]);
        x.wcq = { wc: S, nat: job.nat, group, table, order: o, others: [pairs.slice(0, 2), pairs.slice(2, 4), pairs.slice(4, 5), pairs.slice(5, 6)], round: 0, done: false, qualified: false };
        return x.wcq;
    };
    // les autres matchs de la journée r
    G.wcqOthers = function (q, r) {
        (q.others[r] || []).forEach(([a, b]) => { const [x, y] = this.ntSim(this.ntStrength(a), this.ntStrength(b), 'balanced', 'balanced'); this.wcqRecordRow(q, a, b, x, y); });
    };
    G.wcqRecord = function (r, gf, ga) {
        const x = this.x26(), q = x.wcq, job = this.nationalJob;
        if (!q || q.done || q.round !== r) return;
        this.wcqRecordRow(q, q.nat, q.order[r], gf, ga);
        this.wcqOthers(q, r);
        q.round = r + 1;
        if (q.round >= 4) {
            q.done = true;
            const R = this.wcqRank(q);
            q.qualified = R[0] === q.nat;
            const nation = ntName(q.nat);
            if (q.qualified) {
                this.logMilestone('{nation} qualifiée pour la Coupe du monde !', { nation }, 'good');
                if (job) job.mood = Math.min(100, job.mood + 15);
                this.pushNews && this.pushNews('press', 'Yao Baba Sport', tf('{nation} file au Mondial ! Le pays est en fête.', { nation }));
                this.showAlert(tf('{nation} est qualifiée pour la Coupe du monde ! Le tournoi se jouera à la fin de la saison {s}.', { nation, s: q.wc }));
            } else {
                if (job) job.mood = Math.max(0, job.mood - 12);
                this.pushNews && this.pushNews('press', 'Afrique Foot Mag', tf('{nation} ne verra pas le Mondial : {winner} termine en tête de la poule.', { nation, winner: ntName(R[0]) }));
            }
        }
    };
    // fenêtre d'éliminatoires : le match de la journée (les journées manquées sont simulées)
    G.wcqWindow = function () {
        const job = this.nationalJob; if (!job) return false;
        const season = this.currentSeason || 1, md = this.matchday || 0;
        if (season % 2 === 0) return false;
        const q = this.wcqEnsure(); if (!q || q.done) return !!q;
        const r = (season === q.wc ? 2 : 0) + (md >= 20 ? 1 : 0);
        while (q.round < r && !q.done) {
            const [gf, ga] = this.ntSim(this.ntStrength(q.nat, this.ntSquad()), this.ntStrength(q.order[q.round]), 'balanced', 'balanced');
            this.wcqRecord(q.round, gf, ga);
        }
        if (q.done || q.round !== r) return true;
        const opp = q.order[r];
        job.next = { kind: 'qual', opp, md, wcRound: r };
        this.pushNews && this.pushNews('press', 'Afrique Foot Mag', tf('Éliminatoires du Mondial, journée {r} : {nation} affronte {opp}.', { r: r + 1, nation: job.name, opp: ntName(opp) }));
        return true;
    };

    // Le Mondial : tirage des 8 poules
    G.wcSeasonEnd = function () {
        const season = this.currentSeason || 1;
        if (season % 4 !== 3) return;
        const x = this.x26();
        if (x.wc && x.wc.season === season) return;
        this._wcBest = null;
        const job = this.nationalJob, q = x.wcq && x.wcq.wc === season ? x.wcq : null;
        const mine = job && q && q.qualified && q.nat === job.nat ? job.nat : null;
        const afr = Object.keys(NT_NATIONS).filter(n => n !== mine && !(q && q.group.includes(n))).map(n => ({ n, s: this.ntStrength(n) + Math.random() * 6 })).sort((a, b) => b.s - a.s);
        const africa = (mine ? [mine] : []).concat(afr.slice(0, mine ? 4 : 5).map(o => o.n));
        const field = africa.concat(Object.keys(WORLD).slice(0, 27));
        const str = {}; field.forEach(n => str[n] = this.wcStr(n));
        const sorted = field.slice().sort((a, b) => str[b] - str[a]);
        const pots = [0, 1, 2, 3].map(k => sorted.slice(k * 8, k * 8 + 8).sort(() => Math.random() - 0.5));
        const groups = [0, 1, 2, 3, 4, 5, 6, 7].map(g => pots.map(p => p[g]));
        const table = {}; field.forEach(n => table[n] = { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 });
        x.wc = { season, str, groups, table, round: 0, ko: [], winner: null, out: false, me: mine, africa };
        if (mine) {
            job.next = { kind: 'wc', md: 0 };
            this.pushNews && this.pushNews('press', 'Yao Baba Sport', tf('Coupe du monde : {nation} est dans la poule {g}.', { nation: job.name, g: 'ABCDEFGH'[groups.findIndex(g => g.includes(mine))] }));
            setTimeout(() => { try { this.showNotification(t('La Coupe du monde commence : ouvrez la sélection pour jouer vos matchs.'), 'success'); } catch (e) {} }, 1600);
        } else {
            while (!x.wc.winner) this.wcAdvance(null);
            const W = x.wc.winner, best = this.wcBestAfrican();
            this.pushNews && this.pushNews('press', 'Afrique Foot Mag', tf('{winner} remporte la Coupe du monde. Meilleure nation africaine : {afr} ({stage}).', { winner: ntName(W), afr: ntName(best.n), stage: t(best.stage).toLowerCase() }));
        }
    };
    G.wcBestAfrican = function () {
        const c = this.x26().wc; let best = { n: c.africa[0], k: -1, stage: 'Phase de poules' };
        c.africa.forEach(n => {
            let k = -1; c.ko.forEach((r, i) => { if (r.some(tie => tie.includes(n))) k = i; });
            if (c.winner === n) k = 9;
            if (k > best.k) best = { n, k, stage: k === 9 ? 'Vainqueur' : k >= 0 ? WC_KO[k] : 'Phase de poules' };
        });
        return best;
    };
    G.wcOpp = function () {
        const c = this.x26().wc, me = c && c.me; if (!c || !me || c.winner || c.out) return null;
        if (c.round < 3) {
            const g = c.groups.find(g => g.includes(me)); const pairs = [[0, 1, 2, 3], [0, 2, 1, 3], [0, 3, 1, 2]][c.round];
            const pos = pairs.indexOf(g.indexOf(me)); return g[pos % 2 === 0 ? pairs[pos + 1] : pairs[pos - 1]];
        }
        const tie = (c.ko[c.ko.length - 1] || []).find(tt => tt.includes(me));
        return tie ? tie.find(n => n !== me) : null;
    };
    // un tour du Mondial ; mine = [gf, ga, pens] du match de votre sélection (ou null)
    G.wcAdvance = function (mine) {
        const c = this.x26().wc, me = c.me;
        const rec = (a, b, x, y) => { const A = c.table[a], B = c.table[b]; A.p++; B.p++; A.gf += x; A.ga += y; B.gf += y; B.ga += x;
            if (x > y) { A.w++; B.l++; A.pts += 3; } else if (x < y) { B.w++; A.l++; B.pts += 3; } else { A.d++; B.d++; A.pts++; B.pts++; } };
        const simKO = (a, b) => { const [x, y] = this.ntSim(c.str[a], c.str[b], 'balanced', 'balanced'); return x !== y ? (x > y ? a : b) : (Math.random() < 0.5 + (c.str[a] - c.str[b]) / 60 ? a : b); };
        if (c.round < 3) {
            const pairs = [[0, 1, 2, 3], [0, 2, 1, 3], [0, 3, 1, 2]][c.round];
            c.groups.forEach(g => { for (let k = 0; k < 4; k += 2) {
                const a = g[pairs[k]], b = g[pairs[k + 1]];
                if (mine && (a === me || b === me)) { a === me ? rec(a, b, mine[0], mine[1]) : rec(b, a, mine[0], mine[1]); }
                else { const [x, y] = this.ntSim(c.str[a], c.str[b], 'balanced', 'balanced'); rec(a, b, x, y); }
            } });
            c.round++;
            if (c.round === 3) {
                const R = c.groups.map(g => g.slice().sort((a, b) => (c.table[b].pts - c.table[a].pts) || ((c.table[b].gf - c.table[b].ga) - (c.table[a].gf - c.table[a].ga)) || (c.table[b].gf - c.table[a].gf)));
                c.ko.push([[R[0][0], R[1][1]], [R[1][0], R[0][1]], [R[2][0], R[3][1]], [R[3][0], R[2][1]], [R[4][0], R[5][1]], [R[5][0], R[4][1]], [R[6][0], R[7][1]], [R[7][0], R[6][1]]]);
                if (me && !c.ko[0].some(tt => tt.includes(me))) c.out = 'Phase de poules';
            }
        } else {
            const ties = c.ko[c.ko.length - 1];
            const winners = ties.map(tie => {
                if (mine && tie.includes(me)) { const won = mine[0] > mine[1] || (mine[2] && mine[2][0] > mine[2][1]); return won ? me : tie.find(n => n !== me); }
                return simKO(tie[0], tie[1]);
            });
            if (me && !c.out && ties.some(tt => tt.includes(me)) && !winners.includes(me)) c.out = WC_KO[c.round - 3];
            c.round++;
            if (winners.length === 1) c.winner = winners[0];
            else c.ko.push(winners.reduce((acc, n, i) => { if (i % 2 === 0) acc.push([n, winners[i + 1]]); return acc; }, []));
        }
    };
    G.wcFinish = function () {
        const c = this.x26().wc, job = this.nationalJob;
        while (c.out && !c.winner) this.wcAdvance(null);
        if (!c.winner) return;
        if (job) job.next = null;
        const won = c.winner === c.me, nation = ntName(c.me);
        if (job) job.mood = Math.max(0, Math.min(100, job.mood + (won ? 40 : c.out === 'Finale' ? 25 : c.out === 'Demi-finale' ? 15 : c.out === 'Quart de finale' ? 8 : c.out === 'Huitième de finale' ? 2 : -10)));
        if (won) {
            if (job) job.wcTitles = (job.wcTitles || 0) + 1;
            this.trophyCinematic('wc', t('Coupe du monde'), nation);
            this.logMilestone('{nation} championne du monde avec vous sur le banc !', { nation }, 'good');
            this.addCareerPoints && this.addCareerPoints(15);
        }
        this.pushNews && this.pushNews('press', 'Yao Baba Sport', won ? tf('{nation} CHAMPIONNE DU MONDE ! Tout un continent est debout.', { nation })
            : tf('{winner} remporte la Coupe du monde. {nation} s\'arrête : {stage}.', { winner: ntName(c.winner), nation, stage: t(c.out || 'Phase de poules').toLowerCase() }));
    };
    G.wcPlay = function (ment, silent) {
        const job = this.nationalJob, c = this.x26().wc; if (!job || !c || c.winner || c.out) return;
        const me = c.me, opp = this.wcOpp(); if (!opp) return;
        const sMe = this.ntStrength(me, this.ntSquad()), sOpp = c.str[opp];
        const oppMent = sOpp > sMe + 3 ? 'offensive' : sOpp < sMe - 3 ? 'defensive' : 'balanced';
        const [gf, ga] = this.ntSim(sMe, sOpp, ment, oppMent);
        let pens = null;
        if (c.round >= 3 && gf === ga) { const pm = 3 + Math.floor(Math.random() * 3); pens = Math.random() < 0.5 + (sMe - sOpp) / 60 ? [pm, pm - 1 - Math.floor(Math.random() * 2)] : [pm - 1 - Math.floor(Math.random() * 2), pm]; }
        const sq = this.ntSquad().filter(o => o.p.position !== 'GB');
        const pool = []; sq.forEach(o => { const w = o.p.position === 'ATT' ? 5 : o.p.position === 'MIL' ? 2 : 1; for (let i = 0; i < w; i++) pool.push(o); });
        const scorers = Array.from({ length: gf }, () => { const o = pick(pool); return o ? o.p.name : ''; });
        const win = gf > ga || (pens && pens[0] > pens[1]), draw = gf === ga && !pens;
        job.rec[win ? 'w' : draw ? 'd' : 'l']++;
        const res = { opp, gf, ga, pens, scorers, round: this.ntRoundName(), ment, kind: 'wc' };
        job.last = [res].concat(job.last || []).slice(0, 6);
        this.wcAdvance([gf, ga, pens]);
        if (c.out || c.winner) this.wcFinish();
        if (!silent) this.pushNews && this.pushNews(win ? 'fans' : 'press', win ? tf('Supporters de {nation}', { nation: job.name }) : 'Afrique Foot Mag',
            tf(win ? 'Mondial : {nation} bat {opp} {gf}-{ga} !' : draw ? 'Mondial : {nation} et {opp} se quittent sur un {gf}-{ga}.' : 'Mondial : {nation} tombe face à {opp} ({gf}-{ga}).', { nation: job.name, opp: ntName(opp), gf, ga }), { mood: win ? 'up' : draw ? 'mid' : 'down' });
        this._ntLast = res;
        if (!silent) { this.saveGame(); this.openNationalTeam('match'); }
    };

    // ── branchements dans la sélection existante ──
    const _onWindow = G.ntOnWindow;
    G.ntOnWindow = function (isCup) {
        if (!isCup && this.nationalJob) {
            try { this.diaWindow(); } catch (e) { console.warn('[binationaux]', e); }
            try { if (this.wcqWindow()) return; } catch (e) { console.warn('[Mondial]', e); }
        }
        if (isCup && this.nationalJob) { try { this.diaWindow(); } catch (e) {} }
        return _onWindow.call(this, isCup);
    };
    const _pending = G.ntPendingMatch;
    G.ntPendingMatch = function () {
        const job = this.nationalJob;
        if (job && job.next && job.next.kind === 'wc') { const c = this.x26().wc; return !!(c && !c.winner && !c.out); }
        return _pending.call(this);
    };
    const _opp = G.ntNextOpponent;
    G.ntNextOpponent = function () {
        const job = this.nationalJob;
        if (job && job.next && job.next.kind === 'wc') return this.wcOpp();
        return _opp.call(this);
    };
    const _round = G.ntRoundName;
    G.ntRoundName = function () {
        const job = this.nationalJob;
        if (job && job.next && job.next.kind === 'wc') { const c = this.x26().wc; return c.round < 3 ? tf('Mondial · poule, journée {n}', { n: c.round + 1 }) : t(WC_KO[c.round - 3] || ''); }
        if (job && job.next && job.next.kind === 'qual' && job.next.wcRound != null) return tf('Éliminatoires du Mondial · journée {n}/4', { n: job.next.wcRound + 1 });
        return _round.call(this);
    };
    const _strength = G.ntStrength;
    G.ntStrength = function (nat, squadObjs) {
        const c = this.ext26 && this.ext26.wc;
        if (WORLD[nat]) return c && c.str[nat] ? c.str[nat] : this.wcStr(nat);
        return _strength.call(this, nat, squadObjs);
    };
    const _play = G.ntPlay;
    G.ntPlay = function (ment) {
        const job = this.nationalJob, nx = job && job.next;
        if (nx && nx.kind === 'wc') return this.wcPlay(ment);
        _play.call(this, ment);
        if (nx && nx.kind === 'qual' && nx.wcRound != null && this.nationalJob && this.nationalJob.last && this.nationalJob.last[0]) {
            const r = this.nationalJob.last[0];
            this.wcqRecord(nx.wcRound, r.gf, r.ga);
            this.saveGame();
        } else if (nx && nx.kind === 'qual' && nx.wcRound != null) {
            // limogé pendant les éliminatoires : la poule se termine sans vous
            const q = this.ext26 && this.ext26.wcq; if (q) q.done = true;
        }
    };
    const _pool = G.ntPool;
    G.ntPool = function (nat) {
        const out = _pool.call(this, nat);
        const d = this.ext26 && this.ext26.dia;
        if (d && d.nat === nat) d.list.filter(o => o.status === 'yours').forEach(o => out.push({ p: o.p, club: o.club }));
        return out.sort((a, b) => (b.p.ovr || 0) - (a.p.ovr || 0));
    };

    // ═════════════════════════════════════════════════════════════════════
    // 2. LES BINATIONAUX
    // Des joueurs nés en Europe, éligibles pour votre sélection et pour leur pays de naissance.
    // Un geste par joueur et par journée : l'appeler, lui promettre du temps de jeu, rencontrer
    // sa famille. À 75 d'intérêt, il choisit votre pays ; trop tiède, l'autre fédération le prend.
    // ═════════════════════════════════════════════════════════════════════
    const BIRTH = {
        default: [['FRA', 'France', 'Championnat de France'], ['BEL', 'Belgique', 'Championnat de Belgique'], ['ENG', 'Angleterre', "Championnat d'Angleterre"]],
        MAR: [['FRA', 'France', 'Championnat de France'], ['NED', 'Pays-Bas', 'Championnat des Pays-Bas'], ['ESP', 'Espagne', "Championnat d'Espagne"], ['BEL', 'Belgique', 'Championnat de Belgique']],
        ALG: [['FRA', 'France', 'Championnat de France']], TUN: [['FRA', 'France', 'Championnat de France'], ['GER', 'Allemagne', "Championnat d'Allemagne"]],
        NGA: [['ENG', 'Angleterre', "Championnat d'Angleterre"], ['GER', 'Allemagne', "Championnat d'Allemagne"], ['ITA', 'Italie', "Championnat d'Italie"]],
        GHA: [['ENG', 'Angleterre', "Championnat d'Angleterre"], ['GER', 'Allemagne', "Championnat d'Allemagne"], ['NED', 'Pays-Bas', 'Championnat des Pays-Bas']],
        COD: [['BEL', 'Belgique', 'Championnat de Belgique'], ['FRA', 'France', 'Championnat de France']],
        EGY: [['ENG', 'Angleterre', "Championnat d'Angleterre"], ['GER', 'Allemagne', "Championnat d'Allemagne"]],
        RSA: [['ENG', 'Angleterre', "Championnat d'Angleterre"], ['NED', 'Pays-Bas', 'Championnat des Pays-Bas']],
        ANG: [['POR', 'Portugal', 'Championnat du Portugal'], ['FRA', 'France', 'Championnat de France']],
        MOZ: [['POR', 'Portugal', 'Championnat du Portugal']]
    };
    G.diaNewPlayer = function (nat) {
        const lg = (typeof LEAGUES !== 'undefined' ? LEAGUES : []).find(l => l.id === nat);
        const pos = pick(['DEF', 'MIL', 'MIL', 'ATT', 'ATT', 'DEF', 'GB']);
        const p = Generator.randomPlayer(pos, (lg && lg.region) || 'francophone', 70, 82, nat);
        p.age = 18 + Math.floor(Math.random() * 8);
        p.pot = Math.min(95, p.ovr + 2 + Math.floor(Math.random() * Math.max(2, 27 - p.age)));
        p.nationality = { nat, flag: '', name: NT_NATIONS[nat] || nat };
        p.diaspora = true;
        const b = pick(BIRTH[nat] || BIRTH.default);
        return { p, other: b[0], otherName: b[1], club: b[2], interest: 20 + Math.floor(Math.random() * 32), status: 'open', acted: -1, promise: false };
    };
    G.diaEnsure = function () {
        const job = this.nationalJob; if (!job) return null;
        const x = this.x26();
        if (!x.dia || x.dia.nat !== job.nat) {
            x.dia = { nat: job.nat, season: this.currentSeason || 1, list: [] };
            for (let i = 0; i < 5; i++) x.dia.list.push(this.diaNewPlayer(job.nat));
        }
        return x.dia;
    };
    // nouvelle saison : ils vieillissent, de nouveaux talents apparaissent
    G.diaSeason = function () {
        const d = this.ext26 && this.ext26.dia; if (!d) return;
        d.list.forEach(o => { o.p.age++; if (o.p.age <= 24 && o.p.ovr < (o.p.pot || 85)) o.p.ovr += Math.random() < 0.6 ? 1 : 0; });
        d.list = d.list.filter(o => !(o.status === 'lost' && o.season0 && o.season0 < (this.currentSeason || 1) - 1) && o.p.age <= 33);
        const open = d.list.filter(o => o.status === 'open').length;
        for (let i = open; i < 4; i++) d.list.push(this.diaNewPlayer(d.nat));
        d.season = this.currentSeason || 1;
    };
    // fenêtre internationale : l'autre fédération se manifeste, la promesse de temps de jeu est vérifiée
    G.diaWindow = function () {
        const d = this.diaEnsure(), job = this.nationalJob; if (!d || !job) return;
        d.list.forEach(o => {
            if (o.status === 'open') {
                o.interest = Math.max(0, o.interest - 3);
                if (o.interest < 40 && Math.random() < 0.22 + (o.p.ovr - 74) * 0.03) {
                    o.status = 'lost'; o.season0 = this.currentSeason || 1;
                    this.pushNews && this.pushNews('press', 'Afrique Foot Mag', tf('{player} choisit {other} : {nation} le laisse filer.', { player: o.p.name, other: t(o.otherName), nation: job.name }));
                }
            } else if (o.status === 'yours' && o.promise && !(job.squad || []).includes(o.p.id)) {
                o.promise = false;
                job.mood = Math.max(0, job.mood - 5);
                this.pushNews && this.pushNews('press', 'Afrique Foot Mag', tf('{player} attendait sa convocation : le sélectionneur n\'a pas tenu parole.', { player: o.p.name }));
            }
        });
    };
    G.diaAct = function (id, kind) {
        const d = this.diaEnsure(), job = this.nationalJob; if (!d || !job) return;
        const o = d.list.find(x => x.p.id === id); if (!o || o.status !== 'open') return;
        const md = this.matchday || 0;
        if (o.acted === md) return this.showNotification(t('Vous lui avez déjà parlé cette journée.'), 'warning');
        const rep = ((this.reputation || 30) - 30) / 10, stars = this.managerStarRating ? this.managerStarRating() : 1;
        let gain = 0;
        if (kind === 'call') gain = 7 + Math.random() * 7 + rep + stars;
        else if (kind === 'promise') { gain = 16 + Math.random() * 8; o.promise = true; }
        else if (kind === 'family') {
            const cost = 25000;
            if ((this.budget || 0) < cost) return this.showNotification(t('Budget insuffisant pour ce déplacement.'), 'error');
            this.budget -= cost; gain = 11 + Math.random() * 8 + stars;
            this.updateHeader && this.updateHeader();
        }
        o.acted = md;
        o.interest = Math.min(100, Math.round(o.interest + gain));
        if (o.interest >= 75) {
            o.status = 'yours';
            if (!(job.squad || []).includes(o.p.id) && (job.squad || []).length < 23) job.squad.push(o.p.id);
            this.logMilestone('{player} choisit {nation} plutôt que {other}.', { player: o.p.name, nation: job.name, other: { k: o.otherName } }, 'good');
            this.pushNews && this.pushNews('press', 'Yao Baba Sport', tf('Coup de maître du sélectionneur : {player}, né en {other}, choisit {nation} !', { player: o.p.name, other: t(o.otherName), nation: job.name }));
            this.showNotification(job.squad.includes(o.p.id) ? tf('{player} choisit {nation} ! Il est convoqué.', { player: o.p.name, nation: job.name })
                : tf('{player} choisit {nation} ! Le groupe est complet : retirez un joueur pour le convoquer.', { player: o.p.name, nation: job.name }), 'success');
        } else this.showNotification(tf('Intérêt de {player} : {n}/100.', { player: String(o.p.name).split(' ').pop(), n: o.interest }), 'info');
        this.saveGame();
        this.openNationalTeam('dia');
    };

    // ── onglets « Mondial » et « Binationaux » de la sélection ──
    const _open = G.openNationalTeam;
    G.openNationalTeam = function (tab) {
        const want = tab || this._ntTab;
        const own = want === 'wc' || want === 'dia';
        _open.call(this, own ? 'squad' : tab);
        const modal = document.getElementById('nt-modal'), job = this.nationalJob;
        if (!modal || !job) return;
        this._ntTab = own ? want : this._ntTab;
        const tabs = modal.querySelector('.ntx-tabs');
        if (tabs) {
            tabs.insertAdjacentHTML('beforeend', `<button type="button" data-t="wc" onclick="app.openNationalTeam('wc')">${t('Mondial')}</button><button type="button" data-t="dia" onclick="app.openNationalTeam('dia')">${t('Binationaux')}</button>`);
            if (own) tabs.querySelectorAll('button').forEach(b => b.classList.toggle('is-on', b.getAttribute('data-t') === want));
        }
        if (!own) return;
        const right = modal.querySelector('.ntx-right');
        while (tabs && tabs.nextSibling) tabs.nextSibling.remove();
        right.insertAdjacentHTML('beforeend', want === 'wc' ? this.wcTabHTML() : this.diaTabHTML());
    };
    G.wcTabHTML = function () {
        const job = this.nationalJob, x = this.x26(), season = this.currentSeason || 1, S = wcSeasonFor(season);
        const q = x.wcq && x.wcq.nat === job.nat && x.wcq.wc === S ? x.wcq : (season % 2 ? this.wcqEnsure() : null);
        const c = x.wc && x.wc.season === season ? x.wc : null;
        let h = '';
        if (c) {
            const tbl = g => g.slice().sort((a, b) => (c.table[b].pts - c.table[a].pts) || ((c.table[b].gf - c.table[b].ga) - (c.table[a].gf - c.table[a].ga))).map((n, i) => `
                <div class="ntx-tr${n === c.me ? ' is-me' : ''}${i < 2 && c.round >= 3 ? ' is-q' : ''}"><i>${i + 1}</i>${this.ntEmblem(n, 18)}<span>${esc(ntName(n))}</span><b>${c.table[n].pts}</b></div>`).join('');
            h += `<div class="ntx-h">${t('Coupe du monde')} ${c.winner ? '· ' + t('Vainqueur') + ' : ' + esc(ntName(c.winner)) : ''}</div>
                <div class="ntx-groups x26-wc">${c.groups.map((g, gi) => `<div class="ntx-g"><div class="ntx-gh">${t('Poule')} ${'ABCDEFGH'[gi]}</div>${tbl(g)}</div>`).join('')}</div>`;
            if (c.ko.length) h += `<div class="ntx-h">${t('Phase finale')}</div><div class="ntx-ko">${c.ko.map((r, ri) => `<div class="ntx-kc"><small>${t(['Huitièmes', 'Quarts', 'Demies', 'Finale'][ri])}</small>${r.map(tie => `<div class="ntx-tie">${tie.map(n => `<span class="${n === c.me ? 'is-me' : ''}">${this.ntEmblem(n, 16)}${esc(ntName(n))}</span>`).join('')}</div>`).join('')}</div>`).join('')}</div>`;
        }
        if (q) {
            const R = this.wcqRank(q);
            h += `<div class="ntx-h">${tf('Éliminatoires · Mondial (fin de saison {s})', { s: q.wc })} <span>${q.done ? (q.qualified ? t('Qualifiés !') : t('Éliminés')) : tf('Journée {n}/4', { n: Math.min(4, q.round + 1) })}</span></div>
                <div class="ntx-g x26-q">${R.map((n, i) => `<div class="ntx-tr${n === q.nat ? ' is-me' : ''}${i === 0 ? ' is-q' : ''}"><i>${i + 1}</i>${this.ntEmblem(n, 18)}<span>${esc(ntName(n))}</span><em>${q.table[n].p} ${t('m.')} · ${q.table[n].gf}-${q.table[n].ga}</em><b>${q.table[n].pts}</b></div>`).join('')}</div>
                <p class="ntx-empty">${t('Le premier de la poule va au Mondial. Les matchs se jouent pendant les fenêtres internationales des saisons impaires.')}</p>`;
        }
        if (!h) h = `<p class="ntx-empty">${tf('Prochaine Coupe du monde : fin de la saison {s}. Les éliminatoires commencent la saison {q}.', { s: S, q: S - 2 })}</p>`;
        return h;
    };
    G.diaTabHTML = function () {
        const d = this.diaEnsure(), md = this.matchday || 0;
        if (!d) return '';
        const order = { open: 0, yours: 1, lost: 2 };
        const rows = d.list.slice().sort((a, b) => (order[a.status] - order[b.status]) || (b.p.ovr - a.p.ovr)).map(o => {
            const done = o.acted === md, st = o.status;
            return `<div class="x26-dia is-${st}">
                <span class="ntx-f">${playerFaceSVG(o.p)}<em>${o.p.ovr}</em></span>
                <div class="x26-dia-t"><b>${esc(o.p.name)}</b><small>${o.p.position} · ${o.p.age} ${t('ans')} · ${t('Né en')} ${esc(t(o.otherName))}</small><small>${esc(t(o.club))}</small>
                    ${st === 'open' ? `<span class="x26-bar"><i style="width:${o.interest}%"></i></span><small>${t('Intérêt pour votre sélection')} : <b>${o.interest}</b>/100</small>` : `<span class="x26-st">${st === 'yours' ? t('A choisi votre sélection') : tf('A choisi {other}', { other: t(o.otherName) })}</span>`}</div>
                ${st === 'open' ? `<div class="x26-acts">
                    <button type="button" ${done ? 'disabled' : ''} onclick="app.diaAct('${o.p.id}','call')">${t("L'appeler")}</button>
                    <button type="button" ${done ? 'disabled' : ''} onclick="app.diaAct('${o.p.id}','promise')">${t('Promettre du temps de jeu')}</button>
                    <button type="button" ${done ? 'disabled' : ''} onclick="app.diaAct('${o.p.id}','family')">${t('Voir sa famille')} <small>25 k</small></button></div>` : ''}
            </div>`;
        }).join('');
        return `<div class="ntx-h">${t('Binationaux')} <span>${t('Un geste par joueur et par journée')}</span></div>
            <p class="ntx-empty" style="text-align:start">${t("Nés en Europe, ils peuvent jouer pour votre pays ou pour leur pays de naissance. Convainquez-les avant que l'autre fédération ne le fasse. Une promesse de temps de jeu se tient : convoquez-le ensuite.")}</p>
            <div class="x26-dias">${rows}</div>`;
    };

    // fin de saison et intersaison : Mondial terminé d'office, binationaux, hommages
    const _enter = G.enterOffseason;
    G.enterOffseason = function () {
        try {
            const c = this.ext26 && this.ext26.wc;
            if (c && c.me && !c.winner && !c.out) { let n = 0; while (!c.winner && !c.out && n++ < 10) this.wcPlay('balanced', true); if (c.out && !c.winner) this.wcFinish(); }
        } catch (e) { console.warn('[Mondial]', e); }
        _enter.call(this);
        try { this.diaSeason(); } catch (e) {}
        try { if (this.ext26 && this.ext26.tributes && this.ext26.tributes.length) setTimeout(() => this.showTributes(), 900); } catch (e) {}
    };

    // ═════════════════════════════════════════════════════════════════════
    // 3. SALLE DES TROPHÉES
    // ═════════════════════════════════════════════════════════════════════
    const _cine = G.trophyCinematic;
    G.trophyCinematic = function (kind, title, club) {
        try { this.x26().trophyCase.unshift({ kind, title, season: this.currentSeason || 1, club: club || this.userClubName }); } catch (e) {}
        return _cine.call(this, kind, title, club);
    };
    // titres gagnés : ceux enregistrés + ceux d'avant cette version (palmarès et chronique)
    G.trophyList = function () {
        const x = this.x26(), out = x.trophyCase.slice(), has = (k, s) => out.some(o => o.kind === k && o.season === s);
        (this.history || []).forEach(h => {
            if (h.userLeagueChampion && h.userLeagueChampion === h.userClubName && !has('league', h.season)) out.push({ kind: 'league', title: (this.globalData[this.userLeagueId] || {}).name || t('Championnat'), season: h.season, club: h.userClubName });
            if (h.cafWinner && h.cafWinner === h.userClubName && !has('caf', h.season)) out.push({ kind: 'caf', title: t('Ligue Elite Africaine'), season: h.season, club: h.userClubName });
        });
        const MAP = { 'Vainqueur de la Coupe nationale.': ['cup', 'Coupe nationale'], 'Supercoupe remportée.': ['supercup', 'Supercoupe'],
            'Vainqueur de la Coupe de la Confédération.': ['conf', 'Coupe de la Confédération'], "{nation} championne d'Afrique avec vous sur le banc !": ['can', "Coupe d'Afrique des Nations"] };
        (this.chronicle || []).forEach(c => { const m = MAP[c.key]; if (m && !has(m[0], c.season)) out.push({ kind: m[0], title: t(m[1]), season: c.season, club: c.club }); });
        return out.sort((a, b) => b.season - a.season);
    };
    G.openTrophyRoom = function () {
        if (!window.Match3D || !Match3D.trophyRoom || document.getElementById('x26-room')) return;
        const items = this.trophyList(), legends = (this.x26().legends || []).slice().reverse();
        const KIND = { league: 'Championnat', cup: 'Coupe nationale', supercup: 'Supercoupe', conf: 'Coupe de la Confédération', caf: 'Ligue Elite Africaine', can: "Coupe d'Afrique des Nations", wc: 'Coupe du monde' };
        const ov = document.createElement('div');
        ov.id = 'x26-room';
        ov.innerHTML = `<div class="x26r-stage"></div>
            <div class="x26r-top"><b>${t('Salle des trophées')}</b><span>${esc(this.userClubName || '')} · ${items.length} ${items.length > 1 ? t('titres') : t('titre')}</span></div>
            <button type="button" class="x26r-close">${t('Fermer')}</button>
            <button type="button" class="x26r-nav is-prev" aria-label="‹">‹</button><button type="button" class="x26r-nav is-next" aria-label="›">›</button>
            <div class="x26r-cap"><small></small><b></b><span></span></div>`;
        document.body.appendChild(ov);
        const cap = ov.querySelector('.x26r-cap');
        const close = () => { try { Match3D.introSkip(); } catch (e) {} ov.remove(); };
        ov.querySelector('.x26r-close').onclick = close;
        ov.querySelector('.is-prev').onclick = () => Match3D.roomGo(-1);
        ov.querySelector('.is-next').onclick = () => Match3D.roomGo(1);
        const onFocus = (i, n, ex) => {
            const it = ex.it || {};
            cap.querySelector('small').textContent = `${i + 1} / ${n}`;
            if (ex.type === 'trophy') { cap.querySelector('b').textContent = it.title || t(KIND[it.kind] || ''); cap.querySelector('span').textContent = `${t(KIND[it.kind] || '')} · ${t('Saison')} ${it.season}${it.club && it.club !== this.userClubName ? ' · ' + it.club : ''}`; }
            else if (ex.type === 'empty') { cap.querySelector('b').textContent = t('Votre premier trophée vous attend'); cap.querySelector('span').textContent = t('Chaque titre remporté sera exposé ici.'); }
            else { cap.querySelector('b').textContent = it.name; cap.querySelector('span').textContent = [ex.type === 'statue' ? t('Statue') : t('Maillot retiré'), tf('{n} saisons au club', { n: it.seasons || '—' }), it.jubile ? t('Jubilé') : ''].filter(Boolean).join(' · '); }
            ov.querySelector('.is-prev').style.visibility = i > 0 ? '' : 'hidden';
            ov.querySelector('.is-next').style.visibility = i < n - 1 ? '' : 'hidden';
        };
        Match3D.trophyRoom(ov.querySelector('.x26r-stage'), { club: this.userClubName, items, legends, onFocus }).then(ok => { if (!ok) { ov.remove(); this.showNotification(t('La 3D n\'est pas disponible sur cet appareil.'), 'warning'); } else if (document.body.contains(ov)) ov.remove(); });
    };
    const _legacy = G.renderLegacy;
    G.renderLegacy = function () {
        _legacy.call(this);
        const c = document.getElementById('legacy-container');
        if (c && !c.querySelector('.x26-roombtn')) (c.querySelector('#leg-pane-career .lg-grid') || c).insertAdjacentHTML('beforeend', `<button type="button" class="x26-roombtn" onclick="app.openTrophyRoom()">${icon('trophy', 'w-5 h-5')}<span><b>${t('Salle des trophées')}</b><small>${t('Vos titres, maillots retirés et statues, en 3D')}</small></span><i>›</i></button>`);
    };

    // ═════════════════════════════════════════════════════════════════════
    // 4. (RETIRÉ) LES SUPPORTERS EN ARGOT — nouchi et autres parlers : « fausse bonne idée, ça passe pas ».
    //    On efface aussi des fils d'actualité les messages déjà publiés par ces comptes.
    // ═════════════════════════════════════════════════════════════════════
    const OLD_SLANG = new Set(['@Gbaka_Supporter', '@Yopougon_225', '@Djo_de_Treichville', '@Ndamli_Jaraaf', '@Dakar_Kop', '@Pikine_Ultra', '@Mboa_Supporter', '@Akwa_Boy', '@Mvog_Ada_Fan', '@Naija_Fan', '@Lagos_Ultra', '@Oga_Supporter', '@Chale_Supporter', '@Accra_Ultra', '@Kumasi_Fan', '@Bana_Mboka', '@Kin_Supporter', '@Lubum_Fan', '@Dima_Supporter', '@Casa_Ultras', '@Rabat_Fan', '@Masry_Fan', '@Cairo_Ultras', '@Alex_Supporter', '@Mzansi_Fan', '@Soweto_Supporter', '@Kasi_Ultra']);
    const purgeSlang = a => { if (Array.isArray(a.newsFeed)) a.newsFeed = a.newsFeed.filter(n => !(n && OLD_SLANG.has(n.who))); };
    const _matchNews = G.pushMatchNews;
    G.pushMatchNews = function (sm, won, draw) { purgeSlang(this); return _matchNews.call(this, sm, won, draw); };
    if (G.loadGame) { const _load = G.loadGame; G.loadGame = function () { const r = _load.apply(this, arguments); try { purgeSlang(this); } catch (e) {} return r; }; }

    // ═════════════════════════════════════════════════════════════════════
    // 5. LE TIFO DES ULTRAS
    // ═════════════════════════════════════════════════════════════════════
    G.isBigHomeMatch = function () {
        const lm = this.liveMatch; if (!lm || !lm.home || !lm.home.isUser) return false;
        const f = lm.fixture || {};
        if (lm.isCAF || f.type === 'CUP' || f.type === 'SUPERCUP' || f.type === 'CONF' || (f.type && String(f.type).startsWith('CAF'))) return true;
        try { return !!this.rivalryWith(lm.away.name); } catch (e) { return false; }
    };
    const TIFOS = [['crest', 'Écusson géant'], ['colors', 'Couleurs du club'], ['message', 'Message'], ['stars', 'Étoiles des titres']];
    G.tifoPickerHTML = function () {
        if (!this.isBigHomeMatch()) return '';
        const x = this.x26(), cur = x.tifo || { style: 'crest', text: '' };
        const text = cur.text || tf('{club} pour toujours', { club: String(this.userClubName || '').split(' ')[0] });
        return `<div class="x26-tifo" id="x26-tifo">
            <div class="x26-tifo-h">${icon('megaphone', 'w-3 h-3')} <b>${t('Tifo des ultras')}</b><span>${t('Déployé au coup d\'envoi et à chaque but')}</span></div>
            <div class="x26-tifo-o">${TIFOS.map(([id, lab]) => `<button type="button" class="${cur.style === id ? 'is-on' : ''}" onclick="app.setTifoStyle('${id}')">${t(lab)}</button>`).join('')}
                <button type="button" class="${cur.style === 'none' ? 'is-on' : ''}" onclick="app.setTifoStyle('none')">${t('Aucun')}</button></div>
            ${cur.style === 'message' ? `<input type="text" maxlength="24" value="${esc(text)}" oninput="app.setTifoText(this.value)" aria-label="${t('Message du tifo')}">` : ''}
        </div>`;
    };
    G.setTifoStyle = function (id) {
        const x = this.x26(); x.tifo = Object.assign({ text: '' }, x.tifo || {}, { style: id });
        const el = document.getElementById('x26-tifo'); if (el) el.outerHTML = this.tifoPickerHTML();
        this.applyMatchTifo(true);
    };
    G.setTifoText = function (v) {
        const x = this.x26(); x.tifo = Object.assign({ style: 'message' }, x.tifo || {}, { text: String(v || '').slice(0, 24) });
        clearTimeout(this._tifoT); this._tifoT = setTimeout(() => this.applyMatchTifo(true), 500);
    };
    // le dernier tifo choisi est aussi déployé dans le stade 3D du Campus
    G.campusTifo = function () {
        const x = this.ext26 && this.ext26.tifo;
        if (!x || !x.style || x.style === 'none') return null;
        return { style: x.style, text: x.text || tf('{club} pour toujours', { club: String(this.userClubName || '').split(' ')[0] }), stars: Math.max(1, this.trophyList().length) };
    };
    G.applyMatchTifo = function (changed) {
        if (!window.Match3D || !Match3D.setTifo) return;
        const lm = this.liveMatch, big = this.isBigHomeMatch(), x = this.x26();
        const st = (x.tifo && x.tifo.style) || 'crest';
        if (!big || st === 'none') { Match3D.setTifo(null); return; }
        Match3D.setTifo({ style: st, text: (x.tifo && x.tifo.text) || tf('{club} pour toujours', { club: String(this.userClubName || '').split(' ')[0] }), stars: Math.max(1, this.trophyList().length) });
        if (lm && !lm._tifoSung && !changed) {
            lm._tifoSung = true;
            const chants = ['On est ensemble, jusqu\'au bout !', 'Allez {club}, allez !', 'Debout pour {club} !', 'Ce soir, on ne lâche rien !'];
            setTimeout(() => { try { this.logCommentary(tf('Les ultras déploient leur tifo et chantent : « {c} »', { c: tf(pick(chants), { club: String(this.userClubName || '').split(' ')[0] }) }), 'text-brand-500 font-bold text-center'); } catch (e) {} }, 1200);
        }
    };

    // ═════════════════════════════════════════════════════════════════════
    // 6. HOMMAGE AUX LÉGENDES
    // ═════════════════════════════════════════════════════════════════════
    G.queueTribute = function (p) {
        const car = p.car || [0, 0, 0, 0], seasons = p.clubSeasons != null ? p.clubSeasons : car[3];
        const legend = seasons >= 4 && (car[0] >= 80 || (p.ovr || 0) >= 72);
        if (!legend) return;
        this.x26().tributes.push({ name: p.name, position: p.position, age: p.age, seasons, apps: car[0], goals: car[1], season: this.currentSeason || 1, num: p.num || 0 });
    };
    G.showTributes = function () {
        const x = this.x26(), T = x.tributes[0]; if (!T || document.getElementById('x26-trib')) return;
        const cap = (this.stadiumOf(this.userClubName) || {}).capacity || 12000;
        const gate = Math.round(cap * 0.92 * 7 / 1000) * 1000;
        const statue = Math.round(150000 * Math.max(0.6, this.leagueTier ? this.leagueTier(this.userLeagueId) : 1) / 1000) * 1000;
        const sel = { jubile: true, shirt: true, statue: false };
        const wrap = document.createElement('div');
        wrap.id = 'x26-trib';
        wrap.className = 'fixed inset-0 z-[9998] flex items-center justify-center bg-black/80 backdrop-blur-sm';
        const draw = () => {
            wrap.innerHTML = `<div class="x26-tb">
                <small>${t('Une légende raccroche')}</small>
                <b class="x26-tb-n">${esc(T.name)}</b>
                <p>${tf('{n} saisons au club · {a} matchs · {g} buts', { n: T.seasons, a: T.apps, g: T.goals })}</p>
                <div class="x26-tb-o">
                    <button type="button" class="${sel.jubile ? 'is-on' : ''}" data-k="jubile"><b>${t('Jubilé')}</b><small>${tf("Match d'adieu à guichets fermés · +{m}", { m: formatMoney(gate) })}</small></button>
                    <button type="button" class="${sel.shirt ? 'is-on' : ''}" data-k="shirt"><b>${t('Retirer son maillot')}</b><small>${t('Encadré dans la salle des trophées')}</small></button>
                    <button type="button" class="${sel.statue ? 'is-on' : ''}" data-k="statue"><b>${t('Ériger une statue')}</b><small>${tf('Dans la salle des trophées · −{m}', { m: formatMoney(statue) })}</small></button>
                </div>
                <div class="x26-tb-f"><button type="button" class="x26-tb-no">${t('Plus tard, rien')}</button><button type="button" class="btn-primary x26-tb-ok">${t("Rendre hommage")}</button></div>
            </div>`;
            wrap.querySelectorAll('.x26-tb-o button').forEach(b => b.onclick = () => { const k = b.getAttribute('data-k'); sel[k] = !sel[k]; draw(); });
            wrap.querySelector('.x26-tb-no').onclick = () => done(false);
            wrap.querySelector('.x26-tb-ok').onclick = () => done(true);
        };
        const done = (ok) => {
            x.tributes.shift();
            if (ok && (sel.jubile || sel.shirt || sel.statue)) {
                if (sel.statue && (this.budget || 0) < statue) { sel.statue = false; this.showNotification(t('Budget insuffisant pour la statue.'), 'warning'); }
                let fans = 0;
                if (sel.jubile) { this.budget += gate; fans += 5; }
                if (sel.shirt) fans += 3;
                if (sel.statue) { this.budget -= statue; fans += 6; this.reputation = Math.min(100, (this.reputation || 30) + 2); }
                this.adjustFans && this.adjustFans(fans);
                x.legends.push({ name: T.name, season: T.season, seasons: T.seasons, apps: T.apps, goals: T.goals, num: T.num || 0, jubile: sel.jubile, shirt: sel.shirt, statue: sel.statue });
                this.logMilestone('Hommage à {player} : {what}.', { player: T.name, what: [sel.jubile ? t('jubilé') : '', sel.shirt ? t('maillot retiré') : '', sel.statue ? t('statue') : ''].filter(Boolean).join(', ') }, 'good');
                this.pushNews && this.pushNews('club', this.userClubName, tf('Merci {player} ! {n} saisons de légende, le club ne l\'oubliera jamais.', { player: T.name, n: T.seasons }));
                this.updateHeader && this.updateHeader();
            }
            wrap.remove();
            this.saveGame();
            if (ok && sel.jubile && this.playJubilee) setTimeout(() => this.playJubilee(T), 500);      // le match d'adieu en 3D
            else if (x.tributes.length) setTimeout(() => this.showTributes(), 400);
        };
        draw();
        document.body.appendChild(wrap);
    };

    // ═════════════════════════════════════════════════════════════════════
    // 7. GRANDS MATCHS : conférence de presse et cinématique de gala
    // Derby (même ville, ou rival historique), bête noire, choc au sommet, demi-finale,
    // finale, soirée CAF. La veille : la presse. Avant le coup d'envoi : le gala.
    // ═════════════════════════════════════════════════════════════════════
    const CITIES = {
        Abidjan: ['Abidjan', 'Cocody', 'Yopougon', 'Treichville', 'Plateau', 'Abobo', 'Marcory', 'Koumassi'],
        Dakar: ['Dakar', 'Rufisque', 'Pikine', 'Guédiawaye', 'Gorée', 'Ngor', 'Yoff'],
        Conakry: ['Conakry', 'Matoto', 'Ratoma', 'Dixinn'], Bamako: ['Bamako', 'Badalabougou'],
        Accra: ['Accra', 'Tema', 'Ashaiman', 'Kasoa'], 'Dar es Salaam': ['Dar', 'Kariakoo'],
        'Le Caire': ['Cairo', 'Giza', 'Helwan'], Johannesburg: ['Soweto', 'Joburg', 'Tembisa'],
        Casablanca: ['Casablanca', 'Mohammedia'], Tunis: ['Tunis', 'Carthage'], Khartoum: ['Khartoum', 'Omdurman'], 'Le Cap': ['Cape', 'Khayelitsha']
    };
    const cityOf = n => { const w = String(n || '').split(' ')[0]; return Object.keys(CITIES).find(c => CITIES[c].includes(w)) || null; };
    G.bigMatchInfo = function (pm) {
        pm = pm || this._pendingMatch;
        if (!pm || !pm.home || !pm.away) return null;
        const f = pm.fixture || {}, meHome = !!pm.home.isUser, opp = meHome ? pm.away : pm.home, me = meHome ? pm.home : pm.away;
        const caf = !!(pm.isCAF || (f.type && String(f.type).startsWith('CAF')));
        let kind = null, label = '';
        if (f.type === 'CAF_FINAL' || f.type === 'SUPERCUP' || (f.type === 'CUP' && f.cupRound === 'finale') || (f.type === 'CONF' && f.confRound === 'cfinale')) { kind = 'final'; label = f.type === 'SUPERCUP' ? t('Supercoupe') : t('Finale'); }
        else if (f.type === 'CAF_SEMI' || (f.type === 'CUP' && f.cupRound === 'demi') || (f.type === 'CONF' && f.confRound === 'cdemi')) { kind = 'semi'; label = t('Demi-finale'); }
        else if (caf) { kind = 'caf'; label = t('Soirée continentale'); }
        else {
            const c1 = cityOf(me.name), c2 = cityOf(opp.name);
            let riv = null; try { riv = this.rivalryWith(opp.name); } catch (e) {}
            if (c1 && c1 === c2) { kind = 'derby'; label = /^Le /.test(c1) ? tf('Derby du {city}', { city: c1.slice(3) }) : /^[AEIOUYÉÈ]/i.test(c1) ? tf("Derby d'{city}", { city: c1 }) : tf('Derby de {city}', { city: c1 }); }
            else if (riv && riv.kind === 'derby') { kind = 'derby'; label = t('Derby'); }
            else if (riv && riv.kind === 'bogey') { kind = 'bogey'; label = t('Bête noire'); }
            else {
                try {
                    const st = (this.globalData[this.userLeagueId] || {}).standings || [];
                    const R = st.slice().sort((a, b) => (b.points - a.points) || ((b.gf - b.ga) - (a.gf - a.ga)));
                    const r1 = R.findIndex(c => c.name === me.name) + 1, r2 = R.findIndex(c => c.name === opp.name) + 1;
                    if ((this.matchday || 0) >= 8 && r1 && r2 && r1 <= 3 && r2 <= 3) { kind = 'top'; label = t('Choc au sommet'); }
                } catch (e) {}
            }
        }
        if (!kind) return null;
        const sub = f.type === 'CUP' ? t('Coupe nationale') : f.type === 'CONF' ? t('Coupe de la Confédération') : f.type === 'SUPERCUP' ? t('Supercoupe')
            : caf ? t('Ligue Elite Africaine') : ((this.globalData[this.userLeagueId] || {}).name || '');
        return { kind, label, sub, home: pm.home.name, away: pm.away.name, opp: opp.name, me: me.name, meHome, h2h: this.headToHead(opp.name),
            key: (this.currentSeason || 1) + ':' + (this.matchday || 0) + ':' + opp.name };
    };
    const bigCineOn = () => { try { return localStorage.getItem('AECM_BIGCINE') !== '0'; } catch (e) { return true; } };
    const QUESTIONS = {
        derby: 'Coach, toute la ville ne parle que de ce derby. Que dites-vous à {opp} ?',
        bogey: '{opp} vous bat souvent. Comment briser la malédiction ?',
        top: 'Choc au sommet contre {opp}. Le titre se joue-t-il demain ?',
        semi: 'À une marche de la finale. {opp} vous fait-il peur ?',
        final: 'Une finale face à {opp}. Comment abordez-vous ce match ?',
        caf: 'Le continent vous regarde face à {opp}. Votre message ?'
    };
    const ANSWERS = [
        ['calm', 'Respect', 'Respect pour {opp}. Mais demain, on joue pour gagner.', 'Le groupe reste concentré'],
        ['fire', 'Provoquer', "Ils vont souffrir. Chez nous comme ailleurs, c'est nous qui commandons.", "Le vestiaire s'enflamme, l'adversaire aussi"],
        ['ref', "Mettre la pression sur l'arbitre", "J'attends un arbitrage à la hauteur de l'enjeu. Rien de plus.", 'Les supporters apprécient, la ligue un peu moins']
    ];
    G.pressStance = function (kind, info) {
        this._pressStance = { kind, opp: info.opp, key: info.key };
        const dm = kind === 'fire' ? 5 : kind === 'calm' ? 2 : 1;
        (this.userSquad || []).forEach(p => { p.morale = Math.max(0, Math.min(100, (p.morale ?? 70) + dm)); });
        if (kind === 'fire') this.adjustFans && this.adjustFans(2);
        if (kind === 'ref') this.adjustFans && this.adjustFans(1);
        if (kind === 'calm') this.adjustBoard && this.adjustBoard(1);
        const a = ANSWERS.find(x => x[0] === kind);
        this.pushNews && this.pushNews('press', 'Yao Baba Sport', tf('Conférence de presse : « {q} »', { q: tf(a[2], { opp: info.opp }) }));
    };
    // les mots se paient (ou se savourent) après le match
    const _h2h = G.recordHeadToHead;
    G.recordHeadToHead = function (oppName, userWon, userDraw, gf, ga) {
        const st = this._pressStance;
        if (st && st.opp === oppName) {
            this._pressStance = null;
            try {
                if (st.kind === 'fire') {
                    if (userWon) { this.adjustFans && this.adjustFans(4); this.pushNews && this.pushNews('fans', tf('Ultras de {club}', { club: String(this.userClubName).split(' ')[0] }), t('Le coach avait promis, il a tenu parole !'), { mood: 'up' }); }
                    else if (!userDraw) {
                        this.adjustFans && this.adjustFans(-5); this.adjustBoard && this.adjustBoard(-2);
                        (this.userSquad || []).forEach(p => { p.morale = Math.max(0, (p.morale ?? 70) - 3); });
                        this.pushNews && this.pushNews('press', 'Afrique Foot Mag', tf('Les mots du coach se retournent contre lui : défaite face à {opp}.', { opp: oppName }), { mood: 'down' });
                    }
                } else if (st.kind === 'ref' && !userWon && !userDraw) {
                    const fine = 50000; this.budget -= fine; this.updateHeader && this.updateHeader();
                    this.pushNews && this.pushNews('press', 'Afrique Foot Mag', tf("Propos sur l'arbitrage : la ligue inflige une amende de {m} au club.", { m: formatMoney(fine) }), { mood: 'down' });
                }
            } catch (e) {}
        }
        return _h2h.call(this, oppName, userWon, userDraw, gf, ga);
    };
    const crestOf = n => { try { return clubCrestSVG(n); } catch (e) { return ''; } };
    const overlay = (cls, html, neverKey) => {
        const ov = document.createElement('div');
        ov.id = 'sm-intro'; ov.className = cls;
        ov.innerHTML = '<div class="smi-stage"></div><div class="smi-flash"></div><div class="smi-bar is-top"></div><div class="smi-bar is-bot"></div>' + (window.smiLoadHTML ? smiLoadHTML() : '<div class="smi-load"><i></i></div>') + html
            + `<button type="button" class="smi-skip">${t('Passer')} <span>›</span></button><button type="button" class="smi-never">${t('Ne plus afficher')}</button>`;
        document.body.appendChild(ov);
        document.documentElement.classList.add('sm-intro-on');
        const ctl = { ov, canTap: false, close: () => { ov.classList.add('is-out'); document.documentElement.classList.remove('sm-intro-on'); setTimeout(() => ov.remove(), 600); },
            flash: () => { ov.classList.remove('is-flash'); void ov.offsetWidth; ov.classList.add('is-flash'); } };
        ov.querySelector('.smi-skip').onclick = e => { e.stopPropagation(); Match3D.introSkip(); };
        ov.querySelector('.smi-never').onclick = e => { e.stopPropagation(); try { localStorage.setItem(neverKey || 'AECM_BIGCINE', '0'); } catch (err) {} Match3D.introSkip(); };
        ov.addEventListener('click', () => { if (ctl.canTap) Match3D.introSkip(); });
        return ctl;
    };
    // Scène de presse 3D générique : conférence du coach (mode 'coach') ou interview d'un joueur
    // (mode 'player'). o = { mode, player, tag, sub, outlet, question, answers: [{ label, quote, hint, gesture }], onAnswer(i), done() }
    G.play3DPress = function (o) {
        const done = () => { if (o._sent) return; o._sent = true; try { o.done && o.done(); } catch (e) {} };
        if (!window.Match3D || !Match3D.pressRoom || document.getElementById('sm-intro')) return false;
        const key = o.neverKey || 'AECM_PRESS3D';
        try { if (localStorage.getItem(key) === '0') return false; } catch (e) {}
        const ctl = overlay('is-press', `
            <div class="x26p-tag"><b>${esc(o.tag)}</b><span>${esc(o.sub || '')}</span></div>
            <div class="x26p-q"><small>${esc(o.outlet || 'Yao Baba Sport')}</small><p>« ${esc(o.question)} »</p>
                ${o.prompt ? `<em class="x26p-pr">${esc(o.prompt)}</em>` : ''}
                <div class="x26p-a">${o.answers.map((a, i) => `<button type="button" data-i="${i}"><b>${esc(a.label)}</b>${a.quote ? `<span>« ${esc(a.quote)} »</span>` : ''}${a.hint ? `<small>${esc(a.hint)}</small>` : ''}</button>`).join('')}</div></div>
            <div class="x26p-quote"><span class="smi-crest">${crestOf(this.userClubName)}</span><p></p></div>
            <div class="smi-tap">${t('Touchez pour continuer')}</div>`, key);
        const ov = ctl.ov;
        let answered = false;
        ov.querySelectorAll('.x26p-a button').forEach(b => b.onclick = e => {
            e.stopPropagation(); if (answered) return; answered = true;
            const i = +b.getAttribute('data-i'), a = o.answers[i];
            ov.querySelector('.x26p-quote p').textContent = '« ' + (a.quote || a.label) + ' »';
            ov.classList.remove('cap-q'); ov.classList.add('cap-quote');
            try { o.onAnswer && o.onAnswer(i); } catch (err) { console.warn('[presse]', err); }
            Match3D.pressAnswer(a.gesture || 'calm');
        });
        // passer sans répondre : on garde la première réponse, la plus neutre n'existe pas toujours
        const skipAnswer = () => { if (!answered && o.answers.length) { answered = true; try { o.onAnswer && o.onAnswer(o.answers.length - 1); } catch (err) {} } };
        const onCue = (n) => {
            if (n === 'start') ov.classList.add('is-run');
            else if (n === 'question') ov.classList.add('cap-q');
            else if (n === 'flash') ctl.flash();
            else if (n === 'tap') { ctl.canTap = true; ov.classList.add('cap-tap'); }
            else if (n === 'end') { skipAnswer(); ctl.close(); }
        };
        // la suite seulement une fois l'état 3D du jeu rendu (la promesse se résout après)
        Match3D.pressRoom(ov.querySelector('.smi-stage'), { club: this.userClubName, mode: o.mode || 'coach', player: o.player || null, onCue })
            .then(ok => { if (!ok) { ctl.close(); o.fail ? o.fail() : done(); } else done(); }).catch(() => { ctl.close(); o.fail ? o.fail() : done(); });
        return true;
    };
    G.playPress = function (info, next) {
        const ok = this.play3DPress({
            tag: t('Conférence de presse'), sub: info.label + ' · ' + info.opp, outlet: 'Yao Baba Sport',
            question: tf(QUESTIONS[info.kind] || QUESTIONS.derby, { opp: info.opp }),
            answers: ANSWERS.map(a => ({ label: t(a[1]), quote: tf(a[2], { opp: info.opp }), hint: t(a[3]), gesture: a[0] })),
            onAnswer: i => this.pressStance(ANSWERS[i][0], info), done: next, neverKey: 'AECM_BIGCINE'
        });
        if (!ok) next();
    };
    // ── après chaque match : la conférence de presse ou l'interview passent en 3D ──
    const _pressConf = G.openPressConference;
    const pressOff = () => { try { return localStorage.getItem('AECM_PRESS3D') === '0'; } catch (e) { return false; } };
    G.openPressConference = function (ctx) {
        if (pressOff()) return;                                     // « Ne plus afficher » : l'ancienne fenêtre revenait à la place
        _pressConf.call(this, ctx);
        const m = document.getElementById('press-modal'), topic = this._pressTopic;
        if (!m || !topic) return;
        m.style.display = 'none';
        const ok = this.play3DPress({
            tag: t('Conférence de presse'), sub: tf("Après le match contre {opp}", { opp: ctx.oppName || '' }), outlet: 'Yao Baba Sport',
            question: String(topic.q(ctx)).replace(/<[^>]+>/g, ''),
            answers: topic.answers.map(a => ({ label: t(a.label), quote: t(a.echo), gesture: a.tone })),
            onAnswer: i => this.answerPress(i),
            done: () => { const mm = document.getElementById('press-modal'); if (mm) mm.remove(); },
            fail: () => { const mm = document.getElementById('press-modal'); if (mm) mm.style.display = ''; }
        });
        if (!ok) m.style.display = '';
    };
    const _interview = G.triggerPlayerInterview;
    G.triggerPlayerInterview = function () {
        if (pressOff()) return;
        _interview.call(this);
        const m = document.getElementById('interview-modal'), iv = this._interview;
        const p = iv && (this.userSquad || []).find(x => x.id === iv.playerId);
        if (!m || !iv || !p) return;
        m.style.display = 'none';
        const GEST = { defend: 'happy', praise: 'happy', collective: 'nod', distance: 'annoyed', silence: 'neutral', neutral: 'neutral' };
        const replies = interviewRepliesFor(iv.kind);
        const tag = iv.kind === 'happy' ? t('Interview — satisfait') : iv.kind === 'general' ? t('Interview — presse') : t('Interview — tensions');
        const ok = this.play3DPress({
            mode: 'player', player: { name: p.name, position: p.position },
            tag, sub: p.name + ' · ' + p.position, outlet: p.name, question: iv.quote, prompt: t('Une réaction ?'),
            answers: replies.map(r => ({ label: t(r.label), quote: r.echo(p), gesture: GEST[r.id] || 'neutral' })),
            onAnswer: i => this.answerInterview(replies[i].id),
            done: () => { const mm = document.getElementById('interview-modal'); if (mm) mm.remove(); },
            fail: () => { const mm = document.getElementById('interview-modal'); if (mm) mm.style.display = ''; }
        });
        if (!ok) m.style.display = '';
    };
    G.playGala = function (info, next) {
        if (!window.Match3D || !Match3D.gala || document.getElementById('sm-intro')) return next();
        let st = { name: '', capacity: 15000 }; try { st = this.stadiumOf(info.home) || st; } catch (e) {}
        const x = this.x26(), pref = x.tifo || {};
        const tifo = !info.meHome ? { style: 'colors' } : pref.style === 'none' ? null
            : { style: pref.style || 'crest', text: pref.text || tf('{club} pour toujours', { club: String(this.userClubName || '').split(' ')[0] }), stars: Math.max(1, this.trophyList().length) };
        const dm = n => { try { const d = this.dangerMan(n); return d && d.p ? d.p.name : ''; } catch (e) { return ''; } };
        const h = info.h2h, h2h = h ? tf('{w} V · {d} N · {l} D en {n} matchs', { w: h.w, d: h.d, l: h.l, n: h.w + h.d + h.l }) : t('Première confrontation');
        const ctl = overlay('is-gala', `
            <div class="smi-cap smi-stadium"><small>${esc(info.sub)}</small><b>${esc(st.name || '')}</b><span>${st.capacity ? Number(st.capacity).toLocaleString('fr-FR') + ' ' + t('places') : ''}</span></div>
            <div class="smi-cap x26g-team is-h"><span class="smi-crest">${crestOf(info.home)}</span><div><b>${esc(info.home)}</b><small>${t('Homme clé')} : ${esc(dm(info.home))}</small></div></div>
            <div class="smi-cap x26g-team is-a"><div><b>${esc(info.away)}</b><small>${t('Homme clé')} : ${esc(dm(info.away))}</small></div><span class="smi-crest">${crestOf(info.away)}</span></div>
            <div class="smi-cap smt-title x26g-title"><small>${esc(info.sub)}</small><b>${esc(info.label)}</b><i></i>
                <div class="x26g-vs"><span class="smi-crest">${crestOf(info.home)}</span><em>VS</em><span class="smi-crest">${crestOf(info.away)}</span></div><span>${esc(h2h)}</span></div>
            <div class="smi-tap">${t("Touchez pour le coup d'envoi")}</div>`);
        const ov = ctl.ov;
        let sent = false;
        const go = () => { if (sent) return; sent = true; next(); };
        try { if (typeof SFX !== 'undefined') { SFX.resume(); SFX.startCrowd(); SFX.bigNight(true); SFX.crowdIntensity(0.8); SFX.startDrums(); } } catch (e) {}
        const onCue = (n) => {
            if (n === 'start') ov.classList.add('is-run');
            else if (n === 'stadium') ov.classList.add('cap-stadium');
            else if (n === 'home') { ov.classList.remove('cap-stadium'); ov.classList.add('cap-home'); }
            else if (n === 'away') { ov.classList.remove('cap-home'); ov.classList.add('cap-away'); }
            else if (n === 'title') { ov.classList.remove('cap-away'); ov.classList.add('cap-title'); ctl.flash(); try { SFX.chant(); } catch (e) {} }
            else if (n === 'tap') { ctl.canTap = true; ov.classList.add('cap-tap'); }
            else if (n === 'end') { ctl.close(); try { SFX.stopDrums(); } catch (e) {} }
        };
        Match3D.gala(ov.querySelector('.smi-stage'), { home: info.home, away: info.away, stadium: st.name, capacity: st.capacity, weather: 'night', tifo, onCue })
            .then(ok => { if (!ok) ctl.close(); go(); }).catch(() => { ctl.close(); go(); });      // le match démarre une fois l'état 3D rendu
    };
    const _report = G.showPreMatchReport;
    G.showPreMatchReport = function (opp, onClose) {
        const info = bigCineOn() ? this.bigMatchInfo() : null;
        if (info && this._pressDone !== info.key) { this._pressDone = info.key; return this.playPress(info, () => _report.call(this, opp, onClose)); }
        return _report.call(this, opp, onClose);
    };
    const _run = G.runLiveMatch;
    G.runLiveMatch = function (home, away, otherMatches, isCAF, fixture) {
        const args = arguments;
        const info = bigCineOn() ? this.bigMatchInfo({ home, away, isCAF, fixture }) : null;
        if (info && this._galaDone !== info.key) { this._galaDone = info.key; return this.playGala(info, () => _run.apply(this, args)); }
        return _run.apply(this, args);
    };

    // ── styles (charte : orange #f97316, fonds ui-900/800/700, sans bordure) ──
    const css = `
.x26-dias{display:flex;flex-direction:column;gap:8px}
.x26-dia{display:grid;grid-template-columns:auto 1fr;gap:6px 12px;align-items:center;padding:10px 12px;border-radius:12px;background:#111827}
.x26-dia.is-yours{background:rgba(249,115,22,.12)}.x26-dia.is-lost{opacity:.5}
.x26-dia .ntx-f{width:46px;height:46px}
.x26-dia-t{display:flex;flex-direction:column;gap:2px;min-width:0}
.x26-dia-t b{font-family:Teko,sans-serif;font-size:20px;line-height:1;text-transform:uppercase;color:#fff}
.x26-dia-t small{font-size:11px;color:#cbd5e1}
.x26-bar{display:block;height:5px;border-radius:3px;background:#1f2937;overflow:hidden;margin-top:4px}.x26-bar i{display:block;height:100%;background:#f97316}
.x26-st{font-size:11px;font-weight:800;color:#f97316;text-transform:uppercase;letter-spacing:.06em}
.x26-acts{grid-column:1/-1;display:flex;gap:6px;flex-wrap:wrap}
.x26-acts button{flex:1 1 30%;padding:8px 6px;border:0;border-radius:9px;background:#1f2937;color:#fff;font:700 11px Inter,sans-serif}
.x26-acts button small{color:#fb923c;margin-inline-start:4px}.x26-acts button:disabled{opacity:.4}
.x26-wc.ntx-groups{grid-template-columns:repeat(4,minmax(0,1fr))}
.x26-q{margin-top:6px}.x26-q .ntx-tr em{font-style:normal;font-size:10px;color:#cbd5e1;margin-inline-start:auto;margin-inline-end:8px}
.x26-roombtn{display:flex;align-items:center;gap:12px;width:100%;margin-bottom:12px;padding:12px 14px;border:0;border-radius:14px;background:linear-gradient(135deg,#1f2937,#111827);color:#fff;text-align:start}
.x26-roombtn>svg{color:#f97316}.x26-roombtn span{display:flex;flex-direction:column;flex:1}.x26-roombtn b{font-family:Teko,sans-serif;font-size:22px;line-height:1;text-transform:uppercase}
.x26-roombtn small{font-size:11px;color:#cbd5e1}.x26-roombtn i{font-style:normal;color:#f97316;font-size:22px}
#x26-room{position:fixed;inset:0;z-index:2147482000;background:#0a0e17;color:#fff}
#x26-room .x26r-stage{position:absolute;inset:0}
#x26-room .x26r-top{position:absolute;top:14px;left:18px;display:flex;flex-direction:column;pointer-events:none}
#x26-room .x26r-top b{font-family:Teko,sans-serif;font-size:30px;line-height:1;text-transform:uppercase;letter-spacing:.02em}
#x26-room .x26r-top span{font-size:12px;color:#cbd5e1}
#x26-room .x26r-close{position:absolute;top:14px;right:16px;padding:8px 16px;border:0;border-radius:999px;background:rgba(17,24,39,.8);color:#fff;font:800 11px Inter,sans-serif;text-transform:uppercase;letter-spacing:.08em}
#x26-room .x26r-nav{position:absolute;top:50%;width:48px;height:48px;margin-top:-24px;border:0;border-radius:50%;background:rgba(17,24,39,.75);color:#f97316;font:700 30px/1 Teko,sans-serif}
#x26-room .is-prev{left:14px}#x26-room .is-next{right:14px}
#x26-room .x26r-cap{position:absolute;left:50%;bottom:20px;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;text-align:center;padding:10px 22px;border-radius:14px;background:rgba(10,14,23,.78);pointer-events:none;max-width:86vw}
#x26-room .x26r-cap small{font-size:10px;font-weight:800;color:#fb923c;letter-spacing:.2em}
#x26-room .x26r-cap b{font-family:Teko,sans-serif;font-size:26px;line-height:1.05;text-transform:uppercase}
#x26-room .x26r-cap span{font-size:12px;color:#cbd5e1}
.x26-tifo{margin-top:10px;padding:10px 12px;border-radius:12px;background:#111827;text-align:start}
.x26-tifo-h{display:flex;align-items:center;gap:6px;flex-wrap:wrap;color:#f97316}.x26-tifo-h b{color:#fff;font-size:12px}.x26-tifo-h span{font-size:10px;color:#cbd5e1}
.x26-tifo-o{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.x26-tifo-o button{padding:6px 10px;border:0;border-radius:999px;background:#1f2937;color:#cbd5e1;font:700 11px Inter,sans-serif}
.x26-tifo-o button.is-on{background:#f97316;color:#fff}
.x26-tifo input{width:100%;margin-top:8px;padding:8px 10px;border:0;border-radius:9px;background:#1f2937;color:#fff;font:700 13px Inter,sans-serif;text-transform:uppercase}
.x26-tb{width:min(92vw,440px);padding:20px;border-radius:18px;background:#111827;color:#fff;text-align:center}
.x26-tb>small{font-size:10px;font-weight:800;letter-spacing:.24em;text-transform:uppercase;color:#fb923c}
.x26-tb-n{display:block;font-family:Teko,sans-serif;font-size:38px;line-height:1;text-transform:uppercase;margin-top:4px}
.x26-tb>p{font-size:12px;color:#cbd5e1;margin-top:4px}
.x26-tb-o{display:flex;flex-direction:column;gap:8px;margin-top:14px}
.x26-tb-o button{display:flex;flex-direction:column;align-items:flex-start;padding:10px 12px;border:0;border-radius:12px;background:#1f2937;color:#fff;text-align:start}
.x26-tb-o button.is-on{background:rgba(249,115,22,.18);box-shadow:inset 4px 0 0 #f97316}
.x26-tb-o button b{font-size:13px}.x26-tb-o button small{font-size:11px;color:#cbd5e1}
.x26-tb-f{display:flex;gap:8px;margin-top:14px}.x26-tb-f button{flex:1;padding:11px;border:0;border-radius:11px;font:800 12px Inter,sans-serif}
.x26-tb-no{background:#1f2937;color:#cbd5e1}
@media (max-width:760px){.x26-wc.ntx-groups{grid-template-columns:repeat(2,minmax(0,1fr))}}
#sm-intro .x26p-tag{position:absolute;top:calc(9vh + 12px);left:18px;z-index:5;display:flex;flex-direction:column;opacity:0;transition:opacity .5s}
#sm-intro.is-run .x26p-tag{opacity:1}
#sm-intro .x26p-tag b{font-family:Teko,sans-serif;font-size:24px;line-height:1;text-transform:uppercase;color:#f97316}
#sm-intro .x26p-tag span{font-size:11px;font-weight:700;color:#cbd5e1;letter-spacing:.06em;text-transform:uppercase}
#sm-intro .x26p-q{position:absolute;left:50%;bottom:calc(9vh + 12px);transform:translate(-50%,16px);width:min(92vw,760px);z-index:6;opacity:0;pointer-events:none;transition:opacity .45s,transform .5s;padding:14px 16px;border-radius:16px;background:rgba(10,14,23,.86)}
#sm-intro.cap-q .x26p-q{opacity:1;transform:translate(-50%,0);pointer-events:auto}
#sm-intro .x26p-q>small{font-size:10px;font-weight:800;letter-spacing:.2em;text-transform:uppercase;color:#fb923c}
#sm-intro .x26p-q>p{font-size:15px;font-weight:700;margin:4px 0 10px;color:#fff}
#sm-intro .x26p-a{display:flex;gap:8px;flex-wrap:wrap}
#sm-intro .x26p-a button{flex:1 1 200px;display:flex;flex-direction:column;align-items:flex-start;gap:3px;padding:10px 12px;border:0;border-radius:12px;background:#1f2937;color:#fff;text-align:start}
#sm-intro .x26p-a button b{font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:#f97316}
#sm-intro .x26p-a button span{font-size:12px;color:#fff}
#sm-intro .x26p-a button small{font-size:10px;color:#cbd5e1}
#sm-intro .x26p-quote{position:absolute;left:50%;bottom:calc(9vh + 18px);transform:translate(-50%,16px);z-index:5;display:flex;align-items:center;gap:12px;width:min(90vw,680px);padding:12px 16px;border-radius:14px;background:rgba(10,14,23,.82);opacity:0;transition:opacity .45s,transform .5s;pointer-events:none}
#sm-intro.cap-quote .x26p-quote{opacity:1;transform:translate(-50%,0)}
#sm-intro .x26p-quote .smi-crest{width:34px;height:38px;flex:none}
#sm-intro .x26p-quote p{font-family:Teko,sans-serif;font-size:clamp(20px,4vh,30px);line-height:1.05;color:#fff}
#sm-intro.is-press .smi-flash{background:#ffffff}
#sm-intro .x26g-team{bottom:calc(9vh + 20px);display:flex;align-items:center;gap:10px;padding:8px 14px;border-radius:12px;background:rgba(10,14,23,.72)}
#sm-intro .x26g-team.is-h{left:5vw;transform:translateX(-20px)}
#sm-intro .x26g-team.is-a{right:5vw;transform:translateX(20px);text-align:end}
#sm-intro .x26g-team b{display:block;font-family:Teko,sans-serif;font-size:clamp(22px,4.6vh,34px);line-height:1;text-transform:uppercase}
#sm-intro .x26g-team small{font-size:11px;color:#cbd5e1}
#sm-intro.cap-home .x26g-team.is-h,#sm-intro.cap-away .x26g-team.is-a{opacity:1;transform:none}
#sm-intro .x26g-vs{display:flex;align-items:center;gap:16px;margin:4px 0}
#sm-intro .x26g-vs .smi-crest{width:52px;height:58px}
#sm-intro .x26p-pr{display:block;font-style:normal;font-size:10px;font-weight:800;letter-spacing:.16em;text-transform:uppercase;color:#cbd5e1;margin:-4px 0 8px}
#sm-intro.is-gala .smi-stadium,#sm-intro.is-trophy .smi-stadium{flex-direction:column;align-items:flex-start;gap:2px;padding:10px 16px;border-radius:12px;background:rgba(10,14,23,.66)}
#sm-intro .x26g-title{padding:14px 26px 12px;border-radius:18px;background:radial-gradient(ellipse at center,rgba(10,14,23,.82) 0%,rgba(10,14,23,.6) 70%,rgba(10,14,23,0) 100%)}
#sm-intro .x26g-title b{font-size:clamp(40px,11vh,92px)}
#sm-intro .x26g-vs em{font-style:normal;font-family:Teko,sans-serif;font-size:26px;color:#f97316}
`;
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
})();
