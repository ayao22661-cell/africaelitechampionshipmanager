/* =====================================================================
 * AECM — club26.js (1.0.56)
 * Créer son propre club : nom, sigle, stade, couleurs, écusson, maillot, niveau de départ.
 * Proposé à l'étape 3 de « Nouveau contrat ». À la signature, le club prend la place du plus
 * faible de la ligue choisie (20 clubs, calendrier et divisions inchangés).
 * L'identité est rangée dans app.ext26.myClub (sauvegarde) et lue par clubCrestSVG, clubKit et
 * stadiumNameFor (app.js) à travers window.CUSTOM_CLUBS.
 * Charte : fonds ui-900/800/700, orange #f97316, Teko/Inter, aucune bordure.
 * ===================================================================== */
(function () {
    'use strict';
    if (typeof GameManager === 'undefined') return;
    const G = GameManager.prototype;
    const T = s => (typeof window.t === 'function' ? window.t(s) : s);
    const TF = (s, v) => T(s).replace(/\{(\w+)\}/g, (_, k) => v[k]);
    const $ = id => document.getElementById(id);
    const pick = a => a[Math.floor(Math.random() * a.length)];
    const KEY = 'AECM_MYCLUBS';                      // aperçu des deux carrières avant leur lecture (slots26.js)
    const NMAX = 22;
    const reg = window.CUSTOM_CLUBS;
    const mineReg = {};                              // clubs créés (l'éditeur, pack26.js, a son propre rangement)
    try { Object.assign(mineReg, JSON.parse(localStorage.getItem(KEY) || '{}')); Object.assign(reg, mineReg); } catch (e) {}

    const uniq = a => [...new Set(a)];
    const C1 = uniq(CREST_PALETTES.map(p => p[0])), C2 = uniq(CREST_PALETTES.map(p => p[1]));
    const KITS = KIT_PATTERNS;
    const LEVELS = [['small', 'Petit club', 'Effectif modeste : tout est à construire.'],
        ['solid', 'Club solide', 'Milieu de tableau : un bon équilibre.'],
        ['big', 'Grand club', 'Effectif fort : le titre est attendu.']];

    // un nom n'a ni balise, ni guillemet : il est affiché partout dans le jeu
    const clean = (s, n) => String(s || '').replace(/['`´]/g, '’').replace(/[^\p{L}\p{M}\p{N} .’-]/gu, '').replace(/\s+/g, ' ').trimStart().slice(0, n);
    const taken = name => {
        const n = name.trim().toLowerCase();
        if (LEAGUES.some(l => l.clubs.some(c => c.toLowerCase() === n))) return true;
        // clubs de deuxième division, créés à la signature
        return /^(fc|ac|sc|étoile|espoir|jeunesse|union|avenir|olympique|renaissance) (nord|sud|centre|est|ouest|lagune|plateau|savane|littoral|vallée|colline|fleuve|forêt|delta|haute-ville|basse-ville|port|gare|marché|campagne)$/.test(n);
    };
    const problem = d => {
        const n = d.name.trim();
        const other = ed ? ed.taken : taken;
        if (n.length < 3) return T('Donne un nom à ton club (3 lettres au moins).');
        if (other(n)) return T('Ce nom est déjà pris par un autre club.');
        return '';
    };
    const league = () => LEAGUES.find(l => l.id === ($('setup-league') || {}).value) || LEAGUES[0];
    const spec = d => Object.assign({ ini: (d.ini || clubInitials(d.name.trim() || 'Club')).toUpperCase(), c1: d.c1, c2: d.c2, shape: d.shape, pattern: d.pattern, motif: d.motif, kit: d.kit, stadium: d.stadium.trim() },
        d.k1 ? { k1: d.k1, k2: d.k2 } : null);     // k1, k2 : maillot d'origine d'un club de la ligue, tant qu'on ne change pas ses couleurs
    // identité d'un club telle que le jeu la tire de son nom (mêmes tirages que clubCrestSVG et clubKit)
    function look(name) {
        if (customClub(name)) { const o = Object.assign({}, customClub(name)); if (o.ini === clubInitials(name)) o.ini = ''; delete o.base; return o; }
        const r = crestRng(crestSeed(name)), p = CREST_PALETTES[Math.floor(r() * CREST_PALETTES.length)], k = CREST_PALETTES[crestSeed(name) % CREST_PALETTES.length];
        const o = { ini: '', c1: p[0], c2: p[1], shape: Math.floor(r() * CREST_SHAPES.length), pattern: Math.floor(r() * 5), motif: Math.floor(r() * 4), stadium: '', k1: k[0], k2: k[1] };
        o.kit = KIT_PATTERNS[Math.floor(crestRng(crestSeed(name + '#h'))() * KIT_PATTERNS.length)];
        return o;
    }

    function randomName() {
        const words = ['Étoile', 'Racing', 'Athletic', 'Union', 'Sporting', 'Stars', 'United', 'Rangers'];
        for (let i = 0; i < 40; i++) {
            const n = clean(pick(league().clubs).split(' ')[0] + ' ' + pick(words), NMAX);
            if (!taken(n)) return n;
        }
        return 'Étoile Africaine';
    }
    const randomLook = () => ({ c1: pick(C1), c2: pick(C2), shape: Math.floor(Math.random() * CREST_SHAPES.length), pattern: Math.floor(Math.random() * 5), motif: Math.floor(Math.random() * 4), kit: pick(KITS) });

    let made = null;      // club validé, pas encore signé
    let d = null;         // club en cours d'édition
    let ed = null;        // ouvert par l'éditeur (pack26.js) : { d, title, sub, max, taken, players, onOk }

    // ── l'écran de création ──
    // aperçus : des noms provisoires dans le registre, pour passer par les mêmes dessins que le jeu
    const ghost = (k, over) => { const n = '\u0001' + k; reg[n] = Object.assign(spec(d), over); return n; };
    const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.500l4.500 4.500L19 7.500"/></svg>';

    function open(o) {
        close(); ed = o && o.onOk ? o : null;
        d = ed ? Object.assign({ level: '' }, ed.d) : made ? Object.assign({}, made) : Object.assign({ name: '', ini: '', stadium: '', level: 'solid' }, randomLook());
        const max = ed ? ed.max : NMAX, head = ed ? ed.title : T('Créer mon club');
        const el = document.createElement('div'); el.id = 'c26';
        el.innerHTML = `<div class="c26-box" role="dialog" aria-label="${head}">
            <div class="c26-view">
                <div class="c26-art"><span class="c26-crest"></span><span class="c26-kit"></span></div>
                <b class="c26-name"></b><small class="c26-sub"></small>
                <button type="button" class="c26-dice" data-a="dice">${T('Au hasard')}</button>
            </div>
            <div class="c26-form">
                <h3>${head}</h3>
                <label for="c26-n">${T('Nom du club')}</label><input id="c26-n" maxlength="${max}" autocomplete="off" spellcheck="false" placeholder="${T('Ex. : Étoile du Lac')}">
                <div class="c26-two"><div><label for="c26-i">${T('Sigle')}</label><input id="c26-i" maxlength="4" autocomplete="off" spellcheck="false"></div>
                    <div><label for="c26-s">${T('Nom du stade')}</label><input id="c26-s" maxlength="30" autocomplete="off" spellcheck="false"></div></div>
                <label>${T('Couleur principale')}</label><div class="c26-row" data-k="c1"></div>
                <label>${T('Deuxième couleur')}</label><div class="c26-row" data-k="c2"></div>
                <label>${T('Forme de l’écusson')}</label><div class="c26-row is-pic" data-k="shape"></div>
                <label>${T('Motif de l’écusson')}</label><div class="c26-row is-pic" data-k="pattern"></div>
                <label>${T('Emblème')}</label><div class="c26-row is-pic" data-k="motif"></div>
                <label>${T('Maillot')}</label><div class="c26-row is-pic" data-k="kit"></div>
                ${ed ? '' : `<label>${T('Niveau de départ')}</label><div class="c26-lv"></div>`}
            </div>
            <div class="c26-foot"><p role="alert"></p>${ed ? `<button type="button" class="is-ghost" data-a="players">${T('Joueurs')}</button>` : ''}<button type="button" class="is-ghost" data-a="close">${T('Retour')}</button><button type="button" data-a="ok">${ed ? T('Valider') : T('Valider mon club')}</button></div></div>`;
        document.body.appendChild(el);
        $('c26-n').value = d.name; $('c26-i').value = d.ini; $('c26-s').value = d.stadium;
        const typed = (id, k, n) => $(id).addEventListener('input', e => {
            // écriture en cours (japonais, coréen, arabe) : on ne touche pas au champ
            if (!e.isComposing) { const v = clean(e.target.value, n); if (v !== e.target.value) e.target.value = v; }
            d[k] = clean(e.target.value, n); el.querySelector('.c26-foot p').textContent = ''; paint(k === 'ini' || k === 'name');
        });
        typed('c26-n', 'name', max); typed('c26-i', 'ini', 4); typed('c26-s', 'stadium', 30);
        el.onclick = e => {
            const o = e.target.closest('[data-v]');
            if (o) {
                const k = o.parentNode.dataset.k || 'level', v = o.dataset.v;
                d[k] = /^(shape|pattern|motif)$/.test(k) ? +v : v;
                if (k === 'c1' || k === 'c2') { delete d.k1; delete d.k2; }
                paint(true); return;
            }
            const a = (e.target.closest('[data-a]') || {}).dataset;
            if (!a) return;
            if (a.a === 'close') close();
            if (a.a === 'players') ed.players();
            if (a.a === 'dice') {
                Object.assign(d, randomLook()); delete d.k1; delete d.k2;
                if (!made && !ed && (!d.name || d.auto)) { d.name = randomName(); d.auto = true; $('c26-n').value = d.name; }
                paint(true);
            }
            if (a.a === 'ok') accept();
        };
        paint(true);
    }
    function close() { const e = $('c26'); if (e) e.remove(); Object.keys(reg).forEach(k => { if (k[0] === '\u0001') delete reg[k]; }); }

    function paint(all) {
        const el = $('c26'); if (!el) return;
        const s = spec(d), me = ghost('me', {});
        el.querySelector('.c26-crest').innerHTML = clubCrestSVG(me);
        el.querySelector('.c26-kit').innerHTML = kitSVG(me);
        el.querySelector('.c26-name').textContent = d.name.trim() || T('Mon club');
        el.querySelector('.c26-sub').textContent = ed ? ed.sub : T(league().name);
        $('c26-i').placeholder = clubInitials(d.name.trim() || 'Club');
        $('c26-s').placeholder = d.name.trim() ? stadiumNameFor(d.name.trim(), ed && ed.base) : '';
        if (!all) return;
        const row = (k, list, html, label) => {
            el.querySelector(`[data-k="${k}"]`).innerHTML = list.map((v, i) => `<button type="button" data-v="${v}" aria-pressed="${d[k] === v}" aria-label="${label} ${i + 1}" class="${d[k] === v ? 'is-on' : ''}">${html(v)}</button>`).join('');
        };
        const dot = v => `<i style="background:${v};color:${C1.includes(v) ? '#fff' : '#111827'}">${d.c1 === v || d.c2 === v ? CHECK : ''}</i>`;
        row('c1', C1, dot, T('Couleur principale')); row('c2', C2, dot, T('Deuxième couleur'));
        const small = k => v => clubCrestSVG(ghost(k + v, { [k]: v }));
        row('shape', CREST_SHAPES.map((_, i) => i), small('shape'), T('Forme de l’écusson'));
        row('pattern', [0, 1, 2, 3, 4], small('pattern'), T('Motif de l’écusson'));
        row('motif', [0, 1, 2, 3], small('motif'), T('Emblème'));
        row('kit', KITS, v => kitSVG(ghost('kit' + v, { kit: v })), T('Maillot'));
        if (!ed) el.querySelector('.c26-lv').innerHTML = LEVELS.map(l => `<button type="button" data-v="${l[0]}" class="${d.level === l[0] ? 'is-on' : ''}" aria-pressed="${d.level === l[0]}"><b>${T(l[1])}</b><span>${T(l[2])}</span></button>`).join('');
    }

    function accept() {
        const p = problem(d), el = $('c26');
        if (p) { el.querySelector('.c26-foot p').textContent = p; if (window.innerHeight > 500) $('c26-n').focus(); else $('c26-n').scrollIntoView({ block: 'center' }); return; }
        if (ed) { const s = spec(d), n = d.name.trim(), done = ed.onOk; if (!d.ini) s.ini = ''; close(); return done(n, s); }
        if (made) delete reg[made.name];
        d.name = d.name.trim(); d.auto = false;
        made = d; reg[made.name] = spec(made);
        close();
        app.updateSetupClubs();
    }

    // ── étape 3 de « Nouveau contrat » ──
    const mine = () => !!made && ($('setup-club') || {}).value === made.name;
    // le club le plus faible de la ligue laisse sa place
    const weakest = lid => ((app.globalData[lid] || {}).standings || []).reduce((a, c) => (!a || (c.force || 0) < (a.force || 0) ? c : a), null);
    const median = a => { const s = a.slice().sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
    function targetForce(lid, out) {
        const f = app.globalData[lid].standings.filter(c => c !== out).map(c => c.force || 65).sort((a, b) => b - a);
        return made.level === 'big' ? f[1] : made.level === 'small' ? f[f.length - 1] - 2 : median(f);
    }
    function button() {
        const box = $('setup-club-preview'); if (!box) return;
        let b = $('c26-open');
        if (!b) {
            b = document.createElement('button'); b.type = 'button'; b.id = 'c26-open'; b.onclick = open;
            box.insertAdjacentElement('afterend', b);
        }
        b.textContent = mine() ? T('Modifier mon club') : T('Créer mon propre club');
    }
    const _clubs = G.updateSetupClubs;
    G.updateSetupClubs = function () {
        const r = _clubs.apply(this, arguments);
        const sel = $('setup-club');
        if (made && sel) { sel.insertAdjacentHTML('afterbegin', `<option value="${made.name}">${made.name}</option>`); sel.value = made.name; this.updateSetupClubPreview(); }
        return r;
    };
    const _prev = G.updateSetupClubPreview;
    G.updateSetupClubPreview = function () {
        const r = _prev.apply(this, arguments);
        try {
            button();
            if (mine()) {
                const lid = $('setup-league').value, out = weakest(lid);
                $('setup-club-preview').innerHTML = `<div class="w-14 h-14 shrink-0">${clubCrestSVG(made.name)}</div><div class="min-w-0 flex-1">
                    <p class="text-sm font-bold text-white truncate">${made.name}</p>
                    <p class="text-[10px] text-slate-400 mt-1">${T(LEVELS.find(l => l[0] === made.level)[1])} · ${T('Force')} <b class="text-white">${targetForce(lid, out)}</b></p>
                    <p class="text-[10px] text-slate-400">${TF('Prend la place de {club} dans la ligue.', { club: out.name })}</p></div>`;
            }
        } catch (e) { console.warn('[club26]', e); }
        return r;
    };

    // ── signature : le club entre dans la ligue avec son effectif ──
    function enter() {
        const lid = $('setup-league').value, L = app.globalData[lid], out = weakest(lid), goal = targetForce(lid, out);
        const squad = Generator.getSquadForClub(made.name, L.region, lid);
        const force = a => a.slice(0, 11).reduce((s, p) => s + p.ovr, 0) / 11;
        for (let k = 0; k < 4; k++) {                    // les bornes (45-90) peuvent demander un second passage
            const gap = Math.round(goal - force(squad)); if (!gap) break;
            squad.forEach(p => {
                const o = Math.max(45, Math.min(90, p.ovr + gap)), dx = o - p.ovr;
                p.ovr = o; p.pot = Math.max(o, Math.min(99, (p.pot || o) + dx));
                if (p.stats) Object.keys(p.stats).forEach(s => { p.stats[s] = Math.max(10, Math.min(99, p.stats[s] + dx)); });
            });
        }
        squad.forEach(p => {
            const v = Generator.getPlayerValue(p.ovr, p.age, p.pot);
            ['value', 'price'].forEach(f => { if (typeof p[f] === 'number') p[f] = v; });
            ['wage', 'salary'].forEach(f => { if (typeof p[f] === 'number') p[f] = Generator.getPlayerWage(v); });
        });
        Object.assign(out, { name: made.name, squad, force: Math.round(force(squad)) });
        delete out.budget; app._clubLeagueIndex = null;
    }
    const persist = name => { mineReg[name] = reg[name]; try { localStorage.setItem(KEY, JSON.stringify(mineReg)); } catch (e) {} };
    const _start = G.startGame;
    G.startGame = function () {
        const own = mine();
        if (own) enter(); else if (made) delete reg[made.name];
        const r = _start.apply(this, arguments);
        if (own) {
            this.x26().myClub = { name: made.name, spec: reg[made.name] };
            persist(made.name); this.saveGame();
        }
        made = null;
        return r;
    };
    const _load = G.loadGame;
    G.loadGame = function () {
        const r = _load.apply(this, arguments);
        const m = r && this.ext26 && this.ext26.myClub;
        if (m && m.name && m.spec) { reg[m.name] = m.spec; persist(m.name); }
        return r;
    };
    // bouton Retour d'Android : referme d'abord cet écran
    const _back = window.AECMBack;
    if (_back) window.AECMBack = function () { if ($('c26')) { close(); return true; } return _back.apply(this, arguments); };

    window.AECMClub = { open, close, look, clean, isMine: n => !!(window.app && app.ext26 && app.ext26.myClub && app.ext26.myClub.name === n) };

    const st = document.createElement('style');
    st.textContent = `#c26-open{display:block;width:100%;min-height:42px;margin-top:8px;padding:8px 12px;border:0;border-radius:12px;background:#374151;color:#fff;font:800 12px Inter,sans-serif}
#c26{position:fixed;inset:0;z-index:9985;display:flex;background:#0a0e17;color:#fff;font-family:Inter,sans-serif;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)}
.c26-box{flex:1;min-width:0;max-width:980px;margin:0 auto;display:grid;grid-template-columns:minmax(200px,32%) minmax(0,1fr);grid-template-rows:minmax(0,1fr) auto;background:#111827}
.c26-view{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;padding:12px;text-align:center;background:#1f2937;min-height:0}
.c26-art{display:flex;align-items:center;justify-content:center;gap:12px}
.c26-crest{width:clamp(76px,24vh,150px);aspect-ratio:1}.c26-kit{width:clamp(60px,19vh,120px);aspect-ratio:1}
.c26-crest svg,.c26-kit svg{display:block;width:100%;height:100%}
.c26-name{max-width:100%;font:600 28px/1 Teko,Inter,sans-serif;text-transform:uppercase;overflow-wrap:anywhere}
.c26-sub{font-size:11px;color:#94a3b8}
.c26-dice{margin-top:4px;min-height:40px;padding:6px 18px;border:0;border-radius:10px;background:#374151;color:#fff;font:800 12px Inter,sans-serif}
.c26-form{overflow-y:auto;padding:14px 16px 18px;-webkit-overflow-scrolling:touch}
.c26-form h3{margin:0 0 6px;font:600 28px/1 Teko,Inter,sans-serif;text-transform:uppercase}
.c26-form label{display:block;margin:12px 0 5px;font:700 11px Inter,sans-serif;color:#cbd5e1}
.c26-form input{width:100%;min-height:44px;padding:8px 12px;border:0;border-radius:10px;background:#1f2937;color:#fff;font:700 15px Inter,sans-serif;outline:0}
.c26-form input:focus{background:#374151}
.c26-two{display:grid;grid-template-columns:96px minmax(0,1fr);gap:10px}
#c26-i{text-transform:uppercase}
.c26-row{display:flex;flex-wrap:wrap;gap:6px}
.c26-row button{width:40px;height:40px;padding:0;border:0;border-radius:10px;background:transparent}
.c26-row i{display:flex;align-items:center;justify-content:center;width:100%;height:100%;border-radius:10px}
.c26-row i svg{width:20px;height:20px}
.c26-row.is-pic button{width:54px;height:54px;padding:6px;background:#1f2937}
.c26-row.is-pic svg{display:block;width:100%;height:100%}
.c26-row.is-pic button.is-on{background:#f97316}
.c26-lv{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.c26-lv button{padding:10px;border:0;border-radius:12px;background:#1f2937;color:#fff;text-align:start}
.c26-lv button.is-on{background:#f97316}
.c26-lv b{display:block;font:800 13px Inter,sans-serif}.c26-lv span{display:block;margin-top:3px;font:500 11px/1.35 Inter,sans-serif;color:#cbd5e1}
.c26-lv .is-on span{color:#fff}
.c26-foot{grid-column:1/-1;display:flex;align-items:center;justify-content:flex-end;gap:10px;padding:8px 14px;background:#1f2937}
.c26-foot p{flex:1;margin:0;font:700 12px Inter,sans-serif;color:#fb923c}
.c26-foot button{min-height:44px;padding:8px 22px;border:0;border-radius:10px;background:#f97316;color:#fff;font:800 13px Inter,sans-serif}
.c26-foot .is-ghost{background:#374151}
#c26 button:focus-visible{background-color:#4b5563}
@media (orientation:portrait){.c26-box{grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr) auto}.c26-crest{width:92px}.c26-kit{width:74px}.c26-lv{grid-template-columns:1fr}.c26-foot{flex-wrap:wrap}.c26-foot p:not(:empty){flex-basis:100%}.c26-foot button{flex:1}}`;
    document.head.appendChild(st);
})();
