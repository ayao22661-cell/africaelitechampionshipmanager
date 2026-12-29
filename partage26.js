// AECM 26 — partager le jeu (29 déc. 2026, chargé après slots26.js).
//  1. pastille « Partager le jeu » toujours visible sur l'accueil, avec le bonus du jour ;
//  2. écran de partage : une image au nom du club du joueur, puis WhatsApp, Facebook, Instagram, TikTok
//     ou n'importe quelle autre appli du téléphone (sélecteur Android) ;
//  3. la une du journal et un titre remporté ouvrent le même écran, avec leur propre image ;
//  4. bonus : une journée de sponsor dans le budget, une fois par jour. Il récompense le partage,
//     JAMAIS une installation ni un avis (règles Google Play).
(function () {
    'use strict';
    if (typeof GameManager === 'undefined') return;
    const G = GameManager.prototype;
    const T = s => (typeof window.t === 'function' ? window.t(s) : s);
    const TF = (s, v) => (typeof tf === 'function' ? tf(s, v) : s.replace(/\{(\w+)\}/g, (_, k) => v[k]));
    const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const KEY = 'AECM_SHARE_DAY';
    const day = () => { const d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
    const bonusLeft = () => { try { return localStorage.getItem(KEY) !== day(); } catch (e) { return false; } };
    const amount = () => { try { return app.sponsorAmount(1); } catch (e) { return 150000; } };
    const money = () => '<bdi dir="ltr">+' + formatMoney(amount()) + '</bdi>';
    const SHARE = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M18 16a3 3 0 00-2.1.8L8.9 12.7a3.300 3.300 0 000-1.400l7-4.100A3 3 0 1015 5c0 .2 0 .5.1.7l-7 4.100a3 3 0 100 4.400l7.100 4.100-.1.7a3 3 0 103-3z"/></svg>';
    // icônes et couleurs officielles de chaque réseau
    const TT = 'M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z';
    const NETS = [
        ['whatsapp', 'WhatsApp', '<svg viewBox="0 0 24 24" fill="#fff"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/></svg>'],
        ['facebook', 'Facebook', '<svg viewBox="0 0 24 24" fill="#fff"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg>'],
        ['instagram', 'Instagram', '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2"><rect x="1.600" y="1.600" width="20.800" height="20.800" rx="6"/><circle cx="12" cy="12" r="5"/><circle cx="18.300" cy="5.700" r="1.400" fill="#fff" stroke="none"/></svg>'],
        ['tiktok', 'TikTok', '<svg viewBox="-1 -1 26 26"><path fill="#25f4ee" transform="translate(-.9 -.7)" d="' + TT + '"/><path fill="#fe2c55" transform="translate(.9 .7)" d="' + TT + '"/><path fill="#fff" d="' + TT + '"/></svg>']
    ];

    // ── l'image (1080 × 1080, lisible en vignette) ──
    const img = src => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = src; });
    async function crest(name) {
        let s = clubCrestSVG(name);
        if (!/xmlns=/.test(s)) s = s.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
        s = s.replace('<svg', '<svg width="600" height="600"');
        return img('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s));
    }
    async function draw(c) {
        const cv = document.createElement('canvas'); cv.width = cv.height = 1080;
        const x = cv.getContext('2d');
        try { await Promise.all([document.fonts.load('600 80px Teko'), document.fonts.load('800 40px Inter')]); } catch (e) {}
        // texte centré, réduit jusqu'à tenir dans la largeur
        const text = (s, y, size, font, color, max) => {
            do { x.font = font.replace('$', size); size -= 2; } while (x.measureText(s).width > max && size > 20);
            x.fillStyle = color; x.textAlign = 'center'; x.fillText(s, 540, y);
        };
        const TEKO = '600 $px Teko, Inter, sans-serif', INTER = '800 $px Inter, sans-serif';
        x.fillStyle = '#111827'; x.fillRect(0, 0, 1080, 1080);
        try {
            const bg = await img('img/photos26/intro.webp');
            const k = Math.max(1080 / bg.width, 900 / bg.height), w = bg.width * k, h = bg.height * k;
            x.drawImage(bg, (1080 - w) / 2, (900 - h) / 2, w, h);
        } catch (e) {}
        const g = x.createLinearGradient(0, 0, 0, 900);
        g.addColorStop(0, 'rgba(17,24,39,.72)'); g.addColorStop(.55, 'rgba(17,24,39,.62)'); g.addColorStop(1, '#111827');
        x.fillStyle = g; x.fillRect(0, 0, 1080, 900);
        text('AECM 26', 120, 110, TEKO, '#fff', 900);
        const pic = async (n, cx, cy, s) => { try { x.drawImage(await crest(n), cx - s / 2, cy - s / 2, s, s); } catch (e) {} };
        if (c.mode === 'match') {
            await pic(c.me, 225, 390, 300); await pic(c.opp, 855, 390, 300);
            text(c.gf + ' - ' + c.ga, 455, 210, TEKO, '#fff', 300);
            text(c.me + ' – ' + c.opp, 650, 46, INTER, '#fff', 980);
            text(c.head, 780, 104, TEKO, '#f97316', 980);
        } else {
            await pic(c.me, 540, 380, 440);
            text(c.me, 710, 120, TEKO, '#fff', 980);
            text(c.head, 800, 50, INTER, '#f97316', 980);
        }
        x.fillStyle = '#f97316'; x.fillRect(0, 900, 1080, 180);
        text(T('Gratuit sur Google Play'), 985, 84, TEKO, '#fff', 1000);
        text(T('Cherche « AECM 26 » sur le Play Store'), 1040, 36, INTER, '#fff', 1000);
        return cv.toDataURL('image/jpeg', .88);
    }

    // ── ce qu'on partage : le club, un match ou un titre ──
    function content(d) {
        const me = app.userClubName;
        d = d || {};
        if (d.mode === 'match') return { mode: 'match', me: d.me, opp: d.opp, gf: d.gf, ga: d.ga, head: d.head, msg: `${d.head} — ${d.me} ${d.gf}-${d.ga} ${d.opp}. ${T('Joue à AECM 26 sur le Play Store :')}` };
        if (d.mode === 'title') return { mode: 'title', me, head: d.title, msg: `${me} — ${d.title}. ${T('Joue à AECM 26 sur le Play Store :')}` };
        return { mode: 'club', me, head: T('Le jeu de manager du football africain'), msg: TF('Je dirige {club} dans AECM 26, le jeu de manager du football africain. Fais mieux que moi :', { club: me }) };
    }
    // étiquette : la Play Console compte à part les installations venues de chaque réseau
    const link = (net, mode) => 'https://play.google.com/store/apps/details?id=com.kwenistudio.aecm&referrer=' + encodeURIComponent('utm_source=' + net + '&utm_medium=partage&utm_campaign=' + mode);

    let cur = null;
    function close() { const e = document.getElementById('p26'); if (e) e.remove(); cur = null; }
    function bonusLine() {
        return bonusLeft() ? `<b>${money()}</b><span>${T('pour ton club, une fois par jour')}</span>` : `<span>${T('Bonus déjà reçu aujourd\'hui. Reviens demain !')}</span>`;
    }
    async function open(d) {
        if (!window.app || !app.userClubName || app.liveMatch) return;
        close();
        const c = content(d), me = cur = { c, data: '' };
        const el = document.createElement('div'); el.id = 'p26';
        el.innerHTML = `<div class="p26-box" role="dialog" aria-label="${T('Partager le jeu')}">
            <div class="p26-img"></div>
            <div class="p26-side"><button type="button" class="p26-x" aria-label="${T('Fermer')}">✕</button>
              <h3>${T('Partager le jeu')}</h3><div class="p26-bonus">${bonusLine()}</div>
              <div class="p26-nets">${NETS.map(n => `<button type="button" data-net="${n[0]}">${n[2]}${n[1]}</button>`).join('')}<button type="button" class="p26-all" data-net="autre">${SHARE}${T('Autres applis')}</button></div>
            </div></div>`;
        el.onclick = e => {
            const b = e.target.closest('[data-net]');
            if (b) return send(b.dataset.net);
            if (e.target === el || e.target.closest('.p26-x')) close();
        };
        document.body.appendChild(el);
        try { me.data = await draw(c); } catch (e) { console.warn('[partage26]', e); }
        const box = el.querySelector('.p26-img');
        if (me.data) box.innerHTML = `<img alt="" src="${me.data}">`;
    }
    async function send(net) {
        if (!cur) return;
        const { c, data } = cur, txt = c.msg + ' ' + link(net, c.mode), b = window.AndroidBridge;
        try {
            if (b && b.shareGame) return b.shareGame(net, txt, data ? data.split(',')[1] : '');   // réponse : AECMShare.onShared
            if (b && b.shareText) return b.shareText(txt);
            if (navigator.share) { await navigator.share({ text: txt }); return onShared(true); }
            await navigator.clipboard.writeText(txt);
            app.showNotification(T('Copié !'));
        } catch (e) {}
    }
    // Android a ouvert le réseau choisi (true), ou le partage n'a pas pu s'ouvrir (false)
    function onShared(ok) {
        if (!ok) { app.showNotification(T('Partage impossible. Réessaie.'), 'error'); return; }
        if (!window.app || !app.userClubName || !bonusLeft()) return;
        const m = amount();
        try { localStorage.setItem(KEY, day()); } catch (e) { return; }
        app.budget = (app.budget || 0) + m;
        try { app.saveGame(); } catch (e) {}
        try { app.updateHeader && app.updateHeader(); } catch (e) {}
        const l = document.querySelector('#p26 .p26-bonus'); if (l) l.innerHTML = bonusLine();
        app.showNotification(TF('Merci ! {money} pour ton club.', { money: '+' + formatMoney(m) }), 'success');
        place();
    }

    // ── la pastille de l'accueil ──
    let pill = null, shown = '';
    function place() {
        const a = window.app, dash = document.getElementById('view-dashboard');
        const on = !!(a && a.userClubName && !a.liveMatch && dash && !dash.classList.contains('hidden-view') && !document.documentElement.classList.contains('in-match'));
        if (!pill) {
            if (!on) return;
            pill = document.createElement('button'); pill.type = 'button'; pill.id = 'p26-pill';
            pill.onclick = () => open();
            document.body.appendChild(pill);
        }
        pill.hidden = !on;
        if (!on) return;
        const html = SHARE + `<span>${T('Partager le jeu')}${bonusLeft() ? `<small>${money()}</small>` : ''}</span>`;
        if (html !== shown) { shown = html; pill.innerHTML = html; }
    }
    setInterval(() => { if (!document.hidden) place(); }, 1000);

    // ── titre remporté : le joueur est fier, on lui propose (jamais le jour où l'avis Google est demandé) ──
    if (G.trophyCinematic) {
        const _tc = G.trophyCinematic;
        G.trophyCinematic = function (kind, title, club) {
            const r = _tc.apply(this, arguments);
            try {
                if ((!club || club === this.userClubName) && title && this.whenCalm) this.whenCalm(() => {
                    const rv = window.AECMReview && AECMReview.state();
                    if (rv && (AECMReview.willAsk() || Date.now() - (rv.last || 0) < 864e5)) return;
                    open({ mode: 'title', title: T(title) });
                });
            } catch (e) {}
            return r;
        };
    }

    window.AECMShare = { open, close, onShared, bonus: () => (bonusLeft() ? money() : ''), draw: d => draw(content(d)) };

    const st = document.createElement('style');
    st.textContent = `#p26-pill{position:fixed;inset-inline-end:calc(env(safe-area-inset-right,0px) + 14px);bottom:calc(env(safe-area-inset-bottom,0px) + 12px);z-index:30;display:flex;align-items:center;gap:8px;min-height:44px;padding:6px 16px 6px 12px;border:0;border-radius:22px;background:#f97316;color:#fff;box-shadow:0 8px 24px rgba(0,0,0,.5);font:800 13px/1.15 Inter,sans-serif;text-align:start}
#p26-pill[hidden]{display:none}
#p26-pill svg{width:20px;height:20px;flex:none}
#p26-pill small{display:block;font:700 11px/1.2 Inter,sans-serif}
html:not(.land) #p26-pill{bottom:calc(env(safe-area-inset-bottom,0px) + 84px)}
#view-dashboard .db-wrap{padding-bottom:64px}
#p26{position:fixed;inset:0;z-index:10000;display:flex;align-items:center;justify-content:center;padding:12px;background:rgba(10,14,23,.86)}
.p26-box{display:flex;gap:18px;max-width:680px;max-height:100%;padding:14px;border-radius:18px;background:#1f2937;color:#fff}
.p26-img{flex:none;width:min(300px,calc(100vh - 52px),42vw);aspect-ratio:1;align-self:center;border-radius:12px;overflow:hidden;background:#111827}
.p26-img img{display:block;width:100%;height:100%}
.p26-side{position:relative;flex:1;min-width:0;display:flex;flex-direction:column;justify-content:center;gap:10px}
.p26-side h3{margin:0;padding-inline-end:44px;font:600 28px/1 Teko,Inter,sans-serif;text-transform:uppercase}
.p26-x{position:absolute;top:-4px;inset-inline-end:-4px;width:40px;height:40px;border:0;border-radius:10px;background:#374151;color:#fff;font-size:15px}
.p26-bonus{font:600 12px/1.3 Inter,sans-serif;color:#cbd5e1}
.p26-bonus b{display:block;font:600 28px/1 Teko,sans-serif;color:#f97316}
.p26-nets{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.p26-nets button{display:flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:6px 14px;border:0;border-radius:10px;background:#374151;color:#fff;font:800 13px Inter,sans-serif}
.p26-nets [data-net=whatsapp]{background:#25d366}
.p26-nets [data-net=facebook]{background:#1877f2}
.p26-nets [data-net=instagram]{background:linear-gradient(45deg,#f58529,#dd2a7b 45%,#8134af 75%,#515bd4)}
.p26-nets [data-net=tiktok]{background:#000}
.p26-nets .p26-all{grid-column:1/-1;background:#f97316}
.p26-nets svg{width:22px;height:22px;flex:none}
@media (orientation:portrait){.p26-box{flex-direction:column;width:100%;max-width:420px}.p26-img{width:min(260px,70vw)}}`;
    document.head.appendChild(st);
})();
