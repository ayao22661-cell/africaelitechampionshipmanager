// AECM 26 — vidéos récompensées proposées au bon moment (26 déc. 2026). Toujours volontaires.
// Avant, il fallait aller les chercher dans la Boutique ou la Messagerie. Mêmes récompenses et mêmes
// limites par jour (AD_PLACEMENTS, app.js), à deux endroits où elles servent :
//  1. l'écran des notes d'après-match : le débrief (budget + crédits) ;
//  2. quand le budget ou les crédits manquent pour une action : la prime de sponsor ou les crédits bonus.
(function () {
    'use strict';
    if (typeof GameManager === 'undefined') return;
    const G = GameManager.prototype;
    const T = s => (typeof window.t === 'function' ? window.t(s) : s);
    const PLAY = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>';
    const ltr = s => '<bdi dir="ltr">' + s + '</bdi>';   // en arabe, « +180 K€ » se retournait
    const money = pl => ltr('+' + formatMoney(app.sponsorAmount(AD_PLACEMENTS[pl].money)));

    window.Ads26 = {
        postMatchButton() {
            try {
                // vidéo pas encore chargée : la place est gardée, ready() y met le bouton
                if (!app.adAvailable('postMatch')) return app.adLeft('postMatch') > 0 ? '<i class="a26-wait" hidden></i>' : '';
                return `<button type="button" class="a26-pm" onclick="Ads26.postMatch(this)"><i class="a26-art">${R3.art('gift')}</i><span><small>${T('Vidéos bonus')}</small>${money('postMatch')} · <bdi>${ltr('+' + AD_PLACEMENTS.postMatch.reward)} ${T('crédits')}</bdi></span></button>`;
            } catch (e) { return ''; }
        },
        ready() {
            const w = document.querySelector('.a26-wait');
            if (w && app.adAvailable('postMatch')) w.outerHTML = this.postMatchButton();
        },
        async postMatch(b) {
            if (b.disabled) return;
            b.disabled = true;
            const ok = await app.runRewardedAd('postMatch');
            if (!ok) { b.disabled = false; return; }
            b.remove();
            app.messages = (app.messages || []).filter(m => m.type !== 'adOffer');   // même offre dans la messagerie : déjà prise
            app.saveGame();
        },
        async take(b, pl) {
            if (b.disabled) return;
            b.disabled = true;
            hide();
            await (pl === 'credits' ? app.watchAdForCredits() : app.watchAdForSponsor());
        },
        offer: pl => offer(pl)
    };

    // ── budget insuffisant : la prime de sponsor, au moment où elle sert ──
    const SHORT_OF = ['Budget insuffisant', 'Budget insuffisant.', 'Budget insuffisant !', 'Budget insuffisant pour cette mission.', 'Budget insuffisant pour cette offre.',
        'Budget insuffisant pour ce déplacement.', 'Fonds insuffisants.', 'Fonds insuffisants pour ce transfert.', 'Fonds insuffisants pour envoyer un recruteur.',
        'Budget insuffisant — il manque {amount}.', 'Fonds insuffisants pour superviser ce joueur ({amount}).'];
    const isShort = msg => {
        msg = String(msg || '');
        return /^(Budget insuffisant|Fonds insuffisants)/.test(msg) || SHORT_OF.some(k => {
            const v = T(k), i = v.indexOf('{amount}');
            if (i < 0) return msg === v;
            const a = v.slice(0, i), z = v.slice(i + 8);
            return msg.length > a.length + z.length && msg.startsWith(a) && msg.endsWith(z);
        });
    };
    const noCredits = msg => {
        const [a, z] = T('Il vous manque {n} crédits.').split('{n}');
        msg = String(msg || '');
        return z !== undefined && msg.startsWith(a) && msg.endsWith(z) && /^[\d\s.,]+$/.test(msg.slice(a.length, msg.length - z.length));
    };
    let last = 0, timer = 0;
    function hide() { clearTimeout(timer); const el = document.getElementById('a26-sp'); if (el) el.classList.remove('on'); }
    function offer(pl) {
        if (Date.now() - last < 60000 || app.liveMatch || !app.adAvailable(pl)) return false;
        last = Date.now();
        let el = document.getElementById('a26-sp');
        if (!el) { el = document.createElement('div'); el.id = 'a26-sp'; document.body.appendChild(el); }
        el.innerHTML = `<i class="a26-art">${R3.art(pl === 'credits' ? 'coin1' : 'cash')}</i><div><small>${T('Vidéos bonus')} · ${T(AD_PLACEMENTS[pl].label)}</small><b>${pl === 'credits' ? ltr('+' + AD_PLACEMENTS.credits.reward) : money('sponsor')}</b></div>
            <button type="button" onclick="Ads26.take(this,'${pl}')">${PLAY}${T('Regarder')}</button>`;
        el.classList.add('on');
        clearTimeout(timer); timer = setTimeout(hide, 9000);
        return true;
    }
    const _note = G.showNotification;
    G.showNotification = function (msg) {
        const r = _note.apply(this, arguments);
        try { if (isShort(msg)) offer('sponsor'); else if (noCredits(msg)) offer('credits'); } catch (e) {}
        return r;
    };

    const st = document.createElement('style');
    st.textContent = `.a26-pm{margin-top:auto;width:100%;display:flex;align-items:center;justify-content:center;gap:8px;min-height:36px;padding:6px 10px;border:0;border-radius:10px;background:#374151;color:#fff;font:800 11px Inter,sans-serif}
.a26-pm + .pmx-close{margin-top:0}
.a26-pm svg,#a26-sp svg{width:16px;height:16px;flex:none}
.a26-pm svg{color:#f97316}
.a26-pm small{display:block;font:700 9.5px Inter,sans-serif;color:#cbd5e1}
.a26-pm:disabled{opacity:.5}
#a26-sp{position:fixed;left:50%;bottom:calc(env(safe-area-inset-bottom,0px) + 14px);transform:translate(-50%,20px);z-index:10001;display:flex;align-items:center;gap:16px;max-width:92vw;
padding:10px 12px 10px 16px;border-radius:14px;background:#1f2937;box-shadow:0 14px 40px rgba(0,0,0,.55);color:#fff;opacity:0;pointer-events:none;transition:opacity .25s,transform .25s}
#a26-sp.on{opacity:1;transform:translate(-50%,0);pointer-events:auto}
.a26-art{width:52px;height:52px;flex:none;margin:-10px -4px -10px 0}#a26-sp .a26-art svg,.a26-pm .a26-art svg{width:100%;height:100%}.a26-pm .a26-art{width:32px;height:32px;margin:-4px 0}#a26-sp small{display:block;font:700 11px Inter,sans-serif;color:#cbd5e1}
#a26-sp b{font:600 24px/1 Teko,sans-serif;color:#f97316}
#a26-sp button{display:flex;align-items:center;gap:6px;min-height:40px;padding:8px 14px;border:0;border-radius:10px;background:#f97316;color:#fff;font:800 12px Inter,sans-serif}`;
    document.head.appendChild(st);
})();
