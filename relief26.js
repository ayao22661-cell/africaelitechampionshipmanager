/* ═══════════════════════════════════════════════════════════════════════════
 * RELIEF — tout ce qui était dessiné à plat passe en 3D légère.
 * Aucun moteur 3D ici : les objets (pièces, gemmes, trophées, icônes…) sont des rendus 3D
 * calculés une fois pour toutes (img/r3/*.webp) ; écussons et maillots gardent leurs couleurs et
 * leurs motifs, avec par-dessus un éclairage en relief (plis, biseaux, reflets) partagé par tous.
 * Les fonctions gardent leur nom et leur taille : la disposition des écrans ne change pas.
 * ═══════════════════════════════════════════════════════════════════════════ */
(() => {
    'use strict';
    const DIR = 'img/r3/';
    let uid = 0;
    const next = () => 'r' + (++uid).toString(36);

    // ── ÉCUSSONS ──
    const flatCrest = window.clubCrestSVG, crests = new Map();
    window.clubCrestSVG = function (name, opts) {
        const src = flatCrest(name, opts || {});
        let tpl = crests.get(src);
        if (!tpl) {
            tpl = src;
            try {
                const d = (src.match(/<clipPath id="[^"]+"><path d="([^"]+)"/) || [])[1], k = CREST_SHAPES.indexOf(d);
                const rim = src.match(/<path d="[^"]+" fill="none" stroke="([^"]+)" stroke-width="3.5"[^>]*\/>/);
                if (k >= 0 && rim) {
                    const id = src.match(/<clipPath id="([^"]+)"/)[1];
                    tpl = src.replace(/<rect [^>]*fill="url\(#g[^"]*"\/>\s*<\/g>/, `<path d="${d}" fill="none" stroke="${rim[1]}" stroke-width="14"/></g>`)
                        .replace(/<linearGradient[\s\S]*?<\/linearGradient>/, '')
                        .replace(rim[0], `<image href="${DIR}ec${k}.webp" width="100" height="100"/>`)
                        .replace(/<text ([\s\S]*?)<\/text>/, m => m.replace(/y="52"/, 'y="54"').replace(/fill="[^"]+"/, 'fill="#000" opacity=".45"') + m)
                        .split(id).join('__U__');
                }
            } catch (e) { tpl = src; }
            crests.set(src, tpl);
        }
        return tpl.includes('__U__') ? tpl.split('__U__').join(next()) : tpl;
    };

    // ── MAILLOTS ──
    const TORSO = 'M36,8 C40,15 60,15 64,8 L78,14 C80,30 77,42 78,58 C78,74 79,86 80,95 C62,99 38,99 20,95 C21,86 22,74 22,58 C23,42 20,30 22,14 Z',
        SL = 'M26,11 C16,14 11,20 8,29 L1,50 C6,55 13,57 19,57 L25,38 Z', SR = 'M74,11 C84,14 89,20 92,29 L99,50 C94,55 87,57 81,57 L75,38 Z';
    const PAT = {
        stripes: c => [27, 42.5, 58, 73.5].map(x => `<rect x="${x - 4}" width="7.8" height="100" fill="${c}"/>`).join(''),
        hoops: c => [26, 46, 66, 86].map(y => `<rect y="${y}" width="100" height="9" fill="${c}"/>`).join(''),
        halves: c => `<rect x="50" width="50" height="100" fill="${c}"/>`,
        sash: c => `<path d="M16,84 L72,8 L86,20 L30,98 Z" fill="${c}"/>`,
        sleeves: c => `<path d="${SL}" fill="${c}"/><path d="${SR}" fill="${c}"/>`,
        chevron: c => `<path d="M0,26 L50,54 L100,26 V42 L50,70 L0,42 Z" fill="${c}"/>`
    };
    window.kitSVG = function (clubName, away = false, opts = {}) {
        const k = clubKit(clubName, away), id = next(), trim = k.trim || k.accent;
        return `<svg viewBox="0 0 100 100" class="${opts.className || 'w-full h-full'}" style="${opts.style || ''}">
            <defs><clipPath id="${id}"><path d="${TORSO}"/><path d="${SL}"/><path d="${SR}"/></clipPath></defs>
            <path d="M35,9 C39,2 61,2 65,9 C61,18 39,18 35,9Z" fill="#0a0e17"/>
            <g clip-path="url(#${id})"><rect width="100" height="100" fill="${k.base}"/>${PAT[k.pattern] ? PAT[k.pattern](k.accent) : ''}
            <path d="M36,8 C40,15 60,15 64,8 M1,50 C6,55 13,57 19,57 M99,50 C94,55 87,57 81,57" fill="none" stroke-width="7" stroke="${trim}"/></g>
            <image href="${DIR}kit.webp" width="100" height="100"/></svg>`;
    };

    // ── STADES ── captures de la vraie scène 3D de chaque tenue
    window.stadiumSVG = d => `<svg viewBox="0 0 400 200" preserveAspectRatio="xMidYMid slice" style="width:100%;height:100%;display:block"><image href="${DIR}st_${d.id}.webp" width="400" height="200" preserveAspectRatio="xMidYMid slice"/></svg>`;

    // ── TROPHÉES ──
    const CUPS = { league: 'cup', caf: 'caf', ballon: 'boule', boot: 'soulier', glove: 'gant' };
    window.trophySVG = (kind, won) => `<svg viewBox="0 0 80 96" class="tr-svg"${won ? '' : ' style="filter:grayscale(1) brightness(.34)"'}><image href="${DIR}${CUPS[kind] || 'etoile'}.webp" x="-9" y="-1" width="98" height="98"/></svg>`;

    // ── ICÔNES ── Les petites restent des traits (lisibles à 12 px) ; dès 20 px, l'objet 3D.
    const ART = { gem: 'gem1', coin: 'coin1', crown: 'crown', gift: 'gift', trophy: 'cup', medal: 'medal', ball: 'ball', target: 'target', shield: 'shield', bolt: 'bolt',
        clock: 'clock', megaphone: 'mega', academy: 'cap', heart: 'heart', boot: 'boot', glove: 'glove', injury: 'medic', clipboard: 'clip', vision: 'scout', wheel: 'wheel', cards: 'pack2', captain: 'star', calm: 'heart' };
    const ALWAYS = { gem: 1, coin: 1, crown: 1, gift: 1 };
    const art = (file, cls) => `<svg viewBox="0 0 24 24" class="${cls || 'w-full h-full'} r3 inline-block align-[-3px] shrink-0"><image href="${DIR}${file}.webp" x="-3.5" y="-3.5" width="31" height="31"/></svg>`;
    const line = window.icon;
    window.icon = function (name, cls) {
        const f = ART[name];
        if (f) {
            const m = /(?:^|\s)w-(\d+(?:\.\d+)?)(?:\s|$)/.exec(cls || 'w-3.5');
            if (ALWAYS[name] || (m && +m[1] >= 5) || /w-full/.test(cls || '')) return art(f, cls || 'w-3.5 h-3.5');
        }
        const l = line(name, cls);
        return f && l ? l.replace('<svg ', `<svg data-ic="${f}" `) : l;      // repère pour vitrine26 : objet 3D hors des boutons et des onglets
    };
    window.R3 = { art, dir: DIR, src: f => DIR + f + '.webp' };
})();
