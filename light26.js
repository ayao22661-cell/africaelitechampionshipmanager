// AECM 26 — mode clair complet.
// Le mode clair d'origine ne couvrait que les classes Tailwind : l'habillage (sm-shell.css) et les
// composants dessinés par le code gardaient leurs couleurs sombres écrites en dur. Ici, quand
// <html data-theme="light"> est posé, on relit TOUTES les feuilles de style de la page (y compris
// celles injectées plus tard) et les styles en ligne, et on en tire une version claire :
//   - gris et bleu nuit (fonds, textes, voiles) : clarté inversée, aux teintes de la charte
//     (#0a0e17 → #f1f5f9, #111827 → #ffffff, #1f2937 → #e2e8f0, blanc → #0f172a…) ;
//   - couleurs vives (orange #f97316, vert, rouge…) : inchangées ; un texte vif trop pâle est foncé ;
//   - ombres : restent sombres, adoucies.
// Les cinématiques et la salle des trophées restent volontairement sombres.
(function () {
    'use strict';
    const KEEP_DARK = /#sm-intro|#x26-room|#aecm-splash|\.smi-|\.x26r-|\.aecm-rp|\.m3d-load|\.ml-/;
    const SKIP_PROP = /^(--|transition|animation|content|font|grid|width|height|margin|padding|top|left|right|bottom|inset|transform|z-index|display|position|flex|gap|order|opacity|cursor)/;
    const COLOR_RE = /rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*(?:[,/]\s*([^)]+))?\)|#([0-9a-f]{3,8})\b|\b(white|black)\b/gi;
    const PTS = [[0, 0.94], [0.065, 0.955], [0.11, 1.0], [0.17, 0.925], [0.22, 0.895], [0.3, 0.82], [0.5, 0.45], [0.65, 0.33], [0.8, 0.22], [0.9, 0.13], [1.0, 0.09]];
    const remapL = (l) => { for (let i = 1; i < PTS.length; i++) if (l <= PTS[i][0]) { const [a, fa] = PTS[i - 1], [b, fb] = PTS[i]; return fa + (fb - fa) * (l - a) / (b - a); } return 0.09; };
    function rgb2hsl(r, g, b) {
        r /= 255; g /= 255; b /= 255;
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
        if (mx === mn) return [0, 0, l];
        const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
        const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
        return [h * 60, s, l];
    }
    function hsl2rgb(h, s, l) {
        const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
        const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
        return [f(0), f(8), f(4)].map(v => Math.round(v * 255));
    }
    // une couleur → sa version claire, selon son rôle
    function mapColor(r, g, b, role) {
        const chroma = Math.max(r, g, b) - Math.min(r, g, b);
        const [h, s, l] = rgb2hsl(r, g, b);
        if (chroma > 70) {                                         // couleur vive : on la garde
            if (role === 'text' && l > 0.66) return hsl2rgb(h, s, 0.38);
            return [r, g, b];
        }
        if (role === 'shadow') return l < 0.5 ? [15, 23, 42] : [r, g, b];
        const L2 = remapL(l);
        return s < 0.04 && L2 < 0.5 ? hsl2rgb(215, 0.25, L2) : hsl2rgb(h || 220, Math.min(s, 0.45) * 0.8, L2);
    }
    function mapValue(v, prop) {
        const role = /shadow|filter/.test(prop) ? 'shadow' : prop === 'color' || prop === '-webkit-text-fill-color' ? 'text' : 'bg';
        let changed = false;
        const out = v.replace(COLOR_RE, (m, r, g, b, a, hex, name) => {
            let R, G, B, A = null;
            if (name) { R = G = B = name.toLowerCase() === 'white' ? 255 : 0; }
            else if (hex) {
                let x = hex; if (x.length === 3 || x.length === 4) x = x.split('').map(c => c + c).join('');
                R = parseInt(x.slice(0, 2), 16); G = parseInt(x.slice(2, 4), 16); B = parseInt(x.slice(4, 6), 16);
                if (x.length === 8) A = (parseInt(x.slice(6, 8), 16) / 255).toFixed(3);
            } else { R = +r; G = +g; B = +b; A = a != null ? a.trim() : null; }
            const [r2, g2, b2] = mapColor(R, G, B, role);
            let a2 = A;
            if (role === 'shadow' && A != null && !/var\(/.test(A) && Math.max(R, G, B) < 128) a2 = String((+A * 0.35).toFixed(3));
            if (r2 === R && g2 === G && b2 === B && a2 === A) return m;
            changed = true;
            return a2 != null ? `rgba(${r2}, ${g2}, ${b2}, ${a2})` : `rgb(${r2}, ${g2}, ${b2})`;
        });
        return changed ? out : null;
    }
    // « a: b; c: d(e; f) » → déclarations, sans couper à l'intérieur des parenthèses
    function splitDecl(css) {
        const out = []; let depth = 0, cur = '';
        for (const ch of css) {
            if (ch === '(') depth++; else if (ch === ')') depth--;
            if (ch === ';' && depth <= 0) { if (cur.trim()) out.push(cur); cur = ''; } else cur += ch;
        }
        if (cur.trim()) out.push(cur);
        return out;
    }
    const prefixSel = (sel) => sel.split(',').map(s => {
        s = s.trim();
        if (/^html\b/.test(s)) return s.replace(/^html/, 'html[data-theme="light"]');
        if (/^:root\b/.test(s)) return s.replace(/^:root/, 'html[data-theme="light"]');
        return 'html[data-theme="light"] ' + s;
    }).join(', ');
    function convertRules(rules, out) {
        for (const rule of rules) {
            if (rule.cssRules && rule.media) { const inner = []; convertRules(rule.cssRules, inner); if (inner.length) out.push(`@media ${rule.media.mediaText}{${inner.join('')}}`); continue; }
            if (!rule.selectorText || !rule.style) continue;
            const sel = rule.selectorText;
            if (/data-theme/.test(sel) || KEEP_DARK.test(sel)) continue;
            // lu en texte : un raccourci qui contient var() (« background: conic-gradient(… var(--p) …) »)
            // n'est pas décomposé par le navigateur et serait invisible propriété par propriété
            const decl = [];
            for (const d of splitDecl(rule.style.cssText)) {
                const i = d.indexOf(':'); if (i < 0) continue;
                const p = d.slice(0, i).trim(); let v = d.slice(i + 1).trim(); if (SKIP_PROP.test(p)) continue;
                const imp = /!important\s*$/.test(v); if (imp) v = v.replace(/!important\s*$/, '').trim();
                if (!/rgb|#|white|black/i.test(v)) continue;
                const m = mapValue(v, p);
                if (m) decl.push(`${p}:${m}${imp ? ' !important' : ''}`);
            }
            if (decl.length) out.push(`${prefixSel(sel)}{${decl.join(';')}}`);
        }
    }
    // feuille claire, reconstruite feuille par feuille (seulement celles qui ont changé)
    const cache = new Map();
    let sheetEl = null, timer = 0;
    function rebuild() {
        timer = 0;
        if (document.documentElement.getAttribute('data-theme') !== 'light') return;
        const parts = [];
        for (const sh of Array.from(document.styleSheets)) {
            if (sh.ownerNode === sheetEl) continue;
            let rules; try { rules = sh.cssRules; } catch (e) { continue; }        // feuille externe (polices)
            if (!rules) continue;
            const key = sh.ownerNode, sig = rules.length + ':' + (sh.ownerNode && sh.ownerNode.textContent ? sh.ownerNode.textContent.length : 0);
            let c = cache.get(key);
            if (!c || c.sig !== sig) { const out = []; try { convertRules(rules, out); } catch (e) {} c = { sig, css: out.join('\n') }; cache.set(key, c); }
            parts.push(c.css);
        }
        if (!sheetEl) { sheetEl = document.createElement('style'); sheetEl.id = 'light26'; }
        sheetEl.textContent = parts.join('\n');
        document.head.appendChild(sheetEl);                         // toujours en dernier : elle l'emporte
    }
    const later = () => { if (!timer) timer = setTimeout(rebuild, 120); };

    // styles en ligne (style="background:#111827…" écrits dans les gabarits HTML)
    const orig = new WeakMap(), mine = new WeakMap();
    function fixInline(el) {
        if (!el.getAttribute || el instanceof SVGElement) return;
        const css = el.getAttribute('style'); if (!css || !/rgb|#|white|black/i.test(css)) return;
        if (mine.get(el) === css) return;
        if (el.closest && el.closest('#sm-intro, #x26-room, .aecm-rp, .m3d-load')) return;
        const st = el.style; let changed = false;
        const base = css;
        for (let i = 0; i < st.length; i++) {
            const p = st[i]; if (SKIP_PROP.test(p)) continue;
            const v = st.getPropertyValue(p); if (!/rgb|#|white|black/i.test(v)) continue;
            const m = mapValue(v, p); if (m) { st.setProperty(p, m, st.getPropertyPriority(p)); changed = true; }
        }
        if (changed) { if (!orig.has(el)) orig.set(el, base); mine.set(el, el.getAttribute('style')); }
    }
    const scan = (root) => { if (root.nodeType !== 1) return; fixInline(root); root.querySelectorAll && root.querySelectorAll('[style]').forEach(fixInline); };
    const domObs = new MutationObserver(list => {
        for (const m of list) {
            if (m.type === 'attributes') { fixInline(m.target); continue; }
            m.addedNodes.forEach(n => { if (n.nodeName === 'STYLE' || n.nodeName === 'LINK') later(); else scan(n); });
        }
    });
    const headObs = new MutationObserver(later);
    let on = false;
    function apply() {
        const want = document.documentElement.getAttribute('data-theme') === 'light';
        if (want === on) return;
        on = want;
        if (on) {
            rebuild();
            scan(document.body);
            domObs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] });
            headObs.observe(document.head, { childList: true, subtree: true, characterData: true });
        } else {
            domObs.disconnect(); headObs.disconnect();
            if (sheetEl) sheetEl.remove();
            document.querySelectorAll('[style]').forEach(el => { if (orig.has(el) && mine.get(el) === el.getAttribute('style')) { el.setAttribute('style', orig.get(el)); orig.delete(el); mine.delete(el); } });
        }
    }
    new MutationObserver(apply).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    const start = () => { apply(); if (on) setTimeout(rebuild, 1500); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
    window.AECMLight = { rebuild, mapValue };
})();
