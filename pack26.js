/* =====================================================================
 * AECM — pack26.js (1.0.56)
 * Éditeur facultatif : le joueur renomme ligues, clubs, stades et joueurs, change couleurs et
 * écussons (dessins du jeu uniquement, aucune image importée), envoie son pack dans un fichier
 * et peut en importer un. Aucun serveur, et le jeu ne fournit aucun pack.
 *
 * Pack (localStorage AECM_PACK) : { aecm26pack:1, leagues:{id:nom}, clubs:{nom d'origine:{n,spec}},
 *   players:{nom d'origine du club:[{k,pos,n}]} }.
 * Le nom d'un club sert de clé partout : à la lecture d'une carrière (loadGame, app.js), migrate()
 * remplace les noms dans toute la sauvegarde. ext26.packNames dit quels noms la carrière porte déjà,
 * ce qui permet de changer de pack ou de revenir aux noms d'origine sans rien perdre.
 * ===================================================================== */
(function () {
    'use strict';
    if (typeof GameManager === 'undefined' || !window.AECMClub) return;
    const G = GameManager.prototype, KEY = 'AECM_PACK', reg = window.CUSTOM_CLUBS;
    const T = s => (typeof window.t === 'function' ? window.t(s) : s);
    const TF = (s, v) => T(s).replace(/\{(\w+)\}/g, (_, k) => v[k]);
    const esc = s => String(s == null ? '' : s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
    const clean = AECMClub.clean, NMAX = 24, D2 = ' — D2';
    const copy = o => JSON.parse(JSON.stringify(o));
    const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
    const ORIG = LEAGUES.map(l => ({ id: l.id, name: l.name, clubs: l.clubs.slice() }));
    const RP = Object.assign({}, REAL_PLAYERS);
    const empty = () => ({ aecm26pack: 1, leagues: {}, clubs: {}, players: {} });

    // ── un pack vient peut-être d'un inconnu : on ne garde que ce qui est connu et propre ──
    const HEX = /^#[0-9a-f]{6}$/i, int = (v, max) => (Number.isInteger(v) && v >= 0 && v <= max ? v : 0);
    const cleanSpec = s => {
        if (!s || !HEX.test(s.c1) || !HEX.test(s.c2)) return null;
        const o = { ini: clean(s.ini, 4).trim().toUpperCase(), c1: s.c1, c2: s.c2, shape: int(s.shape, CREST_SHAPES.length - 1), pattern: int(s.pattern, 4), motif: int(s.motif, 3),
            kit: KIT_PATTERNS.includes(s.kit) ? s.kit : 'solid', stadium: clean(s.stadium, 30).trim() };
        if (HEX.test(s.k1) && HEX.test(s.k2)) { o.k1 = s.k1; o.k2 = s.k2; }
        return o;
    };
    const plain = o => (o && typeof o === 'object' && !Array.isArray(o) ? o : {});
    function sanitize(raw) {
        const p = empty();
        if (!raw || raw.aecm26pack !== 1) return null;
        ORIG.forEach(l => { const v = plain(raw.leagues)[l.id]; if (typeof v === 'string') { const n = clean(v, 34).trim(); if (n.length >= 3 && n !== l.name) p.leagues[l.id] = n; } });
        const used = new Set(ORIG.flatMap(l => l.clubs).filter(c => !has(plain(raw.clubs), c)).map(c => c.toLowerCase()));
        Object.keys(plain(raw.clubs)).slice(0, 600).forEach(o => {
            const c = plain(raw.clubs[o]); if (o !== clean(o, 40) || o === '__proto__') return;
            let n = clean(c.n, NMAX).trim(); if (n.length < 3 || used.has(n.toLowerCase())) n = o;
            used.add(n.toLowerCase());
            const s = cleanSpec(c.spec);
            if (n !== o || s) p.clubs[o] = { n, spec: s };
        });
        Object.keys(plain(raw.players)).slice(0, 600).forEach(o => {
            const a = raw.players[o]; if (!Array.isArray(a) || o !== clean(o, 40) || o === '__proto__') return;
            const l = a.slice(0, 40).filter(e => e && typeof e.n === 'string' && /^(GB|DEF|MIL|ATT)$/.test(e.pos) && /^[\w-]{1,40}$/.test(e.k)).map(e => ({ k: e.k, pos: e.pos, n: clean(e.n, 28).trim() })).filter(e => e.n.length >= 2);
            if (l.length) p.players[o] = l;
        });
        return p;
    }
    let pack = empty();
    try { pack = sanitize(JSON.parse(localStorage.getItem(KEY) || 'null')) || empty(); } catch (e) {}
    const nameOf = o => (pack.clubs[o] ? pack.clubs[o].n : o);
    const wantNames = () => { const m = {}; Object.keys(pack.clubs).forEach(o => { if (pack.clubs[o].n !== o) m[o] = pack.clubs[o].n; }); return m; };
    const applySpecs = () => Object.keys(pack.clubs).forEach(o => { if (pack.clubs[o].spec) reg[pack.clubs[o].n] = Object.assign({ base: o }, pack.clubs[o].spec); });

    // ── nouvelles parties : les listes du jeu portent directement les noms du pack (avant bootGame) ──
    ORIG.forEach((l, i) => { LEAGUES[i].name = pack.leagues[l.id] || l.name; LEAGUES[i].clubs = l.clubs.map(nameOf); });
    Object.keys(RP).forEach(k => { delete REAL_PLAYERS[k]; });
    Object.keys(RP).forEach(k => { REAL_PLAYERS[nameOf(k)] = RP[k]; });
    applySpecs();

    // ── noms des joueurs : retrouvés par identifiant ; dans la carrière d'un autre, donnés au même poste ──
    const g = (p, a, b) => (p[a] !== undefined ? p[a] : p[b]);
    const setName = (p, v) => { if (p.n !== undefined) p.n = v; else p.name = v; };
    function applyPlayers(world, done) {
        const byKey = {}, byId = {}, clubs = {}, ren = { id: {}, name: {} }, count = {}, wanted = new Set();
        const back = {}; Object.keys(pack.clubs).forEach(o => { back[pack.clubs[o].n] = o; });
        Object.values(world || {}).forEach(l => (l.standings || []).forEach(c => {
            clubs[back[c.name] || c.name] = c;
            (c.squad || []).forEach(p => { const n = g(p, 'n', 'name'); count[n] = (count[n] || 0) + 1; byId['p' + g(p, 'i', 'id')] = p; if (p.nk26) byKey[p.nk26] = p; });
        }));
        const change = (p, v) => {
            const old = g(p, 'n', 'name'); if (old === v) return;
            setName(p, v); ren.id[g(p, 'i', 'id')] = v; if (count[old] === 1) ren.name[old] = v;
        };
        const all = Object.keys(pack.players).flatMap(o => pack.players[o].map(e => ({ o, e })));
        all.forEach(x => wanted.add(x.e.k));
        // joueurs retirés du pack : leur nom d'origine revient
        Object.values(byId).forEach(p => { if (p.nk26 && !wanted.has(p.nk26)) { change(p, p.no26); delete p.nk26; delete p.no26; } });
        const give = (p, e) => { if (!p.nk26) { p.nk26 = e.k; p.no26 = g(p, 'n', 'name'); } change(p, e.n); done[e.k] = 1; };
        const rest = all.filter(x => { const p = byKey[x.e.k] || byId[x.e.k]; if (p) give(p, x.e); return !p && !done[x.e.k]; });
        rest.forEach(({ o, e }) => {
            const p = ((clubs[o] || {}).squad || []).filter(q => !q.nk26 && g(q, 'p', 'position') === e.pos).sort((a, b) => g(b, 'o', 'ovr') - g(a, 'o', 'ovr'))[0];
            if (p) give(p, e);
        });
        Object.keys(done).forEach(k => { if (!wanted.has(k)) delete done[k]; });
        return ren;
    }

    // ── une carrière enregistrée prend les noms du pack ──
    function renamer(map, present, ren) {
        const texts = Object.keys(map).filter(k => k.length >= 8 && k.includes(' '));
        // les autres clubs sont dans la liste aussi : « Union Nord » n'est pas touché par « Union »
        const list = texts.length ? texts.concat([...present].filter(n => !has(map, n))).sort((a, b) => b.length - a.length).map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) : null;
        const re = list && new RegExp('(^|[^\\p{L}\\p{N}])(' + list.join('|') + ')(?![\\p{L}\\p{N}])', 'gu');
        // « Domicile|Extérieur|1|LEAGUE » : clé de match composée
        const str = s => (s.includes('|') && s.length < 120 ? s.split('|').map(word).join('|') : word(s));
        const word = s => (has(map, s) ? map[s] : has(ren.name, s) ? ren.name[s] : re && s.length > 8 ? s.replace(re, (m, a, b) => a + (texts.includes(b) ? map[b] : b)) : s);
        return function walk(o) {
            if (typeof o === 'string') return str(o);
            if (Array.isArray(o)) { for (let i = 0; i < o.length; i++) o[i] = walk(o[i]); return o; }
            if (!o || typeof o !== 'object') return o;
            const keys = Object.keys(o), moved = keys.some(k => has(map, k)), out = moved ? {} : o;
            keys.forEach(k => { out[has(map, k) ? map[k] : k] = k === 'packNames' || k === 'packDone' || k === 'nk26' || k === 'no26' ? o[k] : walk(o[k]); });
            if (out.playerId && out.playerName && ren.id[out.playerId]) out.playerName = ren.id[out.playerId];
            return out;
        };
    }
    function migrate(raw) {
        try {
            let data = JSON.parse(raw);
            const x = data.ext26 || {}, cur = x.packNames || {}, want = wantNames(), done = x.packDone || {};
            const used = Object.keys(want).length || Object.keys(cur).length || Object.keys(done).length || Object.keys(pack.leagues).length || Object.keys(pack.players).length || x.packLeagues;
            if (!used) return data;
            const present = new Set(Object.values(data.globalData || {}).flatMap(l => (l.standings || []).map(c => c.name)));
            const map = {}, now = {};
            uniq(Object.keys(cur).concat(Object.keys(want))).forEach(o => {
                const from = cur[o] || o; let to = want[o] || o;
                if (from !== to && present.has(to) && !has(cur, to) && !has(want, to)) to = from;      // déjà pris dans cette carrière
                if (from !== to) map[from] = to;
                if (to !== o) now[o] = to;
            });
            const ren = applyPlayers(relabel(data.globalData, map), done);
            if (Object.keys(map).length || Object.keys(ren.id).length) {
                const walk = renamer(map, present, ren);
                // clubs et joueurs portent déjà leur nouveau nom (relabel, applyPlayers) : on traite le reste
                const gd = data.globalData; data.globalData = null;
                data = walk(data); data.globalData = gd;
                Object.values(gd).forEach(l => Object.keys(l).forEach(k => {
                    if (k !== 'standings') { l[k] = walk(l[k]); return; }
                    l.standings.forEach(c => Object.keys(c).forEach(f => {
                        if (f === 'squad') (c.squad || []).forEach(p => { for (const z in p) if (typeof p[z] === 'string' && z !== 'n' && z !== 'name' && z !== 'no26' && has(map, p[z])) p[z] = map[p[z]]; });
                        else if (f !== 'name') c[f] = walk(c[f]);
                    }));
                }));
                aside(walk);
            }
            Object.keys(data.globalData).forEach(id => {
                const root = id.replace('_D2', ''), l = ORIG.find(z => z.id === root); if (!l) return;
                data.globalData[id].name = (pack.leagues[root] || l.name) + (id !== root ? D2 : '');
            });
            data.ext26 = data.ext26 || {};
            data.ext26.packNames = now; data.ext26.packDone = done; data.ext26.packLeagues = Object.keys(pack.leagues).length > 0;
            return data;
        } catch (e) { console.warn('[pack26]', e); return JSON.parse(raw); }
    }
    const uniq = a => [...new Set(a)];
    // les classements d'abord : applyPlayers cherche les clubs sous leur nouveau nom
    function relabel(world, map) { Object.values(world || {}).forEach(l => (l.standings || []).forEach(c => { if (has(map, c.name)) c.name = map[c.name]; })); return world; }
    // match interrompu et dernier écran (reprise26.js) : mêmes noms
    function aside(walk) {
        ['AECM_LiveMatch_', 'AECM_Screen_'].forEach(k => {
            k += SaveStore.SLOT;
            try {
                const b = window.AndroidBridge && AndroidBridge.readState ? AndroidBridge : null;
                const v = b ? b.readState(k) : localStorage.getItem(k); if (!v) return;
                const o = JSON.stringify(walk(JSON.parse(v)));
                if (b) b.keepState(k, o); else localStorage.setItem(k, o);
            } catch (e) {}
        });
    }

    const _load = G.loadGame;
    G.loadGame = function () { const r = _load.apply(this, arguments); applySpecs(); return r; };
    const _start = G.startGame;
    G.startGame = function () {
        const done = {};
        try { applyPlayers(this.globalData, done); } catch (e) { console.warn('[pack26]', e); }
        const r = _start.apply(this, arguments);
        const names = wantNames();
        if (Object.keys(names).length || Object.keys(done).length || Object.keys(pack.leagues).length) {
            Object.assign(this.x26(), { packNames: names, packDone: done, packLeagues: Object.keys(pack.leagues).length > 0 });
            this.saveGame();
        }
        return r;
    };
    // la deuxième division est créée plus tard, avec les noms d'origine
    const _d2 = G.ensureSecondDivision;
    G.ensureSecondDivision = function () {
        const id = this.d2Id(), had = !!(this.globalData && this.globalData[id]);
        const r = _d2.apply(this, arguments), l = !had && this.globalData && this.globalData[id];
        if (l) l.standings.forEach(c => { c.name = nameOf(c.name); });
        return r;
    };

    // ══ L'éditeur ══
    let d = null, lid = '', dirty = false;             // d : pack en cours de modification, appliqué par « Enregistrer »
    const $ = id => document.getElementById(id);
    // nom d'origine d'un club affiché dans la carrière
    const origins = () => { const m = {}, n = (app.ext26 && app.ext26.packNames) || {}; Object.keys(n).forEach(o => { m[n[o]] = o; }); return m; };
    const clubsOf = id => { const m = origins(); return app.globalData[id].standings.map(c => ({ o: m[c.name] || c.name, c })); };
    const shown = o => (d.clubs[o] ? d.clubs[o].n : o);
    const lookFor = x => (d.clubs[x.o] && d.clubs[x.o].spec) || AECMClub.look(x.c.name);
    const allNames = but => { const s = new Set(); ORIG.forEach(l => l.clubs.forEach(o => { if (o !== but) s.add(shown(o).toLowerCase()); })); Object.keys(app.globalData).forEach(id => clubsOf(id).forEach(x => { if (x.o !== but) s.add(shown(x.o).toLowerCase()); })); return s; };

    function open() {
        if (!window.app || !app.userClubName || app.liveMatch) return;
        d = copy(pack); dirty = false; lid = app.userLeagueId;
        const el = document.createElement('div'); el.id = 'k26';
        el.innerHTML = `<div class="k26-top"><h3>${T('Éditeur')}</h3><button type="button" class="is-ghost" data-a="import">${T('Importer un pack')}</button><button type="button" class="is-ghost" data-a="send">${T('Envoyer mon pack')}</button></div>
            <div class="k26-body"></div>
            <div class="k26-foot"><button type="button" class="is-flat" data-a="reset">${T('Noms d’origine')}</button><i></i><button type="button" class="is-ghost" data-a="close">${T('Annuler')}</button><button type="button" data-a="save">${T('Enregistrer')}</button></div>`;
        el.onclick = e => {
            const c = e.target.closest('[data-c]'); if (c) return editClub(+c.dataset.c);
            const a = e.target.closest('[data-a]'); if (!a) return;
            ({ close, save, send, import: load, reset() { d = empty(); dirty = true; paint(); app.showNotification(T('Noms d’origine remis. Touche « Enregistrer » pour les appliquer.')); } })[a.dataset.a]();
        };
        const old = $('k26'); if (old) old.remove();
        document.body.appendChild(el); paint();
    }
    function close() { const e = $('k26'); if (e) e.remove(); Object.keys(reg).forEach(k => { if (k[0] === '\u0002') delete reg[k]; }); d = null; }

    function paint() {
        const root = lid.replace('_D2', ''), l = ORIG.find(x => x.id === root) || ORIG[0], ids = [];
        ORIG.forEach(x => { if (app.globalData[x.id]) ids.push(x.id); if (app.globalData[x.id + '_D2']) ids.push(x.id + '_D2'); });
        const label = id => { const r = id.replace('_D2', ''); return (d.leagues[r] || T(ORIG.find(x => x.id === r).name)) + (id !== r ? D2 : ''); };
        const box = document.querySelector('#k26 .k26-body');
        box.innerHTML = `<p>${T('Renomme les ligues, les clubs, les stades et les joueurs. C’est facultatif : ta carrière continue. Tu es responsable des noms que tu choisis.')}</p>
            <div class="k26-lg"><div><label for="k26-l">${T('Ligue')}</label><select id="k26-l">${ids.map(id => `<option value="${id}"${id === lid ? ' selected' : ''}>${esc(label(id))}</option>`).join('')}</select></div>
            <div><label for="k26-n">${T('Nom de la ligue')}</label><input id="k26-n" maxlength="34" autocomplete="off" spellcheck="false" value="${esc(d.leagues[root] || T(l.name))}"></div></div>
            <div class="k26-list">${clubsOf(lid).map((x, i) => { const n = '\u0002' + i; reg[n] = Object.assign({}, lookFor(x)); if (!reg[n].ini) reg[n].ini = clubInitials(shown(x.o)); return `<button type="button" data-c="${i}"><span>${clubCrestSVG(n)}</span><b>${esc(shown(x.o))}</b></button>`; }).join('')}</div>`;
        $('k26-l').onchange = e => { lid = e.target.value; paint(); };
        $('k26-n').onchange = e => {
            const v = clean(e.target.value, 34).trim(); dirty = true;
            if (v.length < 3 || v === l.name || v === T(l.name)) delete d.leagues[root]; else d.leagues[root] = v;
            paint();
        };
    }

    function editClub(i) {
        const x = clubsOf(lid)[i], look = lookFor(x), names = allNames(x.o);
        AECMClub.open({
            title: T('Modifier le club'), sub: d.leagues[lid.replace('_D2', '')] || T(app.globalData[lid].name), max: NMAX, base: x.o,
            d: Object.assign({ name: shown(x.o), ini: '', stadium: '' }, look),
            taken: n => names.has(n.trim().toLowerCase()),
            players: () => editPlayers(x),
            onOk(name, spec) {
                delete spec.base; dirty = true;
                d.clubs[x.o] = { n: name, spec }; paint();
            }
        });
    }
    const keyOf = p => p.nk26 || 'p' + p.id;
    function editPlayers(x) {
        const list = (d.players[x.o] || []), el = document.createElement('div'); el.id = 'k26p';
        const sq = x.c.squad.slice().sort((a, b) => 'GB DEF MIL ATT'.indexOf(a.position) - 'GB DEF MIL ATT'.indexOf(b.position) || b.ovr - a.ovr);
        // un joueur transféré depuis reste rangé dans le club où il a été renommé
        const find = k => { for (const o in d.players) { const e = d.players[o].find(z => z.k === k); if (e) return { o, e }; } return null; };
        el.innerHTML = `<div class="k26-top"><h3>${T('Joueurs')} · ${esc(shown(x.o))}</h3></div><div class="k26-body"><div class="k26-pl">${sq.map((p, i) => { const f = find(keyOf(p)); return `<label><i>${T(p.position)} ${p.ovr}</i><input data-p="${i}" maxlength="28" autocomplete="off" spellcheck="false" value="${esc(f ? f.e.n : p.no26 || p.name)}"></label>`; }).join('')}</div></div>
            <div class="k26-foot"><i></i><button type="button" class="is-ghost" data-a="no">${T('Retour')}</button><button type="button" data-a="ok">${T('Valider')}</button></div>`;
        el.onclick = e => {
            const a = e.target.closest('[data-a]'); if (!a) return;
            if (a.dataset.a === 'ok') el.querySelectorAll('input').forEach(inp => {
                const p = sq[+inp.dataset.p], n = clean(inp.value, 28).trim(), k = keyOf(p), f = find(k), was = p.no26 || p.name;
                if (n.length < 2 || n === was) { if (f) { d.players[f.o] = d.players[f.o].filter(z => z.k !== k); if (!d.players[f.o].length) delete d.players[f.o]; dirty = true; } return; }
                if (f) { if (f.e.n !== n) { f.e.n = n; dirty = true; } } else { (d.players[x.o] = d.players[x.o] || []).push({ k, pos: p.position, n }); dirty = true; }
            });
            el.remove();
        };
        document.body.appendChild(el);
    }

    function save() {
        if (!dirty) return close();
        if (app.liveMatch) return;
        const p = sanitize(d); if (!p) return;
        try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) { app.showNotification(T('Mémoire pleine ! Impossible de sauvegarder.'), 'error'); return; }
        app.saveGame();
        try { sessionStorage.setItem('AECM_SLOT_PICKED', '1'); } catch (e) {}
        app.showNotification(T('Noms enregistrés. Le jeu se recharge.'), 'success');
        document.querySelectorAll('#k26 button').forEach(b => { b.disabled = true; });
        SaveStore.flush().then(() => setTimeout(() => location.reload(), 700));
    }

    // ── envoyer et importer : un fichier, choisi et envoyé par le joueur ──
    const FILE = 'AECM26-pack.json';
    function send() {
        const p = sanitize(d), b = window.AndroidBridge;
        if (!p || !(Object.keys(p.clubs).length + Object.keys(p.leagues).length + Object.keys(p.players).length)) return app.showNotification(T('Ton pack est vide : change d’abord un nom.'), 'error');
        const txt = JSON.stringify(p);
        try {
            if (b && b.sharePack) return b.sharePack(FILE, txt);
            const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'application/json' })); a.download = FILE; a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        } catch (e) { app.showNotification(T('Partage impossible. Réessaie.'), 'error'); }
    }
    let waiting = false;
    function load() {
        const b = window.AndroidBridge;
        if (b && b.importSave) { waiting = true; b.importSave(); return; }
        const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json';
        i.onchange = () => { const f = i.files[0]; if (f && f.size < 3e6) f.text().then(receive); else if (f) bad(); };
        i.click();
    }
    const bad = () => app.showNotification(T('Ce fichier n’est pas un pack AECM 26.'), 'error');
    function receive(txt) {
        let p = null;
        try { if (String(txt).length < 3e6) p = sanitize(JSON.parse(txt)); } catch (e) {}
        if (!p || !d) return bad();
        d = p; dirty = true; paint();
        app.showNotification(TF('Pack chargé : {n} clubs. Touche « Enregistrer » pour l’appliquer.', { n: Object.keys(p.clubs).length }), 'success');
    }
    const _imp = AECMSave.onImported;
    AECMSave.onImported = function (ok) {
        if (!waiting) return _imp.apply(this, arguments);
        waiting = false; if (!ok) return;
        let txt = null; try { txt = window.AndroidBridge.takeImportedSave(); } catch (e) {}
        receive(txt);
    };

    // ── Réglages › Éditeur ──
    const _rs = G.renderSettings;
    G.renderSettings = function () {
        const r = _rs.apply(this, arguments);
        try {
            const root = $('view-settings'), old = $('k26-panel'); if (old) old.remove();
            const at = root && ($('x26-review-panel') || [...root.querySelectorAll('.panel-glass')].pop());
            if (at) at.insertAdjacentHTML('beforebegin', `<div class="panel-glass rounded-2xl p-5 mb-4" id="k26-panel"><div class="sec-head"><span>${R3.art('kit', 'w-6 h-6')} ${T('Éditeur')}</span></div>
                <div class="st-pics">${clubCrestSVG(app.userClubName || 'Club')}${kitSVG(app.userClubName || 'Club')}<img src="img/r3/st_moderne.webp" alt=""></div>
                <button type="button" onclick="AECMPack.open()" class="w-full py-2.5 rounded-lg bg-brand-500 text-white text-[11px] font-bold uppercase tracking-widest">${T('Ouvrir l’éditeur')}</button></div>`);
        } catch (e) {}
        return r;
    };

    window.AECMPack = { open, close, migrate, sanitize, get: () => copy(pack) };

    const st = document.createElement('style');
    st.textContent = `#k26,#k26p{position:fixed;inset:0;z-index:9984;display:flex;flex-direction:column;background:#111827;color:#fff;font-family:Inter,sans-serif;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)}
#k26p{z-index:9986}
.k26-top,.k26-foot{flex:none;display:flex;align-items:center;gap:8px;padding:8px 14px;background:#1f2937}
.k26-top h3{flex:1;min-width:0;margin:0;font:600 28px/1 Teko,Inter,sans-serif;text-transform:uppercase;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.k26-foot i{flex:1}
#k26 .k26-top button,.k26-foot button{min-height:44px;padding:8px 16px;border:0;border-radius:10px;background:#f97316;color:#fff;font:800 12px Inter,sans-serif}
#k26 .k26-top .is-ghost,#k26 .k26-foot .is-ghost,#k26p .is-ghost{background:#374151}#k26 .k26-foot .is-flat{background:transparent;color:#cbd5e1}
#k26 button:disabled{opacity:.5}
.k26-body{flex:1;min-height:0;overflow-y:auto;padding:12px 14px 18px;-webkit-overflow-scrolling:touch}
.k26-body p{margin:0 0 10px;font:500 12px/1.4 Inter,sans-serif;color:#cbd5e1}
.k26-lg{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:12px}
.k26-lg label{display:block;margin-bottom:5px;font:700 11px Inter,sans-serif;color:#cbd5e1}
.k26-body input,.k26-body select{width:100%;min-width:0;min-height:44px;padding:8px 12px;border:0;border-radius:10px;background:#1f2937;color:#fff;font:700 14px Inter,sans-serif;outline:0}
.k26-body input:focus,.k26-body select:focus{background:#374151}
.k26-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:8px}
.k26-list button{display:flex;align-items:center;gap:10px;min-width:0;min-height:52px;padding:6px 10px;border:0;border-radius:12px;background:#1f2937;color:#fff;text-align:start}
.k26-list span{flex:none;width:36px;height:36px}.k26-list svg{display:block;width:100%;height:100%}
.k26-list b{min-width:0;font:700 13px/1.25 Inter,sans-serif;overflow-wrap:anywhere}
.k26-pl{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:8px}
.k26-pl label{display:flex;align-items:center;gap:8px}.k26-pl i{flex:none;width:58px;font:700 12px Inter,sans-serif;color:#94a3b8}
@media (orientation:portrait){.k26-top{flex-wrap:wrap}.k26-top h3{flex-basis:100%}#k26 .k26-top button{flex:1}#k26 .is-flat{padding:8px 4px}}`;
    document.head.appendChild(st);
})();
