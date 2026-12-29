// ═══════════════════════════════════════════════════════════════════════════
// BULLES D'AIDE AU TOUCHER
// Beaucoup d'explications du jeu sont posées en `title` (infobulle au survol de la souris).
// Sur téléphone il n'y a pas de survol : le joueur ne les voyait jamais.
// - Élément simple (pastille, anneau, badge…) : un toucher affiche la bulle.
// - Bouton ou lien : un appui long (0,45 s) affiche la bulle, sans déclencher l'action.
// Aucune mise en page modifiée : la bulle flotte au-dessus et disparaît seule.
// ═══════════════════════════════════════════════════════════════════════════
(function () {
    'use strict';
    const MIN_LEN = 4, LONG_MS = 450, SHOW_MS = 4200;
    let tip = null, hideT = 0, pressT = 0, pressEl = null, swallowClick = false, sx = 0, sy = 0;

    function ensure() {
        if (tip) return tip;
        tip = document.createElement('div');
        tip.id = 'x26-tip';
        tip.setAttribute('role', 'tooltip');
        tip.style.cssText = 'position:fixed;z-index:2147483000;max-width:min(320px,86vw);padding:9px 12px;border-radius:10px;'
            + 'background:#1f2937;color:#e2e8f0;font:600 12px/1.4 Inter,system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.55);'
            + 'pointer-events:none;opacity:0;transform:translateY(4px);transition:opacity .15s,transform .15s;white-space:pre-line;';
        document.body.appendChild(tip);
        return tip;
    }
    function hide() { if (tip) { tip.style.opacity = '0'; tip.style.transform = 'translateY(4px)'; } clearTimeout(hideT); }
    function show(el) {
        const txt = (el.getAttribute('title') || el.getAttribute('data-title') || '').trim();
        if (txt.length < MIN_LEN) return false;
        const b = ensure();
        b.textContent = txt;
        b.style.left = '0px'; b.style.top = '0px';
        const r = el.getBoundingClientRect(), w = b.offsetWidth, h = b.offsetHeight;
        const vw = window.innerWidth, vh = window.innerHeight;
        let x = Math.max(8, Math.min(vw - w - 8, r.left + r.width / 2 - w / 2));
        let y = r.top - h - 8;
        if (y < 8) y = Math.min(vh - h - 8, r.bottom + 8);
        b.style.left = x + 'px'; b.style.top = y + 'px';
        b.style.opacity = '1'; b.style.transform = 'translateY(0)';
        clearTimeout(hideT); hideT = setTimeout(hide, SHOW_MS);
        return true;
    }
    // Le navigateur affiche aussi le `title` natif sur ordinateur : on garde ce comportement,
    // la bulle ne sert qu'aux écrans tactiles.
    const touchDevice = () => matchMedia('(hover: none)').matches || 'ontouchstart' in window;
    const interactive = el => !!el.closest('button, a, input, select, textarea, label, [onclick], [role="button"]');
    const titled = el => el && el.closest && el.closest('[title], [data-title]');

    document.addEventListener('touchstart', e => {
        if (!touchDevice()) return;
        swallowClick = false;                     // un appui long sans clic derrière ne bloque pas le geste suivant
        const t = e.touches[0]; sx = t.clientX; sy = t.clientY;
        const el = titled(e.target);
        if (!el || !interactive(el)) return;
        pressEl = el;
        clearTimeout(pressT);
        pressT = setTimeout(() => { if (pressEl === el && show(el)) swallowClick = true; }, LONG_MS);
    }, { passive: true, capture: true });

    document.addEventListener('touchmove', e => {
        const t = e.touches[0];
        if (Math.abs(t.clientX - sx) > 10 || Math.abs(t.clientY - sy) > 10) { clearTimeout(pressT); pressEl = null; hide(); }
    }, { passive: true, capture: true });
    document.addEventListener('touchend', () => { clearTimeout(pressT); pressEl = null; }, { passive: true, capture: true });

    // Après un appui long sur un bouton : on lit l'aide, on ne déclenche pas l'action.
    document.addEventListener('click', e => {
        if (swallowClick) { swallowClick = false; e.preventDefault(); e.stopPropagation(); return; }
        if (!touchDevice()) return;
        const el = titled(e.target);
        if (el && !interactive(el)) { show(el); return; }
        hide();
    }, true);
    document.addEventListener('contextmenu', e => { if (swallowClick || pressEl) e.preventDefault(); }, true);
    window.addEventListener('scroll', hide, { passive: true, capture: true });

    window.AECMTips = { show, hide };
})();
