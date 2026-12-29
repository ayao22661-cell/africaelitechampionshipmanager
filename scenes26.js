// AECM 26 — les moments de carrière en 3D (chargé après extras26.js).
// Chaque scène se charge au moment où elle s'affiche puis libère tout : aucun fichier en plus
// (mêmes modèles, animations et stade que le match), rien ne tourne en arrière-plan.
// Chaque scène a « Passer » et « Ne plus afficher » ; sans WebGL, le jeu garde ses fenêtres classiques.
(function () {
    'use strict';
    if (typeof GameManager === 'undefined') return;
    const G = GameManager.prototype;
    const esc = s => String(s == null ? '' : s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
    const crest = n => { try { return clubCrestSVG(n); } catch (e) { return ''; } };
    const on = key => { try { return localStorage.getItem('AECM_3D_' + key) !== '0'; } catch (e) { return true; } };
    const can3D = () => !!window.Match3D && !document.getElementById('sm-intro') && !document.getElementById('x26-room');
    const inMatch = () => document.documentElement.classList.contains('in-match') && window.app && app.liveMatch && !app._matchOver;

    // calque plein écran commun (bandeaux noirs, flash, Passer, Ne plus afficher)
    function layer(key, cls, html) {
        const ov = document.createElement('div');
        ov.id = 'sm-intro'; ov.className = cls;
        ov.innerHTML = '<div class="smi-stage"></div><div class="smi-flash"></div><div class="smi-bar is-top"></div><div class="smi-bar is-bot"></div>' + (window.smiLoadHTML ? smiLoadHTML() : '<div class="smi-load"><i></i></div>') + html
            + `<div class="smi-tap">${t('Touchez pour continuer')}</div><button type="button" class="smi-skip">${t('Passer')} <span>›</span></button><button type="button" class="smi-never">${t('Ne plus afficher')}</button>`;
        document.body.appendChild(ov);
        document.documentElement.classList.add('sm-intro-on');
        const L = { ov, canTap: false, stage: ov.querySelector('.smi-stage'),
            close: () => { ov.classList.add('is-out'); document.documentElement.classList.remove('sm-intro-on'); setTimeout(() => ov.remove(), 600); },
            flash: () => { ov.classList.remove('is-flash'); void ov.offsetWidth; ov.classList.add('is-flash'); },
            q: s => ov.querySelector(s) };
        ov.querySelector('.smi-skip').onclick = e => { e.stopPropagation(); Match3D.introSkip(); };
        ov.querySelector('.smi-never').onclick = e => { e.stopPropagation(); try { localStorage.setItem('AECM_3D_' + key, '0'); } catch (x) {} Match3D.introSkip(); };
        ov.addEventListener('click', () => { if (L.canTap) Match3D.introSkip(); });
        return L;
    }
    // lance une scène ; next() est appelé une seule fois (fin, saut ou échec)
    function run(L, fn, info, next, onCue) {
        let sent = false; const go = () => { if (sent) return; sent = true; try { next && next(); } catch (e) { console.warn(e); } };
        info.onCue = (n, d) => {
            if (n === 'start') L.ov.classList.add('is-run');
            else if (n === 'tap') { L.canTap = true; L.ov.classList.add('cap-tap'); }
            else if (n === 'end') L.close();           // la suite attend que la scène ait rendu l'état du jeu (voir plus bas)
            try { onCue && onCue(n, d); } catch (e) {}
        };
        // fn ne se résout qu'APRÈS avoir rendu l'état 3D du jeu : reprendre avant (au signal « fin ») relançait
        // le match sur la scène encore prêtée — le match restait bloqué (mi-temps, soirée de gala…).
        Promise.resolve(fn(L.stage, info)).then(ok => { if (!ok) L.close(); go(); }).catch(() => { L.close(); go(); });
    }
    const caption = (html) => `<div class="smi-cap s26-cap">${html}</div>`;

    // ═══ 1. PRÉSENTATION DES RECRUES ═══
    const presentQ = [];
    G.presentSigning = function (p, why) {
        if (!p || !on('signing')) return;
        presentQ.push({ p, why });
    };
    setInterval(() => {
        if (!presentQ.length || !can3D() || inMatch() || document.querySelector('.sp-sheet-wrap, #nego-modal')) return;
        const { p, why } = presentQ.shift(), a = window.app;
        const L = layer('signing', 'is-s26', caption(`<span class="smi-crest">${crest(a.userClubName)}</span><div><small>${esc(why)}</small><b>${esc(p.name)}</b><span>${esc(p.position)} · ${p.age || ''} ${t('ans')} · ${p.ovr || ''}</span></div>`));
        try { a.ensureNumbers && a.ensureNumbers(a.userSquad); } catch (e) {}
        run(L, Match3D.signing, { club: a.userClubName, name: p.name, position: p.position, num: p.num }, null, n => { if (n === 'present') L.ov.classList.add('cap-on'); });
    }, 900);
    const watchNew = (name, why) => {
        const orig = G[name]; if (!orig) return;
        G[name] = function () {
            const before = new Set((this.userSquad || []).map(p => p.id));
            const r = orig.apply(this, arguments);
            const check = () => (this.userSquad || []).filter(p => !before.has(p.id)).slice(0, 2).forEach(p => { before.add(p.id); this.presentSigning(p, t(why)); });
            check(); setTimeout(check, 1600);
            return r;
        };
    };
    watchNew('buyPlayer', 'Nouvelle recrue'); watchNew('requestTransfer', 'Nouvelle recrue');
    watchNew('requestLoanIn', 'Arrivée en prêt'); watchNew('promoteFromAcademy', "Promu de l'académie");

    // ═══ 2. VESTIAIRE ═══
    const squadFor = (a, list) => (list || a.userSquad || []).filter(Boolean).map(p => ({ name: p.name, position: p.position, mood: p.morale }));
    const gestureOf = (label) => {
        const s = String(label || '').toLowerCase();
        if (/feu|exig|colère|secou|réveil|gueul|honte|inadmissible/.test(s)) return ['fire', 'up'];
        if (/bravo|félicit|fier|continu|magnifique|merci/.test(s)) return ['praise', 'clap'];
        if (/calme|rassur|confiance|tranquil|patien|serein/.test(s)) return ['calm', 'clap'];
        if (/écout|compren|parle/.test(s)) return ['listen', 'clap'];
        return ['firm', 'clap'];
    };
    // une fenêtre de discussion (boutons) jouée dans le vestiaire 3D ; clickAtEnd : l'effet attend la fin de la scène
    function lockerFrom(a, modal, opts) {
        if (!modal || !on('locker') || !can3D()) return false;
        const btns = Array.from(modal.querySelectorAll(opts.buttons)).filter(b => b.offsetParent !== null || true);
        if (!btns.length) return false;
        modal.style.display = 'none';
        const L = layer('locker', 'is-press is-s26', `
            <div class="x26p-tag"><b>${esc(opts.tag)}</b><span>${esc(opts.sub || '')}</span></div>
            <div class="x26p-q"><small>${esc(opts.who || '')}</small><p>${esc(opts.question || '')}</p>
                <div class="x26p-a">${btns.map((b, i) => `<button type="button" data-i="${i}"><b>${esc(b.textContent.trim().replace(/\s+/g, ' '))}</b></button>`).join('')}</div></div>
            <div class="x26p-quote"><span class="smi-crest">${crest(a.userClubName)}</span><p></p></div>`);
        let chosen = null;
        L.ov.querySelectorAll('.x26p-a button').forEach(b => b.onclick = e => {
            e.stopPropagation(); if (chosen) return;
            chosen = btns[+b.getAttribute('data-i')];
            const label = chosen.textContent.trim().replace(/\s+/g, ' '), [g, r] = gestureOf(label);
            L.q('.x26p-quote p').textContent = '« ' + label + ' »';
            L.ov.classList.remove('cap-q'); L.ov.classList.add('cap-quote');
            if (!opts.clickAtEnd) { try { chosen.click(); } catch (x) {} }
            Match3D.lockerAnswer(g, r);
        });
        if (opts.pauseMatch) { try { Match3D.pause(); } catch (e) {} }
        run(L, Match3D.lockerRoom, { club: a.userClubName, players: opts.players, mode: opts.mode || 'talk' }, () => {
            if (opts.pauseMatch) { try { Match3D.start(); } catch (e) {} }
            if (!chosen) { modal.style.display = ''; return; }          // passé sans choisir : la fenêtre classique revient
            if (opts.clickAtEnd) { modal.style.display = ''; try { chosen.click(); } catch (x) {} }
            else if (document.body.contains(modal)) modal.remove();
        }, n => { if (n === 'question') L.ov.classList.add('cap-q'); });
        return true;
    }
    const _ht = G.openHalfTimeTalk;
    G.openHalfTimeTalk = function () {
        _ht.apply(this, arguments);
        const lm = this.liveMatch, m = document.getElementById('ht-talk');
        if (!lm || !m) return;
        const intro = (m.querySelector('.ht-intro') || {}).textContent || '';
        lockerFrom(this, m, { buttons: '.ht-opts button', tag: t('Mi-temps') + ' · ' + lm.homeScore + ' — ' + lm.awayScore, sub: t('Causerie'), who: t('Vestiaire'), question: intro,
            players: squadFor(this, (lm.home.isUser ? lm.homeStarters : lm.awayStarters)), clickAtEnd: true, pauseMatch: true });
    };
    const _talk = G.openPlayerTalk;
    G.openPlayerTalk = function (id) {
        _talk.apply(this, arguments);
        const m = document.getElementById('talk-modal'), p = (this.userSquad || []).find(x => x.id === id);
        if (!m || !p || inMatch()) return;
        const reason = (m.querySelector('p.italic') || {}).textContent || '';
        lockerFrom(this, m, { buttons: 'button[onclick^="app.answerTalk"]', tag: t('Entretien individuel'), sub: p.name, who: p.name, question: reason.replace(/^«\s*|\s*»$/g, ''),
            players: [{ name: p.name, position: p.position, mood: p.morale }], mode: 'single' });
    };
    const _dress = G.openDressingRoom;
    G.openDressingRoom = function () {
        if (!on('locker') || !can3D() || inMatch() || this._dressTour) return _dress.apply(this, arguments);
        this._dressTour = true;
        const sq = (this.userSquad || []).slice().sort((a, b) => (b.ovr || 0) - (a.ovr || 0)).slice(0, 9);
        const avg = sq.length ? sq.reduce((s, p) => s + (p.morale ?? 70), 0) / sq.length : 70;
        const mood = avg >= 70 ? t('Bonne ambiance') : avg >= 50 ? t('Ambiance correcte') : t('Ambiance tendue');
        const L = layer('locker', 'is-s26', caption(`<span class="smi-crest">${crest(this.userClubName)}</span><div><small>${t('Vestiaire')}</small><b>${esc(mood)}</b><span>${t('Moral moyen')} : ${Math.round(avg)}</span></div>`));
        L.ov.classList.add('cap-on');
        run(L, Match3D.lockerRoom, { club: this.userClubName, players: squadFor(this, sq), mode: 'tour' }, () => { this._dressTour = false; _dress.apply(this, []); });
    };

    // ═══ 3. GALA DES TROPHÉES ═══  ═══ 4. JOUEUR DU MOIS ═══
    function stageItems(items, title, next) {
        if (!items.length || !on('awards') || !can3D()) return next();
        const L = layer('awards', 'is-s26', caption('<span class="smi-crest s26-c"></span><div><small></small><b></b><span></span></div>'));
        run(L, Match3D.awardStage, { title, items }, next, (n, i) => {
            if (n !== 'item') return;
            const it = items[i];
            L.q('.s26-cap small').textContent = it.label; L.q('.s26-cap b').textContent = it.name; L.q('.s26-cap span:not(.smi-crest)').textContent = it.club;
            L.q('.s26-c').innerHTML = crest(it.club); L.ov.classList.remove('cap-on'); void L.ov.offsetWidth; L.ov.classList.add('cap-on'); L.flash();
        });
    }
    const _awards = G.showAwardsModal;
    G.showAwardsModal = function (awards) {
        const aw = awards || this.seasonAwards;
        if (!aw || this._awardsShown === aw.season) return _awards.apply(this, arguments);
        this._awardsShown = aw.season;
        const defs = this.awardDefs(), keys = ['espoirDor', 'gantDor', 'passeurDor', 'soulierDor', 'ballonDor'];
        const KIND = { ballonDor: 'caf', soulierDor: 'cup', passeurDor: 'conf', gantDor: 'supercup', espoirDor: 'can' };
        const items = keys.map(k => { const w = aw[k], d = defs.find(x => x.key === k); return w && d ? { label: t(d.label), name: w.name, club: w.club, position: w.position || (k === 'gantDor' ? 'GB' : 'ATT'), kind: KIND[k] } : null; }).filter(Boolean);
        const args = arguments;
        stageItems(items, tf('Gala des Trophées Africains · Saison {s}', { s: aw.season }), () => _awards.apply(this, args));
    };
    // le joueur du mois : la meilleure moyenne de notes de votre effectif sur le mois
    const _news = G.pushMatchNews;
    G.pushMatchNews = function (sm, won, draw) {
        _news.apply(this, arguments);
        try {
            const x = this.x26(); x.pom = x.pom || {};
            (this.lastMatchRatings || []).forEach(r => { if (!r || !r.name) return; const o = x.pom[r.name] || (x.pom[r.name] = { s: 0, n: 0 }); o.s += +r.note || 0; o.n++; });
        } catch (e) {}
    };
    const _month = G.showMonthReport;
    G.showMonthReport = function (d) {
        const x = this.x26(), pom = x.pom || {}; x.pom = {};
        const best = Object.entries(pom).filter(([, o]) => o.n >= 2).sort((a, b) => b[1].s / b[1].n - a[1].s / a[1].n)[0];
        const p = best && (this.userSquad || []).find(q => q.name === best[0]);
        const args = arguments;
        if (!p) return _month.apply(this, args);
        this.logMilestone && this.logMilestone('{player} élu joueur du mois.', { player: p.name }, 'good');
        p.morale = Math.min(100, (p.morale ?? 70) + 4);
        stageItems([{ label: tf('Joueur du mois · moyenne {n}', { n: (best[1].s / best[1].n).toFixed(1) }), name: p.name, club: this.userClubName, position: p.position, kind: 'league' }],
            t('Joueur du mois'), () => _month.apply(this, args));
    };

    // ═══ 5. FICHE JOUEUR EN 3D ═══
    const _card = G.openPlayerCard;
    G.openPlayerCard = function (id) {
        _card.apply(this, arguments);
        const m = document.getElementById('player-card-modal');
        let p = (this.userSquad || []).find(x => x.id === id);
        if (!p) { try { Object.values(this.globalData || {}).some(lg => (lg.standings || []).some(c => (p = (c.squad || []).find(x => x.id === id)) && (p._club = c.name))); } catch (e) {} }
        if (!m || !p || !window.Match3D || !Match3D.modelViewer || inMatch()) return;
        const club = p._club || this.userClubName;
        const host = m.firstElementChild && m.firstElementChild.nextElementSibling || m.firstElementChild;
        if (!host || host.querySelector('.s26-3dbtn')) return;
        // le bouton dans l'en-tête de la fiche ; la vue 3D recouvre la fiche (calée sur sa position à l'écran)
        const head = host.firstElementChild || host;
        const b = document.createElement('button'); b.type = 'button'; b.className = 's26-3dbtn'; b.textContent = '3D';
        b.onclick = (e) => {
            e.stopPropagation();
            let box = m.querySelector('.s26-3dbox');
            if (box) { Match3D.stopEmbedded(box); box.remove(); b.classList.remove('is-on'); return; }
            const r = host.getBoundingClientRect(), hr = head.getBoundingClientRect();
            box = document.createElement('div'); box.className = 's26-3dbox';
            box.style.cssText = `left:${r.left}px;top:${hr.bottom}px;width:${r.width}px;height:${Math.max(220, r.bottom - hr.bottom)}px`;
            m.appendChild(box); b.classList.add('is-on');
            Match3D.modelViewer(box, { club, name: p.name, position: p.position }).then(ok => { if (!ok) box.remove(); });
        };
        head.appendChild(b);
    };

    // ═══ 6. ENTRAÎNEMENT ═══
    const _train = G.renderTraining;
    G.renderTraining = function () {
        _train.apply(this, arguments);
        const el = document.getElementById('view-training');
        if (!el || el.querySelector('.s26-trainbtn') || !window.Match3D) return;
        el.insertAdjacentHTML('afterbegin', `<button type="button" class="x26-roombtn s26-trainbtn" onclick="app.watchTraining()">${icon('target', 'w-5 h-5')}<span><b>${t('Voir la séance en 3D')}</b><small>${t("Le centre d'entraînement, selon le thème du jour")}</small></span><i>›</i></button>`);
    };
    G.watchTraining = function () {
        if (!can3D()) return;
        let theme = 'technique'; try { theme = this.weekSlots()[0] || theme; } catch (e) {}
        const FOCUS = { technique: 'finishing', tactique: 'passing', physique: 'pace', recup: 'general' };
        const sq = (this.userSquad || []).filter(p => p.position !== 'GB' && !p.injuryDays).slice(0, 8);
        const th = (typeof TRAIN_THEMES !== 'undefined' && TRAIN_THEMES[theme]) || { label: theme };
        const L = layer('training', 'is-s26', caption(`<span class="smi-crest">${crest(this.userClubName)}</span><div><small>${t("Centre d'entraînement")}</small><b>${esc(t(th.label))}</b><span>${esc(t(th.hint || ''))}</span></div>`));
        L.ov.classList.add('cap-on');
        run(L, Match3D.training, { club: this.userClubName, focus: FOCUS[theme] || 'general', players: sq.map(p => ({ name: p.name, position: p.position })) }, null);
    };

    // ═══ 7. JUBILÉ ═══
    G.playJubilee = function (T) {
        if (!T || !on('jubilee') || !can3D()) return;
        const st = (() => { try { return this.stadiumOf(this.userClubName); } catch (e) { return {}; } })();
        const mates = (this.userSquad || []).slice(0, 12).map(p => ({ name: p.name, position: p.position }));
        const L = layer('jubilee', 'is-s26', caption(`<span class="smi-crest">${crest(this.userClubName)}</span><div><small>${t('Jubilé')}</small><b>${tf('Merci {player} !', { player: T.name })}</b><span>${tf('{n} saisons au club · {a} matchs · {g} buts', { n: T.seasons, a: T.apps, g: T.goals })}</span></div>`));
        run(L, Match3D.jubilee, { club: this.userClubName, legend: { name: T.name, position: T.position }, mates, stadium: st.name, capacity: st.capacity }, () => { const x = this.x26(); if (x.tributes && x.tributes.length) setTimeout(() => this.showTributes(), 400); }, n => { if (n === 'wave') { L.ov.classList.add('cap-on'); L.flash(); } });
    };

    // ═══ 8. TIRAGE AU SORT ═══
    const _draw = G.showCupDrawPopup;
    G.showCupDrawPopup = function () {
        const fx = (this._lastCupNextFixtures || []).filter(f => f.home && f.away);
        const args = arguments;
        if (!fx.length || !on('draw') || !can3D()) return _draw.apply(this, args);
        const label = this._lastCupNextRoundLabel || t('Coupe nationale');
        const pairs = fx.map(f => [f.home.name, f.away.name]);
        const L = layer('draw', 'is-s26', `<div class="s26-board"><small>${t('Tirage au sort')}</small><b>${esc(t(label))}</b><ol></ol></div>`);
        run(L, Match3D.cupDraw, { title: t('Coupe nationale') + ' · ' + t(label), pairs }, () => _draw.apply(this, args), (n, i) => {
            if (n !== 'pair') return;
            const pr = pairs[i], me = this.userClubName;
            L.q('.s26-board ol').insertAdjacentHTML('beforeend', `<li class="${pr.includes(me) ? 'is-me' : ''}"><span class="smi-crest">${crest(pr[0])}</span><em>${esc(pr[0])}</em><i>—</i><em>${esc(pr[1])}</em><span class="smi-crest">${crest(pr[1])}</span></li>`);
            L.ov.classList.add('cap-board');
        });
    };

    // ═══ 9. BUREAU DU MANAGER ═══
    const _mgr = G.renderManagerView;
    G.renderManagerView = function () {
        _mgr.apply(this, arguments);
        const el = document.getElementById('view-manager');
        if (!el || !window.Match3D || !Match3D.officePreview || !on('office')) return;
        let box = el.querySelector('.s26-office');
        if (!box) { el.insertAdjacentHTML('afterbegin', `<div class="s26-office"><span>${t('Votre bureau')}</span></div>`); box = el.querySelector('.s26-office'); }
        const style = (this.manager && this.manager.avatarStyle) || 'navy';
        const suit = /olive|gris/.test(style) ? 'survet' : 'costume';
        const key = suit + '|' + this.trophyList().length;
        if (box._k === key && box.querySelector('canvas')) return;
        box._k = key;
        const kinds = this.trophyList().map(o => o.kind);
        setTimeout(() => { if (box.isConnected && !inMatch()) Match3D.officePreview(box, { club: this.userClubName, suit, trophies: kinds }); }, 300);
    };

    // ═══ 10. PACKS ET ROUE ═══
    // Les packs de joueurs n'ont plus de scène 3D : trois dos de carte identiques
    // dans le stade, sans suspense (retour testeur : « assez plate »). L'ouverture
    // « walkout » d'app.js (openPackRevealModal) la remplace. La roue garde la sienne.
    const _wheel = G.openWheelResultModal;
    G.openWheelResultModal = function (reward, wasFree) {
        const args = arguments;
        if (!reward || !on('packs') || !can3D()) return _wheel.apply(this, args);
        const L = layer('packs', 'is-s26', '');
        run(L, Match3D.cardReveal, { cards: [{ title: t(reward.label || ''), sub: wasFree ? t('Tour gratuit du jour') : t('Roue de la Fortune'), tier: 'prize' }] }, () => _wheel.apply(this, args));
    };

    // ═══ 11. RÉSUMÉ 3D DES MATCHS DE LA SÉLECTION ═══
    G.ntHighlights = function (res, next) {
        const job = this.nationalJob;
        if (!res || !job || !on('nt') || !can3D() || typeof FORMATIONS_MAP === 'undefined' || typeof MATCHSIM === 'undefined' || MATCHSIM.active) return next();
        const me = job.name, opp = ntName(res.opp);
        const sMe = Math.round(this.ntStrength(job.nat, this.ntSquad())), sOpp = Math.round(this.ntStrength(res.opp));
        const names = this.ntSquad().slice(0, 11).map(o => String(o.p.name).split(' ').pop());
        const sim = { homeForm: FORMATIONS_MAP[(this.userTactics || {}).formation] || FORMATIONS_MAP['4-4-2'], awayForm: FORMATIONS_MAP['4-3-3'] || FORMATIONS_MAP['4-4-2'],
            homeTac: MATCHSIM.styleFor({ name: me, force: sMe }, false, null), awayTac: MATCHSIM.styleFor({ name: opp, force: sOpp }, false, null),
            homeForce: sMe, awayForce: sOpp, homeNames: names, awayNames: [], homeRoles: null, awayRoles: null };
        // les buts et deux occasions, dans l'ordre des minutes
        const ev = [];
        (res.scorers || []).forEach(n => ev.push({ side: 'H', goal: true, scorer: n }));
        for (let i = 0; i < res.ga; i++) ev.push({ side: 'A', goal: true, scorer: '' });
        ev.push({ side: Math.random() < 0.5 ? 'H' : 'A', goal: false }); if (ev.length < 3) ev.push({ side: 'H', goal: false });
        ev.forEach(e => { e.minute = 3 + Math.floor(Math.random() * 87); });
        ev.sort((a, b) => a.minute - b.minute);
        const evs = ev.slice(0, 7);
        const m = document.getElementById('nt-modal'); if (m) m.style.display = 'none';
        const L = layer('nt', 'is-s26 is-hl', `<div class="s26-score"><span>${esc(me)}</span><b>0 - 0</b><span>${esc(opp)}</span><em></em></div>`);
        L.ov.classList.add('cap-score');
        let h = 0, a = 0;
        run(L, Match3D.highlights, { home: me, away: opp, sim, events: evs }, () => { const mm = document.getElementById('nt-modal'); if (mm) mm.style.display = ''; next(); }, (n, i) => {
            const e = evs[i];
            if (n === 'event' && e) L.q('.s26-score em').textContent = e.minute + "'";
            if (n === 'goal' && e) { if (e.side === 'H') h++; else a++; L.q('.s26-score b').textContent = h + ' - ' + a; L.q('.s26-score em').textContent = e.minute + "' " + (e.scorer ? '· ' + e.scorer : ''); L.flash(); }
        });
    };
    const _ntPlay = G.ntPlay;
    G.ntPlay = function (ment) {
        const job = this.nationalJob, before = job && job.last && job.last[0];
        _ntPlay.apply(this, arguments);
        const after = this.nationalJob && this.nationalJob.last && this.nationalJob.last[0];
        if (after && after !== before) this.ntHighlights(after, () => {});
    };

    // ── styles (charte : orange #f97316, ui-900/800/700, sans bordure) ──
    const css = `
#sm-intro .s26-cap{left:5vw;bottom:calc(9vh + 18px);display:flex;align-items:center;gap:12px;padding:10px 16px;border-radius:14px;background:rgba(10,14,23,.78);transform:translateX(-20px)}
#sm-intro.cap-on .s26-cap{opacity:1;transform:none}
#sm-intro .s26-cap .smi-crest{width:40px;height:44px;flex:none}
#sm-intro .s26-cap small{display:block;font-size:10px;font-weight:800;letter-spacing:.2em;text-transform:uppercase;color:#fb923c}
#sm-intro .s26-cap b{display:block;font-family:Teko,sans-serif;font-size:clamp(24px,5vh,38px);line-height:1;text-transform:uppercase}
#sm-intro .s26-cap span:not(.smi-crest){font-size:12px;color:#cbd5e1}
#sm-intro .s26-board{position:absolute;right:4vw;top:calc(9vh + 50px);bottom:calc(9vh + 14px);z-index:5;width:min(44vw,380px);padding:12px 14px;border-radius:14px;background:rgba(10,14,23,.8);opacity:0;transition:opacity .4s;overflow:hidden}
#sm-intro.cap-board .s26-board{opacity:1}
#sm-intro .s26-board small{font-size:10px;font-weight:800;letter-spacing:.2em;text-transform:uppercase;color:#fb923c}
#sm-intro .s26-board b{display:block;font-family:Teko,sans-serif;font-size:24px;line-height:1;text-transform:uppercase;margin-bottom:6px}
#sm-intro .s26-board ol{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:4px}
#sm-intro .s26-board li{display:flex;align-items:center;gap:6px;padding:4px 6px;border-radius:8px;background:#111827;font-size:11px}
#sm-intro .s26-board li.is-me{background:rgba(249,115,22,.2)}
#sm-intro .s26-board li em{font-style:normal;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#sm-intro .s26-board li i{font-style:normal;color:#f97316}
#sm-intro .s26-board .smi-crest{width:18px;height:20px;flex:none}
#sm-intro .s26-score{position:absolute;top:calc(9vh + 12px);left:50%;transform:translateX(-50%);z-index:5;display:flex;align-items:center;gap:10px;padding:6px 14px;border-radius:10px;background:rgba(10,14,23,.85);opacity:0;transition:opacity .4s}
#sm-intro.cap-score .s26-score{opacity:1}
#sm-intro .s26-score span{font-size:12px;font-weight:800;text-transform:uppercase}
#sm-intro .s26-score b{font-family:Teko,sans-serif;font-size:26px;line-height:1;padding:0 8px;border-radius:6px;background:#f97316;color:#fff}
#sm-intro .s26-score em{font-style:normal;font-size:11px;color:#cbd5e1;min-width:40px}
.s26-office{position:relative;height:220px;margin-bottom:12px;border-radius:16px;overflow:hidden;background:#0a0e17}
.s26-office>span{position:absolute;left:12px;top:10px;z-index:2;font:800 10px Inter,sans-serif;letter-spacing:.2em;text-transform:uppercase;color:#fb923c;pointer-events:none}
.s26-3dbtn{margin-inline-start:auto;flex:none;z-index:5;padding:5px 11px;border:0;border-radius:999px;background:rgba(10,14,23,.75);color:#f97316;font:800 11px Inter,sans-serif}
.s26-3dbtn.is-on{background:#f97316;color:#fff}
.s26-3dbox{position:fixed;z-index:200;border-radius:0 0 16px 16px;overflow:hidden;background:#0a0e17}`;
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
})();
