// ═══ PORTRAITS EN 3D : COACHS ═══ (les joueurs restent dessinés en 2D) (1.0.57)
// Chaque portrait est la photo d'un modèle 3D avec le teint, la coiffure, la barbe et la tenue de sa fiche.
// Les photos (≈ 4 Ko) sont prises par petites séries, hors match, puis gardées sur l'appareil.
// Sans 3D, ou en attendant la photo, le dessin d'origine reste affiché.
(function () {
    'use strict';
    const VER = 12, MAX = 900, pics = new Map(), specs = new Map();
    let db = null, busy = false, dead = 0;
    const hash = s => { let h = 5381, g = 52711; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h = ((h << 5) + h + c) >>> 0; g = (Math.imul(g, 33) ^ c) >>> 0; } return h.toString(36) + g.toString(36); };
    try {
        const rq = indexedDB.open('AECM_Portraits', 1);
        rq.onupgradeneeded = () => rq.result.createObjectStore('p');
        rq.onsuccess = () => { db = rq.result; const c = db.transaction('p', 'readwrite').objectStore('p').openCursor();
            c.onsuccess = () => { const k = c.result; if (!k) return paint(); if (String(k.key).startsWith(VER + ':') && pics.size < MAX) pics.set(k.key.slice(2), k.value); else k.delete(); k.continue(); }; };
    } catch (e) {}
    const ask = (id, spec) => { if (pics.has(id)) return { id, src: pics.get(id) }; specs.set(id, spec); plan(); return { id }; };
    window.coachPhoto = q => ask('c' + hash(q.look.sig + '|' + q.suit), q);
    // personnage posé dans un décor en photo (vestiaire, presse, bureau, signature) : photo gardée, sinon prise tout de suite
    let figOn = null;
    window.figurePhoto = async q => {
        const id = 'f' + hash([q.kind, q.look ? q.look.sig + '|' + q.suit : '', q.club || '', q.name || '', q.position || '', q.num || '', q.shirt ? 1 : 0].join('|'));
        for (let k = 0; k < 40; k++) {
            if (pics.has(id)) return pics.get(id);
            if (!busy && !figOn && window.Match3D && Match3D.figureShot && !(window.app && app.liveMatch)) {
                busy = true; let src = null;
                figOn = Match3D.figureShot(q).then(r => { src = r; }, e => console.warn('[décor]', e)); await figOn; figOn = null; busy = false;
                if (src) { pics.set(id, src); try { db && db.transaction('p', 'readwrite').objectStore('p').put(src, VER + ':' + id); } catch (e) {} return src; }
                if (k > 5) return null;
            }
            await new Promise(r => setTimeout(r, 150));
        }
        return null;
    };
    // d'avance : votre coach au bureau, en conférence de presse et au vestiaire
    let figKey = '';
    async function figAhead() {
        const q = window.coachLook && window.app && app.userSquad && app.userSquad.length ? coachLook() : null; if (!q || !q.look) return;
        const key = q.look.sig + '|' + q.suit; if (key === figKey) return; figKey = key;
        for (const kind of ['office', 'press', 'locker']) { if (!(await figurePhoto(Object.assign({}, q, { kind })))) { figKey = ''; return; } await new Promise(r => setTimeout(r, 400)); }
    }
    // en attendant la photo : une silhouette neutre, jamais l'ancien dessin (il ne revient que sans 3D)
    const css = document.createElement('style');
    css.textContent = `html.ph3 [data-cph]>*{opacity:0!important}html.ph3 [data-cph]{background:radial-gradient(circle at 50% 42%,#334155 0 20%,transparent 21%),radial-gradient(ellipse at 50% 104%,#334155 0 40%,transparent 41%)}`;
    document.head.appendChild(css);
    const root = document.documentElement;
    let gl = false;
    try { const c = document.createElement('canvas'); gl = !!(c.getContext('webgl2') || c.getContext('webgl')); root.classList.toggle('ph3', gl); } catch (e) {}
    // d'avance : votre coach et celui du prochain adversaire (écran des compositions)
    function nextCoaches() {
        const a = window.app; if (!a || !a.userSquad || !a.userSquad.length || !window.coachLook) return [];
        const m = (a.fixtures || []).find(f => (f.home?.isUser || f.away?.isUser) && !f.played && f.matchday === a.matchday), o = m && (m.home.isUser ? m.away : m.home);
        return [coachLook(), o && coachLook(o.name)].filter(q => q && q.look).map(q => coachPhoto(q)).filter(p => !p.src).map(p => p.id);
    }
    const paint = () => document.querySelectorAll('[data-cph]').forEach(el => {
        const s = pics.get(el.dataset.cph); if (!s) return;
        el.removeAttribute('data-cph');
        if (el.tagName.toLowerCase() === 'svg') { el.setAttribute('viewBox', '0 0 100 100'); el.innerHTML = '<image href="' + s + '" width="100" height="100"/>'; }
        else el.innerHTML = '<img class="is-new" src="' + s + '" alt="">';
    });
    let tm = 0;
    const plan = ms => { if (!tm && dead < 8) tm = setTimeout(() => { tm = 0; run(); }, window.app && app.liveMatch && app.liveMatch.interval ? 2500 : ms || 90); };
    async function run() {
        if (busy) return;
        const M = window.Match3D, a = window.app;
        root.classList.toggle('ph3', gl && dead < 8 && !(a && a.liveMatch));      // pendant un match la photo est impossible : le dessin plutôt qu'une silhouette vide
        paint();
        const H = innerHeight, seen = [], near = [];
        document.querySelectorAll('[data-cph]').forEach(e => { const r = e.getClientRects()[0]; if (!r || !specs.has(e.dataset.cph)) return; (r.bottom > 0 && r.top < H ? seen : near).push(e.dataset.cph); });
        let want = [...new Set(seen.concat(near))];
        if (!want.length) { if (document.getElementById('setup-modal')?.getClientRects().length) return; try { want = nextCoaches(); } catch (e) {} }
        if (!want.length) { if (!(a && a.liveMatch) && !document.hidden && !document.getElementById('sm-intro')) figAhead(); return; }
        if (!M || !M.faceShots) return plan(600);
        if ((a && a.liveMatch) || document.getElementById('sm-intro') || document.hidden) return plan(2500);   // jamais pendant un match ou une scène
        const kind = want[0][0]; want = want.filter(id => id[0] === kind).slice(0, kind === 'c' ? 20 : 36);
        busy = true; let n = 0;
        try {
            await M[kind === 'c' ? 'coachShots' : 'faceShots'](want.map(id => Object.assign({ id }, specs.get(id))), (q, src) => {
                n++; pics.set(q.id, src); specs.delete(q.id); if (n % 4 === 0) paint();
                try { db && db.transaction('p', 'readwrite').objectStore('p').put(src, VER + ':' + q.id); } catch (e) {}
            });
        } catch (e) { console.warn('[portraits]', e); }
        paint(); busy = false; if (n) dead = 0; else if (++dead >= 8) root.classList.remove('ph3');
        plan(n ? 80 : 1500);
    }
    // un écran caché qui s'ouvre plus tard : on repasse
    addEventListener('click', () => { if (document.querySelector('[data-cph]')) { dead = Math.min(dead, 7); plan(250); } }, true);
    setTimeout(() => plan(), 5000);
})();
