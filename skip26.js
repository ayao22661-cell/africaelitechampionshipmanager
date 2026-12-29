// AECM 26 — « Passer le match » : pour les joueurs pressés (chargé après sm-shell.js).
// Le match n'est pas tiré au sort à part : c'est le même moteur, joué en accéléré. La pelouse et la
// 3D s'arrêtent, l'horloge passe à ~60 ms la minute et tous les délais du match (frappes, coups de
// pied arrêtés) sont raccourcis dans la même proportion. Les chances de victoire restent donc
// celles d'un match regardé (niveau, tactique, forme, fatigue), et buteurs, notes et cartons comptent.
(function () {
    'use strict';
    if (typeof GameManager === 'undefined') return;
    const G = GameManager.prototype;
    const T = s => (typeof window.t === 'function' ? window.t(s) : s);
    const CLOCK = 60;
    G._skipXG = 0.8;           // calibrage : à 0,65, 36 matchs passés donnaient 2,1 buts par match (visé ≈ 2,6, comme un match regardé)
    const realTimeout = window.setTimeout;
    let scale = 0;
    window.setTimeout = function (fn, ms) {
        if (scale && typeof ms === 'number') arguments[1] = Math.max(0, ms * scale);
        return realTimeout.apply(window, arguments);
    };

    G.skipLiveMatch = function () {
        const lm = this.liveMatch;
        if (!lm || this._matchOver || lm.skip) return;
        if (window.Match3D && Match3D.loading && Match3D.loading()) return;
        lm.skip = true;
        lm.talkDone = true;                                     // pas de causerie de mi-temps
        const clock = (MATCH_TEMPOS[this.getTempo()] || MATCH_TEMPOS.normal).clock;
        scale = CLOCK / clock;
        try { MATCHSIM.stop(); } catch (e) {}
        this.animatePitch = function () {};                    // sinon la pelouse se relance (initMatchSim) au premier ordre de scène
        try { window.Match3D && Match3D.pause && Match3D.pause(); } catch (e) {}
        try { this.dismissAssistantTip(); } catch (e) {}
        document.documentElement.classList.add('k26-on');
        const ov = document.createElement('div');
        ov.id = 'k26-ov';
        ov.innerHTML = `<small>${T('Match passé')}</small><b id="k26-score"></b><span id="k26-min"></span><i><em></em></i>`;
        document.body.appendChild(ov);
        const paint = () => {
            const L = this.liveMatch;
            if (!L) return;
            const sc = document.getElementById('k26-score'), mn = document.getElementById('k26-min'), bar = ov.querySelector('em');
            if (sc) sc.textContent = `${L.home.name}  ${L.homeScore} - ${L.awayScore}  ${L.away.name}`;
            if (mn) mn.textContent = this.matchClock ? this.matchClock() : (L.minute + "'");
            if (bar) bar.style.width = Math.min(100, 100 * L.minute / (L.maxMinute || 90)) + '%';
        };
        clearInterval(lm.interval);
        // vos changements, comme un coach le ferait : à la 60e, 70e et 78e, le joueur le plus fatigué
        // (énergie sous 70) sort pour le meilleur remplaçant de sa ligne (l'IA fait déjà les siens)
        const subAt = { 60: 1, 70: 1, 78: 1 }, done = {};
        const autoSubs = () => {
            const L = this.liveMatch; if (!L || L !== lm || !subAt[L.minute] || done[L.minute]) return;
            done[L.minute] = 1;
            const isHome = L.home.isUser;
            const st = isHome ? L.homeStarters : L.awayStarters, bench = isHome ? L.homeBench : L.awayBench;
            const line = p => p.position === 'GB' ? 'GB' : ['DC', 'DD', 'DG', 'DEF'].includes(p.position) ? 'DEF' : ['MC', 'MDC', 'MOC', 'MD', 'MG', 'MIL'].includes(p.position) ? 'MIL' : 'ATT';
            const tired = st.filter(p => p.position !== 'GB' && (p.energy ?? 100) < 70).sort((a, b) => (a.energy ?? 100) - (b.energy ?? 100))[0];
            if (!tired) return;
            const pool = bench.filter(p => p.position !== 'GB' && !(p.injuryDays > 0));
            const pick = pool.filter(p => line(p) === line(tired)).sort((a, b) => b.ovr - a.ovr)[0];
            if (pick) { try { this.applySub(tired.id, pick.id); } catch (e) {} }
        };
        lm.interval = setInterval(() => { this.tickLiveMatch(); autoSubs(); paint(); }, CLOCK);
        // fin : le bouton « Fin du match » apparaît, on rend la main
        const wait = setInterval(() => {
            const btn = document.getElementById('btn-end-match');
            const over = !this.liveMatch || this.liveMatch !== lm || (btn && !btn.classList.contains('hidden'));
            if (!over) return;
            clearInterval(wait);
            paint();
            scale = 0;
            realTimeout(() => { ov.remove(); document.documentElement.classList.remove('k26-on'); }, 900);
        }, 100);
    };
    // la vitesse choisie ne doit pas relancer l'horloge normale pendant le passage
    const _tempo = G.applyTempo;
    G.applyTempo = function () {
        if (this.liveMatch && this.liveMatch.skip) return;
        return _tempo.apply(this, arguments);
    };
    const _fin = G.finishLiveMatch;
    G.finishLiveMatch = function () {
        scale = 0;
        if (Object.prototype.hasOwnProperty.call(this, 'animatePitch')) delete this.animatePitch;
        document.getElementById('k26-ov')?.remove();
        document.documentElement.classList.remove('k26-on');
        return _fin.apply(this, arguments);
    };

    // Sans la pelouse, le dé du match tire ses occasions et coups de pied arrêtés avec les poids
    // de l'ancien mode 2D (action 0,16, corner 0,09…) : deux fois moins de frappes qu'un match
    // regardé. En mode passé, on reprend les poids du moteur physique (action 0,24, corner 0,18,
    // coup franc 0,075, penalty 0,012) pour garder le même nombre d'occasions.
    const _pick = G.pickMinuteEvent;
    G.pickMinuteEvent = function () {
        const lm = this.liveMatch;
        if (!lm || !lm.skip) return _pick.apply(this, arguments);
        const m = lm.minute, end = lm.maxMinute || 90, c = [];
        if (!lm.penaltyGiven && m > 15 && m < end - 5) c.push(['penalty', 0.012]);
        if (m > 5) c.push(['corner', 0.18]);
        if (m > 10 && m < end - 2) c.push(['freekick', 0.075]);
        if (m > 5) c.push(['yellow', 0.015]);
        if (m > 20) c.push(['red', 0.001]);
        if (m > 10) c.push(['injury', 0.005]);
        c.push(['action', 0.24]);
        let roll = Math.random();
        for (const [name, wgt] of c) { if (roll < wgt) return name; roll -= wgt; }
        return null;
    };

    const _run = G.runLiveMatch;
    G.runLiveMatch = function () {
        scale = 0;
        if (Object.prototype.hasOwnProperty.call(this, 'animatePitch')) delete this.animatePitch;
        return _run.apply(this, arguments);
    };

    // bouton en haut à gauche, sous le score (en face des boutons du match), pendant le match
    function button() {
        if (document.getElementById('k26-btn')) return;
        const b = document.createElement('button');
        b.type = 'button'; b.id = 'k26-btn';
        b.innerHTML = `${T('Passer le match')}<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 5l7 7-7 7M13 5l7 7-7 7"/></svg>`;
        b.onclick = () => { if (window.app) app.skipLiveMatch(); };
        document.body.appendChild(b);
    }
    setInterval(() => {
        const a = window.app, b = document.getElementById('k26-btn');
        const show = !!(a && a.liveMatch && !a._matchOver && !a.liveMatch.skip && document.documentElement.classList.contains('in-match')
            && !(window.Match3D && Match3D.loading && Match3D.loading()) && !document.getElementById('sm-intro'));
        if (show) button();
        const el = document.getElementById('k26-btn');
        if (el) el.classList.toggle('on', show);
    }, 500);

    const st = document.createElement('style');
    st.textContent = `#k26-btn{display:none;position:fixed;left:calc(env(safe-area-inset-left,0px) + 8px);top:52px;z-index:77;align-items:center;gap:6px;
padding:8px 12px;border:0;border-radius:999px;background:rgba(10,14,23,.86);color:#fff;font:800 10px Inter,sans-serif;letter-spacing:.08em;text-transform:uppercase;backdrop-filter:blur(4px)}
#k26-btn svg{width:14px;height:14px;color:#f97316}
html.in-match #k26-btn.on{display:flex}
#k26-ov{position:fixed;inset:0;z-index:9500;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;background:linear-gradient(160deg,#111827,#0a0e17);color:#fff;text-align:center;padding:20px}
#k26-ov small{font:800 10px Inter,sans-serif;letter-spacing:.24em;text-transform:uppercase;color:#fb923c}
#k26-ov b{font:600 clamp(22px,6vw,40px)/1.1 Teko,sans-serif;text-transform:uppercase}
#k26-ov span{font:800 14px Inter,sans-serif;color:#f97316}
#k26-ov i{display:block;width:min(70vw,360px);height:6px;border-radius:6px;background:#1f2937;overflow:hidden}
#k26-ov em{display:block;height:100%;width:0;background:#f97316;transition:width .1s linear}`;
    document.head.appendChild(st);
})();
