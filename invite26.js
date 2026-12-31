// AECM 26 — invitations, au bon moment et rarement (1.0.56, chargé après entracte26.js).
//  1. partage : après une victoire, on propose de faire grandir la communauté (AECMShare) ;
//  2. vidéos bonus : quand la caisse est basse, une fenêtre ; sinon un petit bandeau après 3 matchs
//     dans la journée. Seulement si la vidéo est prête, jamais pour le VIP ou l'Édition Manager.
// Règles : une seule fenêtre par jour en tout, rien pendant les premiers matchs, rien juste après une
// pub ou le jour où l'avis Google est demandé, et trois refus de suite = une longue pause.
// Les rappels du téléphone (notify26.js) REMPLACENT un rappel de midi, ils ne s'ajoutent pas.
// Google : le bonus de partage récompense le partage, jamais une installation ni un avis.
(function () {
    'use strict';
    if (typeof GameManager === 'undefined') return;
    const G = GameManager.prototype;
    const T = s => (typeof window.t === 'function' ? window.t(s) : s);
    const TF = (s, v) => T(s).replace(/\{(\w+)\}/g, (_, k) => v[k]);
    const KEY = 'AECM_INVITE', DAY = 864e5;
    const st = { n: 0, day: '', today: 0, modal: '', toast: '', shareAt: 0, shareNo: 0, sharedAt: 0, adAt: 0, adNo: 0 };
    try { Object.assign(st, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) {}
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} };
    const today = () => { const d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
    const roll = () => { if (st.day !== today()) { st.day = today(); st.today = 0; } };
    const since = ts => Date.now() - (ts || 0);
    const esc = s => String(s == null ? '' : s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
    const ltr = s => '<bdi dir="ltr">' + s + '</bdi>';
    const money = () => '+' + formatMoney(app.sponsorAmount(AD_PLACEMENTS.sponsor.money));
    const PLAY = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';

    let last = null, after = false, wait = null, calm = 0, lastAd = 0;
    // chaque match du joueur, joué ou passé (l'amical du tutoriel ne compte pas)
    const _pm = G.processMatchStats;
    G.processMatchStats = function (home, away, hG, aG) {
        const r = _pm.apply(this, arguments);
        try {
            const h = home && home.isUser, a = away && away.isUser;
            if ((h || a) && !this._friendly26) {
                roll(); st.n++; st.today++; save();
                last = { me: h ? home.name : away.name, opp: h ? away.name : home.name, gf: h ? hG : aG, ga: h ? aG : hG };
                after = true;
            }
        } catch (e) {}
        return r;
    };
    if (window.Entracte26) { const _on = Entracte26.onShown; Entracte26.onShown = function () { lastAd = Date.now(); return _on.apply(this, arguments); }; }
    if (window.AECMShare) { const _os = AECMShare.onShared; AECMShare.onShared = function (ok) { if (ok) { st.sharedAt = Date.now(); st.shareNo = 0; save(); } return _os.apply(this, arguments); }; }

    // ── quand proposer ──
    const reviewDay = () => { const r = window.AECMReview; return !!r && (r.willAsk() || since(r.state().last) < DAY); };
    const shareOk = () => !!window.AECMShare && st.n >= 5 && since(st.sharedAt) > 10 * DAY && since(st.shareAt) > (st.shareNo >= 3 ? 21 : 4) * DAY;
    const adsOk = () => st.n >= 3 && app.showsForcedAds() && (st.adNo < 3 || since(st.adAt) > 4 * DAY);
    const poor = () => (app.budget || 0) < app.sponsorAmount(2);
    const quiet = dash => {
        const a = window.app, d = document.getElementById('view-dashboard');
        return !document.hidden && !!a && !!a.userClubName && !a.liveMatch && !a._friendly26 && !document.getElementById('tuto-overlay')
            && !document.documentElement.classList.contains('in-match') && !(window.AECMCalm && !AECMCalm())
            && (!dash || (d && !d.classList.contains('hidden-view')));
    };
    function decide() {
        roll();
        const m = last; after = false;
        if (reviewDay()) return;
        if (st.modal !== today()) {
            if (m && m.gf > m.ga && window.AECMReview && AECMReview.canStore && AECMReview.canStore()) return askRate();
            if (m && m.gf > m.ga && shareOk()) return askShare(m);
            if (adsOk() && poor() && app.adAvailable('sponsor')) return askVideo(true);
        }
        // bandeau qui se referme seul : le joueur a joué, mais n'a pris aucun bonus aujourd'hui
        if (st.today >= 3 && st.toast !== today() && st.modal !== today() && adsOk() && !Object.keys(app.adState().n).length && window.Ads26 && Ads26.offer('sponsor')) { st.toast = today(); save(); }
    }
    setInterval(() => {
        try {
            if (!after && !wait) return;
            if (!quiet(!wait) || since(lastAd) < 60000) { calm = 0; return; }
            if (++calm < 3) return;                                     // laisser voir l'accueil d'abord
            if (wait) {                                                 // ouvert depuis un rappel du téléphone
                const w = wait;
                if (w.go === 'share') { wait = null; return AECMShare.open(); }
                if (app.adAvailable('sponsor') || app.adAvailable('credits')) { wait = null; return askVideo(false); }
                if (Date.now() > w.end) wait = null;                    // pas de vidéo (hors connexion) : on n'insiste pas
                return;
            }
            calm = 0; decide();
        } catch (e) { after = false; wait = null; console.warn('[invite26]', e); }
    }, 1000);

    // ── les fenêtres ──
    function modal(html, act) {
        close();
        const el = document.createElement('div'); el.id = 'i26'; el.innerHTML = `<div class="i26-box" role="dialog">${html}</div>`;
        el.onclick = e => { const b = e.target.closest('[data-a]'); if (b) { close(); act(b.dataset.a); } };
        document.body.appendChild(el);
    }
    function close() { const e = document.getElementById('i26'); if (e) e.remove(); }

    function askShare(m) {
        st.modal = today(); st.shareAt = Date.now(); st.shareNo++; save();      // remis à zéro dès qu'il partage
        const b = AECMShare.bonus();
        modal(`<div class="i26-crest">${clubCrestSVG(m.me)}</div><h3>${T('Fais grandir la communauté')}</h3>
            <p>${esc(TF('{club} a gagné ! Partage cette victoire avec tes amis : chaque nouveau coach fait grandir la communauté AECM.', { club: m.me }))}</p>
            ${b ? `<b class="i26-gain">${b}</b><small>${T('pour ton club, une fois par jour')}</small>` : ''}
            <div class="i26-btn"><button type="button" class="is-ghost" data-a="no">${T('Plus tard')}</button><button type="button" data-a="yes">${T('Partager')}</button></div>`,
            a => { if (a === 'yes') AECMShare.open({ mode: 'match', me: m.me, opp: m.opp, gf: m.gf, ga: m.ga, head: T('Victoire') }); });
    }
    // la note sur le Play Store : texte neutre, sans récompense
    function askRate() {
        st.modal = today(); save(); AECMReview.storeShown();
        modal(`${AECMReview.STARS}<h3>${T('Note AECM 26 sur Google Play')}</h3>
            <p>${T('Donne ta note et dis ce que tu penses du jeu : ton avis aide les autres coachs et guide les prochaines mises à jour.')}</p>
            <div class="i26-btn"><button type="button" class="is-ghost" data-a="no">${T('Plus tard')}</button><button type="button" data-a="yes">${T('Noter le jeu')}</button></div>`,
            a => { if (a === 'yes') AECMReview.openStore(); });
    }
    function askVideo(auto) {
        if (auto) { st.modal = today(); st.adAt = Date.now(); st.adNo++; save(); }
        const sp = app.adAvailable('sponsor'), cr = app.adAvailable('credits');
        modal(`<i class="i26-hero">${R3.art('gift')}</i><h3>${auto ? T('La caisse du club est basse') : T('Tes bonus du jour')}</h3>
            <p>${T('Regarde une courte vidéo et choisis ton bonus. C’est toi qui décides.')}</p>
            <div class="i26-two">${sp ? `<button type="button" data-a="sponsor"><i class="i26-art">${R3.art('cash')}</i><span><b>${ltr(money())}</b><small>${T('Budget club')}</small></span></button>` : ''}
            ${cr ? `<button type="button" class="is-ghost" data-a="credits"><i class="i26-art">${R3.art('coin1')}</i><span><b>${ltr('+' + AD_PLACEMENTS.credits.reward)}</b><small>${T('crédits')}</small></span></button>` : ''}</div>
            <button type="button" class="i26-no" data-a="no">${T('Plus tard')}</button>`,
            a => { if (a === 'sponsor') app.watchAdForSponsor(); else if (a === 'credits') app.watchAdForCredits(); });
    }
    // une vidéo regardée, d'où qu'elle vienne : le joueur aime ces bonus, le compteur de refus repart
    const _rw = G.runRewardedAd;
    G.runRewardedAd = async function () { const ok = await _rw.apply(this, arguments); if (ok) { st.adNo = 0; save(); } return ok; };

    window.AECMInvite = {
        // rappel de midi du jour donné : un jour sur quatre les bonus, un sur quatre le partage, sinon le message habituel
        midday(ts) {
            const a = window.app, d = new Date(ts), k = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY) % 4;
            if (!a || !a.userClubName) return null;
            if (k === 1 && st.n >= 3 && a.showsForcedAds()) return { go: 'bonus', title: TF('{n} primes de sponsor t’attendent', { n: AD_PLACEMENTS.sponsor.cap }),
                text: TF('Une courte vidéo = {money} pour {club}. Passe les prendre, coach.', { money: money(), club: a.userClubName }) };
            if (k === 3 && st.n >= 5 && ts - st.sharedAt > 10 * DAY) return { go: 'share', title: T('Fais grandir la communauté'),
                text: TF('Un ami aime le foot ? Partage AECM 26 avec lui : {money} pour {club}.', { money: money(), club: a.userClubName }) };
            return null;
        },
        // Android : le joueur a touché un de ces rappels
        go(kind) { if (kind === 'share' || kind === 'bonus') { wait = { go: kind, end: Date.now() + 90000 }; calm = 0; } },
        askShare, askVideo, askRate, close, state: () => Object.assign({}, st)
    };

    const css = document.createElement('style');
    css.textContent = `#i26{position:fixed;inset:0;z-index:9995;display:flex;align-items:center;justify-content:center;padding:12px;background:rgba(10,14,23,.86);font-family:Inter,sans-serif}
.i26-art{width:46px;height:46px;flex:none}.i26-art svg{width:100%!important;height:100%!important}.i26-hero{display:block;width:104px;height:104px;margin:-6px auto 4px}.i26-hero svg{width:100%;height:100%}.i26-box{width:min(420px,100%);max-height:100%;overflow-y:auto;padding:18px;border-radius:22px;background:radial-gradient(circle at 50% 0,rgba(249,115,22,.42),transparent 58%),#1f2937;color:#fff;text-align:center}
.i26-crest{width:64px;height:64px;margin:0 auto 8px}.i26-crest svg{display:block;width:100%;height:100%}
.i26-box h3{margin:0;font:600 28px/1 Teko,Inter,sans-serif;text-transform:uppercase}
.i26-box p{margin:8px 0 12px;font:500 13px/1.45 Inter,sans-serif;color:#cbd5e1;overflow-wrap:anywhere}
.i26-gain{display:block;font:600 28px/1 Teko,sans-serif;color:#f97316}
.i26-box>small{display:block;margin-bottom:12px;font:600 11px Inter,sans-serif;color:#cbd5e1}
.i26-btn,.i26-two{display:flex;gap:8px}
.i26-box button{flex:1;min-width:0;min-height:46px;padding:8px 12px;border:0;border-radius:12px;background:#f97316;color:#fff;font:800 13px Inter,sans-serif}
.i26-box .is-ghost{background:#374151}
.i26-two button{display:flex;align-items:center;justify-content:center;gap:10px;min-height:58px;text-align:start}
.i26-two svg{width:20px;height:20px;flex:none}
.i26-two b{display:block;font:600 24px/1 Teko,sans-serif}.i26-two small{display:block;font:700 11px Inter,sans-serif}
.i26-box .i26-no{width:100%;margin-top:8px;background:transparent;color:#cbd5e1}`;
    document.head.appendChild(css);
})();
