// ═══════════════════════════════════════════════════════════════════════════
// BANDE ORIGINALE — Skyggelose (Kweni Studio). Seize morceaux (audio/*.m4a, AAC 96 kbps).
// Les morceaux arabes ouvrent chaque session, puis lecture aléatoire, avec fondu enchaîné dans les menus ; la musique s'efface pendant le match
// (place à la foule) et se met en pause quand l'application passe en arrière-plan.
// Réglages (activée, volume) dans les Paramètres, mémorisés dans AECM_MUSIC.
// ═══════════════════════════════════════════════════════════════════════════
(function () {
    'use strict';
    const ARTIST = 'Skyggelose';
    // [fichier, titre, artiste affiché]. Les OPENING premiers ouvrent chaque session, Berber Arena en tête.
    const TRACKS = [['berber_arena', 'Berber Arena', ARTIST], ['carthage_pulse', 'Carthage Pulse', ARTIST],
        ['pharaohs_of_the_pitch', 'Pharaohs of the Pitch', ARTIST], ['layali_al_sharq', 'Layali Al-Sharq', ARTIST],
        ['african_football_epic', 'African Football Epic Score', ARTIST], ['captain_of_abidjan', 'Captain of Abidjan', ARTIST],
        ['dark_stadium', 'Dark Stadium', ARTIST], ['rivalry_in_the_stadium', 'Rivalry in the Stadium', ARTIST],
        ['victoire_elephant', 'Victoire Éléphant', ARTIST], ['rival_coach', 'The Rival Coach', ARTIST],
        ['pop_fusion', 'Pop Fusion', ARTIST], ['nuts_vibes', 'Nuts Vibes', ARTIST], ['nuts_vibes_2', 'Nuts Vibes II', ARTIST],
        ['skyggepella', 'Skyggepella', ARTIST], ['afrobest', 'Afrobest', ARTIST], ['afrotambour', 'Afrotambour', ARTIST]];
    const OPENING = 4;
    const SPOTIFY = 'https://open.spotify.com/intl-fr/artist/6NKHrtUwOIM6brBFbR5O9f';
    const KEY = 'AECM_MUSIC', FADE = 2.5, GAIN = 0.55;
    const t = s => (typeof window.t === 'function' ? window.t(s) : s);

    let cfg = { on: true, vol: 0.5 };
    try { Object.assign(cfg, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) {}
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) {} };

    const els = [new Audio(), new Audio()];
    els.forEach(a => { a.preload = 'auto'; a.volume = 0; });
    let cur = 0, order = [], pos = -1, started = false, level = [0, 0], fading = null;

    function mix(a) {
        for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
        return a;
    }
    // Premier tour : Berber Arena, les autres morceaux arabes, puis le reste. Tours suivants : tout mélangé.
    function shuffle() {
        const all = TRACKS.map((_, i) => i);
        order = order.length ? mix(all) : [0, ...mix(all.slice(1, OPENING)), ...mix(all.slice(OPENING))];
    }
    function inMatch() {
        const v = document.getElementById('view-match');
        return !!(v && !v.classList.contains('hidden-view') && getComputedStyle(v).display !== 'none');   // (vue en position fixe : offsetParent est toujours nul)
    }
    const audible = () => cfg.on && started && !document.hidden && !inMatch();

    function next() {
        if (!order.length || pos >= order.length - 1) { const last = order[pos]; shuffle(); if (order[0] === last && order.length > 1) order.push(order.shift()); pos = -1; }
        pos++;
        const i = order[pos], old = cur;
        cur = 1 - cur;
        const a = els[cur];
        a.src = 'audio/' + TRACKS[i][0] + '.m4a';
        a.currentTime = 0;
        level[cur] = 0;
        fading = old;                                      // l'ancien morceau s'efface pendant que le nouveau monte
        if (audible()) { a.play().catch(() => {}); chip(TRACKS[i][1], TRACKS[i][2]); }
    }

    // Boucle de volume : chaque piste rejoint doucement son niveau cible (fondus sans clic).
    setInterval(() => {
        const on = audible(), dt = 0.2;
        for (let k = 0; k < 2; k++) {
            const a = els[k];
            const target = (on && k === cur) ? 1 : 0;
            level[k] += Math.sign(target - level[k]) * Math.min(Math.abs(target - level[k]), dt / FADE);
            a.volume = Math.max(0, Math.min(1, level[k] * cfg.vol * GAIN));
            if (level[k] <= 0.001 && !a.paused) a.pause();
            if (target > 0 && a.paused && a.src) a.play().catch(() => {});
        }
        const a = els[cur];
        if (on && a.duration && a.currentTime > a.duration - FADE - 0.3) next();   // fondu enchaîné vers le suivant
    }, 200);
    els.forEach(a => a.addEventListener('ended', () => { if (a === els[cur]) next(); }));

    // Les navigateurs n'autorisent le son qu'après un premier geste du joueur.
    function start() {
        if (started) return;
        started = true;
        if (!els[cur].src) next(); else if (audible()) els[cur].play().catch(() => {});
    }
    ['pointerdown', 'keydown', 'touchstart'].forEach(ev => addEventListener(ev, start, { once: true, passive: true }));

    // Petit bandeau « en écoute » au début de chaque morceau (dans les menus uniquement).
    let chipT = 0;
    function chip(title, artist) {
        if (!cfg.on || inMatch()) return;
        let el = document.getElementById('x26-music-chip');
        if (!el) {
            el = document.createElement('div'); el.id = 'x26-music-chip';
            el.style.cssText = 'position:fixed;left:50%;bottom:14px;margin-left:-110px;width:220px;justify-content:center;z-index:9000;display:flex;align-items:center;gap:8px;padding:8px 12px;border-radius:12px;background:#111827;color:#e2e8f0;font:600 11px Inter,Arial,sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.4);pointer-events:none;transition:opacity .4s,transform .4s;opacity:0;transform:translateY(8px)';
            document.body.appendChild(el);
        }
        el.innerHTML = '<span style="color:#f97316;display:inline-flex"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" style="display:inline-block;vertical-align:-3px"><path d="M9 18V5l11-2v13" stroke-linecap="round" stroke-linejoin="round"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/></svg></span><span><b>' + title + '</b>' + (artist ? ' <span style="color:#94a3b8">· ' + artist + '</span>' : '') + '</span>';
        requestAnimationFrame(() => { el.style.opacity = '1'; el.style.transform = 'translateY(0)'; });
        clearTimeout(chipT); chipT = setTimeout(() => { el.style.opacity = '0'; el.style.transform = 'translateY(8px)'; }, 4200);
    }

    const api = window.AECMMusic = {
        get on() { return cfg.on; }, get vol() { return cfg.vol; },
        nowPlaying() { const i = order[pos]; return i == null ? null : TRACKS[i][1]; },
        toggle() { cfg.on = !cfg.on; save(); if (cfg.on) start(); refresh(); },
        setVolume(v) { cfg.vol = Math.max(0, Math.min(1, v)); save(); refresh(); },
        next() { start(); next(); refresh(); },
        state() { const a = els[cur]; return { paused: a.paused, volume: +a.volume.toFixed(2), time: +a.currentTime.toFixed(1), track: api.nowPlaying() }; }
    };

    // ── Paramètres : rubrique « Musique » juste après « Ambiance sonore » ──
    function panelHTML() {
        const np = api.nowPlaying();
        const btn = 'flex-1 py-2 rounded-lg text-[10px] font-bold transition-all ';
        return `<div class="panel-glass rounded-2xl p-5 mb-4" id="x26-music-panel">
            <div class="sec-head"><span>${R3.art('heart', 'w-6 h-6')} ${t('Musique')}</span></div>
            <div class="flex items-center gap-3 mb-3">
                <button type="button" onclick="AECMMusic.toggle()" aria-label="${t('Musique')}" class="w-11 h-11 shrink-0 rounded-xl flex items-center justify-center transition-colors ${cfg.on ? 'bg-brand-500/15 text-brand-400' : 'bg-ui-900 text-slate-600'}">
                    <svg viewBox="0 0 24 24" fill="currentColor" class="w-5 h-5"><path d="M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6z"/></svg>
                </button>
                <div class="flex-1 min-w-0 flex gap-1.5">
                    ${[0.25, 0.5, 0.75, 1].map(v => `<button type="button" onclick="AECMMusic.setVolume(${v})" class="${btn}${cfg.on && Math.abs(cfg.vol - v) < 0.13 ? 'bg-brand-500 text-white' : 'bg-ui-900 text-slate-500 hover:text-white'}">${Math.round(v * 100)}</button>`).join('')}
                </div>
                <button type="button" onclick="AECMMusic.next()" aria-label="${t('Morceau suivant')}" class="w-11 h-11 shrink-0 rounded-xl flex items-center justify-center bg-ui-900 text-slate-400 hover:text-white">
                    <svg viewBox="0 0 24 24" fill="currentColor" class="w-5 h-5"><path d="M6 18l8.5-6L6 6v12zm10-12v12h2V6h-2z"/></svg>
                </button>
            </div>
            <p class="text-[10px] text-slate-400">${t('Bande originale')} : <b class="text-white">${ARTIST}</b>${np ? ` · ${t('En écoute')} : ${np}` : ''}</p>
            <a href="${SPOTIFY}" target="_blank" rel="noopener" class="inline-flex items-center gap-2 mt-3 px-3 py-2 rounded-lg bg-ui-900 text-[10px] font-bold text-slate-300 hover:text-white">
                <svg viewBox="0 0 24 24" fill="#f97316" class="w-4 h-4"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm4.6 14.4a.62.62 0 0 1-.86.2c-2.35-1.43-5.3-1.76-8.79-.96a.62.62 0 1 1-.28-1.22c3.81-.87 7.08-.5 9.72 1.12.3.18.39.56.21.86zm1.22-2.72a.78.78 0 0 1-1.07.26c-2.69-1.65-6.79-2.13-9.97-1.17a.78.78 0 1 1-.45-1.49c3.63-1.1 8.15-.57 11.23 1.33.37.22.49.7.26 1.07zm.1-2.84c-3.22-1.91-8.54-2.09-11.62-1.15a.93.93 0 1 1-.54-1.79c3.53-1.07 9.4-.86 13.1 1.34a.93.93 0 0 1-.94 1.6z"/></svg>
                ${t('Écouter sur Spotify')}
            </a>
        </div>`;
    }
    function inject() {
        const root = document.getElementById('view-settings'); if (!root) return;
        const old = document.getElementById('x26-music-panel'); if (old) old.remove();
        const head = [...root.querySelectorAll('.sec-head')].find(h => h.textContent.trim() === t('Ambiance sonore'));
        const anchor = head ? head.closest('.panel-glass') : null;
        if (anchor) anchor.insertAdjacentHTML('afterend', panelHTML());
    }
    function refresh() { if (document.getElementById('x26-music-panel')) inject(); }
    if (typeof GameManager !== 'undefined' && GameManager.prototype.renderSettings) {
        const _rs = GameManager.prototype.renderSettings;
        GameManager.prototype.renderSettings = function () { const r = _rs.apply(this, arguments); try { inject(); } catch (e) {} return r; };
    }
    document.addEventListener('visibilitychange', () => { if (!document.hidden && audible() && els[cur].src) els[cur].play().catch(() => {}); });
})();
