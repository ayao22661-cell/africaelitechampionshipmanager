// ═══ ANALYSE DU MATCH EN IMAGES ═══ (1.0.57)
// Carte des tirs, zones occupées et courbe des occasions : pelouse tondue, billes en volume, ballon pour les buts.
// Les données et la disposition sont celles d'app.js ; seul le dessin change.
(function () {
    'use strict';
    const G = GameManager.prototype;
    let uid = 0;
    const mix = (h, t, k) => { const p = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)), a = p(h), b = p(t); return '#' + a.map((v, i) => Math.round(v + (b[i] - v) * k).toString(16).padStart(2, '0')).join(''); };
    const ball3 = (id, c) => `<radialGradient id="${id}" cx=".36" cy=".3" r=".75"><stop offset="0" stop-color="${mix(c, '#ffffff', 0.7)}"/><stop offset=".45" stop-color="${c}"/><stop offset="1" stop-color="${mix(c, '#000000', 0.5)}"/></radialGradient>`;
    // pelouse vue de dessus, bandes de tonte, lumière au centre et filets des buts
    function lawn(w, h, id) {
        const n = 12; let s = `<rect width="${w}" height="${h}" rx="3" fill="#1d6b3f"/>`;
        for (let i = 0; i < n; i += 2) s += `<rect x="${i * w / n}" width="${w / n}" height="${h}" fill="#237a49"/>`;
        const a = h * 0.2, b = h * 0.6, pw = w * 0.157, gw = w * 0.052, net = x => `<rect x="${x}" y="${h * 0.44}" width="${w * 0.014}" height="${h * 0.12}" fill="#fff" opacity=".75"/>`;
        return s + `<g fill="none" stroke="#fff" stroke-opacity=".42" stroke-width="${w / 210}"><rect x="${w * .014}" y="${h * .02}" width="${w * .972}" height="${h * .96}"/><path d="M${w / 2} ${h * .02}V${h * .98}"/><circle cx="${w / 2}" cy="${h / 2}" r="${h * .135}"/><rect x="${w * .014}" y="${a}" width="${pw}" height="${b}"/><rect x="${w * .986 - pw}" y="${a}" width="${pw}" height="${b}"/><rect x="${w * .014}" y="${h * .365}" width="${gw}" height="${h * .27}"/><rect x="${w * .986 - gw}" y="${h * .365}" width="${gw}" height="${h * .27}"/></g>${net(0)}${net(w * 0.986)}<rect width="${w}" height="${h}" rx="3" fill="url(#${id}l)"/>`;
    }
    const light = id => `<radialGradient id="${id}l" cx=".5" cy=".4" r=".75"><stop offset="0" stop-color="#fff" stop-opacity=".14"/><stop offset=".55" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".42"/></radialGradient>`;

    G.shotMapSVG = function () {
        const lm = this.liveMatch, log = (lm && lm.shotLog) || [], [hc, ac] = this.matchKitColors(), id = 'an' + (++uid);
        const dots = log.slice().sort((a, b) => (a.g ? 1 : 0) - (b.g ? 1 : 0)).map(sh => {
            const X = sh.s === 'H' ? sh.x * 1.05 : (100 - sh.x) * 1.05, Y = (sh.s === 'H' ? sh.y : 100 - sh.y) * 0.68;
            const r = 1.5 + Math.sqrt(sh.xg) * 3.4, tip = `<title>${sh.m}' ${sh.n || ''} · xG ${sh.xg.toFixed(2)}${sh.g ? ' · ' + t('But') : ''}</title>`;
            const sh2 = `<ellipse cx="${(X + r * .3).toFixed(1)}" cy="${(Y + r * .75).toFixed(1)}" rx="${r.toFixed(1)}" ry="${(r * .5).toFixed(1)}" fill="#04120a" opacity=".5"/>`;
            if (sh.g) { const R = Math.max(3.4, r + 0.8), gx = sh.s === 'H' ? 104 : 1;
                return `<g>${tip}<path d="M${X.toFixed(1)} ${Y.toFixed(1)}L${gx} 34" stroke="${sh.s === 'H' ? hc : ac}" stroke-width="1" stroke-linecap="round" opacity=".8"/>${sh2}<circle cx="${X.toFixed(1)}" cy="${Y.toFixed(1)}" r="${(R + .9).toFixed(1)}" fill="url(#${id}${sh.s})"/><image href="img/r3/ball.webp" x="${(X - R).toFixed(1)}" y="${(Y - R).toFixed(1)}" width="${(R * 2).toFixed(1)}" height="${(R * 2).toFixed(1)}"/></g>`; }
            return `<g opacity="${sh.t ? 1 : .5}">${tip}${sh2}<circle cx="${X.toFixed(1)}" cy="${Y.toFixed(1)}" r="${r.toFixed(2)}" fill="url(#${id}${sh.s})"/></g>`;
        }).join('');
        return `<svg viewBox="0 0 105 68" class="anx-map"><defs>${light(id)}${ball3(id + 'H', hc)}${ball3(id + 'A', ac)}</defs>${lawn(105, 68, id)}${dots}</svg>`;
    };

    G.xgTimelineSVG = function () {
        const lm = this.liveMatch, log = (lm && lm.shotLog) || [], [hc, ac] = this.matchKitColors(), id = 'an' + (++uid);
        const maxM = Math.max(90, (lm && lm.maxMinute) || 90, (lm && lm.minute) || 0), now = Math.min(maxM, (lm && lm.minute) || 0), tot = { H: 0, A: 0 };
        log.forEach(s => { tot[s.s] += s.xg; });
        const top = Math.max(1, tot.H, tot.A) * 1.18, W = 300, H = 84, B = H - 8, X = m => (m / maxM) * W, Y = v => B - (v / top) * (B - 10);
        const side = k => { let v = 0, d = `M0 ${B}`; const pts = []; log.filter(s => s.s === k).forEach(s => { d += `H${X(s.m).toFixed(1)}`; v += s.xg; d += `V${Y(v).toFixed(1)}`; if (s.g) pts.push([X(s.m), Y(v)]); }); d += `H${X(now).toFixed(1)}`; return { d, pts }; };
        const draw = (k, c) => { const s = side(k); return `<path d="${s.d}V${B}H0Z" fill="url(#${id}${k})"/><path d="${s.d}" transform="translate(0 2)" fill="none" stroke="#000" stroke-opacity=".45" stroke-width="3"/><path d="${s.d}" fill="none" stroke="${c}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>` + s.pts.map(([x, y]) => `<image href="img/r3/ball.webp" x="${(Math.min(W - 13, Math.max(1, x - 6))).toFixed(1)}" y="${(y - 7).toFixed(1)}" width="13" height="13"/>`).join(''); };
        const fade = (k, c) => `<linearGradient id="${id}${k}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c}" stop-opacity=".5"/><stop offset="1" stop-color="${c}" stop-opacity=".04"/></linearGradient>`;
        return `<svg viewBox="0 0 ${W} ${H}" class="anx-xg is-3d"><defs>${fade('H', hc)}${fade('A', ac)}<linearGradient id="${id}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1f2937"/><stop offset="1" stop-color="#111827"/></linearGradient></defs><rect width="${W}" height="${H}" rx="8" fill="url(#${id}b)"/><rect x="${X(45).toFixed(1)}" y="6" width="2" height="${B - 6}" rx="1" fill="#fff" opacity=".12"/>${draw('A', ac)}${draw('H', hc)}</svg>`;
    };

    // chaleur : taches fondues sur la pelouse (les mêmes cases, dessinées en halos)
    G.heatSVG = function (grid) {
        const W = MATCHSIM.HEAT_W, H = MATCHSIM.HEAT_H, max = Math.max(1, ...grid), cw = 100 / W, ch = 62 / H, id = 'an' + (++uid);
        const T = [['#facc15', .25], ['#f59e0b', .5], ['#f97316', .75], ['#ef4444', 1.01]];
        const defs = T.map(([c], i) => `<radialGradient id="${id}h${i}"><stop offset="0" stop-color="${c}" stop-opacity=".95"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`).join('');
        const c = []; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = grid[y * W + x] / max; if (v > 0.05) c.push([v, x, y]); }
        const spots = c.sort((a, b) => a[0] - b[0]).map(([v, x, y]) => `<ellipse cx="${((x + .5) * cw).toFixed(1)}" cy="${((y + .5) * ch).toFixed(1)}" rx="${(cw * (1 + v * .45)).toFixed(1)}" ry="${(ch * (1 + v * .45)).toFixed(1)}" fill="url(#${id}h${T.findIndex(q => v < q[1])})" opacity="${(.35 + v * .65).toFixed(2)}"/>`).join('');
        return `<svg viewBox="0 0 100 62" class="heat-svg" preserveAspectRatio="none"><defs>${light(id)}${defs}</defs>${lawn(100, 62, id)}${spots}</svg>`;
    };
})();
