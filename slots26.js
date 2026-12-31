/* =====================================================================
 * AECM — slots26.js (1.0.53)
 * Deux emplacements de carrière. SaveStore (app.js) lit l'emplacement actif
 * (localStorage AECM_SLOT) avant le démarrage ; changer d'emplacement = on
 * sauvegarde, on note le choix, on recharge la page.
 *  - Réglages > Sauvegarde : les deux carrières, « Jouer » / « Nouvelle carrière ».
 *  - Premier écran du jeu (1.0.60) : reprendre une carrière ou en commencer une nouvelle, à chaque
 *    ouverture dès qu'une carrière existe. Seule exception : retour dans les 10 min (index.html).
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
    const LOC = () => { try { return LANG_LOCALES[document.documentElement.lang] || undefined; } catch (e) { return undefined; } };
    const when = ms => { try { return new Date(ms).toLocaleDateString(LOC(), { day: 'numeric', month: 'short' }) + ' ' + new Date(ms).toLocaleTimeString(LOC(), { hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } };

    const css = document.createElement('style');
    css.textContent = `
.sl26-list{display:flex;flex-direction:column;gap:8px;margin:0 0 12px}
.sl26-row{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:12px;background:#1f2937}
.sl26-row.is-on{background:rgba(249,115,22,.12)}
.sl26-cr{width:30px;height:34px;flex:none;display:flex}
.sl26-cr svg{width:100%;height:100%}
.sl26-num{width:30px;height:34px;flex:none;display:flex;align-items:center;justify-content:center;font-family:Teko,sans-serif;font-size:24px;color:#64748b;background:#111827;border-radius:8px}
.sl26-row{flex-wrap:wrap}.sl26-id{flex:1 1 150px;min-width:0;display:flex;flex-direction:column;gap:2px}
.sl26-id small{font-size:9px;font-weight:800;letter-spacing:.16em;text-transform:uppercase;color:#fb923c}
.sl26-id b{font-family:Teko,sans-serif;font-weight:600;font-size:19px;line-height:1;color:#fff;text-transform:uppercase;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sl26-id span{font-size:10px;color:#94a3b8}
.sl26-go{flex:none;padding:8px 12px;border-radius:9px;background:#f97316;color:#fff;font-size:10px;font-weight:800;letter-spacing:.1em;text-transform:uppercase}
.sl26-go.is-ghost{background:#111827;color:#cbd5e1}
.sl26-tag{flex:none;font-size:9px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;color:#f97316}
#sl26-pick{position:fixed;inset:0;z-index:9990;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;padding:16px;overflow:auto;background:linear-gradient(rgba(10,14,23,.72),rgba(10,14,23,.95)),url(img/photos26/intro.webp) center/cover #0a0e17;font-family:Inter,system-ui,sans-serif;transition:opacity .3s}
#sl26-pick.is-out{opacity:0;pointer-events:none}
#sl26-pick h3{margin:0;font-family:Teko,sans-serif;font-weight:600;font-size:34px;line-height:1;color:#fff;text-transform:uppercase;text-align:center}
.sl26-cards{display:flex;gap:14px;width:min(620px,100%)}
.sl26-card{flex:1 1 0;min-width:0;display:flex;flex-direction:column;align-items:center;gap:4px;padding:16px;border-radius:18px;background:#1f2937;text-align:center}
.sl26-card .sl26-im{height:76px;width:68px;display:flex;align-items:center;justify-content:center;margin-bottom:4px}
.sl26-card .sl26-im svg{width:100%;height:100%}
.sl26-card .sl26-plus{width:64px;height:64px;border-radius:50%;background:#111827;color:#f97316;display:flex;align-items:center;justify-content:center}
.sl26-card .sl26-plus svg{width:30px;height:30px}
.sl26-card small{font-size:11px;font-weight:800;color:#fb923c}
.sl26-card b{max-width:100%;font-family:Teko,sans-serif;font-weight:600;font-size:25px;line-height:1;color:#fff;text-transform:uppercase;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sl26-card span.sl26-dt{height:18px;line-height:18px;font-size:12px;color:#94a3b8}
.sl26-card button{width:100%;min-height:46px;margin-top:8px;border-radius:12px;background:#f97316;color:#fff;font-size:14px;font-weight:800}
.sl26-card button.sl26-new{min-height:34px;margin-top:2px;background:none;color:#94a3b8;font-size:12px;font-weight:700}
@media(orientation:portrait){.sl26-cards{flex-direction:column}}
`;
    document.head.appendChild(css);

    // premier écran : une grande carte par carrière
    function cardHTML(n, full) {
        const m = meta(n), has = SaveStore.SLOT === n ? !!SaveStore.read() : !!m;
        const im = has && m ? `<div class="sl26-im">${crest(m.club)}</div>`
            : `<div class="sl26-im"><i class="sl26-plus"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="${has ? 'M9 6l8 6-8 6z' : 'M12 5v14M5 12h14'}"/></svg></i></div>`;
        return `<div class="sl26-card">${im}<small>${esc(tfm('Carrière {n}', { n }))}</small>
            <b>${esc(has ? (m ? m.club : tr('Carrière en cours')) : tr('Emplacement libre'))}</b>
            <span class="sl26-dt">${has && m ? esc(tfm('Saison {s}', { s: m.season || 1 })) + ' · ' + esc(when(m.t)) : ''}</span>
            <button type="button" class="btn-primary" onclick="app.switchSlot(${n}, true)">${has ? tr('Jouer') : tr('Nouvelle carrière')}</button>
            ${full ? `<button type="button" class="sl26-new" onclick="app.restartSlot(${n})">${tr('Nouvelle carrière')}</button>` : ''}</div>`;
    }

    function rowHTML(n) {
        const m = meta(n), on = SaveStore.SLOT === n;
        const has = on ? !!SaveStore.read() : !!m;
        const head = tfm('Carrière {n}', { n });
        const info = has && m ? `<b>${esc(m.club)}</b><span>${esc(tfm('Saison {s}', { s: m.season || 1 }))} · ${esc(when(m.t))}</span>`
            : has ? `<b>${esc(tr('Carrière en cours'))}</b><span></span>`
            : `<b>${esc(tr('Emplacement libre'))}</b>`;
        let act;
        if (on) act = `<span class="sl26-tag">${tr('En cours')}</span>`;
        else act = `<button type="button" class="sl26-go${has ? '' : ' is-ghost'}" onclick="app.switchSlot(${n})">${has ? tr('Jouer') : tr('Nouvelle carrière')}</button>`;
        const ic = has && m ? `<span class="sl26-cr">${crest(m.club)}</span>` : `<span class="sl26-num">${n}</span>`;
        return `<div class="sl26-row${on ? ' is-on' : ''}">${ic}<div class="sl26-id"><small>${esc(head)}</small>${info}</div>${act}</div>`;
    }
    const listHTML = () => `<div class="sl26-list">${rowHTML(1)}${rowHTML(2)}</div>`;

    // Réglages > Sauvegarde : les deux carrières en tête du panneau
    const _panel = G.renderBackupPanel;
    G.renderBackupPanel = function () {
        _panel.apply(this, arguments);
        const box = document.getElementById('backup-panel');
        if (!box || box.querySelector('.sl26-list')) return;
        box.insertAdjacentHTML('afterbegin', listHTML());
    };

    G.switchSlot = function (n, fromPicker) {
        n = n === 2 ? 2 : 1;
        try { sessionStorage.setItem('AECM_SLOT_PICKED', '1'); } catch (e) {}
        if (n === SaveStore.SLOT) { closePicker(); if (!SaveStore.read()) backPill(n === 1 ? 2 : 1); return; }
        if (this.liveMatch) { this.showNotification(tr('Terminez le match avant de changer de carrière.'), 'warning'); return; }
        try { if (SaveStore.read() && this.userClubName) this.saveGame(); } catch (e) {}
        try { localStorage.setItem('AECM_SLOT', String(n)); } catch (e) {}
        // laisse IndexedDB finir d'écrire avant de recharger
        SaveStore.flush().then(() => setTimeout(() => location.reload(), fromPicker ? 150 : 600));
    };

    // les deux emplacements sont pris : recommencer à zéro dans l'un des deux (l'autre n'est pas touché)
    G.restartSlot = function (n) {
        n = n === 2 ? 2 : 1;
        const m = meta(n);
        this.showConfirm((m ? '<b>' + esc(m.club) + '</b><br>' : '') + tr("Attention !\n\nVous allez perdre toute votre progression.\nVoulez-vous vraiment recommencer à zéro ?").replace(/\n/g, '<br>'), () => {
            if (n === SaveStore.SLOT) SaveStore.clear();
            else {
                const k = n === 2 ? 'AECM_Save_2' : 'AECM_Save';
                try { localStorage.removeItem(k); localStorage.removeItem('AECM_SlotMeta_' + n); } catch (e) {}
                // même marque « effacée » que SaveStore.clear()
                if (SaveStore.idbOk) SaveStore.chain = SaveStore.chain.then(() => SaveStore.idbWrite(st => { st.put({ t: Date.now(), json: null }, k); st.delete(k + '_b'); })).catch(() => {});
            }
            // l'écran et le match en cours de l'ancienne carrière
            ['AECM_LiveMatch_', 'AECM_Screen_'].forEach(p => { try { if (window.AndroidBridge && AndroidBridge.keepState) AndroidBridge.keepState(p + n, ''); localStorage.removeItem(p + n); } catch (e) {} });
            try { sessionStorage.setItem('AECM_SLOT_PICKED', '1'); localStorage.setItem('AECM_SLOT', String(n)); } catch (e) {}
            SaveStore.flush().then(() => setTimeout(() => location.reload(), 150));
        }, { okLabel: tr('Nouvelle carrière'), danger: true });
    };

    // la cinématique (sm-shell.js) et le « quoi de neuf » attendent que le choix soit fait
    let waiting = true;
    window.AECMSlots = { pending: () => waiting };
    function closePicker() {
        waiting = false;
        const o = document.getElementById('sl26-pick'); if (o) { o.classList.add('is-out'); setTimeout(() => o.remove(), 320); }
    }
    function showPicker() {
        if (document.getElementById('sl26-pick')) return;
        const full = !!SaveStore.read() && !!meta(SaveStore.SLOT === 1 ? 2 : 1);
        const o = document.createElement('div');
        o.id = 'sl26-pick';
        o.innerHTML = `<h3>${tr('Choisissez votre carrière')}</h3><div class="sl26-cards">${cardHTML(1, full)}${cardHTML(2, full)}</div>`;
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
    // puis le choix de la carrière dès qu'il en existe une.
    let tries = 0;
    const boot = setInterval(() => {
        const a = window.app;
        if (++tries > 600) { clearInterval(boot); waiting = false; return; }
        if (!a) return;
        clearInterval(boot);
        if (SaveStore.read() && a.userClubName && !meta(SaveStore.SLOT)) SaveStore.writeMeta();
        let picked = false; try { picked = sessionStorage.getItem('AECM_SLOT_PICKED') === '1'; } catch (e) {}
        const other = SaveStore.SLOT === 1 ? 2 : 1;
        if (!picked && (SaveStore.read() || meta(other))) showPicker(); else waiting = false;
        // emplacement vide (nouvelle carrière en préparation) : un retour vers l'autre carrière
        if (picked && !SaveStore.read() && meta(other)) backPill(other);
        try { sessionStorage.setItem('AECM_SLOT_PICKED', '1'); } catch (e) {}
    }, 100);
})();
(function () {
    if (typeof GameManager === 'undefined') return;
    const G = GameManager.prototype, _start = G.startGame;
    if (_start) G.startGame = function () { const b = document.getElementById('sl26-back'); if (b) b.remove(); return _start.apply(this, arguments); };
})();
