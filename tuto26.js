// AECM 26 — tutoriel : un match amical guidé avant la toute première journée (chargé en dernier).
// Nouvelle carrière seulement. Le parcours d'accueil se termine sur l'écran Tactique : l'adjoint règle
// un 4-3-3 offensif en jeu direct, en expliquant chaque choix. Puis l'amical se joue en vrai (3D, entrée
// des joueurs) contre le club le plus faible de la ligue. Il ne compte pour rien : la partie est
// photographiée avant le coup d'envoi et remise telle quelle après (seule la tactique apprise reste).
// La victoire est garantie (app.js, executeShot → _friendly26.rig). Il dure 30 minutes de jeu. Puis l'effectif et le onze sont présentés, et la fenêtre officielle
// « Noter le jeu » de Google peut s'ouvrir (review26.js).
(function () {
    'use strict';
    if (typeof GameManager === 'undefined') return;
    const G = GameManager.prototype;
    const KEY = 'AECM_FRIENDLY26';
    const T = s => (typeof window.t === 'function' ? window.t(s) : s);
    const TF = (s, o) => { let r = T(s); Object.keys(o || {}).forEach(k => { r = r.split('{' + k + '}').join(o[k]); }); return r; };
    const esc = s => String(s == null ? '' : s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
    const done = () => { try { return localStorage.getItem(KEY) === '1'; } catch (e) { return true; } };
    const markDone = () => { try { localStorage.setItem(KEY, '1'); } catch (e) {} };

    // ── nouvelle carrière : le parcours d'accueil annonce l'amical au lieu du match officiel ──
    const _start = G.startGame;
    G.startGame = function () { this._newCareer26 = !done(); return _start.apply(this, arguments); };
    const _steps = G.tutorialSteps;
    G.tutorialSteps = function () {
        const s = _steps.apply(this, arguments);
        if (!this._newCareer26 || !s.length) return s;
        // 26 déc. 2026 : 8 fenêtres séparaient la signature du premier ballon. Une seule avant la tactique ;
        // l'effectif, le onze et « Jouez votre premier match » viennent après l'amical (startAfterTuto26).
        return [Object.assign({}, s[0], { title: T('Un match amical pour commencer'),
            text: T("Avant le championnat, un match amical qui ne compte pas. On règle votre tactique ensemble, puis votre équipe l'applique sur le terrain.") })];
    };

    // ── étapes de la tactique, sur le moteur du tutoriel existant ──
    const open = id => { const d = document.getElementById(id); if (d) d.open = true; };
    function friendlySteps(a) {
        return [
            { view: 'tactics', sel: '#formation-picker', title: T('Formation : 4-3-3'),
              text: T('Trois attaquants pour presser haut et frapper souvent. Votre adjoint vient de la régler.'),
              apply: () => { a.setTacticPane('orders'); open('acc-o-formation'); a.setTactic('formation', '4-3-3'); } },
            { view: 'tactics', sel: '#tac-board', title: T('Mentalité : offensive'),
              text: T("Votre équipe monte et attaque davantage. Contre un adversaire plus faible, c'est le bon choix."),
              apply: () => { a.setTacticPane('orders'); open('acc-o-play'); a._tacCat = 'mentality'; a.setTactic('mentality', 'offensive'); } },
            { view: 'tactics', sel: '#tac-board', title: T('Style : jeu direct'),
              text: T('Le ballon va vite vers l\'avant : vos attaquants auront des occasions.'),
              apply: () => { a.setTacticPane('orders'); open('acc-o-play'); a._tacCat = 'style'; a.setTactic('style', 'direct'); } }
            // « pas de joystick » est dit dans le match, au moment où on le constate (conseil de la 2e minute)
        ];
    }
    const _show = G.showTutorialStep;
    G.showTutorialStep = function () {
        const step = this._tutoSteps && this._tutoSteps[this._tutoIndex];
        if (step && step.apply) {
            if (step.view) this.switchView(step.view);
            try { step.apply(); } catch (e) { console.warn('[amical]', e); }
        }
        return _show.apply(this, arguments);
    };
    const _skip = G.skipTutorial;
    G.skipTutorial = function () {
        if (this._tutoKind === 'friendly') {
            const finished = this._tutoIndex >= (this._tutoSteps || []).length;
            const layer = document.getElementById('tuto-layer');
            if (layer) { layer.classList.add('hidden'); layer.classList.remove('on'); }
            if (this._tutoResize) { window.removeEventListener('resize', this._tutoResize); this._tutoResize = null; }
            this._tutoKind = null;
            if (finished) return this.startFriendly26();
            markDone(); this.switchView('dashboard'); return;
        }
        const after = this._tutoKind === 'after26';
        const main = this._tutoKind !== 'shop' && !after;
        const r = _skip.apply(this, arguments);
        if (main && this._newCareer26 && !done()) { this._newCareer26 = false; setTimeout(() => this.startFriendlyTuto26(), 350); }
        if (after && this._askReview26) { this._askReview26 = false; try { window.AECMReview && AECMReview.askSoon && AECMReview.askSoon(); } catch (e) {} }
        return r;
    };
    // après l'amical : l'effectif, le onze, puis le bouton du premier match officiel
    G.startAfterTuto26 = function () {
        const layer = document.getElementById('tuto-layer');
        const steps = _steps.call(this).slice(1)
            .map(x => x.view === 'tactics' ? Object.assign({}, x, { apply: () => this.setTacticPane('pitch') }) : x);   // l'amical a laissé le volet Consignes ouvert
        if (!layer || !steps.length || this.liveMatch) return;
        this._tutoKind = 'after26';
        this._tutoSteps = steps;
        this._tutoIndex = 0;
        layer.classList.remove('hidden'); layer.classList.add('on');
        this.showTutorialStep();
        this._tutoResize = () => this.showTutorialStep();
        window.addEventListener('resize', this._tutoResize);
    };
    G.startFriendlyTuto26 = function () {
        const layer = document.getElementById('tuto-layer');
        if (!layer || done() || this.liveMatch) return;
        this._tutoKind = 'friendly';
        this._tutoSteps = friendlySteps(this);
        this._tutoIndex = 0;
        layer.classList.remove('hidden'); layer.classList.add('on');
        this.showTutorialStep();
        this._tutoResize = () => this.showTutorialStep();
        window.addEventListener('resize', this._tutoResize);
    };

    // ── l'amical ──
    const SHORT = 30;            // durée de l'amical, en minutes de jeu
    let tipT = 0;
    function tip(text) {
        let el = document.getElementById('f26-tip');
        if (!el) {
            el = document.createElement('div'); el.id = 'f26-tip';
            el.onclick = () => el.classList.remove('on');
            document.body.appendChild(el);
        }
        el.innerHTML = `<small>${esc(T('Match amical'))}</small><p>${esc(text)}</p>`;
        el.classList.add('on');
        clearTimeout(tipT); tipT = setTimeout(() => el.classList.remove('on'), 7000);
    }

    G.startFriendly26 = function () {
        const lg = this.globalData && this.globalData[this.userLeagueId];
        const me = this.getMyClub && this.getMyClub();
        const opp = lg && (lg.standings || []).filter(c => c !== me && c.name !== this.userClubName && (c.squad || []).length >= 11)
            .sort((x, y) => (x.force || 0) - (y.force || 0))[0];
        if (!me || !opp) { markDone(); return; }
        markDone();
        this.saveGame();
        const snap = SaveStore.read();
        if (!snap) return;
        const prevTempo = this._tempo;
        const F = this._friendly26 = { snap, prevTempo, said: {}, opp: opp.name };
        F.rig = (isHome, isGoal, xg) => {
            const lm = this.liveMatch; if (!lm) return isGoal;
            const uh = lm.home.isUser, mine = uh ? lm.homeScore : lm.awayScore, theirs = uh ? lm.awayScore : lm.homeScore;
            const lead = mine - theirs, userShot = isHome === uh;
            if (!userShot) return lead >= 2 ? isGoal : false;       // l'adversaire ne marque que si le match est déjà plié
            if (lead >= 2) return isGoal;
            const late = lm.minute >= 18 && lead <= 0;
            return isGoal || Math.random() < Math.max(xg, late ? 0.9 : lead <= 0 ? 0.6 : 0.35);
        };
        this._tempo = 'normal';
        this.runLiveMatch(me, opp, [], false, { type: 'FRIENDLY', home: me, away: opp, matchday: this.matchday, friendly: true });
        // 30 minutes de jeu au lieu de 90 : l'amical entier prenait une dizaine de minutes, presque toute la première séance
        if (this.liveMatch) this.liveMatch.maxMinute = this.liveMatch.regulationMax = SHORT;
        // conseils pendant le match, et filet de sécurité : sans victoire à la 18e, une occasion pour vous
        F.loop = setInterval(() => {
            const lm = this.liveMatch;
            if (!lm || this._friendly26 !== F) return clearInterval(F.loop);
            const m = lm.minute || 0;
            if (m >= 2 && !F.said.a) { F.said.a = 1; tip(T('Ici, pas de joystick : votre équipe applique vos consignes. Regardez-la jouer.')); }
            if (m >= 12 && !F.said.b) { F.said.b = 1; tip(T('Vous pouvez changer la tactique ou faire un remplacement à tout moment, depuis le match.')); }
            if (m >= 21 && !F.said.c) { F.said.c = 1; tip(T('Votre pressing haut fatigue l\'adversaire : les occasions vont arriver.')); }
            const uh = lm.home.isUser, lead = (uh ? lm.homeScore - lm.awayScore : lm.awayScore - lm.homeScore);
            if (m >= 18 && lead <= 0 && m < (lm.maxMinute || 90) - 1 && !this._matchOver && (!F.lastPush || Date.now() - F.lastPush > 9000)) {
                F.lastPush = Date.now();
                try {
                    const k = uh ? 'H' : 'A';
                    const ok = window.MATCHSIM && MATCHSIM.active && !MATCHSIM.chancePending() && MATCHSIM.requestChance(k, () => {
                        if (this.liveMatch !== lm || this._matchOver) return;
                        this.executeShot(uh);
                    }, 8000);
                    if (!ok && !(window.MATCHSIM && MATCHSIM.active)) this.executeShot(uh);
                } catch (e) {}
            }
        }, 1500);
    };

    // pas encore devant à la dernière minute : on prolonge un peu, 44 minutes au plus (vaut aussi pour « Passer le match »)
    const _tick = G.tickLiveMatch;
    G.tickLiveMatch = function () {
        const lm = this.liveMatch;
        if (this._friendly26 && lm && lm.maxMinute < 44 && lm.minute === lm.maxMinute - 1) {
            const uh = lm.home.isUser;
            if ((uh ? lm.homeScore - lm.awayScore : lm.awayScore - lm.homeScore) <= 0) lm.maxMinute = lm.regulationMax = lm.maxMinute + 1;
        }
        return _tick.apply(this, arguments);
    };

    // pendant l'amical, rien n'est écrit sur la sauvegarde (une fermeture de l'appli garde la partie d'avant)
    const _save = G.saveGame;
    G.saveGame = function () { if (this._friendly26) return true; return _save.apply(this, arguments); };

    const _finish = G.finishLiveMatch;
    G.finishLiveMatch = function () {
        const F = this._friendly26;
        if (!F) return _finish.apply(this, arguments);
        clearInterval(F.loop);
        const lm = this.liveMatch || {};
        try { this.dismissAssistantTip(); } catch (e) {}
        try { this.togglePitchFull(false); } catch (e) {}
        try { SFX.whistle(true); SFX.applause(1.4); SFX.stopCrowd(); } catch (e) {}
        this._matchOver = true;
        try { clearInterval(lm.interval); } catch (e) {}
        try { this.renderShoutMenu(false); } catch (e) {}
        try { this.stopPitchLoop(); } catch (e) {}
        const uh = lm.home && lm.home.isUser;
        const res = { mine: uh ? lm.homeScore : lm.awayScore, theirs: uh ? lm.awayScore : lm.homeScore, opp: F.opp };
        const tac = Object.assign({}, this.userTactics);
        // la partie revient exactement à l'état d'avant le coup d'envoi ; la tactique apprise reste
        this._friendly26 = null;
        this.liveMatch = null;
        this._tempo = F.prevTempo;
        try { SaveStore.write(F.snap); this.loadGame(); } catch (e) { console.error('[amical] restauration', e); }
        this.userTactics = Object.assign({}, this.userTactics, { formation: tac.formation, mentality: tac.mentality, style: tac.style });
        ['formation', 'mentality', 'style'].forEach(k => { const el = document.getElementById('tactic-' + k); if (el) el.value = this.userTactics[k]; });
        document.getElementById('main-header').classList.remove('hidden');
        document.getElementById('mobile-nav').classList.remove('hidden');
        try { this.applyTempo(); } catch (e) {}
        this.updateHeader();
        this.refreshAllViews();
        this.switchView('dashboard');
        this.saveGame();
        endCard(this, res);
    };

    function endCard(a, r) {
        const win = r.mine > r.theirs;
        const ov = document.createElement('div');
        ov.id = 'f26-end';
        ov.innerHTML = `<div class="f26-box">
            <small>${esc(T('Match amical'))}</small>
            <b>${esc(win ? T('Victoire !') : T('Fin du match'))}</b>
            <div class="f26-score"><span>${esc(a.userClubName)}</span><em>${r.mine} - ${r.theirs}</em><span>${esc(r.opp)}</span></div>
            <p>${esc(win ? T('Votre 4-3-3 offensif a fait la différence. Bravo, coach !') : T('Bon galop d\'essai. Vous connaissez maintenant les bases.'))}</p>
            <p class="f26-sub">${esc(T('Ce match ne comptait pas. Le championnat commence maintenant : votre premier match officiel vous attend.'))}</p>
            <button type="button">${esc(T('Commencer la saison'))}</button></div>`;
        document.body.appendChild(ov);
        ov.querySelector('button').onclick = () => {
            ov.remove();
            a._askReview26 = win;          // la note est proposée une fois les explications finies
            setTimeout(() => a.startAfterTuto26(), 300);
        };
    }

    const st = document.createElement('style');
    st.textContent = `#f26-tip{position:fixed;left:50%;top:calc(env(safe-area-inset-top,0px) + 56px);transform:translate(-50%,-12px);z-index:9000;max-width:min(88vw,420px);
padding:10px 14px;border-radius:12px;background:rgba(17,24,39,.94);box-shadow:0 10px 30px rgba(0,0,0,.5);opacity:0;pointer-events:none;transition:opacity .3s,transform .3s}
#f26-tip.on{opacity:1;transform:translate(-50%,0);pointer-events:auto}
#f26-tip small{display:block;font:800 9px Inter,sans-serif;letter-spacing:.2em;text-transform:uppercase;color:#fb923c;margin-bottom:3px}
#f26-tip p{margin:0;font:600 12px/1.4 Inter,sans-serif;color:#fff}
#f26-end{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;background:rgba(3,7,18,.82);padding:16px}
#f26-end .f26-box{width:min(92vw,400px);padding:20px;border-radius:18px;background:linear-gradient(160deg,#1f2937,#111827);text-align:center;color:#fff}
#f26-end small{display:block;font:800 10px Inter,sans-serif;letter-spacing:.22em;text-transform:uppercase;color:#fb923c}
#f26-end b{display:block;font:600 40px/1 Teko,sans-serif;text-transform:uppercase;margin:6px 0 10px}
#f26-end .f26-score{display:flex;align-items:center;justify-content:center;gap:10px;margin-bottom:12px;padding:10px;border-radius:12px;background:#0a0e17}
#f26-end .f26-score span{flex:1;font:700 12px Inter,sans-serif;color:#cbd5e1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#f26-end .f26-score em{font:600 32px/1 Teko,sans-serif;font-style:normal;color:#f97316}
#f26-end p{margin:0 0 8px;font:600 13px/1.45 Inter,sans-serif;color:#e2e8f0}
#f26-end .f26-sub{font-size:11px;color:#94a3b8;margin-bottom:14px}
#f26-end button{width:100%;padding:12px;border:0;border-radius:12px;background:#f97316;color:#fff;font:800 12px Inter,sans-serif;letter-spacing:.14em;text-transform:uppercase}`;
    document.head.appendChild(st);
})();
