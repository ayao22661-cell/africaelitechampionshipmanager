// AECM 26 — pub entre les matchs et droits TV (29 déc. 2026, chargé après partage26.js).
//  1. une pub plein écran tous les 2 matchs (joués ou passés), au moment où le joueur quitte l'écran
//     des notes, OU après 10 minutes de jeu sans pub : au retour à l'accueil ou après une journée simulée.
//     Jamais pendant ses 3 premiers matchs, jamais pour le VIP ou l'Édition Manager, jamais juste
//     après une vidéo bonus. Hors connexion ou pub pas chargée : le jeu continue, sans attente.
//  2. droits TV : un match joué connecté, du coup d'envoi jusqu'au bouton « Continuer », est
//     « retransmis » et rapporte au club, 3 fois par jour au plus. Allumer internet juste à la fin
//     ne suffit pas. Le bonus tient à la connexion, JAMAIS au fait de voir une pub (règles AdMob).
(function () {
    'use strict';
    if (typeof GameManager === 'undefined') return;
    const G = GameManager.prototype;
    const T = s => (typeof window.t === 'function' ? window.t(s) : s);
    const KEY = 'AECM_ENTRACTE', FREE = 3, EVERY = 2, EVERY_S = 600, TV_CAP = 3, TV_CREDITS = 10;
    let st = { n: 0, last: FREE, day: '', tv: 0, sec: 0 };   // sec : temps de jeu depuis la dernière pub ; n : matchs joués ; last : numéro du match de la dernière pub
    try { Object.assign(st, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) {}
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
    const B = () => window.AndroidBridge;
    const online = () => { try { const b = B(); if (b && b.isOnline) return !!b.isOnline(); } catch (e) {} return navigator.onLine !== false; };
    const today = () => { const d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
    const tvLeft = () => { if (st.day !== today()) { st.day = today(); st.tv = 0; } return TV_CAP - st.tv; };
    const tvMoney = () => { try { return app.sponsorAmount(0.5); } catch (e) { return 150000; } };
    const ltr = s => '<bdi dir="ltr">' + s + '</bdi>';
    const gain = m => ltr('+' + formatMoney(m)) + ' · <bdi>' + ltr('+' + TV_CREDITS) + ' ' + T('crédits') + '</bdi>';
    const dueAt = n => n > FREE && (n - st.last >= EVERY || st.sec >= EVERY_S);
    const TV = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M21 6h-7.600l3.300-3.300L15.300 1.300 12 4.600 8.700 1.300 7.300 2.700 10.600 6H3a2 2 0 00-2 2v11a2 2 0 002 2h18a2 2 0 002-2V8a2 2 0 00-2-2zm0 13H3V8h18v11z"/></svg>';

    let line = '', video = false, cov = null, due = 0;
    // la connexion est relevée à chaque minute de jeu (gardée avec le match s'il est repris plus tard)
    const _tick = G.tickLiveMatch;
    G.tickLiveMatch = function () {
        const lm = this.liveMatch, m = lm && lm.minute;
        const r = _tick.apply(this, arguments);
        try {
            if (lm && lm.minute !== m && !this._friendly26) {
                cov = lm.tv26 || (lm.tv26 = { n: 0, on: 0 });
                cov.n++; if (online()) cov.on++;
                // la pub se charge pendant la seconde période : elle est prête au moment de « Continuer »
                if (lm.minute === 60 && this.showsForcedAds() && dueAt(st.n + 1) && B() && B().prepareInterstitial) B().prepareInterstitial();
            }
        } catch (e) {}
        return r;
    };
    // une petite coupure de réseau est pardonnée
    const connected = () => !!cov && cov.n > 0 && cov.on / cov.n >= 0.8 && online();
    // l'écran des notes vient d'être construit : le match compte, les droits TV sont versés
    const _html = G.postMatchModalHTML;
    G.postMatchModalHTML = function () {
        try {
            st.n++; video = false; line = ''; due = 0;
            if (tvLeft() > 0) {
                const m = tvMoney();
                if (connected()) {
                    due = m;                                         // versé sur « Continuer », s'il est toujours connecté
                    line = `<div class="e26-tv is-on">${TV}<span><small>${T('Match retransmis')}</small>${gain(m)}</span></div>`;
                } else line = `<div class="e26-tv">${TV}<span><small>${T('Reste connecté tout le match pour être retransmis')}</small>${gain(m)}</span></div>`;
            }
            save();
            // chargée pendant que le joueur lit ses notes, seulement si elle doit servir
            if (this.showsForcedAds() && dueAt(st.n) && B() && B().prepareInterstitial) B().prepareInterstitial();
        } catch (e) { console.warn('[entracte26]', e); }
        const h = _html.apply(this, arguments);
        if (!line) return h;
        // écran de téléphone plein quand le bouton vidéo est là : la ligne TV se range avec le nom de la compétition
        if (h.includes('class="a26-pm"')) return h.replace(/<span class="pmx-comp">([^<]*)<\/span>/, (m, comp) => line.replace('<small>', '<small>' + (comp ? comp + ' · ' : '')).replace('e26-tv', 'e26-tv is-top'));
        return h.replace('<button type="button" class="pmx-close"', () => line + '<button type="button" class="pmx-close"');
    };
    // une vidéo bonus vient d'être regardée : pas de pub en plus
    const _rw = G.runRewardedAd;
    G.runRewardedAd = async function () { const ok = await _rw.apply(this, arguments); if (ok) { video = true; st.sec = 0; save(); } return ok; };

    // ── temps de jeu : compté appli ouverte, la pub est chargée un peu avant l'échéance ──
    let asked = 0;
    setInterval(() => {
        try {
            const a = window.app;
            if (document.hidden || !a || !a.userClubName) return;
            st.sec += 10; if (st.sec % 60 === 0) save();
            if (st.sec >= EVERY_S - 60 && st.sec % 60 === 0 && st.n > FREE && a.showsForcedAds() && B() && B().prepareInterstitial) B().prepareInterstitial();
        } catch (e) {}
    }, 10000);
    const show = () => { const b = B(); if (!b || !b.showInterstitial || Date.now() - asked < 5000) return; asked = Date.now(); b.showInterstitial(); };
    // moment calme hors match : rien d'ouvert, pas d'avant-match
    function pause(a) {
        if (st.sec < EVERY_S || st.n <= FREE || a.liveMatch || a._friendly26 || !a.showsForcedAds()) return;
        if (document.getElementById('pm-report') || document.getElementById('lineups') || document.getElementById('nci-ratings-modal') || (window.AECMCalm && !AECMCalm())) return;
        show();
    }
    const _sw = G.switchView;
    G.switchView = function (id) {
        const cur = document.querySelector('[id^="view-"]:not(.hidden-view)');
        const r = _sw.apply(this, arguments);
        try { if (id === 'dashboard' && cur && cur.id !== 'view-dashboard') pause(this); } catch (e) {}
        return r;
    };
    const _ai = G.simulateAIBypassMatchday;
    if (_ai) G.simulateAIBypassMatchday = function () { const r = _ai.apply(this, arguments); setTimeout(() => { try { pause(this); } catch (e) {} }, 300); return r; };

    function payTV() {
        const m = due; due = 0; cov = null;
        if (!m || tvLeft() <= 0) return;
        if (!online()) { app.showNotification(T('Connexion coupée : match non retransmis.'), 'warning'); return; }
        st.tv++; save();
        app.budget = (app.budget || 0) + m;
        app.monthlyRevenue = (app.monthlyRevenue || 0) + m;
        app.credits = (app.credits || 0) + TV_CREDITS;
        app.updateHeader(); app.saveGame();
    }

    window.Entracte26 = {
        // le joueur touche « Continuer » sur l'écran des notes
        after() {
            try { payTV(); } catch (e) { console.warn('[entracte26]', e); }
            try {
                if (!dueAt(st.n) || !app.showsForcedAds()) return;
                if (video) { st.last = st.n; save(); return; }
                show();
            } catch (e) {}
        },
        // Android : la pub s'est vraiment affichée, on repart pour 2 matchs
        onShown() { st.last = st.n; st.sec = 0; save(); },
        online, state: () => Object.assign({}, st)
    };

    // ── hors connexion : on dit une fois par jour ce que rapporte internet, sur l'accueil ──
    let hintDay = ''; try { hintDay = localStorage.getItem('AECM_TV_HINT') || ''; } catch (e) {}
    let calm = 0;
    const timer = setInterval(() => {
        try {
            if (hintDay === today()) { clearInterval(timer); return; }
            const a = window.app, d = document.getElementById('view-dashboard');
            const ok = a && a.userClubName && !a.liveMatch && !document.hidden && st.n > 0 && d && !d.classList.contains('hidden-view') && (!window.AECMCalm || AECMCalm()) && tvLeft() > 0 && !online();
            calm = ok ? calm + 1 : 0;
            if (calm < 3) return;
            hintDay = today(); try { localStorage.setItem('AECM_TV_HINT', hintDay); } catch (e) {}
            const el = document.createElement('div'); el.id = 'e26-hint';
            el.innerHTML = `${TV}<div><b>${T('Active internet : tes matchs sont retransmis')}</b><span>${T('Droits TV par match, 3 fois par jour :')} ${gain(tvMoney())}</span></div><button type="button">${T('OK')}</button>`;
            el.querySelector('button').onclick = () => el.remove();
            document.body.appendChild(el);
            setTimeout(() => el.remove(), 12000);
        } catch (e) {}
    }, 1000);

    const s = document.createElement('style');
    s.textContent = `.e26-tv{margin-top:auto;width:100%;display:flex;align-items:center;gap:8px;padding:5px 10px;border-radius:10px;background:#111827;color:#cbd5e1;font:800 11px/1.25 Inter,sans-serif;text-align:start}
.e26-tv svg{width:18px;height:18px;flex:none;color:#64748b}
.e26-tv small{display:block;font:700 9.5px/1.25 Inter,sans-serif;color:#cbd5e1}
.e26-tv + .pmx-close{margin-top:0}
.e26-tv.is-top{margin:-6px 0 -2px;padding:0;background:none;justify-content:center}
.e26-tv.is-top span{min-width:0}.e26-tv.is-top small{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.e26-tv.is-on{color:#fff}.e26-tv.is-on svg{color:#f97316}
#e26-hint{position:fixed;left:50%;bottom:calc(env(safe-area-inset-bottom,0px) + 14px);transform:translateX(-50%);z-index:10001;display:flex;align-items:center;gap:12px;width:max-content;max-width:92vw;padding:10px 12px 10px 16px;border-radius:14px;background:#1f2937;box-shadow:0 14px 40px rgba(0,0,0,.55);color:#fff;text-align:start}
#e26-hint svg{width:24px;height:24px;flex:none;color:#f97316}
#e26-hint b{display:block;font:800 13px/1.3 Inter,sans-serif}
#e26-hint span{font:600 12px/1.3 Inter,sans-serif;color:#cbd5e1}
#e26-hint button{min-height:44px;min-width:56px;border:0;border-radius:10px;background:#f97316;color:#fff;font:800 13px Inter,sans-serif}`;
    document.head.appendChild(s);
})();
