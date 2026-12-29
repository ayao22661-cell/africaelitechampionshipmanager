/* =====================================================================
 * AECM — slots26.js (1.0.53)
 * Deux emplacements de carrière. SaveStore (app.js) lit l'emplacement actif
 * (localStorage AECM_SLOT) avant le démarrage ; changer d'emplacement = on
 * sauvegarde, on note le choix, on recharge la page.
 *  - Réglages > Sauvegarde : les deux carrières, « Jouer » / « Nouvelle carrière ».
 *  - Au lancement, si les deux emplacements sont occupés : choix de la carrière.
 * Charte : fond ui-900/800, orange #f97316, Teko/Inter, aucune bordure.
 * ===================================================================== */
(function () {
    if (typeof GameManager === 'undefined' || typeof SaveStore === 'undefined') return;
    const G = GameManager.prototype;
    const tr = s => (typeof t === 'function' ? t(s) : s);
    const tfm = (s, o) => (typeof tf === 'function' ? tf(s, o) : s.replace(/\{(\w+)\}/g, (m, k) => o[k]));
    const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const meta = n => { try { return JSON.parse(localStorage.getItem('AECM_SlotMeta_' + n) || 'null'); } catch (e) { return null; } };
    const crest = n => { try { return typeof clubCrestSVG === 'function' && n ? clubCrestSVG(n) : ''; } catch (e) { return ''; } };
    const when = ms => { try { return new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) + ' ' + new Date(ms).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } };

    const css = document.createElement('style');
    css.textContent = `
.sl26-list{display:flex;flex-direction:column;gap:8px;margin:0 0 12px}
.sl26-row{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:12px;background:#1f2937}
.sl26-row.is-on{background:rgba(249,115,22,.12)}
.sl26-cr{width:30px;height:34px;flex:none;display:flex}
.sl26-cr svg{width:100%;height:100%}
.sl26-num{width:30px;height:34px;flex:none;display:flex;align-items:center;justify-content:center;font-family:Teko,sans-serif;font-size:24px;color:#64748b;background:#111827;border-radius:8px}
.sl26-id{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.sl26-id small{font-size:9px;font-weight:800;letter-spacing:.16em;text-transform:uppercase;color:#fb923c}
.sl26-id b{font-family:Teko,sans-serif;font-weight:600;font-size:19px;line-height:1;color:#fff;text-transform:uppercase;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sl26-id span{font-size:10px;color:#94a3b8}
.sl26-go{flex:none;padding:8px 12px;border-radius:9px;background:#f97316;color:#fff;font-size:10px;font-weight:800;letter-spacing:.1em;text-transform:uppercase}
.sl26-go.is-ghost{background:#111827;color:#cbd5e1}
.sl26-tag{flex:none;font-size:9px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;color:#f97316}
#sl26-pick{position:fixed;inset:0;z-index:9990;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(10,14,23,.94);font-family:Inter,system-ui,sans-serif}
#sl26-pick .sl26-box{width:min(440px,100%);background:#111827;border-radius:18px;padding:18px}
#sl26-pick h3{margin:0 0 4px;font-family:Teko,sans-serif;font-weight:600;font-size:28px;line-height:1;color:#fff;text-transform:uppercase}
#sl26-pick p{margin:0 0 14px;font-size:11px;color:#94a3b8}
`;
    document.head.appendChild(css);

    function rowHTML(n, inPicker) {
        const m = meta(n), on = SaveStore.SLOT === n;
        const has = on ? !!SaveStore.read() : !!m;
        const head = tfm('Carrière {n}', { n });
        const info = has && m ? `<b>${esc(m.club)}</b><span>${esc(tfm('Saison {s}', { s: m.season || 1 }))} · ${esc(when(m.t))}</span>`
            : has ? `<b>${esc(tr('Carrière en cours'))}</b><span></span>`
            : `<b>${esc(tr('Emplacement libre'))}</b><span>${esc(tr('Commencez un nouveau club ici, sans toucher à l’autre carrière'))}</span>`;
        let act;
        if (inPicker) act = `<button type="button" class="sl26-go" onclick="app.switchSlot(${n}, true)">${has ? tr('Jouer') : tr('Nouvelle carrière')}</button>`;
        else if (on) act = `<span class="sl26-tag">${tr('En cours')}</span>`;
        else act = `<button type="button" class="sl26-go${has ? '' : ' is-ghost'}" onclick="app.switchSlot(${n})">${has ? tr('Jouer') : tr('Nouvelle carrière')}</button>`;
        const ic = has && m ? `<span class="sl26-cr">${crest(m.club)}</span>` : `<span class="sl26-num">${n}</span>`;
        return `<div class="sl26-row${on && !inPicker ? ' is-on' : ''}">${ic}<div class="sl26-id"><small>${esc(head)}</small>${info}</div>${act}</div>`;
    }
    const listHTML = inPicker => `<div class="sl26-list">${rowHTML(1, inPicker)}${rowHTML(2, inPicker)}</div>`;

    // Réglages > Sauvegarde : les deux carrières en tête du panneau
    const _panel = G.renderBackupPanel;
    G.renderBackupPanel = function () {
        _panel.apply(this, arguments);
        const box = document.getElementById('backup-panel');
        if (!box || box.querySelector('.sl26-list')) return;
        box.insertAdjacentHTML('afterbegin', listHTML(false));
    };

    G.switchSlot = function (n, fromPicker) {
        n = n === 2 ? 2 : 1;
        try { sessionStorage.setItem('AECM_SLOT_PICKED', '1'); } catch (e) {}
        if (n === SaveStore.SLOT) { closePicker(); return; }
        if (this.liveMatch) { this.showNotification(tr('Terminez le match avant de changer de carrière.'), 'warning'); return; }
        try { if (SaveStore.read() && this.userClubName) this.saveGame(); } catch (e) {}
        try { localStorage.setItem('AECM_SLOT', String(n)); } catch (e) {}
        // laisse IndexedDB finir d'écrire avant de recharger
        SaveStore.flush().then(() => setTimeout(() => location.reload(), fromPicker ? 150 : 600));
    };

    function closePicker() { const o = document.getElementById('sl26-pick'); if (o) o.remove(); }
    function showPicker() {
        if (document.getElementById('sl26-pick')) return;
        const o = document.createElement('div');
        o.id = 'sl26-pick';
        o.innerHTML = `<div class="sl26-box"><h3>${tr('Choisissez votre carrière')}</h3><p>${tr('Vous avez deux carrières. Vous pourrez changer à tout moment dans Réglages > Sauvegarde.')}</p>${listHTML(true)}</div>`;
        document.body.appendChild(o);
    }

    function backPill(n) {
        const m = meta(n); if (!m || document.getElementById('sl26-back')) return;
        const b = document.createElement('button');
        b.type = 'button'; b.id = 'sl26-back';
        b.style.cssText = 'position:fixed;top:calc(env(safe-area-inset-top,0px) + 10px);right:10px;z-index:9980;padding:8px 12px;border-radius:999px;background:#1f2937;color:#fff;font:800 10px Inter,system-ui,sans-serif;letter-spacing:.08em;text-transform:uppercase';
        b.textContent = tfm('‹ Reprendre {club}', { club: m.club });
        b.onclick = () => window.app && app.switchSlot(n, true);
        document.body.appendChild(b);
    }

    // Au lancement : résumé de la carrière active (les anciennes sauvegardes n'en ont pas encore),
    // puis le choix si les deux emplacements sont occupés.
    let tries = 0;
    const boot = setInterval(() => {
        const a = window.app;
        if (++tries > 120) { clearInterval(boot); return; }
        if (!a || document.getElementById('sm-intro')) return;
        clearInterval(boot);
        if (SaveStore.read() && a.userClubName && !meta(SaveStore.SLOT)) SaveStore.writeMeta();
        let picked = false; try { picked = sessionStorage.getItem('AECM_SLOT_PICKED') === '1'; } catch (e) {}
        const other = SaveStore.SLOT === 1 ? 2 : 1;
        if (!picked && SaveStore.read() && meta(other)) showPicker();
        // emplacement vide (nouvelle carrière en préparation) : un retour vers l'autre carrière
        if (!SaveStore.read() && meta(other)) backPill(other);
        try { sessionStorage.setItem('AECM_SLOT_PICKED', '1'); } catch (e) {}
    }, 500);
})();
(function () {
    if (typeof GameManager === 'undefined') return;
    const G = GameManager.prototype, _start = G.startGame;
    if (_start) G.startGame = function () { const b = document.getElementById('sl26-back'); if (b) b.remove(); return _start.apply(this, arguments); };
})();
