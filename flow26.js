// ═══════════════════════════════════════════════════════════════════════════
// AECM 26 — RYTHME DE CARRIÈRE (1.0.38). Le jeu était linéaire : on enchaînait les matchs
// sans regarder l'effectif, l'entraînement ni les objectifs. Ce module ajoute :
//  1. des transitions entre écrans ;
//  2. un point de passage « Avant le coup d'envoi » quand quelque chose d'important attend
//     (montré une fois par journée : un deuxième appui lance le match) ;
//  3. une pastille orange sur « Lancer le match » tant qu'il reste des choses à régler ;
//  4. l'entraînement à revoir : s'il n'est pas réglé pendant 4 journées, ça remonte ;
//  5. la une du journal après chaque match, à partager ;
//  6. un bandeau d'actualités qui défile sur le tableau de bord.
// Charte : orange #f97316, ui-900/800/700, Inter + Teko, aucune bordure.
// ═══════════════════════════════════════════════════════════════════════════
(function () {
    'use strict';
    if (typeof GameManager === 'undefined') return;
    const G = GameManager.prototype;
    const T = s => (typeof window.t === 'function' ? window.t(s) : s);
    const TF = (s, o) => (typeof window.tf === 'function' ? window.tf(s, o) : String(s).replace(/\{(\w+)\}/g, (m, k) => (o && o[k] != null ? o[k] : m)));
    const esc = s => String(s == null ? '' : s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
    const TRAIN_EVERY = 4;   // journées sans revoir l'entraînement avant le rappel

    // ── styles ─────────────────────────────────────────────────────────────
    const css = document.createElement('style');
    css.id = 'x26-flow-css';
    css.textContent = `
    .x26-in{animation:x26in .24s ease-out both}
    @keyframes x26in{from{opacity:0;transform:translateX(14px)}to{opacity:1;transform:none}}
    @media (prefers-reduced-motion:reduce){.x26-in{animation:none}}
    .btn-play{position:relative}
    .x26-dot{position:absolute;top:-6px;right:-6px;min-width:20px;height:20px;padding:0 6px;border-radius:10px;background:#f97316;color:#0a0e17;font:800 11px/20px Inter,Arial,sans-serif;text-align:center;box-shadow:0 0 0 3px #0a0e17;animation:x26pulse 1.6s ease-in-out infinite}
    @keyframes x26pulse{50%{transform:scale(1.12)}}
    #x26-gate,#x26-une{position:fixed;inset:0;z-index:99970;background:rgba(10,14,23,.86);display:flex;align-items:center;justify-content:center;padding:14px;animation:x26fade .2s ease-out}
    @keyframes x26fade{from{opacity:0}}
    .x26g-box{background:#111827;border-radius:20px;width:100%;max-width:760px;max-height:92vh;overflow:auto;color:#e2e8f0;font-family:Inter,Arial,sans-serif;padding:18px 20px;box-shadow:0 24px 70px rgba(0,0,0,.55);animation:x26pop .26s cubic-bezier(.2,.9,.3,1.2)}
    @keyframes x26pop{from{transform:scale(.94);opacity:0}}
    .x26g-k{font:600 10px Inter,Arial,sans-serif;letter-spacing:.25em;text-transform:uppercase;color:#94a3b8}
    .x26g-h{font:700 30px/1 Teko,Inter,sans-serif;color:#f97316;text-transform:uppercase;letter-spacing:.03em;margin:2px 0 12px}
    .x26g-cols{display:grid;grid-template-columns:1.2fr 1fr;gap:14px}
    @media (max-width:560px){.x26g-cols{grid-template-columns:1fr}}
    .x26g-t{font:700 16px Teko,Inter,sans-serif;text-transform:uppercase;letter-spacing:.06em;color:#cbd5e1;margin:0 0 6px}
    .x26g-row{display:flex;align-items:center;gap:10px;width:100%;text-align:left;background:#1f2937;border:0;border-radius:12px;padding:10px 12px;margin-bottom:6px;color:#e2e8f0;font:500 12.5px/1.4 Inter,Arial,sans-serif;cursor:pointer}
    .x26g-row b{color:#f97316;font-size:15px}
    .x26g-row i{width:8px;height:8px;border-radius:50%;background:#f97316;flex:none}
    .x26g-row.is-1 i{background:#64748b}
    .x26g-row span{flex:1}
    .x26g-obj{background:#1f2937;border-radius:12px;padding:9px 12px;margin-bottom:6px;font-size:12px}
    .x26g-obj div{display:flex;justify-content:space-between;gap:8px}
    .x26g-obj em{font-style:normal;color:#f97316;font-weight:800}
    .x26g-bar{height:6px;border-radius:3px;background:#0a0e17;margin-top:6px;overflow:hidden}
    .x26g-bar u{display:block;height:100%;background:#f97316;border-radius:3px}
    .x26g-btns{display:flex;gap:10px;margin-top:14px}
    .x26g-btns button{flex:1;padding:12px;border-radius:12px;border:0;font:800 13px Inter,Arial,sans-serif;text-transform:uppercase;letter-spacing:.08em;cursor:pointer}
    .x26g-later{background:#1f2937;color:#e2e8f0}
    .x26g-go{background:#f97316;color:#0a0e17}
    .x26u-paper{width:100%;max-width:640px;background:#e2e8f0;color:#0a0e17;border-radius:6px;transform:rotate(-1.2deg);box-shadow:0 30px 80px rgba(0,0,0,.6);overflow:hidden;animation:x26drop .5s cubic-bezier(.2,.9,.3,1.15)}
    @keyframes x26drop{from{transform:rotate(-8deg) scale(.7);opacity:0}}
    .x26u-mast{background:#f97316;padding:8px 16px 4px;display:flex;align-items:flex-end;justify-content:space-between}
    .x26u-mast b{font:700 46px/0.9 Teko,Inter,sans-serif;letter-spacing:.02em;color:#0a0e17}
    .x26u-mast small{font:600 10px Inter,Arial,sans-serif;text-align:right;padding-bottom:6px}
    .x26u-strip{background:#0a0e17;color:#e2e8f0;font:600 15px/1 Teko,Inter,sans-serif;letter-spacing:.08em;text-transform:uppercase;padding:6px 16px 4px}
    .x26u-body{display:grid;grid-template-columns:120px 1fr;gap:14px;padding:12px 16px 14px;align-items:center}
    .x26u-crest{width:120px;height:120px;display:flex;align-items:center;justify-content:center;background:#111827;border-radius:12px}
    .x26u-crest svg{width:90px;height:90px}
    .x26u-score{font:700 22px/1 Teko,Inter,sans-serif;color:#f97316;background:#0a0e17;display:inline-block;padding:4px 10px 2px;border-radius:6px;margin-bottom:6px}
    .x26u-head{font:700 34px/0.95 Teko,Inter,sans-serif;text-transform:uppercase}
    .x26u-sub{font:600 12.5px/1.4 Inter,Arial,sans-serif;margin-top:6px;color:#1f2937}
    .x26u-res{display:flex;align-items:center;gap:10px;background:#0a0e17;padding:8px 16px}
    .x26u-res b{font:700 34px/1 Teko,Inter,sans-serif;color:#f97316;letter-spacing:.03em}
    .x26u-res span{flex:1;font:600 11px Inter,Arial,sans-serif;color:#94a3b8;text-align:right}
    .x26u-reac{display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:0 16px 14px}
    .x26u-reac div{background:#111827;color:#e2e8f0;border-radius:10px;padding:8px 10px;font:500 11.5px/1.35 Inter,Arial,sans-serif}
    .x26u-reac em{display:block;font:700 14px/1 Teko,Inter,sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#f97316;font-style:normal;margin-bottom:3px}
    .x26u-btns{display:flex;gap:10px;margin-top:16px;width:100%;max-width:640px}
    .x26u-btns button{flex:1;padding:12px;border-radius:12px;border:0;font:800 13px Inter,Arial,sans-serif;text-transform:uppercase;letter-spacing:.08em;cursor:pointer}
    #x26-une{flex-direction:column}
    #x26-ticker{display:flex;align-items:center;gap:10px;background:#111827;border-radius:12px;overflow:hidden;height:30px;margin:0 0 10px}
    #x26-ticker b{flex:none;background:#f97316;color:#0a0e17;font:700 15px/30px Teko,Inter,sans-serif;letter-spacing:.1em;padding:0 10px;height:30px}
    #x26-ticker div{flex:1;overflow:hidden;white-space:nowrap;mask-image:linear-gradient(90deg,transparent,#000 4%,#000 96%,transparent)}
    #x26-ticker span{display:inline-block;padding-left:100%;animation:x26tick linear infinite;font:500 12px/30px Inter,Arial,sans-serif;color:#cbd5e1}
    #x26-ticker em{font-style:normal;color:#f97316;margin:0 14px}
    @keyframes x26tick{to{transform:translateX(-100%)}}`;
    document.head.appendChild(css);

    // ── 1. transitions entre écrans ────────────────────────────────────────
    const _switch = G.switchView;
    G.switchView = function (viewId) {
        const r = _switch.apply(this, arguments);
        try {
            const el = document.getElementById('view-' + viewId);
            if (el && viewId !== 'match' && !el.classList.contains('hidden-view')) {
                el.classList.remove('x26-in'); void el.offsetWidth; el.classList.add('x26-in');
            }
            if (viewId === 'training') { const x = this.x26 ? this.x26() : null; if (x) x.trainMd = this.matchday || 0; }
            if (viewId === 'dashboard') { renderTicker(this); refreshDot(this); setTimeout(() => maybeUne(this), 450); }
        } catch (e) { console.warn('[flow26]', e); }
        return r;
    };

    // ── 4. entraînement à revoir ───────────────────────────────────────────
    const _setTrain = G.setTrainingIntensity;
    if (_setTrain) G.setTrainingIntensity = function () {
        try { const x = this.x26(); x.trainMd = this.matchday || 0; } catch (e) {}
        return _setTrain.apply(this, arguments);
    };
    function trainLate(a) {
        try {
            if (a.inOffseason && a.inOffseason()) return 0;
            const x = a.x26(); const md = a.matchday || 0;
            if (x.trainMd == null) { x.trainMd = md; return 0; }
            const late = md - x.trainMd;
            return late >= TRAIN_EVERY ? late : 0;
        } catch (e) { return 0; }
    }
    const _att = G.attentionItems;
    if (_att) G.attentionItems = function () {
        const out = _att.apply(this, arguments) || [];
        const late = trainLate(this);
        if (late) out.push({ urg: 2, texte: TF('Entraînement pas revu depuis {n} journées : adapte la séance à la forme du groupe.', { n: late }), action: "app.switchView('training')" });
        return out;
    };

    // ── 3. pastille sur « Lancer le match » ────────────────────────────────
    function pending(a) {
        let items = [];
        try { items = (a.attentionItems() || []).filter(i => i.urg >= 2); } catch (e) {}
        return items;
    }
    function refreshDot(a) {
        const btn = document.querySelector('#view-dashboard .btn-play');
        if (!btn) return;
        const n = (a.inOffseason && a.inOffseason()) ? 0 : pending(a).length;
        let d = btn.querySelector('.x26-dot');
        if (!n) { if (d) d.remove(); return; }
        if (!d) { d = document.createElement('span'); d.className = 'x26-dot'; btn.appendChild(d); }
        d.textContent = n;
    }
    const _ra = G.renderAttention;
    if (_ra) G.renderAttention = function () { const r = _ra.apply(this, arguments); try { refreshDot(this); } catch (e) {} return r; };

    // ── 2. point de passage avant le match ─────────────────────────────────
    function objectivesHTML(a) {
        let h = '';
        try {
            const st = a.objectiveStatus && a.objectiveStatus();
            if (st) {
                const pct = Math.max(6, Math.min(100, Math.round(100 * (st.total - st.rank + 1) / Math.max(1, st.total - st.targetRank + 1))));
                h += `<div class="x26g-obj"><div><span>${esc(T(st.key))}</span><em>${st.rank}${T('e')} / ${st.targetRank}${T('e')}</em></div><div class="x26g-bar"><u style="width:${pct}%"></u></div></div>`;
            }
        } catch (e) {}
        try {
            const w = a.weekly; const defs = window.WEEKLY_GOALS || (typeof WEEKLY_GOALS !== 'undefined' ? WEEKLY_GOALS : []);
            (w && w.goals || []).forEach(g => {
                const d = defs.find(z => z.id === g.id); if (!d) return;
                const p = Math.min(d.target, g.progress || 0);
                h += `<div class="x26g-obj"><div><span>${esc(T(d.label))}</span><em>${g.claimed ? (typeof icon === 'function' ? icon('check', 'w-3.5 h-3.5') : '') : p + ' / ' + d.target}</em></div><div class="x26g-bar"><u style="width:${Math.round(100 * p / d.target)}%"></u></div></div>`;
            });
        } catch (e) {}
        return h || `<div class="x26g-obj">${T('Aucun objectif en cours.')}</div>`;
    }
    function showGate(a, items, go) {
        document.getElementById('x26-gate')?.remove();
        const ov = document.createElement('div'); ov.id = 'x26-gate';
        ov.innerHTML = `<div class="x26g-box">
            <div class="x26g-k">${T('Journée')} ${a.matchday || ''}</div>
            <div class="x26g-h">${T('Avant le coup d\'envoi')}</div>
            <div class="x26g-cols">
              <div><p class="x26g-t">${T('À régler')}</p>${items.map((i, k) => `<button type="button" class="x26g-row is-${i.urg >= 2 ? 2 : 1}" data-k="${k}"><i></i><span>${i.texte}</span><b>›</b></button>`).join('')}</div>
              <div><p class="x26g-t">${T('Objectifs')}</p>${objectivesHTML(a)}</div>
            </div>
            <div class="x26g-btns"><button type="button" class="x26g-later">${T('Régler d\'abord')}</button><button type="button" class="x26g-go">${T('Jouer le match')}</button></div>
        </div>`;
        const close = () => ov.remove();
        ov.querySelectorAll('.x26g-row').forEach(b => b.onclick = () => { close(); try { (new Function(items[+b.dataset.k].action))(); } catch (e) {} });
        ov.querySelector('.x26g-later').onclick = close;
        ov.querySelector('.x26g-go').onclick = () => { close(); go(); };
        ov.addEventListener('click', e => { if (e.target === ov) close(); });
        document.body.appendChild(ov);
    }
    const _start = G.startSimulationSequence;
    G.startSimulationSequence = function () {
        const self = this, args = arguments;
        const go = () => _start.apply(self, args);
        try {
            if (this.liveMatch || (this.inOffseason && this.inOffseason())) return go();
            const x = this.x26();
            if (x.gateMd === this.matchday) return go();      // déjà vu cette journée : on joue
            // 1.0.43 : pas de fenêtre « À régler » pour les 3 premiers matchs d'une carrière — le
            // nouveau joueur veut voir son premier match, pas une liste de tâches.
            if ((this.currentSeason || 1) === 1 && (this.matchday || 0) < 4) return go();
            const items = pending(this);
            if (!items.length) return go();
            x.gateMd = this.matchday;
            items.sort((p, q) => q.urg - p.urg);
            showGate(this, items.slice(0, 5), go);
        } catch (e) { console.warn('[flow26]', e); go(); }
    };

    // ── 5. la une du journal ───────────────────────────────────────────────
    let une = null;
    const _news = G.pushMatchNews;
    G.pushMatchNews = function (sm, won, draw) {
        const r = _news.apply(this, arguments);
        try {
            const me = this.userClubName, opp = sm.isHome ? sm.awayName : sm.homeName;
            const gf = sm.isHome ? sm.homeScore : sm.awayScore, ga = sm.isHome ? sm.awayScore : sm.homeScore;
            const R = (this.lastMatchRatings || []).slice().sort((a, b) => b.note - a.note)[0];
            const pick = l => l[Math.floor(Math.random() * l.length)];
            const head = won && gf - ga >= 3 ? pick(['{me} écrase {opp}', 'Démonstration de {me}'])
                : won ? pick(['{me} s\'impose face à {opp}', 'Trois points pour {me}'])
                : draw ? pick(['{me} accroché par {opp}', 'Match nul entre {me} et {opp}'])
                : gf === 0 && ga >= 3 ? pick(['Soirée noire pour {me}', 'Les supporters de {me} en colère'])
                : pick(['{me} chute contre {opp}', 'Les fans de {me} s\'impatientent']);
            const fans = won ? pick(["Le stade a chanté jusqu'au bout.", "On y croit, continuez comme ça !"]) : draw ? pick(["On attendait plus, mais l'équipe s'est battue.", "Un point, c'est mieux que rien."]) : pick(["On mérite mieux que ça.", "Réveillez-vous, la saison n'attend pas."]);
            const board = won ? pick(["Résultat conforme à nos attentes.", "Le conseil apprécie le travail accompli."]) : draw ? pick(["Il faudra gagner les prochains matchs.", "Résultat moyen, nous restons attentifs."]) : pick(["Le conseil attend une réaction rapide.", "Ce résultat nous inquiète."]);
            une = { me, opp, gf, ga, won, draw, md: this.matchday, fans: T(fans), board: T(board),
                head: TF(head, { me, opp }),
                sub: R && R.name ? TF('Score final {gf}-{ga}. Homme du match : {name} ({note}).', { gf, ga, name: R.name, note: (+R.note).toFixed(1) }) : TF('Score final {gf}-{ga}.', { gf, ga }) };
        } catch (e) { une = null; }
        return r;
    };
    function busy() {
        return document.documentElement.classList.contains('in-match') || document.getElementById('sm-intro') || document.getElementById('x26-whatsnew')
            || document.getElementById('x26-gate') || document.getElementById('month-modal') || document.getElementById('pm-report')
            || (window.AECMCalm && !AECMCalm());                       // le journal passe en dernier, jamais par-dessus une autre fenêtre
    }
    function maybeUne(a) {
        if (!une) return;
        try { if (localStorage.getItem('AECM_UNE') === '0') { une = null; return; } } catch (e) {}
        const dash = document.getElementById('view-dashboard');
        if (busy() || !dash || dash.classList.contains('hidden-view')) { setTimeout(() => maybeUne(a), 1500); return; }
        const u = une; une = null;
        let crestSvg = ''; try { crestSvg = clubCrestSVG(u.me); } catch (e) {}
        const date = new Date().toLocaleDateString((typeof LANG_LOCALES !== 'undefined' && LANG_LOCALES[a.lang]) || 'fr-FR');
        const ov = document.createElement('div'); ov.id = 'x26-une';
        ov.innerHTML = `<div class="x26u-paper">
            <div class="x26u-mast"><b>${T('LE MATCH')}</b><small>${T('Journée')} ${u.md || ''} · ${date}</small></div>
            <div class="x26u-strip">${T('Toute l\'actualité du football africain')}</div>
            <div class="x26u-body"><div class="x26u-crest">${crestSvg}</div>
              <div><span class="x26u-score">${esc(u.me)} ${u.gf} - ${u.ga} ${esc(u.opp)}</span>
              <div class="x26u-head">${esc(u.head)}</div><div class="x26u-sub">${esc(u.sub)}</div></div></div>
            <div class="x26u-res"><b>${u.won ? T('VICTOIRE !') : u.draw ? T('MATCH NUL') : T('DÉFAITE')}</b><span>${T('Réactions')}</span></div>
            <div class="x26u-reac" style="background:#0a0e17;padding-top:0"><div><em>${T('Supporters')}</em>${esc(u.fans)}</div><div><em>${T('Le conseil')}</em>${esc(u.board)}</div></div>
        </div>
        <div class="x26u-btns"><button type="button" class="x26g-later">${T('Continuer')}</button><button type="button" class="x26g-go">${T('Partager le gros titre')}${window.AECMShare && AECMShare.bonus() ? ' · ' + AECMShare.bonus() : ''}</button></div>`;
        ov.querySelector('.x26g-later').onclick = () => ov.remove();
        ov.querySelector('.x26g-go').onclick = () => {
            if (window.AECMShare) { ov.remove(); AECMShare.open({ mode: 'match', me: u.me, opp: u.opp, gf: u.gf, ga: u.ga, head: u.head }); return; }
            const txt = `${u.head} — ${u.me} ${u.gf}-${u.ga} ${u.opp}. ${T('Joue à AECM 26 sur le Play Store :')} https://play.google.com/store/apps/details?id=com.kwenistudio.aecm&referrer=utm_source%3Dune%26utm_medium%3Dpartage`;   // étiquette : Play Console compte à part les installations venues de ces partages
            try {
                if (window.AndroidBridge && AndroidBridge.shareText) AndroidBridge.shareText(txt);
                else if (navigator.share) navigator.share({ text: txt });
                else { navigator.clipboard.writeText(txt); a.showNotification && a.showNotification(T('Copié !')); }
            } catch (e) {}
        };
        document.body.appendChild(ov);
    }

    // ── 6. bandeau d'actualités ────────────────────────────────────────────
    function renderTicker(a) {
        const dash = document.getElementById('view-dashboard');
        if (!dash) return;
        const feed = (a.newsFeed || []).slice(0, 8).map(n => esc(n.text)).filter(Boolean);
        let tk = document.getElementById('x26-ticker');
        if (!feed.length) { if (tk) tk.remove(); return; }
        if (!tk) { tk = document.createElement('div'); tk.id = 'x26-ticker'; dash.insertBefore(tk, dash.firstChild); }
        const line = feed.join('<em>•</em>');
        tk.innerHTML = `<b>${T('INFOS')}</b><div><span style="animation-duration:${Math.max(18, Math.round(line.length / 7))}s">${line}</span></div>`;
    }

    // premier affichage (partie chargée)
    let tries = 0;
    const boot = setInterval(() => {
        if (++tries > 60) return clearInterval(boot);
        const a = window.app; if (!a || !a.userClubName || !a.x26) return;
        clearInterval(boot);
        try { renderTicker(a); refreshDot(a); } catch (e) {}
    }, 700);
})();
