// AECM 26 — le match reprend là où on l'a quitté (29 déc. 2026, chargé en dernier).
//  1. appli en arrière-plan pendant un match : le chrono s'arrête, et repart au retour ;
//  2. appli fermée (par le joueur ou par Android) pendant un match : au lancement suivant, le match
//     reprend à la même minute, avec le score, les joueurs, les cartons, la fatigue et la tactique.
// Le match n'est pas dans la sauvegarde de la carrière : une photo à part, refaite chaque minute de
// jeu, se pose sur la carrière enregistrée au coup d'envoi. Jamais pour le match amical guidé.
(function () {
    'use strict';
    if (typeof GameManager === 'undefined' || typeof SaveStore === 'undefined') return;
    const G = GameManager.prototype;
    const T = s => (typeof window.t === 'function' ? window.t(s) : s);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const KEY = () => 'AECM_LiveMatch_' + SaveStore.SLOT;
    // Sur téléphone, Android garde la photo lui-même (keepState) : la WebView n'écrit localStorage sur le
    // disque qu'avec retard, une appli fermée aussitôt après l'avoir quittée perdait la dernière.
    const BR = () => window.AndroidBridge && AndroidBridge.keepState ? AndroidBridge : null;
    const get = k => { try { const b = BR(); return JSON.parse((b ? b.readState(k) : localStorage.getItem(k)) || 'null'); } catch (e) { return null; } };
    const put = (k, o) => { try { const b = BR(), v = o ? JSON.stringify(o) : ''; if (b) b.keepState(k, v); else if (o) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (e) {} };
    const read = () => get(KEY());
    const write = o => put(KEY(), o);
    const clear = () => put(KEY(), null);
    const fxKey = f => [f.home.name, f.away.name, f.matchday, f.type || 'LEAGUE'].join('|');
    // recalculés au coup d'envoi, ou liés à une scène en cours
    const SKIP = { home: 1, away: 1, otherMatches: 1, fixture: 1, interval: 1, simDue: 1, simDueFk: 1, skip: 1, paused: 1, pso: 1, cond: 1, fkGeo: 1 };

    let resuming = null, tried = 0;

    // ── la photo du match ──
    function snap(a) {
        const lm = a.liveMatch, f = lm && lm.fixture;
        if (!lm || !f || f.friendly || a._friendly26 || resuming || (lm.skip && lm.minute < lm.maxMinute) || !lm.simSlots) return;
        if (a._matchOver || !a.fixtures.includes(f)) return;
        try {
            const people = [...(lm.home.squad || []), ...(lm.away.squad || [])], ids = new Map(people.map(p => [p, p.id]));
            const st = {};
            for (const k in lm) if (!SKIP[k]) st[k] = lm[k];
            // un joueur cité dans l'état du match devient son identifiant
            const json = JSON.stringify(st, (k, v) => (v && typeof v === 'object' && ids.has(v)) ? { __p: ids.get(v) } : v);
            const used = new Set([...lm.home.squad.slice(0, 18), ...lm.away.squad.slice(0, 18), ...lm.simSlots.H, ...lm.simSlots.A].filter(Boolean));
            write({
                v: 1, club: a.userClubName, season: a.currentSeason || 1, matchday: a.matchday, fx: fxKey(f), tried,
                home: lm.home.name, away: lm.away.name, hs: lm.homeScore, as: lm.awayScore, clock: a.matchClock ? a.matchClock() : lm.minute + "'",
                paused: !!lm.paused, state: json, order: [lm.home.squad.map(p => p.id), lm.away.squad.map(p => p.id)],
                players: [...used], tactics: a.userTactics, setPieces: a.setPieces || null,
                feed: [...document.getElementById('live-commentary').children].slice(0, 12).map(e => e.outerHTML).join('')
            });
        } catch (e) { console.warn('[reprise26] photo', e); }
    }

    const _tick = G.tickLiveMatch;
    G.tickLiveMatch = function () {
        if (document.hidden) return;                                   // appli en arrière-plan : le temps de jeu attend
        const lm = this.liveMatch, m = lm && lm.minute;
        const r = _tick.apply(this, arguments);
        if (lm && this.liveMatch === lm && lm.minute !== m) { if (lm._fresh26 && ++lm._fresh26 > 3) tried = 0; snap(this); }
        return r;
    };
    document.addEventListener('visibilitychange', () => {
        const a = window.app; if (!a || !a.liveMatch) return;
        if (document.hidden) { snap(a); try { SFX.ctx && SFX.ctx.suspend(); } catch (e) {} }
        else try { SFX.resume(); } catch (e) {}
    });

    // coup d'envoi : la carrière est enregistrée telle quelle, c'est sur elle que la photo se posera
    const _run = G.runLiveMatch;
    G.runLiveMatch = function (home, away, others, isCAF, fixture) {
        if (!resuming && fixture && !fixture.friendly) { tried = 0; clear(); try { this.saveGame(); } catch (e) {} }
        return _run.apply(this, arguments);
    };
    const _finish = G.finishLiveMatch;
    G.finishLiveMatch = function () { const r = _finish.apply(this, arguments); clear(); return r; };

    // ── la reprise ──
    // la photo se pose AVANT la mise en place de la pelouse (qui lit les titulaires, la fatigue et les rôles)…
    const _init = G.initMatchSim;
    G.initMatchSim = function () {
        const S = resuming, lm = this.liveMatch;
        if (!S || !lm) return _init.apply(this, arguments);
        const byId = new Map([...lm.home.squad, ...lm.away.squad].map(p => [p.id, p]));
        const players = () => S.players.forEach(d => { const p = byId.get(d.id); if (p) Object.assign(p, JSON.parse(JSON.stringify(d))); });
        const sort = (sq, ids) => { const at = new Map(ids.map((id, i) => [id, i])); sq.sort((x, y) => (at.has(x.id) ? at.get(x.id) : 999) - (at.has(y.id) ? at.get(y.id) : 999)); };
        sort(lm.home.squad, S.order[0]); sort(lm.away.squad, S.order[1]);
        players();
        const st = JSON.parse(S.state, (k, v) => (v && typeof v === 'object' && v.__p !== undefined) ? (byId.get(v.__p) || null) : v);
        const slots = st.simSlots, hs = st.homeStarters, as = st.awayStarters;
        delete st.simSlots;
        Object.assign(lm, st);
        // une place vide (expulsé) est tenue par un figurant le temps de la mise en place
        const fill = (sl, sq) => sl.map(p => p || sq.find(q => !sl.includes(q)));
        lm.homeStarters = fill(slots.H, lm.home.squad); lm.awayStarters = fill(slots.A, lm.away.squad);
        const r = _init.apply(this, arguments);
        // … et une seconde fois après : la mise en place compte une apparition de plus et retouche l'énergie
        players();
        lm.homeStarters = hs; lm.awayStarters = as;
        lm.spCorner = st.spCorner; lm.spFreekick = st.spFreekick;
        [['H', slots.H], ['A', slots.A]].forEach(([k, sl]) => {
            lm.simSlots[k] = sl;
            sl.forEach((p, i) => {
                try { if (!p) MATCHSIM.sendOff(k, i); else if (p.yellowThisMatch) MATCHSIM.team(k).p[i].booked = true; } catch (e) {}
            });
        });
        return r;
    };

    // ── l'écran quitté ──
    // Android ferme souvent le jeu dès qu'on passe à une autre appli : à la réouverture, on retrouve
    // l'écran où l'on était (avant-match et compositions compris), sans intro. Valable 12 h.
    const SKEY = () => 'AECM_Screen_' + SaveStore.SLOT;
    let restored = false;
    function saveScreen(a) {
        if (!restored || !a || !a.userClubName || a._friendly26) return;
        const v = document.querySelector('[id^="view-"]:not(.hidden-view)');
        const pm = !a.liveMatch && a._pendingMatch ? (document.getElementById('lineups') ? 'lineups' : document.getElementById('pm-report') ? 'report' : '') : '';
        put(SKEY(), { t: Date.now(), club: a.userClubName, season: a.currentSeason || 1, matchday: a.matchday, view: v ? v.id.slice(5) : 'dashboard', pm });
    }
    function openScreen(a) {
        const S = get(SKEY());
        if (!S || Date.now() - S.t > 432e5 || S.club !== a.userClubName || read()) return;
        if (S.view && S.view !== 'dashboard' && S.view !== 'match' && document.getElementById('view-' + S.view)) a.switchView(S.view);
        if (!S.pm || S.season !== (a.currentSeason || 1) || S.matchday !== a.matchday) return;
        const f = a.fixtures.find(x => x.home && x.away && !x.played && x.matchday === a.matchday && (x.home.isUser || x.away.isUser));
        if (!f) return;
        // la conférence de presse d'un grand match a déjà eu lieu
        try { const i = a.bigMatchInfo && a.bigMatchInfo({ home: f.home, away: f.away, isCAF: !!(f.type && f.type.startsWith('CAF')), fixture: f }); if (i) a._pressDone = i.key; } catch (e) {}
        a.startSimulationSequence();
        if (S.pm === 'lineups' && a._pendingMatch && !document.getElementById('lineups')) a.showLineups();
    }
    const scr = setInterval(() => {
        const a = window.app; if (!a) return;
        clearInterval(scr);
        try { if (a.userClubName) openScreen(a); } catch (e) { console.warn('[reprise26] écran', e); }
        restored = true; window.AECMScreenReady = true;
    }, 60);
    ['switchView', 'showPreMatchReport', 'showLineups', 'closeLineups', 'closePreMatchReport'].forEach(n => {
        const o = G[n]; if (!o) return;
        G[n] = function () { const r = o.apply(this, arguments); if (restored) setTimeout(() => saveScreen(this), 400); return r; };
    });
    document.addEventListener('visibilitychange', () => { if (document.hidden) saveScreen(window.app); });
    window.addEventListener('pagehide', () => saveScreen(window.app));

    function find(a, S) {
        if (!S || S.v !== 1 || S.club !== a.userClubName || S.season !== (a.currentSeason || 1) || S.matchday !== a.matchday) return null;
        return (a.fixtures || []).find(f => f.home && f.away && !f.played && fxKey(f) === S.fx) || null;
    }

    function resume(a, S, f) {
        tried = (S.tried || 0) + 1;
        S.tried = tried; write(S);                                     // si la reprise plante deux fois, on n'insiste pas
        a.userTactics = Object.assign({}, a.userTactics, S.tactics);
        if (S.setPieces) a.setPieces = S.setPieces;
        const isCAF = !!(f.type && f.type.startsWith('CAF'));
        try { const i = a.bigMatchInfo && a.bigMatchInfo({ home: f.home, away: f.away, isCAF, fixture: f }); if (i) a._galaDone = i.key; } catch (e) {}   // pas de cérémonie au milieu du match
        const others = a.fixtures.filter(x => !x.played && x.matchday === a.matchday && x !== f);
        resuming = S;
        try { a.runLiveMatch(f.home, f.away, others, isCAF, f); }
        finally { resuming = null; }
        const lm = a.liveMatch; if (!lm) return;
        lm._fresh26 = 1;
        // causerie ouverte au moment de quitter : on rejoue la minute de la pause pour la retrouver
        if (S.paused) { lm.minute--; lm.talkDone = false; }
        // dernière minute déjà passée : la rejouer mène au coup de sifflet, à la prolongation ou aux tirs au but
        if (lm.minute >= lm.maxMinute) lm.minute = lm.maxMinute - 1;
        document.getElementById('live-score').innerText = lm.homeScore + ' - ' + lm.awayScore;
        document.getElementById('live-time').innerText = lm.minute > 0 ? a.matchClock() : "0'";
        document.getElementById('live-commentary').innerHTML = S.feed || '';
        a.updateLiveStatus();
        try { a.pushSimFatigue(); a.push3DNumbers && a.push3DNumbers(); a.refreshMatchPanels(true); } catch (e) {}
    }

    function panel(a, S, f) {
        const el = document.createElement('div'); el.id = 'r26';
        const cr = n => { try { return clubCrestSVG(n); } catch (e) { return ''; } };
        el.innerHTML = `<div class="r26-box"><small>${T('Match en cours')} · <bdi dir="ltr">${esc(S.clock)}</bdi></small>
            <div class="r26-sc"><i>${cr(S.home)}</i><b dir="ltr">${S.hs} - ${S.as}</b><i>${cr(S.away)}</i></div>
            <p>${esc(S.home)} – ${esc(S.away)}</p>
            <button type="button">${T('Reprendre le match')}</button></div>`;
        el.querySelector('button').onclick = () => { el.remove(); try { resume(a, S, f); } catch (e) { console.error('[reprise26]', e); clear(); location.reload(); } };
        document.body.appendChild(el);
    }

    // au lancement, dès que l'écran est libre
    let n = 0;
    const boot = setInterval(() => {
        const a = window.app;
        if (++n > 600) return clearInterval(boot);
        if (!a) return;
        if (a.liveMatch) return clearInterval(boot);
        const S = read(); if (!S) return a.userClubName ? clearInterval(boot) : undefined;
        if (!a.userClubName) return;
        const f = find(a, S);
        if (!f || (S.tried || 0) >= 2) { clear(); return clearInterval(boot); }
        const splash = document.getElementById('aecm-splash');
        if (document.getElementById('sm-intro') || (splash && splash.offsetParent !== null) || (window.AECMCalm && !AECMCalm())) return;
        clearInterval(boot);
        panel(a, S, f);
    }, 400);

    window.AECMReprise = { read, snap: () => snap(window.app) };

    const s = document.createElement('style');
    s.textContent = `#r26{position:fixed;inset:0;z-index:9985;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(10,14,23,.92);color:#fff;text-align:center;font-family:Inter,sans-serif}
.r26-box{width:min(420px,100%);padding:20px;border-radius:18px;background:#1f2937}
.r26-box small{font:800 12px Inter,sans-serif;color:#f97316}
.r26-sc{display:flex;align-items:center;justify-content:center;gap:18px;margin:12px 0 6px}
.r26-sc i{width:56px;height:62px}.r26-sc svg{width:100%;height:100%}
.r26-sc b{font:600 54px/1 Teko,sans-serif}
.r26-box p{margin:0 0 16px;font:600 13px/1.4 Inter,sans-serif;color:#cbd5e1}
.r26-box button{width:100%;min-height:48px;border:0;border-radius:12px;background:#f97316;color:#fff;font:800 14px Inter,sans-serif}`;
    document.head.appendChild(s);
})();
