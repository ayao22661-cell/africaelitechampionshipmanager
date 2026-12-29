// ═══════════════════════════════════════════════════════════════════════════
// « NOTER CE JEU » — fenêtre officielle Google (In-App Review, côté Android : ReviewPrompt.kt).
// On la demande au meilleur moment : juste après une VICTOIRE du club du joueur (dès la 2e) ou
// un TITRE (cérémonie du trophée terminée), une fois revenu au calme. Au plus 3 fois, et
// 21 jours minimum entre deux. Google garde le dernier mot (quota par joueur ; rien en test
// fermé ni hors Play Store).
// Règle Google : pas de question « Tu aimes le jeu ? » avant, la fenêtre s'ouvre directement,
// et aucune récompense contre un avis.
// Paramètres › « Noter le jeu » : bouton permanent vers la fiche Google Play.
// ═══════════════════════════════════════════════════════════════════════════
(function () {
    'use strict';
    const KEY = 'AECM_REVIEW', MIN_WINS = 2, MAX_ASKS = 3, GAP_DAYS = 21;
    const t = s => (typeof window.t === 'function' ? window.t(s) : s);
    let st = { wins: 0, asks: 0, last: 0, titles: 0 };
    try { Object.assign(st, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) {}
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
    let pending = false, calmSince = 0, force = false;

    if (typeof GameManager !== 'undefined' && GameManager.prototype.processMatchStats) {
        const _pm = GameManager.prototype.processMatchStats;
        GameManager.prototype.processMatchStats = function (home, away, hG, aG) {
            const r = _pm.apply(this, arguments);
            try {
                if ((home && home.isUser && hG > aG) || (away && away.isUser && aG > hG)) { st.wins++; save(); pending = true; }
            } catch (e) {}
            return r;
        };
    }
    // Titre du club du joueur : le meilleur moment de tous.
    if (typeof GameManager !== 'undefined' && GameManager.prototype.trophyCinematic) {
        const _tc = GameManager.prototype.trophyCinematic;
        GameManager.prototype.trophyCinematic = function (kind, title, club) {
            const r = _tc.apply(this, arguments);
            try { if (!club || club === this.userClubName) { st.titles = (st.titles || 0) + 1; save(); pending = true; } } catch (e) {}
            return r;
        };
    }

    const busy = () => {
        const m = document.getElementById('view-match');
        return (m && !m.classList.contains('hidden-view'))            // encore dans le match
            || document.getElementById('x26-whatsnew') || document.getElementById('aecm-splash')
            || document.getElementById('sm-intro')                     // cinématique (lancement, trophée)
            || document.getElementById('p26')                          // écran de partage ouvert
            || document.querySelector('[data-k="yes"]')                // fenêtre des rappels du coach
            || document.hidden;
    };
    const eligible = () => (force || st.wins >= MIN_WINS || (st.titles || 0) > 0) && st.asks < MAX_ASKS && Date.now() - (st.last || 0) >= GAP_DAYS * 864e5;

    setInterval(() => {
        if (!pending) return;
        if (!eligible()) { pending = false; return; }
        if (busy()) { calmSince = 0; return; }
        if (!calmSince) { calmSince = Date.now(); return; }
        if (Date.now() - calmSince < 3000) return;                    // laisser voir le résultat d'abord
        pending = false; calmSince = 0; force = false;
        const b = window.AndroidBridge;
        if (!b || !b.requestReview) return;
        st.asks++; st.last = Date.now(); save();
        try { b.requestReview(); } catch (e) {}
    }, 1000);

    // ── Paramètres : rubrique « Noter le jeu » ──
    const PLAY = 'https://play.google.com/store/apps/details?id=com.kwenistudio.aecm';
    function panelHTML() {
        return `<div class="panel-glass rounded-2xl p-5 mb-4" id="x26-review-panel">
            <div class="sec-head"><span>${t('Noter le jeu')}</span></div>
            <p class="text-[11px] text-slate-400 mb-3">${t('Ton avis aide d\'autres coachs à découvrir AECM 26.')}</p>
            <button type="button" onclick="AECMReview.openStore()" class="w-full py-2.5 rounded-lg bg-brand-500 text-white text-[11px] font-bold uppercase tracking-widest">${t('Noter sur Google Play')}</button>
        </div>`;
    }
    function inject() {
        const root = document.getElementById('view-settings'); if (!root) return;
        const old = document.getElementById('x26-review-panel'); if (old) old.remove();
        const anchor = document.getElementById('x26-notify-panel') || document.getElementById('x26-music-panel')
            || [...root.querySelectorAll('.sec-head')].map(h => h.closest('.panel-glass')).find(Boolean);
        if (anchor) anchor.insertAdjacentHTML('afterend', panelHTML());
    }
    if (typeof GameManager !== 'undefined' && GameManager.prototype.renderSettings) {
        const _rs = GameManager.prototype.renderSettings;
        GameManager.prototype.renderSettings = function () { const r = _rs.apply(this, arguments); try { inject(); } catch (e) {} return r; };
    }

    window.AECMReview = {
        state: () => Object.assign({}, st),
        willAsk: () => pending && eligible(),
        // victoire du match amical guidé (tuto26.js) : la demande peut venir dès cette première victoire
        askSoon() { force = true; pending = true; calmSince = 0; },
        openStore() {
            const b = window.AndroidBridge;
            if (b && b.openStorePage) { try { b.openStorePage(); return; } catch (e) {} }
            window.open(PLAY, '_blank');
        }
    };
})();
