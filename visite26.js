/* =====================================================================
 * AECM — visite26.js (1.0.56)
 * Fiche d'un club : son stade en 3D, visité section par section, et son histoire.
 * Ouverte depuis l'effectif d'un club (classement, recherche), le rapport d'avant-match et le Campus.
 * Le palmarès de chaque ligue depuis sa création est tiré une seule fois et gardé dans la sauvegarde
 * (ext26.past) ; tout ce qui suit vient des vraies saisons du joueur (history, h2h).
 * La 3D est la scène à part du Campus (Match3D.stadiumPreview) : le match n'est pas touché.
 * ===================================================================== */
(function () {
    'use strict';
    if (typeof GameManager === 'undefined') return;
    const G = GameManager.prototype, $ = id => document.getElementById(id);
    const T = s => (typeof window.t === 'function' ? window.t(s) : s);
    const TF = (s, v) => T(s).replace(/\{(\w+)\}/g, (_, k) => v[k]);
    const esc = s => String(s == null ? '' : s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
    const num = n => Number(n).toLocaleString('fr-FR');

    // Palmarès complet, saison par saison, depuis la création de chaque ligue (année inventée) jusqu'à
    // l'arrivée du joueur : tiré une fois selon la force des clubs, avec des périodes de domination,
    // puis gardé. won[i] et cup[i] = club titré l'année from + i (rang dans clubs).
    function past(app, lid) {
        const x = app.x26(), all = x.past || (x.past = {});
        if (all[lid]) return all[lid];
        const own = x.myClub && x.myClub.name, clubs = app.globalData[lid].standings.filter(c => c.name !== own);
        const rnd = crestRng(crestSeed(lid + '#past')), now = SEASON_BASE_YEAR + (app.currentSeason || 1) - 1;
        const from = (/_D2$/.test(lid) ? 1975 : 1952) + Math.floor(rnd() * 16), p = { from, clubs: clubs.map(c => c.name), won: [], cup: [] };
        const w = clubs.map(c => Math.pow(Math.max(1, (c.force || 60) - 55), 2.6) * (0.6 + rnd() * 0.8));
        const draw = last => {
            const k = w.map((v, i) => (i === last ? v * 2.6 : v)); let q = rnd() * k.reduce((a, b) => a + b, 0), i = 0;
            while (i < k.length - 1 && (q -= k[i]) > 0) i++; return i;
        };
        // les saisons déjà jouées par le joueur viennent de history, pas du tirage
        const first = Math.min(now, SEASON_BASE_YEAR + Math.min(...(app.history || []).filter(h => (h.champions || {})[lid]).map(h => h.season), app.currentSeason || 1) - 1);
        for (let y = from; y < first; y++) { p.won.push(draw(p.won[p.won.length - 1])); p.cup.push(draw(-1)); }
        return (all[lid] = p);
    }
    // toutes les saisons de la ligue, la plus récente d'abord : [année, club]
    function champions(app, lid, p) {
        const l = p.won.map((c, i) => [p.from + i, p.clubs[c]]);
        [...(app.history || [])].reverse().forEach(h => { const c = (h.champions || {})[lid]; if (c) l.push([SEASON_BASE_YEAR + h.season - 1, c]); });
        return l.reverse();
    }
    function data(app, name) {
        const lid = app.clubLeagueId(name), club = app.clubByName(name); if (!club) return null;
        const x = app.x26(), mine = !!(x.myClub && x.myClub.name === name), p = past(app, lid);
        const base = (window.CUSTOM_CLUBS[name] || {}).base || name, all = champions(app, lid, p), titles = all.filter(e => e[1] === name).map(e => e[0]);
        const won = titles.length, me = p.clubs.indexOf(name), cups = p.cup.map((c, i) => (c === me ? p.from + i : 0)).filter(Boolean), cup = cups.length;
        const st = app.globalData[lid].standings, rank = [...st].sort((a, b) => b.points - a.points || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf).findIndex(c => c.name === name) + 1;
        const hist = app.history || [], since = [];
        hist.forEach(h => {
            if (Object.values(h.champions || {}).includes(name)) since.push(TF('Saison {n} : champion', { n: h.season }));
            if (h.cafWinner === name) since.push(TF('Saison {n} : vainqueur de la Ligue Elite Africaine', { n: h.season }));
            if (h.userClubName === name && h.userRank) since.push(TF('Saison {n} : {r}e avec toi', { n: h.season, r: h.userRank }));
        });
        const top = Math.max(...st.map(c => all.filter(e => e[1] === c.name).length));
        const story = mine ? 'Tout nouveau club : son histoire commence avec toi.'
            : won && won === top ? 'Le géant du championnat : personne n’a gagné plus de titres que lui.'
            : won >= 5 ? 'Un club historique, habitué à jouer le titre.'
            : won ? 'Il a déjà été champion et rêve de recommencer.'
            : cup ? 'Une équipe de coupe : redoutable sur un seul match.'
            : 'Un club de quartier qui attend toujours son premier trophée.';
        const best = [...(club.squad || [])].sort((a, b) => b.ovr - a.ovr)[0];
        return { lid, club, won, cup, rank, since, story, best, played: st.some(c => c.played > 0 || c.points > 0), all, titles, from: p.from,
            // jamais fondé après son premier trophée
            founded: mine ? null : Math.min(p.from + clubSeed(base) % 30, ...titles, ...cups) - 2 - clubSeed(base) % 9, st: app.stadiumOf(name), league: app.globalData[lid].name };
    }

    const SPOTS = [['', 'Vue d’ensemble'], ['entree', 'Entrée'], ['tribune', 'Tribune principale'], ['virage', 'Virage'], ['but', 'Derrière le but'], ['banc', 'Banc de touche'], ['rond', 'Rond central']];
    let seq = 0;
    function close() { seq++; const e = $('f26'); if (!e) return; e.remove(); if (window.Match3D && Match3D.stopStadium) Match3D.stopStadium();
        const c = $('campus-stadium'); if (c && c.offsetParent && app.mountCampusStadium) app.mountCampusStadium(app._campusTod); }
    function open(name) {
        const d = window.app && data(app, name); if (!d) return;
        close();
        const el = document.createElement('div'); el.id = 'f26';
        const kpi = (v, l) => `<div><b>${v}</b><span>${T(l)}</span></div>`;
        el.innerHTML = `<div class="f26-view"><div class="f26-3d"></div><p class="f26-wait">${T('Chargement du stade...')}</p>
                <div class="f26-top"><i>${clubCrestSVG(name)}</i><div><h3>${esc(name)}</h3><span>${esc(d.st.name)} · ${TF('{cap} places', { cap: num(d.st.capacity) })}</span></div></div>
                <div class="f26-spots">${SPOTS.map(([k, l], i) => `<button type="button" data-s="${k}"${i ? '' : ' class="is-on"'}>${T(l)}</button>`).join('')}</div></div>
            <div class="f26-side"><div class="f26-head"><h4>${T('Histoire du club')}</h4><button type="button" data-x aria-label="${T('Fermer')}">✕</button></div><div class="f26-body">
                <p>${T(d.story)}</p>
                <div class="f26-kpi">${kpi(d.founded || '—', 'Fondé en')}${kpi(d.won, 'Championnats')}${kpi(d.cup, 'Coupes')}</div>
                <h5>${T('Cette saison')}</h5>
                <ul><li>${esc(T(d.league))}${d.played ? ' · ' + TF('{r}e au classement', { r: d.rank }) : ''}</li><li>${T('Force')} ${d.club.force}</li>${d.best ? `<li>${T('Joueur vedette')} : ${esc(d.best.name)}</li>` : ''}</ul>
                <h5>${T('Depuis ton arrivée')}</h5>
                <ul>${d.since.length ? d.since.slice(0, 12).map(s => `<li>${s}</li>`).join('') : `<li>${T('Aucun titre pour le moment.')}</li>`}</ul>
                ${name === app.userClubName ? '' : `<h5>${T('Contre toi')}</h5>${app.headToHeadHTML(name)}`}
                ${d.titles.length ? `<h5>${T('Ses titres de champion')}</h5><p>${d.titles.join(' · ')}</p>` : ''}
                <h5>${TF('Tous les champions depuis la création en {n}', { n: d.from })}</h5>
                <ul>${d.all.map(([y, n]) => `<li${n === name ? ' class="is-me"' : ''}><i>${y}</i>${esc(n)}</li>`).join('')}</ul>
            </div></div>`;
        el.onclick = e => {
            if (e.target.closest('[data-x]')) return close();
            const b = e.target.closest('[data-s]'); if (!b) return;
            el.querySelectorAll('[data-s]').forEach(q => q.classList.toggle('is-on', q === b));
            if (window.Match3D && Match3D.stadiumView) Match3D.stadiumView(b.dataset.s);
        };
        document.body.appendChild(el);
        const my = ++seq, box = el.querySelector('.f26-3d'), wait = el.querySelector('.f26-wait');
        const off = () => { if (my === seq) { wait.textContent = T('La vue 3D n’est pas disponible sur ce téléphone.'); el.querySelector('.f26-spots').remove(); } };
        // la fiche s'affiche d'abord, la 3D ensuite
        setTimeout(() => {
            if (my !== seq) return;
            if (!window.Match3D || !Match3D.stadiumPreview) return off();
            Match3D.stadiumPreview(box, { club: name, capacity: d.st.capacity, name: d.st.name, weather: 'clear', fill: 0.85,
                design: window.app && name === app.userClubName ? app.activeStadium : '' })
                .then(ok => { if (my !== seq) return; if (!ok) return off(); wait.remove(); const on = el.querySelector('.f26-spots .is-on'); if (on && on.dataset.s) Match3D.stadiumView(on.dataset.s); }, off);
        }, 60);
    }

    // ── les portes d'entrée ──
    const btn = (name, label) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'f26-open'; b.textContent = T(label); b.onclick = () => open(name); return b; };
    const _sq = G.showTeamSquad;
    G.showTeamSquad = function (name) {
        const r = _sq.apply(this, arguments);
        try { const l = $('modal-squad-list'); if (l && this.clubByName(name)) l.prepend(btn(name, 'Stade et histoire')); } catch (e) {}
        return r;
    };
    const _h2h = G.headToHeadHTML;
    G.headToHeadHTML = function (name) {
        const h = _h2h.apply(this, arguments);
        // dans le rapport d'avant-match seulement (la fiche elle-même affiche aussi ce bilan)
        return this._f26pm ? h + `<button type="button" class="f26-open" data-f26="${esc(name)}">${T('Stade et histoire')}</button>` : h;
    };
    ['showPreMatchReport', 'openPreMatchReport', 'renderPreMatchReport'].filter(k => G[k]).forEach(k => {
        const _pm = G[k];
        G[k] = function () { this._f26pm = true; try { return _pm.apply(this, arguments); } finally { this._f26pm = false; } };
    });
    document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-f26]'); if (b) { e.stopPropagation(); open(b.dataset.f26); } }, true);
    const _cs = G.mountCampusStadium;
    G.mountCampusStadium = function () {
        const r = _cs.apply(this, arguments), bar = $('campus-stadium-tod');
        if (bar && !bar.querySelector('.f26-open')) bar.appendChild(btn(this.userClubName, 'Visiter'));
        return r;
    };

    window.AECMVisite = { open, close };

    const st = document.createElement('style');
    st.textContent = `#f26{position:fixed;inset:0;z-index:10060;display:grid;grid-template-columns:minmax(0,1fr) 300px;background:#111827;color:#fff;font-family:Inter,sans-serif;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)}
.f26-view{position:relative;min-width:0;min-height:0;overflow:hidden}.f26-3d{position:absolute;inset:0}
.f26-wait{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:20px;margin:0;text-align:center;font:600 13px Inter,sans-serif;color:#cbd5e1}
.f26-top{position:absolute;top:10px;inset-inline:10px;display:flex;align-items:center;gap:10px;pointer-events:none}
.f26-top>div{min-width:0;padding:6px 12px;border-radius:10px;background:rgba(17,24,39,.78)}
.f26-top i{flex:none;width:42px;height:42px}.f26-top svg{display:block;width:100%;height:100%}
.f26-top h3{margin:0;font:600 23px/1.05 Teko,Inter,sans-serif;text-transform:uppercase;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.f26-top span{display:block;font:500 11px/1.3 Inter,sans-serif;color:#cbd5e1}
.f26-spots{position:absolute;bottom:0;inset-inline:0;display:flex;gap:6px;padding:10px;overflow-x:auto;scrollbar-width:none}.f26-spots::-webkit-scrollbar{display:none}
.f26-spots button{flex:none;min-height:42px;padding:8px 13px;border:0;border-radius:10px;background:rgba(17,24,39,.86);color:#fff;font:700 12px Inter,sans-serif}
.f26-spots .is-on{background:#f97316}
.f26-side{display:flex;flex-direction:column;min-height:0;background:#1f2937}
.f26-head{flex:none;display:flex;align-items:center;justify-content:space-between;padding:6px 6px 6px 16px}
.f26-head h4{margin:0;font:600 24px/1 Teko,Inter,sans-serif;text-transform:uppercase}
.f26-head button{width:44px;height:44px;border:0;border-radius:10px;background:#374151;color:#fff;font:700 15px Inter,sans-serif}
.f26-body{flex:1;min-height:0;overflow-y:auto;padding:6px 16px 20px;-webkit-overflow-scrolling:touch}
.f26-body p{margin:0 0 12px;font:500 13px/1.45 Inter,sans-serif;color:#e2e8f0}
.f26-kpi{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}.f26-kpi div{padding:8px 4px;border-radius:10px;background:#111827;text-align:center}
.f26-kpi b{display:block;font:600 24px/1 Teko,Inter,sans-serif;color:#f97316}.f26-kpi span{font:600 10px/1.2 Inter,sans-serif;color:#cbd5e1}
.f26-body h5{margin:16px 0 6px;font:700 12px Inter,sans-serif;color:#94a3b8}
.f26-body ul{margin:0;padding:0;list-style:none}.f26-body li{padding:5px 0;font:600 13px/1.3 Inter,sans-serif}.f26-body li.is-me{color:#f97316}.f26-body li i{display:inline-block;width:48px;font-style:normal;color:#94a3b8}
.f26-open{display:inline-flex;align-items:center;justify-content:center;min-height:36px;margin:6px 0 0;padding:6px 14px;border:0;border-radius:10px;background:#f97316;color:#fff;font:800 12px Inter,sans-serif;cursor:pointer}
#modal-squad-list .f26-open{flex:none;min-height:42px;margin:0}
#campus-stadium-tod .f26-open{min-height:0;margin:0;padding:4px 10px;font-size:10px}
@media (orientation:portrait){#f26{grid-template-columns:none;grid-template-rows:52% minmax(0,1fr)}}`;
    document.head.appendChild(st);
})();
