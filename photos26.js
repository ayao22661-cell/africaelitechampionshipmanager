// AECM 26 — photos fixes à la place des cinématiques 3D fréquentes (chargé après scenes26.js).
// Intro, présentation des recrues, vestiaire, conférence de presse, tirage au sort et bureau du manager
// revenaient trop souvent et faisaient attendre le chargement 3D. Ils affichent maintenant une photo
// légère (img/photos26, tirée des mêmes scènes) avec les textes et boutons habituels par-dessus.
// Les scènes rares restent en 3D : trophée, récompenses, gala, jubilé, sélection, packs, entrée des joueurs.
(function () {
    'use strict';
    const M = window.Match3D;
    if (!M) return;
    const IMG = 'img/photos26/';
    let cur = null;

    // le décor est vide : votre coach (visage, coiffure, costume choisis) ou la vraie recrue vient s'y poser,
    // puis le premier plan (pupitre, micros, bureau, journalistes) repasse devant
    const FRONT = { press: 1, office: 1 };
    function person(el, name, info) {
        info = info || {};
        let q = null;
        if (name === 'signing') q = { kind: 'signing', club: info.club, name: info.name || 'Joueur', position: info.position, num: info.num, shirt: info.shirt !== false };
        else if (/^(press|locker|office)$/.test(name) && window.coachLook) q = Object.assign({}, coachLook(), { kind: name });
        if (!q || !window.figurePhoto) return;
        const add = (src, cls) => { const d = document.createElement('div'); d.className = 'p26-l ' + cls; d.style.backgroundImage = 'url(' + src + ')'; el.appendChild(d); return d; };
        const who = add('', 'is-who'); who.style.backgroundImage = 'none';
        if (FRONT[name]) add(IMG + name + '_av.webp', '');
        figurePhoto(q).then(src => { if (src) { who.style.backgroundImage = 'url(' + src + ')'; who.classList.add('is-on'); } });
    }
    function photo(container, info, name, plan, flip) {
        return new Promise(resolve => {
            const el = document.createElement('div');
            el.className = 'p26' + (flip ? ' is-flip' : '');
            el.style.backgroundImage = `url(${IMG}${name}.webp)`;
            person(el, name, info);
            container.appendChild(el);
            const job = { timers: [], done: false };
            job.cue = (n, d) => { try { info && info.onCue && info.onCue(n, d); } catch (e) {} };
            job.at = (ms, fn) => job.timers.push(setTimeout(() => { if (!job.done) fn(); }, ms));
            job.finish = () => {
                if (job.done) return; job.done = true;
                job.timers.forEach(clearTimeout);
                if (cur === job) cur = null;
                job.cue('end');
                setTimeout(() => { el.remove(); resolve(true); }, 450);
            };
            if (cur) cur.finish();
            cur = job;
            plan(job);
        });
    }

    const _skip = M.introSkip, _press = M.pressAnswer, _locker = M.lockerAnswer;
    M.introSkip = function () { if (cur) return cur.finish(); return _skip && _skip.apply(this, arguments); };
    M.pressAnswer = function (k) { if (cur && cur.answer) return cur.answer(k); return _press && _press.apply(this, arguments); };
    M.lockerAnswer = function (g, r) { if (cur && cur.answer) return cur.answer(g, r); return _locker && _locker.apply(this, arguments); };

    M.intro = (c, info) => photo(c, info, 'intro', j => {
        j.cue('start');
        j.at(150, () => j.cue('stadium'));
        j.at(1700, () => j.cue('teams'));
        j.at(3300, () => j.cue('logo'));
        j.at(3900, () => j.cue('tap'));
    });
    M.signing = (c, info) => photo(c, info, 'signing', j => {
        j.cue('start');
        j.at(300, () => j.cue('present'));
        j.at(1500, () => j.cue('tap'));
        j.at(7000, j.finish);
    });
    // le texte du mur du vestiaire 3D est inversé : la photo est retournée pour qu'il se lise
    M.lockerRoom = (c, info) => photo(c, info, 'locker', j => {
        j.cue('start');
        if ((info && info.mode) === 'tour') { j.at(1200, () => j.cue('tap')); return; }
        j.at(400, () => j.cue('question'));
        j.answer = (g, r) => {
            j.answer = null;
            j.cue('answer', g);
            j.at(600, () => j.cue('react', r));
            j.at(1100, () => j.cue('tap'));
        };
    }, true);
    // le joueur interviewé est debout devant le mur des partenaires, sans pupitre
    M.pressRoom = (c, info) => photo(c, info && info.mode === 'player' && info.player ? Object.assign({ name: info.player.name, position: info.player.position, shirt: false }, info, { }) : info, info && info.mode === 'player' && info.player ? 'signing' : 'press', j => {
        j.cue('start');
        j.at(400, () => j.cue('question'));
        j.answer = k => {
            j.answer = null;
            j.cue('answer', k);
            j.at(200, () => j.cue('flash'));
            j.at(900, () => j.cue('tap'));
        };
    });
    M.cupDraw = (c, info) => photo(c, info, 'draw', j => {
        const n = ((info && info.pairs) || []).length;
        j.cue('start');
        for (let i = 0; i < n; i++) j.at(400 + i * 450, () => j.cue('pair', i));
        j.at(400 + n * 450 + 300, () => j.cue('tap'));
        j.at(400 + n * 450 + 6000, j.finish);
    });
    // bureau : bandeau fixe en haut de l'onglet Manager, plus de scène 3D à chaque ouverture
    M.officePreview = (container) => {
        if (!container) return Promise.resolve(false);
        container.querySelectorAll('canvas, .p26').forEach(e => e.remove());
        const el = document.createElement('div');
        el.className = 'p26 is-still';
        el.style.backgroundImage = `url(${IMG}office.webp)`;
        person(el, 'office', {});
        container.appendChild(el);
        return Promise.resolve(true);
    };

    const st = document.createElement('style');
    st.textContent = `.p26{position:absolute;inset:0;background:#0a0e17 center/cover no-repeat;animation:p26z 9s ease-out both}
.p26.is-flip{animation-name:p26zf}
.p26.is-still{animation:none}
.p26-l{position:absolute;inset:0;background:center/cover no-repeat}
.p26-l.is-who{opacity:0;transition:opacity .3s}.p26-l.is-who.is-on{opacity:1}
@keyframes p26z{from{transform:scale(1)}to{transform:scale(1.06)}}
@keyframes p26zf{from{transform:scaleX(-1)}to{transform:scale(-1.06,1.06)}}`;
    document.head.appendChild(st);
})();
