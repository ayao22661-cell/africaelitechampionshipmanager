/* ═══════════════════════════════════════════════════════════════════════════
 * VITRINE — essayer avant d'acheter. Un stade, un maillot ou une célébration s'ouvre en 3D
 * (une seule scène à la fois, créée à l'ouverture, détruite à la fermeture).
 * Les prix, les achats et les textes légaux restent ceux de la Boutique (buyStadium, buyKit, buyCelebration).
 * ═══════════════════════════════════════════════════════════════════════════ */
(() => {
    'use strict';
    const G = GameManager.prototype;
    const T = s => (window.t ? t(s) : s), TF = (s, o) => (window.tf ? tf(s, o) : s);
    let seq = 0;

    const KINDS = {
        stadium: { list: () => STADIUM_DESIGNS, own: 'ownsStadium', buy: 'buyStadium', cur: a => a.activeStadium || 'terre', title: 'Stades' },
        kit: { list: () => KIT_DESIGNS, own: 'ownsKit', buy: 'buyKit', cur: a => a.activeKit || 'origin', title: 'Maillots du club' },
        cel: { list: () => GOAL_CELEBRATIONS, own: 'ownsCelebration', buy: 'buyCelebration', cur: a => a.activeCelebration || 'classic', title: 'Célébrations de but' },
        suit: { list: () => Object.keys(MANAGER_SUITS).map(k => { const s = MANAGER_SUITS[k], i = CREDIT_SHOP.find(x => x.unlock === k); return { id: k, label: s.label, cost: i ? i.cost : null, tier: 'credits', item: i && i.id }; }), own: (a, id) => !MANAGER_SUITS[id].premium || a.ownsCosmetic(id), buy: (a, d) => (!MANAGER_SUITS[d.id].premium || a.ownsCosmetic(d.id) ? a.setManagerSuit(d.id) : a.buyCredit(d.item)), cur: a => (a.manager && a.manager.avatarStyle) || 'navy', title: 'Garde-robe du manager' }
    };
    const stop = box => { try { Match3D.stopEmbedded && Match3D.stopEmbedded(box); } catch (e) {} try { Match3D.stopStadiumPreview && Match3D.stopStadiumPreview(); } catch (e) {} };

    function close() {
        const el = document.getElementById('v26'); if (!el) return;
        seq++; stop(el.querySelector('.v26-3d')); el.remove();
    }

    async function scene(app, el, kind, d) {
        const my = ++seq, box = el.querySelector('.v26-3d'), wait = el.querySelector('.v26-wait');
        stop(box); box.classList.remove('is-ready'); wait.hidden = false;
        await new Promise(r => setTimeout(r, 40));
        if (my !== seq || !window.Match3D) return;
        let ok = false;
        try {
            if (kind === 'stadium') {
                const st = app.stadiumOf(app.userClubName);
                ok = await Match3D.stadiumPreview(box, { club: app.userClubName, capacity: st.capacity, name: st.name, weather: 'clear', fill: 0.95, design: d.id });
            } else if (kind === 'suit') {
                ok = await Match3D.coachViewer(box, { club: app.userClubName, suit: d.id });
            } else {
                const prev = ACTIVE_KIT;                       // le maillot essayé, le temps de fabriquer la scène
                if (kind === 'kit') ACTIVE_KIT = { club: app.userClubName, id: d.id };
                try {
                    const p = (app.userSquad || []).filter(x => x.position !== 'GB').sort((a, b) => (b.ovr || 0) - (a.ovr || 0))[0] || {};
                    ok = await Match3D.modelViewer(box, { club: app.userClubName, name: p.name, position: p.position || 'ATT', cel: kind === 'cel' ? d.id : '' });
                } finally { ACTIVE_KIT = prev; }
            }
        } catch (e) { console.warn('[Vitrine]', e); }
        if (my !== seq) { if (!document.getElementById('v26')) stop(box); return; }
        wait.hidden = !!ok; box.classList.toggle('is-ready', !!ok);
        if (!ok) wait.textContent = T('La vue 3D n’est pas disponible sur ce téléphone.');
    }

    function fill(app, el, kind, d) {
        const K = KINDS[kind], owned = typeof K.own === 'function' ? K.own(app, d.id) : app[K.own](d.id), worn = K.cur(app) === d.id, gem = d.tier === 'gems';
        const miss = owned ? 0 : d.cost - (gem ? app.gems || 0 : app.credits || 0);
        el.querySelector('.v26-name').textContent = T(d.label);
        el.querySelector('.v26-desc').textContent = d.desc ? T(d.desc) : kind === 'kit' ? T('Porté en match par toute votre équipe.') : kind === 'suit' ? T('Porté au bureau, sur le banc et en conférence de presse.') : owned ? T('Jouée par votre buteur après un but.') : T('Ce geste n’apparaît en match qu’une fois débloqué.');
        const act = el.querySelector('.v26-act');
        if (!owned && d.cost == null) {                     // récompense du Pass de saison : on y conduit
            act.innerHTML = `<button type="button" class="v26-buy">${icon('medal', 'w-5 h-5')} ${T('Pass de saison')}</button>`;
            act.firstElementChild.onclick = () => { close(); app.switchView('awards'); };
            el.querySelectorAll('.v26-dots button').forEach(b => b.classList.toggle('is-on', b.dataset.id === d.id));
            return;
        }
        act.innerHTML = worn ? `<span class="v26-on">${icon('check', 'w-4 h-4')} ${T('Actif')}</span>`
            : miss > 0 ? `<p class="v26-miss">${gem ? TF('Il vous manque {n} gemmes.', { n: miss }) : TF('Il vous manque {n} crédits.', { n: miss })}</p>
                <button type="button" class="v26-buy is-more" data-more>${icon(gem ? 'gem' : 'coin', 'w-5 h-5')} ${gem ? T('Obtenir des gemmes') : T('Obtenir des crédits')}</button>`
            : `<button type="button" class="v26-buy" data-buy>${owned ? T('Utiliser') : `${T('Débloquer')} <b>${d.cost}</b> ${icon(gem ? 'gem' : 'coin', 'w-5 h-5')}`}</button>`;
        const buy = act.querySelector('[data-buy]'), more = act.querySelector('[data-more]');
        if (buy) buy.onclick = () => { if (typeof K.buy === 'function') K.buy(app, d); else app[K.buy](d.id); fill(app, el, kind, d); };
        if (more) more.onclick = () => {
            close(); app.setShopPane('store');
            const to = document.getElementById(gem ? 'shop-gems-section' : 'shop-ads-section');
            if (to) (to.firstElementChild || to).scrollIntoView({ behavior: 'smooth', block: 'center' });
        };
        el.querySelectorAll('.v26-dots button').forEach(b => b.classList.toggle('is-on', b.dataset.id === d.id));
    }

    G.tryItem = function (kind, id) {
        const K = KINDS[kind], list = K && K.list(), d = list && list.find(x => x.id === id);
        if (!d) return;
        close();
        const el = document.createElement('div'); el.id = 'v26'; el.className = 'is-' + kind;
        el.innerHTML = `<div class="v26-box">
            <div class="v26-3d"><span class="v26-wait">${T('Chargement…')}</span></div>
            <div class="v26-side"><small>${T(K.title)}</small><h3 class="v26-name"></h3><p class="v26-desc"></p>
                <div class="v26-dots">${list.map(x => `<button type="button" data-id="${x.id}" aria-label="${T(x.label)}"></button>`).join('')}</div>
                <div class="v26-act"></div></div>
            <button type="button" class="v26-x" aria-label="${T('Fermer')}">${icon('close', 'w-4 h-4')}</button></div>`;
        document.body.appendChild(el);
        el.onclick = e => { if (e.target === el) close(); };
        el.querySelector('.v26-x').onclick = close;
        const show = x => { fill(this, el, kind, x); scene(this, el, kind, x); };
        el.querySelectorAll('.v26-dots button').forEach(b => { b.onclick = () => show(list.find(x => x.id === b.dataset.id)); });
        show(d);
    };

    // ── AMBIANCE ── chaque rubrique a son lieu en arrière-plan (images 3D floutées, ≈ 5 Ko chacune)
    const PLACE = { dashboard: 'stade', campus: 'stade', match: 'stade', standings: 'pelouse', caf: 'pelouse', awards: 'pelouse', shop: 'stade', squad: 'vestiaire', tactics: 'vestiaire',
        training: 'pelouse', academy: 'pelouse', market: 'presse', coaches: 'presse', staff: 'bureau', manager: 'bureau', settings: 'bureau', legacy: 'bureau' };
    const _sv = G.switchView;
    G.switchView = function (id) {
        const r = _sv.apply(this, arguments);
        if (PLACE[id]) document.documentElement.dataset.place = PLACE[id];
        return r;
    };
    document.documentElement.dataset.place = 'stade';

    // ── EN-TÊTE ── monnaies, cadeau et courrier en objets 3D ; les onglets de navigation restent en flat design (choix de Yao)
    const swap = (svg, f) => { if (svg && !svg.dataset.r3) { const d = document.createElement('div'); d.innerHTML = R3.art(f, 'nav3'); const n = d.firstElementChild; n.dataset.r3 = 1; svg.replaceWith(n); } };
    function relook() {
        const pills = document.querySelectorAll('.sm-pills .sm-pill');
        ['coin1', 'gem1', 'cash'].forEach((f, i) => pills[i] && swap(pills[i].querySelector('svg'), f));
        const g = document.querySelector('.sm-shopbtn svg'), m = document.querySelector('.sm-inboxbtn svg');
        swap(g, 'gift'); swap(m, 'mail');
    }
    // ── PETITES ICÔNES ── dans les panneaux, le trait plat devient l'objet 3D, sans prendre plus de place (boutons, onglets et notes en étoiles : inchangés)
    const up = () => document.querySelectorAll('main svg[data-ic], .sp-sheet .pm-badge svg[data-ic]').forEach(s => {
        if (s.dataset.seen || !s.getClientRects().length) return;
        s.dataset.seen = 1;
        if (s.dataset.ic === 'star' || s.closest('button:not(.wk-slot), .seg, .sm-hub-tabs, .sm-chips, #view-match, .vt-tag')) return;
        const d = document.createElement('div'); d.innerHTML = R3.art(s.dataset.ic, (s.getAttribute('class') || '') + ' i3d'); s.replaceWith(d.firstElementChild);
    });
    const _as = G.attachSheet;
    if (_as) G.attachSheet = function () { const r = _as.apply(this, arguments); up(); return r; };
    let upT = 0;
    const main = document.querySelector('main');
    if (main) new MutationObserver(() => { if (!upT && !(window.app && app.liveMatch && app.liveMatch.interval)) upT = setTimeout(() => { upT = 0; up(); }, 60); }).observe(main, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    relook();
    addEventListener('load', () => { relook(); setTimeout(relook, 800); });
})();
