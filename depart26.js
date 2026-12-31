// AECM 26 — Nouvelle carrière en images : championnats en pastilles et clubs en écussons
// (les deux listes déroulantes restent dessous, ce sont elles que lit startGame).
(function () {
    'use strict';
    if (typeof GameManager === 'undefined') return;
    const G = GameManager.prototype, $ = id => document.getElementById(id);
    const land = n => { const m = String(n || '').match(/\(([^)]+)\)/); return m ? m[1].replace('Afr. Sud', 'Afrique du Sud') : n; };

    function box() {
        let b = $('d26'); if (b) return b;
        const sel = $('setup-league'); if (!sel) return null;
        b = document.createElement('div'); b.id = 'd26'; b.innerHTML = '<div class="d26-l"></div><div class="d26-c"></div>';
        sel.insertAdjacentElement('afterend', b);
        b.addEventListener('click', e => {
            const l = e.target.closest('[data-l]'), c = e.target.closest('[data-c]');
            if (l && sel.value !== l.dataset.l) { sel.value = l.dataset.l; app.updateSetupClubs(); }
            if (c) { const s = $('setup-club'); s.value = c.dataset.c; app.updateSetupClubPreview(); }
            if ((l || c) && window.SFX && SFX.select) SFX.select();
        });
        return b;
    }
    let shown = '';
    function draw(a) {
        const b = box(), sel = $('setup-league'), club = $('setup-club');
        if (!b || !sel || !club || !sel.value) return;
        const names = Array.from(club.options).map(o => o.value), key = sel.value + '|' + names.join() + '|' + (window.app && app.lang);
        if (key !== shown) {
            shown = key;
            b.querySelector('.d26-l').innerHTML = Array.from(sel.options).map(o => `<button type="button" data-l="${o.value}">${t(land(o.textContent.trim()))}</button>`).join('');
            const st = ((a.globalData || {})[sel.value] || {}).standings || [];
            b.querySelector('.d26-c').innerHTML = names.map(n => {
                const f = (st.find(x => x.name === n) || {}).force;
                return `<button type="button" data-c="${n.replace(/"/g, '&quot;')}"><i>${clubCrestSVG(n)}</i><b>${n}</b>${f ? `<em>${Math.round(f)}</em>` : ''}</button>`;
            }).join('');
            b.querySelector('.d26-c').scrollTop = 0;
        }
        b.querySelectorAll('[data-l]').forEach(x => x.classList.toggle('is-on', x.dataset.l === sel.value));
        b.querySelectorAll('[data-c]').forEach(x => x.classList.toggle('is-on', x.dataset.c === club.value));
        const on = b.querySelector('[data-l].is-on'), r = on && on.parentElement;
        if (on) r.scrollLeft = on.offsetLeft - r.clientWidth / 2 + on.offsetWidth / 2;
    }
    const _p = G.updateSetupClubPreview;
    G.updateSetupClubPreview = function () {
        const r = _p.apply(this, arguments);
        try { draw(this); } catch (e) { console.warn('[depart26]', e); }
        return r;
    };

    const st = document.createElement('style');
    st.textContent = `
#setup-modal{background:linear-gradient(180deg,rgba(10,14,23,.55),#0a0e17 88%),url(img/r3/bg_stade.webp) center/cover}
#setup-modal>.panel-glass{background:rgba(14,21,34,.86)!important;border:0!important;border-radius:20px!important;box-shadow:0 30px 60px -20px #000}
#setup-modal>.panel-glass>.absolute{display:none}
#setup-modal .setup-lang-grid button:not(.is-on){background:var(--u-card);box-shadow:var(--u-lift)}
#d26~*,#setup-league,#setup-club{display:none!important}
#d26{display:grid;gap:8px;min-height:0}
.d26-l{position:relative;display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;padding:3px;border-radius:13px;background:var(--u-rail,#0a0e17)}.d26-l::-webkit-scrollbar{display:none}
.d26-l button{flex:none;min-height:34px;padding:0 13px;border-radius:10px;font:700 12px Inter,sans-serif;color:#cbd5e1}.d26-l .is-on{background:var(--u-btn,#f97316);color:#fff}
.d26-c{display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));gap:7px;max-height:44dvh;overflow-y:auto;scrollbar-width:none;padding:2px}.d26-c::-webkit-scrollbar{display:none}
.d26-c button{position:relative;display:grid;justify-items:center;align-content:start;gap:4px;min-height:92px;padding:8px 4px 6px;border-radius:14px;background:var(--u-card);color:#e2e8f0;transition:transform .16s}
.d26-c button:active{transform:scale(.95)}.d26-c .is-on{background:linear-gradient(180deg,#c2540f,#3a2320);color:#fff}
.d26-c i{width:46px;height:46px;filter:drop-shadow(0 5px 6px rgba(0,0,0,.5))}.d26-c i svg{width:100%;height:100%}
.d26-c b{font:700 10.5px/1.15 Inter,sans-serif;text-align:center}.d26-c em{position:absolute;top:5px;inset-inline-end:7px;font:600 16px/1 Teko,sans-serif;color:#fb923c}.d26-c .is-on em{color:#fff}
#setup-modal #setup-club-preview{flex-direction:column;text-align:center;gap:6px!important;padding:12px 8px!important;border:0!important;background:radial-gradient(circle at 50% 30%,rgba(249,115,22,.42),transparent 68%)!important}
#setup-modal #setup-club-preview>.w-14{width:92px;height:92px;filter:drop-shadow(0 12px 12px rgba(0,0,0,.55))}
#setup-modal #setup-club-preview p.truncate{font:600 24px/1 Teko,sans-serif;text-transform:uppercase;white-space:normal}#setup-modal #setup-club-preview .flex{justify-content:center}
#setup-modal #setup-portrait{border:0!important;border-radius:18px!important;background:radial-gradient(circle at 50% 35%,rgba(249,115,22,.4),transparent 70%)!important}
html.land #setup-modal[data-step="3"]>.panel-glass{grid-template-columns:minmax(0,1fr) 236px;grid-template-rows:auto minmax(0,1fr) auto;row-gap:6px;padding:12px 14px!important;height:96dvh}
html.land #setup-modal[data-step="3"]>.panel-glass>.text-center{min-height:32px}
html.land #setup-modal[data-step="3"] .space-y-4>div:nth-child(3){grid-row:2/span 2;display:flex;flex-direction:column;min-height:0}html.land #setup-modal[data-step="3"] .space-y-4>div:nth-child(3)>label,html.land #setup-modal[data-step="3"] .space-y-4>div:nth-child(4)>label{display:none}
html.land #setup-modal[data-step="3"] #d26{flex:1;grid-template-rows:auto minmax(0,1fr)}html.land #setup-modal[data-step="3"] .d26-c{max-height:none}
html.land #setup-modal[data-step="3"] .space-y-4>div:nth-child(4){grid-row:2;min-height:0;overflow-y:auto;scrollbar-width:none}
html.land #setup-modal[data-step="3"]>.panel-glass>.setup-sign{grid-column:2;grid-row:3;padding-inline:8px;letter-spacing:0;text-transform:none}
html.land #setup-modal[data-step="2"]>.panel-glass{grid-template-rows:auto auto minmax(0,1fr) auto;height:94dvh;padding:12px 16px!important}
html.land #setup-modal[data-step="2"] .space-y-4>div:nth-child(1){grid-column:2;grid-row:2;z-index:1}
html.land #setup-modal[data-step="2"] .space-y-4>div:nth-child(2){grid-column:1/-1;grid-row:2/span 2;min-height:0}html.land #setup-modal[data-step="2"] .space-y-4>div:nth-child(2)>label{display:none}
html.land #setup-modal[data-step="2"] .space-y-4>div:nth-child(2)>div{flex-direction:row!important;gap:18px;height:100%;padding:0!important;border:0!important;background:none!important}
html.land #setup-modal[data-step="2"] #setup-portrait{flex:1 1 0;align-self:stretch;aspect-ratio:auto;max-height:none!important;min-height:0!important}
html.land #setup-modal[data-step="2"] #setup-portrait+div{flex:1 1 0;align-self:flex-end}html.land #setup-modal[data-step="2"] #setup-suit-swatches button{width:44px;height:38px;border-radius:11px}html.land #setup-modal[data-step="2"] #setup-portrait+div .btn-secondary{min-height:38px;font-size:12px}
html.land #setup-modal[data-step="2"]>.panel-glass>.text-center{grid-column:1/-1}html.land #setup-modal[data-step="2"]>.panel-glass>.setup-next{grid-column:2;grid-row:4}
#setup-modal #setup-manager-name{min-height:48px;font-size:16px;border:0;background:var(--u-inset,#0a0e17)}`;
    document.head.appendChild(st);
})();
