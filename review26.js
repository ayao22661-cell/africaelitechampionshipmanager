// ═══════════════════════════════════════════════════════════════════════════
// « NOTER CE JEU » — fenêtre officielle Google (In-App Review, côté Android : ReviewPrompt.kt).
// On la demande au meilleur moment : juste après une VICTOIRE du club du joueur (dès la 2e) ou
// un TITRE (cérémonie du trophée terminée), une fois revenu au calme. Au plus 3 fois, et
// 21 jours minimum entre deux. Google garde le dernier mot (quota par joueur ; rien en test
// fermé ni hors Play Store).
// Règle Google : pas de question « Tu aimes le jeu ? » avant, la fenêtre s'ouvre directement,
// et aucune récompense contre un avis.
// Paramètres › « Noter le jeu » : bouton permanent vers la fiche Google Play.
// 1.0.57 (demande de Yao) : la fenêtre officielle étant rare, une fenêtre du jeu avec 5 étoiles ouvre aussi la fiche
// Play Store (invite26.js décide du moment), et une carte reste sur l'accueil tant que le joueur ne l'a pas touchée.
// Texte neutre : ni « seulement si tu aimes », ni demande de 5 étoiles, ni récompense (règles Google Play).
// ═══════════════════════════════════════════════════════════════════════════
(function () {
    'use strict';
    const KEY = 'AECM_REVIEW', MIN_WINS = 2, MAX_ASKS = 3, GAP_DAYS = 21;
    const t = s => (typeof window.t === 'function' ? window.t(s) : s);
    let st = { wins: 0, asks: 0, last: 0, titles: 0, storeNo: 0, storeAt: 0, storeDone: 0 };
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
            <div class="sec-head"><span>${R3.art('star', 'w-6 h-6')} ${t('Noter le jeu')}</span></div>
            <div class="st-pics is-stars">${R3.art('star').repeat(5)}</div>
            <button type="button" onclick="AECMReview.openStore()" class="w-full py-2.5 rounded-lg bg-brand-500 text-white text-[11px] font-bold uppercase tracking-widest">${t('Noter sur Google Play')}</button>
        </div>`;
    }
    function inject() {
        const root = document.getElementById('view-settings'); if (!root) return;
        const old = document.getElementById('x26-review-panel'); if (old) old.remove();
        // première rubrique des réglages
        const first = [...root.querySelectorAll('.sec-head')].map(h => h.closest('.panel-glass')).find(Boolean);
        if (first) first.insertAdjacentHTML('beforebegin', panelHTML());
    }
    if (typeof GameManager !== 'undefined' && GameManager.prototype.renderSettings) {
        const _rs = GameManager.prototype.renderSettings;
        GameManager.prototype.renderSettings = function () { const r = _rs.apply(this, arguments); try { inject(); } catch (e) {} return r; };
    }

    const STARS = '<div class="rv26-stars">' + [0, 1, 2, 3, 4].map(k => `<img src="img/r3/star.webp" alt="" style="animation-delay:${k * 90}ms">`).join('') + '</div>';
    // la carte de l'accueil : au-dessus du prochain match, jamais avant la 2e victoire
    function homeCard() {
        const v = document.getElementById('view-dashboard'); if (!v) return;
        document.getElementById('rv26-card')?.remove();
        if (st.storeDone || (st.wins < MIN_WINS && !st.titles)) return;
        // tout en haut de l'accueil, visible sans faire défiler
        const wrap = v.querySelector('.db-wrap');
        (wrap || v).insertAdjacentHTML(wrap ? 'beforebegin' : 'afterbegin', `<button type="button" id="rv26-card" onclick="AECMReview.openStore()">${STARS}<span><b>${t('Noter le jeu')}</b><small>${t('Sur Google Play, en 10 secondes')}</small></span><i>›</i></button>`);
    }
    if (typeof GameManager !== 'undefined' && GameManager.prototype.renderDashboard) {
        const _rd = GameManager.prototype.renderDashboard;
        GameManager.prototype.renderDashboard = function () { const r = _rd.apply(this, arguments); try { homeCard(); } catch (e) {} return r; };
    }
    const css = document.createElement('style');
    css.textContent = `.rv26-stars{display:flex;justify-content:center;gap:2px}.rv26-stars img{width:44px;height:44px;object-fit:contain;animation:rv26 .5s cubic-bezier(.2,1.6,.4,1) backwards}
@keyframes rv26{from{transform:scale(0) rotate(-60deg);opacity:0}}
#rv26-card{display:flex;align-items:center;gap:12px;width:100%;margin:0 0 10px;padding:7px 14px;border:0;border-radius:14px;background:linear-gradient(100deg,#ea580c,#f97316 45%,#1f2937 100%);color:#fff;text-align:start}
#rv26-card .rv26-stars{flex:none;gap:0}#rv26-card .rv26-stars img{width:26px;height:26px}#rv26-card>i{font:600 26px/1 Teko,sans-serif;color:#fff}#rv26-card>span{flex:1;min-width:0}#rv26-card b{display:block;font:600 20px/1 Teko,sans-serif;text-transform:uppercase}#rv26-card small{font:600 11px Inter,sans-serif;color:#fff}`;
    document.head.appendChild(css);

    window.AECMReview = {
        STARS,
        // fenêtre du jeu : après une victoire, 3 fois au plus, 10 jours d'écart, jamais près de la fenêtre officielle
        canStore: () => !st.storeDone && st.storeNo < 3 && (st.wins >= 3 || (st.titles || 0) > 0) && Date.now() - (st.storeAt || 0) > 10 * 864e5 && Date.now() - (st.last || 0) > 2 * 864e5,
        storeShown() { st.storeNo++; st.storeAt = Date.now(); save(); },
        state: () => Object.assign({}, st),
        willAsk: () => pending && eligible(),
        // victoire du match amical guidé (tuto26.js) : la demande peut venir dès cette première victoire
        askSoon() { force = true; pending = true; calmSince = 0; },
        openStore() {
            st.storeDone = Date.now(); save(); document.getElementById('rv26-card')?.remove();
            const b = window.AndroidBridge;
            if (b && b.openStorePage) { try { b.openStorePage(); return; } catch (e) {} }
            window.open(PLAY, '_blank');
        }
    };
})();
