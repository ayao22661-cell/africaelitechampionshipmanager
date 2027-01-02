/* =====================================================================
 * AECM — match3d.js
 * Rendu 3D du match (Babylon.js) branché sur MATCHSIM.frame().
 *
 * Principe : le moteur MATCHSIM reste le seul patron (positions, ballon,
 * résultats). Ce module ne fait que LIRE ses données à chaque image et
 * les afficher : 22 joueurs + arbitre + ballon, animés par les clips du
 * pack AECM_personnages_animes.
 *
 *   - Aucun effet sur le score ni sur la simulation.
 *   - Si WebGL ou un fichier manque : la vue 2D d'origine reste affichée.
 *   - Bouton 2D/3D sur le terrain ; choix mémorisé (AECM_3D).
 *
 * API publique (appelée par app.js) :
 *   Match3D.attach()                 monte le canvas dans #pitch-container
 *   Match3D.setTeams(home, away)     noms des clubs -> couleurs de maillot
 *   Match3D.start() / .pause()       démarre / arrête la boucle de rendu
 * ===================================================================== */
(function () {
    'use strict';

    // ---- Réglages -----------------------------------------------------
    const ROOT = '3d/';                          // dossier des GLB (relatif à index.html)
    const VENDOR = 'vendor/';
    const M_X = 1.05, M_Z = 0.68;                // % du terrain -> mètres (105 x 68)
    const PITCH_W = 105, PITCH_H = 68, MARGIN = 7.5;
    const FIELD_W = PITCH_W + MARGIN * 2, FIELD_H = PITCH_H + MARGIN * 2;
    const JOG_SPEED = 2.48;                      // m/s du clip jog_forward
    const BACK_SPEED = 2.0, STRAFE_SPEED = 2.1;  // m/s estimés des clips jog_backward / jog_strafe_*
    const CELEBRATIONS = ['cel_bboy_hip_hop_move', 'cel_swing_dancing',
        'cel_stepping_backward', 'cel_shuffling', 'cel_capoeira',
        'cel_breakdance_1990', 'cel_robot_hip_hop_dance', 'cel_thriller_part_3',
        'mv_victory', 'mv_cheering', 'mv_standing_cheering_2', 'mv_rallying'];   // les clips violents ont été retirés des fichiers (1.0.61)
    // Bibliothèque « anim_extra » (tools/mocap/build_extra.py, Mixamo) : célébrations sur place…
    const CX_STAND = ['cx_backflip', 'cx_saut_joie', 'cx_poing', 'cx_poing_2', 'cx_victoire', 'cx_excite',
        'cx_samba', 'cx_nargue', 'cx_torse', 'cx_salut', 'cx_genou', 'cx_priere', 'cx_moonwalk'];
    // …les coéquipiers qui arrivent : joie simple
    const CX_MATES = ['cx_saut_joie', 'cx_poing_2', 'cx_excite', 'cx_victoire', 'mv_cheering', 'm2_fist_pump_4', 'm2_fist_pump_5', 'm2_cheering_2', 'm2_standing_fist_pump_2', 'g_celebration_happy_normal_000', 'm2_victory_idle_2', 'm2_victory_idle_3', 'm2_clapping', 'm2_happy'];
    // …et en pleine course : [durée (s), distance parcourue dans le clip (m)] — le jeu rend ce trajet (glide)
    const CX_TRAVEL = { cx_salto_avant: [1.1, 4.3], cx_salto_vrille: [1.67, 6.3], cx_roue: [3.53, 3.0], cx_glissade: [1.53, 6.6], cx_glissade_dos: [2.07, 8.6] };
    // Bibliothèque « anim_skills » (tools/mocap : Mixamo + base libre CMU) : vraies courses et sprints,
    // dribble balle au pied, feintes, roulettes, demi-tours, arrêts nets. Vitesse au sol des boucles (m/s).
    const SKILL_V = { mv_dribble: 2.67, mv_standard_run: 4.24, mv_running_9: 4.2, mv_running_4: 4.55, mv_medium_run: 4.48,
        mv_sprint: 5.92, mv_two_cycle_sprint: 6.1, mv_standing_sprint_forward: 5.42, mv_fast_run: 5.43, mv_running_8: 3.62 };
    // Conduite serrée (pack « soccer » de mocapdata.com, Eyes JAPAN — CC BY-SA) : vitesse moyenne de chaque prise (m/s).
    // Catalogue des gestes : has() sait tout de suite ce qui existe, get() ne déplie que ce qu'on joue.
    class ClipBook extends Map {
        add(k, make) { (this.todo || (this.todo = new Map())).set(k, make); }
        has(k) { return super.has(k) || !!(this.todo && this.todo.has(k)); }
        get(k) {
            if (super.has(k)) return super.get(k);
            const m = this.todo && this.todo.get(k); if (!m) return undefined;
            this.todo.delete(k);
            let g; try { g = m(); } catch (e) { console.warn('[3D] geste illisible', k, e); return undefined; }
            super.set(k, g); this.made = (this.made || 0) + 1; return g;
        }
    }
    const JP_DRIB = {jp_drib_a1: 0.86, jp_drib_a2: 0.75, jp_drib_a3: 1.05, jp_drib_a4: 0.87, jp_drib_a5: 1.05, jp_drib_a6: 1.31, jp_drib_a7: 1.58, jp_drib_a8: 1.37, jp_drib_b1: 0.9, jp_drib_b2: 1.24, jp_drib_b3: 1.18, jp_drib_b4: 1.12, jp_drib_b5: 1.03, jp_drib_b6: 0.9, jp_drib_b7: 0.96, jp_drib_b8: 1.08, jp_drib_c1: 0.94, jp_drib_c2: 1.06, jp_drib_c3: 1.1, jp_drib_c4: 1.19, jp_drib_c5: 1.3, jp_drib_c6: 1.03, jp_drib_c7: 1.06, jp_drib_c8: 1.59};
    const RUN_CLIPS = ['mv_standard_run', 'mv_running_9', 'mv_running_4', 'mv_medium_run', 'mv_running_8'];
    const SPRINT_CLIPS = ['mv_sprint', 'mv_two_cycle_sprint', 'mv_standing_sprint_forward', 'mv_fast_run'];
    const OUTFIELD_MODELS = ['perso_03', 'perso_05', 'perso_07', 'joueur_bleu'];
    const GK_MODEL = 'perso_08', REF_MODEL = 'perso_10';
    // gardiens : chacun garde ses propres couleurs (violet à domicile, vert à l'extérieur)
    const GK_FOR = { H: 'perso_08', A: 'gardien_vert' }, GK_SUB = { H: 'gardien_violet', A: 'gardien_vert' };
    const GK_MODELS = ['perso_08', 'gardien_vert', 'gardien_violet'];
    // Réglage de recoloration : quelle zone du fichier de texture est le maillot.
    const KIT_MASK = {
        perso_03: { kind: 'hue', h: 225 },
        perso_05: { kind: 'hue', h: 150 },
        perso_07: { kind: 'gray', h: 215 },
        perso_08: { kind: 'hue', h: 285 },
        joueur_bleu: { kind: 'hue', h: 225 },
        gardien_vert: { kind: 'hue', h: 140 },
        gardien_violet: { kind: 'hue', h: 290 }
    };

    const S = {
        enabled: false, booting: false, ready: false, failed: false, running: false,
        container: null, canvas: null, btn: null,
        B: null, engine: null, scene: null, camera: null,
        containers: {}, glbBytes: {}, clips: new ClipBook(), libs: {},
        players: { H: [], A: [] }, ref: null, ball: null, ballShadow: null, ring: null,
        teams: { home: null, away: null }, matCache: new Map(),
        camMode: 'follow', camX: 0, camZ: 0, lastEvId: 0, lastT: 0, timers: [],
        quality: 'far', lowEnd: false, decor: {}
    };

    // ---- Utilitaires --------------------------------------------------
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    // horloge : celle de la page, sauf pendant la cinématique (ralentis) qui fournit la sienne
    const now = () => (S.nowFn ? S.nowFn() : (typeof performance !== 'undefined' ? performance.now() : Date.now()));
    const wx = (x) => (x - 50) * M_X;
    const wz = (y) => (50 - y) * M_Z;            // y du jeu vers le bas = vers la caméra (z négatif)
    const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };

    function loadScript(src) {
        return new Promise((res, rej) => {
            const s = document.createElement('script');
            s.src = src; s.async = true;
            s.onload = res; s.onerror = () => rej(new Error('script ' + src));
            document.head.appendChild(s);
        });
    }

    // Décrit une erreur lisiblement : un échec de chargement arrive souvent sous forme d'« Event »
    // brut (affiché « [object Event] ») — on en tire le type et le fichier concerné.
    function describeErr(e) {
        try {
            if (!e) return 'erreur inconnue';
            if (typeof e === 'string') return e.slice(0, 140);
            if (e.message) return String(e.message).slice(0, 140);
            if (e.type && (e.target || e.srcElement)) {
                const t = e.target || e.srcElement;
                const src = (t && (t.src || t.currentSrc || t.responseURL || t.url)) || S.lastUrl || '';
                return 'échec « ' + e.type + ' »' + (t && t.tagName ? ' (' + t.tagName.toLowerCase() + ')' : '') + (src ? ' sur ' + String(src).split('/').slice(-2).join('/') : '');
            }
            return String(e).slice(0, 140) + (S.lastUrl ? ' — ' + S.lastUrl.split('/').slice(-2).join('/') : '');
        } catch (x) { return 'erreur inconnue'; }
    }

    // Charge le moteur 3D et règle le décodeur des modèles compressés sur la copie LOCALE.
    // Ce décodeur est créé une seule fois pour toute la session : s'il est créé sans ce réglage
    // (cinématique de lancement), Babylon va le chercher sur son serveur Internet ; sans réseau,
    // l'échec restait en mémoire et la 3D des matchs ne démarrait plus (« [object Event] »).
    // Photos des portraits (arrière-plan) : toute scène qui démarre les interrompt aussitôt et reprend la main.
    const SHOT = { on: false, end: null, lent: 0 };
    function stopShots() { const f = SHOT.end; SHOT.end = null; if (f) f(); }
    async function ensureBabylon() {
        if (!SHOT.on) stopShots();
        if (!window.BABYLON_AECM) await loadScript(VENDOR + 'babylon-aecm.js');
        const B = window.BABYLON_AECM;
        const url = VENDOR + 'meshopt_decoder.js';
        const cfg = B.MeshoptCompression.Configuration;
        if (!cfg || !cfg.decoder || cfg.decoder.url !== url) {
            B.MeshoptCompression.Configuration = { decoder: { url } };
            try { if (B.MeshoptCompression._Default) { B.MeshoptCompression._Default.dispose(); B.MeshoptCompression._Default = null; } } catch (e) {}
        }
        return B;
    }

    // Testé une seule fois : chaque test ouvrait un contexte WebGL jamais rendu (10 appels :
    // un par scène), et Android coupe les plus anciens passé la limite — dont celui du match.
    let _glOK = null;
    function webglOK() {
        if (_glOK !== null) return _glOK;
        try {
            const c = document.createElement('canvas');
            const gl = c.getContext('webgl2') || c.getContext('webgl');
            _glOK = !!gl;
            try { const ext = gl && gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); } catch (e) {}
        } catch (e) { _glOK = false; }
        return _glOK;
    }

    // Libère VRAIMENT un moteur : engine.dispose() de Babylon ne rend pas le contexte WebGL,
    // qui reste vivant jusqu'au ramasse-miettes. Chaque scène (intro, aperçu du stade, bureau,
    // recrue, gala…) en ouvre un : sur Android ils s'accumulaient, et passé la limite le système
    // coupe le plus ancien — souvent celui du match : écran noir (retour testeur : « la 3D lâche »).
    function freeEngine(engine) {
        if (!engine) return;
        let gl = null;
        try { gl = engine._gl || null; } catch (e) {}
        try { engine.stopRenderLoop(); } catch (e) {}
        try { engine.dispose(); } catch (e) {}
        try { const ext = gl && gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); } catch (e) {}
    }

    function detectLowEnd() {
        const mem = navigator.deviceMemory || 4, cores = navigator.hardwareConcurrency || 4;
        return mem <= 2 || cores <= 3;
    }

    function prefOn() {
        try {
            const v = localStorage.getItem('AECM_3D');
            if (v === '1') return true;
            // un « 0 » ne compte que s'il a été choisi au bouton : les anciennes versions l'écrivaient
            // toutes seules après un démarrage lent, ce qui coupait la 3D pour toujours
            if (v === '0' && localStorage.getItem('AECM_3D_USER') === '1') return false;
        } catch (e) {}
        return true;                 // par défaut : 3D (les téléphones modestes passent en réglages allégés)
    }

    // ---- Maillots : recoloration des textures --------------------------
    function parseGLB(buf) {
        const dv = new DataView(buf);
        const jl = dv.getUint32(12, true);
        const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jl)));
        const bo = 20 + jl;
        return { json, bin: bo + 8, buf };
    }

    async function baseColorBitmap(glbBuf) {
        const g = parseGLB(glbBuf), j = g.json;
        const ti = j.materials[0].pbrMetallicRoughness.baseColorTexture.index;
        const tex = j.textures[ti];
        const src = tex.source != null ? tex.source : tex.extensions.EXT_texture_webp.source;
        const img = j.images[src], bv = j.bufferViews[img.bufferView];
        const bytes = new Uint8Array(glbBuf, g.bin + (bv.byteOffset || 0), bv.byteLength);
        return createImageBitmap(new Blob([bytes], { type: img.mimeType || 'image/webp' }));
    }

    // Couleur de tenue lisible en 3D : même teinte, mais une couleur très sombre est relevée (sinon un
    // maillot bleu nuit ou vert sapin se lit comme du gris foncé à 40 m, sous les projecteurs ou la pluie).
    function kitRgb(hex) {
        const [r, g, b] = hexToRgb(hex).map(v => v / 255);
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
        if (l >= 0.3) return [r * 255, g * 255, b * 255];
        let h = 0, sat = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
        if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
        h *= 60; if (h < 0) h += 360;
        const L = sat < 0.12 ? Math.max(l, 0.22) : 0.3, Sa = sat < 0.12 ? sat : Math.max(sat, 0.55);   // noir/gris : à peine relevé
        const C = (1 - Math.abs(2 * L - 1)) * Sa, X = C * (1 - Math.abs((h / 60) % 2 - 1)), m0 = L - C / 2;
        const [a1, b1, c1] = h < 60 ? [C, X, 0] : h < 120 ? [X, C, 0] : h < 180 ? [0, C, X] : h < 240 ? [0, X, C] : h < 300 ? [X, 0, C] : [C, 0, X];
        return [(a1 + m0) * 255, (b1 + m0) * 255, (c1 + m0) * 255];
    }

    function hexToRgb(hex) {
        let h = String(hex || '#888888').replace('#', '');
        if (h.length === 3) h = h.split('').map(c => c + c).join('');
        const n = parseInt(h, 16);
        return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }

    // Remplace la couleur du maillot en gardant l'ombrage (luminance) du fichier.
    function recolor(data, rule, target) {
        const n = data.length / 4, mask = new Uint8Array(n);
        let sum = 0, cnt = 0;
        for (let i = 0, p = 0; i < n; i++, p += 4) {
            const r = data[p] / 255, g = data[p + 1] / 255, b = data[p + 2] / 255;
            const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
            if (d < 1e-4 || mx < 0.12) continue;
            const s = d / mx;
            let h = mx === r ? ((g - b) / d) : mx === g ? (2 + (b - r) / d) : (4 + (r - g) / d);
            h = ((h * 60) + 360) % 360;
            let dh = Math.abs(((h - rule.h) + 540) % 360 - 180);
            const ok = rule.kind === 'hue' ? (s > 0.25 && dh < 35) : (s > 0.06 && s < 0.34 && dh < 28 && mx > 0.2);
            if (ok) { mask[i] = 1; sum += 0.299 * r + 0.587 * g + 0.114 * b; cnt++; }
        }
        const mean = cnt ? sum / cnt : 0.4;
        for (let i = 0, p = 0; i < n; i++, p += 4) {
            if (!mask[i]) continue;
            const lum = 0.299 * data[p] / 255 + 0.587 * data[p + 1] / 255 + 0.114 * data[p + 2] / 255;
            const k = Math.min(1.6, lum / mean);
            data[p] = Math.min(255, target[0] * k);
            data[p + 1] = Math.min(255, target[1] * k);
            data[p + 2] = Math.min(255, target[2] * k);
        }
    }

    // Zone du SHORT dans la texture d'un modèle. Les fichiers ne la séparent pas : certains modèles ont le
    // short de la couleur du maillot, un autre l'a noir. On la retrouve sur le corps lui-même : les
    // triangles situés entre le genou et la taille (pose de référence, bras écartés) sont dessinés dans
    // l'espace UV, ce qui donne un masque de la texture. Calculé une fois par modèle.
    const SHORTS_BAND = [0.355, 0.535];          // hauteur relative (0 = pieds, 1 = tête)
    function shortsMask(modelKey, W, H) {
        const ck = modelKey + '|' + W + 'x' + H;
        S.shortsMasks = S.shortsMasks || {};
        if (S.shortsMasks[ck]) return S.shortsMasks[ck];
        const cont = S.containers[modelKey];
        const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
        const c = cv.getContext('2d', { willReadFrequently: true });
        c.fillStyle = '#fff';
        (cont.meshes || []).forEach(m => {
            if (!m.getTotalVertices || !m.getTotalVertices()) return;
            const pos = m.getVerticesData('position'), uv = m.getVerticesData('uv'), idx = fullIndices(m);
            if (!pos || !uv || !idx) return;
            // axe vertical : Y (norme glTF). Pas « la plus grande étendue » : en pose bras écartés,
            // l'envergure de certains modèles dépasse leur taille.
            const up = 1;
            let h0 = 1e9, h1 = -1e9;
            for (let i = up; i < pos.length; i += 3) { const v = pos[i]; if (v < h0) h0 = v; if (v > h1) h1 = v; }
            const hs = (h1 - h0) || 1;
            for (let t = 0; t < idx.length; t += 3) {
                const a = idx[t], b = idx[t + 1], d = idx[t + 2];
                const hc = ((pos[a * 3 + up] + pos[b * 3 + up] + pos[d * 3 + up]) / 3 - h0) / hs;
                if (hc < SHORTS_BAND[0] || hc > SHORTS_BAND[1]) continue;
                c.beginPath();
                c.moveTo(uv[a * 2] * W, uv[a * 2 + 1] * H); c.lineTo(uv[b * 2] * W, uv[b * 2 + 1] * H); c.lineTo(uv[d * 2] * W, uv[d * 2 + 1] * H);
                c.closePath(); c.fill();
            }
        });
        const px = c.getImageData(0, 0, W, H).data, mask = new Uint8Array(W * H);
        for (let i = 0; i < mask.length; i++) mask[i] = px[i * 4 + 3] > 40 ? 1 : 0;
        return (S.shortsMasks[ck] = mask);
    }

    // Peint le short : dans le masque, les pixels « tissu » (couleur du maillot d'origine, ou noir pour
    // le modèle au short noir) prennent la couleur du short du club, en gardant l'ombrage du fichier.
    function recolorShorts(data, mask, rule, target) {
        const n = mask.length;
        let sum = 0, cnt = 0;
        const pick = new Uint8Array(n);
        for (let i = 0, p = 0; i < n; i++, p += 4) {
            if (!mask[i]) continue;
            const r = data[p] / 255, g = data[p + 1] / 255, b = data[p + 2] / 255;
            const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, lum = 0.299 * r + 0.587 * g + 0.114 * b;
            let ok = mx < 0.24 && d < 0.09;                       // tissu noir
            if (!ok && d > 1e-4) {                                // ou tissu de la couleur d'origine du maillot
                const s = d / mx;
                let hh = mx === r ? ((g - b) / d) : mx === g ? (2 + (b - r) / d) : (4 + (r - g) / d);
                hh = ((hh * 60) + 360) % 360;
                const dh = Math.abs(((hh - rule.h) + 540) % 360 - 180);
                ok = rule.kind === 'hue' ? (s > 0.25 && dh < 35) : (s > 0.06 && s < 0.34 && dh < 28 && mx > 0.2);
            }
            if (ok) { pick[i] = 1; sum += lum; cnt++; }
        }
        const mean = cnt ? sum / cnt : 0.3;
        for (let i = 0, p = 0; i < n; i++, p += 4) {
            if (!pick[i]) continue;
            const lum = 0.299 * data[p] / 255 + 0.587 * data[p + 1] / 255 + 0.114 * data[p + 2] / 255;
            const k = Math.max(0.55, Math.min(1.45, lum / (mean || 0.3)));
            data[p] = Math.min(255, target[0] * k); data[p + 1] = Math.min(255, target[1] * k); data[p + 2] = Math.min(255, target[2] * k);
        }
    }

    // ── Masques de tenue PAR TRIANGLE ──────────────────────────────────────
    // Les textures des modèles sont découpées en centaines d'îlots. Un tri pixel par pixel (à la teinte)
    // laissait des trous (plis sombres, reflets) et des bords d'îlots à la couleur d'origine : maillot
    // « déchiré », short à moitié repeint. Ici on décide pour CHAQUE TRIANGLE du corps : on dessine son
    // numéro dans l'espace de la texture, on regarde la couleur de ses pixels et sa hauteur sur le
    // corps (pose de référence) ; un triangle de maillot ou de short est repeint EN ENTIER. Les marges
    // entre îlots sont ensuite étendues pour que les coutures ne ressortent pas au filtrage.
        function isKitColor(rule, r, g, b) {
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
        if (d < 1e-4 || mx < 0.06) return false;
        const s = d / mx;
        let h = mx === r ? ((g - b) / d) : mx === g ? (2 + (b - r) / d) : (4 + (r - g) / d);
        h = ((h * 60) + 360) % 360;
        const dh = Math.abs(((h - rule.h) + 540) % 360 - 180);
        return rule.kind === 'hue' ? (s > 0.18 && dh < 40) : (s > 0.04 && s < 0.38 && dh < 34 && mx > 0.14);
    }
    function kitMasks(modelKey, data, W, H) {
        const ck = modelKey + '|' + W + 'x' + H;
        S.kitMasks = S.kitMasks || {};
        if (S.kitMasks[ck]) return S.kitMasks[ck];
        const rule = KIT_MASK[modelKey], cont = S.containers[modelKey];
        const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
        const c = cv.getContext('2d', { willReadFrequently: true });
        const tris = [];                                  // hauteur relative de chaque triangle
        const tuv = [];                                   // coins du triangle dans la texture (px)
        const txy = [];                                   // …et sur le corps : écart à l'axe et hauteur, en part de la taille
        (cont.meshes || []).forEach(m => {
            if (!m.getTotalVertices || !m.getTotalVertices()) return;
            const pos = m.getVerticesData('position'), uv = m.getVerticesData('uv'), idx = fullIndices(m);
            if (!pos || !uv || !idx) return;
            let h0 = 1e9, h1 = -1e9;
            for (let i = 1; i < pos.length; i += 3) { const v = pos[i]; if (v < h0) h0 = v; if (v > h1) h1 = v; }
            const hs = (h1 - h0) || 1;
            // axe des épaules : le plus large des deux axes horizontaux
            const ext = k => { let a = 1e9, b = -1e9; for (let i = k; i < pos.length; i += 3) { if (pos[i] < a) a = pos[i]; if (pos[i] > b) b = pos[i]; } return [a, b]; };
            const e0 = ext(0), e2 = ext(2), ax = e0[1] - e0[0] >= e2[1] - e2[0] ? 0 : 2, mid = ax ? (e2[0] + e2[1]) / 2 : (e0[0] + e0[1]) / 2;
            for (let t = 0; t < idx.length; t += 3) {
                const a = idx[t], b = idx[t + 1], d = idx[t + 2];
                const id = tris.length + 1;
                [a, b, d].forEach(v => txy.push((pos[v * 3 + ax] - mid) / hs, (pos[v * 3 + 1] - h0) / hs));
                tris.push(((pos[a * 3 + 1] + pos[b * 3 + 1] + pos[d * 3 + 1]) / 3 - h0) / hs);
                tuv.push(uv[a * 2] * W, uv[a * 2 + 1] * H, uv[b * 2] * W, uv[b * 2 + 1] * H, uv[d * 2] * W, uv[d * 2 + 1] * H);
                c.fillStyle = 'rgb(' + ((id >> 16) & 255) + ',' + ((id >> 8) & 255) + ',' + (id & 255) + ')';
                c.beginPath();
                c.moveTo(uv[a * 2] * W, uv[a * 2 + 1] * H); c.lineTo(uv[b * 2] * W, uv[b * 2 + 1] * H); c.lineTo(uv[d * 2] * W, uv[d * 2 + 1] * H);
                c.closePath(); c.fill();
            }
        });
        const px = c.getImageData(0, 0, W, H).data, n = W * H, T = tris.length;
        const ids = new Int32Array(n), px8 = new Int8Array(n), py8 = new Uint8Array(n);   // position de chaque point du tissu sur le corps
        const tot = new Uint32Array(T + 1), kit = new Uint32Array(T + 1), dark = new Uint32Array(T + 1);
        for (let i = 0, p = 0; i < n; i++, p += 4) {
            if (px[p + 3] < 250) continue;                 // bord anti-crénelé : ignoré pour le comptage
            const id = (px[p] << 16) | (px[p + 1] << 8) | px[p + 2];
            if (id < 1 || id > T) continue;
            // sur une arête commune, l'anticrénelage mélange deux numéros et en fabrique un troisième :
            // on ne garde le numéro que si le centre du pixel est bien DANS ce triangle
            {
                const q = (id - 1) * 6, X = (i % W) + 0.5, Y = ((i / W) | 0) + 0.5;
                const x0 = tuv[q], y0 = tuv[q + 1], x1 = tuv[q + 2], y1 = tuv[q + 3], x2 = tuv[q + 4], y2 = tuv[q + 5];
                const den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
                if (Math.abs(den) < 1e-9) continue;
                const l0 = ((y1 - y2) * (X - x2) + (x2 - x1) * (Y - y2)) / den;
                const l1 = ((y2 - y0) * (X - x2) + (x0 - x2) * (Y - y2)) / den;
                const tol = 1.2 / Math.sqrt(Math.abs(den));       // ≈ un pixel de marge
                const l2 = 1 - l0 - l1;
                if (l0 < -tol || l1 < -tol || l2 < -tol) continue;
                px8[i] = Math.max(-127, Math.min(127, (txy[q] * l0 + txy[q + 2] * l1 + txy[q + 4] * l2) * 400));
                py8[i] = Math.max(0, Math.min(255, (txy[q + 1] * l0 + txy[q + 3] * l1 + txy[q + 5] * l2) * 255));
            }
            ids[i] = id; tot[id]++;
            const r = data[p] / 255, g = data[p + 1] / 255, b = data[p + 2] / 255;
            if (isKitColor(rule, r, g, b)) kit[id]++;
            else if (Math.max(r, g, b) < 0.24 && Math.max(r, g, b) - Math.min(r, g, b) < 0.09) dark[id]++;
        }
        // classe de chaque triangle : 1 maillot, 2 short
        const cls = new Uint8Array(T + 1);
        for (let id = 1; id <= T; id++) {
            if (!tot[id]) continue;
            const hc = tris[id - 1], fk = kit[id] / tot[id], fd = dark[id] / tot[id];
            const inShorts = hc >= SHORTS_BAND[0] && hc < SHORTS_BAND[1];
            if (inShorts && (fk >= 0.4 || fd >= 0.5)) cls[id] = 2;
            else if (fk >= 0.4) cls[id] = 1;              // manches, col, chaussettes : couleur du maillot
        }
        let m = new Uint8Array(n);
        for (let i = 0; i < n; i++) if (ids[i]) m[i] = cls[ids[i]];
        // petits trous (minuscules triangles, reflets) : un pixel entouré par la tenue en prend la classe
        for (let pass = 0; pass < 2; pass++) {
            const m2 = m.slice();
            for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
                const i = y * W + x;
                if (m[i]) continue;
                const a = m[i - 1], b = m[i + 1], u = m[i - W], d = m[i + W];
                const v = a || b || u || d;
                if (v && (a === v) + (b === v) + (u === v) + (d === v) >= 3) m2[i] = v;
            }
            m = m2;
        }
        return (S.kitMasks[ck] = { zone: m, ids, px8, py8 });
    }

    // Bords des îlots : les pixels hors triangle (marges, bords anti-crénelés) prennent la couleur de
    // l'îlot VOISIN, quel qu'il soit (tissu ou peau). Sans cela, le filtrage de la texture mélangeait la
    // couleur d'origine des marges : fines lignes sur le maillot, points clairs sur les bras.
    function padIslands(data, ids, W, H) {
        const n = W * H;
        let ok = new Uint8Array(n);
        for (let i = 0; i < n; i++) ok[i] = ids[i] ? 1 : 0;
        for (let pass = 0; pass < 6; pass++) {
            const ok2 = ok.slice();
            let changed = 0;
            for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
                const i = y * W + x;
                if (ok[i]) continue;
                let r = 0, g = 0, b = 0, c = 0;
                if (x > 0 && ok[i - 1]) { const q = (i - 1) * 4; r += data[q]; g += data[q + 1]; b += data[q + 2]; c++; }
                if (x < W - 1 && ok[i + 1]) { const q = (i + 1) * 4; r += data[q]; g += data[q + 1]; b += data[q + 2]; c++; }
                if (y > 0 && ok[i - W]) { const q = (i - W) * 4; r += data[q]; g += data[q + 1]; b += data[q + 2]; c++; }
                if (y < H - 1 && ok[i + W]) { const q = (i + W) * 4; r += data[q]; g += data[q + 1]; b += data[q + 2]; c++; }
                if (!c) continue;
                const p = i * 4;
                data[p] = r / c; data[p + 1] = g / c; data[p + 2] = b / c;
                ok2[i] = 1; changed++;
            }
            ok = ok2;
            if (!changed) break;
        }
    }

    // Repeint une zone (1 maillot, 2 short) en gardant un ombrage ADOUCI du fichier : les plis restent
    // lisibles mais ne font plus de taches sombres (surtout sur un maillot clair).
    // Motif du maillot (rayures, écharpe, chevron…) projeté sur le torse : les points de la couleur
    // d'accent passent en zone 3, puis se peignent comme le reste (l'ombrage du tissu est gardé).
    const PAT3 = {
        stripes: (x, h) => Math.abs(x) < 0.125 && (((x + 0.5) / 0.0335) | 0) % 2 === 0,
        hoops: (x, h) => Math.abs(x) < 0.125 && ((h / 0.036) | 0) % 2 === 0,
        halves: (x) => x > 0,
        sash: (x, h) => Math.abs(x) < 0.125 && Math.abs(h - 0.68 - x * 1.25) < 0.036,
        sleeves: (x) => Math.abs(x) >= 0.115,
        chevron: (x, h) => Math.abs(x) < 0.125 && Math.abs(h - 0.685 - Math.abs(x) * 0.7) < 0.026
    };
    function patternZone(masks, name) {
        const f = PAT3[name]; if (!f || !masks.px8) return masks.zone;
        const z = masks.zone.slice();
        for (let i = 0; i < z.length; i++) {
            if (z[i] !== 1) continue;
            const h = masks.py8[i] / 255; if (h < SHORTS_BAND[1] + 0.02) continue;      // les chaussettes restent unies
            if (f(masks.px8[i] / 400, h)) z[i] = 3;
        }
        return z;
    }
    function kitPat(club, away) {
        try { const k = clubKit(club, away); return PAT3[k.pattern] && k.accent && k.accent !== k.base ? k.pattern + k.accent : ''; } catch (e) { return ''; }
    }
    function paintZone(data, mask, zone, target) {
        let sum = 0, cnt = 0;
        for (let i = 0, p = 0; i < mask.length; i++, p += 4) {
            if (mask[i] !== zone) continue;
            sum += 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]; cnt++;
        }
        const mean = cnt ? sum / cnt : 100;
        const light = (0.299 * target[0] + 0.587 * target[1] + 0.114 * target[2]) / 255;
        const amp = light > 0.7 ? 0.35 : 0.55;           // un maillot blanc supporte moins de contraste
        for (let i = 0, p = 0; i < mask.length; i++, p += 4) {
            if (mask[i] !== zone) continue;
            const lum = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
            const k = Math.max(0.62, Math.min(1.22, 1 + (lum / (mean || 1) - 1) * amp));
            data[p] = Math.min(255, target[0] * k);
            data[p + 1] = Math.min(255, target[1] * k);
            data[p + 2] = Math.min(255, target[2] * k);
        }
    }

    // ---- Teint de peau ----------------------------------------------------
    // Retour joueurs (déc. 2026) : tous les modèles ont la peau foncée, les joueurs d'Afrique du Nord
    // et d'Égypte ne se reconnaissaient pas. La peau est repeinte dans la texture selon la nationalité
    // (même nuance que les visages 2D : window.skinBand), en gardant l'ombrage du fichier.
    // 0 = teint d'origine (aucun calcul), 1 = intermédiaire, 2 = clair.
    // valeurs « fichier » : l'éclairage du match (lumière directe renforcée + léger émissif) les éclaircit
    const SKIN_TONE = { 1: [150, 100, 66], 2: [192, 142, 102] };
    const NORTH_NAT = new Set(['MAR', 'ALG', 'TUN', 'EGY', 'LBY']), MID_NAT = new Set(['SUD', 'MTN']);
    function isSkinPx(r, g, b) {
        if (!(r > g && g >= b) || r < 64) return false;
        const d = r - b, s = d / r;
        if (s < 0.2 || s > 0.8) return false;
        const h = (g - b) / d * 60;
        return h > 6 && h < 46;
    }
    function paintSkin(data, zone, band) {
        const T = SKIN_TONE[band]; if (!T) return;
        let sum = 0, cnt = 0;
        const n = data.length / 4;
        const ok = new Uint8Array(n);
        for (let i = 0, p = 0; i < n; i++, p += 4) {
            if (zone && zone[i]) continue;               // maillot, short : déjà peints
            if (!isSkinPx(data[p], data[p + 1], data[p + 2])) continue;
            ok[i] = 1; sum += 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]; cnt++;
        }
        if (!cnt) return;
        const mean = sum / cnt;
        for (let i = 0, p = 0; i < n; i++, p += 4) {
            if (!ok[i]) continue;
            const lum = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
            const k = Math.max(0.5, Math.min(1.25, lum / mean));
            data[p] = Math.min(255, T[0] * k); data[p + 1] = Math.min(255, T[1] * k); data[p + 2] = Math.min(255, T[2] * k);
        }
    }
    function natBand(nat, id) {
        if (typeof window !== 'undefined' && typeof window.skinBand === 'function') return window.skinBand(nat, id);
        return NORTH_NAT.has(nat) ? 2 : MID_NAT.has(nat) ? 1 : 0;
    }
    // nuance d'un club (staff, remplaçants inconnus, supporters) : pays de son championnat
    function clubBand(club) {
        try { const lid = window.app && app.clubLeagueId ? app.clubLeagueId(club) : ''; return NORTH_NAT.has(lid) ? 2 : MID_NAT.has(lid) ? 1 : 0; } catch (e) { return 0; }
    }
    // ---- VOTRE COACH : le visage et la tenue choisis -------------------------
    // Retour de Yao (30 déc. 2026) : « la peau et le visage du coach ne changent pas selon ce qu'on a choisi ».
    // La fiche du visage (window.coachLook : teint exact, coiffure, couleur des cheveux, barbe) est la même
    // que celle du portrait : la peau et la barbe sont peintes dans la texture, la coiffure est posée en volume.
    let coachTry = null;                                  // { look, suit } : essai (garde-robe, portraits)
    const isCoach = k => k === 'staff:coach_costume' || k === 'staff:coach_survet';
    function coachSpec(club) {                            // sans club : votre coach
        if (coachTry) return coachTry;
        try { return window.coachLook ? window.coachLook(club) : null; } catch (e) { return null; }
    }
    function suitSpec(modelKey, spec) {
        if (modelKey !== 'staff:coach_costume' || !spec) return '';
        try { const k = spec.suit || 'navy', d = k !== 'navy' && MANAGER_SUITS[k]; return d ? 'suit' + d.suit + d.suitDark : ''; } catch (e) { return ''; }
    }
    const rgbOf = h => [1, 3, 5].map(i => parseInt(h.substr(i, 2), 16));
    // position (en part de la taille) de chaque point de la texture situé sur la tête
    function headMap(modelKey, W, H) {
        S.headMaps = S.headMaps || {}; const ck = modelKey + W; if (S.headMaps[ck]) return S.headMaps[ck];
        const out = { i: [], x: [], y: [], z: [] }, seen = new Uint8Array(W * H);
        (S.containers[modelKey].meshes || []).forEach(m => {
            if (!m.getTotalVertices || !m.getTotalVertices()) return;
            const pos = m.getVerticesData('position'), uv = m.getVerticesData('uv'), ix = fullIndices(m);
            let lo = 1e9, hi = -1e9; for (let k = 1; k < pos.length; k += 3) { lo = Math.min(lo, pos[k]); hi = Math.max(hi, pos[k]); }
            const hs = hi - lo, P = v => [pos[v * 3] / hs, (pos[v * 3 + 1] - lo) / hs, pos[v * 3 + 2] / hs];
            for (let t = 0; t < ix.length; t += 3) {
                const v = [ix[t], ix[t + 1], ix[t + 2]], q = v.map(P);
                if (q.some(a => a[1] < 0.845 || Math.abs(a[0]) > 0.075)) continue;
                const u = v.map(k => [uv[k * 2] * W, uv[k * 2 + 1] * H]);
                const den = (u[1][1] - u[2][1]) * (u[0][0] - u[2][0]) + (u[2][0] - u[1][0]) * (u[0][1] - u[2][1]); if (Math.abs(den) < 1e-9) continue;
                const tol = 1.2 / Math.sqrt(Math.abs(den));
                const x0 = Math.max(0, Math.floor(Math.min(u[0][0], u[1][0], u[2][0])) - 1), x1 = Math.min(W - 1, Math.ceil(Math.max(u[0][0], u[1][0], u[2][0])) + 1);
                const y0 = Math.max(0, Math.floor(Math.min(u[0][1], u[1][1], u[2][1])) - 1), y1 = Math.min(H - 1, Math.ceil(Math.max(u[0][1], u[1][1], u[2][1])) + 1);
                for (let Y = y0; Y <= y1; Y++) for (let X = x0; X <= x1; X++) {
                    const l0 = ((u[1][1] - u[2][1]) * (X + 0.5 - u[2][0]) + (u[2][0] - u[1][0]) * (Y + 0.5 - u[2][1])) / den;
                    const l1 = ((u[2][1] - u[0][1]) * (X + 0.5 - u[2][0]) + (u[0][0] - u[2][0]) * (Y + 0.5 - u[2][1])) / den, l2 = 1 - l0 - l1;
                    if (l0 < -tol || l1 < -tol || l2 < -tol) continue;
                    const n = Y * W + X; if (seen[n]) continue; seen[n] = 1;
                    out.i.push(n); ['x', 'y', 'z'].forEach((c, k) => out[c].push(q[0][k] * l0 + q[1][k] * l1 + q[2][k] * l2));
                }
            }
        });
        let x0 = 9, x1 = -9, z0 = 9, z1 = -9; out.i.forEach((_, k) => { const y = out.y[k]; if (y < 0.93 || y > 0.975) return; x0 = Math.min(x0, out.x[k]); x1 = Math.max(x1, out.x[k]); z0 = Math.min(z0, out.z[k]); z1 = Math.max(z1, out.z[k]); });
        out.box = [(x0 + x1) / 2, (x1 - x0) / 0.114, (z0 + z1) / 2 + 0.0015, (z1 - z0) / 0.131];   // tête du coach = 1 : les autres têtes recalent la coiffure
        return S.headMaps[ck] = out;
    }
    function paintLook(data, W, H, modelKey, L, zone) {
        const skin = rgbOf(L.skin).map((v, c, a) => v * (0.88 - 0.2 * Math.max(0, a[0] - 130) / 125) * [1, 0.98, 0.93][c]), hair = rgbOf(hairTone(L.hair)), M = headMap(modelKey, W, H), n = W * H;
        const lumAt = p => 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
        const ok = new Uint8Array(n); let sum = 0, cnt = 0;
        for (let i = 0, p = 0; i < n; i++, p += 4) if (!(zone && zone[i]) && isSkinPx(data[p], data[p + 1], data[p + 2])) { ok[i] = 1; sum += lumAt(p); cnt++; }
        const mean = sum / (cnt || 1), put = (p, c, k) => { data[p] = Math.min(255, c[0] * k); data[p + 1] = Math.min(255, c[1] * k); data[p + 2] = Math.min(255, c[2] * k); };
        const isHair = new Uint8Array(M.i.length);
        M.i.forEach((i, k) => { const p = i * 4, y = M.y[k], z = M.z[k]; if (hairSpot(M.x[k], y, z) && (!ok[i] || lumAt(p) < 62)) { isHair[k] = 1; ok[i] = 0; } else if (!ok[i] && y < 0.9 && z < 0.02 && BRAIDS.test(L.style) && lumAt(p) < 90) isHair[k] = 1; });
        for (let i = 0, p = 0; i < n; i++, p += 4) if (ok[i]) put(p, skin, Math.max(0.55, Math.min(1.25, lumAt(p) / mean)));
        // barbe d'origine du modèle : effacée, la sienne est peinte ensuite
        M.i.forEach((i, k) => { const p = i * 4, y = M.y[k]; if (!ok[i] && !isHair[k] && y < 0.9 && M.z[k] > 0.004 && !(Math.abs(M.x[k]) < 0.0165 && y > 0.8745 && y < 0.8855) && lumAt(p) < 95) { ok[i] = 1; put(p, skin, 0.92); } });
        const bald = L.style === 'bald', thin = L.style === 'balding', beard = L.beard;
        M.i.forEach((i, k) => {
            const p = i * 4, x = Math.abs(M.x[k]), y = M.y[k], z = M.z[k];
            if (isHair[k]) {
                if (bald || (thin && y > 0.952)) return put(p, skin, 1);
                const side = lumAt(p) > 70 || (L.style === 'frohawk' && x > 0.012);   // côtés rasés
                if (L.style === 'cornrows' && Math.abs(((M.x[k] * 1000 + 500) % 14) - 7) < 1.6) return put(p, skin, 0.85);
                if (side && /buzz|fade|hightop|frohawk/.test(L.style)) return put(p, [0, 1, 2].map(c => hair[c] * 0.55 + skin[c] * 0.4), 1);
                return put(p, hair, Math.max(0.85, Math.min(1.12, lumAt(p) / 45)));
            }
            if (!ok[i] || !beard || z < 0.004) return;
            const lips = x < 0.0165 && y > 0.8745 && y < 0.8855;
            const mous = x < 0.019 && y >= 0.8855 && y < 0.8915, chin = x < 0.0155 && y < 0.8735 && y > 0.85, jaw = y < 0.878 + Math.max(0, x - 0.022) * 1.1 && y > 0.85;
            let a = 0;
            if (beard === 1) a = jaw || mous ? 0.3 : 0;
            else if (beard === 2) a = mous ? 0.85 : 0;
            else if (beard === 3) a = mous || chin ? 0.85 : 0;
            else if (beard === 4) a = jaw || mous ? 0.72 : 0;
            else a = jaw || mous ? 0.92 : 0;
            if (a && !lips) for (let c = 0; c < 3; c++) data[p + c] = data[p + c] * (1 - a) + hair[c] * a;
        });
    }
    const hairTone = h => '#' + rgbOf(h).map(v => Math.round(v * (v > 90 ? 0.72 : 1)).toString(16).padStart(2, '0')).join('');   // cheveux gris : sinon presque blancs sous les lampes
    function gBall(g, cx, cy, cz, rx, ry, rz, seg) {
        const n = seg || 10, r = Math.max(5, n >> 1), pt = (a, b) => { const t = a / r * Math.PI, f = b / n * Math.PI * 2; return [cx + Math.sin(t) * Math.cos(f) * rx, cy + Math.cos(t) * ry, cz + Math.sin(t) * Math.sin(f) * rz]; };
        const base = g.p.length / 3;
        for (let a = 0; a <= r; a++) for (let b = 0; b <= n; b++) { g.p.push(...pt(a, b)); g.uv.push(0, 0); }
        for (let a = 0; a < r; a++) for (let b = 0; b < n; b++) { const q = base + a * (n + 1) + b; g.i.push(q, q + n + 1, q + 1, q + 1, q + n + 1, q + n + 2); }
    }
    // Retour de Yao (30 déc. 2026) : « les cheveux sont très mal placés ». La coiffure ne vient plus d'une forme posée
    // sur la tête : elle POUSSE du crâne du modèle (ses propres triangles, là où ses cheveux sont peints), et tient à
    // l'os par la matrice de liaison du fichier. Elle suit donc exactement la ligne des cheveux, dans toutes les poses.
    async function scalpOf(key) {
        S.scalps = S.scalps || {}; if (S.scalps[key]) return S.scalps[key];
        const N = 512, bmp = await baseColorBitmap(S.glbBytes[key]), cv = document.createElement('canvas'); cv.width = cv.height = N;
        const c = cv.getContext('2d', { willReadFrequently: true }); c.drawImage(bmp, 0, 0, N, N); const D = c.getImageData(0, 0, N, N).data;
        const m = (S.containers[key].meshes || []).find(x => x.getTotalVertices && x.getTotalVertices());
        const pos = m.getVerticesData('position'), uv = m.getVerticesData('uv'), ix = fullIndices(m);
        let lo = 1e9, hi = -1e9; for (let k = 1; k < pos.length; k += 3) { lo = Math.min(lo, pos[k]); hi = Math.max(hi, pos[k]); }
        const hs = hi - lo, V = [], hair = [], weld = new Map(), of = v => {
            const x = pos[v * 3] / hs, y = (pos[v * 3 + 1] - lo) / hs, z = pos[v * 3 + 2] / hs, k = [x, y, z].map(a => Math.round(a * 1500)).join();
            const X = Math.min(N - 1, Math.max(0, Math.round(uv[v * 2] * N - 0.5))), Y = Math.min(N - 1, Math.max(0, Math.round(uv[v * 2 + 1] * N - 0.5))), p = (Y * N + X) * 4;
            let w = weld.get(k); if (w == null) { w = V.length; weld.set(k, w); V.push([x, y, z]); hair.push(0); }
            if (hairSpot(x, y, z) && !(isSkinPx(D[p], D[p + 1], D[p + 2]) && 0.299 * D[p] + 0.587 * D[p + 1] + 0.114 * D[p + 2] > 62)) hair[w]++;
            return w;
        };
        const all = []; for (let t = 0; t < ix.length; t += 3) { if ((pos[ix[t] * 3 + 1] - lo) / hs < 0.86) continue; const q = [of(ix[t]), of(ix[t + 1]), of(ix[t + 2])]; if (new Set(q).size === 3) { q.o = [ix[t], ix[t + 1], ix[t + 2]]; all.push(q); } }
        const T = all.filter(q => { const n = q.filter(w => hair[w]).length, v = q.map(w => V[w]), y = Math.min(...v.map(a => a[1])), z = Math.max(...v.map(a => a[2])); if (y < 0.95 && z > 0.024) return false; return n === 3 || (n === 2 && z < -0.005 && y > 0.9); });
        T.forEach(q => q.forEach(w => { hair[w] = 1; }));
        const inT = new Set(T.flat()), ring = new Map(), near = new Map(), Tset = new Set(T);
        all.forEach(q => { const h = q.filter(w => inT.has(w)).length; if (h && !Tset.has(q)) q.forEach(w => { if (inT.has(w)) ring.set(w, 0); }); });
        T.forEach(q => q.forEach(w => { if (!near.has(w)) near.set(w, new Set()); q.forEach(u => near.get(w).add(u)); }));
        let front = [...ring.keys()]; for (let r = 1; front.length; r++) { const nx = []; front.forEach(w => (near.get(w) || []).forEach(u => { if (!ring.has(u)) { ring.set(u, r); nx.push(u); } })); front = nx; }
        let z0 = 9, z1 = -9; V.forEach(v => { if (v[1] > 0.94 && v[1] < 0.98) { z0 = Math.min(z0, v[2]); z1 = Math.max(z1, v[2]); } });
        // un point de la texture au milieu des cheveux : couleur des boucles
        const mid = q => { const v = q.map(w => V[w]); return Math.abs(v[0][0] + v[1][0] + v[2][0]) / 3 + (0.995 - (v[0][1] + v[1][1] + v[2][1]) / 3) * 0.6 + Math.abs((v[0][2] + v[1][2] + v[2][2]) / 3) * 0.3; };
        const deep = T.slice().sort((a, b) => mid(a) - mid(b))[0];   // sommet du crâne
        const dot = deep ? [0, 1].map(k => (uv[deep.o[0] * 2 + k] + uv[deep.o[1] * 2 + k] + uv[deep.o[2] * 2 + k]) / 3) : [0, 0];
        return S.scalps[key] = { V, T, uv, dot, ring, cz: (z0 + z1) / 2, hs, lo };
    }
    // zone possible des cheveux : tout le crâne sauf le visage (sourcils, yeux)
    const hairSpot = (x, y, z) => y > 0.885 && !(z > 0.026 && y < 0.947) && !(y < 0.905 && z > 0.005) && !(Math.abs(x) > 0.049 && y < 0.93 && z > -0.03);
    function hairGeo(style, sc) {
        const g = geo(); if (!sc || /^(bald|balding|buzz|fade|waves|cornrows|dreads|twists)$/.test(style)) return g;   // coupes rases et tresses : peintes, ou déjà dans le modèle
        const C = [0, 0.935, sc.cz], used = [...new Set(sc.T.flat())], id = new Map(), out = [];
        const grow = { afro: 0.017, curly: 0.0125, wavy: 0.0095, slick: 0.0055, sidepart: 0.0075, topknot: 0.004, hightop: 0.006, frohawk: 0 }[style] || 0.004;
        used.forEach(w => {
            const v = sc.V[w], d = [v[0] - C[0], v[1] - C[1], v[2] - C[2]], L = Math.hypot(...d) || 1, r = sc.ring.has(w) ? sc.ring.get(w) : 3;
            let h = grow * Math.min(1, 0.12 + r * 0.44);
            if (style === 'afro') h *= Math.max(0.3, Math.min(1, 0.3 + (v[1] - 0.9) * 14));      // bas de la coupe rentré : sinon elle s'évase comme un casque
            if (style === 'sidepart') h *= v[0] > -0.012 ? 1.25 : 0.55;
            if (style === 'slick') h *= v[2] > sc.cz ? 1.15 : 0.8;
            if (style === 'frohawk') h = Math.max(0, 1 - Math.abs(v[0]) / 0.02) * 0.024 * Math.min(1, r * 0.5);
            const p = [v[0] + d[0] / L * h, v[1] + d[1] / L * h, v[2] + d[2] / L * h];
            if (style === 'hightop' && v[1] > 0.966) { p[0] = v[0] * 1.06; p[2] = sc.cz + (v[2] - sc.cz) * 1.04; p[1] = v[1] + (1.026 - v[1]) * Math.min(1, r * 0.5 + 0.15); }
            id.set(w, out.length); out.push(p);
        });
        // sommets du fichier (leur place dans la texture est gardée) ; g.w : sommets soudés, pour un ombrage sans couture
        const at = new Map(); g.w = [];
        sc.T.forEach(q => { if (style === 'frohawk' && !q.some(w => Math.abs(sc.V[w][0]) < 0.02)) return;
            q.o.forEach((v, k) => { if (!at.has(v)) { at.set(v, g.p.length / 3); g.p.push(...out[id.get(q[k])]); g.uv.push(sc.dot[0], sc.dot[1]); g.w.push(q[k]); } g.i.push(at.get(v)); }); });
        // sens des triangles du fichier (il change d'un modèle à l'autre) : les boucles prennent le même
        const out3 = (a, b, c) => { const P = k => [g.p[k * 3], g.p[k * 3 + 1], g.p[k * 3 + 2]], [A, B2, D] = [P(a), P(b), P(c)], u = B2.map((v, k) => v - A[k]), v2 = D.map((v, k) => v - A[k]); return (u[1] * v2[2] - u[2] * v2[1]) * (A[0] - C[0]) + (u[2] * v2[0] - u[0] * v2[2]) * (A[1] - C[1]) + (u[0] * v2[1] - u[1] * v2[0]) * (A[2] - C[2]); };
        let way = 0; for (let k = 0; k < g.i.length; k += 3) way += Math.sign(out3(g.i[k], g.i[k + 1], g.i[k + 2]));
        g.way = way < 0 ? -1 : 1; const i0 = g.i.length;
        if (style === 'topknot') gBall(g, 0, 1.012, sc.cz - 0.02, 0.02, 0.019, 0.02, 12);
        if (g.way > 0) for (let k = i0; k < g.i.length; k += 3) { const a = g.i[k]; g.i[k] = g.i[k + 1]; g.i[k + 1] = a; }
        for (let k = g.w.length; k < g.p.length / 3; k++) { g.uv[k * 2] = sc.dot[0]; g.uv[k * 2 + 1] = sc.dot[1]; }
        return g;
    }
    // part de la taille → repère du fichier du modèle
    const toFile = (g, sc) => { for (let k = 0; k < g.p.length; k += 3) { g.p[k] *= sc.hs; g.p[k + 1] = g.p[k + 1] * sc.hs + sc.lo; g.p[k + 2] *= sc.hs; } return g; };
    function hang(P, bone, mesh) {                        // accroche rigide : la liaison d'origine de l'os
        const B = S.B, sk = (P.meshes.find(m => m.skeleton) || {}).skeleton, b = sk && sk.bones.find(x => x.name === 'mixamorig:' + bone), node = P.bones.get('mixamorig:' + bone);
        if (!mesh) return; if (!b || !node) { mesh.dispose(); return; }
        const s = new B.Vector3(), q = new B.Quaternion(), t = new B.Vector3();
        b.getAbsoluteInverseBindMatrix().decompose(s, q, t); mesh.parent = node; mesh.scaling = s; mesh.rotationQuaternion = q; mesh.position = t; mesh.alwaysSelectAsActiveMesh = true;
        P.extra.push(mesh);
    }
    function clothMat(name, hex, em) {
        const B = S.B, c = B.Color3.FromHexString(hex), m = new B.StandardMaterial(name, S.scene);
        m.diffuseColor = c; m.emissiveColor = c.scale(em); m.specularColor = new B.Color3(0.08, 0.08, 0.08); m.backFaceCulling = false; m.twoSidedLighting = true; return m;
    }
    // même matériau que le corps : la coiffure prend exactement la couleur et la lumière des cheveux peints
    function putHair(P, L, sc, mat) {
        const g = hairGeo(L.style, sc); if (!g.i.length) return;
        const w = g.w, m = faceNormals(toMesh('coHair', toFile(g, sc), mat, true)), n = m.getVerticesData('normal'), sum = new Map();
        const body = P.meshes.find(x => x.skeleton);
        w.forEach((k, v) => { const a = sum.get(k) || [0, 0, 0]; for (let c = 0; c < 3; c++) a[c] += n[v * 3 + c]; sum.set(k, a); });
        w.forEach((k, v) => { const a = sum.get(k); for (let c = 0; c < 3; c++) n[v * 3 + c] = a[c]; });
        for (let k = 0; k < n.length; k += 3) { const l = (Math.hypot(n[k], n[k + 1], n[k + 2]) || 1) * g.way; n[k] /= l; n[k + 1] /= l; n[k + 2] /= l; }
        m.setVerticesData('normal', n, false); if (body) { m.overrideMaterialSideOrientation = body.overrideMaterialSideOrientation; m.sideOrientation = body.sideOrientation; }
        m._share = true; hang(P, 'Head', m);
    }
    const shed = P => { (P.extra || []).forEach(m => { try { m.dispose(false, !m._share); } catch (e) {} }); P.extra = []; };
    async function dressCoach(P, spec) {
        const scene = S.scene, turn = P.turn = (P.turn || 0) + 1;
        if (!spec || !S.glbBytes[P.model]) return;
        for (let k = 0; k < 50 && S.scene === scene && !(S.containers && S.containers[P.model]); k++) await new Promise(r => setTimeout(r, 200));      // modèle encore en lecture
        if (S.scene !== scene || P.turn !== turn || !S.containers || !S.containers[P.model]) return;
        const L = spec.look, d = P.model === 'staff:coach_costume' && MANAGER_SUITS[spec.suit || 'navy'];
        try {
            const sc = await scalpOf(P.model); if (S.scene !== scene || P.turn !== turn) return;
            const r = await teamMaterial(P.model, null, null, 0, suitSpec(P.model, spec), L); if (S.scene !== scene || P.turn !== turn) return;
            P.meshes.forEach(m => { if (!m.isDisposed()) m.material = r.mat; });
            shed(P); if (L) putHair(P, L, sc, r.mat);
            if (d && d.tie) {
                const g = geo(), R = [[0.829, 0.012, 0.055], [0.819, 0.0075, 0.06], [0.816, 0.008, 0.062], [0.735, 0.017, 0.087], [0.722, 0.002, 0.09]];
                for (let k = 0; k < 4; k++) { const [y0, w0, a0] = R[k], [y1, w1, a1] = R[k + 1]; gQuad(g, [-w0, y0, a0], [0, y0, a0 + 0.005], [0, y1, a1 + 0.005], [-w1, y1, a1]); gQuad(g, [0, y0, a0 + 0.005], [w0, y0, a0], [w1, y1, a1], [0, y1, a1 + 0.005]); }
                hang(P, 'Spine2', faceNormals(toMesh('coTie', toFile(g, sc), clothMat('coTieM', d.tie, 0.3), true)));
            }
        } catch (e) { console.warn('[3D] coach', e); }
    }
    // deux modèles ont des tresses dans leur maillage : réservés aux joueurs qui en portent
    const BRAIDS = /dreads|twists/, headModel = (L, n) => (BRAIDS.test(L.style) ? ['perso_03', 'joueur_bleu'] : ['perso_05', 'perso_07'])[n % 2];
    function paintSuit(data, spec, head) {                // head : points de la tête, jamais teints (cheveux gris)
        const [, a, b] = spec.split('#'), rgb = h => [0, 2, 4].map(i => parseInt(h.substr(i, 2), 16)), J = rgb(a), P = rgb(b);
        const skip = new Uint8Array(data.length / 4); if (head) head.i.forEach(i => { skip[i] = 1; });
        for (let p = 0; p < data.length; p += 4) {
            if (skip[p >> 2]) continue;
            const r = data[p], g = data[p + 1], bl = data[p + 2], lum = 0.299 * r + 0.587 * g + 0.114 * bl;
            const hi = Math.max(r, g, bl), lo = Math.min(r, g, bl);
            const navy = bl === hi && hi - lo > 14 && lum < 80, grey = !navy && hi - lo < 10 && lum > 39 && lum < 96;
            if (!navy && !grey) continue;
            const T = navy ? J : P, k = Math.max(0.6, Math.min(1.25, 1 + (lum / (navy ? 40 : 77) - 1) * 0.55));
            data[p] = Math.min(255, T[0] * k); data[p + 1] = Math.min(255, T[1] * k); data[p + 2] = Math.min(255, T[2] * k);
        }
    }
    // nuance du joueur occupant la silhouette (side, i) : sa nationalité, sinon le pays du club
    function playerBand(side, i, club) {
        try {
            const lm = window.app && app.liveMatch, pl = lm && lm.simSlots && lm.simSlots[side] && lm.simSlots[side][i];
            const nat = pl && pl.nationality && pl.nationality.nat;
            if (nat) return natBand(nat, pl.id || pl.name);
        } catch (e) {}
        return clubBand(club);
    }

    // nuance d'un joueur connu par son nom (cinématiques : présentation, trophées…)
    function nameBand(name, club) {
        try {
            const a = window.app, sq = a && club === a.userClubName ? (a.userSquad || []) : [];
            const pl = sq.find(p => p && (p.name === name || (typeof shortName === 'function' && shortName(p) === name)));
            if (pl && pl.nationality && pl.nationality.nat) return natBand(pl.nationality.nat, pl.id || pl.name);
        } catch (e) {}
        return clubBand(club);
    }

    // Matériau d'un modèle pour une équipe (mis en cache). hex = maillot (null : tenue d'origine),
    // shorts = short (optionnel), band = teint de peau (0 : d'origine).
    function teamMaterial(modelKey, hex, shorts, band, pat, look) {
        const key = modelKey + '|' + hex + '|' + (shorts || '') + '|s' + (band || 0) + '|' + (pat || '') + (look ? '|' + look.sig : '');
        if (!S.matCache.has(key)) S.matCache.set(key, buildTeamMaterial(modelKey, hex, key, shorts, band || 0, pat, look));
        return S.matCache.get(key);       // promesse partagée : un seul calcul par (modèle, couleurs, teint)
    }

    async function buildTeamMaterial(modelKey, hex, key, shorts, band, pat, look) {
        const B = S.B, cont = S.containers[modelKey];
        const base = cont.materials[0];
        const bmp = await baseColorBitmap(S.glbBytes[modelKey]);
        const cv = document.createElement('canvas');
        cv.width = bmp.width; cv.height = bmp.height;
        const ctx = cv.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(bmp, 0, 0);
        const im = ctx.getImageData(0, 0, cv.width, cv.height);
        // masques par triangle (calculés sur la texture d'ORIGINE), puis short et maillot
        let masks = null;
        if (KIT_MASK[modelKey]) { try { masks = kitMasks(modelKey, im.data, cv.width, cv.height); } catch (e) { console.warn('[3D] masque', e); } }
        if (!hex) {                                       // tenue d'origine (gardiens, staff) : peau seule
            paintSkin(im.data, masks && masks.zone, band);
            if (look) paintLook(im.data, cv.width, cv.height, modelKey, look, masks && masks.zone);
            if (pat) paintSuit(im.data, pat, headMap(modelKey, cv.width, cv.height));
            if (masks) padIslands(im.data, masks.ids, cv.width, cv.height);
        } else if (masks) {
            paintZone(im.data, masks.zone, 2, kitRgb(shorts || hex));
            const pz = pat ? patternZone(masks, pat.split('#')[0]) : masks.zone;
            if (pat) paintZone(im.data, pz, 3, kitRgb('#' + pat.split('#')[1]));
            paintZone(im.data, pz, 1, kitRgb(hex));
            if (look) paintLook(im.data, cv.width, cv.height, modelKey, look, masks.zone); else paintSkin(im.data, masks.zone, band);
            padIslands(im.data, masks.ids, cv.width, cv.height);
        } else {                                          // repli : ancien tri à la couleur
            paintSkin(im.data, null, band);               // avant : un maillot orange passerait pour de la peau
            if (shorts) { try { recolorShorts(im.data, shortsMask(modelKey, cv.width, cv.height), KIT_MASK[modelKey], kitRgb(shorts)); } catch (e) {} }
            recolor(im.data, KIT_MASK[modelKey], kitRgb(hex));
        }
        const tex = new B.DynamicTexture('kit_' + key, { width: cv.width, height: cv.height }, S.scene, true, B.Texture.TRILINEAR_SAMPLINGMODE, undefined, false);
        tex.getContext().putImageData(im, 0, 0);
        tex.update(false);
        const mat = base.clone('mat_' + key);
        mat.albedoTexture = tex;
        return { mat, tex };
    }

    // Couleur du maillot d'un club (réutilise les couleurs du reste du jeu).
    function kitHex(name, away, isGK) {
        let base = away ? '#e8edf5' : '#1e3a8a';
        try { if (typeof clubKit === 'function') base = clubKit(name, away).base || base; } catch (e) {}
        if (isGK) return null;                         // gardiens : violet (domicile) et vert (extérieur) d'origine
        return base;
    }

    // Couleur du short d'un club (même source que le maillot ; à défaut, celle du maillot).
    function shortsHex(name, away) {
        try { if (typeof clubKit === 'function') { const k = clubKit(name, away); return k.shorts || k.base || null; } } catch (e) {}
        return null;
    }

    async function applyKits() {
        if (!S.ready || !S.teams.home) return;
        const jobs = [];
        ['H', 'A'].forEach(side => {
            const away = side === 'A';
            const club = away ? S.teams.away : S.teams.home;
            const sb = S.bench && S.bench[side] ? S.bench[side].subs.map(b => b.P) : [];
            S.players[side].concat(sb).forEach((P, i) => {
                jobs.push((async () => {
                    const hex = kitHex(club, away, P.isGK);
                    const sh = P.isGK ? null : shortsHex(club, away);
                    const band = i < 11 ? playerBand(side, i, club) : clubBand(club);
                    let mat = S.containers[P.model].materials[0];
                    if ((hex || band) && S.glbBytes[P.model]) { try { mat = (await teamMaterial(P.model, hex, sh, band, hex ? kitPat(club, away) : '')).mat; } catch (e) { console.warn('[3D] kit', e); } }
                    P.meshes.forEach(m => { m.material = mat; });
                })());
            });
            // banc : coach et staff prennent le teint du pays du club
            const bn = S.bench && S.bench[side];
            if (bn) {
                const cb = clubBand(club);
                [bn.coach].concat(bn.staff || [], [bn.prepa]).filter(Boolean).forEach(b => jobs.push((async () => {
                    const P = b.P;
                    if (b === bn.coach && isCoach(P.model)) { const sp = coachSpec(club); if (sp) return dressCoach(P, sp); }
                    let mat = S.containers[P.model].materials[0];
                    if (cb && S.glbBytes[P.model]) { try { mat = (await teamMaterial(P.model, null, null, cb)).mat; } catch (e) { console.warn('[3D] staff', e); } }
                    P.meshes.forEach(m => { m.material = mat; });
                })()));
            }
        });
        await Promise.all(jobs);
        tunePlayerMats();
    }

    // Matériaux PBR des joueurs : sans carte d'environnement, ils ne reçoivent que l'hémisphère et
    // le soleil et paraissent ternes. On renforce la lumière directe et on ajoute un léger fond
    // émissif, réglé par l'ambiance (plus fort en nocturne, sous les projecteurs).
    function tunePlayerMats() {
        const th = S.theme || {}, seen = new Set();
        S.players.H.concat(S.players.A).concat(S.ref ? [S.ref] : []).concat(S.bench ? S.bench.all.map(b => b.P) : []).forEach(P => P.meshes.forEach(m => {
            const mat = m.material; if (!mat || seen.has(mat) || mat.getClassName() !== 'PBRMaterial') return; seen.add(mat);
            // Tissu et peau, pas du métal : les fichiers arrivent avec metallic = 1, ce qui rend un corps gris
            // et délavé (un métal sans reflets d'environnement n'a presque plus de couleur propre).
            mat.metallic = 0; mat.roughness = 0.78;
            mat.transparencyMode = 0; mat.alpha = 1;                // opaque
            mat.directIntensity = th.flood ? 1.7 : 1.35;
            // léger éclairage propre tiré de la texture : maillots et peau gardent leurs vraies couleurs même
            // sous une lumière faible (pluie, nuit), au lieu de virer au gris
            const e = th.flood ? 0.3 : 0.2;
            mat.emissiveTexture = mat.albedoTexture || null; mat.emissiveColor = new S.B.Color3(e, e, e);
        }));
    }

    // ---- Décor : kit de géométrie --------------------------------------
    // Le bundle Babylon embarqué n'expose ni CreateCylinder ni VertexData : les maillages du
    // décor sont fabriqués à la main (sommets + indices + UV) et fusionnés par matériau, ce
    // qui garde le nombre d'appels de dessin très bas (≈ 20 pour tout le stade).
    const Z2 = [0, 0];
    function geo() { return { p: [], uv: [], i: [] }; }
    function gTri(g, a, b, c, ua, ub, uc) {
        const n = g.p.length / 3;
        g.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
        g.uv.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
        g.i.push(n, n + 1, n + 2);
    }
    function gQuad(g, a, b, c, d, ua, ub, uc, ud) {
        ua = ua || Z2; ub = ub || Z2; uc = uc || Z2; ud = ud || Z2;
        gTri(g, a, b, c, ua, ub, uc); gTri(g, a, c, d, ua, uc, ud);
    }
    function gTube(g, a, b, r, seg) {                       // cylindre plein de a à b
        seg = seg || 8;
        const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(d[0], d[1], d[2]) || 1;
        const n = [d[0] / L, d[1] / L, d[2] / L], h = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
        let u = [n[1] * h[2] - n[2] * h[1], n[2] * h[0] - n[0] * h[2], n[0] * h[1] - n[1] * h[0]];
        const ul = Math.hypot(u[0], u[1], u[2]); u = [u[0] / ul, u[1] / ul, u[2] / ul];
        const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
        const ring = (c, k) => { const t = k / seg * Math.PI * 2, co = Math.cos(t) * r, si = Math.sin(t) * r;
            return [c[0] + u[0] * co + v[0] * si, c[1] + u[1] * co + v[1] * si, c[2] + u[2] * co + v[2] * si]; };
        for (let k = 0; k < seg; k++) {
            const a0 = ring(a, k), a1 = ring(a, k + 1), b0 = ring(b, k), b1 = ring(b, k + 1);
            gQuad(g, a0, a1, b1, b0);
            gTri(g, a, a1, a0, Z2, Z2, Z2); gTri(g, b, b0, b1, Z2, Z2, Z2);
        }
    }
    function gBox(g, cx, cy, cz, sx, sy, sz) {
        const x0 = cx - sx / 2, x1 = cx + sx / 2, y0 = cy - sy / 2, y1 = cy + sy / 2, z0 = cz - sz / 2, z1 = cz + sz / 2;
        const q = (a, b, c, d) => gQuad(g, a, b, c, d);
        q([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]); q([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
        q([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]); q([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]);
        q([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]); q([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
    }
    function toMesh(name, g, mat, live) {
        if (!g.i.length) return null;
        const m = new S.B.Mesh(name, S.scene);
        m.setVerticesData('position', g.p, false);
        m.setVerticesData('uv', g.uv, false);
        m.setIndices(g.i);
        m.material = mat; m.isPickable = false;
        if (!live) m.freezeWorldMatrix();
        return m;
    }
    function flatMat(name, r, g, b, alpha) {                  // couleur unie, insensible aux lumières
        const B = S.B, m = new B.StandardMaterial(name, S.scene);
        m.diffuseColor = new B.Color3(0, 0, 0); m.specularColor = new B.Color3(0, 0, 0);
        m.emissiveColor = new B.Color3(r, g, b); m.disableLighting = true; m.backFaceCulling = false;
        if (alpha != null) m.alpha = alpha;
        return m;
    }
    function texMat(name, tex, k, useAlpha) {
        const B = S.B, m = new B.StandardMaterial(name, S.scene);
        // Sans lumière, seule la part ÉMISSIVE compte : émissif = k × texture (k règle la luminosité).
        m.diffuseTexture = tex; m.diffuseColor = new B.Color3(0, 0, 0); m.specularColor = new B.Color3(0, 0, 0);
        m.emissiveColor = new B.Color3(k, k, k); m.disableLighting = true; m.backFaceCulling = false;
        if (useAlpha) m.useAlphaFromDiffuseTexture = true;
        return m;
    }
    function rng(seed) {
        let a = seed >>> 0;
        return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    }

    // ---- Buts : poteaux ronds, barre, armature, filet à mailles ----------
    const GOAL_H = 2.44, GOAL_HW = 3.66, NET_TOP_D = 1.0, NET_TOP_H = 2.0, NET_BACK_D = 2.1, NET_CELL = 0.3;
    function buildGoals() {
        const B = S.B, scene = S.scene, seg = S.lowEnd ? 6 : 12;
        const white = flatMat('goalWhite', 0.97, 0.97, 0.97);
        const netTex = new B.DynamicTexture('netTex', { width: 64, height: 64 }, scene, true);
        const nc = netTex.getContext(); nc.clearRect(0, 0, 64, 64);
        nc.strokeStyle = 'rgba(255,255,255,0.95)'; nc.lineWidth = 9;
        nc.beginPath(); nc.moveTo(0, 0); nc.lineTo(64, 0); nc.moveTo(0, 0); nc.lineTo(0, 64); nc.stroke();
        netTex.hasAlpha = true; netTex.wrapU = netTex.wrapV = B.Texture.WRAP_ADDRESSMODE; netTex.anisotropicFilteringLevel = 4; netTex.update();
        const netMat = texMat('netMat', netTex, 1.0, true);
        netMat.emissiveColor = new B.Color3(0.9, 0.92, 0.95);
        const gF = geo();
        S.decor.nets = {};
        [-1, 1].forEach(s => {
            const gx = s * PITCH_W / 2, hw = GOAL_HW, X = (d) => gx + s * d;
            // armature blanche : poteaux Ø 15 cm, barre, rails de filet, arceaux arrière
            [-hw, hw].forEach(z => {
                gTube(gF, [gx, 0, z], [gx, GOAL_H, z], 0.075, seg);
                gTube(gF, [gx, GOAL_H, z], [X(NET_TOP_D), NET_TOP_H, z], 0.035, 6);
                gTube(gF, [X(NET_TOP_D), NET_TOP_H, z], [X(NET_BACK_D), 0.03, z], 0.035, 6);
                gTube(gF, [gx, 0.03, z], [X(NET_BACK_D), 0.03, z], 0.035, 6);
            });
            gTube(gF, [gx, GOAL_H, -hw - 0.075], [gx, GOAL_H, hw + 0.075], 0.075, seg);
            gTube(gF, [X(NET_TOP_D), NET_TOP_H, -hw], [X(NET_TOP_D), NET_TOP_H, hw], 0.035, 6);
            gTube(gF, [X(NET_BACK_D), 0.03, -hw], [X(NET_BACK_D), 0.03, hw], 0.035, 6);
            // filet : 4 pans (dessus, fond, 2 côtés), mailles de 30 cm — origine sur la ligne de but
            const g = geo(), C = NET_CELL, P = (d, y, z) => [s * d, y, z];
            const slope = Math.hypot(NET_BACK_D - NET_TOP_D, NET_TOP_H);
            gQuad(g, P(0, GOAL_H, -hw), P(0, GOAL_H, hw), P(NET_TOP_D, NET_TOP_H, hw), P(NET_TOP_D, NET_TOP_H, -hw),
                [-hw / C, 0], [hw / C, 0], [hw / C, NET_TOP_D / C], [-hw / C, NET_TOP_D / C]);
            // le fond est un quadrillage souple (16 x 6) : il se creuse sous le ballon
            for (let a = 0; a < 16; a++) for (let b = 0; b < 6; b++) {
                const z = k => -hw + 2 * hw * k / 16, q = (k, l) => P(NET_TOP_D + (NET_BACK_D - NET_TOP_D) * l / 6, NET_TOP_H * (1 - l / 6), z(k)), uv = (k, l) => [z(k) / C, slope * l / 6 / C];
                gQuad(g, q(a, b), q(a + 1, b), q(a + 1, b + 1), q(a, b + 1), uv(a, b), uv(a + 1, b), uv(a + 1, b + 1), uv(a, b + 1));
            }
            [-hw, hw].forEach(z => {
                const u = (d) => d / C, v = (y) => y / C;
                gQuad(g, P(0, 0, z), P(0, GOAL_H, z), P(NET_TOP_D, NET_TOP_H, z), P(NET_BACK_D, 0, z),
                    [u(0), v(0)], [u(0), v(GOAL_H)], [u(NET_TOP_D), v(NET_TOP_H)], [u(NET_BACK_D), v(0)]);
            });
            const nm = toMesh('net' + s, g, netMat, true);
            if (nm) { nm.setVerticesData('position', g.p, true); nm.alwaysSelectAsActiveMesh = true; nm.position.x = gx; nm.alphaIndex = 5; S.decor.nets[s] = nm; }
        });
        toMesh('goalFrame', gF, white);
    }

    // =====================================================================
    // DÉCOR DU MATCH — reconstruit à chaque rencontre (setConditions)
    // La météo du moteur (MATCH_WEATHER), l'état de la pelouse (PITCH_STATES) et le stade du
    // club qui reçoit (capacité, nom) décident de l'ambiance : nocturne sous les projecteurs,
    // plein soleil, brume d'harmattan, pluie ; petit stade municipal à une tribune couverte,
    // stade omnisports avec piste d'athlétisme, ou grande cuvette à deux anneaux et toit.
    // Le bundle Babylon embarqué n'a ni ombres ni effets : tout est fait avec la géométrie
    // maison, des textures peintes une fois, et le traitement d'image de la scène.
    // =====================================================================
    const THEMES = {
        night:     { sky: ['#01030a', '#071330', '#12244a'], clear: [0.01, 0.02, 0.05], hemi: 0.62, hemiCol: [0.78, 0.85, 1.0], ground: [0.22, 0.27, 0.25],
                     sun: 0.55, sunDir: [0.15, -1, 0.25], flood: true, fog: null, exposure: 1.08, contrast: 1.28, vignette: 2.2, shadows: 'flood', shA: 0.2,
                     crowdK: 0.8, grassK: 0.95, skyline: 'night' },
        clear:     { sky: ['#1f5fa8', '#69a6dc', '#cfe3f2'], clear: [0.45, 0.62, 0.8], hemi: 0.92, hemiCol: [1, 0.98, 0.93], ground: [0.38, 0.42, 0.32],
                     sun: 1.25, sunDir: [-0.5, -1, 0.42], flood: false, fog: null, exposure: 1.0, contrast: 1.18, vignette: 1.4, shadows: 'sun', shA: 0.42,
                     crowdK: 1.08, grassK: 1.0, skyline: 'day' },
        heat:      { sky: ['#2c6db8', '#8cbde6', '#f1ecdc'], clear: [0.55, 0.7, 0.82], hemi: 1.0, hemiCol: [1, 0.95, 0.84], ground: [0.45, 0.42, 0.3],
                     sun: 1.5, sunDir: [-0.3, -1, 0.2], flood: false, fog: { col: '#e9dfc6', d: 0.0022 }, exposure: 1.1, contrast: 1.22, vignette: 1.3, shadows: 'sun', shA: 0.5,
                     crowdK: 1.12, grassK: 1.03, skyline: 'day' },
        harmattan: { sky: ['#a77f52', '#cfa77a', '#e6cba6'], clear: [0.8, 0.66, 0.5], hemi: 0.88, hemiCol: [1, 0.88, 0.72], ground: [0.45, 0.38, 0.28],
                     sun: 0.7, sunDir: [-0.55, -0.8, 0.5], flood: false, fog: { col: '#cfac82', d: 0.0072 }, exposure: 1.02, contrast: 1.02, vignette: 1.6, shadows: 'sun', shA: 0.22,
                     crowdK: 0.98, grassK: 0.92, skyline: 'dust' },
        rain:      { sky: ['#30363e', '#4c545e', '#6e7781'], clear: [0.3, 0.33, 0.37], hemi: 0.78, hemiCol: [0.85, 0.9, 0.96], ground: [0.28, 0.32, 0.32],
                     sun: 0.3, sunDir: [0.2, -1, 0.3], flood: true, fog: { col: '#636b74', d: 0.0062 }, exposure: 0.98, contrast: 1.08, vignette: 1.9, shadows: 'flood', shA: 0.14,
                     crowdK: 0.84, grassK: 0.86, wet: true, rain: true, skyline: 'grey' },
        humid:     { sky: ['#5a82a8', '#a1bbd0', '#dde5e8'], clear: [0.62, 0.72, 0.8], hemi: 0.92, hemiCol: [1, 0.97, 0.92], ground: [0.38, 0.42, 0.34],
                     sun: 0.95, sunDir: [-0.4, -1, 0.35], flood: false, fog: { col: '#bccad0', d: 0.0042 }, exposure: 1.02, contrast: 1.1, vignette: 1.5, shadows: 'sun', shA: 0.32,
                     crowdK: 1.02, grassK: 0.97, skyline: 'day' }
    };
    const hex3 = (h) => { const c = hexToRgb(h); return new S.B.Color3(c[0] / 255, c[1] / 255, c[2] / 255); };

    // Spécification du stade à partir de sa capacité et de son nom (voir stadiumCapacityFor / stadiumNameFor).
    // Habillages de stade de la Boutique (STADIUM_DESIGNS) : ils se voient dans la vraie 3D, chez vous seulement.
    // hex : gradins ; roof / wall / band : teintes ; night : de nuit, sous les projecteurs ; party : feux d'artifice.
    const DRESS = {
        populaire:   { hex: '#f97316', roof: [1.0, 0.62, 0.36], wall: [1.05, 0.9, 0.78], band: '#f97316' },
        moderne:     { hex: '#475569', roof: [1, 1, 1], wall: [0.96, 1.0, 1.06], band: '#22d3ee', led: 1 },
        nocturne:    { night: 1, band: '#e2e8f0', led: 1 },
        or:          { night: 1, hex: '#c9952c', roof: [0.95, 0.72, 0.28], wall: [0.8, 0.62, 0.3], band: '#f5c542', led: 1 },
        continental: { night: 1, hex: '#0e7490', roof: [0.36, 0.68, 0.86], wall: [0.35, 0.62, 0.78], band: '#38bdf8', led: 1 },
        finale:      { night: 1, hex: '#7c3aed', roof: [0.6, 0.42, 0.95], wall: [0.55, 0.42, 0.85], band: '#facc15', led: 1, party: 1 }
    };
    const dress = () => DRESS[(S.condInfo && S.condInfo.design) || ''] || null;
    const dressTheme = w => { const d = dress(); return d && d.night && !S.condInfo.fixed && (THEMES[w] || THEMES.clear) && /^(clear|heat|harmattan|)$/.test(w || '') ? 'night' : w; };
    function stadiumSpec(info) {
        const cap = (info && info.capacity) || 15000;
        const name = String((info && info.name) || '');
        const look = (window.STADIUM_LOOK || {})[name];
        const track = look ? look.track : /Omnisports|Municipal|Régional/i.test(name);
        let h = 0; for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
        const fill = clamp((info && info.fill) || (0.55 + (h % 40) / 100), 0.25, 0.98);
        const seed = (look && look.seed) || h || 7;
        return stadiumPlan({ cap, track, fill, seed });
    }
    // Architecture : la taille vient de la capacité, la forme d'une empreinte fixe du club. Chaque
    // stade garde donc son allure d'une saison à l'autre, et grandit quand on l'agrandit.
    // st[côté] = { h0, h1, dep : profil des gradins ; up : anneau supérieur ; roof : avancée du toit
    //   (part de la profondeur, < 0 = toit court sur le haut des gradins) ; posts ; w : part de la longueur }
    // La tribune « near » est sous la caméra du match : jamais plus haute que l'ancienne grande cuvette.
    function stadiumPlan(sp) {
        const R = rng(sp.seed + 5), pick = n => Math.floor(R() * n), cap = sp.cap;
        const tier = sp.tier = cap < 19500 ? 'small' : cap < 32000 ? 'medium' : 'large';
        const v = pick(5), A = (h0, h1, dep, o) => Object.assign({ h0, h1, dep }, o);
        let st, corner = 'open', oval = false, arch = false;
        if (tier === 'small') {
            const g = 0.85 + 0.35 * clamp((cap - 6000) / 13000, 0, 1);
            const main = o => A(1.2, 8 * g, 11 * g, Object.assign({ roof: 0.15, posts: true }, o)), low = A(0.8, 4.5 * g, 7 * g);
            st = v === 0 ? { far: main(), near: low }
                : v === 1 ? { far: main(), near: low, west: low }
                : v === 2 ? { far: main({ w: 0.55 }), near: low, east: A(0.8, 3.4 * g, 5.5 * g), west: A(0.8, 3.4 * g, 5.5 * g) }
                : v === 3 ? { far: main({ roof: -0.35, posts: false }), near: A(0.8, 5.4 * g, 8.4 * g), east: low }
                : { far: main({ w: 0.75 }), near: low, east: main({ w: 0.7 }) };
        } else if (tier === 'medium') {
            const k = clamp((cap - 19500) / 12500, 0, 1), H = 9.5 + 5.5 * k, D = H * 1.42, h = H * 0.76, d = D * 0.8;
            oval = sp.track && v < 4;
            if (oval) st = { far: A(1.4, H, D, { roof: [0.1, -0.4, 0.1, -0.25][v] }), near: A(1.4, H, D), east: A(1.4, H, D), west: A(1.4, H, D) };
            else if (v === 0) { corner = 'miter'; st = { far: A(1.4, H, D, { roof: 0.1 }), near: A(1.4, H, D), east: A(1.4, h, d), west: A(1.4, h, d) }; }
            else if (v === 1) st = { far: A(1.4, H, D, { roof: 0.1 }), near: A(1.4, h, d), east: A(1.4, h, d, { roof: 0.1, posts: true, w: 0.86 }), west: A(1.4, h, d, { roof: 0.1, posts: true, w: 0.86 }) };
            else if (v === 2) { corner = 'round'; st = { far: A(1.4, H, D, { roof: -0.35 }), near: A(1.4, H, D), west: A(1.4, H, D) }; }
            else if (v === 3) st = { far: A(1.4, 9, 13, { up: [12, 12 + H * 0.85, 13], roof: 0.3 }), near: A(1.4, h, d), east: A(1.4, h * 0.8, d * 0.8), west: A(1.4, h * 0.8, d * 0.8) };
            else { corner = 'round'; st = { far: A(1.4, H, D, { roof: 0.1 }), near: A(1.4, H, D), east: A(1.4, H, D), west: A(1.4, H, D) }; }
        } else {
            const k = clamp((cap - 32000) / 28000, 0, 1), U = [14, 24 + 6 * k, 15 + 5 * k], two = r => A(1.4, 11, 16, { up: U, roof: r }), H = 17 + 3 * k, D = H * 1.55;
            oval = sp.track;
            if (oval) st = v < 2 ? { far: two(0.55), near: two(0.55), east: two(0.55), west: two(0.55) }
                : v < 4 ? { far: two(0.4), near: two(), east: two(), west: two() }
                : { far: A(1.4, H, D, { roof: -0.4 }), near: A(1.4, H, D), east: A(1.4, H, D), west: A(1.4, H, D) };
            else if (v === 0) { corner = 'miter'; st = { far: two(0.55), near: two(0.55), east: two(0.55), west: two(0.55) }; }
            else if (v === 1) { corner = 'round'; st = { far: A(1.4, H, D, { roof: -0.3 }), near: A(1.4, H, D), east: A(1.4, H, D), west: A(1.4, H, D) }; }
            else if (v === 2) { corner = 'round'; st = { far: two(0.5), near: two(0.5), east: two(), west: two() }; }
            else if (v === 3) { arch = true; st = { far: two(0.6), near: two(0.5), east: A(1.4, 14, 21, { roof: 0.1 }), west: A(1.4, 14, 21, { roof: 0.1 }) }; }
            else { corner = 'round'; st = { far: two(0.2), near: two(), east: two(), west: two() }; }
        }
        const full = s => (s.up ? s.dep + s.up[2] : s.dep);
        sp.st = st; sp.corner = corner; sp.oval = oval; sp.arch = arch;
        sp.depMax = Math.max(...Object.values(st).map(full)); sp.depFar = full(st.far);
        sp.wall = pick(5); sp.facade = pick(3); sp.roofCol = pick(5); sp.mast = pick(3); sp.band = pick(2);
        return sp;
    }

    // ---- Collecte des objets du décor (supprimés au match suivant) ---------
    function track(o) { (S.decorObjs || (S.decorObjs = [])).push(o); return o; }
    function clearDecor() {
        (S.decorObjs || []).forEach(o => { try { o.dispose(false, true); } catch (e) { try { o.dispose(); } catch (e2) {} } });
        S.decorObjs = [];
        S.decor = { nets: S.decor && S.decor.nets };
    }
    function dmesh(name, g, mat, live) { const m = toMesh(name, g, mat, live); if (m) track(m); return m; }
    function dflat(name, r, g, b, a) { return track(flatMat(name, r, g, b, a)); }
    function dtex(name, w, h, mip) { return track(new S.B.DynamicTexture(name, { width: w, height: h }, S.scene, mip !== false)); }
    // Matériau éclairé (reçoit hémisphère + soleil) : sols, toits, façades — le relief se lit.
    function litMat(name, tex, col, spec) {
        const B = S.B, m = track(new B.StandardMaterial(name, S.scene));
        if (tex) m.diffuseTexture = tex;
        m.diffuseColor = col ? new B.Color3(col[0], col[1], col[2]) : new B.Color3(1, 1, 1);
        m.specularColor = new B.Color3(spec || 0, spec || 0, spec || 0);
        m.backFaceCulling = false;
        return m;
    }

    // ---- Pelouse --------------------------------------------------------
    function paintPitch(spec, cond) {
        const B = S.B, th = S.theme, PXM = S.lowEnd ? 8 : 11;
        const cw = Math.round(FIELD_W * PXM), ch = Math.round(FIELD_H * PXM);
        const tex = dtex('pitchTex', cw, ch, true);
        const c = tex.getContext(), R = rng(spec.seed + 11);
        const X = (m) => (m + FIELD_W / 2) * PXM, Y = (m) => (m + FIELD_H / 2) * PXM;
        const st = (cond && cond.pitch && cond.pitch.id) || 'correct';
        const wear = { perfect: 0, correct: 0.18, worn: 0.5, heavy: 0.72, bumpy: 0.55 }[st] || 0.18;
        const base = st === 'heavy' ? [46, 112, 50] : st === 'bumpy' ? [62, 128, 58] : st === 'worn' ? [58, 132, 60] : [50, 140, 62];
        const rgb = (k, a) => `rgba(${Math.round(base[0] * k)},${Math.round(base[1] * k)},${Math.round(base[2] * k)},${a == null ? 1 : a})`;
        c.fillStyle = rgb(0.86); c.fillRect(0, 0, cw, ch);                                   // pourtour
        c.fillStyle = rgb(1); c.fillRect(X(-PITCH_W / 2 - 1.5), Y(-PITCH_H / 2 - 1.5), (PITCH_W + 3) * PXM, (PITCH_H + 3) * PXM);
        // tonte : bandes dans la longueur ; sur une pelouse impeccable, damier croisé (comme en Europe)
        const nb = 18, sw = (PITCH_W + 3) / nb;
        for (let i = 0; i < nb; i++) {
            c.fillStyle = i % 2 ? rgb(1.1) : rgb(0.95);
            c.fillRect(X(-PITCH_W / 2 - 1.5 + i * sw), Y(-PITCH_H / 2 - 1.5), sw * PXM + 1, (PITCH_H + 3) * PXM);
        }
        if (st === 'perfect') {
            const nc = 10, sh = (PITCH_H + 3) / nc;
            for (let j = 0; j < nc; j++) if (j % 2) { c.fillStyle = 'rgba(255,255,255,0.045)'; c.fillRect(X(-PITCH_W / 2 - 1.5), Y(-PITCH_H / 2 - 1.5 + j * sh), (PITCH_W + 3) * PXM, sh * PXM); }
        }
        // grandes taches de couleur (l'herbe n'est jamais uniforme)
        const blot = document.createElement('canvas'); blot.width = 48; blot.height = 32;
        const bc = blot.getContext('2d'), bi = bc.createImageData(48, 32);
        for (let i = 0; i < bi.data.length; i += 4) { const v = 110 + R() * 70; bi.data[i] = v * 0.8; bi.data[i + 1] = v; bi.data[i + 2] = v * 0.6; bi.data[i + 3] = 255; }
        bc.putImageData(bi, 0, 0);
        c.save(); c.globalAlpha = 0.22; c.globalCompositeOperation = 'overlay'; c.imageSmoothingEnabled = true; c.drawImage(blot, 0, 0, cw, ch); c.restore();
        // usure : surfaces de but, point de penalty, rond central, couloirs des arbitres assistants
        const dirt = st === 'heavy' ? [86, 66, 42] : [128, 104, 70];
        const patch = (mx, my, rx, ry, a) => {
            if (a <= 0.01) return;
            c.save(); c.translate(X(mx), Y(my)); c.scale(1, ry / rx);
            const gr = c.createRadialGradient(0, 0, 0, 0, 0, rx * PXM);
            gr.addColorStop(0, `rgba(${dirt[0]},${dirt[1]},${dirt[2]},${a})`); gr.addColorStop(0.55, `rgba(${dirt[0]},${dirt[1]},${dirt[2]},${a * 0.55})`);
            gr.addColorStop(1, `rgba(${dirt[0]},${dirt[1]},${dirt[2]},0)`);
            c.fillStyle = gr; c.beginPath(); c.arc(0, 0, rx * PXM, 0, Math.PI * 2); c.fill(); c.restore();
        };
        [-1, 1].forEach(s => {
            const gx = s * PITCH_W / 2;
            patch(gx - s * 3, 0, 5.5, 4.2, wear * 0.95);            // petite surface
            patch(gx - s * 0.9, 0, 2.2, 3.6, wear * 0.9);           // ligne de but, devant le gardien
            patch(gx - s * 11, 0, 1.6, 1.6, wear * 0.7);            // point de penalty
            patch(gx - s * 17, 0, 8, 10, wear * 0.25);
            patch(s * PITCH_W / 4, s * (PITCH_H / 2 - 0.8), 24, 1.6, wear * 0.45);   // couloir de l'arbitre assistant
        });
        patch(0, 0, 6, 6, wear * 0.55);
        if (wear > 0.4) for (let k = 0; k < 26; k++) patch((R() - 0.5) * PITCH_W, (R() - 0.5) * PITCH_H, 1 + R() * 3.5, 1 + R() * 2.5, wear * (0.2 + R() * 0.35));
        // grain fin
        const im = c.getImageData(0, 0, cw, ch), d = im.data;
        for (let i = 0; i < d.length; i += 4) { const n = (R() - 0.5) * 16; d[i] += n * 0.8; d[i + 1] += n; d[i + 2] += n * 0.6; }
        c.putImageData(im, 0, 0);
        // lignes (un rien adoucies)
        c.strokeStyle = 'rgba(255,255,255,0.9)'; c.fillStyle = 'rgba(255,255,255,0.92)';
        c.lineWidth = Math.max(2, 0.14 * PXM); c.shadowColor = 'rgba(255,255,255,0.35)'; c.shadowBlur = 1.5;
        const line = (x1, y1, x2, y2) => { c.beginPath(); c.moveTo(X(x1), Y(y1)); c.lineTo(X(x2), Y(y2)); c.stroke(); };
        const rect = (x, y, w, h) => c.strokeRect(X(x), Y(y), w * PXM, h * PXM);
        const circ = (x, y, r, a0, a1) => { c.beginPath(); c.arc(X(x), Y(y), r * PXM, a0 || 0, a1 == null ? Math.PI * 2 : a1); c.stroke(); };
        const dot = (x, y) => { c.beginPath(); c.arc(X(x), Y(y), 0.3 * PXM, 0, Math.PI * 2); c.fill(); };
        rect(-PITCH_W / 2, -PITCH_H / 2, PITCH_W, PITCH_H);
        line(0, -PITCH_H / 2, 0, PITCH_H / 2);
        circ(0, 0, 9.15); dot(0, 0);
        [-1, 1].forEach(s => {
            const gx = s * PITCH_W / 2;
            rect(s > 0 ? gx - 16.5 : gx, -20.16, 16.5, 40.32);
            rect(s > 0 ? gx - 5.5 : gx, -9.16, 5.5, 18.32);
            dot(gx - s * 11, 0);
            const a = Math.acos(5.5 / 9.15);
            if (s > 0) circ(gx - 11, 0, 9.15, Math.PI - a, Math.PI + a); else circ(gx + 11, 0, 9.15, -a, a);
            [-1, 1].forEach(t => {
                c.beginPath();
                const a0 = s > 0 ? (t > 0 ? Math.PI : Math.PI / 2) : (t > 0 ? Math.PI * 1.5 : 0);
                c.arc(X(gx), Y(t * PITCH_H / 2), 1 * PXM, a0, a0 + Math.PI / 2); c.stroke();
            });
        });
        c.shadowBlur = 0;
        tex.anisotropicFilteringLevel = 8; tex.update();
        const m = litMat('pitchMat', tex, [th.grassK, th.grassK, th.grassK], th.wet ? 0.22 : 0.03);
        if (th.wet) m.specularPower = 24;
        m.emissiveColor = new B.Color3(0.1, 0.1, 0.1);
        const ground = track(B.CreateGround('pitch', { width: FIELD_W, height: FIELD_H }, S.scene));
        ground.material = m; ground.isPickable = false; ground.freezeWorldMatrix();
    }

    // ---- Piste d'athlétisme (stades omnisports) ---------------------------
    // Géométrie d'une vraie piste de 400 m : lignes droites de 84,39 m, virages de 36,5 m de rayon,
    // 8 couloirs de 1,22 m. Le terrain (105 x 68) tient dans l'anneau intérieur.
    const TRK = { half: 42.195, r0: 36.5, w: 9.76 };
    function ovalPt(u, r) {                                   // u ∈ [0,1) le long de la piste
        const L1 = TRK.half * 2, A = Math.PI * r, P = 2 * L1 + 2 * A;
        let s = u * P;
        if (s < L1) return [-TRK.half + s, r];
        s -= L1; if (s < A) { const a = Math.PI / 2 - s / r; return [TRK.half + Math.cos(a) * r, Math.sin(a) * r]; }
        s -= A; if (s < L1) return [TRK.half - s, -r];
        s -= L1; { const a = -Math.PI / 2 - s / r; return [-TRK.half + Math.cos(a) * r, Math.sin(a) * r]; }
    }
    function buildTrack() {
        const B = S.B, N = 120;
        const tex = dtex('trackTex', 256, 64, true), c = tex.getContext();
        c.fillStyle = '#a8432e'; c.fillRect(0, 0, 256, 64);
        for (let i = 0; i < 1400; i++) { c.fillStyle = `rgba(${60 + Math.random() * 40},20,10,0.18)`; c.fillRect(Math.random() * 256, Math.random() * 64, 1.5, 1.5); }
        c.fillStyle = 'rgba(255,255,255,0.85)';
        for (let k = 0; k <= 8; k++) c.fillRect(0, Math.round(k * 63 / 8), 256, 1.4);
        tex.wrapU = B.Texture.WRAP_ADDRESSMODE; tex.update();
        const g = geo();
        for (let i = 0; i < N; i++) {
            const u0 = i / N, u1 = (i + 1) / N;
            const a0 = ovalPt(u0, TRK.r0), a1 = ovalPt(u1, TRK.r0), b0 = ovalPt(u0, TRK.r0 + TRK.w), b1 = ovalPt(u1, TRK.r0 + TRK.w);
            gQuad(g, [a0[0], 0.012, a0[1]], [a1[0], 0.012, a1[1]], [b1[0], 0.012, b1[1]], [b0[0], 0.012, b0[1]],
                [u0 * 40, 0], [u1 * 40, 0], [u1 * 40, 1], [u0 * 40, 1]);
        }
        dmesh('track', g, litMat('trackMat', tex, [0.95, 0.95, 0.95], S.theme.wet ? 0.18 : 0.02));
        // pelouse de l'anneau intérieur (les « D » derrière les buts)
        const gi = geo();
        for (let i = 0; i < N; i++) {
            const a0 = ovalPt(i / N, TRK.r0 + 0.05), a1 = ovalPt((i + 1) / N, TRK.r0 + 0.05);
            gTri(gi, [0, -0.012, 0], [a0[0], -0.012, a0[1]], [a1[0], -0.012, a1[1]], Z2, Z2, Z2);
        }
        dmesh('infield', gi, litMat('infieldMat', null, [0.17 * S.theme.grassK, 0.42 * S.theme.grassK, 0.19 * S.theme.grassK]));
    }

    // ---- Tribunes ---------------------------------------------------------
    // Texture de public : rangées de sièges aux couleurs du club, supporters, places vides
    // selon le remplissage. Deux variantes, répétées en tuiles.
    // Public : chaque spectateur est une vraie silhouette (épaules, cou, tête ombrée, cheveux),
    // habillé surtout aux couleurs du club ou en tons neutres (avant : des confettis de couleurs
    // vives). Debout, assis, bras levés, écharpes, casquettes ; un bloc d'ultras debout derrière
    // sa banderole. Les rangs sont peints du fond vers l'avant : ceux de devant masquent le bas
    // des corps derrière eux, comme dans une vraie tribune.
    // Teints du public selon le pays du club qui reçoit (Caire, Casablanca… : surtout clairs et mats)
    const CROWD_DARK = ['#3b2416', '#4a2d1c', '#55331f', '#5f3a25', '#6d4530', '#7a4e33', '#8a5a3b', '#a2704a'];
    const CROWD_MID = ['#6d4530', '#7a4e33', '#8a5a3b', '#9a6842', '#a2704a', '#b07c55', '#5f3a25', '#b8875f'];
    const CROWD_LIGHT = ['#e3b896', '#d6a982', '#c99a72', '#e8c2a0', '#bf8d63', '#d9b08a', '#b07c55', '#8a5a3b'];
    function crowdSkins(band) { return band === 2 ? CROWD_LIGHT : band === 1 ? CROWD_MID : CROWD_DARK; }
    function crowdTexture(seed, W, H, homeHex, fill) {
        const tex = dtex('crowd' + seed, W, H, true);
        const c = tex.getContext(), R = rng(seed), rows = 16, rh = H / rows, seats = 40, sw = W / seats;
        const team = homeHex || '#1e3a8a', tc = hexToRgb(team);
        const mix = (rgb, to, t) => '#' + rgb.map((v, i) => Math.max(0, Math.min(255, Math.round(v + (to[i] - v) * t))).toString(16).padStart(2, '0')).join('');
        const shade = (hex, t) => mix(hexToRgb(hex), t > 0 ? [255, 255, 255] : [0, 0, 0], Math.abs(t));
        const team2 = mix(tc, [0, 0, 0], 0.35), teamL = mix(tc, [255, 255, 255], 0.25);
        // garde-robe pondérée : maillot du club, puis neutres (blanc, noir, gris, jean…)
        const WARD = [[team, 40], [team2, 7], [teamL, 5], ['#eef2f6', 13], ['#1c2230', 9], ['#10141c', 6], ['#3a4250', 5],
            ['#6b7280', 4], ['#9aa3af', 3], ['#2c4a6e', 4], ['#6b3f22', 2], ['#a87a2a', 2]];
        const wTot = WARD.reduce((s, w) => s + w[1], 0);
        const outfit = () => { let r = R() * wTot; for (const w of WARD) { r -= w[1]; if (r <= 0) return w[0]; } return team; };
        const SKIN = crowdSkins(clubBand(S.teams && S.teams.home));
        const HAIR = ['#0e0a08', '#15100c', '#1d1610', '#0e0a08'];
        const seatCol = mix(tc, [20, 24, 30], 0.28), seatHi = mix(tc, [255, 255, 255], 0.12);
        // fond : gradins en béton
        c.fillStyle = '#272c35'; c.fillRect(0, 0, W, H);
        // bloc d'ultras (≈ 10 sièges), seulement si la tribune est bien remplie
        const ultra = fill > 0.45 ? { s0: 4 + Math.floor(R() * (seats - 16)), n: 9 + Math.floor(R() * 4) } : null;
        const inUltra = (s) => ultra && s >= ultra.s0 && s < ultra.s0 + ultra.n;
        const rr = (x, y, w, h, r) => { c.beginPath(); c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r); c.lineTo(x + w, y + h); c.lineTo(x, y + h); c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath(); };

        const person = (cx, base, o) => {
            const u = sw / 25.6;                                    // échelle (texture basse définition : 0,5)
            const bw = sw * o.build, top = base - rh * (o.stand ? 0.95 : 0.7);
            const hr = sw * 0.215, hy = top - hr * 0.9;
            // bras levés (derrière la tête)
            if (o.arms) {
                c.fillStyle = shade(o.shirt, -0.12);
                [-1, 1].forEach(sd => { c.save(); c.translate(cx + sd * bw * 0.4, top + 2 * u); c.rotate(sd * (0.18 + o.spread)); rr(-2 * u, -rh * 0.52, 4 * u, rh * 0.52, 2 * u); c.fill();
                    c.fillStyle = o.skin; c.beginPath(); c.arc(0, -rh * 0.54, 2.3 * u, 0, Math.PI * 2); c.fill(); c.fillStyle = shade(o.shirt, -0.12); c.restore(); });
            }
            // écharpe tendue au-dessus de la tête
            if (o.scarf) {
                const y = hy - hr - rh * 0.22;
                c.fillStyle = team; c.fillRect(cx - sw * 0.7, y, sw * 1.4, 6 * u);
                c.fillStyle = '#eef2f6'; for (let k = 0; k < 3; k++) c.fillRect(cx - sw * 0.7 + (k * 2 + 1) * sw * 0.2, y, sw * 0.2, 6 * u);
            }
            // torse : épaules arrondies, dégradé haut clair -> bas sombre
            const g = c.createLinearGradient(0, top, 0, base);
            g.addColorStop(0, shade(o.shirt, 0.1)); g.addColorStop(1, shade(o.shirt, -0.35));
            c.fillStyle = g; rr(cx - bw / 2, top, bw, base - top, bw * 0.32); c.fill();
            if (o.stripe) { c.fillStyle = 'rgba(255,255,255,0.55)'; c.fillRect(cx - bw * 0.08, top + 1, bw * 0.16, base - top); }
            // cou + tête ombrée
            c.fillStyle = shade(o.skin, -0.25); c.fillRect(cx - hr * 0.42, hy + hr * 0.6, hr * 0.84, top - hy - hr * 0.4);
            const hg = c.createRadialGradient(cx - hr * 0.3, hy - hr * 0.3, hr * 0.1, cx, hy, hr * 1.1);
            hg.addColorStop(0, shade(o.skin, 0.18)); hg.addColorStop(1, shade(o.skin, -0.3));
            c.fillStyle = hg; c.beginPath(); c.ellipse(cx, hy, hr * 0.9, hr, 0, 0, Math.PI * 2); c.fill();
            if (o.cap) {
                c.fillStyle = o.cap; c.beginPath(); c.ellipse(cx, hy - hr * 0.35, hr * 0.98, hr * 0.7, 0, Math.PI, 0); c.fill();
                c.fillRect(cx - hr * 0.2, hy - hr * 0.45, hr * 1.3, hr * 0.28);
            } else if (o.hair) {
                c.fillStyle = o.hair; c.beginPath(); c.ellipse(cx, hy - hr * 0.25, hr * 0.92, hr * 0.8, 0, Math.PI * 1.02, Math.PI * 1.98); c.fill();
            }
        };

        // du dernier rang (haut de la texture) vers le premier (bas)
        for (let r = rows - 1; r >= 0; r--) {
            const y0 = H - (r + 1) * rh;
            c.fillStyle = '#323844'; c.fillRect(0, y0 + rh * 0.86, W, rh * 0.14);                       // nez de marche
            c.fillStyle = 'rgba(0,0,0,0.4)'; c.fillRect(0, y0 + rh * 0.8, W, rh * 0.06);
            for (let s = 0; s < seats; s++) {
                const x0 = s * sw;
                if (s % 20 === 10) { c.fillStyle = '#161a21'; c.fillRect(x0, y0, sw, rh); continue; }      // allée
                // siège (visible quand il est vide, ou entre deux spectateurs)
                c.fillStyle = seatCol; c.fillRect(x0 + sw * 0.1, y0 + rh * 0.5, sw * 0.8, rh * 0.32);
                c.fillStyle = seatHi; c.fillRect(x0 + sw * 0.1, y0 + rh * 0.5, sw * 0.8, rh * 0.06);
                const U = inUltra(s);
                if (!(U || R() < fill)) continue;
                const shirt = U ? (R() < 0.82 ? team : R() < 0.5 ? '#eef2f6' : team2) : outfit();
                const stand = U || R() < 0.14;
                person(x0 + sw / 2 + (R() - 0.5) * sw * 0.18, y0 + rh * 0.97, {
                    shirt, stand, build: 0.84 + R() * 0.16,
                    skin: SKIN[(R() * SKIN.length) | 0],
                    hair: R() < 0.06 ? '#7a7a80' : HAIR[(R() * HAIR.length) | 0],
                    cap: R() < 0.08 ? (R() < 0.6 ? team : '#eef2f6') : null,
                    arms: stand && R() < (U ? 0.6 : 0.3), spread: R() * 0.25,
                    scarf: R() < (U ? 0.12 : 0.03),
                    stripe: shirt === team && R() < 0.12
                });
            }
        }
        // banderole des ultras, tendue au premier rang
        if (ultra) {
            const bx = ultra.s0 * sw, bw = ultra.n * sw, by = H - rh * 1.15, bh = rh * 0.9;
            c.fillStyle = team; c.fillRect(bx, by, bw, bh);
            c.fillStyle = '#eef2f6'; c.fillRect(bx, by + bh * 0.38, bw, bh * 0.24);
            c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(bx, by + bh - 2, bw, 2);
        }
        // grain : rien n'est parfaitement uni dans une foule
        const im = c.getImageData(0, 0, W, H), d = im.data;
        for (let i = 0; i < d.length; i += 4) { const n = (R() - 0.5) * 14; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
        c.putImageData(im, 0, 0);
        tex.wrapU = tex.wrapV = S.B.Texture.WRAP_ADDRESSMODE;
        tex.anisotropicFilteringLevel = 4; tex.update();
        return tex;
    }

    // Une tribune le long d'un côté. Le bord avant va de a à b (au sol, sens horaire vu du
    // dessus), n = normale sortante. Les extrémités sont coupées à 45° (mitre) pour que deux
    // tribunes voisines se rejoignent en cuvette.
    function standSide(G, a, b, n, opt) {
        const { h0, h1, dep, miterA, miterB } = opt;
        const tA = [b[0] - a[0], b[1] - a[1]], L = Math.hypot(tA[0], tA[1]), t = [tA[0] / L, tA[1] / L];
        const ex = (p, along, out, y) => [p[0] + t[0] * along + n[0] * out, y, p[1] + t[1] * along + n[1] * out];
        const fa = ex(a, 0, 0, h0), fb = ex(b, 0, 0, h0);
        const ba = ex(a, miterA ? -dep : 0, dep, h1), bb = ex(b, miterB ? dep : 0, dep, h1);
        const slope = Math.hypot(dep, h1 - h0), UC = 20, VC = 12.8;
        const u0 = miterA ? -dep / UC : 0, u1 = L / UC + (miterB ? dep / UC : 0);
        gQuad(G.crowd, fa, fb, bb, ba, [0, 0], [L / UC, 0], [u1, slope / VC], [u0, slope / VC]);
        gQuad(G.facade, ex(a, 0, 0, 0), ex(b, 0, 0, 0), fb, fa);                                   // muret avant
        { const BL = Math.hypot(bb[0] - ba[0], bb[2] - ba[2]) / 6, BH = h1 / 6;
          gQuad(G.back, ex(a, miterA ? -dep : 0, dep, 0), ex(b, miterB ? dep : 0, dep, 0), bb, ba, [0, 0], [BL, 0], [BL, BH], [0, BH]); } // mur arrière (façade)
        if (opt.ends) {                                                                             // pignons des tribunes séparées
            gQuad(G.facade, ex(a, 0, 0, 0), ex(a, 0, dep, 0), ba, fa); gQuad(G.facade, ex(b, 0, 0, 0), ex(b, 0, dep, 0), bb, fb);
        }
        return { ba, bb, fa, fb, t, L };
    }
    function roofOver(G, s, opt) {
        // toit : du haut du mur arrière, en porte-à-faux jusqu'au-dessus du premier rang
        const { h1, dep, over } = opt, n = opt.n;
        const up = 3.2, fr = -dep * over;          // < 0 : le toit avance au-dessus des gradins, vers le terrain
        const ra = [s.ba[0], h1 + up, s.ba[2]], rb = [s.bb[0], h1 + up, s.bb[2]];
        const fa = [s.fa[0] + n[0] * fr, h1 + up - 1.2, s.fa[2] + n[1] * fr], fb = [s.fb[0] + n[0] * fr, h1 + up - 1.2, s.fb[2] + n[1] * fr];
        { const RL = Math.hypot(rb[0] - ra[0], rb[2] - ra[2]) / 12, RD = Math.hypot(fa[0] - ra[0], fa[2] - ra[2]) / 12;
          gQuad(G.roof, ra, rb, fb, fa, [0, 0], [RL, 0], [RL, RD], [0, RD]); }
        gQuad(G.fascia, fa, fb, [fb[0], fb[1] - 1.1, fb[2]], [fa[0], fa[1] - 1.1, fa[2]]);       // bandeau avant du toit
        gQuad(G.back, [s.ba[0], h1, s.ba[2]], [s.bb[0], h1, s.bb[2]], rb, ra);                     // fermeture arrière
        // poteaux de soutien du porte-à-faux (tous les ~18 m) pour les petites tribunes
        if (opt.posts) {
            const k = Math.max(1, Math.round(s.L / 18));
            for (let i = 0; i <= k; i++) {
                const f = i / k, px = s.fa[0] + (s.fb[0] - s.fa[0]) * f + n[0] * fr, pz = s.fa[2] + (s.fb[2] - s.fa[2]) * f + n[1] * fr;
                gTube(G.posts, [px, 0, pz], [px, h1 + up - 1.4, pz], 0.12, 6);
            }
        }
        return { fa, fb };
    }

    // Courbe de gradins (angles arrondis, virages d'un stade ovale) : autour de (cx, cz), de l'angle
    // a0 à a1, entre les rayons r0 et r1. crowdU : départ de la texture du public.
    function standArc(G, cx, cz, a0, a1, r0, r1, h0, h1, seg, crowdU) {
        const P = (a, r, y) => [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r], v = Math.hypot(r1 - r0, h1 - h0) / 12.8;
        for (let i = 0; i < seg; i++) {
            const a = a0 + (a1 - a0) * i / seg, b = a0 + (a1 - a0) * (i + 1) / seg;
            const uf = Math.abs(a1 - a0) * r0 / 20, ub = Math.abs(a1 - a0) * r1 / 20, mid = (crowdU || 0) + uf / 2;
            const uv = (w, f) => mid + w * (f - 0.5);
            gQuad(G.crowd, P(a, r0, h0), P(b, r0, h0), P(b, r1, h1), P(a, r1, h1), [uv(uf, i / seg), 0], [uv(uf, (i + 1) / seg), 0], [uv(ub, (i + 1) / seg), v], [uv(ub, i / seg), v]);
            if (r0 > 0.1) gQuad(h0 > 10 ? G.fascia : G.facade, P(a, r0, h0 > 10 ? h0 - 3 : 0), P(b, r0, h0 > 10 ? h0 - 3 : 0), P(b, r0, h0), P(a, r0, h0));
            const L = Math.abs(a1 - a0) * r1 / 6;
            gQuad(G.back, P(a, r1, 0), P(b, r1, 0), P(b, r1, h1), P(a, r1, h1), [L * i / seg, 0], [L * (i + 1) / seg, 0], [L * (i + 1) / seg, h1 / 6], [L * i / seg, h1 / 6]);
        }
    }
    function roofArc(G, cx, cz, a0, a1, rBack, rFront, h1, seg) {
        const P = (a, r, y) => [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r];
        for (let i = 0; i < seg; i++) {
            const a = a0 + (a1 - a0) * i / seg, b = a0 + (a1 - a0) * (i + 1) / seg, L = Math.abs(a1 - a0) * rBack / 12;
            gQuad(G.roof, P(a, rBack, h1 + 3.2), P(b, rBack, h1 + 3.2), P(b, rFront, h1 + 2), P(a, rFront, h1 + 2), [L * i / seg, 0], [L * (i + 1) / seg, 0], [L * (i + 1) / seg, (rBack - rFront) / 12], [L * i / seg, (rBack - rFront) / 12]);
            gQuad(G.fascia, P(a, rFront, h1 + 2), P(b, rFront, h1 + 2), P(b, rFront, h1 + 0.9), P(a, rFront, h1 + 0.9));
            gQuad(G.back, P(a, rBack, h1), P(b, rBack, h1), P(b, rBack, h1 + 3.2), P(a, rBack, h1 + 3.2));
        }
    }

    // Halo additif (projecteurs), toujours tourné vers la caméra.
    let haloMatCache = null;
    function halo(x, y, z, size, k) {
        if (!haloMatCache || haloMatCache.isDisposed) {
            const B = S.B, t = dtex('haloTex', 128, 128, true), c = t.getContext();
            const gr = c.createRadialGradient(64, 64, 0, 64, 64, 64);
            gr.addColorStop(0, 'rgba(255,250,235,1)'); gr.addColorStop(0.18, 'rgba(255,240,210,0.55)'); gr.addColorStop(0.5, 'rgba(255,230,190,0.12)'); gr.addColorStop(1, 'rgba(255,230,190,0)');
            c.fillStyle = gr; c.fillRect(0, 0, 128, 128); t.hasAlpha = true; t.update();
            const m = texMat('haloMat', t, 1, true); track(m);
            m.alphaMode = 1; m.disableDepthWrite = true; m.fogEnabled = false;
            haloMatCache = m;
        }
        const g = geo(), s = size / 2;
        gQuad(g, [-s, -s, 0], [s, -s, 0], [s, s, 0], [-s, s, 0], [0, 1], [1, 1], [1, 0], [0, 0]);
        const m = dmesh('halo', g, haloMatCache, true);
        if (m) { m.position.set(x, y, z); m.billboardMode = 7; m.alphaIndex = 20; m.visibility = k == null ? 1 : k; }
        return m;
    }

    // Ciel : dôme dégradé + silhouette de ville (immeubles, palmiers, baobabs) à l'horizon.
    function buildSky() {
        const B = S.B, th = S.theme;
        const starry = th.flood && !th.rain;
        const SW = starry ? 512 : 8, t = dtex('skyTex', SW, 256, false), c = t.getContext();
        const gr = c.createLinearGradient(0, 0, 0, 256);
        gr.addColorStop(0, th.sky[0]); gr.addColorStop(0.42, th.sky[1]); gr.addColorStop(0.5, th.sky[2]); gr.addColorStop(1, th.sky[2]);
        c.fillStyle = gr; c.fillRect(0, 0, SW, 256);
        // étoiles peintes dans le ciel (un dôme transparent à part s'affichait noir et masquait tout)
        if (starry) { const R = rng(99); for (let i = 0; i < 260; i++) { c.fillStyle = 'rgba(255,255,255,' + (0.25 + R() * 0.6).toFixed(2) + ')'; c.fillRect(R() * SW, R() * 100, 1.2, 1.2); } }
        t.update();
        const dome = track(B.CreateSphere('sky', { diameter: 760, segments: 16, sideOrientation: 1 }, S.scene));
        const m = texMat('skyMat', t, 1); track(m); m.fogEnabled = false;
        dome.material = m; dome.isPickable = false;          // (pas d'infiniteDistance : le dôme passait DEVANT la scène)
        // horizon
        const W = 2048, H = 160, sk = dtex('skylineTex', W, H, true), k = sk.getContext(), R = rng(S.spec.seed + 3);
        k.clearRect(0, 0, W, H);
        const mode = th.skyline;
        const body = mode === 'night' ? '#05070c' : mode === 'dust' ? 'rgba(120,92,62,0.85)' : mode === 'grey' ? 'rgba(62,68,76,0.9)' : 'rgba(70,92,96,0.85)';
        let x = 0;
        while (x < W) {
            const r = R();
            if (r < 0.55) {                                    // immeuble
                const w = 18 + R() * 60, hh = 30 + R() * 95;
                k.fillStyle = body; k.fillRect(x, H - hh, w, hh);
                if (mode === 'night') for (let yy = H - hh + 6; yy < H - 6; yy += 9) for (let xx = x + 4; xx < x + w - 4; xx += 7) if (R() < 0.35) { k.fillStyle = R() < 0.8 ? 'rgba(255,214,140,0.9)' : 'rgba(170,210,255,0.8)'; k.fillRect(xx, yy, 3, 4); }
                x += w + R() * 10;
            } else if (r < 0.85) {                             // palmier
                const hh = 40 + R() * 50, cx = x + 10;
                k.strokeStyle = body; k.lineWidth = 3; k.beginPath(); k.moveTo(cx, H); k.quadraticCurveTo(cx + 6, H - hh / 2, cx + 2, H - hh); k.stroke();
                k.fillStyle = body;
                for (let f = 0; f < 7; f++) { const a = -Math.PI / 2 + (f - 3) * 0.48; k.beginPath(); k.ellipse(cx + 2 + Math.cos(a) * 12, H - hh + Math.sin(a) * 6 + 4, 14, 3, a, 0, Math.PI * 2); k.fill(); }
                x += 26 + R() * 30;
            } else {                                           // baobab
                const hh = 34 + R() * 22, cx = x + 22;
                k.fillStyle = body; k.fillRect(cx - 6, H - hh, 12, hh);
                k.beginPath(); k.ellipse(cx, H - hh, 26, 11, 0, 0, Math.PI * 2); k.fill();
                x += 50 + R() * 40;
            }
        }
        sk.hasAlpha = true; sk.wrapU = B.Texture.WRAP_ADDRESSMODE; sk.update();
        const g = geo(), RAD = 300, HT = 36, SEG = 40;
        for (let i = 0; i < SEG; i++) {
            const a0 = i / SEG * Math.PI * 2, a1 = (i + 1) / SEG * Math.PI * 2;
            const p0 = [Math.cos(a0) * RAD, Math.sin(a0) * RAD], p1 = [Math.cos(a1) * RAD, Math.sin(a1) * RAD];
            gQuad(g, [p0[0], -2, p0[1]], [p1[0], -2, p1[1]], [p1[0], HT, p1[1]], [p0[0], HT, p0[1]], [i / SEG * 4, 0], [(i + 1) / SEG * 4, 0], [(i + 1) / SEG * 4, 1], [i / SEG * 4, 1]);
        }
        const skm = texMat('skylineMat', sk, mode === 'night' ? 1 : 0.95, true); track(skm); skm.fogEnabled = false;
        dmesh('skyline', g, skm);
    }

    // Panneaux LED autour du terrain (marques fictives), qui défilent.
    function boardTexture() {
        const W = S.lowEnd ? 2048 : 4096, H = W / 32, tex = dtex('boards', W, H, true), c = tex.getContext();
        const ads = ['AECM 26', 'KILI AIR', 'SAHEL BANK', 'NIL TELECOM', 'BAOBAB COLA', 'OKAPI MOBILE', 'ZAMBEZI ÉNERGIE', 'TERANGA ASSUR'];
        ads.forEach((a, k) => drawSponsor(c, a, k * W / 8, 0, W / 8, H, true));
        tex.wrapU = tex.wrapV = S.B.Texture.WRAP_ADDRESSMODE; tex.anisotropicFilteringLevel = 8; tex.update();
        return tex;
    }

    let facadeTex = null, roofTex = null;
    // façades à arcades (1) et à lames verticales (2), en plus du béton vitré
    function facadeVariant(kind) {
        const t = dtex('facadeTex' + kind, 128, 128, true), c = t.getContext();
        c.fillStyle = '#d9d4ca'; c.fillRect(0, 0, 128, 128);
        if (kind === 1) for (let y = 0; y < 128; y += 64) for (let x = 0; x < 128; x += 32) {
            c.fillStyle = '#39424f'; c.beginPath(); c.arc(x + 16, y + 26, 10, Math.PI, 0); c.lineTo(x + 26, y + 56); c.lineTo(x + 6, y + 56); c.fill();
            c.fillStyle = 'rgba(0,0,0,.14)'; c.fillRect(x, y + 60, 32, 4);
        } else {
            for (let x = 0; x < 128; x += 16) { c.fillStyle = '#4a5464'; c.fillRect(x, 0, 6, 128); c.fillStyle = 'rgba(0,0,0,.18)'; c.fillRect(x + 6, 0, 2, 128); }
            c.fillStyle = '#d9d4ca'; c.fillRect(0, 0, 128, 10); c.fillRect(0, 60, 128, 10);
        }
        t.wrapU = t.wrapV = S.B.Texture.WRAP_ADDRESSMODE; t.anisotropicFilteringLevel = 4; t.update();
        return t;
    }
    function facadeTexture() {
        if (facadeTex && !facadeTex.isDisposed && facadeTex.getScene() === S.scene) return facadeTex;
        const t = dtex('facadeTex', 128, 128, true), c = t.getContext();
        c.fillStyle = '#7c8593'; c.fillRect(0, 0, 128, 128);                                     // béton
        c.fillStyle = '#2b3442'; for (let y = 14; y < 128; y += 32) c.fillRect(0, y, 128, 12);   // bandeaux vitrés
        c.fillStyle = 'rgba(160,190,220,.35)'; for (let y = 14; y < 128; y += 32) c.fillRect(0, y + 2, 128, 3);
        c.fillStyle = '#9aa3b0'; for (let x = 0; x < 128; x += 32) c.fillRect(x, 0, 7, 128);      // poteaux
        c.fillStyle = 'rgba(0,0,0,.18)'; for (let x = 7; x < 128; x += 32) c.fillRect(x, 0, 2, 128);
        t.wrapU = t.wrapV = S.B.Texture.WRAP_ADDRESSMODE; t.anisotropicFilteringLevel = 4; t.update();
        facadeTex = t; return t;
    }
    function roofTexture() {
        if (roofTex && !roofTex.isDisposed && roofTex.getScene() === S.scene) return roofTex;
        const t = dtex('roofTex', 128, 128, true), c = t.getContext();
        const g = c.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, '#e6e9ee'); g.addColorStop(1, '#c9ced6');
        c.fillStyle = g; c.fillRect(0, 0, 128, 128);
        c.strokeStyle = 'rgba(70,80,95,.35)'; c.lineWidth = 2;
        for (let x = 0; x <= 128; x += 32) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, 128); c.stroke(); }   // joints des panneaux
        c.strokeStyle = 'rgba(70,80,95,.18)'; c.lineWidth = 1;
        for (let y = 0; y <= 128; y += 16) { c.beginPath(); c.moveTo(0, y); c.lineTo(128, y); c.stroke(); }
        t.wrapU = t.wrapV = S.B.Texture.WRAP_ADDRESSMODE; t.anisotropicFilteringLevel = 4; t.update();
        roofTex = t; return t;
    }

    // Abords du stade (aperçu du Campus seulement : la caméra de match ne les voit pas) :
    // esplanade, parking, routes, arbres, quelques bâtiments bas.
    function buildSurroundings() {
        const B = S.B, sp = S.spec, R = rng(sp.seed + 41);
        const HX = PITCH_W / 2, HZ = PITCH_H / 2;
        const BX = sp.track ? TRK.half + TRK.r0 + TRK.w + 3 : HX + 7, BZ = sp.track ? TRK.r0 + TRK.w + 2.5 : HZ + 6.5;
        const dep = sp.depMax + 3;
        const OX = BX + dep + 4, OZ = BZ + dep + 4;
        // esplanade en dalles autour du stade
        const pl = dtex('plazaTex', 64, 64, true), pc = pl.getContext();
        pc.fillStyle = '#b9b3a6'; pc.fillRect(0, 0, 64, 64); pc.strokeStyle = 'rgba(0,0,0,.12)';
        for (let i = 0; i <= 64; i += 16) { pc.beginPath(); pc.moveTo(i, 0); pc.lineTo(i, 64); pc.moveTo(0, i); pc.lineTo(64, i); pc.stroke(); }
        pl.wrapU = pl.wrapV = B.Texture.WRAP_ADDRESSMODE; pl.update();
        const gp = geo(), W2 = OX + 16, H2 = OZ + 16;
        gQuad(gp, [-W2, -0.01, -H2], [W2, -0.01, -H2], [W2, -0.01, H2], [-W2, -0.01, H2], [0, 0], [W2 / 4, 0], [W2 / 4, H2 / 4], [0, H2 / 4]);
        dmesh('plaza', gp, litMat('plazaMat', pl, [1, 1, 1]));
        const lo = S.lowEnd, homeHex = kitHex(S.teams.home, false, false) || '#1e3a8a', home = hexToRgb(homeHex).map(v => v / 255 * 0.85 + 0.08);
        // rue : chaussée, trottoirs, ligne centrale, passage piéton devant l'entrée
        const gr = geo(), gw = geo(), gl = geo(), RW = 9, RL = 260, Z0 = H2 + 4, X0 = W2 + 4;
        const flat = (g, x0, z0, x1, z1, y) => gQuad(g, [x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]);
        flat(gr, -RL, Z0, RL, Z0 + RW, 0.03); flat(gr, -RL, -Z0 - RW, RL, -Z0, 0.03); flat(gr, X0, -RL, X0 + RW, RL, 0.03);
        flat(gw, -RL, -Z0, X0, -Z0 + 2, 0.05); flat(gw, -RL, -Z0 - RW - 2, X0, -Z0 - RW, 0.05); flat(gw, -RL, Z0 - 2, X0, Z0, 0.05); flat(gw, X0 - 2, -Z0, X0, Z0, 0.05);
        for (let k = -24; k < 24; k++) { flat(gl, k * 8, -Z0 - RW / 2 - 0.12, k * 8 + 4, -Z0 - RW / 2 + 0.12, 0.05); if (Math.abs(k * 8) < H2) flat(gl, X0 + RW / 2 - 0.12, k * 8, X0 + RW / 2 + 0.12, k * 8 + 4, 0.05); }
        for (let k = 0; k < 8; k++) flat(gl, -4.4 + k * 1.2, -Z0 - RW + 0.6, -3.8 + k * 1.2, -Z0 - 0.6, 0.05);
        dmesh('roads', gr, litMat('roadMat', null, [0.22, 0.23, 0.25]));
        dmesh('walks', gw, litMat('walkMat', null, [0.62, 0.6, 0.56])); dmesh('roadLines', gl, litMat('lineMat', null, [0.9, 0.9, 0.88]));

        // entrée principale : deux tours, un auvent, l'enseigne au nom du club, les portes
        const nz = -(BZ + (sp.st.near.up ? sp.st.near.dep + sp.st.near.up[2] : sp.st.near.dep)), top = Math.max(8.5, (sp.st.near.up ? sp.st.near.up[1] : sp.st.near.h1) * 0.8);
        const gE = geo(), gC = geo(), gD = geo(), gS = geo();
        gBox(gE, -13, top / 2, nz - 2.6, 5, top, 5.4); gBox(gE, 13, top / 2, nz - 2.6, 5, top, 5.4); gBox(gE, 0, top - 2.4, nz - 1.6, 21, 4.8, 3.4);
        gBox(gC, 0, 4.4, nz - 4.6, 21, 0.4, 7); gBox(gC, -13, top + 0.2, nz - 2.6, 5.6, 0.5, 6); gBox(gC, 13, top + 0.2, nz - 2.6, 5.6, 0.5, 6);
        for (let k = 0; k < 5; k++) gBox(gD, -8 + k * 4, 1.6, nz - 0.3, 2.8, 3.2, 0.3);
        [-1, 1].forEach(t => { for (let y = 2.4; y < top - 1.4; y += 2.6) gBox(gD, t * 13, y, nz - 5.32, 2.8, 1.2, 0.1); });
        // guichets
        [-26, -20, 20, 26].forEach(x => { gBox(gE, x, 1.4, nz - 9, 3, 2.8, 2.4); gBox(gC, x, 2.95, nz - 9.2, 3.8, 0.3, 3.4); gBox(gD, x, 1.8, nz - 10.24, 1.8, 1, 0.1); });
        dmesh('gateWalls', gE, litMat('gateWallMat', null, [0.86, 0.84, 0.79])); dmesh('gateDark', gD, litMat('gateDarkMat', null, [0.13, 0.17, 0.23], 0.35));
        const st = dtex('signTex', 1024, 192, true), sc = st.getContext();
        sc.fillStyle = homeHex; sc.fillRect(0, 0, 1024, 192); sc.fillStyle = 'rgba(0,0,0,.25)'; sc.fillRect(0, 0, 1024, 192); sc.fillStyle = '#fff'; sc.textAlign = 'center'; sc.textBaseline = 'middle';
        const nm = String(S.teams.home || '').toUpperCase(); let fs = 130; do { sc.font = '600 ' + fs + 'px Teko, Inter, sans-serif'; fs -= 6; } while (sc.measureText(nm).width > 960 && fs > 40);
        sc.fillText(nm, 512, 104); st.anisotropicFilteringLevel = 4; st.update();
        gQuad(gS, [-10, top - 4.4, nz - 3.4], [10, top - 4.4, nz - 3.4], [10, top - 0.65, nz - 3.4], [-10, top - 0.65, nz - 3.4], [0, 0], [1, 0], [1, 1], [0, 1]);
        dmesh('gateSign', gS, track(texMat('gateSignMat', st, 0.95)));

        // drapeaux du club sur l'esplanade, lampadaires le long de la rue
        const gP = geo(), gF = geo(), gH = geo();
        for (let k = 0; k < 8; k++) { const x = (k < 4 ? -1 : 1) * (32 + (k % 4) * 7), z = nz - 10; if (Math.abs(x) > W2 - 2) continue;
            gTube(gP, [x, 0, z], [x, 9, z], 0.09, 5); gQuad(gF, [x, 6.6, z], [x + 3.4, 6.4, z + 0.5], [x + 3.4, 8.6, z + 0.5], [x, 8.9, z]); }
        for (let x = -108; x <= 108; x += 27) { gTube(gP, [x, 0, -Z0 + 1], [x, 8, -Z0 + 1], 0.13, 5); gTube(gP, [x, 8, -Z0 + 1], [x, 8.4, -Z0 - 1.6], 0.09, 4); gBox(gH, x, 8.3, -Z0 - 1.8, 0.5, 0.16, 1.2); }
        dmesh('plazaPoles', gP, litMat('plazaPoleMat', null, [0.45, 0.48, 0.53]));
        dmesh('lampHeads', gH, S.theme.flood ? dflat('lampOn', 1, 0.92, 0.7) : litMat('lampOff', null, [0.85, 0.85, 0.82]));
        if (S.theme.flood) for (let x = -108; x <= 108; x += 27) halo(x, 8.1, -Z0 - 1.8, 9, 0.6);

        // voitures (caisse, vitres, roues) et le car de l'équipe
        const cars = [geo(), geo(), geo()], gG = geo(), gT = geo();
        const car = (x, z, along) => {
            const g = cars[Math.floor(R() * 3)], b = (ox, y, oz, w, h, l, q) => (along ? gBox(q, x + oz, y, z + ox, l, h, w) : gBox(q, x + ox, y, z + oz, w, h, l));
            b(0, 0.72, 0, 1.9, 0.62, 4.3, g); b(0, 1.24, -0.2, 1.62, 0.5, 2.2, gG); b(0, 1.53, -0.2, 1.6, 0.1, 1.9, g);
            [[-0.85, 1.35], [0.85, 1.35], [-0.85, -1.35], [0.85, -1.35]].forEach(q => b(q[0], 0.33, q[1], 0.28, 0.66, 0.66, gT));
        };
        for (let row = 0; row < 2; row++) for (let k = 0; k < (lo ? 10 : 18); k++) if (R() > 0.3) car(-W2 + 10 + k * 5.2, -Z0 - RW - 8 - row * 8, false);
        [-90, -52, 38, 84].forEach((x, k) => car(x, -Z0 - RW * (k % 2 ? 0.27 : 0.74), true));
        const bx = 24, bz = nz - 15.5;
        gBox(gC, bx, 1.95, bz, 11.5, 2.7, 2.6); gBox(gG, bx, 2.45, bz, 11.1, 0.95, 2.66); [-3.8, 3.6].forEach(o => [-1.1, 1.1].forEach(q => gBox(gT, bx + o, 0.5, bz + q, 1, 1, 0.4)));
        [[0.82, 0.83, 0.86], [0.55, 0.12, 0.1], [0.16, 0.24, 0.42]].forEach((c, k) => dmesh('cars' + k, cars[k], litMat('carMat' + k, null, c, 0.3)));
        dmesh('glass', gG, litMat('carGlass', null, [0.1, 0.13, 0.18], 0.5)); dmesh('tyres', gT, litMat('tyreMat', null, [0.07, 0.07, 0.08]));
        dmesh('gateClub', gC, litMat('gateClubMat', null, home, 0.15)); { const fm = litMat('plazaFlagMat', null, home); dmesh('plazaFlags', gF, fm); }

        // supporters qui arrivent : silhouettes simples, surtout aux couleurs du club
        const body = [geo(), geo()], legs = geo(), skin = geo(), heads = [];
        for (let k = 0; k < (lo ? 26 : 60); k++) {
            const x = (R() - 0.5) * 58, z = nz - 7 - R() * Math.max(4, H2 + nz - 6), h = 0.92 + R() * 0.14;
            if (Math.hypot(x + 17, z + BZ + sp.depMax + 25) < 11) continue;                     // pas dans l'objectif de la vue « Entrée »
            const g = body[R() < 0.7 ? 0 : 1], a = R() * Math.PI, c = Math.cos(a), d = Math.sin(a), w = 0.1 + R() * 0.12;
            [-1, 1].forEach(t => {
                gTube(legs, [x + c * 0.1 * t + d * w * t, 0, z + d * 0.1 * t - c * w * t], [x + c * 0.09 * t, 0.86 * h, z + d * 0.09 * t], 0.085, 5);
                gTube(g, [x + c * 0.21 * t, 1.42 * h, z + d * 0.21 * t], [x + c * 0.27 * t, 1.12 * h, z + d * 0.27 * t], 0.06, 4);
                gTube(skin, [x + c * 0.27 * t, 1.13 * h, z + d * 0.27 * t], [x + c * 0.25 * t - d * 0.1 * t, 0.86 * h, z + d * 0.25 * t + c * 0.1 * t], 0.045, 4);
            });
            gTube(g, [x, 0.8 * h, z], [x, 1.2 * h, z], 0.165, 7); gTube(g, [x, 1.2 * h, z], [x, 1.47 * h, z], 0.19, 7); gTube(skin, [x, 1.46 * h, z], [x, 1.55 * h, z], 0.06, 5);
            heads.push([x, 1.64 * h, z]);
        }
        dmesh('fansA', body[0], litMat('fansAMat', null, home)); dmesh('fansB', body[1], litMat('fansBMat', null, [0.85, 0.85, 0.83])); dmesh('fansLegs', legs, litMat('fansLegsMat', null, [0.14, 0.17, 0.24]));
        { const b = clubBand(S.teams.home); const sm = litMat('fansSkinMat', null, b === 2 ? [0.76, 0.58, 0.42] : b === 1 ? [0.55, 0.38, 0.25] : [0.33, 0.21, 0.14]); dmesh('fansSkin', skin, sm);
          const hd = track(B.CreateSphere('fansHeads', { diameter: 0.25, segments: 4 }, S.scene)), hb = new Float32Array(heads.length * 16); hd.material = sm;
          heads.forEach((p, n) => B.Matrix.Translation(p[0], p[1], p[2]).copyToArray(hb, n * 16)); if (heads.length) hd.thinInstanceSetBuffer('matrix', hb, 16, false); }

        // arbres ronds et palmiers
        const trunk = geo(), leaf = geo(), spots = [];
        for (let k = 0; k < (lo ? 34 : 60); k++) {
            const side = k % 4, f = R();
            const x = side < 2 ? (f * 2 - 1) * (W2 + 60) : side === 2 ? -(W2 + 6 + R() * 40) : X0 + RW + 6 + R() * 34, z = side === 0 ? Z0 + RW + 6 + R() * 30 : side === 1 ? -Z0 + 3.2 : (f * 2 - 1) * H2;
            if (side === 1 && Math.abs(x) < 34) continue;
            if (k % 3) {                                       // palmier : tronc penché, neuf palmes retombantes
                const h = 7 + R() * 5, lx = x + (R() - 0.5) * 1.6, r = 2.9 + R();
                gTube(trunk, [x, 0, z], [lx, h, z], 0.2, 5);
                for (let q = 0; q < 9; q++) { const a = q / 9 * Math.PI * 2 + R() * 0.3, c = Math.cos(a), d = Math.sin(a), wx = -d * 0.42, wz = c * 0.42;
                    gQuad(leaf, [lx - wx * 0.3, h, z - wz * 0.3], [lx + wx * 0.3, h, z + wz * 0.3], [lx + c * r * 0.6 + wx, h + 0.55, z + d * r * 0.6 + wz], [lx + c * r * 0.6 - wx, h + 0.55, z + d * r * 0.6 - wz]);
                    gTri(leaf, [lx + c * r * 0.6 - wx, h + 0.55, z + d * r * 0.6 - wz], [lx + c * r * 0.6 + wx, h + 0.55, z + d * r * 0.6 + wz], [lx + c * r * 1.15, h - 1, z + d * r * 1.15], Z2, Z2, Z2); }
            } else { const h = 3 + R() * 2; spots.push([x, z, h, 0]); spots.push([x + 1.3, z + 0.8, h - 0.5, 1]); gTube(trunk, [x, 0, z], [x, h, z], 0.28, 5); }
        }
        dmesh('trunks', trunk, litMat('trunkMat', null, [0.42, 0.32, 0.22])); dmesh('palms', leaf, litMat('palmMat', null, [0.24, 0.46, 0.2]));
        const crown = track(B.CreateSphere('crown', { diameter: 1, segments: 6 }, S.scene));
        crown.material = litMat('leafMat', null, [0.17, 0.4, 0.17]);
        const buf = new Float32Array(spots.length * 16), M = new B.Matrix(), q = new B.Quaternion();
        spots.forEach(([x, z, h, k], n) => { const rr = (3.2 + h * 0.4) * (k ? 0.7 : 1); B.Matrix.ComposeToRef(new B.Vector3(rr, rr * 0.8, rr), q, new B.Vector3(x, h + rr * 0.3, z), M); M.copyToArray(buf, n * 16); });
        crown.thinInstanceSetBuffer('matrix', buf, 16, false);

        // quartier : maisons et petits immeubles à fenêtres, alignés sur les rues
        const ht = dtex('houseTex', 64, 64, true), hc = ht.getContext();
        hc.fillStyle = '#ece6da'; hc.fillRect(0, 0, 64, 64); hc.fillStyle = '#4b5a6b'; hc.fillRect(18, 16, 28, 26); hc.fillStyle = '#8fa3b5'; hc.fillRect(20, 18, 11, 22); hc.fillStyle = 'rgba(0,0,0,.16)'; hc.fillRect(16, 42, 32, 4); hc.fillRect(0, 60, 64, 4);
        ht.wrapU = ht.wrapV = B.Texture.WRAP_ADDRESSMODE; ht.update();
        const walls = [geo(), geo(), geo()], roofs = [geo(), geo()];
        const house = (x, z, w, l, fl) => {
            const g = walls[Math.floor(R() * 3)], h = fl * 3.1, a = w / 2, b = l / 2, U = Math.round(w / 3.4), V = Math.round(l / 3.4);
            const side = (p, r, n) => gQuad(g, [p[0], 0, p[1]], [r[0], 0, r[1]], [r[0], h, r[1]], [p[0], h, p[1]], [0, 0], [n, 0], [n, fl], [0, fl]);
            side([x - a, z - b], [x + a, z - b], U); side([x + a, z - b], [x + a, z + b], V); side([x + a, z + b], [x - a, z + b], U); side([x - a, z + b], [x - a, z - b], V);
            const o = 0.5;
            if (fl < 3) {                                      // toit à deux pans, en tôle ou en tuiles
                const G2 = roofs[R() < 0.5 ? 0 : 1], y = h + l * 0.22, e = [x - a - o, x + a + o];
                gQuad(G2, [e[0], h - 0.1, z - b - o], [e[1], h - 0.1, z - b - o], [e[1], y, z], [e[0], y, z]); gQuad(G2, [e[0], h - 0.1, z + b + o], [e[1], h - 0.1, z + b + o], [e[1], y, z], [e[0], y, z]);
                gTri(G2, [x - a, h, z - b], [x - a, h, z + b], [x - a, y, z], Z2, Z2, Z2); gTri(G2, [x + a, h, z - b], [x + a, h, z + b], [x + a, y, z], Z2, Z2, Z2);
            } else gBox(roofs[1], x, h + 0.25, z, w + 0.6, 0.5, l + 0.6);
        };
        const step = lo ? 26 : 19;
        for (let x = -150; x < 150; x += step) { house(x + R() * 4, Z0 + RW + 16 + R() * 5, 11 + R() * 5, 10 + R() * 3, 1 + Math.floor(R() * 4)); if (x > -W2 + 20 + 18 * 5.2 || x < -W2 - 10) house(x + R() * 4, -Z0 - RW - 13 - R() * 4, 11 + R() * 4, 9 + R() * 3, 1 + Math.floor(R() * 3)); }
        for (let z = -H2 + 6; z < H2; z += step) house(X0 + RW + 14 + R() * 5, z, 11 + R() * 4, 10 + R() * 4, 1 + Math.floor(R() * 5));
        [[1, 1, 1], [1.0, 0.86, 0.66], [0.94, 0.72, 0.6]].forEach((c, k) => dmesh('houses' + k, walls[k], litMat('houseMat' + k, ht, c)));
        dmesh('houseRoof0', roofs[0], litMat('houseRoofMat0', null, [0.6, 0.3, 0.2])); dmesh('houseRoof1', roofs[1], litMat('houseRoofMat1', null, [0.55, 0.58, 0.61]));

        // dos des panneaux publicitaires : vus des gradins, ils se lisaient à l'envers
        const bk = geo(), bX = HX + 4.27, bZ = HZ + 4.27, pan = (x0, z0, x1, z1) => gQuad(bk, [x0, 0, z0], [x1, 0, z1], [x1, 1.22, z1], [x0, 1.22, z0]);
        pan(-bX, bZ, bX, bZ); pan(-bX, -bZ, bX, -bZ); pan(bX, bZ, bX, -bZ); pan(-bX, bZ, -bX, -bZ);
        dmesh('boardBacks', bk, litMat('boardBackMat', null, [0.16, 0.18, 0.22]));
    }

    function buildStadium() {
        const B = S.B, th = S.theme, sp = S.spec, lo = S.lowEnd, D = S.decor;
        const HX = PITCH_W / 2, HZ = PITCH_H / 2;
        // dalle / abords
        const apron = track(B.CreateGround('apron', { width: 420, height: 360 }, S.scene));
        apron.material = litMat('apronMat', null, sp.track ? [0.26, 0.4, 0.24] : [0.24, 0.38, 0.22]);
        apron.position.y = -0.05; apron.isPickable = false; apron.freezeWorldMatrix();
        if (sp.track) buildTrack();
        // emprise : avec une piste, le public est loin (comme dans les vrais stades omnisports)
        const BX = sp.track ? TRK.half + TRK.r0 + TRK.w + 3 : HX + 7, BZ = sp.track ? TRK.r0 + TRK.w + 2.5 : HZ + 6.5;
        const dr = dress(), homeHex = (dr && dr.hex) || kitHex(S.teams.home, false, false) || '#1e3a8a';
        const awayHex = kitHex(S.teams.away, true, false) || '#e8edf5';
        const texA = crowdTexture(sp.seed + 7, lo ? 512 : 1024, lo ? 256 : 512, homeHex, sp.fill);
        const texB = crowdTexture(sp.seed + 23, lo ? 512 : 1024, lo ? 256 : 512, sp.tier === 'small' || S.teams.home === S.teams.away ? homeHex : awayHex, Math.max(0.2, sp.fill - 0.15));
        const mA = texMat('crowdA', texA, th.crowdK), mB = texMat('crowdB', texB, th.crowdK); track(mA); track(mB);
        D.crowd = [texA, texB]; D.crowdMats = [mA, mB]; D.crowdK = th.crowdK;
        const mk = () => ({ crowd: geo(), facade: geo(), back: geo(), roof: geo(), fascia: geo(), posts: geo() });
        const GA = mk(), GB = mk();
        // côtés : far (+z, tribune principale face caméra), near (-z), ends (±x). Bord avant sens horaire.
        const sides = {
            far:  { a: [-BX, BZ], b: [BX, BZ], n: [0, 1] },
            near: { a: [BX, -BZ], b: [-BX, -BZ], n: [0, -1] },
            east: { a: [BX, BZ], b: [BX, -BZ], n: [1, 0] },
            west: { a: [-BX, -BZ], b: [-BX, BZ], n: [-1, 0] }
        };
        const roofLights = [];
        const two = s => s.up || null;
        if (sp.oval) {
            // gradins en ovale autour de la piste : deux lignes droites, deux virages
            const H = TRK.half, R0 = TRK.r0 + TRK.w + 2.7, SEG = lo ? 14 : 22;
            const ring = s => [[R0, R0 + s.dep, s.h0, s.h1]].concat(two(s) ? [[R0 + s.dep, R0 + s.dep + s.up[2], s.up[0], s.up[1]]] : []);
            ['far', 'near'].forEach(k => {
                const s = sp.st[k], sg = k === 'far' ? 1 : -1;
                ring(s).forEach(([r0, r1, h0, h1], up) => {
                    standSide(GA, [-H * sg, r0 * sg], [H * sg, r0 * sg], [0, sg], { h0, h1, dep: r1 - r0 });
                    if (up) gQuad(GA.fascia, [-H * sg, h0 - 3, r0 * sg], [H * sg, h0 - 3, r0 * sg], [H * sg, h0, r0 * sg], [-H * sg, h0, r0 * sg]);
                });
            });
            ['east', 'west'].forEach(k => {
                const s = sp.st[k], sg = k === 'east' ? 1 : -1, a0 = sg * Math.PI / 2;
                ring(s).forEach(([r0, r1, h0, h1]) => standArc(GB, H * sg, 0, a0, a0 - Math.PI, r0, r1, h0, h1, SEG, 0));
            });
            Object.keys(sp.st).forEach(k => {
                const s = sp.st[k]; if (s.roof == null) return;
                const [r0, r1, , h1] = ring(s).pop(), fr = r0 - (r1 - r0) * s.roof;
                if (k === 'far' || k === 'near') {
                    const sg = k === 'far' ? 1 : -1;
                    roofLights.push(roofOver(GA, { ba: [-H * sg, h1, r1 * sg], bb: [H * sg, h1, r1 * sg], fa: [-H * sg, 0, r0 * sg], fb: [H * sg, 0, r0 * sg], L: 2 * H }, { h1, dep: r1 - r0, over: s.roof, n: [0, sg], posts: s.posts }));
                } else {
                    const sg = k === 'east' ? 1 : -1, a0 = sg * Math.PI / 2;
                    roofArc(GB, H * sg, 0, a0, a0 - Math.PI, r1, fr, h1, SEG);
                    roofLights.push({ fa: [(H + fr) * sg, h1 + 2, -30], fb: [(H + fr) * sg, h1 + 2, 30] });
                }
            });
        } else {
            const mit = sp.corner === 'miter';
            Object.keys(sp.st).forEach(k => {
                const s = sp.st[k], G = (k === 'far' || k === 'near') ? GA : GB, sd = sides[k], w = s.w || 1, n = sd.n;
                const cx = (sd.a[0] + sd.b[0]) / 2, cz = (sd.a[1] + sd.b[1]) / 2;
                const a = [cx + (sd.a[0] - cx) * w, cz + (sd.a[1] - cz) * w], b = [cx + (sd.b[0] - cx) * w, cz + (sd.b[1] - cz) * w];
                const L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
                const o = { miterA: mit, miterB: mit, ends: sp.corner === 'open' || Object.keys(sp.st).length < 4 };
                let top = standSide(G, a, b, n, Object.assign({ h0: s.h0, h1: s.h1, dep: s.dep }, o)), rf = { h1: s.h1, dep: s.dep };
                if (s.up) {                                    // loges (bande vitrée) puis anneau supérieur, reculé
                    const e = mit ? s.dep : 0;
                    const a2 = [a[0] + n[0] * s.dep - u[0] * e, a[1] + n[1] * s.dep - u[1] * e], b2 = [b[0] + n[0] * s.dep + u[0] * e, b[1] + n[1] * s.dep + u[1] * e];
                    gQuad(G.fascia, [a2[0], s.h1, a2[1]], [b2[0], s.h1, b2[1]], [b2[0], s.up[0], b2[1]], [a2[0], s.up[0], a2[1]]);
                    top = standSide(G, a2, b2, n, Object.assign({ h0: s.up[0], h1: s.up[1], dep: s.up[2] }, o)); rf = { h1: s.up[1], dep: s.up[2] };
                }
                if (s.roof != null) roofLights.push(roofOver(G, top, { h1: rf.h1, dep: rf.dep, over: s.roof, n, posts: s.posts }));
            });
            if (sp.corner === 'round') [['far', 'east', 1, 1, Math.PI / 2], ['east', 'near', 1, -1, 0], ['near', 'west', -1, -1, -Math.PI / 2], ['west', 'far', -1, 1, Math.PI]].forEach(([p, q, sx, sz, a0]) => {
                const s = sp.st[p]; if (!s || !sp.st[q]) return;
                const seg = lo ? 4 : 7;
                standArc(GB, sx * BX, sz * BZ, a0, a0 - Math.PI / 2, 0.05, s.dep, s.h0, s.h1, seg, 0.3);
                if (s.up && sp.st[q].up) standArc(GB, sx * BX, sz * BZ, a0, a0 - Math.PI / 2, s.dep, s.dep + s.up[2], s.up[0], s.up[1], seg, 0.3);
            });
        }
        if (sp.arch) {                                         // grande arche au-dessus de la tribune principale
            const z = BZ + sp.depFar + 2, N = 18, pt = i => { const a = Math.PI * i / N; return [-Math.cos(a) * 66, Math.sin(a) * 52, z]; };
            for (let i = 0; i < N; i++) gTube(GA.posts, pt(i), pt(i + 1), 0.9, 6);
        }
        // matériaux : murs, toits et bandeaux propres à chaque stade
        const homeRgb = hexToRgb(homeHex).map(x => x / 255), soft = homeRgb.map(x => x * 0.75 + 0.12);
        const WALL = [[0.95, 0.95, 0.95], [1.08, 1.05, 1.0], [1.05, 0.9, 0.68], [0.92, 0.6, 0.45], homeRgb.map(x => x * 0.55 + 0.5)][sp.wall].map((v, i) => dr && dr.wall ? dr.wall[i] : v);
        const ROOF = [[1, 1, 1], soft, [0.5, 0.56, 0.64], [0.5, 0.66, 0.55], [0.78, 0.52, 0.42]][sp.roofCol].map((v, i) => dr && dr.roof ? dr.roof[i] : v);
        const bandRgb = dr && dr.band ? hexToRgb(dr.band).map(x => x / 255) : null;
        const facTex = sp.facade ? facadeVariant(sp.facade) : facadeTexture();
        [GA, GB].forEach((G, i) => {
            dmesh('stand' + i, G.crowd, i ? mB : mA);
            dmesh('facade' + i, G.facade, litMat('facadeMat' + i, null, sp.band ? soft.map(x => x * 0.8) : [0.45, 0.47, 0.52]));
            dmesh('standBack' + i, G.back, litMat('standBackMat' + i, facTex, WALL));
            dmesh('roof' + i, G.roof, litMat('roofMat' + i, roofTexture(), ROOF, 0.12));
            dmesh('fascia' + i, G.fascia, bandRgb && dr.led ? dflat('fasciaDr' + i, bandRgb[0], bandRgb[1], bandRgb[2]) : bandRgb ? litMat('fasciaMat' + i, null, bandRgb) : th.flood ? dflat('fasciaLit' + i, 0.9, 0.82, 0.6) : litMat('fasciaMat' + i, null, sp.band ? soft : [0.75, 0.77, 0.8]));
            dmesh('posts' + i, G.posts, litMat('postMat' + i, null, [0.8, 0.8, 0.82]));
        });

        // panneaux LED au bord du terrain
        const BXb = HX + 4.2, BZb = HZ + 4.2;
        const gBd = geo(), bd = (x0, z0, x1, z1) => { const L = Math.hypot(x1 - x0, z1 - z0) / 32;
            gQuad(gBd, [x0, 0, z0], [x1, 0, z1], [x1, 1.2, z1], [x0, 1.2, z0], [0, 0], [L, 0], [L, 1], [0, 1]); };
        bd(-BXb, BZb, BXb, BZb); bd(BXb, -BZb, -BXb, -BZb); bd(BXb, BZb, BXb, -BZb); bd(-BXb, -BZb, -BXb, BZb);
        const boardsTex = boardTexture();
        dmesh('boards', gBd, track(texMat('boardsMat', boardsTex, th.flood ? 1.55 : 1.35)));
        D.boardsTex = boardsTex;

        // drapeaux agités dans les tribunes (aux couleurs des deux clubs)
        try {
            D.flags = [];
            if ((sp.fill || 0) > 0.25) {
                const T = { far: [sp.st.far.h0, sp.st.far.h1, sp.st.far.dep], near: [sp.st.near.h0, sp.st.near.h1, sp.st.near.dep] }, FX = sp.oval ? 40 : BX * (sp.st.far.w || 1) - 6;
                const flagTex = (name, a, b) => { const t = dtex(name, 128, 80, true), c = t.getContext(); c.fillStyle = a; c.fillRect(0, 0, 128, 80); c.fillStyle = b; c.fillRect(0, 28, 128, 24); c.fillStyle = a; c.beginPath(); c.arc(64, 40, 14, 0, Math.PI * 2); c.fill(); t.update(); return t; };
                const mH = texMat('flagH', flagTex('flagHT', homeHex, '#eef2f6'), 1.0), mA = texMat('flagA', flagTex('flagAT', awayHex, '#0a0e17'), 1.0);
                mH.backFaceCulling = mA.backFaceCulling = false; track(mH); track(mA);
                const poleM = track(litMat('flagPole', null, [0.7, 0.72, 0.75]));
                const n = lo ? 5 : 11, gP = geo();
                ['far', 'near'].forEach((side, si) => {
                    const [h0, h1, dep] = T[side], sg = si ? -1 : 1;
                    for (let k = 0; k < n; k++) {
                        const f = 0.12 + Math.random() * 0.45, x = -FX + (k + Math.random() * 0.6) * 2 * FX / n;
                        const z = sg * (BZ + dep * f), y = h0 + (h1 - h0) * f + 0.4;
                        gTube(gP, [x, y, z], [x, y + 3.4, z], 0.04, 4);
                        const g = geo(); gQuad(g, [0, -1.5, 0], [2.4, -1.5, 0], [2.4, 0, 0], [0, 0, 0], [0, 0], [1, 0], [1, 1], [0, 1]);
                        const away = sp.tier !== 'small' && si === 1 && k % 3 === 0;
                        const m = dmesh('flag' + side + k, g, away ? mA : mH, true); m.position.set(x, y + 3.4, z);
                        D.flags.push({ m, ph: Math.random() * 6, sp: 2 + Math.random() * 1.5 });
                    }
                });
                dmesh('flagPoles', gP, poleM);
            }
        } catch (e) { console.warn('[drapeaux]', e); }

        // écran géant au-dessus de la tribune derrière le but (score en direct, « BUT ! »)
        try {
            const W = 15, Hh = 7.5;
            let sx, y0;
            const we = sp.st.west;
            if (!we) { sx = -(BX + 4); y0 = 4.5; }
            else { sx = -(BX + we.dep + 0.5); y0 = we.up ? we.up[0] + 0.6 : we.h1 + 0.6; }
            const gSc = geo(), gFr = geo();
            gQuad(gSc, [sx, y0, W / 2], [sx, y0, -W / 2], [sx, y0 + Hh, -W / 2], [sx, y0 + Hh, W / 2], [1, 1], [0, 1], [0, 0], [1, 0]);
            gBox(gFr, sx - 0.35, y0 + Hh / 2, 0, 0.5, Hh + 0.8, W + 0.8);
            if (y0 > 1) { gTube(gFr, [sx - 0.4, 0, -W / 3], [sx - 0.4, y0, -W / 3], 0.25, 6); gTube(gFr, [sx - 0.4, 0, W / 3], [sx - 0.4, y0, W / 3], 0.25, 6); }
            const tex = dtex('screenTex', 768, 384, false);
            dmesh('bigScreen', gSc, track(texMat('screenMat', tex, th.flood ? 1.25 : 1.1)));
            dmesh('bigScreenFrame', gFr, litMat('screenFrame', null, [0.12, 0.13, 0.16]));
            D.screen = { tex, key: '' };
        } catch (e) { console.warn('[3D] écran', e); }

        // piquets de corner
        const gPo = geo(), gFl = geo();
        [-1, 1].forEach(s => [-1, 1].forEach(t => {
            const x = s * HX, z = t * HZ;
            gTube(gPo, [x, 0, z], [x, 1.5, z], 0.025, 6);
            gTri(gFl, [x, 1.5, z], [x, 1.15, z], [x - s * 0.5, 1.32, z], Z2, Z2, Z2);
        }));
        dmesh('cornerPoles', gPo, dflat('poleMat', 0.95, 0.95, 0.95)); dmesh('cornerFlags', gFl, dflat('flagMat', 0.98, 0.8, 0.05));

        // projecteurs : mâts aux quatre coins (petits et moyens stades), rampes sous le toit (grands)
        const gMs = geo(), gHd = geo();
        const headLit = th.flood;
        const masts = roofLights.length < 4;                   // sans toit tout autour, des mâts éclairent la pelouse
        if (masts) {
            const off = sp.oval || sp.corner === 'open' ? 8 : sp.corner === 'round' ? sp.depMax * 0.72 + 2 : sp.depMax + 2;
            [-1, 1].forEach(s => [-1, 1].forEach(t => {
                const x = s * (BX + off), z = t * (BZ + off), top = sp.tier === 'small' ? 26 + sp.mast * 3 : sp.tier === 'medium' ? 36 + sp.mast * 3 : 46;
                (S.mastHeads || (S.mastHeads = [])).push({ x: x * 0.97, y: top + 1, z: z * 0.97 });
                if (sp.mast === 1) [[-1.2, 0], [1.2, 0], [0, 1.6]].forEach(q => gTube(gMs, [x + q[0], 0, z + q[1]], [x + q[0] * 0.3, top, z + q[1] * 0.3], 0.2, 4));   // pylône
                else gTube(gMs, [x, 0, z], [x, top, z], sp.mast === 2 ? 0.8 : 0.45, 6);
                const hw = sp.mast === 2 ? 2.4 : 3.4, hh = sp.mast === 2 ? 2.8 : 1.8;
                const dx = -x, dz = -z, L = Math.hypot(dx, dz), px = -dz / L, pz = dx / L;
                gQuad(gHd, [x - px * hw, top - hh, z - pz * hw], [x + px * hw, top - hh, z + pz * hw], [x + px * hw, top + hh, z + pz * hw], [x - px * hw, top + hh, z - pz * hw]);
                if (headLit) halo(x + dx / L * 0.8, top, z + dz / L * 0.8, 34, 0.9);
                (S.lights || (S.lights = [])).push({ x, z, h: top });
            }));
        }
        if (sp.tier !== 'small' && roofLights.length) {
            roofLights.forEach(r => {
                const n = 6;
                for (let i = 0; i <= n; i++) {
                    const f = i / n, x = r.fa[0] + (r.fb[0] - r.fa[0]) * f, y = r.fa[1] - 0.4, z = r.fa[2] + (r.fb[2] - r.fa[2]) * f;
                    gBox(gHd, x, y, z, 2.2, 0.7, 2.2);
                    if (headLit && (sp.tier === 'large' || i % 2 === 0)) halo(x, y, z, 15, 0.55);
                    if (!masts && i % 3 === 0) (S.lights || (S.lights = [])).push({ x, z, h: y });
                }
            });
        }
        dmesh('mastPoles', gMs, litMat('mastMat', null, [0.42, 0.44, 0.48]));
        dmesh('mastHeads', gHd, headLit ? dflat('headMat', 1, 0.97, 0.88) : litMat('headOff', null, [0.62, 0.64, 0.66], 0.2));

        // bancs de touche (côté tribune principale) : sur tous les appareils (le staff y est assis)
        const gGl = geo(), gBn = geo(), gFr = geo();
        [-1, 1].forEach(s => {
            const x0 = s > 0 ? 6 : -17, x1 = x0 + 11, z0 = HZ + 1.6, z1 = HZ + 3.8, hh = 2.1;
            gQuad(gGl, [x0, 0, z1], [x1, 0, z1], [x1, hh, z1], [x0, hh, z1]);
            gQuad(gGl, [x0, 0, z0], [x0, 0, z1], [x0, hh, z1], [x0, hh, z0]); gQuad(gGl, [x1, 0, z0], [x1, 0, z1], [x1, hh, z1], [x1, hh, z0]);
            gQuad(gGl, [x0, hh, z0], [x1, hh, z0], [x1, hh, z1], [x0, hh, z1]);
            gBox(gBn, (x0 + x1) / 2, SEAT_TOP / 2, z1 - 0.6, 10.4, SEAT_TOP, 0.5);
            [[x0, z0], [x1, z0], [x0, z1], [x1, z1]].forEach(p => gTube(gFr, [p[0], 0, p[1]], [p[0], hh, p[1]], 0.05, 5));
        });
        dmesh('dugoutGlass', gGl, dflat('glassMat', 0.45, 0.65, 0.8, 0.22));
        dmesh('dugoutBench', gBn, litMat('benchMat', null, [0.6, 0.1, 0.12]));
        dmesh('dugoutFrame', gFr, litMat('frameMat', null, [0.85, 0.85, 0.87]));
        // zone technique (pointillés blancs au sol devant les bancs)
        const gTa = geo();
        [-1, 1].forEach(s => { const x0 = s > 0 ? 5 : -18, x1 = x0 + 13, z = HZ + 0.9;
            for (let x = x0; x < x1; x += 0.8) gQuad(gTa, [x, 0.015, z], [x + 0.4, 0.015, z], [x + 0.4, 0.015, z + 0.1], [x, 0.015, z + 0.1]);
            gQuad(gTa, [x0, 0.015, z], [x0 + 0.1, 0.015, z], [x0 + 0.1, 0.015, z + 1.6], [x0, 0.015, z + 1.6]);
            gQuad(gTa, [x1, 0.015, z], [x1 + 0.1, 0.015, z], [x1 + 0.1, 0.015, z + 1.6], [x1, 0.015, z + 1.6]); });
        dmesh('techArea', gTa, dflat('taMat', 0.92, 0.92, 0.92));
        if (lo) return;                                       // mobile faible : reste du décor allégé
    }

    // ---- Ombres portées (une instance par joueur et par source de lumière) --
    // De jour : une ombre allongée à l'opposé du soleil. En nocturne : une ombre légère par
    // mât de projecteur — l'étoile d'ombres caractéristique des matchs sous les lumières.
    function buildShadows() {
        const B = S.B;
        const t = new B.DynamicTexture('shTex', { width: 64, height: 64 }, S.scene, true), c = t.getContext();
        const gr = c.createRadialGradient(32, 32, 0, 32, 32, 32);
        gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.75)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = gr; c.fillRect(0, 0, 64, 64); t.hasAlpha = true; t.update();
        const m = new B.StandardMaterial('shMat', S.scene);
        m.diffuseTexture = t; m.useAlphaFromDiffuseTexture = true; m.disableLighting = true;
        m.diffuseColor = new B.Color3(0, 0, 0); m.emissiveColor = new B.Color3(0, 0, 0); m.specularColor = new B.Color3(0, 0, 0);
        m.backFaceCulling = false; m.disableDepthWrite = true;
        const g = geo();
        gQuad(g, [-0.5, 0, -0.5], [0.5, 0, -0.5], [0.5, 0, 0.5], [-0.5, 0, 0.5], [0, 0], [1, 0], [1, 1], [0, 1]);
        const mesh = toMesh('shadows', g, m, true);
        mesh.position.y = 0.035; mesh.alphaIndex = 2;
        S.sh = { mesh, mat: m, buf: null, n: 0, tmp: new B.Matrix(), sc: new B.Vector3(1, 1, 1), q: new B.Quaternion(), p: new B.Vector3() };
    }
    function shadowCasts(x, z) {
        const th = S.theme;
        if (th.shadows === 'flood' && S.lights && S.lights.length) {
            // les quatre sources les plus fortes (les plus proches)
            return S.lights.map(L => { const dx = x - L.x, dz = z - L.z, d = Math.hypot(dx, dz) || 1; return { dx: dx / d, dz: dz / d, len: clamp(1.8 * d / L.h, 0.8, 3.2), d }; })
                .sort((a, b) => a.d - b.d).slice(0, 4);
        }
        const sd = th.sunDir, hz = Math.hypot(sd[0], sd[2]) || 1;
        return [{ dx: sd[0] / hz, dz: sd[2] / hz, len: clamp(1.8 * hz / Math.abs(sd[1]), 0.6, 3.6) }];
    }
    function updateShadows() {
        const sh = S.sh; if (!sh) return;
        const list = [];
        ['H', 'A'].forEach(k => S.players[k].forEach(P => { if (!P.gone) list.push(P); }));
        if (S.ref) list.push(S.ref);
        const per = S.theme.shadows === 'flood' ? 4 : 1, n = 23 * per;
        if (!sh.buf || sh.n !== n) { sh.buf = new Float32Array(n * 16); sh.n = n; sh.mesh.thinInstanceSetBuffer('matrix', sh.buf, 16, false); }
        let i = 0;
        list.forEach(P => {
            shadowCasts(P.x, P.z).forEach(cst => {
                if (i >= n) return;
                const yaw = Math.atan2(cst.dx, cst.dz);
                S.B.Quaternion.RotationYawPitchRollToRef(yaw, 0, 0, sh.q);
                sh.sc.set(0.62, 1, cst.len + 0.5);
                sh.p.set(P.x + cst.dx * cst.len * 0.42, 0, P.z + cst.dz * cst.len * 0.42);
                S.B.Matrix.ComposeToRef(sh.sc, sh.q, sh.p, sh.tmp);
                sh.tmp.copyToArray(sh.buf, i * 16); i++;
            });
        });
        for (; i < n; i++) { sh.sc.set(0, 0, 0); sh.p.set(0, -5, 0); S.B.Matrix.ComposeToRef(sh.sc, sh.q, sh.p, sh.tmp); sh.tmp.copyToArray(sh.buf, i * 16); }
        sh.mesh.thinInstanceBufferUpdated('matrix');
    }

    // ---- Pluie : voile animé au-dessus du canvas (aucun coût GPU) ------------
    function setRain(on) {
        if (!S.container) return;
        if (!document.getElementById('aecm-rain-style')) {
            const st = document.createElement('style'); st.id = 'aecm-rain-style';
            st.textContent = '@keyframes aecmRain{from{background-position:0 0,0 0}to{background-position:-60px 420px,-30px 300px}}' +
                '.aecm-rain{position:absolute;inset:0;pointer-events:none;z-index:12;opacity:.2;' +
                'background-image:repeating-linear-gradient(105deg,rgba(255,255,255,0) 0 9px,rgba(220,230,255,.55) 9px 10px,rgba(255,255,255,0) 10px 23px),' +
                'repeating-linear-gradient(100deg,rgba(255,255,255,0) 0 15px,rgba(200,215,240,.35) 15px 16px,rgba(255,255,255,0) 16px 37px);' +
                'background-size:140px 140px,90px 90px;animation:aecmRain .55s linear infinite}';
            document.head.appendChild(st);
        }
        if (on && !S.rainEl) { const r = document.createElement('div'); r.className = 'aecm-rain'; S.container.appendChild(r); S.rainEl = r; }
        if (S.rainEl) S.rainEl.style.display = on && S.enabled ? '' : 'none';
    }

    // ---- Ambiance : lumières, brouillard, traitement d'image -----------------
    function applyTheme() {
        const B = S.B, sc = S.scene, th = S.theme;
        sc.clearColor = new B.Color4(th.clear[0], th.clear[1], th.clear[2], 1);
        if (S.hemi) { S.hemi.intensity = th.hemi; S.hemi.diffuse = new B.Color3(th.hemiCol[0], th.hemiCol[1], th.hemiCol[2]); S.hemi.groundColor = new B.Color3(th.ground[0], th.ground[1], th.ground[2]); }
        if (S.sun) { S.sun.intensity = th.sun; S.sun.direction = new B.Vector3(th.sunDir[0], th.sunDir[1], th.sunDir[2]).normalize(); }
        if (th.fog) { sc.fogMode = 2; sc.fogDensity = th.fog.d; sc.fogColor = hex3(th.fog.col); } else sc.fogMode = 0;
        const ip = sc.imageProcessingConfiguration;
        if (ip) {
            ip.contrast = th.contrast; ip.exposure = th.exposure;
            ip.toneMappingEnabled = !S.lowEnd; ip.toneMappingType = 1;      // ACES
            ip.vignetteEnabled = true; ip.vignetteWeight = th.vignette; ip.vignetteStretch = 0.6;
            ip.vignetteColor = new B.Color4(0, 0, 0, 0);
        }
        if (S.sh) S.sh.mat.alpha = th.shA;
        setRain(!!th.rain);
        tunePlayerMats();
    }

    function rebuildDecor() {
        if (!S.ready && !S.scene) return;
        const info = S.condInfo || {};
        S.theme = THEMES[dressTheme(info.weather)] || THEMES.clear;
        S.spec = stadiumSpec(info);
        S.lights = []; S.mastHeads = [];
        clearDecor();
        haloMatCache = null;
        try { buildSky(); } catch (e) { console.warn('[3D] ciel', e); }
        try { paintPitch(S.spec, info.cond); } catch (e) { console.warn('[3D] pelouse', e); }
        try { buildStadium(); } catch (e) { console.warn('[3D] stade', e); }
        applyTheme();
        try { applyFxTheme(); } catch (e) { console.warn('[3D] effets', e); }
        S.decorKey = JSON.stringify([info.weather, info.pitch, info.capacity, info.name, S.teams.home, S.teams.away, info.design || '']);
        try { buildTifo(); } catch (e) { console.warn('[3D] tifo', e); }
    }

    // ═══ EFFETS VISUELS (Babylon) : image, lumière, particules ═════════════════
    // Tout est généré par le code (textures de particules dessinées sur un canvas) : aucun fichier.
    function fxTex(name, draw, size) {
        const t = new S.B.DynamicTexture(name, { width: size || 64, height: size || 64 }, S.scene, true);
        const c = t.getContext(); c.clearRect(0, 0, size || 64, size || 64); draw(c, size || 64); t.update(); t.hasAlpha = true;
        return t;
    }
    function fxReady(key) {
        const fx = S.fx, t = fx[key];
        if (t && t.getInternalTexture && t.getInternalTexture()) return t;
        fx[key] = fx.makers[key]();
        return fx[key];
    }
    function buildFx(opts) {
        const B = S.B, sc = S.scene;
        if (!B.ParticleSystem || S.fx) return;
        const fx = S.fx = {};
        // image : anticrénelage, netteté, halo lumineux (selon l'ambiance, voir applyFxTheme).
        // Pas pendant le match (opts.lite) : ces 6 passes plein écran (halo, 2 flous, fusion, netteté,
        // anticrénelage) + la couche de lueur, calculées en double définition, faisaient ramer le match
        // pour presque rien. Le match se dessine directement à l'écran, avec l'anticrénelage du téléphone.
        if (!(opts && opts.lite)) try {
            const p = fx.pipe = new B.DefaultRenderingPipeline('aecmPipe', false, sc, [S.camera]);
            p.imageProcessingEnabled = false;                 // l'étalonnage reste celui de la scène (applyTheme)
            p.fxaaEnabled = true;
            p.sharpenEnabled = true; p.sharpen.edgeAmount = 0.22; p.sharpen.colorAmount = 1;
            p.bloomEnabled = false; p.bloomThreshold = 0.88; p.bloomWeight = 0.28; p.bloomKernel = 40; p.bloomScale = 0.5;
        } catch (e) { console.warn('[3D] post-traitements', e); fx.pipe = null; }
        if (!(opts && opts.lite)) try { fx.glow = new B.GlowLayer('aecmGlow', sc, { mainTextureRatio: 0.35, blurKernelSize: 24 }); fx.glow.intensity = 0; } catch (e) { fx.glow = null; }
        // textures des particules (fabriques gardées pour pouvoir les recréer)
        fx.makers = {
            soft: () => fxTex('fxSoft', (c, n) => { const g = c.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.45, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, n, n); }),
            square: () => fxTex('fxSquare', (c, n) => { c.fillStyle = '#fff'; c.fillRect(n * 0.2, n * 0.32, n * 0.6, n * 0.36); }, 32),
            smoke: () => fxTex('fxSmoke', (c, n) => {
                for (let i = 0; i < 14; i++) { const x = n * (0.3 + Math.random() * 0.4), y = n * (0.3 + Math.random() * 0.4), r = n * (0.18 + Math.random() * 0.16);
                    const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, n, n); }
            }, 128)
        };
        fx.soft = fxTex('fxSoft', (c, n) => { const g = c.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.45, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, n, n); });
        fx.square = fxTex('fxSquare', (c, n) => { c.fillStyle = '#fff'; c.fillRect(n * 0.2, n * 0.32, n * 0.6, n * 0.36); }, 32);
        fx.smoke = fxTex('fxSmoke', (c, n) => {
            for (let i = 0; i < 14; i++) { const x = n * (0.3 + Math.random() * 0.4), y = n * (0.3 + Math.random() * 0.4), r = n * (0.18 + Math.random() * 0.16);
                const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, n, n); }
        }, 128);
        fx.flare = fxTex('fxFlare', (c, n) => { const g = c.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2); g.addColorStop(0, 'rgba(255,250,235,.9)'); g.addColorStop(0.2, 'rgba(255,235,200,.35)'); g.addColorStop(1, 'rgba(255,220,180,0)'); c.fillStyle = g; c.fillRect(0, 0, n, n); }, 128);
        fx.flareUrl = (() => { try { return fx.flare.getContext().canvas.toDataURL(); } catch (e) { return null; } })();
        fx.systems = [];
    }
    // selon l'ambiance : halo des projecteurs et des écrans la nuit
    function applyFxTheme() {
        const fx = S.fx; if (!fx) return;
        const th = S.theme || {}, night = !!th.flood;
        if (fx.pipe) { fx.pipe.bloomEnabled = night && !fx.light; fx.pipe.bloomWeight = th.rain ? 0.2 : 0.28; }
        if (fx.glow) {
            fx.glow.intensity = night ? 0.5 : 0;
            const names = /^(mastHeads|bigScreen)/;     // projecteurs et écran géant seulement (les panneaux LED éblouissaient)
            fx.glow.removeIncludedOnlyMesh && S.scene.meshes.forEach(m => { try { fx.glow.removeIncludedOnlyMesh(m); } catch (e) {} });
            S.scene.meshes.forEach(m => { if (names.test(m.name)) fx.glow.addIncludedOnlyMesh(m); });
        }
        // reflets des projecteurs vers la caméra (nuit)
        (fx.flares || []).forEach(f => { try { f.dispose(); } catch (e) {} });
        fx.flares = [];
        if (night && fx.flareUrl && S.B.LensFlareSystem && !fx.light) {
            const heads = (S.mastHeads && S.mastHeads.length) ? S.mastHeads : (S.lights || []).filter((l, i) => i % 3 === 0).map(l => ({ x: l.x, y: l.h, z: l.z }));
            heads.slice(0, 4).forEach((h, i) => {
                try {
                    const em = S.B.CreateSphere('flareEm' + i, { diameter: 0.5, segments: 4 }, S.scene);
                    em.position.set(h.x, h.y, h.z); em.scaling.setAll(0.02); em.isPickable = false; track(em);
                    const sys = new S.B.LensFlareSystem('flares' + i, em, S.scene);
                    sys.meshesSelectionPredicate = () => false;   // pas de test d'occultation : aucun coût par image
                    new S.B.LensFlare(0.32, 0, new S.B.Color3(1, 0.97, 0.9), fx.flareUrl, sys);
                    new S.B.LensFlare(0.08, 0.5, new S.B.Color3(0.98, 0.6, 0.25), fx.flareUrl, sys);
                    new S.B.LensFlare(0.05, 0.85, new S.B.Color3(0.7, 0.8, 1), fx.flareUrl, sys);
                    fx.flares.push(sys);
                } catch (e) {}
            });
        }
    }
    // allègement (garde-fou de fluidité) : on coupe d'abord les effets
    function fxLighten() {
        const fx = S.fx; if (!fx || fx.light) return false;
        fx.light = true;
        try { if (fx.pipe) { fx.pipe.bloomEnabled = false; fx.pipe.sharpenEnabled = false; } } catch (e) {}
        try { if (fx.glow) fx.glow.intensity = 0; } catch (e) {}
        (fx.flares || []).forEach(f => { try { f.dispose(); } catch (e) {} }); fx.flares = [];
        return true;
    }
    function hexColor4(hex, a) { const c = hexToRgb(hex || '#ffffff'); return new S.B.Color4(c[0] / 255, c[1] / 255, c[2] / 255, a); }
    // un système de particules jetable (s'arrête puis se libère tout seul)
    function burst(o) {
        const B = S.B, fx = S.fx; if (!fx) return;
        const ps = new B.ParticleSystem('fx' + (fx.n = (fx.n || 0) + 1), o.cap || 400, S.scene);
        ps.particleTexture = fxReady(o.tex || 'soft');
        ps.emitter = new B.Vector3(o.x, o.y, o.z);
        ps.minEmitBox = new B.Vector3(-(o.w || 1), 0, -(o.d || 1)); ps.maxEmitBox = new B.Vector3(o.w || 1, o.h || 0, o.d || 1);
        ps.color1 = o.c1; ps.color2 = o.c2 || o.c1; ps.colorDead = o.dead || new B.Color4(o.c1.r, o.c1.g, o.c1.b, 0);
        ps.minSize = o.s0; ps.maxSize = o.s1;
        ps.minLifeTime = o.l0; ps.maxLifeTime = o.l1;
        ps.emitRate = o.rate || 0;
        if (o.burst) ps.manualEmitCount = o.burst;
        ps.blendMode = o.add ? B.ParticleSystem.BLENDMODE_ADD : B.ParticleSystem.BLENDMODE_STANDARD;
        ps.gravity = o.g || new B.Vector3(0, 0, 0);
        ps.direction1 = o.d1; ps.direction2 = o.d2;
        ps.minEmitPower = o.p0; ps.maxEmitPower = o.p1;
        ps.minAngularSpeed = -(o.spin || 0); ps.maxAngularSpeed = o.spin || 0;
        ps.updateSpeed = 0.016;
        ps.targetStopDuration = o.dur || 2;
        // on libère le système à la fin, mais PAS sa texture : elle est partagée par tous les effets
        ps.disposeOnStop = false;
        ps.onStoppedObservable.addOnce(() => { setTimeout(() => { try { ps.dispose(false); } catch (e) {} }, 50); });
        ps.start();
        return ps;
    }
    function teamHex(side) {
        let base = '#f97316', acc = '#ffffff';
        try { const k = clubKit(side === 'H' ? S.teams.home : S.teams.away, side === 'A'); base = k.base || base; acc = k.accent || k.trim || acc; } catch (e) {}
        return [base, acc];
    }
    // fumigènes dans la tribune des supporters d'une équipe
    function fxSmoke(side, n) {
        const fx = S.fx; if (!fx) return;
        const [c0, c1] = teamHex(side), BZ = PITCH_H / 2 + 6.5;
        const zs = side === 'H' ? -1 : 1;                   // tribune « domicile » côté caméra, « extérieur » en face
        for (let i = 0; i < (n || 3); i++) {
            const x = (Math.random() * 2 - 1) * 30;
            const col = i % 2 ? c1 : c0;
            burst({ x, y: 3 + Math.random() * 2, z: zs * (BZ + 4 + Math.random() * 4), w: 0.6, d: 0.6, h: 0.3, cap: 260, tex: 'smoke',
                c1: hexColor4(col, 0.55), c2: hexColor4(col, 0.35), s0: 1.6, s1: 3.6, l0: 3, l1: 5.5, rate: 55, dur: 5.5,
                d1: new S.B.Vector3(-0.3, 1, -0.3), d2: new S.B.Vector3(0.3, 1.6, 0.3), p0: 0.6, p1: 1.4, g: new S.B.Vector3(0.25, 0.1, 0), spin: 0.4 });
            // la torche elle-même (point rouge vif)
            burst({ x, y: 3.2, z: zs * (BZ + 6), w: 0.1, d: 0.1, cap: 80, add: true, c1: new S.B.Color4(1, 0.35, 0.15, 1), s0: 0.25, s1: 0.5, l0: 0.2, l1: 0.4, rate: 70, dur: 5.5,
                d1: new S.B.Vector3(-0.2, 1, -0.2), d2: new S.B.Vector3(0.2, 2, 0.2), p0: 0.5, p1: 1.5 });
        }
    }
    function fxGoal(side) {
        const fx = S.fx; if (!fx) return;
        const [c0, c1] = teamHex(side), HZ = PITCH_H / 2;
        // confettis au-dessus des deux tribunes latérales
        [-1, 1].forEach(zs => [-24, 0, 24].forEach(x => {
            burst({ x, y: 16, z: zs * (HZ + 14), w: 9, d: 3, cap: 420, tex: 'square', burst: 320,
                c1: hexColor4(c0, 1), c2: hexColor4(Math.random() < 0.5 ? c1 : '#f97316', 1), dead: hexColor4(c0, 0.6),
                s0: 0.45, s1: 0.8, l0: 3.5, l1: 6, dur: 0.4, d1: new S.B.Vector3(-1, 0.4, -1), d2: new S.B.Vector3(1, 1.2, 1), p0: 1.5, p1: 4,
                g: new S.B.Vector3(0, -1.6, 0), spin: 6 });
        }));
        fxSmoke(side, 4);
        // feux d'artifice la nuit, au-dessus du toit
        if ((S.theme || {}).flood) {
            for (let k = 0; k < 5; k++) schedule(250 + k * 420, () => {
                const col = k % 2 ? c1 : (k % 3 ? '#f97316' : c0);
                burst({ x: (Math.random() * 2 - 1) * 45, y: 42 + Math.random() * 12, z: 60 + Math.random() * 25, w: 0.2, d: 0.2, cap: 260, burst: 220, add: true,
                    c1: hexColor4(col, 1), c2: hexColor4('#ffffff', 1), dead: hexColor4(col, 0), s0: 0.5, s1: 1.1, l0: 1.1, l1: 1.9, dur: 0.2,
                    d1: new S.B.Vector3(-1, -1, -1), d2: new S.B.Vector3(1, 1, 1), p0: 9, p1: 15, g: new S.B.Vector3(0, -4, 0) });
            });
        }
    }

    // ---- Décor vivant : le public saute et le filet ondule sur un but ----
    function decorCheer(side, delayMs) {
        schedule(delayMs, () => {
            S.decor.cheer = now();
            const net = S.decor.nets && S.decor.nets[side === 'H' ? 1 : -1];
            if (net) S.decor.pulse = { net, t0: now(), y: S.ball.position.y, z: S.ball.position.z, s: side === 'H' ? 1 : -1 };
            S.netB = { t0: now(), s: side === 'H' ? 1 : -1 };
            try { SFX.net && SFX.net(0.9); } catch (e) {}
        });
    }
    function drawScreen(sc, t) {
        const a = window.app, lm = a && a.liveMatch;
        const goalOn = sc.goalUntil && t < sc.goalUntil;
        const home = (lm && lm.home && lm.home.name) || S.teams.home || 'AECM', away = (lm && lm.away && lm.away.name) || S.teams.away || '';
        const score = lm ? (lm.homeScore || 0) + ' - ' + (lm.awayScore || 0) : '';
        const minute = lm ? (lm.minute || 0) + "'" : '';
        const key = [home, away, score, minute, goalOn ? Math.floor(t / 250) : 0].join('|');
        if (key === sc.key) return;
        sc.key = key;
        const c = sc.tex.getContext(), W = 768, H = 384;
        c.fillStyle = '#0a0e17'; c.fillRect(0, 0, W, H);
        if (goalOn) {
            // bandes orange qui défilent + « BUT ! »
            const off = (t / 6) % 80;
            for (let x = -H - 80 + off; x < W + 80; x += 80) {
                c.fillStyle = '#f97316'; c.beginPath(); c.moveTo(x, H); c.lineTo(x + 40, H); c.lineTo(x + 40 + H * 0.5, 0); c.lineTo(x + H * 0.5, 0); c.closePath(); c.fill();
                c.fillStyle = '#ea580c'; c.beginPath(); c.moveTo(x + 40, H); c.lineTo(x + 80, H); c.lineTo(x + 80 + H * 0.5, 0); c.lineTo(x + 40 + H * 0.5, 0); c.closePath(); c.fill();
            }
            c.fillStyle = '#0a0e17'; c.textAlign = 'center'; c.textBaseline = 'middle';
            c.font = 'italic 700 170px Teko, Impact, sans-serif'; c.fillText('BUT !', W / 2, H * 0.5);
            c.font = '600 46px Teko, Impact, sans-serif'; c.fillText(score, W / 2, H * 0.86);
        } else {
            let hc = '#1f2937', ac = '#1f2937';
            try { hc = clubKit(home, false).base || hc; ac = clubKit(away, true).base || ac; } catch (e) {}
            const lum = h => { const n = parseInt(String(h).replace('#', ''), 16); return ((n >> 16) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114) / 255; };
            c.fillStyle = '#f97316'; c.fillRect(0, 0, W, 48);
            c.fillStyle = '#0a0e17'; c.textAlign = 'center'; c.textBaseline = 'middle';
            c.font = '600 40px Teko, Impact, sans-serif'; c.fillText(lm ? 'EN DIRECT' : 'AECM', W / 2, 26);
            c.fillStyle = hc; c.fillRect(24, 92, 300, 150); c.fillStyle = ac; c.fillRect(W - 324, 92, 300, 150);
            const nm = (n, x, col) => { c.fillStyle = lum(col) > 0.6 ? '#0a0e17' : '#ffffff'; c.font = '600 52px Teko, Impact, sans-serif';
                const words = String(n).toUpperCase().split(' '); const l1 = words.slice(0, Math.ceil(words.length / 2)).join(' '), l2 = words.slice(Math.ceil(words.length / 2)).join(' ');
                if (l2) { c.fillText(l1, x, 142); c.fillText(l2, x, 192); } else c.fillText(l1, x, 167); };
            nm(home, 174, hc); nm(away, W - 174, ac);
            c.fillStyle = '#ffffff'; c.font = '700 120px Teko, Impact, sans-serif'; c.fillText(score || 'VS', W / 2, 172);
            c.fillStyle = '#111827'; c.fillRect(W / 2 - 80, 268, 160, 64);
            c.fillStyle = '#f97316'; c.font = '600 54px Teko, Impact, sans-serif'; c.fillText(minute, W / 2, 302);
        }
        sc.tex.update(false);
    }

    function updateDecor() {
        const D = S.decor; if (!D) return;
        const t = now();
        if (D.pulse) {                                         // le fond du filet part vers l'arrière puis revient
            const e = (t - D.pulse.t0) / 1000, n = D.pulse.net;
            if (!n._p0) n._p0 = Float32Array.from(n.getVerticesData('position'));
            const p0 = n._p0, p = Float32Array.from(p0), end = e > 2.2, y0 = clamp(D.pulse.y, 0.2, 2.1), z0 = D.pulse.z, s = D.pulse.s;
            if (!end) {
                const push = 0.62 * Math.min(1, e / 0.07) * Math.exp(-2.4 * e), wave = 0.16 * Math.exp(-1.9 * e);
                for (let i = 0; i < p.length; i += 3) {
                    const dep = clamp(Math.abs(p0[i]) / 0.9, 0, 1); if (dep < 0.05) continue;     // le bord accroché aux poteaux ne bouge pas
                    const d2 = (p0[i + 1] - y0) * (p0[i + 1] - y0) + (p0[i + 2] - z0) * (p0[i + 2] - z0), d = Math.sqrt(d2), lo = p0[i + 1] < 0.05 ? 0.25 : 1;
                    p[i] += s * dep * lo * (push * Math.exp(-d2 / 1.1) + wave * Math.sin(e * 17 - d * 3.2) * Math.exp(-d * 0.35));
                    p[i + 1] += dep * lo * wave * 0.5 * Math.cos(e * 14 - d * 2.5);
                }
            }
            n.updateVerticesData('position', p);
            if (end) D.pulse = null;
        }
        if (D.cheer != null && D.crowd) {                      // tout le stade bondit ~5,5 s
            const e = (t - D.cheer) / 1000, amp = Math.max(0, 1 - e / 5.5);
            const jump = amp > 0 ? amp * 0.024 * Math.abs(Math.sin(e * 9)) : 0;
            D.crowd.forEach(x => { x.vOffset = jump; });
            const k0 = D.crowdK || 0.78, k = k0 + 0.16 * amp * (0.5 + 0.5 * Math.sin(e * 14));
            D.crowdMats.forEach(m => { m.emissiveColor.set(k, k, k); });
            if (amp <= 0) D.cheer = null;
        } else if (D.crowd) {
            // Hors but, le stade n'est plus figé (retour testeur : « pas vraiment vivant ») :
            // les ultras (tribune A) sautent au rythme des tambours, l'autre tribune
            // ondule plus doucement, et tout le monde se lève sur une occasion.
            const k = t / 1000;
            let rise = 0, riseSide = null;
            if (D.rise) {
                const e = (t - D.rise.t0) / 1000, dur = D.rise.big ? 2.2 : 1.5;
                if (e > dur) D.rise = null;
                else { rise = Math.sin(Math.PI * e / dur) * (D.rise.big ? 0.014 : 0.009); riseSide = D.rise.side; }
            }
            const drum = 0.0042 * Math.pow(Math.abs(Math.sin(k * Math.PI * 2.15)), 3);
            const sway = 0.0022 * (0.5 + 0.5 * Math.sin(k * 2.3 + 1.3));
            // la tribune de l'équipe qui attaque se lève plus haut que l'autre
            D.crowd[0].vOffset = drum + rise * (riseSide === 'A' ? 0.55 : 1);
            if (D.crowd[1]) D.crowd[1].vOffset = sway + rise * (riseSide === 'H' ? 0.55 : 1);
            if (rise) { const kk = (D.crowdK || 0.78) + rise * 4; D.crowdMats.forEach(m => m.emissiveColor.set(kk, kk, kk)); }
            else if (D.lit) D.crowdMats.forEach(m => m.emissiveColor.set(D.crowdK || 0.78, D.crowdK || 0.78, D.crowdK || 0.78));
            D.lit = !!rise;
        }
        // la nuit, des flashs de téléphones crépitent dans les tribunes (coupés si le
        // garde-fou de fluidité a allégé les effets ou sur petit téléphone)
        if (S.fx && !S.fx.light && !S.lowEnd && (S.theme || {}).flood && t > (D.nextFlash || 0)) {
            D.nextFlash = t + 500 + Math.random() * 600;
            const zs = Math.random() < 0.5 ? -1 : 1, BZ = PITCH_H / 2 + 6.5, depth = 3 + Math.random() * 7;
            try {
                burst({ x: (Math.random() * 2 - 1) * 26, y: 3 + depth * 0.7, z: zs * (BZ + depth), w: 22, d: 1.5, h: 1, cap: 4, burst: 1 + ((Math.random() * 3) | 0), add: true,
                    c1: new S.B.Color4(1, 1, 1, 1), s0: 0.35, s1: 0.6, l0: 0.05, l1: 0.11, dur: 0.15,
                    d1: new S.B.Vector3(0, 0, 0), d2: new S.B.Vector3(0, 0, 0), p0: 0, p1: 0 });
            } catch (e) {}
        }
        if (D.screen) drawScreen(D.screen, t);
        if (D.flags && D.flags.length) { const k = t / 1000; D.flags.forEach(f => { f.m.rotation.y = Math.sin(k * f.sp + f.ph) * 0.7; f.m.rotation.x = Math.sin(k * f.sp * 1.7 + f.ph) * 0.08; }); }
        // panneaux LED : les publicités défilent lentement
        if (D.boardsTex) { const dt = Math.min(0.1, (t - (D.lastT || t)) / 1000); D.boardsTex.uOffset = (D.boardsTex.uOffset + dt * 0.035) % 1; }
        D.lastT = t;
    }

    function buildBall() {
        const B = S.B, scene = S.scene;
        const d = 0.3;                                                       // un peu plus gros que le vrai (0,22 m) pour rester lisible
        // Texture équirectangulaire d'un vrai ballon (icosaèdre tronqué) : 12 pentagones noirs,
        // 20 hexagones blancs et les coutures entre panneaux, calculés une seule fois.
        const TW = S.lowEnd ? 256 : 512, TH = TW / 2;
        const tx = new B.DynamicTexture('ballTex', { width: TW, height: TH }, scene, true);
        const c = tx.getContext(), cached = S._ballImg && S._ballImg.width === TW, img = cached ? S._ballImg : c.createImageData(TW, TH), px = img.data;
        const ph = (1 + Math.sqrt(5)) / 2, nz = (v) => { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; };
        const pent = [], hex = [];
        [[0, 1, ph], [0, -1, ph], [0, 1, -ph], [0, -1, -ph]].forEach(([a, b2, c2]) => { pent.push(nz([a, b2, c2]), nz([b2, c2, a]), nz([c2, a, b2])); });
        for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) hex.push(nz([x, y, z]));
        [[0, 1 / ph, ph], [0, -1 / ph, ph], [0, 1 / ph, -ph], [0, -1 / ph, -ph]].forEach(([a, b2, c2]) => { hex.push(nz([a, b2, c2]), nz([b2, c2, a]), nz([c2, a, b2])); });
        const cen = pent.map(v => [v, 1]).concat(hex.map(v => [v, 0]));
        if (!cached) for (let yy = 0; yy < TH; yy++) {
            const lat = (yy + 0.5) / TH * Math.PI, sl = Math.sin(lat), cl = Math.cos(lat);
            for (let xx = 0; xx < TW; xx++) {
                const lon = (xx + 0.5) / TW * Math.PI * 2, v = [sl * Math.cos(lon), cl, sl * Math.sin(lon)];
                let b1 = -2, b2 = -2, k1 = 0;
                for (let q = 0; q < 32; q++) {
                    const w = cen[q][0], dd = w[0] * v[0] + w[1] * v[1] + w[2] * v[2];
                    if (dd > b1) { b2 = b1; b1 = dd; k1 = cen[q][1]; } else if (dd > b2) b2 = dd;
                }
                const seam = Math.acos(Math.min(1, b2)) - Math.acos(Math.min(1, b1)) < 0.035, o = (yy * TW + xx) * 4;
                const col = seam ? 150 : k1 ? 22 : 246;
                px[o] = col; px[o + 1] = col + (k1 && !seam ? 2 : 0); px[o + 2] = col + (k1 && !seam ? 6 : 0); px[o + 3] = 255;
            }
        }
        S._ballImg = img;
        c.putImageData(img, 0, 0); tx.update();
        const mat = new B.StandardMaterial('ballMat', scene);
        mat.diffuseTexture = tx; mat.specularColor = new B.Color3(0.45, 0.45, 0.45); mat.specularPower = 42;
        mat.emissiveColor = new B.Color3(0.3, 0.3, 0.3);
        S.ball = B.CreateSphere('ball', { diameter: d, segments: S.lowEnd ? 14 : 20 }, scene);
        S.ball.material = mat; S.ball.isPickable = false; S.ballY0 = d / 2;

        // traînée des frappes : quelques fantômes du ballon de plus en plus pâles
        const tm = new B.StandardMaterial('trailMat', scene);
        tm.disableLighting = true; tm.emissiveColor = new B.Color3(1, 1, 1); tm.alpha = 0.22; tm.disableDepthWrite = true;
        S.trail = { pts: [], meshes: [] };
        for (let k = 0; k < 6; k++) {
            const g = B.CreateSphere('trail' + k, { diameter: d * (0.92 - k * 0.11), segments: 6 }, scene);
            const mk = tm.clone('trailMat' + k); mk.alpha = 0.26 - k * 0.04; g.material = mk;
            g.isPickable = false; g.isVisible = false; S.trail.meshes.push(g);
        }

        // ombre du ballon : tache douce (et non plus un disque net), qui s'élargit et pâlit quand il monte
        const st = new B.DynamicTexture('ballShTex', { width: 64, height: 64 }, scene, true), sc2 = st.getContext();
        const sg = sc2.createRadialGradient(32, 32, 0, 32, 32, 32);
        sg.addColorStop(0, 'rgba(0,0,0,1)'); sg.addColorStop(0.5, 'rgba(0,0,0,0.6)'); sg.addColorStop(1, 'rgba(0,0,0,0)');
        sc2.fillStyle = sg; sc2.fillRect(0, 0, 64, 64); st.hasAlpha = true; st.update();
        const sm = new B.StandardMaterial('shadowMat', scene);
        sm.disableLighting = true; sm.emissiveColor = new B.Color3(0, 0, 0); sm.diffuseColor = new B.Color3(0, 0, 0);
        sm.diffuseTexture = st; sm.useAlphaFromDiffuseTexture = true; sm.alpha = 0.5; sm.disableDepthWrite = true;
        S.shadowMat = sm;
        S.ballShadow = B.CreateDisc('ballShadow', { radius: 0.3, tessellation: 14 }, scene);
        S.ballShadow.rotation.x = Math.PI / 2; S.ballShadow.material = sm; S.ballShadow.position.y = 0.02; S.ballShadow.isPickable = false;

        // anneau sous le porteur du ballon
        const rt = new B.DynamicTexture('ringTex', { width: 128, height: 128 }, scene, true);
        const rc = rt.getContext();
        rc.clearRect(0, 0, 128, 128); rc.strokeStyle = '#fde047'; rc.lineWidth = 9;
        rc.beginPath(); rc.arc(64, 64, 52, 0, Math.PI * 2); rc.stroke(); rt.update(); rt.hasAlpha = true;
        const rm = new B.StandardMaterial('ringMat', scene);
        rm.diffuseTexture = rt; rm.useAlphaFromDiffuseTexture = true; rm.disableLighting = true; rm.emissiveColor = new B.Color3(1, 0.9, 0.3);
        S.ring = B.CreateDisc('ring', { radius: 1.05, tessellation: 24 }, scene);
        S.ring.rotation.x = Math.PI / 2; S.ring.material = rm; S.ring.position.y = 0.03; S.ring.isPickable = false;
    }

    // ---- Joueurs --------------------------------------------------------
    // Os dont on amplifie le mouvement au sprint (poids : jambes plein, bras un peu moins)
    const STRIDE_BONES = [['LeftUpLeg', 1], ['RightUpLeg', 1], ['LeftLeg', 0.9], ['RightLeg', 0.9], ['LeftArm', 0.7], ['RightArm', 0.7], ['LeftForeArm', 0.6], ['RightForeArm', 0.6]];
    // Après les animations, à chaque image : rotation = repos x (écart au repos)^k. Coût : 8 quaternions par joueur.
    function strideAmp() {
        const Q = S.B.Quaternion, I = S._qI || (S._qI = Q.Identity()), d = S._qD || (S._qD = new Q()), o = S._qO || (S._qO = new Q());
        ['H', 'A'].forEach(k => S.players[k].forEach(P => {
            if (!P || P.gone || !P.amp || !(Math.abs((P.stride || 1) - 1) > 0.01)) return;
            const short = P.stride < 1;
            for (const a of P.amp) {
                if (short && !a.leg) continue;
                const q = a.b.rotationQuaternion; if (!q) continue;
                a.inv.multiplyToRef(q, d);
                Q.SlerpToRef(I, d, 1 + (P.stride - 1) * a.w, o);
                a.rest.multiplyToRef(o, q);
            }
        }));
    }
    // CONDUITE : la jambe qui avance va chercher le ballon. Cuisse et tibia pivotent juste ce qu'il faut pour que la
    // pointe arrive dessus (45 cm au plus), en douceur. Un seul joueur, celui qui a le ballon. Calcul dans le
    // repère du parent : il reste juste même si le modèle est en miroir.
    // GESTES BALLE AU PIED (1er janv. 2027) : le ballon suit un trajet dans le repère du joueur et le pied qui le joue y est
    // posé. Par geste : ballon [ms, devant m, côté de sortie m], pieds [pied (1 = côté de sortie), début, fin, dessus ?],
    // buste [ms, inclinaison vers le côté de sortie].
    const TK = {
        croqueta: { ms: 430, b: [[0, 0.44, -0.24], [80, 0.44, -0.24], [230, 0.46, 0.24], [300, 0.5, 0.24], [430, 0.72, 0.2]], f: [[-1, 0, 130], [1, 180, 400]], l: [[0, -0.05], [150, 0.2], [430, 0]] },
        elastico: { ms: 480, b: [[0, 0.46, 0], [60, 0.46, -0.05], [210, 0.52, -0.4], [350, 0.5, 0.3], [480, 0.68, 0.34]], f: [[-1, 0, 370]], l: [[0, 0], [190, -0.24], [360, 0.2], [480, 0]] },
        passement: { ms: 640, b: [[0, 0.52, 0.02], [420, 0.56, 0.02], [470, 0.54, 0.05], [640, 0.72, 0.34]], f: [[-1, 0, 400, 2], [1, 440, 620]], l: [[0, 0], [260, -0.26], [420, -0.2], [600, 0.16], [640, 0.1]] },
        serpentin: { ms: 1010, b: [[0, 0.46, -0.16], [60, 0.46, -0.16], [250, 0.48, 0.2], [310, 0.46, 0.2], [520, 0.48, -0.2], [580, 0.46, -0.2], [790, 0.48, 0.2], [850, 0.48, 0.2], [1010, 0.7, -0.1]], f: [[-1, 0, 130], [1, 200, 380], [-1, 470, 650], [1, 740, 930]], l: [[0, 0], [150, 0.18], [420, -0.18], [690, 0.18], [930, -0.16], [1010, 0]] },
        stopgo: { ms: 540, b: [[0, 0.5, 0.06], [120, 0.34, 0.06], [350, 0.34, 0.06], [540, 0.8, 0.1]], f: [[1, 0, 300, 1], [-1, 340, 500]], l: [[0, 0], [540, 0]] },
        semelle: { ms: 560, b: [[0, 0.58, 0.04], [70, 0.58, 0.04], [320, 0.2, 0.1], [380, 0.24, 0.16], [560, 0.56, 0.44]], f: [[1, 0, 310, 1], [-1, 350, 520]], l: [[0, 0], [300, -0.12], [480, 0.18], [560, 0]] }
    };
    const tkAt = (K, u) => { let i = 1; while (i < K.length - 1 && u > K[i][0]) i++; const a = K[i - 1], b = K[i]; let w = clamp((u - a[0]) / (b[0] - a[0]), 0, 1); w = w * w * (3 - 2 * w); return a.slice(1).map((v, j) => v + (b[j + 1] - v) * w); };
    // geste en cours : position du ballon, ou null
    function tkNow(P, t) {
        const k = P.tk; if (!k) return null;
        const D = TK[k.k], u = (t - k.t0) * (k.sp || 1); if (u > D.ms) { P.tk = null; return null; }
        const o = tkAt(D.b, u), sx = Math.sin(P.yaw), sz = Math.cos(P.yaw), q = o[1] * k.s;
        return { D, u, s: k.s, x: P.x + sx * o[0] + sz * q, z: P.z + sz * o[0] - sx * q, sx, sz };
    }
    function footReach() {
        const rp = S.rp && S.rp.go ? S.rp.tkP : null, P = S.rp ? rp : S.attachP, RB = S.rp ? S.ball.position : S.rb;
        if (!P || P.gone || P.rest || !RB || (S.rp ? !P.tk : RB.H !== P || !(S.attach > 0.3) || (!P._cp2 && !P.tk) || P.gs)) { if (S._fr) S._fr.w = [0, 0]; return; }
        const V = S.B.Vector3, M = S.B.Matrix, Q = S.B.Quaternion, fr = S._fr && S._fr.P === P ? S._fr : (S._fr = { P, w: [0, 0], t: 0 });
        const t = now(), dt = Math.min(0.05, Math.max(0.001, (t - (fr.t || t)) / 1000)); fr.t = t;
        const hs = P.spd || 0, sx = Math.sin(P.yaw), sz = Math.cos(P.yaw), dx = hs > 0.7 ? P.vx / hs : sx, dz = hs > 0.7 ? P.vz / hs : sz;
        const tg = fr.T || (fr.T = new V()), inv = fr.M || (fr.M = new M()), busy = P.once && t < P.once.until && !P.once.drib && !P.once.turn, K = tkNow(P, t);
        ['Left', 'Right'].forEach((side, k) => {
            const b = n => P.bones.get('mixamorig:' + side + n), up = b('UpLeg'), lo = b('Leg'), ft = b('Foot'), toe = b('ToeBase');
            if (!up || !lo || !ft || !toe || !up.rotationQuaternion || !lo.rotationQuaternion) return;
            const chain = [], top = up.parent; for (let n = top; n; n = n.parent) chain.push(n);
            for (let i = chain.length - 1; i >= 0; i--) chain[i].computeWorldMatrix(true);
            const upd = () => { up.computeWorldMatrix(true); lo.computeWorldMatrix(true); ft.computeWorldMatrix(true); toe.computeWorldMatrix(true); };
            upd();
            const p = toe.getAbsolutePosition(), bx = RB.x - dx * 0.1, bz = RB.z - dz * 0.1;
            const gx = bx - p.x, gz = bz - p.z, sw = (P._cp2 && P._cp2['s' + k]) || 0; let d = Math.hypot(gx, gz), ex = gx, ez = gz, ty = 0;
            const fwd = gx * dx + gz * dz, since = t - (RB.t || 0);
            let want = !busy && hs > 0.7 && sw > -0.3 && since > 150 && d < 0.75 && fwd > -0.2 && p.y < 0.55 ? clamp((0.75 - d) / 0.3, 0, 1) : 0;
            if (K) {
                // pied du geste : sur le ballon, sur son dessus (semelle), ou en cercle autour (passement)
                want = 0;
                for (const f of K.D.f) if ((f[0] * K.s > 0 ? 1 : 0) === k && K.u >= f[1] - 40 && K.u <= f[2]) {
                    want = 1; const q = clamp((K.u - f[1]) / (f[2] - f[1]), 0, 1);
                    let af = -0.1, as = f[0] * 0.05; ty = 0.1;
                    if (f[3] === 1) { af = -0.03; as = 0; ty = 0.27; }
                    if (f[3] === 2) { const an = -0.5 + q * 3.3; af = Math.sin(an) * 0.3 - 0.06; as = -Math.cos(an) * -f[0] * 0.3; ty = 0.1 + Math.sin(Math.PI * q) * 0.2; }
                    as *= K.s; ex = K.x + K.sx * af + K.sz * as - p.x; ez = K.z + K.sz * af - K.sx * as - p.z; d = Math.hypot(ex, ez);
                }
            }
            fr.w[k] += (want - fr.w[k]) * (1 - Math.exp(-dt * (want > fr.w[k] ? 22 : 12)));
            const w = fr.w[k]; if (w < 0.02 || d < 0.02) return;
            const m = Math.min(1, (ty ? 0.8 : 0.45) / d) * w;
            tg.set(p.x + ex * m, p.y + ((ty || Math.max(0.07, Math.min(p.y, 0.14 + (RB.y || 0)))) - p.y) * w, p.z + ez * m);
            // 1. genou : la longueur de la jambe ; 2. hanche : sa direction
            const bend = (node, tip) => {
                node.parent.getWorldMatrix().invertToRef(inv);
                const o = node.position, e = V.TransformCoordinates(tip.getAbsolutePosition(), inv).subtract(o), g = V.TransformCoordinates(tg, inv).subtract(o);
                const le = e.length(), lg = g.length(); if (le < 1e-5 || lg < 1e-5) return;
                const ax = V.Cross(e, g), c = clamp(V.Dot(e, g) / (le * lg), -1, 1), al = ax.length(); if (al < 1e-7) return;
                const a = Math.min(Math.acos(c), ty ? 1.1 : 0.7);
                Q.RotationAxis(ax.scale(1 / al), a).multiplyToRef(node.rotationQuaternion, node.rotationQuaternion);
                upd();
            };
            for (let i = 0; i < 2; i++) { bend(lo, toe); bend(up, toe); }
            fr.d = Math.hypot(toe.getAbsolutePosition().x - RB.x, toe.getAbsolutePosition().z - RB.z);
        });
    }
    function makePlayer(tag, modelKey, isGK) {
        const B = S.B, scene = S.scene;
        const cont = S.containers[modelKey];
        const inst = cont.instantiateModelsToScene(n => n, false);
        const root = inst.rootNodes[0];
        const holder = new B.TransformNode('holder_' + tag, scene);
        root.parent = holder;
        if (!/^staff:/.test(modelKey) && modelKey !== REF_MODEL) {
            let h = 0; for (let i = 0; i < tag.length; i++) h = (h * 31 + tag.charCodeAt(i)) >>> 0;
            const tall = 0.95 + (h % 11) / 100, broad = 0.96 + ((h >>> 4) % 9) / 100;   // ±5 % de taille, ±4 % de carrure
            holder.scaling.set(broad, tall, broad);
        }
        const meshes = root.getChildMeshes(false);
        meshes.forEach(m => { m.alwaysSelectAsActiveMesh = true; m.isPickable = false; });
        const bones = new Map(root.getChildTransformNodes(false).map(n => [n.name, n]));
        const amp = STRIDE_BONES.map(([n, w]) => { const b = bones.get('mixamorig:' + n); return b && b.rotationQuaternion ? { b, w, leg: /Leg/.test(n), rest: b.rotationQuaternion.clone(), inv: B.Quaternion.Inverse(b.rotationQuaternion) } : null; }).filter(Boolean);
        // Os dans une texture : évite la limite d'uniformes des GPU de téléphone d'entrée de gamme.
        if (S.engine.webGLVersion >= 2) inst.skeletons.forEach(sk => { sk.useTextureToStoreBoneMatrices = true; });
        const shadow = B.CreateDisc('sh_' + tag, { radius: 0.5, tessellation: 12 }, scene);
        shadow.rotation.x = Math.PI / 2; shadow.material = S.shadowMat; shadow.position.y = 0.025; shadow.isPickable = false;
        shadow.isVisible = false;                           // ombres : voir updateShadows()
        const own = isCoach(modelKey);
        // staff des cinématiques : teint du pays de votre club. Le banc est traité par applyKits.
        if (/^staff:/.test(modelKey) && !own && modelKey !== 'staff:arbitre' && !/^(co|st|pp)[HA]/.test(tag) && S.glbBytes[modelKey]) {
            const band = clubBand(window.app && app.userClubName);
            if (band) teamMaterial(modelKey, null, null, band).then(r => { meshes.forEach(m => { if (!m.isDisposed()) m.material = r.mat; }); }).catch(() => {});
        }
        const P = {
            tag, model: modelKey, isGK, holder, root, meshes, bones, amp, stride: 1, shadow, groups: new Map(),
            cur: null, prev: null, fade: 1, fadeDur: 0.25, clip: '', once: null,
            x: 0, z: 0, px: 0, pz: 0, lsx: 0, lsz: 0, sx: 0, sz: 0, vx: 0, vz: 0, spd: 0, yaw: 0, off: [0, 0], init: false,
            faceUntil: 0, faceYaw: 0, celeb: null
        };
        holder._aecmP = P; 
        // votre coach : visage, coiffure et tenue choisis, dans toutes les scènes (banc : voir applyKits)
        if (own && !/^co[HA]$/.test(tag)) P.dressed = dressCoach(P, coachSpec());
        // au repos (hors champ, ou une image sur deux au banc) : squelette laissé tel quel
        inst.skeletons.forEach(sk => {
            const prep = sk.prepare; let done = false, fast = null, n = 0;
            sk.prepare = function (force) {
                if (P.rest && done) return; done = true;
                if (fast && !S.frzOff) { const id = S.scene.getRenderId(); if (!force && this._currentRenderId === id) return; this._currentRenderId = id; fast(); return; }
                const r = prep.apply(this, arguments);
                if (fast === null && ++n > 2) fast = fastBones(sk) || false;
                return r;
            };
        });
        return P;
    }

    // Squelette calculé d'un trait : mêmes formules que le moteur (rotation x échelle + place, puis parent, puis pose de départ),
    // sans ses dizaines de petites vérifications par os. Au premier passage, le résultat est comparé au sien : au moindre écart, on garde le sien.
    function fastBones(sk) {
        try {
            const bs = sk.bones, n = bs.length, out = sk._transformMatrices, tx = sk._transformMatrixTexture;
            if (sk.needInitialSkinMatrix || !out || (sk.isUsingTextureForMatrices && !tx)) return null;
            const par = bs.map(b => b.getParent() ? bs.indexOf(b.getParent()) : -1), F = new Float32Array(n * 16), I = new Float32Array(n * 16), at = bs.map((b, i) => b._index === null ? i : b._index);
            if (par.some((p, i) => p >= i) || bs.some(b => !b._linkedTransformNode || !b._linkedTransformNode.rotationQuaternion)) return null;
            const nodes = bs.map(b => b._linkedTransformNode); bs.forEach((b, i) => { const m = b.getAbsoluteInverseBindMatrix().m; for (let k = 0; k < 16; k++) I[i * 16 + k] = m[k]; });
            const run = o => {
                for (let i = 0; i < n; i++) {
                    const N = nodes[i], q = N.rotationQuaternion, p = N.position, s = N.scaling, x = q.x, y = q.y, z = q.z, w = q.w, x2 = x + x, y2 = y + y, z2 = z + z;
                    const xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2, sx = s.x, sy = s.y, sz = s.z, f = i * 16, a = par[i] * 16;
                    const m0 = (1 - (yy + zz)) * sx, m1 = (xy + wz) * sx, m2 = (xz - wy) * sx, m4 = (xy - wz) * sy, m5 = (1 - (xx + zz)) * sy, m6 = (yz + wx) * sy, m8 = (xz + wy) * sz, m9 = (yz - wx) * sz, m10 = (1 - (xx + yy)) * sz, px = p.x, py = p.y, pz = p.z;
                    F[f + 15] = 1;
                    if (a < 0) { F[f] = m0; F[f + 1] = m1; F[f + 2] = m2; F[f + 4] = m4; F[f + 5] = m5; F[f + 6] = m6; F[f + 8] = m8; F[f + 9] = m9; F[f + 10] = m10; F[f + 12] = px; F[f + 13] = py; F[f + 14] = pz; }
                    else for (let c = 0; c < 3; c++) {
                        const A = F[a + c], B = F[a + 4 + c], C = F[a + 8 + c];
                        F[f + c] = m0 * A + m1 * B + m2 * C; F[f + 4 + c] = m4 * A + m5 * B + m6 * C; F[f + 8 + c] = m8 * A + m9 * B + m10 * C; F[f + 12 + c] = px * A + py * B + pz * C + F[a + 12 + c];
                    }
                    const t = at[i] * 16; if (t < 0) continue;
                    for (let c = 0; c < 3; c++) {
                        const A = F[f + c], B = F[f + 4 + c], C = F[f + 8 + c];
                        o[t + c] = I[f] * A + I[f + 1] * B + I[f + 2] * C; o[t + 4 + c] = I[f + 4] * A + I[f + 5] * B + I[f + 6] * C;
                        o[t + 8 + c] = I[f + 8] * A + I[f + 9] * B + I[f + 10] * C; o[t + 12 + c] = I[f + 12] * A + I[f + 13] * B + I[f + 14] * C + F[f + 12 + c];
                    }
                    o[t + 3] = o[t + 7] = o[t + 11] = 0; o[t + 15] = 1;
                }
            };
            const T = new Float32Array(out.length); T.set(out); run(T);
            let d = 0; for (let i = 0; i < T.length; i++) d = Math.max(d, Math.abs(T[i] - out[i]));
            (S.fbStat || (S.fbStat = { ok: 0, non: 0, ecart: 0 }))[d < 0.002 ? 'ok' : 'non']++; S.fbStat.ecart = Math.max(S.fbStat.ecart, d);
            if (!(d < 0.002)) return null;
            return () => { const o = sk._transformMatrices, t = sk._transformMatrixTexture; run(o); if (t) t.update(o); };
        } catch (e) { return null; }
    }

    // Gestes « sur place » (modèle FGA) : tacles, chute, relevé et ciseau contiennent un déplacement
    // du bassin (jusqu'à 2 m). Joué tel quel, le corps glissait EN PLUS du déplacement du joueur
    // (tacle qui part à côté, peu naturel), puis le relevé repartait de l'origine : le corps sautait
    // ou sortait de sa silhouette (retour testeur : « le corps des joueurs disparaît »). On garde la
    // hauteur du bassin (la chute), on retire l'avancée : c'est la simulation qui déplace le joueur.
    const IN_PLACE = /^(soccer_tackle|soccer_tackle_1|soccer_tackle_2|soccer_tackle_3|soccer_trip|standing_up|fallen_idle|scissor_kick)(_m)?$/;
    // Bibliothèques « build_more » (tools/mocap/build_more.py, 5 déc. 2026) : anim_ball (Google Research
    // Football, domaine public : passes, centres, frappes, têtes, contrôles, arrêts du gardien, glissés,
    // chutes), anim_mirror (gestes d'un seul pied rejoués de l'autre : « _m »), anim_contact (chutes et
    // contacts) et anim_body (CMU / Mixamo : échauffement, gestes, réactions). Leur index anim_more.json
    // (tools/mocap/more_index.py) donne pour chaque clip : [durée s, contact s, avancée m, côté m (+ = sa
    // gauche), ballon côté m]. Les clips sont « sur place » : le trajet retiré est rendu par le jeu.
    const MORE = {};
    // (les catalogues de gestes se remplissent sans rien déplier : voir rawLib)
    const baseClip = c => (c && c.endsWith('_m') ? c.slice(0, -2) : c);
    // gestes qui finissent au sol (glissés, chutes, tête plongeante) : rien d'autre avant le relevé
    const GROUND = /^((soccer_tackle|soccer_trip|fallen_idle|standing_up|x_retourne|scissor_kick)(_m)?|g_sliding_.*|g_trip_trip_t3_.*|g_shot_sprint_000_headerdive(_m)?|m2_(sweep_fall|tripping|tripping_2)(_m)?)$/;
    function contactOf(clip) {
        if (CONTACT[clip] != null) return CONTACT[clip];
        const b = baseClip(clip);
        if (CONTACT[b] != null) return CONTACT[b];
        const m = MORE[clip];
        return m && m[1] != null ? m[1] : null;
    }
    // un geste GRF selon l'allure du joueur (sur place, au trot, lancé)
    function byPace(P, idle, walk, sprint) { return P.spd > 3.6 ? sprint : P.spd > 1.2 ? walk : idle; }
    function inPlace(g) {
        for (const ta of g.targetedAnimations) {
            if (!/Hips$/.test(ta.target.name) || ta.animation.targetProperty !== 'position') continue;
            const ks = ta.animation.getKeys();
            if (!ks.length) continue;
            const x0 = ks[0].value.x, z0 = ks[0].value.z;
            ks.forEach(k => { k.value = new S.B.Vector3(x0, k.value.y, z0); });
            ta.animation.setKeys(ks);
        }
    }

    // Les clips mv_/cm_/jp_/co_ n'ont que des rotations : aucun ne disait à quelle hauteur est le bassin, qui
    // gardait donc celle du geste précédent. Un joueur coupé en plein saut continuait à courir en l'air, un
    // joueur relevé trop tôt courait enfoncé dans la pelouse (retour testeur : « ils s'envolent parfois »).
    // On leur ajoute la hauteur de repos, celle qui a servi à mesurer SKILL_LIFT. Staff (co_) : celle de l'attente.
    function restHips(g) {
        const tas = g.targetedAnimations, h = tas.find(t => /Hips$/.test(t.target.name));
        if (!h || tas.some(t => t.target === h.target && t.animation.targetProperty === 'position')) return;
        const v = h.target.position.clone();
        if (/^co_/.test(g.name)) v.set(0, 0.972, 0);
        const an = new h.animation.constructor('hipsRest', 'position', h.animation.framePerSecond, 1, 1);   // vecteur 3, en boucle (notre Babylon allégé n'expose pas B.Animation)
        an.setKeys([{ frame: g.from, value: v }, { frame: g.to, value: v.clone() }]);
        g.addTargetedAnimation(an, h.target);
    }

    // Les bibliothèques GRF (« g_ ») et CMU (« c2_ ») ont été converties demi-tour fait : le corps tournait
    // le dos au jeu pendant toute la passe, la frappe ou l'arrêt (mesuré sur 1 273 clips, 31 déc. 2026 ;
    // les autres bibliothèques sont dans le bon sens). On remet le bassin face au jeu, une fois, au chargement.
    const BACKWARD = /^(g_|c2_)/;
    // GESTES MAISON (2 janv. 2027, tools/mocap/gestes*.py) : 333 gestes originaux, et leur version de l'autre pied. Chacun
    // a son trajet et celui du ballon (anim_gestes.json) : la simulation suit le trajet, le ballon reste au pied.
    const GEST = {};
    const gestOf = (...k) => Object.keys(GEST).filter(c => k.includes(GEST[c].k));
    // joue un geste : H = direction de la course (rad), t0 = départ dans la simulation
    function playGeste(P, ev) {
        const g = ev.ges, e = GEST[baseClip(g.n)]; if (!e || !has(g.n)) return false;
        const H = Math.atan2(g.hx, -g.hy), m = MORE[g.n];
        { const id = recTag(P); if (id) recGesture({ kind: 'ges', side: id.side, idx: id.idx, ges: Object.assign({}, g, { e: null }) }); }
        S.noRec = true; let did = false;
        try { did = playOnce(P, g.n, g.sp, { fade: 0.14, turn: 1, max: (e.m[0] / g.sp) * 1000 - 60 }); } finally { S.noRec = false; }
        if (!did) return false;
        P.once.anchor = false; P.once.gl = null; P.once.turn = true; P.faceUntil = 0; P.hdRef = null; P.tk = null;
        P.tn = { clip: g.n, t0: now(), end: P.once.until, y: H, dy: angDiff(H, P.yaw), b0: m[5], b1: m[6] };
        P.gs = { n: g.n, e, s: g.s, t0: g.t0, sp: g.sp, H, x0: g.x0, y0: g.y0, z: g.z, hit: g.hit, ox: P.smx - wx(g.qx), oz: P.smz - wz(g.qy), o0: now() };
        S.gesStat = S.gesStat || {}; S.gesStat[g.n] = (S.gesStat[g.n] || 0) + 1;
        return true;
    }
    // où est le ballon du geste à l'instant t (repère du joueur affiché)
    function gsNow(P, t) {
        const G = P.gs; if (!G) return null;
        const u = (t - G.t0) / 1000 * G.sp; if (u > G.e.m[0] || P.clip !== G.n || (G.z && t > G.hit)) return null;
        const i = clamp(u * 15, 0, G.e.r.length / 2 - 1), a = Math.floor(i), b = Math.min(a + 1, G.e.r.length / 2 - 1), w = i - a, q = (A, n, k) => A[a * n + k] + (A[b * n + k] - A[a * n + k]) * w;
        const lx = (q(G.e.b, 3, 0) - q(G.e.r, 2, 0)) * -G.s, lz = q(G.e.b, 3, 2) - q(G.e.r, 2, 1), sx = Math.sin(G.H), sz = Math.cos(G.H);
        return { u, x: P.x + sx * lz + sz * lx, z: P.z + sz * lz - sx * lx, y: Math.max(0, q(G.e.b, 3, 1) - 0.11) };
    }
    function faceFront(g) {
        const tas = g.targetedAnimations.filter(t => /Hips$/.test(t.target.name));
        if (!tas.length) return;
        const B = S.B, par = tas[0].target.parent;
        let up = new B.Vector3(0, 1, 0);
        if (par) { par.computeWorldMatrix(true); up = B.Vector3.TransformNormal(up, B.Matrix.Invert(par.getWorldMatrix())); up.normalize(); }
        const q = B.Quaternion.RotationAxis(up, Math.PI);
        tas.forEach(ta => {
            const an = ta.animation, ks = an.getKeys();
            if (an.targetProperty === 'rotationQuaternion') ks.forEach(k => { k.value = q.multiply(k.value); });
            else if (an.targetProperty === 'position') ks.forEach(k => { const d = B.Vector3.Dot(k.value, up); k.value = up.scale(2 * d).subtract(k.value); });
            else return;
            an.setKeys(ks);
        });
    }

    function getGroup(P, clip) {
        let g = P.groups.get(clip);
        if (g) return g;
        const src = S.clips.get(clip);
        if (!src) return null;
        g = new S.B.AnimationGroup('a_' + P.tag + '_' + clip, S.scene);
        for (const ta of src.targetedAnimations) {
            const t = P.bones.get(ta.target.name);
            if (t) g.addTargetedAnimation(ta.animation, t);   // os absents ignorés (clone() planterait)
        }
        P.groups.set(clip, g);
        return g;
    }

    const has = clip => S.clips.has(clip);
    // Le geste finit-il au sol ? (bassin à la dernière image bien plus bas qu'à la première, mesuré dans
    // le clip) — plongeon du gardien, ciseau… Il faut alors se relever avec un vrai geste : un simple
    // fondu vers la course le faisait « léviter » de la pelouse jusqu'à la position debout.
    const LOW_END = {};
    function endsLow(clip) {
        if (clip in LOW_END) return LOW_END[clip];
        let r = false;
        try {
            const g = S.clips && S.clips.get(clip);
            const ta = g && g.targetedAnimations.find(t => /Hips$/.test(t.target.name) && t.animation.targetProperty === 'position');
            if (ta) { const ks = ta.animation.getKeys(); r = ks.length > 1 && ks[0].value.y > 0 && ks[ks.length - 1].value.y < ks[0].value.y * 0.55; }
        } catch (e) {}
        return (LOW_END[clip] = r);
    }
    // Instant (s) où le bassin commence à descendre (sous 85 % de sa hauteur de départ) : début de la chute
    function dropAt(clip) {
        try {
            const g = S.clips.get(clip);
            const ta = g && g.targetedAnimations.find(t => /Hips$/.test(t.target.name) && t.animation.targetProperty === 'position');
            if (!ta) return 0;
            const ks = ta.animation.getKeys(), y0 = ks[0].value.y, fps = ta.animation.framePerSecond || 30;
            const k = ks.find(k => k.value.y < y0 * 0.85);
            return k ? (k.frame - ks[0].frame) / fps : 0;
        } catch (e) { return 0; }
    }
    // un des clips disponibles, au hasard (variété des gestes)
    // (avec la version de l'autre pied quand anim_mirror l'a : « _m »)
    function withMirrors(list) {
        const ok = list.filter(has);
        for (let i = 0, n = ok.length; i < n; i++) if (has(ok[i] + '_m')) ok.push(ok[i] + '_m');
        return ok;
    }
    function pickClip(list) {
        const ok = withMirrors(list);
        return ok.length ? ok[Math.floor(Math.random() * ok.length)] : list[0];
    }
    // Côté vers lequel un geste de gardien emmène le corps, lu dans le clip lui-même (déplacement du
    // bassin) : +1 = vers sa droite, -1 = vers sa gauche, 0 = sur place. Le nœud racine des modèles
    // inverse l'axe x (échelle z -1 puis demi-tour), d'où le signe moins. Mesuré, pas deviné : avant,
    // les arrêts du corps et le plongeon de l'entraînement étaient tirés au hasard (mauvais côté une fois sur deux).
    const GK_SIDE = {};
    function clipSide(clip) {
        if (clip in GK_SIDE) return GK_SIDE[clip];
        let s = 0;
        const mo = MORE[clip];
        if (mo) {                                // clips « sur place » : côté lu dans l'index (trajet retiré, ou ballon)
            const d = Math.abs(mo[3]) > 0.4 ? mo[3] : (mo[4] != null && Math.abs(mo[4]) > 0.4 ? mo[4] : 0);
            if (d) return (GK_SIDE[clip] = -Math.sign(d));
        }
        try {
            const g = S.clips && S.clips.get(clip);
            const ta = g && g.targetedAnimations.find(t => /Hips$/.test(t.target.name) && t.animation.targetProperty === 'position');
            if (ta) {
                const ks = ta.animation.getKeys(), x0 = ks[0].value.x;
                let dx = 0; ks.forEach(k => { if (Math.abs(k.value.x - x0) > Math.abs(dx)) dx = k.value.x - x0; });
                s = Math.abs(dx) > 0.4 ? -Math.sign(dx) : 0;
            }
        } catch (e) {}
        return (GK_SIDE[clip] = s);
    }
    // parmi des gestes de gardien, un de ceux qui partent du côté voulu (sinon n'importe lequel)
    function pickSide(list, side) {
        const ok = withMirrors(list), want = ok.filter(c => clipSide(c) === side);
        const pool = want.length ? want : ok;
        return pool.length ? pool[Math.floor(Math.random() * pool.length)] : list[0];
    }
    // Ce joueur est-il le défenseur qui fait face au porteur adverse (entre 1,8 et 7 m, devant lui) ?
    function jockeying(P, x, z) {
        if (typeof MATCHSIM === 'undefined' || !MATCHSIM.ball || MATCHSIM.ball.fly || MATCHSIM.shotFly) return false;
        const b = MATCHSIM.ball, mySide = P.side || (/^H/.test(P.tag || '') ? 'H' : 'A');
        if (!b.side || b.side === mySide) return false;
        const C = S.players[b.side] && S.players[b.side][b.idx];
        if (!C || C.gone) return false;
        const dd = Math.hypot(C.x - x, C.z - z);
        if (dd < 1.8 || dd > 7) return false;
        // il regarde le porteur (moins de 60° d'écart) : sinon il court simplement vers lui
        return Math.abs(angDiff(P.yaw, Math.atan2(C.x - x, C.z - z))) < 1.05;
    }
    // côté (mètres, > 0 = à sa droite) d'un point par rapport à un joueur, selon où il regarde
    function sideOf(P, x, z) {
        const fy = P.faceUntil > now() ? P.faceYaw : P.yaw;
        return (x - P.x) * Math.cos(fy) - (z - P.z) * Math.sin(fy);
    }

    function clipSeconds(g) {
        const a = g.targetedAnimations[0] && g.targetedAnimations[0].animation;
        const fps = (a && a.framePerSecond) || 30;
        return (g.to - g.from) / fps;
    }

    // Instant (fraction du cycle) où le pied gauche est le plus en avant, mesuré sur chaque clip de
    // déplacement : en passant d'une course à une autre (avant → diagonale → pas chassé), le nouveau
    // clip reprend au même pas. Avant, il repartait d'un point au hasard et les pieds « sautaient ».
    // Table mesurée sur les clips eux-mêmes (pied d'appui, 60 images par foulée) :
    // [vitesse au sol m/s, direction de la course par rapport au corps (rad, + = sa droite), instant de l'appui gauche, foulées par clip].
    // Le pied posé recule exactement à cette vitesse : jouer le clip à la vraie vitesse et dans la vraie direction = il ne patine plus.
    const LOCO = { jog_forward: [2.67, 0.00, 0.36, 1], jog_forward_diagonal: [2.73, -0.80, 0.85, 1], jog_forward_diagonal_1: [2.86, 0.78, 0.92, 1], jog_forward_diagonal_2: [2.80, -0.79, 0.85, 1], jog_backward: [2.37, 3.13, 0.62, 1], jog_backward_diagonal: [2.22, 2.45, 0.18, 1], jog_backward_diagonal_2: [2.60, -2.37, 0.59, 1], jog_strafe_left: [3.09, -1.60, 0.58, 1], jog_strafe_right: [2.50, 1.60, 0.08, 1], gk_sidestep: [2.41, -1.57, 0.30, 1], gk_sidestep_2: [3.00, 1.57, 0.82, 1], mv_fast_run: [5.61, -0.14, 0.41, 1], mv_medium_run: [4.11, -0.05, 0.41, 1], mv_running_4: [4.05, 0.06, 0.39, 1], mv_running_8: [2.91, 0.00, 0.44, 1], mv_running_9: [3.96, 0.01, 0.48, 1], mv_sprint: [5.12, -0.05, 0.42, 1], mv_standard_run: [3.71, -0.12, 0.41, 1], mv_standing_sprint_forward: [5.35, -0.53, 0.43, 1], mv_two_cycle_sprint: [4.52, -0.12, 0.41, 2], mv_right_strafe: [3.21, 0.22, 0.49, 1], mv_left_strafe: [4.39, -0.27, 0.47, 1], m2_standard_walk: [1.54, -0.02, 0.57, 1], m2_walking_2: [1.66, 0.00, 0.62, 1], m2_walking_21: [1.12, 0.00, 0.47, 1], m2_unarmed_walk_forward: [0.96, 0.04, 0.45, 1], m2_walking_9: [0.62, 0.06, 0.89, 1], m2_slow_run: [2.92, -0.01, 0.39, 1], m2_run_forward_2: [3.52, 0.00, 0.39, 1], m2_run_forward_3: [3.00, 0.00, 0.35, 1], m2_walking_backward: [1.16, -3.14, 0.47, 1], m2_walking_backwards_5: [0.53, -3.03, 0.63, 1], m2_slow_jog_backwards: [1.52, -3.12, 0.63, 1], m2_running_backward: [2.85, 3.12, 0.59, 1], m2_walk_strafe_left: [0.57, -1.46, 0.41, 1], m2_walk_strafe_right: [0.59, 1.50, 0.47, 1], m2_left_strafe_walk: [2.00, -1.57, 0.58, 1], m2_right_strafe_walk: [2.00, 1.59, 0.56, 1], m2_standing_run_left: [3.46, -1.56, 0.53, 1], m2_standing_run_right_2: [3.96, 1.56, 0.51, 1] };
    // COURSES PERSONNELLES (2 janv. 2027, tools/mocap/courses_styles.py) : 13 styles en trot, course et sprint, plus la fatigue.
    Object.assign(LOCO, { r_droit_t: [2.92, -0.01, 0.39, 1], r_droit_c: [4.05, 0.06, 0.39, 1], r_droit_s: [5.61, -0.14, 0.41, 1], r_penche_t: [3.27, 0.0, 0.35, 1], r_penche_c: [4.44, 0.01, 0.48, 1], r_penche_s: [6.11, -0.05, 0.42, 1], r_genoux_t: [2.91, -0.01, 0.39, 1], r_genoux_c: [3.99, -0.12, 0.41, 1], r_genoux_s: [6.08, -0.14, 0.41, 1], r_talons_t: [2.58, 0.0, 0.35, 1], r_talons_c: [3.69, 0.01, 0.48, 1], r_talons_s: [5.61, -0.14, 0.41, 1], r_epaules_t: [2.92, -0.01, 0.39, 1], r_epaules_c: [3.96, 0.01, 0.48, 1], r_epaules_s: [5.12, -0.05, 0.42, 1], r_ample_t: [3.5, -0.01, 0.39, 1], r_ample_c: [4.46, -0.12, 0.41, 1], r_ample_s: [6.69, -0.14, 0.41, 1], r_serre_t: [3.0, 0.0, 0.35, 1], r_serre_c: [4.05, 0.06, 0.39, 1], r_serre_s: [5.12, -0.05, 0.42, 1], r_petitpas_t: [2.45, -0.01, 0.39, 1], r_petitpas_c: [2.75, 0.01, 0.48, 1], r_petitpas_s: [4.65, -0.14, 0.41, 1], r_ailes_t: [3.0, 0.0, 0.35, 1], r_ailes_c: [3.71, -0.12, 0.41, 1], r_ailes_s: [5.12, -0.05, 0.42, 1], r_bas_t: [2.92, -0.01, 0.39, 1], r_bas_c: [4.05, 0.06, 0.39, 1], r_bas_s: [5.61, -0.14, 0.41, 1], r_chaloupe_t: [3.0, 0.0, 0.35, 1], r_chaloupe_c: [3.71, -0.12, 0.41, 1], r_chaloupe_s: [5.12, -0.05, 0.42, 1], r_asym_t: [2.92, -0.01, 0.39, 1], r_asym_c: [3.96, 0.01, 0.48, 1], r_asym_s: [5.61, -0.14, 0.41, 1], r_nerveux_t: [2.86, 0.0, 0.35, 1], r_nerveux_c: [3.52, 0.06, 0.39, 1], r_nerveux_s: [4.41, -0.05, 0.42, 1], r_fatigue_t: [2.49, -0.01, 0.39, 1], r_fatigue_c: [3.01, 0.01, 0.48, 1], r_fatigue_s: [4.36, -0.14, 0.41, 1], r_droit_m: [1.54, -0.02, 0.57, 1], r_penche_m: [1.62, -0.02, 0.57, 1], r_genoux_m: [1.54, -0.02, 0.57, 1], r_talons_m: [1.54, -0.02, 0.57, 1], r_epaules_m: [1.54, -0.02, 0.57, 1], r_ample_m: [1.72, -0.02, 0.57, 1], r_serre_m: [1.54, -0.02, 0.57, 1], r_petitpas_m: [1.37, -0.02, 0.57, 1], r_ailes_m: [1.54, -0.02, 0.57, 1], r_bas_m: [1.54, -0.02, 0.57, 1], r_chaloupe_m: [1.54, -0.02, 0.57, 1], r_asym_m: [1.54, -0.02, 0.57, 1], r_nerveux_m: [1.48, -0.02, 0.57, 1], r_fatigue_m: [1.46, -0.02, 0.57, 1] });
    // Style -> ce qui y mène : notes (écart à la moyenne des 22) et postes.
    const RUNS = {
        droit: [{ pas: 1, def: 0.5 }, /^(DC|MDC|MC)$/], penche: [{ phy: 0.7, sho: 0.8 }, /^BT$/], genoux: [{ spd: 1.2 }, /^(LATD|LATG|BT|AT)$/], talons: [{ spd: 0.8, pas: 0.4 }, /^(MC|AILD|AILG)$/],
        epaules: [{ phy: 1.4 }, /^(DC|BT|AT)$/], ample: [{ spd: 0.7, phy: 0.7 }, /^(DC|BT|AT|LATD|LATG)$/], serre: [{ def: 0.8, pas: 0.4 }, /^(MDC|MC|LATD|LATG)$/], petitpas: [{ dri: 1.2, phy: -0.7 }, /^(MOC|AILD|AILG)$/],
        ailes: [{ dri: 0.8, spd: 0.7 }, /^(AILD|AILG)$/], bas: [{ pas: 1, spd: -0.5 }, /^(MOC|MC|DC)$/], chaloupe: [{ dri: 0.8, phy: 0.5 }, /^(MOC|BT|AT|AILD|AILG)$/], asym: [{ sho: 0.5, def: 0.4 }, /^(DC|MC|BT|AT)$/], nerveux: [{ def: 0.7, spd: 0.5, phy: -0.4 }, /^(LATD|LATG|MDC)$/]
    };
    // Le même joueur garde toujours la même course (tirage sur son nom) ; deux coéquipiers ne partagent un style que s'il n'en reste plus.
    function runStyles(side) {
        const T = MATCHSIM.team(side), key = T.p.map((q, i) => (T.names[i] || '') + (q.st ? 1 : 0)).join('|'), M = S.runSt || (S.runSt = {});
        if (M[side] && M[side].key === key) return M[side].l;
        const old = M[side] ? M[side].by : {}, by = {}, used = {}, all = ['H', 'A'].flatMap(k => MATCHSIM.team(k).p.map(q => q.st).filter(Boolean));
        const avg = {}; ['dri', 'def', 'pas', 'phy', 'spd', 'sho'].forEach(f => { const v = all.map(a => a[f]).filter(v => v != null); avg[f] = v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0; });
        const hash = s => { let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13; return (h >>> 0) / 4294967296; };
        const l = T.p.map((q, i) => {
            const nm = T.names[i] || side + i; if (old[nm] && !used[old[nm]]) { used[old[nm]] = 1; return (by[nm] = old[nm]); }      // remplacement : les autres ne changent pas de course
            let best = null, top = -1e9;
            for (const r in RUNS) { const [w, po] = RUNS[r]; let v = (po.test(q.slot || '') || po.test(q.role || '') ? 1 : 0) + hash(nm + r) * 1.5 - (used[r] || 0) * 9; if (q.st) for (const f in w) if (q.st[f] != null) v += w[f] * clamp((q.st[f] - avg[f]) / 10, -1.5, 1.5); if (v > top) { top = v; best = r; } }
            used[best] = (used[best] || 0) + 1; return (by[nm] = best);
        });
        M[side] = { key, l, by }; return l;
    }
    // n : rang de l'allure (2 marche, 3 trot, 4 course, 5-6 sprint) → la course du joueur, ou null (fichier pas encore lu, gardien)
    function ownRun(P, n) {
        if (n < 2 || P.isGK || !has('r_droit_c')) return null;
        const id = P.rid || (P.rid = recTag(P)); if (!id || typeof MATCHSIM === 'undefined' || !MATCHSIM.team) return null;
        const t = now(); if (!P.runAt || t < P.runAt || t - P.runAt > 3000) { P.runAt = t; const T = MATCHSIM.team(id.side), q = T && T.p[id.idx]; P.runSt = q ? runStyles(id.side)[id.idx] : null; P.tired = q && q.st && q.st.en != null ? q.st.en : 1; }
        if (P.tired < 0.5 && n < (P.tired < 0.35 ? 9 : 4)) return 'r_fatigue_' + ['m', 't', 'c', 's', 's'][n - 2];
        return P.runSt ? 'r_' + P.runSt + '_' + ['m', 't', 'c', 's', 's'][n - 2] : null;
    }
    const BANDS = {
        fwd: [[0.8, ['m2_walking_9', 'm2_unarmed_walk_forward']], [1.25, ['m2_walking_21', 'm2_unarmed_walk_forward']], [2.1, ['m2_standard_walk']],
            [3.3, ['jog_forward', 'm2_slow_run', 'm2_run_forward_3', 'mv_running_8']], [4.7, ['mv_standard_run', 'mv_running_9', 'mv_running_4', 'mv_medium_run', 'm2_run_forward_2']],
            [6, ['mv_sprint', 'mv_two_cycle_sprint', 'mv_standing_sprint_forward', 'mv_fast_run']], [99, ['mv_fast_run', 'mv_standing_sprint_forward', 'mv_sprint']]],
        back: [[0.8, ['m2_walking_backwards_5']], [1.35, ['m2_walking_backward']], [1.9, ['m2_slow_jog_backwards']], [99, ['jog_backward', 'm2_running_backward']]],
        left: [[1.1, ['m2_walk_strafe_left']], [2.5, ['m2_left_strafe_walk']], [99, ['jog_strafe_left', 'm2_standing_run_left']]],
        right: [[1.1, ['m2_walk_strafe_right']], [2.3, ['m2_right_strafe_walk']], [99, ['jog_strafe_right', 'm2_standing_run_right_2']]],
        gkL: [[1.1, ['m2_walk_strafe_left']], [99, ['gk_sidestep']]], gkR: [[1.1, ['m2_walk_strafe_right']], [99, ['gk_sidestep_2']]],
        fwdL: [[99, ['jog_forward_diagonal', 'jog_forward_diagonal_2']]], fwdR: [[99, ['jog_forward_diagonal_1']]],
        backR: [[99, ['jog_backward_diagonal']]], backL: [[99, ['jog_backward_diagonal_2']]]
    };
    // Choix de la foulée : allure (avec hystérésis) puis « sa » variante. Cadence et amplitude se partagent l'écart de vitesse.
    function locoPlay(P, g8, t, carrier) {
        const v = Math.min(P.spd || 0, 9.5);        // joueur reposé ailleurs d'un coup : la vitesse apparente dépasse toutes les allures
        let k = P.isGK && g8 === 'left' ? 'gkL' : P.isGK && g8 === 'right' ? 'gkR' : g8;
        if ((k === 'fwdL' || k === 'fwdR') && (v < 1.7 || v > (P.lk === 'fwd' ? 2.6 : 3.1))) k = 'fwd';       // vite en biais : il court franchement, avec sa foulée
        if (v < 1.5 && (k === 'backL' || k === 'backR')) k = 'back';
        const B = BANDS[k] || BANDS.fwd;
        let n = 0; while (v > B[n][0]) n++;
        if (P.lk === k && P.ln != null && P.ln !== n && B[P.ln]) {
            const lo = P.ln ? B[P.ln - 1][0] : 0, hi = B[P.ln][0];
            if ((v > lo * 0.84 && v < hi * 1.14) || (t - (P.lt || 0) < 600 && v < hi * 1.5)) n = P.ln;
        }
        if (P.lk !== k || P.ln !== n) { P.lk = k; P.ln = n; P.lt = t; }
        const c = (k === 'fwd' && ownRun(P, n)) || skillPick(P, B[n][1], k + n) || 'jog_forward', L = LOCO[c] || LOCO.jog_forward;
        const q = v / L[0], r = clamp(Math.pow(q, carrier ? 0.8 : 0.62), 0.6, 1.35);
        P.stride = clamp(q / r, 0.6, 1.35); P.tier = v > 4.7 ? 2 : v > 3.3 ? 1 : 0; P.dirA = L[1];
        play(P, c, true, r, 0.25);
    }
    function groupPhase(g) {
        const a = g && g.animatables && g.animatables[0];
        if (!a || g.to <= g.from) return null;
        const u = (a.masterFrame - g.from) / (g.to - g.from);
        return isFinite(u) ? ((u % 1) + 1) % 1 : null;
    }
    // Joue un clip en fondu depuis le clip courant.
    function play(P, clip, loop, speed, fade) {
        const g = getGroup(P, clip);
        if (!g) return null;
        if (P.cur === g) { if (Math.abs(g.speedRatio - speed) > 0.012) g.speedRatio = speed; return g; }      // (chaque réglage repasse sur tous les os)
        if (loop) (S.loopStat || (S.loopStat = {}))[clip] = (S.loopStat[clip] || 0) + 1;
        let ph = null;
        const LA = LOCO[P.clip], LB = LOCO[clip];
        if (loop && P.cur && LA && LB) {
            const u = groupPhase(P.cur);
            if (u != null) ph = ((u * LA[3] - LA[2] + LB[2]) % 1 + 1) % 1 / LB[3];
        }
        if (P.prev && P.prev !== P.cur) P.prev.stop();
        P.prev = P.cur; P.prevClip = P.clip; P.cur = g; P.clip = clip;
        P.fade = P.prev ? 0 : 1; P.fadeDur = fade || 0.22;
        g.start(loop, speed, g.from, g.to);
        if (loop) g.goToFrame(g.from + (ph != null ? ph : Math.random()) * (g.to - g.from));   // même pas, sinon cycles désynchronisés
        if (P.prev) P.prev.setWeightForAllAnimatables(1);
        g.setWeightForAllAnimatables(P.prev ? 0 : SOLO());
        return g;
    }

    // Instant du contact avec le ballon dans chaque geste (secondes, à vitesse 1), mesuré sur les
    // clips : pic de vitesse du pied, de la main ou de la tête. Sert à caler le geste sur le départ
    // réel du ballon — sans ça le ballon partait pendant la prise d'élan (gardien, touche, penalty).
    const CONTACT = {
        kick_soccerball: 0.10, kick_soccerball_1: 0.40, kick_soccerball_2: 0.40, soccer_pass: 0.45,
        strike_forward_jog: 0.45, soccer_penalty_kick: 0.75, scissor_kick: 0.75, throw_in: 1.58,
        header_soccerball: 0.85, header_soccerball_2: 0.52, soccer_header: 0.90, header: 0.48,
        x_retourne: 1.08,                                    // anim_extra : pieds au plus haut (≈ 2,7 m) à 1,08 s
        gk_drop_kick: 2.12, gk_pass: 0.28, gk_overhand_throw: 1.57,
        mv_chip: 0.47, mv_receive: 0.80,
        jp_talon_1: 1.37, jp_talon_2: 0.37, jp_drib_frappe_1: 1.6, jp_drib_frappe_2: 1.64, jp_drib_frappe_3: 1.57, jp_controle_frappe_1: 1.17, jp_controle_frappe_2: 1.17, jp_controle_frappe_3: 1.17, jp_passe_ext_1: 0.77, jp_passe_ext_2: 0.77, jp_passe_ext_3: 0.87, jp_passe_ext_4: 0.77, jp_passe_int_1: 0.8, jp_passe_int_2: 0.8, jp_passe_int_3: 0.77, jp_volee_1: 1.1, jp_volee_2: 0.97, jp_controle_1: 0.77, jp_controle_2: 0.84, jp_pk_feinte_1: 1.04, jp_pk_feinte_2: 1.04, jp_tete_1: 1.0, jp_coup_franc_1: 1.5, cm_frappe2: 2.53, cm_frappe3: 0.77, cm_frappe4: 2.10, cm_frappe5: 3.04
    };

    // Gestes de course déclenchés par le mouvement réel du joueur (la simulation décide, la 3D montre) :
    // virage brutal → feinte ou roulette pour le porteur, demi-tour pour les autres ; coup de frein → arrêt net.
    // Ballon au pied pendant un geste technique : au lieu d'une position calculée devant le joueur,
    // le ballon a sa propre petite physique (gravité, rebond, roulement) et rebondit sur le membre qui
    // le touche (pointe, cou-de-pied, talon, genou, tête), d'après la position réelle des os animés.
    // Une « laisse » douce le ramène devant le porteur entre deux touches ; les jongles visent le pied.
    const TOUCH = /^(jp_drib|jp_feinte|jp_talon|jp_jongle|jp_controle_\d|mv_dribble|kick_up_soccerball|stall_soccerball|kneeing_soccerball|header_soccerball|soccer_idle|receive_soccerball|mv_receive|soccer_spin|cm_feinte|cm_virage|cm_roulette|cm_zigzag)/;
    const JUGGLE = /^(jp_jongle|kick_up_soccerball|stall_soccerball|kneeing_soccerball|header_soccerball)/;
    const CARRY = /^(mv_dribble|soccer_idle|jp_drib_[abc])/;      // conduite et attente : le ballon suit les vraies touches de la conduite
    function touchSound(v) { try { if (!S.rp && !S.camHook && typeof SFX !== 'undefined' && SFX.touch) SFX.touch(v); } catch (e) {} }
    const CONTACTS = [['LeftToeBase', 0.07, 0], ['RightToeBase', 0.07, 0], ['LeftFoot', 0.08, 0], ['RightFoot', 0.08, 0],
        ['LeftLeg', 0.09, 0], ['RightLeg', 0.09, 0], ['Head', 0.11, 0.12]];
    function footBall(dt, H, b) {
        const M = MATCHSIM, R = S.ballY0 || 0.15, F = S.fb || (S.fb = { w: 0, x: 0, y: R, z: 0, vx: 0, vy: 0, vz: 0, H: null });
        const free = !b.fly && !(M.shotFly && (now() >= M.shotFly.t0 || M.shotFly.stay)) && !S.rp;
        const on = !!(H && !H.gone && free && H.clip && TOUCH.test(H.clip) && !(CARRY.test(H.clip) && !b.fixed) && (b.fixed ? JUGGLE.test(H.clip) : S.attach > 0.5));
        const bp = S.ball.position;
        if (on && (F.w <= 0 || F.H !== H)) { F.x = bp.x; F.y = bp.y; F.z = bp.z; F.vx = H.vx || 0; F.vz = H.vz || 0; F.vy = 0; F.H = H; H._cp = null; }
        F.w = clamp(F.w + (on ? 1 : -1) * dt / 0.25, 0, 1);
        const Q = F.H;
        if (F.w <= 0 || !Q || Q.gone || !free) { F.w = 0; return; }
        const h = Math.min(Math.max(dt, 0.008), 0.05);
        F.vy -= 9.8 * h; F.x += F.vx * h; F.y += F.vy * h; F.z += F.vz * h;
        if (F.y < R) { F.y = R; if (F.vy < 0) F.vy = F.vy < -0.8 ? -F.vy * 0.45 : 0; }
        const ground = F.y <= R + 0.01;
        if (ground) { const fr = Math.exp(-h * 1.6); F.vx *= fr; F.vz *= fr; }
        // gestes qui lèvent le ballon (jongles, talonnade) : le pied qui monte « cueille » le ballon d'un peu plus loin
        const lift = JUGGLE.test(Q.clip) || /^jp_talon/.test(Q.clip);
        const ahead = /^jp_talon/.test(Q.clip) ? 1.1 : lift ? 0.3 : 0.42;          // la talonnade le fait passer devant
        const tx = Q.x + Math.sin(Q.yaw) * ahead, tz = Q.z + Math.cos(Q.yaw) * ahead;     // juste devant lui
        const cp = Q._cp || (Q._cp = {});
        for (const [n, rc, up] of CONTACTS) {
            const bone = Q.bones.get('mixamorig:' + n); if (!bone) continue;
            const p = bone.getAbsolutePosition(), px = p.x, py = p.y + up, pz = p.z;
            const o = cp[n]; cp[n] = [px, py, pz];
            if (!o) continue;
            const ux = (px - o[0]) / h, uy = (py - o[1]) / h, uz = (pz - o[2]) / h;
            let dx = F.x - px, dy = F.y - py, dz = F.z - pz;
            const dd = Math.hypot(dx, dy, dz), lim = R + rc;
            const up1 = lift && uy > 0.9 && F.y < py + 0.3 && F.vy < uy && Math.hypot(dx, dz) < 0.45 + rc;
            if (!up1 && (dd >= lim || dd < 1e-4)) continue;
            if (up1) { const m = Math.hypot(dx * 0.3, 1, dz * 0.3); dx = dx * 0.3 / m; dy = 1 / m; dz = dz * 0.3 / m; }   // il passe le pied dessous
            else { dx /= dd; dy /= dd; dz /= dd; }
            if (!up1) { F.x = px + dx * lim; F.y = Math.max(R, py + dy * lim); F.z = pz + dz * lim; }   // cueilli : pas de saut de position
            const vn = (F.vx - ux) * dx + (F.vy - uy) * dy + (F.vz - uz) * dz;
            if (vn < 0) {                                       // le membre frappe le ballon : rebond (coefficient 0,5)
                F.vx -= 1.5 * vn * dx; F.vy -= 1.5 * vn * dy; F.vz -= 1.5 * vn * dz;
                if (up1) F.vy = Math.max(F.vy, 2.4 + uy * 0.4);       // jongle : la touche le relance franchement
                if (lift) F.vy = Math.min(F.vy, Math.sqrt(Math.max(0, 19.6 * (1.3 - F.y))));   // jamais plus haut que 1,3 m
                if (F.vy > 0.8) {                               // touche vers le haut : il retombe devant le joueur
                    F.vy = Math.min(F.vy, lift ? 3.8 : 4.6);              // jongle : 0,5 à 0,8 m de haut
                    const tf = 2 * F.vy / 9.8;
                    F.vx += ((tx - F.x) / tf + (Q.vx || 0) - F.vx) * 0.7; F.vz += ((tz - F.z) / tf + (Q.vz || 0) - F.vz) * 0.7;
                }
            }
        }
        if (ground) {                                           // au sol : il revient doucement dans les pieds
            const k = 1 - Math.exp(-h * 7);                     // 1.0.43 : retour au pied deux fois plus vif
            F.vx += ((tx - F.x) * 5 + (Q.vx || 0) - F.vx) * k; F.vz += ((tz - F.z) * 5 + (Q.vz || 0) - F.vz) * k;
        }
        const lx = F.x - Q.x, lz = F.z - Q.z, ld = Math.hypot(lx, lz);
        if (ld > 1.6) { F.x = Q.x + lx / ld * 1.6; F.z = Q.z + lz / ld * 1.6; }
        const w = F.w, nx = bp.x + (F.x - bp.x) * w, ny = bp.y + (F.y - bp.y) * w, nz = bp.z + (F.z - bp.z) * w;
        S.ball.rotation.x += (nz - bp.z) / 0.15; S.ball.rotation.z -= (nx - bp.x) / 0.15;
        bp.set(nx, ny, nz);
        S.ballShadow.position.x = nx; S.ballShadow.position.z = nz;
        S.bsx = nx; S.bsz = nz;
    }
    function skillPick(P, list, key) {
        if (!P['sk' + key]) {
            const ok = list.filter(has); if (!ok.length) return null;
            let h = 0; for (let i = 0; i < P.tag.length; i++) h = (h * 31 + P.tag.charCodeAt(i)) >>> 0;
            P['sk' + key] = ok[h % ok.length];                  // chaque joueur garde « sa » foulée
        }
        return P['sk' + key];
    }
    // GESTES QUI TOURNENT (1er janv. 2027) : crochets, demi-tours, contrôles orientés, passes et frappes en pivot. Chaque
    // clip a sa rotation mesurée (anim_more : buste au départ, à l'arrivée) : on prend, selon l'allure, celui dont
    // la rotation est la plus proche de l'angle voulu, et le corps finit dans le bon sens, sans pivoter sur place.
    const TURNS = {
        porteur: [/^g_(ballcontrol_idle_.*accel|movement_dribble)/, /^g_(movement_dribble|ballcontrol_walk)/, /^g_(ballcontrol_sprint|movement_dribble_\d+(_m)?$)/],
        course: [/^g_movement_idle_(0|1|angled)/, /^g_movement_walk/, /^g_movement_sprint/],
        controle: [/^g_(trap_idle_\d|ballcontrol_idle)/, /^g_(trap_walk_\d|ballcontrol_walk)/, /^g_(ballcontrol_sprint|trap_sprint_0)/],
        poitrine: [/^g_trap_idle_highballs_.*chest/, /^g_trap_walk_highballs_.*chest/, /^g_trap_(sprint|walk)_highballs_.*chest/],
        passe: [/^g_pass_idle_\d/, /^g_pass_walk_\d/, /^g_pass_(sprint_\d|dribble_180)/],
        longue: [/^g_highpass_idle_\d/, /^g_highpass_walk_\d/, /^g_highpass_(sprint|dribble|walk)_\d/],
        frappe: [/^g_shot_idle_\d/, /^g_shot_(walk|dribble)_/, /^g_shot_(sprint|dribble)_/]
    };
    const rotOf = c => { const m = MORE[c]; return m && m[5] != null ? angDiff(m[5], m[6]) : null; };
    function turnPool(k, lv) {
        const T = S.turnPools || (S.turnPools = {}), id = k + lv; if (T[id] && T[id].n === S.clips.size + (S.clips.todo ? S.clips.todo.size : 0)) return T[id].l;
        const re = TURNS[k][lv], l = Object.keys(MORE).filter(c => re.test(c) && !/slide|bicycle|lastditch|headerdive|header|stretch|throw/.test(c) && MORE[c][7] > 0.55 && has(c)).map(c => [c, rotOf(c)]);
        T[id] = { n: S.clips.size + (S.clips.todo ? S.clips.todo.size : 0), l }; return l;
    }
    function turnPick(P, k, want, tol) {
        const l = turnPool(k, P.spd > 4.6 ? 2 : P.spd > 1.4 ? 1 : 0); let bd = 9;
        const e = l.map(c => { const d = Math.abs(angDiff(c[1], want)); bd = Math.min(bd, d); return [c[0], d]; });
        if (bd > (tol || 0.4)) return null;
        const ok = e.filter(c => c[1] < bd + 0.16 && c[0] !== P.lastTurn); return ok.length ? ok[(Math.random() * ok.length) | 0][0] : null;
    }
    function playTurn(P, clip, speed, opts) {
        const m = MORE[clip], y = P.yaw;
        if (!playOnce(P, clip, speed, Object.assign({ fade: 0.1, turn: 1 }, opts))) return false;
        if (!(opts && opts.stay)) { P.once.anchor = false; P.once.gl = null; }
        P.once.turn = true; P.lastTurn = clip; P.faceUntil = 0; P.hdRef = null;
        P.tn = { clip, t0: now(), end: P.once.until, y, b0: m[5], b1: m[6] };
        S.turnStat = S.turnStat || {}; S.turnStat[clip] = (S.turnStat[clip] || 0) + 1;
        return true;
    }
    // où il veut aller (cible du moteur) : l'appel du pied part AVEC le changement de direction, pas après
    function wantsTurn(P, d, t) {
        if (t < (P.turnT || 0) || P.tk || P.tn || P.isGK || S.rp || S.camHook || P.faceUntil > t) return false;
        const id = recTag(P), sp = id && MATCHSIM.engine === 'fga' && MATCHSIM.team(id.side).p[id.idx]; if (!sp || !sp.ai || sp.lunge || sp.act) return false;
        const ax = wx(sp.ai.x) - P.x, az = wz(sp.ai.y) - P.z, al = Math.hypot(ax, az); if (al < (d.carrier ? 1.5 : 3.5)) return false;
        const a = angDiff(P.yaw, Math.atan2(ax, az)), m = Math.abs(a); if (m < (d.carrier ? 0.55 : 0.8)) return false;
        if (!d.carrier && ((P.gait && P.gait !== 'fwd') || (P.spd < 1.4 && !sp.ai.sprint))) return false;
        const c = turnPick(P, d.carrier ? 'porteur' : 'course', a); if (!c) { P.turnT = t + 300; return false; }
        P.turnT = t + (d.carrier ? 650 : 2200 + Math.random() * 1500);
        return playTurn(P, c, d.carrier ? 1.05 : 1.1, { max: 620 });
    }
    function skillEvents(P, d, t, velYaw, dt) {
        if (wantsTurn(P, d, t)) return true;
        if (P.isGK || S.rp || !has('mv_dribble')) return false;
        P.pk = Math.max(P.spd, (P.pk || 0) - dt * 3);           // vitesse de pointe récente
        if (P.spd > 1.4) { if (P.hdRef == null || t - P.hdT > 500) { P.hdRef = velYaw; P.hdT = t; } }
        else P.hdRef = null;
        if (t < (P.skillT || 0)) return false;
        const turn = P.hdRef != null ? angDiff(P.hdRef, velYaw) : 0, at = Math.abs(turn);   // > 0 : vers sa droite
        let clip = null, max = 900, sp = 1.1;
        if (at > 1.0 && P.spd > 1.6) {
            if (d.carrier && MATCHSIM.engine === 'fga' && at <= 2.3) {
                // moteur physique : les crochets sont de vrais dribbles (« drib ») ; ici, seul un
                // demi-tour balle au pied appelle une roulette
            } else if (d.carrier) {
                clip = at > 2.3 ? pickClip(turn > 0 ? ['cm_roulette_d'] : ['cm_roulette_g', 'cm_roulette_g2'])
                    : pickClip(turn > 0 ? ['cm_feinte_g_part_d', 'cm_virage_serre_d'] : ['cm_feinte_d_part_g', 'cm_virage_serre_g']);
                max = 1000; sp = 1.25;
            } else if (at > 2.6 && P.spd > 3.2 && Math.random() < 0.4) { clip = pickClip(['mv_running_turn_180', 'mv_change_direction', 'mv_sprint_turn', 'mv_running_to_turn']); max = 800; sp = 1.2; }
            // virage large en pleine course (sans ballon) : il s'incline dans la courbe
            else if (!d.carrier && at <= 1.8 && P.spd > 3.2 && Math.random() < 0.3) { clip = pickClip(turn > 0 ? ['cm_virage_large_d', 'mv_running_right_turn'] : ['cm_virage_large_g']); max = 900; sp = 1.15; }
            P.hdRef = velYaw; P.hdT = t;
        } else if (MATCHSIM.engine !== 'fga' && d.carrier && P.spd > 1.5 && Math.random() < dt * 0.35 && (S.players[/H\d+$/.test(P.tag) ? 'A' : 'H'] || []).some(Q => Q && !Q.gone && Math.hypot(Q.x - P.x, Q.z - P.z) < 3.2)) {
            // défenseur au contact : le porteur tente de l'éliminer (feinte de corps, crochet)
            const u = Math.random();
            clip = pickClip(u < 0.12 ? ['jp_talon_1', 'jp_talon_2'] : u < 0.5 ? ['jp_feinte_1', 'jp_feinte_2', 'jp_feinte_3', 'jp_feinte_4', 'jp_feinte_5']
                : u < 0.7 ? ['cm_feinte_g_part_d', 'cm_feinte_d_part_g'] : u < 0.85 ? ['cm_virage_serre_d', 'cm_virage_serre_g', 'cm_zigzag']
                : ['cm_course_stop_go', 'cm_course_stop_go2', 'cm_course_arret_repart', 'cm_course_arret_repart2', 'cm_course_arret_repart3', 'cm_course_arret_repart4', 'cm_course_arret_repart5', 'cm_course_arret_repart6']);   // changement de rythme
            max = /^jp_/.test(clip) ? 1500 : 1000; sp = /^jp_/.test(clip) ? 1.15 : 1.25;
        } else if (!d.carrier && P.pk > 5.2 && P.spd < 0.8 && t > (P.stopT || 0)) {
            // vrai coup de frein après un sprint (pas à chaque ralentissement : avant, plus de 100 freinages en 3 min)
            P.pk = 0; P.stopT = t + 9000;
            if (Math.random() < 0.3) { clip = pickClip(['mv_run_to_stop_3', 'cm_course_arret_brusque', 'cm_course_arret', 'cm_course_arret_net', 'cm_course_arret_brusque2', 'cm_course_arret2']); max = 850; sp = 1.15; }
        } else if (!d.carrier && P.pk > 2.6 && P.pk <= 5.2 && P.spd < 0.6 && t > (P.stopT || 0)) {
            // fin d'un trot : il pose les appuis (rarement, pour ne pas freiner à chaque arrêt)
            P.pk = 0; P.stopT = t + 12000;
            if (Math.random() < 0.15) { clip = pickClip(['cm_trot_arret', 'cm_trot_arret2']); max = 800; sp = 1.1; }
        }
        if (!clip || !has(clip)) return false;
        P.skillT = t + 4000 + Math.random() * 3000;
        playOnce(P, clip, sp, { fade: 0.14, max });
        return true;
    }

    // Ralenti fidèle : chaque geste joué en direct (tête, reprise de volée, ciseau, centre, contrôle,
    // plongeon…) est mémorisé avec son instant, puis rejoué tel quel. Avant, le ralenti ne savait
    // qu'« il y a eu un tir » et rejouait toujours la même frappe du pied.
    // La réalisation ne commence qu'après l'entrée du ballon : jusque-là on continue d'enregistrer
    // (avant, l'enregistrement s'arrêtait dès le but décidé, avant même la frappe — le ralenti
    // ratait l'action et finissait sur un ballon figé en l'air).
    // …et une fois le ballon au fond, la séquence du ralenti reste figée jusqu'à ce qu'il démarre
    // (sinon les images d'après la célébration repoussaient le but hors de la fenêtre du ralenti).
    function celLive() { return !!(S.recFreezeAt && now() >= S.recFreezeAt); }
    function recTag(P) { const m = P && /^([HA])(\d+)$/.exec(P.tag || ''); return m ? { side: m[1], idx: +m[2] } : null; }
    function offsideLine(x) {
        try {
            const B = S.B; if (!S.scene) return;
            let L = S.offL;
            if (!L || L.isDisposed() || L.getScene() !== S.scene) {
                L = S.offL = B.CreateGround('horsjeu', { width: 0.22, height: PITCH_H }, S.scene);
                const m = new B.StandardMaterial('horsjeuM', S.scene); m.emissiveColor = B.Color3.FromHexString('#f97316'); m.diffuseColor = new B.Color3(0, 0, 0); m.specularColor = new B.Color3(0, 0, 0); m.disableLighting = true;
                L.material = m; L.isPickable = false;
            }
            L.position.set(x, 0.035, 0); L.setEnabled(true);
            clearInterval(S.offT); const t0 = performance.now(); L.visibility = 0.9;
            S.offT = setInterval(() => { const a = performance.now() - t0; if (a > 2600 || L.isDisposed()) { clearInterval(S.offT); if (!L.isDisposed()) L.setEnabled(false); } else if (a > 1900) L.visibility = 0.9 * (2600 - a) / 700; }, 60);
        } catch (e) { console.warn('[3D] hors-jeu', e); }
    }
    function recGesture(e) {
        if (S.noRec || S.rp || S.camHook || celLive() || !S.rec) return;
        (S.rec.gest || (S.rec.gest = [])).push(Object.assign({ t: now() }, e));
    }
    const TRAVEL = /^(jog_|transition|strike_forward_jog|gk_sidestep|jp_drib_[abc]|jp_feinte|cm_(demarrage|course|virage|roulette|feinte|zigzag|depart|trot|defense)|mv_(idle_to_sprint|running|sprint|change_direction|run_to_stop|turn_to_running|standard_run|medium_run|fast_run|two_cycle|standing_sprint|jogging|dribble|defender|left_strafe|right_strafe|strafe))/;
    // Pied de frappe : chaque geste ci-dessous a été mesuré (pointe de pied la plus rapide). Les autres frappent du droit ;
    // « _m » est toujours l'autre pied. Le joueur prend son pied fort, parfois le faible s'il est à l'aise des deux.
    const LEFT_KICK = new Set(['kick_soccerball','g_highpass_dribble_000','g_highpass_idle_000_long','g_highpass_idle_020','g_pass_walk_000','g_pass_idle_090','g_pass_sprint_045','g_pass_sprint_090','g_shot_dribble_090_zidane','g_shot_idle_020','g_shot_sprint_010_close','g_shot_sprint_010_short_bit_longer','g_shot_sprint_030','g_shot_walk_010_short','g_shot_walk_010_short_bit_longer']);
    const KICK = /^(kick_soccerball|soccer_pass|strike_forward|mv_chip|cm_frappe|jp_drib_frappe|jp_controle_frappe|jp_passe|g_pass_(idle|walk|sprint)_0|g_shot_(idle|walk|sprint|dribble)_0|g_highpass_(idle|walk|dribble)_0|gk_drop_kick)/;
    function byFoot(P, clip) {
        const id = recTag(P), q = id && typeof MATCHSIM !== 'undefined' && MATCHSIM.team && MATCHSIM.team(id.side), st = q && q.p[id.idx] && q.p[id.idx].st;
        if (!st || !st.foot) return clip;
        const base = baseClip(clip), is = LEFT_KICK.has(base) !== (base !== clip) ? 'L' : 'R';
        const want = Math.random() < [0, 0.02, 0.05, 0.1, 0.2, 0.4][st.weak || 3] ? (st.foot === 'L' ? 'R' : 'L') : st.foot;
        if (is === want) return clip;
        const alt = base === clip ? clip + '_m' : base;
        return has(alt) ? alt : clip;
    }
    // Coup de pied arrêté : les derniers centimètres de l'élan amènent le pied d'appui à côté du ballon
    // (avant : le geste figeait le tireur 1,5 à 2,3 m derrière, et le ballon partait tout seul).
    function kickAlign(P, bx, by, tx, ty, ms, max) {
        if (!P.once || P.once.freeze || P.once.gl) return;
        const X = wx(bx), Z = wz(by), ux = wx(tx) - X, uz = wz(ty) - Z, L = Math.hypot(ux, uz) || 1;
        const dx = X - ux / L * KICK_BACK - P.x, dz = Z - uz / L * KICK_BACK - P.z;
        if (Math.hypot(dx, dz) < max) { P.once.anchor = true; P.once.gl = { dx, dz, ms, t0: now() }; }
    }
    const KICK_BACK = 0.45;
    function playOnce(P, clip, speed, opts) {
        opts = opts || {};
        if (opts.hit != null && !opts.foot && !S.rp && KICK.test(clip) && !/header|throw|knee|chest/.test(clip)) { clip = byFoot(P, clip); opts = Object.assign({}, opts, { foot: 1 }); }
        { const id = recTag(P); if (id) recGesture({ kind: 'clip', side: id.side, idx: id.idx, clip, speed, opts: Object.assign({}, opts) }); }
        // Au sol (tacle glissé, fauché, retourné) : aucun autre geste avant de s'être relevé.
        // Avant, le tacleur couché « jouait » la passe qui suit son tacle : il se redressait d'un
        // coup puis retombait — vu de loin, un joueur qui tombe tout seul (retour testeur).
        if (P.once && now() < P.once.until && GROUND.test(P.clip || '')
            && !/^(fallen_idle|standing_up)$/.test(clip)) return false;
        const g = getGroup(P, clip);
        if (!g) return false;
        if (P.cur === g) { g.stop(); P.cur = null; }        // permet de rejouer le même geste
        const fresh = play(P, clip, false, speed, opts.fade || 0.1);
        if (!fresh) return false;
        (S.animStat || (S.animStat = {}))[clip] = (S.animStat[clip] || 0) + 1;     // relevé des gestes joués (Match3D._fx.anims())
        // opts.hit = dans combien de ms le ballon part réellement : le geste démarre de façon à ce que
        // le contact tombe à ce moment-là (la prise d'élan trop longue est raccourcie).
        let skip = 0;
        const ct = opts.hit != null ? contactOf(clip) : null;
        if (ct != null) {
            const fps = (g.targetedAnimations[0] && g.targetedAnimations[0].animation.framePerSecond) || 30;
            skip = Math.max(0, ct - (opts.hit / 1000) * speed);
            skip = Math.min(skip, Math.max(0, (g.to - g.from) / fps - 0.2));
            if (skip > 0) g.goToFrame(g.from + skip * fps);
        }
        const ts = S.rp ? 1 : (S.scene && S.scene.animationTimeScale) || 1;      // (ralenti : toute l'horloge ralentit, voir rpClock)
        // opts.hold : le geste suivant d'un enchaînement (chute → au sol → relevé, retourné → relevé) est
        // prévu à heure fixe ; si le clip finit avant, le joueur garde sa dernière pose (au sol) jusque-là.
        // Retour testeur (« break dance en l'air, suspendu ») : avant, entre deux gestes, il se remettait
        // debout en course une fraction de seconde puis retombait — le corps tournoyait entre deux poses.
        const dur = Math.max(Math.min((clipSeconds(g) - skip) / speed * (opts.frac || 1) * 1000, opts.max || 1e9), opts.hold || 0) / ts;
        // Retour testeur (« des joueurs flottent sans raison ») : un geste joué SUR PLACE (passe, frappe,
        // contrôle, tête, jongle, réaction, célébration, gestes du gardien…) laissait le corps suivre la
        // simulation, et le joueur glissait sur la pelouse jambes immobiles. Désormais il reste posé
        // (« anchor ») et rejoint ensuite sa place en courant ; seuls les gestes qui contiennent
        // eux-mêmes une course (TRAVEL) suivent le déplacement pendant qu'ils se jouent.
        P.once = { until: now() + dur, freeze: !!opts.freeze, anchor: !opts.freeze && !TRAVEL.test(clip), x: P.x, z: P.z };
        // glissade : le corps file sur la pelouse pendant le geste (déplacement rendu au clip joué sur place)
        if (opts.glide) P.once.gl = { dx: opts.glide.dx, dz: opts.glide.dz, ms: opts.glide.ms / ts, t0: now() };
        else {
            // clips build_more joués sur place : on leur rend leur trajet. Geste en pleine course (plus de
            // 0,8 m vers l'avant) : il suit simplement la simulation ; sinon (plongeon, petit pas d'appui)
            // le corps glisse du trajet mesuré, dans le repère du joueur (droite = (cos, -sin)).
            const mo = MORE[clip], fw = mo ? mo[2] : 0, sd = mo ? mo[3] : 0;
            if (mo && Math.hypot(fw, sd) > 0.25) {
                if (!opts.freeze && Math.abs(fw) > 0.8 && Math.abs(sd) < 0.5) P.once.anchor = false;
                else {
                    const y = P.faceUntil > now() ? P.faceYaw : P.yaw, k = Math.min(1, (opts.max || 1e9) / Math.max(1, (mo[0] - skip) / speed * 1000));
                    P.once.gl = { dx: (fw * Math.sin(y) - sd * Math.cos(y)) * k, dz: (fw * Math.cos(y) + sd * Math.sin(y)) * k, ms: Math.max(150, (mo[0] - skip) / speed * 1000 * Math.min(1, k)) / ts, t0: now() };
                }
            }
        }
        return true;
    }

    // Calage au sol des animations captées (mv_/cm_/jp_) : elles n'ont pas de mouvement vertical du bassin,
    // si bien que, jambes fléchies, les pieds flottaient au-dessus de la pelouse (jusqu'à 19 cm). Pour chaque
    // clip, build_skills.py mesure la hauteur du pied le plus bas pendant les appuis : on abaisse le corps
    // d'autant (mélangé pendant les fondus). Un décalage fixe par clip, et non image par image : la phase en
    // l'air de la course est conservée, et le pied ne s'enfonce plus à la réception.
    const SKILL_LIFT = { mv_change_direction: 0.115, mv_cheering: 0.03, mv_chip: 0.052, mv_defender: 0.121, mv_dribble: 0.018, mv_fast_run: 0.021, mv_idle_to_sprint: 0.117, mv_jogging_stumble: 0.01, mv_left_strafe: 0.094, mv_medium_run: 0.09, mv_rallying: 0.038, mv_receive: 0.03, mv_right_strafe: 0.042, mv_run_to_stop_3: 0.028, mv_running_4: 0.054, mv_running_8: 0.053, mv_running_9: 0.077, mv_running_right_turn: 0.135, mv_running_to_turn: 0.053, mv_running_turn_180: 0.117, mv_sprint: 0.065, mv_sprint_turn: 0.128, mv_standard_run: 0.107, mv_standing_cheering_2: 0.014, mv_standing_sprint_forward: 0.06, mv_strafe_6: 0.085, mv_turn_to_running: 0.064, mv_two_cycle_sprint: 0.084, mv_victory: 0.042, cm_frappe: 0.069, cm_frappe2: 0.072, cm_frappe3: 0.078, cm_frappe4: 0.074, cm_frappe5: 0.076, cm_frappe6: 0.078, cm_course_arret_brusque: 0.06, cm_course_arret_brusque2: 0.078, cm_course_croisee: 0.03, cm_virage_serre_g: 0.151, cm_virage_large_d: 0.096, cm_virage_large_g: 0.099, cm_roulette_g: 0.127, cm_roulette_g2: 0.151, cm_roulette_d: 0.121, cm_feinte_g_part_d: 0.088, cm_feinte_d_part_g: 0.146, cm_defense_course: 0.096, cm_defense_arret: 0.125, cm_defense_arret_d: 0.191, cm_defense_arret_g: 0.169, cm_zigzag: 0.145, cm_depart_arrete: 0.117, cm_virage_serre_d: 0.159, cm_demarrage_trot: 0.057, cm_demarrage_trot2: 0.059, cm_trot_arret: 0.03, cm_trot_arret2: 0.031, cm_demarrage: 0.056, cm_demarrage2: 0.067, cm_demarrage3: 0.045, cm_course_arret: 0.087, cm_course_arret2: 0.11, cm_course_arret_net: 0.038, cm_course_virage_d: 0.069, cm_course_arret_repart: 0.042, cm_course_arret_repart2: 0.04, cm_course_stop_go: 0.04, cm_course_stop_go2: 0.039, cm_course_arret_repart3: 0.029, cm_course_arret_repart4: 0.043, cm_course_arret_repart5: 0.04, cm_course_arret_repart6: 0.032, cm_demarrage4: 0.085, jp_drib_a1: 0.029, jp_drib_a2: 0.011, jp_drib_a3: 0.01, jp_drib_a4: 0.019, jp_drib_a5: 0.016, jp_drib_a6: 0.027, jp_drib_a7: 0.046, jp_drib_a8: 0.022, jp_drib_b1: 0.02, jp_drib_b2: 0.027, jp_drib_b3: 0.021, jp_drib_b4: 0.025, jp_drib_b5: 0.027, jp_drib_b6: 0.04, jp_drib_b7: 0.051, jp_drib_b8: 0.037, jp_drib_c2: -0.021, jp_drib_c3: -0.014, jp_drib_c4: 0.014, jp_drib_c5: 0.022, jp_drib_c7: 0.021, jp_drib_c8: 0.034, jp_feinte_1: 0.087, jp_feinte_2: 0.072, jp_feinte_3: 0.041, jp_feinte_4: 0.032, jp_feinte_5: 0.025, jp_talon_1: 0.02, jp_talon_2: 0.029, jp_drib_frappe_1: 0.024, jp_drib_frappe_2: 0.045, jp_controle_frappe_1: 0.03, jp_controle_frappe_2: 0.021, jp_controle_frappe_3: 0.013, jp_passe_ext_1: -0.01, jp_passe_ext_3: -0.015, jp_volee_1: 0.032, jp_volee_2: -0.029, jp_controle_2: 0.069, jp_jongle_1: 0.016, jp_jongle_2: 0.019, jp_jongle_4: 0.015, jp_pk_feinte_1: 0.025, jp_pk_feinte_2: 0.034, jp_coup_franc_1: 0.031 };
    function groundFeet(P, dt) {
        if (!P.root) return;
        if (P.rootY0 == null) P.rootY0 = P.root.position.y;
        const a = SKILL_LIFT[baseClip(P.clip)] || 0, b = P.prev ? (SKILL_LIFT[baseClip(P.prevClip)] || 0) : a;
        const f = P.prev ? clamp(P.fade, 0, 1) : 1;
        P.gOff = -(a * f + b * (1 - f));
        P.root.position.y = P.rootY0 + P.gOff;          // en unités du modèle, comme la mesure
    }
    // un seul geste en cours : écrit directement sur les os (-1), sans passer par le mélangeur ; il n'y a rien à mélanger
    const SOLO = () => S.soloOff ? 1 : -1;
    function stepFade(P, dt) {
        if (P.fade >= 1) return;
        P.fade = Math.min(1, P.fade + dt / P.fadeDur);
        if (P.cur) P.cur.setWeightForAllAnimatables(P.fade >= 1 ? SOLO() : P.fade);
        if (P.prev) {
            if (P.fade >= 1) { P.prev.stop(); P.prev = null; }
            else P.prev.setWeightForAllAnimatables(1 - P.fade);
        }
    }

    // ═══ BANCS DE TOUCHE : staff et remplaçants ══════════════════════════════
    // Modèles du staff : personnages statiques auxquels on a greffé le squelette des joueurs
    // (3d/staff/*.glb) — ils jouent donc les mêmes animations. Les poses qui n'existent dans aucune
    // animation (assis, bras levés, mains sur la tête) sont obtenues en orientant les os à la main,
    // à partir de l'image 5 de « soccer_idle ».
    const STAFF_KEYS = ['coach_costume', 'adjoint_polo', 'adjoint_survet', 'medecin', 'kine', 'prepa_physique'];
    const BENCH_CREW = {
        H: { coach: 'coach_costume', seated: ['adjoint_polo', 'medecin', 'kine'] },
        A: { coach: 'coach_costume', seated: ['adjoint_survet', 'kine', 'medecin'] }
    };
    const SEAT_TOP = 0.45, SIT_DROP = 0.87;          // assise du banc ; hauteur du bassin debout
    const HZB = PITCH_H / 2;
    function benchGeo(side) {                         // mêmes coordonnées que le décor (buildStadium)
        const x0 = side === 'H' ? -17 : 6;
        return { x0, x1: x0 + 11, seatZ: HZB + 3.2, areaZ: HZB + 2.3, mid: x0 + 5.5,
                 near: side === 'H' ? x0 + 11 : x0 };   // bout du banc côté ligne médiane
    }
    function seatPos(side, k) { const g = benchGeo(side); return { x: g.x0 + 0.8 + k * 0.94, z: g.seatZ - 0.03 }; }

    function clearPose(P) {
        if (P.poseG) { try { P.poseG.stop(); } catch (e) {} P.poseG = null; }
        P.posed = null;
    }
    // pose = 'sit' | 'up' | 'head' | 'clap' | 'stand', ou une liste ('sit' + 'clap' = applaudir assis)
    const CLAP = [75, -20, 40, 70, 40];            // épaule x, y, z, avant-bras x, z (trouvés par recherche : mains jointes devant la poitrine)
    const qAx = (ax, deg) => S.B.Quaternion.RotationAxis(ax === 'x' ? new S.B.Vector3(1, 0, 0) : ax === 'y' ? new S.B.Vector3(0, 1, 0) : new S.B.Vector3(0, 0, 1), deg * Math.PI / 180);
    function setPose(P, pose) {
        const poses = Array.isArray(pose) ? pose : [pose];
        P.groups.forEach(g => { try { g.stop(); } catch (e) {} });
        P.cur = null; P.prev = null; P.fade = 1; P.once = null;
        const g = getGroup(P, 'soccer_idle');
        if (!g) return;
        g.start(false, 1, g.from, g.to); g.goToFrame(g.from + 5); g.pause();
        P.poseG = g; P.posed = poses.join('+');
        const bone = n => P.bones.get('mixamorig:' + n);
        // bases (pose de départ) pour les mouvements recalculés à chaque image
        P.baseQ = {};
        ['Head', 'Spine1', 'LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm'].forEach(n => { const t = bone(n); if (t && t.rotationQuaternion) P.baseQ[n] = t.rotationQuaternion.clone(); });
        const r = (n, ax, deg) => { const t = bone(n); if (t && t.rotationQuaternion) t.rotationQuaternion = t.rotationQuaternion.multiply(qAx(ax, deg)); };
        poses.forEach(ps => {
            if (ps === 'sit') { r('LeftUpLeg', 'x', 80); r('RightUpLeg', 'x', 80); r('LeftLeg', 'x', -85); r('RightLeg', 'x', -85); }
            else if (ps === 'up') { r('LeftArm', 'x', -120); r('RightArm', 'x', -120); }
            else if (ps === 'head') { r('LeftArm', 'x', -150); r('RightArm', 'x', -150); r('LeftForeArm', 'x', -90); r('RightForeArm', 'x', -90); }
        });
        P.clapping = poses.indexOf('clap') >= 0;
        P.liveHead = poses.indexOf('sit') >= 0 || poses.indexOf('clap') >= 0;
        if (P.clapping) clapFrame(P, 0);
    }
    // applaudissements : les bras s'ouvrent et se referment (~4 battements par seconde)
    function clapFrame(P, t) {
        const B = P.baseQ; if (!B.LeftArm || !B.RightArm) return;
        const o = Math.sin(t * 0.026) * 13;
        const set = (n, q) => { const b = P.bones.get('mixamorig:' + n); if (b) b.rotationQuaternion = q; };
        set('LeftArm', B.LeftArm.multiply(qAx('x', CLAP[0])).multiply(qAx('y', CLAP[1])).multiply(qAx('z', CLAP[2] + o)));
        set('RightArm', B.RightArm.multiply(qAx('x', CLAP[0])).multiply(qAx('y', -CLAP[1])).multiply(qAx('z', -CLAP[2] - o)));
        if (B.LeftForeArm) set('LeftForeArm', B.LeftForeArm.multiply(qAx('x', CLAP[3])).multiply(qAx('z', CLAP[4])));
        if (B.RightForeArm) set('RightForeArm', B.RightForeArm.multiply(qAx('x', CLAP[3])).multiply(qAx('z', -CLAP[4])));
    }
    // vivant : la tête suit le ballon, le buste respire
    function liveFrame(P, t, bx, bz) {
        const B = P.baseQ; if (!B) return;
        if (B.Head) {
            const rel = clamp(angDiff(P.yaw, Math.atan2(bx - P.x, bz - P.z)), -1, 1);
            P.headYaw = (P.headYaw || 0) + (-rel * 57.3 - (P.headYaw || 0)) * 0.08;
            const h = P.bones.get('mixamorig:Head'); if (h) h.rotationQuaternion = B.Head.multiply(qAx('y', P.headYaw));
        }
        if (B.Spine1) {
            const sp = P.bones.get('mixamorig:Spine1');
            if (sp) sp.rotationQuaternion = B.Spine1.multiply(qAx('x', Math.sin(t * 0.0021 + (P.phase || 0)) * 1.6));
        }
        if (P.clapping) clapFrame(P, t);
    }
    function placeSit(b) {
        const P = b.P;
        setPose(P, 'sit');
        P.holder.position.set(b.seat.x, SEAT_TOP - SIT_DROP * P.holder.scaling.y, b.seat.z);
        P.holder.rotation.set(0, Math.PI, 0);
        P.x = b.seat.x; P.z = b.seat.z; P.yaw = Math.PI;
        b.st = 'sit';
    }
    function standAt(b, x, z) {
        const P = b.P;
        clearPose(P);
        P.holder.position.set(x, 0, z); P.holder.rotation.x = 0;
        P.x = x; P.z = z;
        play(P, 'soccer_idle', true, 1, 0.2);
        b.st = 'stand';
    }

    async function buildBench() {
        if (S.bench) return;                          // tous les appareils, sans exception
        try {
            await Promise.all(STAFF_KEYS.map(async k => {
                if (!S.containers['staff:' + k]) S.containers['staff:' + k] = await loadContainer(ROOT + 'staff/' + k + '.glb');
            }));
        } catch (e) { console.warn('[3D] staff indisponible', e); return; }
        const nSubs = 7;
        const bench = { H: null, A: null, all: [] };
        ['H', 'A'].forEach(side => {
            const g = benchGeo(side), crew = BENCH_CREW[side];
            const mk = (role, P, seat) => { const b = { P, side, role, seat, st: 'sit', path: [], until: 0, next: 0 }; P.side = side; P.phase = Math.random() * 6.28; bench.all.push(b); return b; };
            // sièges : le staff au bout côté ligne médiane, les remplaçants ensuite
            const order = []; for (let k = 0; k < 11; k++) order.push(k);
            if (side === 'H') order.reverse();
            const coach = mk('coach', makePlayer('co' + side, 'staff:' + crew.coach, false), null);
            const staff = crew.seated.map((m, i) => mk('staff', makePlayer('st' + side + i, 'staff:' + m, false), seatPos(side, order[i])));
            const subs = [];
            for (let i = 0; i < nSubs; i++) {
                const gk = i === nSubs - 1;
                subs.push(mk('sub', makePlayer('sb' + side + i, gk ? GK_SUB[side] : OUTFIELD_MODELS[(i + 1) % OUTFIELD_MODELS.length], gk), seatPos(side, order[crew.seated.length + i])));
            }
            const prepa = mk('prepa', makePlayer('pp' + side, 'staff:prepa_physique', false), null);
            coach.home = { x: g.mid + (side === 'H' ? 2 : -2), z: g.areaZ };
            prepa.home = { x: side === 'H' ? g.x0 - 1.3 : g.x1 + 1.3, z: g.seatZ - 0.9 };
            bench[side] = { coach, staff, subs, prepa };
        });
        S.bench = bench;
        resetBench();
    }

    // Tout le monde à sa place (début de match)
    function resetBench() {
        const bench = S.bench; if (!bench) return;
        S.subQ = []; S.subbing = null;
        bench.all.forEach(b => {
            b.path = []; b.until = 0; b.react = null; b.crossed = true; b.called = false; b.P.enter = null; b.P.holder.setEnabled(true);
            if (b.seat) placeSit(b);
            else { standAt(b, b.home.x, b.home.z); b.P.yaw = Math.PI; b.P.holder.rotation.y = Math.PI; }
            b.next = now() + 4000 + Math.random() * 8000;
        });
    }

    // Réactions : but marqué / encaissé, grosse occasion manquée
    // Gestes des entraîneurs (bibliothèque anim_coach) : un geste, puis éventuellement d'autres à la suite
    const COACH_IDLE = ['co_standing_idle', 'co_weight_shift', 'co_look_away_gesture'];
    function coachIdle(P) {
        const ok = COACH_IDLE.filter(has);
        if (!ok.length) { play(P, 'soccer_idle', true, 1, 0.35); return; }
        if (P.idleClip == null || Math.random() < 0.35) P.idleClip = ok[(Math.random() * ok.length) | 0];
        play(P, P.idleClip, true, 1, 0.4);
    }
    function coachGesture(b, list, t) {
        const clips = list.filter(has); if (!clips.length) return false;
        const clip = clips[0], g = getGroup(b.P, clip); if (!g) return false;
        clearPose(b.P); b.P.holder.position.y = 0;
        play(b.P, clip, false, 1, 0.25);
        b.react = { kind: 'anim', until: t + clipSeconds(g) * 1000 - 120, then: clips.slice(1) };
        return true;
    }
    const pick = (a) => a[(Math.random() * a.length) | 0];
    function benchReact(side, kind, delay) {
        const bench = S.bench; if (!bench) return;
        const mine = bench[side], other = bench[side === 'H' ? 'A' : 'H'];
        schedule(delay || 0, () => {
            const t = now();
            if (kind === 'goal') {
                // ceux qui marquent : bras levés d'un bond, puis la joie, puis on remobilise l'équipe
                [mine.coach, mine.prepa].forEach((b, i) => { if (b.st === 'stand') coachGesture(b, i ? ['co_happy_hand_gesture'] : ['co_happy_hand_gesture', 'co_acknowledging', 'co_pointing'], t); });
                // le banc se lève et exulte (geste de joie de la bibliothèque, pas de pose fabriquée)
                mine.staff.concat(mine.subs).forEach((b, i) => {
                    if (b.st !== 'sit' || !has('co_happy_hand_gesture')) return;
                    schedule(i * 90, () => {
                        if (b.st !== 'sit') return;
                        clearPose(b.P);
                        b.P.holder.position.set(b.seat.x, 0, b.seat.z - 0.45);
                        play(b.P, Math.random() < 0.6 ? 'co_happy_hand_gesture' : (has('co_being_cocky') ? 'co_being_cocky' : 'co_happy_hand_gesture'), true, 0.9 + Math.random() * 0.25, 0.2);
                        b.st = 'cheer'; b.until = now() + 2400 + Math.random() * 900;
                    });
                });
                // ceux qui encaissent : colère ou dépit, puis il recadre son équipe
                if (other.coach.st === 'stand') coachGesture(other.coach, [pick(['co_angry_gesture', 'co_dismissing_gesture', 'co_shaking_head_no']), 'co_talking', 'co_pointing'], t);
                if (other.prepa.st === 'stand') coachGesture(other.prepa, [pick(['co_shaking_head_no', 'co_annoyed_head_shake'])], t);
            } else if (kind === 'chance') {
                // occasion ratée : l'attaquant secoue la tête ; en face, on souffle
                if (mine.coach.st === 'stand' && !mine.coach.react) coachGesture(mine.coach, [pick(['co_thoughtful_head_shake', 'co_annoyed_head_shake']), 'co_pointing'], t);
                if (other.coach.st === 'stand' && !other.coach.react) coachGesture(other.coach, ['co_relieved_sigh', 'co_talking'], t);
                if (mine.prepa.st === 'stand' && !mine.prepa.react) coachGesture(mine.prepa, ['co_acknowledging'], t);
            }
        });
    }

    // Remplacement, comme au football : le jeu est ARRÊTÉ. Le remplaçant se lève et attend sur la
    // ligne de touche à hauteur de la ligne médiane ; le joueur remplacé quitte d'abord la pelouse, puis
    // seulement le remplaçant entre, rejoint sa place, et le jeu reprend.
    // Le remplacement est validé tout de suite (le moteur de match compte déjà le nouveau joueur),
    // mais en 3D il attend un BALLON MORT : sortie de but, corner, coup franc ou engagement. D'ici là,
    // le joueur remplacé continue de jouer — pas d'arrêt de jeu inventé.
    function substitute(side, idx) {
        if (!S.bench || !S.bench[side]) return;
        const t0 = (typeof MATCHSIM !== 'undefined' && MATCHSIM.now) ? MATCHSIM.now() : now();
        (S.subQ || (S.subQ = [])).push({ side, idx, t0 });
        // le remplaçant se lève déjà et s'échauffe au bord du banc : on sait qu'il va entrer
        const bench = S.bench[side], wantGK = idx === 0;
        const cand = bench.subs.find(b => b.st === 'sit' && !b.called && !!b.P.isGK === wantGK) || bench.subs.find(b => b.st === 'sit' && !b.called);
        if (cand) {
            cand.called = true; cand.st = 'ready'; clearPose(cand.P); cand.P.holder.position.set(cand.seat.x, 0, cand.seat.z - 0.6);
            // vrai échauffement capté (anim_extra) : montées de genoux, bras, nuque, jumping jacks
            // + échauffements CMU (étirements, fentes, rotations) quand anim_body est chargée
            const wu = ['wx_echauffement', 'wx_jumping_jacks', 'wx_bras', 'wx_nuque', 'c2_echauf_013_29', 'c2_echauf_013_30', 'c2_echauf_014_14', 'c2_echauf_014_20', 'c2_echauf_144_11', 'c2_echauf_144_17'].filter(has);
            cand.warm = wu.length ? wu[(Math.random() * wu.length) | 0] : null;
            play(cand.P, cand.warm || 'soccer_idle', true, 1, 0.3);
        }
    }
    function deadBallNow(q) {
        if (typeof MATCHSIM === 'undefined' || !MATCHSIM.active) return true;
        return (MATCHSIM.deadBall || 0) > q.t0;
    }
    function runSubQueue() {
        if (!S.subQ || !S.subQ.length) return;
        if (!deadBallNow(S.subQ[0])) return;
        const list = S.subQ.splice(0);
        let any = false;
        list.forEach(q => { if (doSubstitute(q.side, q.idx)) any = true; });
        if (any) { const m = MATCHSIM.now(); S.subbing = { since: m, lastM: m }; }
    }
    // Tant que l'échange n'est pas terminé (sortant hors de la pelouse, entrant à sa place), le jeu reste
    // arrêté : ordres, minuteries du moteur et chrono figés. Filet de sécurité : 25 s au plus.
    function holdWhileSubbing() {
        const sb = S.subbing; if (!sb || typeof MATCHSIM === 'undefined') return;
        const M = MATCHSIM, m = M.now();
        const entering = ['H', 'A'].some(k => S.players[k].some(P => P && P.enter));
        const leaving = S.bench && S.bench.all.some(b => b.st === 'walk' && !b.crossed);
        if (!entering && !leaving) { S.subbing = null; return; }
        if (m - sb.since > 25000) {                            // appareil très lent : on termine l'échange d'un coup
            ['H', 'A'].forEach(k => S.players[k].forEach(P => { if (P && P.enter) { P.enter = null; P.init = false; } }));
            if (S.bench) S.bench.all.forEach(b => { if (b.st === 'walk') { b.path = []; b.crossed = true; } });
            S.subbing = null; return;
        }
        const d = Math.max(0, m - sb.lastM); sb.lastM = m;
        try {
            M.holdUntil = Math.max(M.holdUntil || 0, m + 400);
            (M._later || []).forEach(e => { e.at += d; });
            M.holdScene(700);
        } catch (e) {}
    }

    function doSubstitute(side, idx) {
        const bench = S.bench && S.bench[side];
        if (!bench || !S.players[side] || !S.players[side][idx]) return;
        const wantGK = idx === 0;
        const cand = bench.subs.find(b => b.called && b.st === 'ready' && !!b.P.isGK === wantGK) || bench.subs.find(b => b.called && b.st === 'ready')
            || bench.subs.find(b => b.st === 'sit' && !!b.P.isGK === wantGK) || bench.subs.find(b => b.st === 'sit');
        if (!cand) return 0;
        cand.called = false;
        const inP = cand.P, outP = S.players[side][idx];
        const s = side === 'H' ? -1 : 1, lineZ = HZB;
        // durée de l'arrêt : sortie du joueur (à pied, en trottinant) + entrée du remplaçant
        const exitPt = { x: s * 1.4, z: lineZ - 0.3 };
        const dOut = Math.hypot(outP.x - exitPt.x, outP.z - exitPt.z);
        const dIn = Math.hypot(outP.x - s * 0.6, outP.z - lineZ);
        const ms = clamp((dOut / 3.4 + dIn / 4.2) * 1000 + 2200, 5000, 22000);
        // entrant : se lève, va attendre sur la ligne, puis entre quand le sortant a quitté la pelouse
        clearPose(inP);
        inP.holder.position.y = 0; inP.holder.setEnabled(true);
        inP.x = inP.px = cand.seat.x; inP.z = inP.pz = cand.seat.z - 0.45;
        inP.once = null; inP.gone = false; inP.off[0] = inP.off[1] = 0; inP.side = side;
        inP.enter = { pts: [{ x: s * 0.6, z: lineZ + 0.7 }], wait: cand, inPts: [{ x: s * 0.6, z: lineZ - 1.2 }] };
        S.players[side][idx] = inP;
        // sortant : quitte la pelouse par la ligne médiane, puis va s'asseoir sur le banc
        cand.P = outP; outP.enter = null; outP.once = null; outP.side = side;
        outP.holder.rotation.x = 0;
        cand.st = 'walk'; cand.spd = 3.4; cand.crossed = false;
        cand.path = [exitPt, { x: s * 1.9, z: lineZ + 1.0 }, { x: cand.seat.x, z: cand.seat.z - 0.6 }];
        cand.arrive = 'sit';
        // le coach accueille le sortant d'un geste
        if (bench.coach.st === 'stand' && !bench.coach.react) { play(bench.coach.P, 'gk_directing', true, 1, 0.25); bench.coach.react = { kind: 'anim', until: now() + 2500 }; }
        return ms;
    }

    // Entrée d'un remplaçant. Renvoie true tant qu'il est piloté ici (sinon la boucle normale reprend la main).
    function enterStep(P, dt) {
        const E = P.enter;
        // sur la ligne : il attend que le joueur remplacé soit sorti
        if (!E.pts.length && E.wait && !E.wait.crossed) {
            P.yaw += angDiff(P.yaw, Math.PI) * Math.min(1, dt * 5);          // face au terrain
            P.holder.rotation.y = P.yaw;
            play(P, 'soccer_idle', true, 1, 0.3); stepFade(P, dt);
            return true;
        }
        if (!E.pts.length && E.inPts) { E.pts = E.inPts; E.inPts = null; E.wait = null; }
        const tgt = E.pts.length ? E.pts[0] : { x: P.sx + P.off[0], z: P.sz + P.off[1] };
        const dx = tgt.x - P.x, dz = tgt.z - P.z, d = Math.hypot(dx, dz);
        if (!E.pts.length && d < 1.2) {
            P.enter = null; P.smx = P.x; P.smz = P.z; P.px = P.x; P.pz = P.z; P.vx = P.vz = 0;
            P.off[0] = P.x - P.sx; P.off[1] = P.z - P.sz;        // le reste du chemin se résorbe en douceur
            return false;
        }
        if (E.pts.length && d < 0.35) { E.pts.shift(); return true; }
        const sp = Math.min(d / dt, 4.2);
        P.x += dx / d * sp * dt; P.z += dz / d * sp * dt; P.px = P.x; P.pz = P.z;
        const yaw = Math.atan2(dx, dz);
        P.yaw += angDiff(P.yaw, yaw) * Math.min(1, dt * 8);
        P.holder.position.set(P.x, 0, P.z); P.holder.rotation.y = P.yaw; P.holder.rotation.x = 0;
        P.shadow.position.x = P.x; P.shadow.position.z = P.z;
        play(P, 'jog_forward', true, clamp(sp / JOG_SPEED, 0.7, 1.6), 0.2);
        stepFade(P, dt);
        return true;
    }

    function updateBench(dt, t, bx, bz) {
        const bench = S.bench; if (!bench) return;
        bench.all.forEach(b => {
            const P = b.P;
            if (b.st === 'walk') {
                dt = S.rdt || dt;                                   // temps réel : la sortie ne dépend pas de la fluidité
                const tgt = b.path[0];
                if (!tgt) {
                    if (b.arrive === 'sit') placeSit(b); else standAt(b, P.x, P.z);
                    return;
                }
                const dx = tgt.x - P.x, dz = tgt.z - P.z, d = Math.hypot(dx, dz);
                if (!b.crossed && P.z > HZB + 0.15) b.crossed = true;          // il a quitté la pelouse
                if (d < 0.3) { b.path.shift(); return; }
                const sp = Math.min(d / dt, b.spd || 3);
                P.x += dx / d * sp * dt; P.z += dz / d * sp * dt;
                P.yaw += angDiff(P.yaw, Math.atan2(dx, dz)) * Math.min(1, dt * 8);
                P.holder.position.set(P.x, 0, P.z); P.holder.rotation.y = P.yaw;
                play(P, 'jog_forward', true, clamp(sp / JOG_SPEED, 0.6, 1.5), 0.2);
                stepFade(P, dt);
                return;
            }
            if (b.st === 'ready') {                                 // remplaçant appelé : il s'échauffe en attendant le ballon mort
                P.yaw += angDiff(P.yaw, Math.PI) * Math.min(1, dt * 4); P.holder.rotation.y = P.yaw;
                if (!b.warm) P.holder.position.y = Math.abs(Math.sin(t / 260)) * 0.05;   // petits sauts sur place (sans clip)
                stepFade(P, dt);
                return;
            }
            if (b.st === 'cheer') {                                 // debout devant le banc, il exulte
                stepFade(P, dt);
                if (t > b.until) placeSit(b);
                return;
            }
            if (b.st === 'sit') {
                liveFrame(P, t, bx, bz);
                return;
            }
            if (b.st !== 'stand') return;
            if (P.posed && P.clapping) liveFrame(P, t, bx, bz);
            // debout (entraîneur, préparateur) : il suit le ballon du regard
            const R = b.react;
            if (R) {
                if (R.bounce) P.holder.position.y = Math.max(0, Math.sin((R.until - t) / 150)) * 0.12;
                if (t > R.until) {
                    P.holder.position.y = 0;
                    b.react = null;
                    clearPose(P);
                    const next = Array.isArray(R.then) ? R.then : R.then === 'directing' ? ['co_pointing', 'gk_directing'] : [];
                    if (!(next.length && coachGesture(b, next, t))) coachIdle(P);
                }
            } else if (b.role === 'coach' && t > b.next) {            // consignes régulières : il parle, montre, valide
                b.next = t + 7000 + Math.random() * 10000;
                if (!coachGesture(b, [pick(['co_talking', 'co_pointing', 'co_talking', 'co_head_nod_yes', 'co_being_cocky'])], t) && has('gk_directing')) { play(P, 'gk_directing', true, 1, 0.3); b.react = { kind: 'anim', until: t + 3500 + Math.random() * 2000 }; }
            }
            // l'entraîneur longe sa zone technique pour suivre le jeu (pas pendant un geste)
            if (b.role === 'coach' && !b.react && !P.posed) {
                const g = benchGeo(b.side);
                const tx = clamp(b.home.x + (bx - b.home.x) * 0.12, g.x0 + 0.6, g.x1 - 0.6);
                const dx = tx - P.x;
                if (Math.abs(dx) > (b.walking ? 0.15 : 1.1)) {
                    b.walking = true;
                    const sp = Math.sign(dx) * Math.min(Math.abs(dx) * 2, 1.1);
                    P.x += sp * dt; P.holder.position.x = P.x;
                    // pas chassés : il garde les yeux sur le jeu
                    // vecteur droit du personnage = (cos yaw, -sin yaw) : composante x = cos yaw
                    play(P, has('jog_strafe_right') ? (sp * Math.cos(P.yaw) > 0 ? 'jog_strafe_right' : 'jog_strafe_left') : 'jog_forward', true, 0.55, 0.3);
                } else if (b.walking) { b.walking = false; coachIdle(P); }
            }
            if (!P.posed) {
                const want = Math.atan2(bx - P.x, bz - P.z);
                P.yaw += angDiff(P.yaw, want) * Math.min(1, dt * 2.5);
                P.holder.rotation.y = P.yaw;
                // le geste de consignes déplace le bassin : on garde les pieds dans la zone technique
                stepFade(P, dt);
            }
        });
    }

    // ---- Événements du moteur (passe, tir, tacle, but, arrêt) -----------
    function schedule(ms, fn) { S.timers.push({ at: now() + ms, fn }); }
    // TACLES — choisis d'après ce que font VRAIMENT les clips (trajectoire du bassin mesurée), pas
    // d'après leur nom : les quatre « soccer_tackle* » descendent tous au sol (bassin à 0,15-0,23 m).
    //   soccer_tackle      glissade vers l'avant, au sol, relevé (1,75 s)   → LE tacle glissé
    //   soccer_tackle_2/_3 glissade de côté, au sol (2,3 s)                → contre (se jeter devant)
    //   soccer_tackle_1    longue glissade (2,7 s)                           → inutilisé (trop long)
    // Le tacle debout n'existe pas dans la bibliothèque : c'est un pied tendu sur le ballon
    // (kick_soccerball_1/_2, bassin à 0,93 m). Avant, le « tacle debout » jouait _1/_2 coupés à
    // 0,85 s, au moment où le bassin touchait le sol : le joueur s'enfonçait dans la pelouse.
    // Le clip est joué sur place (IN_PLACE) : on lui rend sa glissade (1,4 m dans le clip, 1,6 à 3,2 m
    // ici) DROIT SUR LE PORTEUR, pieds devant. Retour testeur : figé sur place, le tacleur s'asseyait
    // par terre tout seul — « il tombe seul, ce n'est pas le tacle ».
    function slideOn(P, V, short) {
        if (!has('soccer_tackle')) return pokeOn(P);
        let ux = Math.sin(P.yaw), uz = Math.cos(P.yaw), d = 2.2;
        if (V) { const dx = V.x - P.x, dz = V.z - P.z, m = Math.hypot(dx, dz); if (m > 0.2) { ux = dx / m; uz = dz / m; d = m; } }
        const D = Math.max(1.6, Math.min(3.2, d + (short ? -0.9 : 0.5)));
        P.yaw = Math.atan2(ux, uz); P.faceYaw = P.yaw; P.faceUntil = now() + 1400;
        // glissés GRF (plus courts, pieds devant) : il reste couché un instant puis se relève (standing_up)
        const c = has('g_sliding_sprint_000') && has('standing_up') && Math.random() < 0.5
            ? pickClip(P.spd > 3.2 ? ['g_sliding_sprint_000', 'g_sliding_sprint_000_ballside'] : ['g_sliding_walk_000', 'g_sliding_idle_000', 'g_sliding_sprint_000']) : 'soccer_tackle';
        if (c === 'soccer_tackle') playOnce(P, c, 1.35, { fade: 0.06, freeze: true, max: 1320, glide: { dx: ux * D, dz: uz * D, ms: 620 } });
        else playOnce(P, c, 1.0, { fade: 0.06, freeze: true, max: 1000, hold: 1000, glide: { dx: ux * D, dz: uz * D, ms: 560 } });
    }
    // Réaction (anim_extra / coach) d'un joueur déjà arrêté : jouée seulement s'il ne court plus et n'est
    // pas dans un autre geste — un joueur qui court ne s'arrête pas pour se prendre la tête.
    function react(P, list, ms, max) {
        schedule(Math.max(0, ms || 0), () => {
            const ok = list.filter(has);
            if (!ok.length || !P || P.gone || P.spd > 2.2 || (P.once && now() < P.once.until)) return;
            playOnce(P, ok[(Math.random() * ok.length) | 0], 1.0, { fade: 0.2, max: max || 2000 });
        });
    }
    // tacle DEBOUT : pied tendu sur le ballon (GRF « interfere » : de face, de côté, jambe allongée en course)
    function pokeOn(P) {
        const g = Math.random() < 0.6 && has('g_interfere_idle_000_front');
        const c = pickClip(g ? byPace(P, ['g_interfere_idle_000_front', 'g_interfere_idle_000_side'], ['g_interfere_walk_000_stretch', 'g_interfere_idle_000_front'], ['g_interfere_sprint_000_reach', 'g_interfere_walk_000_stretch'])
            : ['f_tacle_debout', 'f_tacle_debout', 'kick_soccerball_1']);
        if (has(c)) playOnce(P, c, g ? 1.0 : 1.15, { fade: 0.08, max: g ? 650 : 480 });
    }
    // LA chute (seule cause admise : un tacle glissé) : fauché, au sol (longtemps s'il est blessé),
    // puis il se relève. Clips joués sur place (IN_PLACE) : c'est la simulation qui le déplace.
    function fallOn(L, ground) {
        if (!L || L.isGK || !has('soccer_trip')) return;
        schedule(140, () => {
            // fauché en pleine course : il est emporté vers l'avant (≈ 1 m), pas écroulé sur place
            const g = Math.min(1.4, 0.5 + (L.spd || 0) * 0.15);
            const nxt = has('standing_up') || (ground && has('fallen_idle'));
            // chutes captées (GRF, Mixamo, + miroirs) : seulement celles qui finissent vraiment au sol
            const falls = withMirrors(['soccer_trip', 'g_trip_trip_t3_sprint_000', 'g_trip_trip_t3_sprint_045', 'g_trip_trip_t3_walk_000_000', 'm2_tripping', 'm2_tripping_2', 'm2_sweep_fall'])
                .filter(c => c === 'soccer_trip' || endsLow(c));
            const fc = falls[(Math.random() * falls.length) | 0] || 'soccer_trip';
            if (fc !== 'soccer_trip') {
                if (CONTACT[fc] == null) CONTACT[fc] = Math.max(0, dropAt(fc) - 0.12);   // il bascule tout de suite (élan du clip coupé)
                playOnce(L, fc, 1.0, { fade: 0.08, freeze: true, max: 2000, hit: 0, hold: nxt ? 1950 : 0, glide: { dx: Math.sin(L.yaw) * g, dz: Math.cos(L.yaw) * g, ms: 650 } });
            } else playOnce(L, 'soccer_trip', 1.5, { fade: 0.08, freeze: true, max: 2000, hold: nxt ? 1950 : 0, glide: { dx: Math.sin(L.yaw) * g, dz: Math.cos(L.yaw) * g, ms: 650 } });
            if (ground && has('fallen_idle')) schedule(1900, () => playOnce(L, 'fallen_idle', 1.0, { fade: 0.15, freeze: true, max: ground, hold: has('standing_up') ? ground + 50 : 0 }));
            if (has('standing_up')) schedule(1900 + ground, () => playOnce(L, 'standing_up', ground ? 1.6 : 2.0, { fade: 0.15, freeze: true, max: 1500 }));
        });
    }

    // Voile noir au-dessus du canvas (coupures de coups de pied arrêtés).
    function fadeTo(op, ms) {
        if (!S.veil) {
            const v = document.createElement('div');
            v.style.cssText = 'position:absolute;inset:0;background:#000;opacity:0;pointer-events:none;z-index:15';
            (S.container || document.body).appendChild(v);
            S.veil = v;
        }
        S.veil.style.transition = 'opacity ' + Math.max(0, ms | 0) + 'ms ease-' + (op ? 'in' : 'out');
        S.veil.style.opacity = String(op);
        S.veilOn = op > 0 ? now() : 0;        // garde-fou : voir la boucle de rendu (écran noir bloqué)
    }

    function lookAt(P, tx, tz, ms) {
        { const id = recTag(P); if (id) recGesture({ kind: 'look', side: id.side, idx: id.idx, tx, tz, ms }); }
        P.faceYaw = Math.atan2(tx - P.x, tz - P.z); P.faceUntil = now() + ms;
    }

    // GARDIEN (31 déc. 2026). Où sont ses mains quand le geste touche le ballon, mesuré os par os dans chaque
    // clip : [clip, à sa droite m, hauteur m, devant m, contact s, capté ?]. On choisit le geste le plus proche du
    // ballon, puis le corps parcourt exactement la distance qui manque : les mains arrivent SUR le ballon.
    const GK_HANDS = [
        ['g_deflect_idle_000_ground_holdball', 0.15, 0.28, 0.4, 0.14, 1], ['g_deflect_idle_000_kneeheight_holdball', 0.1, 0.58, 0.3, 0.09, 1],
        ['g_deflect_idle_000_trunk_holdball', 0.07, 1.08, 0.45, 0.09, 1], ['g_deflect_idle_000_high_holdball', 0, 1.6, 0.3, 0.12, 1],
        ['g_deflect_idle_090_ground_holdball_close', -0.42, 0.25, 0.64, 0.36, 1, 1], ['g_deflect_idle_090_midheight_holdball_close', 0.48, 0.62, 0.6, 0.16, 1, 1],
        ['g_deflect_idle_090_ground_deflect_far', -0.83, 0.2, 0.45, 0.34, 0, 1], ['g_deflect_idle_090_midheight_deflect_far', 0.71, 0.78, 0.55, 0.3, 0, 1],
        ['g_deflect_idle_090_trunk_deflect_far', 0.61, 1.27, 0.55, 0.31, 0, 1], ['g_deflect_idle_090_high_deflect_far', 0.68, 1.58, 0.5, 0.3, 0, 1],
        ['g_deflect_idle_000_high_deflect_sideclose', 0.61, 1.7, 0.3, 0.28, 0], ['g_deflect_idle_000_high_deflect_close', -0.28, 1.65, 0.3, 0.11, 0],
        ['g_deflect_idle_000_high_deflect_far', 0, 1.85, 0.2, 0.17, 0],
        ['k_gk_claquette', -1.02, 1.75, 0.12, 0.56, 0, 1],
        ['gk_diving_save', -1.6, 0.5, 1.1, 1.15, 1, 1, 2.3], ['gk_diving_save_2', 2.1, 0.6, 1.2, 1.15, 1, 1, 2.3],
        // ballon devant lui : il avance dessus (1er janv. 2027)
        ['g_deflect_walk_000_ground_holdball_close', 0.05, 0.25, 0.42, 0.17, 1, 0, 0, 'av'], ['g_deflect_walk_000_kneeheight_holdball_close', 0.03, 0.56, 0.28, 0.09, 1, 0, 0, 'av'],
        ['g_deflect_walk_000_trunk_holdball_close', -0.02, 1.15, 0.48, 0.12, 1, 0, 0, 'av'], ['g_deflect_sprint_000_ground_holdball', 0.09, 0.12, 0.53, 0.19, 1, 0, 0, 'av'],
        ['g_deflect_walk_045_kneeheight_deflect_far', -0.49, 0.31, 0.78, 0.21, 0, 1],
        // face à face : il s'étale bras écartés, ou se jette au sol
        ['gk_body_block_3', 0.1, 0.75, 0.25, 0.6, 0, 0, 1.3, 'ff'], ['gk_body_block_2', 0.5, 0.25, 0.65, 0.6, 0, 0, 1.3, 'ff'],
        // grand plongeon en extension vers le côté : le corps file dans l'axe du plongeon
        ['g_deflect_walk_angled_090_ground_deflect_far', -0.2, 0.22, 0.85, 0.35, 0, 1, 0, 'ext'], ['g_deflect_walk_angled_090_midheight_deflect_far', -0.17, 0.8, 0.82, 0.35, 0, 1, 0, 'ext'],
        ['g_deflect_walk_angled_090_trunk_deflect_far', -0.13, 1.18, 0.78, 0.35, 0, 1, 0, 'ext'], ['g_deflect_walk_angled_090_high_deflect_far', 0, 1.6, 0.6, 0.31, 0, 1, 0, 'ext'],
        ['g_deflect_walk_angled_090_ground_holdball_close', 0.08, 0.25, 0.6, 0.27, 1, 1, 0, 'ext'], ['g_deflect_walk_angled_090_midheight_holdball_close', 0.13, 0.68, 0.45, 0.19, 1, 1, 0, 'ext']
    ];
    const GK_EXT = 1.2;                                   // angle du grand plongeon par rapport au tireur (69°)
    function gkReact(sh, o) {
        const P = S.players[sh.side === 'H' ? 'A' : 'H'][0]; if (!P || P.gone) return;
        const t = now(), rem = Math.max(60, sh.t0 + sh.dur - t), fx = wx(sh.fromX), fz = wz(sh.fromY), tx = wx(sh.toX), tz = wz(sh.toY);
        const yaw = Math.atan2(fx - P.x, fz - P.z), rx = Math.cos(yaw), rz = -Math.sin(yaw), ux = Math.sin(yaw), uz = Math.cos(yaw);
        P.faceYaw = yaw; P.faceUntil = t + rem + 900;
        // à côté ou au-dessus : il suit des yeux ; il ne plonge que si le ballon frôle le cadre
        const off = Math.abs(tz) - GOAL_HW, ez = sh.endZ != null ? sh.endZ : 0.6;
        if (o === 'miss' && (off > 1.3 || ez > 3 || sh.clear)) return;
        // point où le ballon croise le gardien
        let bx = tx, bz = tz;
        if (o === 'goal' || o === 'miss') { const u = clamp((P.x - fx) / ((tx - fx) || 1), 0.4, 1); bz = fz + (tz - fz) * u; bx = fx + (tx - fx) * u; }
        const dx = bx - P.x, dz = bz - P.z; let sd = dx * rx + dz * rz, fw = dx * ux + dz * uz;
        if (o === 'goal' || o === 'miss') {
            if (Math.abs(sd) < 0.9) { if (has('gk_miss')) schedule(Math.max(0, rem - 260), () => playOnce(P, 'gk_miss', 1.3, { fade: 0.1, max: 1100 })); return; }
            sd -= Math.sign(sd) * Math.min(0.75, Math.abs(sd) * 0.35); fw = Math.min(fw, 0.5);         // il s'étend, il lui manque un gant
        }
        const held = o === 'save' && !sh.dbl;
        let best = null, bc = 1e9;
        GK_HANDS.forEach(c => ['', '_m'].forEach(m => {
            const clip = c[0] + m; if (!has(clip)) return;
            const r = m ? -c[1] : c[1], need = Math.abs(sd) > 0.75;
            let k = Math.abs(ez - c[2]) * 1.2 + Math.abs(sd - r) * 0.5 + (held !== !!c[5] ? 0.4 : 0) + Math.random() * 0.25;
            if (need !== !!c[6]) k += need ? 1.2 : 2.2;                         // ballon loin : il plonge ; sur lui : il reste debout
            const kind = c[8];
            if (kind === 'ext') {                                               // loin sur le côté ; buste tourné vers le tireur
                if ((sd > 0) !== !!m) return;
                k = Math.abs(ez - c[2]) * 1.2 + (held !== !!c[5] ? 0.4 : 0) + (Math.abs(sd) < 1.3 ? 1.6 : 0) + Math.random() * 0.25;
            } else if (need && r * sd < 0) k += 4;
            if (kind === 'av') k += fw > 0.7 ? -0.35 : 0.8;
            if (kind === 'ff') k += Math.hypot(P.x - fx, P.z - fz) < 9 && Math.abs(sd) < 1.1 && ez < 1.3 ? -0.9 : 6;
            if (c[7] && kind !== 'ff') k += 1.4;                                                 // plongeon d'origine : seulement si rien d'autre n'est chargé
            if (c[4] * 1000 > rem + 120) k += 0.8;
            if (S.gkOnly) k += S.gkOnly === kind ? 0 : 50;
            if (k < bc) { bc = k; best = { clip, kind, r, z: c[2], f: c[3], hit: c[4], dive: c[6], sp: c[7] || 1 }; }
        }));
        if (!best) return;
        const lead = Math.min(rem, Math.max(best.dive ? 300 : 160, best.hit * 1000 / best.sp)), go = () => {
            const left = Math.max(60, sh.t0 + sh.dur - now());
            const ya = best.kind === 'ext' ? yaw + Math.sign(sd) * GK_EXT : yaw, Rx = Math.cos(ya), Rz = -Math.sin(ya), Ux = Math.sin(ya), Uz = Math.cos(ya);
            const side = best.kind === 'ext' ? (rx * sd + ux * fw) * Rx + (rz * sd + uz * fw) * Rz : sd, front = best.kind === 'ext' ? (rx * sd + ux * fw) * Ux + (rz * sd + uz * fw) * Uz : fw;
            P.yaw = ya; if (best.kind === 'ext') { P.faceYaw = ya; P.faceUntil = now() + left + 1100; }
            if (CONTACT[best.clip] == null) CONTACT[best.clip] = best.hit;
            if (!playOnce(P, best.clip, best.sp, { fade: 0.08, freeze: true, hit: left, max: best.dive ? 1500 : 1300, hold: best.dive ? 1250 : 900 })) return;
            const G = clamp(side - best.r, -2.7, 2.7), K = clamp(front - best.f, -0.5, best.kind === 'ext' ? 2.9 : best.kind === 'av' ? 2 : 1.2);
            // il pousse sur sa jambe : 94 % du trajet au moment du contact, puis il retombe un peu plus loin
            P.once.gl = { dx: (Rx * G + Ux * K) / 0.94, dz: (Rz * G + Uz * K) / 0.94, ms: left / 0.755, t0: now() };
            P.jump = { t0: now(), hit: left, h: clamp(ez - best.z, 0, 0.75) };
        };
        schedule(Math.max(0, rem - lead), go);
        if (o === 'save' || o === 'parry') { S.gkTouch = { P, sh }; schedule(Math.max(0, rem - 10), () => { try { SFX.gloves && SFX.gloves(held ? 0.5 : 0.7); } catch (e) {} }); }
    }
    // la main la plus proche du ballon
    function handNear(P, p) {
        const h = handsMid(P); if (!h) return null;
        const d = q => Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z);
        return d(h.a) < d(h.b) ? h.a : h.b;
    }
    function handleEvent(ev) {
        const P = S.players[ev.side] && S.players[ev.side][ev.idx];
        // la frappe s'entend : sèche sur un tir, discrète sur une passe
        if (ev.type === 'shot' || ev.type === 'pass') {
            const hard = ev.type === 'shot' ? 0.9 : ev.action === 'long' || ev.action === 'cross' || ev.action === 'switch' ? 0.5 : 0.26;
            if (ev.action !== 'throw') schedule(ev.type === 'shot' ? 215 : ev.hit || 0, () => { try { ev.head && SFX.touch ? SFX.touch(0.5) : SFX.kick(hard); } catch (e) {} });
        }
        if (ev.type === 'post') try { SFX.post && SFX.post(0.8); } catch (e) {}
        // le public vit l'action : il se lève sur chaque frappe, poteau, sauvetage
        if (S.decor && (ev.type === 'shot' || ev.type === 'post' || ev.type === 'clear' || ev.type === 'save')) {
            S.decor.rise = { t0: now(), side: ev.side, big: ev.type !== 'shot' };
        }
        if (ev.type === 'pass' && P) {
            const R = S.players[ev.side][ev.to];
            const act = ev.action || 'short';
            const hit = ev.hit != null ? ev.hit : 40;
            if (R && !P.isGK && act !== 'throw' && !(P.gs && P.gs.z) && !(MATCHSIM.ball && MATCHSIM.ball.fixed)) {
                const a = angDiff(P.yaw, Math.atan2(R.x - P.x, R.z - P.z)), c = Math.abs(a) > 0.5 && hit >= 60 ? turnPick(P, act === 'long' || act === 'cross' || act === 'switch' ? 'longue' : 'passe', a, 0.5) : null;
                if (c && playTurn(P, c, 1.1, { max: 950, hit, fade: 0.08 })) P.passTurn = now();
            }
            if (R && !(P.gs && P.gs.z) && !(P.passTurn && now() - P.passTurn < 30)) lookAt(P, R.x, R.z, 450);          // le ballon part tout de suite : contact quasi immédiat
            if (act === 'throw' && has('throw_in')) {                 // remise en jeu à la main
                const tc = Math.random() < 0.5 ? 'throw_in' : pickClip(['throw_in', 'g_pass_idle_special_000_throw', 'g_highpass_idle_special_000_throw', 'g_pass_walk_special_000_throw']);
                playOnce(P, tc, tc === 'throw_in' ? 1.25 : 1.0, { fade: 0.1, max: 1500, freeze: true, hit });
                return;
            }
            // gestes GRF (moteur Google Research Football) : passe au sol ou longue, choisie selon l'allure
            // du joueur ; le corps est tourné vers le receveur, donc seulement les passes droit devant
            const gPass = act === 'long' || act === 'cross'
                ? byPace(P, ['g_highpass_idle_000_long', 'g_highpass_idle_020'], ['g_highpass_walk_000', 'g_highpass_walk_000_long'], ['g_highpass_dribble_000', 'g_highpass_walk_000_long'])
                : byPace(P, ['g_pass_idle_000', 'g_pass_walk_000_short'], ['g_pass_walk_000', 'g_pass_walk_000_short'], ['g_pass_sprint_000', 'g_pass_walk_000']);
            // le geste dépend de la passe : intérieur du pied au sol, frappe pour un ballon long ou un centre,
            // relance à la main / dégagement pour le gardien
            // gardien : ballon en main → il lance ou dégage de volée ; ballon au sol → il joue au pied
            if (P.gs && P.gs.z) { /* centre ou passe au bout du dribble : le geste continue */ }
            else if (P.passTurn && now() - P.passTurn < 30) { /* passe en pivot déjà lancée */ }
            else if (P.isGK) { const inHands = S.gkHold && S.gkHold.P === P;
                playOnce(P, inHands ? (act === 'short' || act === 'recycle' || act === 'through' ? (Math.random() < 0.6 && has('k_gk_relance') ? (act === 'through' ? 'k_gk_relance' : pickClip(['k_gk_relance', 'k_gk_roule'])) : 'gk_overhand_throw') : 'gk_drop_kick') : act === 'short' || act === 'recycle' ? 'soccer_pass' : 'kick_soccerball_1', inHands ? 1.25 : 1.2, { fade: 0.15, max: 1500, hit }); }
            else if (has('m_passe_int') && Math.random() < 0.45)
                playOnce(P, pickClip(act === 'cross' ? ['k_centre'] : act === 'long' || act === 'switch' ? ['m_transversale', 'm_passe_enroulee'] : act === 'through' ? ['m_passe_ext', 'm_passe_enroulee', 'm_passe_lobee'] : ['m_passe_int', 'm_passe_int', 'm_passe_ext', 'm_passe_aveugle']), 1.1, { fade: 0.09, max: 950, hit });
            else if (gPass.some(has) && Math.random() < 0.4) playOnce(P, pickClip(gPass), 1.0, { fade: 0.08, max: 1000, hit });
            else if ((act === 'short' || act === 'through' || act === 'recycle') && has('jp_passe_int_1') && Math.random() < 0.45)
                playOnce(P, pickClip(act === 'through' ? ['jp_passe_ext_1', 'jp_passe_ext_2', 'jp_passe_ext_3', 'jp_passe_ext_4', 'jp_passe_int_1']
                    : ['jp_passe_int_1', 'jp_passe_int_2', 'jp_passe_int_3', 'jp_passe_ext_1', 'jp_passe_ext_2']), 1.25, { fade: 0.08, max: 900, hit });
            else if ((act === 'short' || act === 'through' || act === 'recycle') && has('soccer_pass')) playOnce(P, 'soccer_pass', 1.35, { fade: 0.08, max: 1000, hit });
            else playOnce(P, act === 'cross' && has('kick_soccerball_1') ? 'kick_soccerball_1' : 'kick_soccerball', 1.25, { fade: 0.08, hit });
            if (act === 'cross' && hit >= 100 && MATCHSIM.ball.fly && R && !(P.gs && P.gs.z)) { const fl = MATCHSIM.ball.fly; kickAlign(P, fl.fromX, fl.fromY, 50 + R.x / M_X, 50 - R.z / M_Z, hit, 1.8); }
            // le receveur se retourne et contrôle à l'arrivée du ballon (poitrine/tête si le ballon est haut)
            const fly = (typeof MATCHSIM !== 'undefined' && MATCHSIM.ball) ? MATCHSIM.ball.fly : null;
            if (R && fly && fly.dur && ev.to >= 0) {
                const arrive = fly.t0 + fly.dur - now();
                schedule(Math.max(0, arrive - 900), () => { if (R.spd < 3.2) lookAt(R, P.x, P.z, 640); });
                schedule(Math.max(0, arrive - 260), () => {
                    const endZ = MATCHSIM.flyEndZ ? MATCHSIM.flyEndZ(fly) : 0;
                    // ballon coupé ou déjà en geste : rien ; en pleine course, il ne s'arrête que pour une tête
                    if (!MATCHSIM.ball || MATCHSIM.ball.fly !== fly || R.once) return;
                    // CONTRÔLE ORIENTÉ : il emmène déjà le ballon là où il veut aller
                    if (endZ < 0.5 || (endZ >= 1.2 && endZ < 1.75)) {
                        const gd = MATCHSIM.team(ev.side).dir, a = angDiff(R.yaw, Math.atan2(gd, (Math.random() - 0.5) * 1.2));
                        const c = turnPick(R, endZ < 0.5 ? 'controle' : 'poitrine', a, 0.5) || (endZ < 0.5 ? turnPick(R, 'controle', 0, 0.3) : null);
                        if (c && playTurn(R, c, 1.05, { max: 800, hit: 260, fade: 0.1 })) return;
                    }
                    if (R.spd > 3.4 && endZ < 1.2) return;
                    const high = endZ >= 1.2, mid = endZ > 0.3 && endZ < 1.2;
                    // un adversaire dans son dos : il contrôle en crochet pour s'en défaire
                    const foes = S.players[ev.side === 'H' ? 'A' : 'H'] || [];
                    const pressed = foes.some(Q => Q && !Q.gone && Math.hypot(Q.x - R.x, Q.z - R.z) < 2.6);
                    // contrôles GRF : poitrine (ballon entre 1,2 et 1,75 m), genou / cuisse, pied, tête au-dessus
                    const g = Math.random() < 0.5;
                    const clip = high ? (endZ < 1.75 && has('g_trap_idle_highballs_000_chest')
                            ? pickClip(R.spd > 1.2 ? ['g_trap_walk_highballs_000_chest_ballfrombelow', 'g_trap_sprint_highballs_000_chest', 'g_trap_idle_highballs_000_chest']
                                : ['g_trap_idle_highballs_000_chest', 'g_trap_idle_highballs_000_chest_jump', 'g_trap_walk_highballs_000_chest_ballfrombelow'])
                            : pickClip(['soccer_header', 'header', 'g_pass_idle_nonbase_000_header']))
                        : mid ? pickClip(g ? ['g_trap_idle_highballs_000_knee', 'g_trap_walk_highballs_000_knee', 'g_trap_idle_highballs_000_crotch', 'g_trap_sprint_highballs_000_fromside_kneeheight'] : ['kneeing_soccerball', 'kneeing_soccerball_2', 'mv_receive', 'stall_soccerball', 'stall_soccerball_2'])
                        : g && has('g_trap_idle_000_ib000') && !pressed ? pickClip(byPace(R, ['g_trap_idle_000_ib000', 'g_ballcontrol_idle_000'],
                            ['g_trap_walk_000_d000_ib000_short', 'g_trap_walk_000_d000_ib000_decel_decel', 'g_ballcontrol_walk_000'], ['g_trap_sprint_000_d000_ib090_decel', 'g_ballcontrol_sprint_000_decel']))
                        : pressed && has('soccer_spin') && Math.random() < 0.45 ? 'soccer_spin'
                        : has('jp_controle_1') && Math.random() < 0.3 ? pickClip(['jp_controle_1', 'jp_controle_2'])
                        : 'receive_soccerball';
                    if (has(clip)) playOnce(R, clip, clip === 'soccer_spin' ? 1.3 : /^g_/.test(clip) ? 1.0 : 1.45, { fade: 0.1, max: clip === 'soccer_spin' ? 1000 : 900, hit: 260 });
                });
            }
        } else if (ev.type === 'shot' && P) {
            if (S.rec) S.rec.shots.push({ t: now(), side: ev.side, idx: ev.idx });     // pour le ralenti
            const sf = (typeof MATCHSIM !== 'undefined') ? MATCHSIM.shotFly : null;
            const gx = sf ? wx(sf.toX) : (ev.side === 'H' ? PITCH_W / 2 : -PITCH_W / 2);   // séance de t.a.b. : même but pour tous
            const hitS = 220;
            if (P.gs && P.gs.z) { const gk = S.players[ev.side === 'H' ? 'A' : 'H'][0]; if (gk) lookAt(gk, P.x, P.z, 1400); return; }      // dribble terminé par la frappe : le geste continue
            // dos ou profil au but : il pivote et frappe dans le même geste
            if (!ev.head && !ev.sp && !/bicycle|volley/.test(ev.style || '') && P.spd < 6) {
                const a = angDiff(P.yaw, Math.atan2(gx - P.x, -P.z)), c = Math.abs(a) > 0.9 ? turnPick(P, 'frappe', a, 0.5) : null;
                if (c && playTurn(P, c, 1.15, { max: 1300, hit: hitS, fade: 0.08 })) { if (sf) kickAlign(P, sf.fromX, sf.fromY, sf.toX, sf.toY, hitS, 1.2); return; }
            }
            if (ev.style !== 'bicycle') lookAt(P, gx, 0, 600);
            // Sur un centre (corner), la reprise se fait de la tête ; lancé dans sa course, il frappe sans s'arrêter.                                    // MATCHSIM.shoot : geste annoncé 220 ms avant le départ
            if (ev.sp === 'penalty' && has('jp_pk_feinte_1') && Math.random() < 0.3) playOnce(P, pickClip(['jp_pk_feinte_1', 'jp_pk_feinte_2']), 1.1, { fade: 0.08, max: 1500, hit: hitS });   // course d'élan avec temps d'arrêt
            else if (ev.sp === 'penalty' && has('soccer_penalty_kick')) playOnce(P, 'soccer_penalty_kick', 1.15, { fade: 0.08, max: 1500, hit: hitS });
            else if (ev.sp === 'freekick' && has('jp_coup_franc_1') && Math.random() < 0.6) playOnce(P, 'jp_coup_franc_1', 1.1, { fade: 0.08, max: 1500, hit: hitS });
            else if (ev.head && has('scissor_kick') && Math.random() < 0.1) playOnce(P, 'scissor_kick', 1.25, { fade: 0.08, freeze: true, max: 1800, hit: hitS });   // reprise acrobatique, rare
            // tête plongeante (GRF), rare : il finit au sol et se relève (endsLow → standing_up)
            else if (ev.head && has('g_shot_sprint_000_headerdive') && has('standing_up') && P.spd > 2.5 && Math.random() < 0.08)
                playOnce(P, pickClip(['g_shot_sprint_000_headerdive']), 1.0, { fade: 0.08, freeze: true, max: 1100, hit: hitS, hold: 1100,
                    glide: { dx: Math.sin(P.faceYaw) * 1.6, dz: Math.cos(P.faceYaw) * 1.6, ms: 520 } });
            else if (ev.head) {
                const hc = pickClip(Math.random() < 0.5 ? ['header_soccerball', 'header_soccerball_2', 'soccer_header', 'header', 'jp_tete_1']
                    : ['g_pass_idle_nonbase_000_header', 'g_pass_idle_nonbase_000_header_jump_forwards', 'g_pass_sprint_nonbase_000_header_jump', 'g_interfere_idle_000_header_jump', 'soccer_header']);
                playOnce(P, hc, /^g_/.test(hc) ? 1.0 : 1.5, { fade: 0.08, max: 1100, hit: hitS });
            }
            // RETOURNÉ (anim_extra) : dos au but, il bascule et frappe pieds en l'air, retombe au sol et se relève
            else if (ev.style === 'bicycle' && has('x_retourne')) {
                const gxs = sf ? wx(sf.toX) : P.x, gzs = sf ? wz(sf.toY) : P.z;
                P.yaw = Math.atan2(P.x - gxs, P.z - gzs); P.faceYaw = P.yaw; P.faceUntil = now() + 1900;   // dos au but
                playOnce(P, 'x_retourne', 1.2, { fade: 0.06, freeze: true, max: 1650, hit: hitS, hold: has('standing_up') ? 1650 : 0 });
                if (has('standing_up')) schedule(1600, () => playOnce(P, 'standing_up', 1.8, { fade: 0.15, freeze: true, max: 1300 }));
            }
            // geste choisi par la simulation (façons de marquer) : piqué, volée, enroulée, plat du pied, frappe lourde
            else if (ev.style === 'chip' && has('mv_chip')) playOnce(P, pickClip(['mv_chip', 's_lob']), 1.1, { fade: 0.08, max: 1200, hit: hitS });
            else if (ev.style === 'volley' && (has('jp_volee_1') || has('jp_volee_2'))) playOnce(P, pickClip(['jp_volee_1', 'jp_volee_2', 'k_volee', 's_demi_volee']), 1.15, { fade: 0.08, max: 1400, hit: hitS });
            else if (ev.style === 'curl') playOnce(P, pickClip(['cm_frappe3', 'cm_frappe4', 'cm_frappe5', 'jp_drib_frappe_1', 'k_enroulee', 'k_enroulee', 's_ext_pied']), 1.1, { fade: 0.08, max: 1500, hit: hitS });
            else if (ev.style === 'placed') playOnce(P, pickClip(['jp_controle_frappe_1', 'jp_controle_frappe_2', 'jp_controle_frappe_3', 'kick_soccerball_2', 's_plat_pied', 's_plat_pied', 's_croisee']), 1.15, { fade: 0.08, max: 1400, hit: hitS });
            else if (ev.style === 'power') playOnce(P, pickClip(['cm_frappe', 'cm_frappe2', 'cm_frappe6', 'strike_forward_jog', 's_cou_pied', 's_cou_pied', 's_croisee']), 1.1, { fade: 0.08, max: 1500, hit: hitS });
            else if (P.spd > 3.2 && has('mv_chip') && Math.random() < 0.25) playOnce(P, 'mv_chip', 1.15, { fade: 0.08, max: 1200, hit: hitS });
            // frappes GRF selon l'allure (lancé : sans casser sa course ; arrêté : pied d'appui planté)
            else if (has('g_shot_walk_010_short') && Math.random() < 0.4)
                playOnce(P, pickClip(byPace(P, ['g_shot_idle_020', 'g_shot_walk_010_short'], ['g_shot_walk_010_short', 'g_shot_walk_010_short_bit_longer'],
                    ['g_shot_sprint_010_close', 'g_shot_sprint_010_short_bit_longer', 'g_shot_sprint_020_left', 'g_shot_sprint_030'])), 1.0, { fade: 0.08, max: 1300, hit: hitS });
            else if (P.spd > 3.2 && has('strike_forward_jog')) playOnce(P, 'strike_forward_jog', 1.2, { fade: 0.08, max: 1300, hit: hitS });
            else playOnce(P, pickClip(['kick_soccerball_1', 'kick_soccerball_2', 'kick_soccerball', 'cm_frappe', 'cm_frappe6', 'cm_frappe3', 'cm_frappe4', 'cm_frappe5', 'cm_frappe2',
                'jp_drib_frappe_1', 'jp_drib_frappe_2', 'jp_drib_frappe_3', 'jp_controle_frappe_1', 'jp_controle_frappe_2', 'jp_controle_frappe_3', 'jp_volee_1', 'jp_volee_2']), 1.1, { fade: 0.08, max: 1500, hit: hitS });
            if (sf && !ev.head && ev.style !== 'bicycle' && ev.style !== 'volley') kickAlign(P, sf.fromX, sf.fromY, sf.toX, sf.toY, 205, ev.sp ? 2.6 : 1.2);
            // le gardien se tourne vers le tireur et se met en appui
            const gk = S.players[ev.side === 'H' ? 'A' : 'H'][0];
            if (gk) lookAt(gk, P.x, P.z, 1400);
        } else if (ev.type === 'tkl' && P) {
            // Moteur physique (modèle FGA) : le défenseur part au tacle ; le contact se joue dans
            // ~300 ms. Debout le plus souvent, glissé rarement. L'appui du geste (lunge) déplace
            // déjà son corps dans la simulation : on ne le fige pas.
            const V = S.players[ev.vsSide] && S.players[ev.vsSide][ev.vs];
            if (V) lookAt(P, V.x, V.z, 500);
            if (ev.slide) slideOn(P, V); else pokeOn(P);
        } else if (ev.type === 'drib' && P) {
            // Dribble (modèle FGA) : le geste part du côté où il s'échappe — c'est le geste qui
            // déplace le porteur (appui de côté dans la simulation).
            const D = S.players[ev.defSide] && S.players[ev.defSide][ev.def];
            let s = ev.lat || 1;
            try { const n = MATCHSIM.playerNow(ev.side, ev.idx), dir = MATCHSIM.team(ev.side).dir; s = sideOf(P, wx(n.x + dir * 6), wz(n.y + (ev.lat || 1) * 5)) > 0 ? 1 : -1; } catch (e) {}
            if (ev.ges && playGeste(P, ev)) { if (D) lookAt(D, P.x, P.z, 900); return; }
            // geste demandé par la simulation : crochet (virage serré), petit pont (talon / pied qui
            // glisse le ballon entre les jambes), sombrero (ballon levé : jongle), feinte de corps
            const T0 = ev.trick;
            // petit pont / sombrero : le ballon passe ENTRE LES JAMBES (ou par-dessus) du défenseur et
            // file 1,5 m derrière lui ; le porteur le contourne (sa course, dans la simulation) et le reprend
            if ((T0 === 'nutmeg' || T0 === 'sombrero') && D && S.rb && S.rb.H === P) {
                const dx = D.x - P.x, dz = D.z - P.z, dd = Math.hypot(dx, dz) || 1, go = dd + 1.5, ms = T0 === 'sombrero' ? 0.7 : 0.55;
                schedule(T0 === 'sombrero' ? 120 : 260, () => {
                    if (S.rb.H !== P) return;
                    S.rb.vx = dx / dd * go / ms * 1.25; S.rb.vz = dz / dd * go / ms * 1.25;
                    S.rb.freeUntil = now() + ms * 1000;
                });
            }
            if (!ev.mv && /^(cut|feint)$/.test(T0) && S.attachP === P) ev.mv = T0 === 'cut' ? 'croqueta' : Math.random() < 0.5 ? 'passement' : 'elastico';     // dribbles des scènes écrites
            if (ev.mv && TK[ev.mv]) {
                P.once = null; P.tk = { k: ev.mv, t0: now(), s }; recGesture({ kind: 'tk', side: ev.side, idx: ev.idx, mv: ev.mv, s });
                try { const n = MATCHSIM.playerNow(ev.side, ev.idx), dir = MATCHSIM.team(ev.side).dir; lookAt(P, wx(n.x + dir * 12), wz(n.y), TK[ev.mv].ms * 0.75); } catch (e) {}
                S.tkStat = S.tkStat || {}; S.tkStat[ev.mv] = (S.tkStat[ev.mv] || 0) + 1;
                if (D) lookAt(D, P.x, P.z, 700);
                return;
            }
            const list = (T0 === 'roulette' ? (s > 0 ? ['cm_roulette_d'] : ['cm_roulette_g', 'cm_roulette_g2']).concat(['soccer_spin'])
                : T0 === 'cut' ? (s > 0 ? ['cm_virage_serre_d', 'cm_course_virage_d', 'mv_change_direction'] : ['cm_virage_serre_g', 'mv_change_direction'])
                : T0 === 'nutmeg' ? ['jp_talon_1', 'jp_talon_2', 'jp_drib_a1', 'jp_drib_b2']
                : T0 === 'sombrero' ? ['jp_jongle_1', 'jp_jongle_2', 'kick_up_soccerball', 'jp_jongle_4']
                : (s > 0 ? ['cm_roulette_d', 'cm_feinte_g_part_d', 'cm_virage_serre_d', 'jp_feinte_2', 'jp_feinte_4']
                    : ['cm_roulette_g', 'cm_roulette_g2', 'cm_feinte_d_part_g', 'cm_virage_serre_g', 'jp_feinte_1', 'jp_feinte_3'])
                    .concat(['mv_change_direction', 'cm_zigzag', 'jp_feinte_5', 'jp_talon_1'])).filter(has);
            // lancé : seulement des gestes de course (feinte de corps, crochet) ; les gestes sur place sont pour l'arrêt
            if (P.spd > 3 && T0 !== 'sombrero') {
                const run = list.filter(c => /^(cm_feinte|cm_virage|cm_course_virage|cm_zigzag|mv_change)/.test(c) || (T0 === 'roulette' && /^cm_roulette/.test(c)));
                if (!run.length) run.push(...(s > 0 ? ['cm_feinte_g_part_d', 'cm_virage_serre_d'] : ['cm_feinte_d_part_g', 'cm_virage_serre_g']).filter(has));
                if (run.length) list.splice(0, list.length, ...run);
            }
            // joué presque en entier (avant : coupé à 0,85 s, le geste ne se voyait pas)
            if (list.length) playOnce(P, list[(Math.random() * list.length) | 0], T0 === 'sombrero' ? 1.4 : 1.2, { fade: 0.08, max: T0 === 'sombrero' ? 900 : 1250 });            if (D) lookAt(D, P.x, P.z, 700);
        } else if (ev.type === 'post' || ev.type === 'rebound') {
            // sur le poteau, sur la barre, ou ballon repoussé par le gardien : la tribune retient son souffle
            try { if (typeof SFX !== 'undefined' && SFX.ooh) SFX.ooh(); } catch (e) {}
            // le tireur n'en revient pas (mains sur la tête) — seulement s'il s'est arrêté
            if (ev.type === 'post' && P) react(P, ['rx_decu', 'rx_triste', 'm2_disappointed', 'm2_golf_bad_shot', 'm2_golf_bad_shot_2'], 700, 2200);
        } else if (ev.type === 'clear' && P) {
            // sauvetage sur la ligne : le défenseur glisse pieds devant au-devant du ballon qui arrive
            const bp = S.ball.position;
            slideOn(P, { x: bp.x, z: bp.z }, true);
            try { if (typeof SFX !== 'undefined' && SFX.ooh) SFX.ooh(); } catch (e) {}
        } else if (ev.type === 'beaten' && P) {
            // défenseur éliminé : pris à contre-pied, il se retourne (il ne tombe pas)
            const V = S.players[ev.vsSide] && S.players[ev.vsSide][ev.vs];
            if (V) lookAt(P, V.x, V.z, 400);
            if (has('mv_running_turn_180')) schedule(250, () => { if (!P.once || now() >= P.once.until) playOnce(P, 'mv_running_turn_180', 1.3, { fade: 0.12, max: 1000 }); });
        } else if (ev.type === 'tackle' && P) {
            const L = S.players[ev.loserSide] && S.players[ev.loserSide][ev.loser];
            if (L) lookAt(P, L.x, L.z, 500);
            // Moteur physique : le geste du tacle est déjà parti (« tkl »). Tacle propre : rien de
            // plus ; faute : seule la victime réagit (elle est fauchée), voir plus bas.
            if (ev.seen && !ev.foul) {
                // RÈGLE (retour testeur) : on ne tombe QUE sur un tacle glissé. Tacle debout : le porteur
                // perd le ballon et continue sa course, sans trébucher.
                if (ev.fall && L && !L.isGK) fallOn(L, 0);       // (décidé par la simulation, qui le garde au sol)
                return;
            }
            if (ev.intercept) {
                // interception : il coupe la trajectoire et contrôle
                const ic = pickClip(byPace(P, ['g_interfere_idle_000_front', 'g_interfere_idle_000_side', 'receive_soccerball'], ['g_interfere_walk_000_stretch', 'g_interfere_walk_000_decel_side_behind', 'g_trap_walk_lastditch_000_frombehind_decel'], ['g_interfere_sprint_000_reach', 'g_trap_sprint_lastditch_000_decel_decel_stretch', 'g_ballcontrol_sprint_lastditch_020_decel_stretch']));
                playOnce(P, has(ic) ? ic : 'receive_soccerball', /^g_/.test(ic) ? 1.05 : 1.6, { fade: 0.08, max: 800 });
                return;
            }
            // Trop loin du porteur pour le toucher : pas de tacle dans le vide, il récupère le ballon.
            // (une faute, elle, est toujours au contact : la simulation ne la siffle qu'à moins de 2 m)
            const dL = L ? Math.hypot(P.x - L.x, P.z - L.z) : 99;
            if (dL > (ev.foul ? 4 : 2.6) && !ev.seen) {
                playOnce(P, has('receive_soccerball') ? 'receive_soccerball' : 'kick_soccerball_1', 1.6, { fade: 0.08, max: 800 });
                return;
            }
            // au contact : il finit son geste sur le ballon (à ~0,9 m du porteur), sans glisser à côté
            if (L && dL > 1.1) { const k = (dL - 0.9) / dL, f = ev.foul ? 0.85 : 0.6; P.off[0] += (L.x - P.x) * k * f; P.off[1] += (L.z - P.z) * k * f; }
            // FAUTE (modèle FGA) : le fautif arrive dans les jambes, la victime TOMBE toujours — c'est
            // ce contact que l'arbitre siffle. Avant, la faute ressemblait à un tacle propre (la
            // victime ne tombait qu'une fois sur deux à six) : coup franc « sans action de faute ».
            if (ev.foul && L && !L.isGK) {
                // Le fautif reste le plus souvent DEBOUT (tacle debout dans les jambes) : le tacle glissé
                // fige le joueur au sol et, enchaîné avec la chute de la victime, ressemblait à de la
                // « break dance » (retour testeur). Glissé seulement de face, lancé, une fois sur quatre.
                const slideF = ev.seen ? !!ev.slide : (!!ev.down || (dL <= 1.5 && Math.random() < 0.35));
                if (!ev.seen) { if (slideF) slideOn(P, L); else pokeOn(P); }
                lookAt(L, P.x, P.z, 300);
                // Retour testeur (« il y a encore des chutes ») : fauché par derrière ou blessé, il tombe ;
                // accroché de face, le plus souvent il est seulement déséquilibré et reste debout.
                // RÈGLE (retour testeur) : seule une faute en tacle GLISSÉ met la victime au sol. Accroché
                // debout, il s'arrête net et proteste — il ne trébuche pas.
                if (!slideF) {
                    const stop = ['cm_course_arret_net', 'mv_run_to_stop_3'].filter(has);
                    if (stop.length) schedule(140, () => playOnce(L, stop[(Math.random() * stop.length) | 0], 1.3, { fade: 0.1, max: 900 }));
                    const prot0 = ['co_dismissing_gesture', 'co_shaking_head_no', 'rx_conteste', 'rx_crie'].filter(has);
                    if (prot0.length && Math.random() < 0.5) schedule(1200, () => { if (!L.once || now() >= L.once.until) playOnce(L, prot0[(Math.random() * prot0.length) | 0], 1.1, { fade: 0.15, max: 1600 }); });
                    return;
                }
                fallOn(L, ev.down ? 3600 : 0);
                // le fautif lève la main ou conteste, une fois debout
                const prot = ['co_dismissing_gesture', 'co_shaking_head_no', 'rx_conteste', 'rx_conteste_2', 'rx_montre_colere'].filter(has);
                if (prot.length && Math.random() < 0.5) schedule(1500, () => { if (!P.once || now() >= P.once.until) playOnce(P, prot[(Math.random() * prot.length) | 0], 1.1, { fade: 0.15, max: 1600 }); });
                return;
            }
            // tacle : debout ou glissé selon la vitesse ; l'adversaire est parfois déséquilibré, tombe et se relève
            // 1.0.43 : glissé seulement au contact (le glissé fige le joueur sur place : lancé de plus
            // loin, il glissait dans le vide à côté du porteur) ; au-delà, tacle debout.
            // Tacle PROPRE : le défenseur prend le ballon, le porteur reste debout. Retour testeur
            // (« les joueurs ne font que tomber ») : on ne tombe plus sur un tacle régulier — seule
            // une faute met un joueur au sol. Au contact, le porteur est au plus déséquilibré.
            const slide = P.spd > 3 && dL <= 1.3 && Math.random() < 0.2;
            if (slide) slideOn(P, L); else pokeOn(P);
            if (slide && L && !L.isGK && Math.random() < 0.5 && Math.hypot(L.x - P.x, L.z - P.z) < 1.6) fallOn(L, 0);
        } else if (ev.type === 'duel' && P) {
            // 1 contre 1 : face-à-face, puis au contact le porteur feinte et passe (ou se fait prendre)
            const D = S.players[ev.defSide] && S.players[ev.defSide][ev.def];
            const wait = Math.max(0, (ev.t || now()) + (ev.at || 900) - now());
            if (D) { lookAt(D, P.x, P.z, wait + 400); lookAt(P, D.x, D.z, Math.max(200, wait - 250)); }
            if (ev.win) {
                // côté de l'élimination, vu par le porteur : feinte de l'autre côté, il part du bon
                let s = ev.lat || 1;
                try { const n = MATCHSIM.playerNow(ev.side, ev.idx), dir = MATCHSIM.team(ev.side).dir; s = sideOf(P, wx(n.x + dir * 6), wz(n.y + (ev.lat || 1) * 5)) > 0 ? 1 : -1; } catch (e) {}
                const move = s > 0 ? pickClip(['cm_feinte_g_part_d', 'cm_roulette_d', 'cm_virage_serre_d', 'jp_feinte_1', 'jp_feinte_2'])
                    : pickClip(['cm_feinte_d_part_g', 'cm_roulette_g', 'cm_roulette_g2', 'cm_virage_serre_g', 'jp_feinte_3', 'jp_feinte_4']);
                schedule(Math.max(0, wait - 420), () => { if (has(move)) playOnce(P, move, 1.25, { fade: 0.1, max: 1300 }); });
                if (D && !D.isGK) {
                    // le défenseur tend la jambe trop tard, puis se retourne. 1.0.43 : plus de tacle glissé
                    // dans le vide ici — vu de loin, on aurait dit un joueur qui glisse et tombe tout seul.
                    schedule(Math.max(0, wait - 120), () => { if (Math.hypot(D.x - P.x, D.z - P.z) < 2.2) pokeOn(D); });
                    if (has('mv_running_turn_180')) schedule(wait + 700, () => playOnce(D, 'mv_running_turn_180', 1.3, { fade: 0.12, max: 1100 }));   // il se retourne, trop tard
                }
            } else if (Math.random() < 0.5) {
                // il tente quand même son geste, le défenseur l'attend (le tacle suit au contact)
                schedule(Math.max(0, wait - 450), () => { const m = pickClip(['jp_feinte_5', 'cm_zigzag', 'jp_drib_a1']); if (has(m)) playOnce(P, m, 1.3, { fade: 0.1, max: 700 }); });
            }
        } else if (ev.type === 'shoulder' && P) {
            // épaule contre épaule pendant la course : les deux se regardent, l'un est déséquilibré
            const V = S.players[ev.vsSide] && S.players[ev.vsSide][ev.vs];
            if (!V) return;
            const wait = Math.max(0, (ev.t || now()) + (ev.at || 1200) - now());
            schedule(Math.max(0, wait - 500), () => { lookAt(P, V.x, V.z, 700); });
            schedule(wait, () => {
                if (Math.hypot(P.x - V.x, P.z - V.z) > 1.2) return;          // trop loin pour un contact crédible
                // épaule contre épaule : un contact, pas une chute — le plus léger perd l'équilibre une fois sur trois
                const L = Math.random() < 0.55 ? V : P;
                // (moteur physique : simple contact, personne ne trébuche — retour testeur « ils tombent »)
                // (retour testeur : plus de chute ni de trébuchement au contact — on court normalement)
                void L;
            });
        } else if (ev.type === 'aerial' && P) {
            // duel aérien sur un centre : le défenseur saute avec l'attaquant
            const V = S.players[ev.vsSide] && S.players[ev.vsSide][ev.vs];
            const wait = Math.max(0, (ev.t || now()) + (ev.at || 1200) - now());
            if (V) schedule(Math.max(0, wait - 900), () => lookAt(P, V.x, V.z, 900));
            schedule(Math.max(0, wait - 300), () => {
                // + vraie détente (GRF) : il saute au duel, appel d'un ou deux pieds
                const h = pickClip(['soccer_header', 'header', 'header_soccerball', 'jp_tete_1', 'g_interfere_idle_000_header_jump', 'g_interfere_sprint_000_header_jump', 'g_pass_idle_nonbase_070_header_jump']);
                if (has(h) && !P.once) playOnce(P, h, /^g_/.test(h) ? 1.0 : 1.45, { fade: 0.08, max: 1100 });
            });
        } else if (ev.type === 'offside') {
            // la ligne du hors-jeu apparaît sur la pelouse, à hauteur de l'avant-dernier défenseur, puis s'efface
            offsideLine(wx(ev.line));
            if (P && !P.isGK) { const g = ['co_dismissing_gesture', 'co_shaking_head_no', 'rx_conteste'].filter(has); if (g.length) schedule(450, () => { if (!P.once || now() >= P.once.until) playOnce(P, g[(Math.random() * g.length) | 0], 1.1, { fade: 0.15, max: 1500 }); }); }
        } else if (ev.type === 'claimrun' && P) {
            // le gardien sort sur un centre : bras levés, il capte à hauteur de tête
            const wait = Math.max(0, (ev.t || now()) + ev.at - now()), h = pickClip(['gk_catch_1', 'gk_catch_2']);
            schedule(Math.max(0, wait - 420), () => { if (has(h)) playOnce(P, h, 1, { fade: 0.1, max: 1000 }); });
        } else if (ev.type === 'claim' && P) {
            S.gkHold = { P, shot: null, t0: now(), until: now() + 2200 };
        } else if (ev.type === 'overlap' && P) {
            // le latéral prend le couloir : sprint franc
            if (has('mv_sprint')) play(P, 'mv_sprint', true, 1.15, 0.2);
        } else if (ev.type === 'save' && P) {
            benchReact(ev.side === 'H' ? 'A' : 'H', 'chance', 250);   // l'attaquant voit son occasion arrêtée
            const sh = (typeof MATCHSIM !== 'undefined') ? MATCHSIM.shotFly : null;
            if (sh && !sh._gk) { sh._gk = 1; gkReact(sh, MATCHSIM.outcome || 'save'); }      // (d'ordinaire déjà parti : voir frame)
            // arrêt capté (pas détourné en corner) : le ballon finit dans ses gants, dès qu'il arrive sur lui
            const Mo = (typeof MATCHSIM !== 'undefined') ? MATCHSIM : null;
            if (Mo && Mo.outcome === 'save' && !(sh && sh.dbl)) {     // (double arrêt : le premier est repoussé)
                const arrive = Math.max(now(), sh ? (sh.t0 + sh.dur) : now());
                S.gkHold = { P, shot: sh, t0: arrive, until: arrive + 3200 };
                // le tireur déçu, un défenseur applaudit son gardien
                const shooter = Mo.lastShooter != null && S.players[ev.side === 'H' ? 'A' : 'H'][Mo.lastShooter];
                if (shooter && Math.random() < 0.45) react(shooter, ['rx_decu', 'rx_triste', 'co_shaking_head_no', 'm2_disappointed', 'm2_thoughtful_head_shake', 'm2_golf_bad_shot_3'], arrive - now() + 500, 2000);
                const mate = S.players[ev.side].filter(Q => Q && Q !== P && !Q.gone).sort((a, b) => Math.hypot(a.x - P.x, a.z - P.z) - Math.hypot(b.x - P.x, b.z - P.z))[0];
                // (pas « rx_applaudit » : le bassin descend à 0,57 m, il s'accroupit — de loin, un
                // joueur qui tombe seul ; retour testeur)
                if (mate && Math.random() < 0.35) react(mate, ['rx_applaudit_2'], arrive - now() + 700, 1600);
            }
        } else if (ev.type === 'card' && P) {
            const foes = S.players[ev.side === 'H' ? 'A' : 'H'] || [];
            const victim0 = foes.filter(Q => Q && !Q.gone && !Q.isGK).sort((a, b) => Math.hypot(a.x - P.x, a.z - P.z) - Math.hypot(b.x - P.x, b.z - P.z))[0];
            // personne ne tombe seul : la victime doit être au contact du fautif (avant : chute à 16 m de tout adversaire)
            // (carton consécutif à une faute vue à l'écran : la victime est déjà tombée, pas de seconde chute)
            const victim = !ev.afterFoul && victim0 && Math.hypot(victim0.x - P.x, victim0.z - P.z) < 1.4 ? victim0 : null;
            // Retour testeur (« ils tombent tout seuls ») : un carton ne fait plus tomber personne.
            // Une chute ne vient que d'une faute VUE (« tackle » foul) ; ici on regarde seulement.
            if (ev.red) {
                if (victim) lookAt(P, victim.x, victim.z, 900);
                // l'expulsé conteste (geste de dépit), sans se battre
                // (pas « rx_abattu » : il tombe à genoux — de loin, un joueur qui s'écroule seul)
                const prot = ['co_dismissing_gesture', 'co_shaking_head_no', 'co_angry_gesture', 'rx_conteste', 'rx_montre_colere'].filter(has);
                if (prot.length) schedule(500, () => playOnce(P, prot[(Math.random() * prot.length) | 0], 1.1, { fade: 0.15, freeze: true, max: 2600 }));
            } else if (victim) lookAt(P, victim.x, victim.z, 700);
        } else if (ev.type === 'block' && P) {
            // contre (modèle FGA) : le défenseur se jette devant le centre ou la frappe — le ballon
            // heurte sa jambe et file derrière la ligne
            const V = S.players[ev.vsSide] && S.players[ev.vsSide][ev.vs];
            if (V) lookAt(P, V.x, V.z, 600);
            const wait = Math.max(0, (ev.t || now()) + (ev.at || 180) - now());
            schedule(Math.max(0, wait - 260), () => {
                // il glisse pieds devant dans la trajectoire du ballon (vrai tacle glissé). Avant :
                // soccer_tackle_2/_3, un plongeon au sol SUR PLACE — vu de loin, un joueur qui tombe seul.
                if (!P.once || now() >= P.once.until) {
                    if (V && Math.hypot(V.x - P.x, V.z - P.z) < 4.5) slideOn(P, V, true); else pokeOn(P);
                }
            });
        } else if (ev.type === 'injury' && P && ev.afterFoul) {
            // blessé sur la faute qu'on vient de voir : il est déjà au sol (voir « tackle »)
        } else if (ev.type === 'injury' && P) {
            // blessure sans faute vue (claquage) : il s'arrête net et se tient, sans chute
            // (retour testeur : aucune chute sans contact)
            const st = ['cm_course_arret_net', 'mv_run_to_stop_3', 'co_shaking_head_no'].filter(has);
            if (st.length) playOnce(P, st[0], 1.0, { fade: 0.15, max: 1400 });
            // puis il se tient la jambe, plié de douleur (debout : anim_extra « ix_douleur »)
            if (has('ix_douleur')) schedule(1300, () => playOnce(P, 'ix_douleur', 1.0, { fade: 0.2, freeze: true, max: 3000 }));
        } else if (ev.type === 'cut') {
            // Coupure « télé » d'un coup de pied arrêté : fondu au noir, les joueurs sont posés
            // à leur place sous le noir, puis l'image revient.
            fadeTo(1, ev.out || 380);
            S.cutIn = ev.inn || 520;
        } else if (ev.type === 'snap') {
            if (S.rec) S.rec.cut = now();
            const f = S.lastFrame;
            ['H', 'A'].forEach(k => (S.players[k] || []).forEach(Q => {
                Q.smx = null; Q.off[0] = Q.off[1] = 0; Q.once = null;
                Q.px = Q.sx; Q.pz = Q.sz; Q.vx = Q.vz = 0; Q.spd = 0; Q.moving = false;
            }));
            if (f) { S.bsx = wx(f.ball.x); S.bsz = wz(f.ball.y); }
            S.camSnap = true;
            fadeTo(0, S.cutIn || 520);
        } else if (ev.type === 'goal') {
            // Le ballon arrive au fond des filets : tout est calé sur SON arrivée.
            const sh = (typeof MATCHSIM !== 'undefined') ? MATCHSIM.shotFly : null;
            const delay = sh ? Math.max(0, sh.t0 + sh.dur - now()) : 0;
            decorCheer(ev.side, delay);
            if (ev.side === 'H' && S.tifo) S.tifoUntil = Math.max(S.tifoUntil || 0, now() + delay + 12000);   // le tifo se relève
            benchReact(ev.side, 'goal', delay + 150);
            schedule(delay + 100, () => { try { fxGoal(ev.side); } catch (e) {} });
            if (ev.side === 'H' && dress() && dress().party) schedule(delay + 1100, () => { try { fxGoal('H'); } catch (e) {} });
            const plan = (!S.camHook && !S.rp) ? planCelebration(ev.side, P, delay) : null;
            if (!S.camHook) {
                S.recFreezeAt = now() + delay + 650;
                schedule(delay + (plan ? plan.replayAt : 2900), () => { try { startReplay(ev.side); } catch (e) { console.warn('[3D] ralenti', e); } S.recFreezeAt = 0; });
            }
            if (S.decor && S.decor.screen) schedule(delay, () => { if (S.decor.screen) S.decor.screen.goalUntil = now() + 6000; });
            // gardien battu : il plonge pendant que le ballon arrive, pas avant
            const other = ev.side === 'H' ? 'A' : 'H';
            const gk = S.players[other][0];
            // Il plonge du côté où va le ballon (trop tard pour l'atteindre) ; dans l'axe, il est pris à contre-pied.
            if (gk && sh && !sh._gk) {
                const shG = (typeof MATCHSIM !== 'undefined') ? MATCHSIM.shotFly : null;
                const gs = shG ? sideOf(gk, wx(shG.toX), wz(shG.toY)) : 0;
                if (Math.abs(gs) >= 1.0) schedule(Math.max(0, delay - 300), () => playOnce(gk, pickSide(['gk_diving_save', 'gk_diving_save_2'], gs > 0 ? 1 : -1), 1.45, { fade: 0.08, freeze: true }));
                else schedule(Math.max(0, delay - 350), () => playOnce(gk, 'gk_miss', 1.3, { fade: 0.1 }));
            }
            const pick = (pool0) => { const ok = (pool0 || CELEBRATIONS.concat(CX_STAND)).filter(c => S.clips.has(c) && celOpen(ev.side)(c)); const last = S.lastCel; const pool = ok.length > 1 ? ok.filter(c => c !== last) : ok;
                const c = pool[Math.floor(Math.random() * pool.length)]; S.lastCel = c; return c; };
            // célébration du buteur : il a le temps de la jouer en entier (le moteur
            // retient le jeu pendant ce temps-là)
            const scorer = P;
            if (scorer) {
                const t0c = now() + delay;
                let flew = false;
                const own = userCelebration(ev.side);
                const go = () => {
                    if (!flew && own && CX_TRAVEL[own] && has(own)) {          // glissade achetée : elle passe d'abord
                        flew = true; const m = CX_TRAVEL[own];
                        playOnce(scorer, own, 1.0, { fade: 0.12, freeze: true, max: m[0] * 1000, glide: { dx: Math.sin(scorer.yaw) * m[1], dz: Math.cos(scorer.yaw) * m[1], ms: m[0] * 900 } });
                        schedule(m[0] * 1000 + 250, go);
                        return;
                    }
                    // lancé dans sa course : une fois sur deux, salto, roue ou glissade (anim_extra), dans le sens
                    // de sa course et sur la distance du geste capté ; puis il célèbre une fois arrêté
                    if (!flew && scorer.spd > 2.5 && Math.random() < 0.5) {
                        flew = true;
                        const tv = Object.keys(CX_TRAVEL).filter(c => has(c) && celOpen(ev.side)(c));
                        if (tv.length) {
                            const c = tv[(Math.random() * tv.length) | 0], m = CX_TRAVEL[c];
                            playOnce(scorer, c, 1.0, { fade: 0.12, freeze: true, max: m[0] * 1000, glide: { dx: Math.sin(scorer.yaw) * m[1], dz: Math.cos(scorer.yaw) * m[1], ms: m[0] * 900 } });
                            schedule(m[0] * 1000 + 250, go);
                            return;
                        }
                    }
                    flew = true;
                    // il court tant qu'il se déplace ; il célèbre une fois arrivé (au plus tard après 2,6 s)
                    if (scorer.spd > 1.2 && now() - t0c < 2600) { schedule(150, go); return; }
                    const clip = (own && has(own) && !CX_TRAVEL[own] && own) || pick();
                    if (clip) playOnce(scorer, clip, 1.0, { fade: 0.15, freeze: true, frac: 1.0, max: 3200 });
                };
                schedule(delay + 350, go);
            }
            // les trois coéquipiers les plus proches viennent le féliciter
            if (scorer) {
                const mates = S.players[ev.side].filter(Q => Q !== scorer && !Q.isGK)
                    .sort((a, b) => Math.hypot(a.x - scorer.x, a.z - scorer.z) - Math.hypot(b.x - scorer.x, b.z - scorer.z))
                    .slice(0, 3);
                mates.forEach((Q, k) => schedule(delay + 1100 + k * 220, () => {
                    const clip = pick(Math.random() < 0.6 ? CX_MATES : null);
                    if (clip) playOnce(Q, clip, 1.0, { fade: 0.2, frac: 0.8, max: 1800 });
                }));
            }
        }
    }

    // ═══ RÉALISATION DES BUTS : plans rapprochés selon les circonstances ═════════
    // Entre le but et le ralenti, comme à la télévision : gros plan sur le buteur qui célèbre,
    // puis sur les bancs. Le montage dépend du match :
    //   • but « normal »          : buteur, puis son entraîneur qui exulte ;
    //   • but décisif (égalisation ou but qui donne l'avantage après la 60e, tout but après la 80e) :
    //     buteur plus long, plan large quand les coéquipiers arrivent, entraîneur qui exulte,
    //     puis l'entraîneur adverse, mains sur la tête ;
    //   • large avance (3 buts ou plus) : simple plan court sur le buteur, c'est la routine ;
    //   • but encaissé par VOTRE équipe : le buteur adverse, puis votre entraîneur dépité.
    // Célébrations de la Boutique : chacune a son geste capté. « Classique » garde la variété d'origine.
    const SHOP_CEL = { sprint: 'cx_roue', knee_slide: 'cx_glissade', ultras: 'cx_torse', fireworks: 'cx_backflip', legend: 'cx_salut', continental: 'cx_samba' };
    // Gestes vendus : absents de tous les matchs tant qu'ils ne sont pas achetés ; après l'achat, ils
    // s'ajoutent à ceux des joueurs de VOTRE club (jamais à l'adversaire).
    const SOLD = { cx_roue: 'sprint', cx_glissade: 'knee_slide', cx_glissade_dos: 'knee_slide', cx_torse: 'ultras', cx_backflip: 'fireworks', cx_salto_avant: 'fireworks', cx_salto_vrille: 'fireworks', cx_salut: 'legend', cx_samba: 'continental' };
    function celOpen(side) {
        let mine = false; try { mine = (side === 'H' ? S.teams.home : S.teams.away) === app.userClubName; } catch (e) {}
        return c => !SOLD[c] || (mine && app.ownsCelebration(SOLD[c]));
    }
    function userCelebration(side) {
        try { const club = side === 'H' ? S.teams.home : S.teams.away; return club === app.userClubName ? SHOP_CEL[app.activeCelebration] || null : null; } catch (e) { return null; }
    }
    function planCelebration(side, scorer, delay) {
        if (!scorer || (typeof MATCHSIM !== 'undefined' && MATCHSIM.psoGoal)) return null;
        const lm = window.app && app.liveMatch;
        const min = lm ? (lm.minute || 0) : 0;
        // le score est déjà à jour (le match compte le but avant de l'annoncer à la 3D)
        const hs = lm ? lm.homeScore || 0 : 0, as = lm ? lm.awayScore || 0 : 0;
        const diff = side === 'H' ? hs - as : as - hs;
        const userSide = window.app && S.teams.home === app.userClubName ? 'H' : window.app && S.teams.away === app.userClubName ? 'A' : null;
        const other = side === 'H' ? 'A' : 'H';
        const bench = S.bench || {};
        const coachOf = (k) => bench[k] && bench[k].coach && bench[k].coach.P;
        const big = min >= 80 || ((diff === 0 || diff === 1) && min >= 60);
        const rout = diff >= 3;
        const conceded = userSide && userSide === other;
        const T0 = delay + 650;
        const shots = [];
        let at = T0;
        const add = (kind, P, ms, o) => { if (!P) return; shots.push(Object.assign({ kind, P, at, until: at + ms }, o || {})); at += ms; };
        if (rout) { add('player', scorer, 2000, { dist: 4.4 }); add('coach', coachOf(side), 1800); }
        else if (conceded) { add('player', scorer, 2000, { dist: 4.6 }); add('coach', coachOf(other), 2800, { sad: true }); }
        else if (big) {
            add('player', scorer, 2400, { dist: 3.8 });
            add('group', scorer, 1600, { dist: 7.5 });
            add('coach', coachOf(side), 2600);
            add('coach', coachOf(other), 2400, { sad: true });
        } else { add('player', scorer, 2300, { dist: 4.2 }); add('coach', coachOf(side), 2500); add('coach', coachOf(other), 1600, { sad: true }); }
        if (!shots.length) return null;
        // les horaires sont relatifs à maintenant
        const base = now();
        S.cel = { shots };
        shots.forEach(sh => { sh.at += base; sh.until += base; });
        S.cel.end = base + at + 60;
        // le match patiente pendant la réalisation (la scène du but est déjà verrouillée ~3 s)
        try { if (typeof MATCHSIM !== 'undefined') MATCHSIM.holdScene(at + 2500); } catch (e) {}
        return { replayAt: Math.max(2900, at + 120) };
    }
    // ═══ COUP DE SIFFLET FINAL ═══ les vainqueurs se rejoignent et font la fête devant leur public, les
    // battus restent dispersés, tête basse. Match nul : tout le monde salue. La scène tourne en boucle
    // derrière le bouton « Fin du match » : personne n'est obligé d'attendre.
    function fullTime(win) {
        if (!S.ready || !S.enabled || !S.running || S.party || S.camHook) return false;
        if (S.rp) { schedule(400, () => fullTime(win)); return true; }          // le ralenti du dernier but se termine d'abord
        const T = now(), W = win || 'H', L = W === 'H' ? 'A' : 'H', at = new Map(), HZ = PITCH_H / 2;
        const gx = W === 'H' ? 5 : -5, gz = HZ - 15;
        const ok = k => (S.players[k] || []).filter(P => P && !P.gone);
        const spot = (P, x, z, yaw) => at.set(P, { x, z, yaw, cx: P.x, cz: P.z, v: 4.2 + Math.random() * 1.3, next: 0 });
        if (win) {
            // demi-cercle ouvert vers la caméra
            ok(W).forEach((P, i, a) => { const u = a.length > 1 ? i / (a.length - 1) : 0.5, g = Math.PI * (0.02 + 0.96 * u), r = 3.9 + (i % 2) * 1.1; spot(P, gx + Math.cos(g) * r, gz + Math.sin(g) * r * 0.62, Math.PI + (0.5 - u) * -0.7); });
            ok(L).forEach(P => spot(P, clamp(P.x, -34, 34) * 0.8 - gx * 3, clamp(P.z, -22, 6), Math.random() * 6.28));
        } else ['H', 'A'].forEach(k => ok(k).forEach((P, i, a) => { const d = k === 'H' ? -1 : 1; spot(P, d * (4 + (i % 6) * 2.1), gz - 1.5 - (i / 6 | 0) * 2.4, Math.PI); }));
        S.cel = null; S.recFreezeAt = 0;
        S.party = { win, at, t0: T, joy: CX_STAND.concat(CX_MATES).filter(c => has(c) && celOpen(W)(c)), sad: ['rx_decu', 'rx_triste', 'm2_disappointed', 'co_shaking_head_no', 'm2_thoughtful_head_shake'].filter(has), hi: ['mv_cheering', 'cx_victoire', 'm2_cheering_2'].filter(has), camAt: T + 1500 };
        if (win) {
            decorCheer(W, 0);
            benchReact(W, 'goal', 200);
            [900, 5200].forEach(ms => schedule(ms, () => { if (S.party) try { decorCheer(W, 0); fxGoal(W); } catch (e) {} }));
        }
        return true;
    }
    // Position des joueurs pendant la fête : ils trottinent jusqu'à leur place, puis chacun joue ses gestes.
    function partyFrame(f) {
        const p = S.party, t = now(), h = Math.min(S.rdt || 0.016, 0.1);
        const out = { ball: { x: 50, y: 50, z: 0 }, ev: [] };
        ['H', 'A'].forEach(k => {
            const joy = p.win ? (p.win === k ? p.joy : p.sad) : p.hi, own = p.win === k ? userCelebration(k) : null;
            out[k] = f[k].map((d, i) => {
                const P = S.players[k][i], q = P && p.at.get(P);
                if (!q) return d;
                const dx = q.x - q.cx, dz = q.z - q.cz, m = Math.hypot(dx, dz), v = p.win && p.win !== k ? 1.5 : q.v;
                if (m > 0.05) { const st = Math.min(m, v * h); q.cx += dx / m * st; q.cz += dz / m * st; }
                if (m < 0.4) {
                    P.faceYaw = q.yaw; P.faceUntil = t + 500;
                    if (!q.next) q.next = t + 250 + Math.random() * 700;
                    if (t > q.next && !P.once && P.spd < 0.5 && joy.length) {
                        const c = own && !CX_TRAVEL[own] && has(own) && Math.random() < 0.4 ? own : pick(joy);
                        playOnce(P, c, 1, { fade: 0.2, freeze: true, max: 3400 });
                        q.next = t + (p.win === k ? 3500 : 5200) + Math.random() * (p.win === k ? 700 : 4000);
                    }
                }
                return Object.assign({}, d, { x: q.cx / M_X + 50, y: 50 - q.cz / M_Z, carrier: false });
            });
        });
        // réalisation : plan large, gros plans, entraîneur, battus… puis on recommence
        if (t > p.camAt && !S.cel) {
            const list = k => (S.players[k] || []).filter(P => p.at.has(P) && !P.isGK), W = p.win || 'H', L = W === 'H' ? 'A' : 'H';
            const mid = list(W)[(list(W).length / 2) | 0], co = S.bench && S.bench[W] && S.bench[W].coach && S.bench[W].coach.P;
            const shots = []; let a = t;
            const add = (kind, P, ms, o) => { if (P) { shots.push(Object.assign({ kind, P, at: a, until: a + ms }, o)); a += ms; } };
            add('group', mid, 5200, { dist: 11, spin: p.n ? -1 : 1 });
            add('player', pick(list(W)), 3000, { dist: 4.6 });
            if (!p.n) add('coach', co, 2600);
            add('player', pick(list(p.win ? L : 'A')), 2600, { dist: 4.8 });
            p.n = (p.n || 0) + 1;
            if (shots.length) S.cel = { shots, end: a };
        }
        return out;
    }
    function celBars(on) {
        let el = S.celEl;
        if (!el && on && S.container) {
            el = S.celEl = document.createElement('div');
            el.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:14;opacity:0;transition:opacity .2s';
            el.innerHTML = '<i style="position:absolute;left:0;right:0;top:0;height:9%;background:#000"></i><i style="position:absolute;left:0;right:0;bottom:0;height:9%;background:#000"></i>';
            S.container.appendChild(el);
        }
        if (el) el.style.opacity = on ? '1' : '0';
    }
    // Renvoie true si la réalisation a la main sur la caméra pour cette image.
    function celCamera(dt) {
        const c = S.cel, t = now(), cam = S.camera, B = S.B;
        if (S.rp || S.camHook || t >= c.end) {
            S.cel = null; celBars(false); cam.fov = S.camFov0 || 0.62; return false;
        }
        const sh = c.shots.find(x => t >= x.at && t < x.until);
        if (!sh) return false;                                    // avant le premier plan : caméra de jeu
        if (S.camFov0 == null) S.camFov0 = cam.fov;
        cam.fov = sh.kind === 'group' ? 0.62 : 0.55;
        celBars(true);
        // position réelle du corps (bassin) : les gestes du banc déplacent le personnage hors de son point d'ancrage
        const P = sh.P, hip = P.bones && (P.bones.get('mixamorig:Hips') || [...P.bones.values()].find(n => /hips/i.test(n.name)));
        const hp = hip ? hip.getAbsolutePosition() : P.holder.position, px = hp.x, pz = hp.z;
        if (c.cur !== sh) {                                       // nouveau plan : coupe franche, cadrage posé
            c.cur = sh;
            if (sh.kind === 'coach') {
                // depuis la pelouse, de trois quarts, vers le banc
                const toPitch = pz > 0 ? -1 : 1;
                sh.ang = Math.atan2(toPitch, (px > 0 ? -0.45 : 0.45));
            } else sh.ang = Math.atan2(-pz, -px) + (Math.random() - 0.5) * 0.8;   // le public en arrière-plan
            sh.cx = px; sh.cz = pz;
        }
        const k = 1 - Math.exp(-dt * 5);
        sh.cx += (px - sh.cx) * k; sh.cz += (pz - sh.cz) * k;
        const life = (t - sh.at) / 1000;
        const ang = sh.ang + (sh.kind === 'coach' ? 0.05 : 0.16) * life * (sh.spin || 1);   // lent travelling circulaire
        const dist = (sh.dist || (sh.kind === 'coach' ? 3.6 : 5)) + (sh.kind === 'group' ? 0 : 0.8) - (sh.kind === 'group' ? 0 : life * 0.3);   // léger zoom avant
        const h = sh.kind === 'group' ? 2.6 : 1.7;
        cam.position.set(sh.cx + Math.cos(ang) * dist, h, sh.cz + Math.sin(ang) * dist);
        (S.celT || (S.celT = new B.Vector3())).set(sh.cx, sh.kind === 'group' ? 0.6 : (sh.kind === 'coach' ? 0.95 : 1.0), sh.cz);
        cam.setTarget(S.celT);
        return true;
    }

    // ═══ RALENTI DU BUT (comme à la télé) ══════════════════════════════════════
    // Le moteur 3D garde en mémoire les 8 dernières secondes de jeu (positions des joueurs et du
    // ballon, frappes). Après un but, l'action est rejouée au ralenti avec une caméra au ras de la
    // pelouse, puis le direct reprend. Pendant ce temps le match reste arrêté (chrono figé).
    const REC_MS = 9000;
    function recordFrame(f, t) {
        const R = S.rec || (S.rec = { frames: [], shots: [] });
        const cp = arr => arr.map(d => ({ x: d.x, y: d.y, carrier: d.carrier, off: d.off }));
        R.frames.push({ t, H: cp(f.H), A: cp(f.A), ball: { x: f.ball.x, y: f.ball.y, z: f.ball.z || 0 } });
        while (R.frames.length && t - R.frames[0].t > REC_MS) R.frames.shift();
        while (R.shots.length && t - R.shots[0].t > REC_MS) R.shots.shift();
        if (R.gest) while (R.gest.length && t - R.gest[0].t > REC_MS) R.gest.shift();
    }
    // ce qui était RÉELLEMENT à l'image (ballon au pied, joueurs lissés, orientation) : le ralenti le rejoue tel quel
    function recordShown(t) {
        const fr = S.rec && S.rec.frames[S.rec.frames.length - 1]; if (!fr || fr.t !== t || fr.d) return;
        const H = S.players.H, A = S.players.A, d = fr.d = new Float32Array(3 + (H.length + A.length) * 3), b = S.ball.position;
        d[0] = b.x; d[1] = b.y; d[2] = b.z;
        H.concat(A).forEach((P, i) => { if (P) { d[3 + i * 3] = P.x; d[4 + i * 3] = P.z; d[5 + i * 3] = P.yaw; } });
    }
    // RALENTI (refait le 2 janv. 2027) : images intermédiaires calculées entre deux images enregistrées (plus de saccade),
    // vitesse qui glisse de presque normale à lente sur la frappe, deux prises de vue au téléobjectif comme à la télévision.
    function startReplay(side) {
        const R = S.rec; if (!R || S.rp || !S.enabled) return;
        const frames = R.frames.filter(fr => fr.d && fr.t >= (R.cut || 0) + 80); if (frames.length < 30) return;
        const last = frames[frames.length - 1].t, shot = R.shots.filter(x => x.t >= frames[0].t).pop();
        let tG = null; for (const fr of frames) if ((!shot || fr.t > shot.t) && Math.abs(fr.d[0]) > PITCH_W / 2 - 0.1) { tG = fr.t; break; }
        if (tG == null) tG = last - 500;
        const tS = shot ? Math.min(shot.t + 220, tG - 150) : tG - 900, at = v => Math.min(last, Math.max(frames[0].t, v));
        const plans = [
            { from: at(tS - 3200), end: at(tG + 450), slow: tS - 420, v0: 0.9, v1: 0.42, view: 'side' },
            { from: at(tS - 620), end: at(tG + 750), slow: 0, v0: 0.36, v1: 0.36, view: 'goal' }];
        const rp = S.rp = { frames, shots: R.shots.slice(), gest: (R.gest || []).filter(g => g.t <= last), plans, pi: -1, side, tS, tG, shooter: shot, v: 1, vn: now(), lastReal: performance.now() };
        if (plans[1].from - plans[0].from < 900) plans.shift();          // action trop courte : une seule prise de vue
        rp.holdLast = MATCHSIM.now();                                  // le match attend la fin du ralenti
        fadeTo(1, 220);
        setTimeout(() => {
            if (S.rp !== rp) return;
            rp.vn = now(); S.nowFn = () => rp.vn;
            rpPlan(0); rp.go = true; rp.realStart = rp.lastReal = performance.now();
            rpOverlay(true); fadeTo(0, 260);
        }, 230);
    }
    // début d'une prise de vue
    function rpPlan(i) {
        const rp = S.rp, p = rp.plans[i];
        rp.pi = i; rp.tr = p.from; rp.i = 0; rp.gi = 0; rp.v = p.v0; rp.d = null; rp.tkP = null;
        while (rp.i < rp.frames.length - 2 && rp.frames[rp.i + 1].t <= p.from) rp.i++;
        ['H', 'A'].forEach(k => S.players[k].forEach(P => { if (P) { P.init = false; P.once = null; P.tn = null; P.gs = null; P.tk = null; P.faceUntil = 0; P.smx = null; } }));
        S.bsx = null; rp.cam = rpView(p);
    }
    // l'horloge de toute la 3D ralentit d'un bloc : gestes, fondus, regards et déplacements restent calés entre eux
    function rpClock(rt) {
        const rp = S.rp, p = rp.plans[rp.pi], real = Math.min(80, rt - rp.lastReal); rp.lastReal = rt;
        const want = rp.tr > p.slow ? p.v1 : p.v0; rp.v += (want - rp.v) * (1 - Math.exp(-real / 160));
        rp.vn += real * rp.v; rp.tr += real * rp.v; S.scene.animationTimeScale = rp.v;
    }
    // l'image rejouée correspondant au temps virtuel du ralenti
    function replayFrame() {
        const rp = S.rp;
        if (!rp.go) { const fr = rp.frames[rp.frames.length - 1];        // le direct reste à l'image le temps du fondu
            return { H: fr.H, A: fr.A, ball: fr.ball, ev: [] }; }
        if (rp.tr >= rp.plans[rp.pi].end) { if (rp.pi + 1 < rp.plans.length) rpPlan(rp.pi + 1); else if (!rp.ending) endReplay(); }
        const tr = Math.min(rp.tr, rp.frames[rp.frames.length - 1].t), from = rp.plans[rp.pi].from;
        while (rp.i < rp.frames.length - 2 && rp.frames[rp.i + 1].t <= tr) rp.i++;
        const a = rp.frames[rp.i], b = rp.frames[rp.i + 1] || a, w = b.t > a.t ? clamp((tr - a.t) / (b.t - a.t), 0, 1) : 0, n = a.d.length, d = rp.d || (rp.d = new Float32Array(n));
        for (let i = 0; i < n; i++) {
            const g = b.d[i] - a.d[i];
            d[i] = i > 2 && i % 3 === 2 ? a.d[i] + angDiff(a.d[i], b.d[i]) * w : Math.abs(g) > 3 ? a.d[i] : a.d[i] + g * w;
        }
        // les gestes rejoués : exactement ceux du direct (même animation, même vitesse, même instant) ; commencé avant la prise de vue, il est repris en cours
        while (rp.gi < rp.gest.length && rp.gest[rp.gi].t <= tr) {
            const g = rp.gest[rp.gi++], el = tr - g.t, P = S.players[g.side] && S.players[g.side][g.idx];
            if (!P || (g.t < from && el > 1900)) continue;
            if (g.kind === 'look') continue;                                 // l'orientation est enregistrée
            if (g.kind === 'tk') { if (el < 900) { P.tk = { k: g.mv, t0: now() - el, s: g.s, sp: 1 }; rp.tkP = P; } continue; }
            const ok = g.kind === 'ges' ? playGeste(P, { ges: Object.assign({}, g.ges, { t0: now() - el }) }) : playOnce(P, g.clip, g.speed, Object.assign({}, g.opts, g.t < from ? { fade: 0.01 } : null));
            P.gs = null; P.tn = null;
            if (ok !== false && P.once && el > 40 && P.cur) {
                const sp = g.kind === 'ges' ? g.ges.sp : g.speed, fps = (P.cur.targetedAnimations[0] && P.cur.targetedAnimations[0].animation.framePerSecond) || 30, h = P.cur.animatables[0], f0 = h ? h.masterFrame : P.cur.from;
                P.cur.goToFrame(Math.min(P.cur.to, Math.max(f0, P.cur.from) + el / 1000 * sp * fps)); P.once.until -= el;
            }
        }
        const fr = w < 0.5 ? a : b;
        return { H: fr.H, A: fr.A, ball: fr.ball, ev: [] };
    }
    // position enregistrée (ballon) à l'instant t, lissée : la caméra ne suit pas chaque touche
    function rpBall(t, sm) {
        const F = S.rp.frames; let x = 0, y = 0, z = 0, k = 0;
        for (const fr of F) { const q = (fr.t - t) / sm; if (q < -2.5 || q > 2.5) continue; const w = Math.exp(-q * q); x += fr.d[0] * w; y += fr.d[1] * w; z += fr.d[2] * w; k += w; }
        if (!k) { const d = F[S.rp.i].d; return [d[0], d[1], d[2]]; }
        return [x / k, y / k, z / k];
    }
    // choix de l'emplacement : celui d'où personne ne cache le ballon
    function rpView(p) {
        const rp = S.rp, D = rp.side === 'H' ? 1 : -1, G = [D * PITCH_W / 2, 1.1, 0], s0 = rpBall(rp.tS, 60), toG = Math.atan2(G[2] - s0[2], G[0] - s0[0]), far = Math.hypot(G[0] - s0[0], G[2] - s0[2]), c = [];
        if (p.view === 'side') [-1, 1].forEach(sd => [-6, -2, 3].forEach(ax => c.push({ k: 'side', sd, ax, h: 3.1, dist: 16, fov: 0.42 })));
        else {
            if (far > 9) [-2.6, 2.6, -4.5, 4.5].forEach(o => c.push({ k: 'fix', x: s0[0] - Math.cos(toG) * 9.5 - Math.sin(toG) * o, y: 2.5, z: s0[2] - Math.sin(toG) * 9.5 + Math.cos(toG) * o, fov: 0.46, goal: 0.35, bonus: 1 }));
            [-1, 1].forEach(sd => c.push({ k: 'fix', x: D * (PITCH_W / 2 - 1.5), y: 2.0, z: sd * 11, fov: 0.5, goal: 0.3 }));
        }
        let best = c[0], bs = -1e9;
        for (const v of c) {
            let m = 9, sc = (v.bonus || 0) + Math.random() * 0.4;
            for (let i = 0; i <= 6; i++) {
                const t = p.from + (Math.min(p.end, rp.tG + 200) - p.from) * i / 6, b = rpBall(t, 250), q = rpCam(v, b), fr = rp.frames.reduce((u, f) => Math.abs(f.t - t) < Math.abs(u.t - t) ? f : u), vx = b[0] - q[0], vz = b[2] - q[2], L = vx * vx + vz * vz || 1;
                if (v.k === 'side') sc -= Math.max(0, 12 - Math.sqrt(L)) * 0.35;      // trop près (corner, ligne de touche) : l'autre côté du terrain
                for (let j = 3; j < fr.d.length; j += 3) { const ox = fr.d[j] - q[0], oz = fr.d[j + 1] - q[2], u = (ox * vx + oz * vz) / L; if (u > -0.05 && u < 0.8) m = Math.min(m, Math.hypot(ox - vx * u, oz - vz * u) + (u > 0.55 ? 0.4 : 0)); }
            }
            sc += Math.min(m, 1.2) * 3; if (sc > bs) { bs = sc; best = v; }
        }
        return Object.assign({ n: 0 }, best);
    }
    function rpCam(v, b) {
        if (v.k === 'fix') return [v.x, v.y, v.z];
        const z = b[2] + v.sd * v.dist, D = S.rp.side === 'H' ? 1 : -1;
        return [clamp(b[0] + D * v.ax, -50, 50), v.h, clamp(z, -PITCH_H / 2 - 2.5, PITCH_H / 2 + 2.5)];
    }
    function endReplay() {
        const rp = S.rp; if (!rp) return;
        if (rp.rec) { try { rp.rec.mr.stop(); } catch (e) {} rp.rec = null; }
        rp.ending = true;
        fadeTo(1, 200);
        setTimeout(() => {
            S.rp = null; S.nowFn = null;
            if (S.camFov0 != null) S.camera.fov = S.camFov0;
            S.scene.animationTimeScale = 1;
            rpOverlay(false);
            ['H', 'A'].forEach(k => S.players[k].forEach(P => { if (P) { P.init = false; P.once = null; P.tn = null; P.gs = null; P.tk = null; P.faceUntil = 0; P.gaitT = 0; P.smx = null; } }));
            S.bsx = null; S.lastT = 0; S.camSnap = true;
            S.lastEvId = (typeof MATCHSIM !== 'undefined' && MATCHSIM.evSeq) || S.lastEvId;
            fadeTo(0, 300);
        }, 220);
    }
    // tant que le ralenti passe, le match reste figé (ordres, minuteries et chrono)
    function holdWhileReplay() {
        const rp = S.rp; if (!rp || typeof MATCHSIM === 'undefined') return;
        const M = MATCHSIM, m = M.now();
        const d = Math.max(0, m - rp.holdLast); rp.holdLast = m;
        try { M.holdUntil = Math.max(M.holdUntil || 0, m + 500); (M._later || []).forEach(e => { e.at += d; }); M.holdScene(800); } catch (e) {}
    }
    // caméra du ralenti : téléobjectif, mouvement d'opérateur (elle sait déjà où va le ballon)
    function replayCamera() {
        const cam = S.camera, rp = S.rp, v = rp.cam, b = rpBall(rp.tr + 60, 260), q = rpCam(v, rpBall(rp.tr, 620)), D = rp.side === 'H' ? 1 : -1;
        if (S.camFov0 == null) S.camFov0 = cam.fov;
        cam.fov = v.fov;
        let lx = b[0], ly = 0.85 + b[1] * 0.35, lz = b[2];
        if (v.goal) { const g = v.goal; lx += (D * PITCH_W / 2 - lx) * g; lz += (0 - lz) * g; ly += (1.2 - ly) * g; }      // le but reste dans le cadre
        cam.position.set(q[0], q[1], q[2]);
        cam.setTarget((S.rpT || (S.rpT = new S.B.Vector3())).set(lx, ly, lz));
    }
    // bandeau « RALENTI » (charte : orange, noir)
    function rpOverlay(on) {
        let el = S.rpEl;
        if (!el && on && S.container) {
            el = S.rpEl = document.createElement('div');
            el.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:14;opacity:0;transition:opacity .25s';
            el.innerHTML = '<b style="position:absolute;left:14px;top:calc(9% + 52px);display:flex;align-items:center;gap:8px;padding:4px 12px 3px;' +
                'font:italic 700 20px Teko,Impact,sans-serif;letter-spacing:.06em;color:#0a0e17;' +
                'background:#f97316;border-radius:4px">' +
                '<span style="width:9px;height:9px;border-radius:50%;background:#0a0e17;animation:aecmRpBlink 1s steps(2) infinite"></span>RALENTI</b>' +
                '<button type="button" class="aecm-rp-rec" style="position:absolute;right:96px;top:calc(9% + 10px);pointer-events:auto;display:flex;align-items:center;gap:8px;padding:7px 14px;border:0;border-radius:999px;' +
                'font:700 12px Inter,Arial,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#eef2f6;background:rgba(10,14,23,.72)"><span style="width:10px;height:10px;border-radius:50%;background:#f97316"></span>' + recLabel('Enregistrer le but') + '</button>';
            el.querySelector('.aecm-rp-rec').onclick = (e) => { e.stopPropagation(); recordGoal(); };
            if (!document.getElementById('aecm-rp-style')) { const st = document.createElement('style'); st.id = 'aecm-rp-style'; st.textContent = '@keyframes aecmRpBlink{50%{opacity:0}}'; document.head.appendChild(st); }
            S.container.appendChild(el);
        }
        if (el) el.style.opacity = on ? '1' : '0';
        const btn = el && el.querySelector('.aecm-rp-rec');
        if (btn) { btn.style.display = on && !(S.rp && S.rp.rec) ? 'flex' : 'none'; btn.lastChild.textContent = recLabel('Enregistrer le but'); }
    }

    // ═══ ENREGISTRER UN BUT EN VIDÉO ════════════════════════════════════════════
    // Le ralenti est relancé depuis le début et filmé (MediaRecorder) dans une image 2D qui
    // ajoute un bandeau « AECM 26 · score · minute » : chaque but partagé fait connaître le jeu.
    // Sur téléphone, la vidéo part dans la galerie (MainActivity.saveVideo) ; sur ordinateur, en téléchargement.
    function recLabel(k) { try { return typeof t === 'function' ? t(k) : k; } catch (e) { return k; } }
    function recordGoal() {
        const rp = S.rp; if (!rp || !rp.go || rp.rec || rp.ending) return;
        if (!window.MediaRecorder || !document.createElement('canvas').captureStream) { try { app.showNotification(recLabel('Enregistrement vidéo indisponible sur cet appareil.'), 'warning'); } catch (e) {} return; }
        const W = Math.min(1280, S.canvas.width), H = Math.round(W * S.canvas.height / S.canvas.width) & ~1;
        const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
        const mime = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(m => MediaRecorder.isTypeSupported(m)) || '';
        let mr; try { mr = new MediaRecorder(cv.captureStream(30), mime ? { mimeType: mime, videoBitsPerSecond: 6e6 } : { videoBitsPerSecond: 6e6 }); } catch (e) { return; }
        const lm = window.app && app.liveMatch;
        const label = [S.teams.home, lm ? (lm.homeScore || 0) + ' - ' + (lm.awayScore || 0) : '', S.teams.away].filter(Boolean).join('  ') + (lm && lm.minute ? '  ·  ' + lm.minute + "'" : '');
        const chunks = []; mr.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
        mr.onstop = () => saveGoalVideo(new Blob(chunks, { type: (mime || 'video/webm').split(';')[0] }), label);
        // le ralenti repart du début
        rp.ending = false; rpPlan(0);
        rp.rec = { mr, cv, ctx: cv.getContext('2d'), label };
        mr.start(500);
        rpOverlay(true);
    }
    // une image du ralenti filmé : la 3D + le bandeau
    function recFrame() {
        const R = S.rp && S.rp.rec; if (!R) return;
        const c = R.ctx, W = R.cv.width, H = R.cv.height;
        c.drawImage(S.canvas, 0, 0, W, H);
        const s = H / 720;
        c.fillStyle = 'rgba(10,14,23,0.78)'; c.fillRect(0, H - 64 * s, W, 64 * s);
        c.fillStyle = '#f97316'; c.fillRect(0, H - 64 * s, 8 * s, 64 * s);
        c.font = '700 ' + Math.round(30 * s) + 'px Teko, Impact, sans-serif'; c.fillStyle = '#f97316'; c.textBaseline = 'middle';
        c.fillText('AECM 26', 24 * s, H - 32 * s);
        const w0 = c.measureText('AECM 26').width;
        c.font = '600 ' + Math.round(22 * s) + 'px Inter, Arial, sans-serif'; c.fillStyle = '#eef2f6';
        c.fillText(R.label, 24 * s + w0 + 22 * s, H - 32 * s);
    }
    function saveGoalVideo(blob, label) {
        const ext = /mp4/.test(blob.type) ? 'mp4' : 'webm';
        const name = 'AECM26-but-' + new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '') + '.' + ext;
        if (window.AndroidBridge && window.AndroidBridge.saveVideo) {
            const fr = new FileReader();
            fr.onload = () => { try { window.AndroidBridge.saveVideo(name, blob.type, String(fr.result).split(',')[1]); } catch (e) {} };
            fr.readAsDataURL(blob);
            return;
        }
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
        setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
        try { app.showNotification(recLabel('But enregistré.'), 'info'); } catch (e) {}
    }
    window.AECMVideo = {
        onSaved(ok, where) {
            try {
                if (ok) app.showNotification(recLabel(where === 'galerie' ? 'But enregistré dans la galerie (Films › AECM 26).' : 'But enregistré.'), 'info');
                else if (where !== 'annule') app.showNotification(recLabel("L'enregistrement du but a échoué."), 'error');
            } catch (e) {}
        }
    };

    // ---- Caméra ---------------------------------------------------------
    const SMOOTH_K = 9;     // raideur du lissage visuel (1/s) ; ~0,11 s de retard, imperceptible

    // Part du bas de l'image cachée par la barre des joueurs et le bandeau du direct (paysage), relue toutes les 1,5 s (cette lecture force un calcul de la page).
    function hiddenBottom() {
        const t = performance.now();
        if (S.hidB && t - S.hidB.t < 1500) return S.hidB.v;
        let v = 0;
        try {
            const c = S.canvas.getBoundingClientRect();
            document.querySelectorAll('.sm-strip, .sm-ticker').forEach(el => {
                const q = el.getBoundingClientRect();
                if (q.height && q.top > c.top + c.height / 2 && q.top < c.bottom) v = Math.max(v, (c.bottom - q.top) / c.height);
            });
        } catch (e) {}
        S.hidB = { t, v: Math.min(v, 0.42) };
        return S.hidB.v;
    }
    function updateCamera(dt, ballX, ballZ) {
        const cam = S.camera, B = S.B;
        const aspect = Math.max(0.5, S.engine.getAspectRatio(cam));
        const wide = S.camMode === 'wide';
        const portrait = aspect < 1.15;                         // téléphone en portrait : cadre presque carré ou haut
        const cw = S.cw || S.canvas.clientWidth || 360;
        // angle « retransmission » : assez bas pour voir la tribune d'en face au-dessus du jeu
        // …et plus plongeant quand le jeu longe la touche du bas : on voit par-dessus la tribune proche
        const nearU = wide ? 0 : clamp((-ballZ - 10) / 20, 0, 1);
        const elT = (wide ? 50 : (portrait ? 34 + 4 * nearU : 23 + 11 * nearU)) * Math.PI / 180;
        if (S.camEl == null || S.camSnap || S.camElM !== S.camMode + portrait) S.camEl = elT;
        S.camElM = S.camMode + portrait;
        S.camEl += (elT - S.camEl) * (1 - Math.exp(-dt * 2.6));
        const el = S.camEl;
        // Vue d'ensemble en portrait : on tourne la caméra de 90° pour que la longueur du terrain (105 m)
        // aille dans le sens de la hauteur de l'écran — le terrain remplit le cadre au lieu d'être un fin ruban.
        const rot = wide && portrait;
        let viewW;                                              // largeur de terrain visible au sol (m)
        if (rot) viewW = Math.max(FIELD_H, FIELD_W * Math.sin(el) * aspect) - 2;
        else if (wide) viewW = FIELD_W - 2;
        else viewW = portrait ? clamp(cw / 13.5, 24, 42) : clamp(cw / 13, 36, 58);   // vue suivie : cadre « retransmission » plus large en paysage
        const th = Math.tan(cam.fov / 2);
        const dist = (viewW / 2) / (th * aspect);
        const lim = Math.max(0, FIELD_W / 2 - viewW / 2 - 2);
        const tx = wide ? 0 : clamp(ballX, -lim, lim);
        let tz = wide ? 0 : clamp(ballZ * 0.35 + (portrait ? 0 : 5), -10, 14);   // paysage : la tribune d en face entre dans le cadre
        // Le ballon ne passe jamais sous le bord bas visible (ni sous la barre des joueurs) : la caméra recule d'autant.
        if (!wide) {
            const down = el + Math.atan(th * (1 - 2 * hiddenBottom()));
            tz = Math.min(tz, ballZ - 2.2 + Math.cos(el) * dist - Math.sin(el) * dist / Math.tan(down));
        }
        let k = 1 - Math.exp(-dt * (wide ? 6 : 3.2));
        if (S.camSnap) { k = 1; S.camSnap = false; }            // après une coupure : plan directement cadré
        S.camX += (tx - S.camX) * k; S.camZ += (tz - S.camZ) * k;
        if (rot) cam.position.set(S.camX - Math.cos(el) * dist, Math.sin(el) * dist, S.camZ);
        else cam.position.set(S.camX, Math.sin(el) * dist, S.camZ - Math.cos(el) * dist);
        (S.tgt || (S.tgt = new B.Vector3())).set(S.camX, 0, S.camZ);
        cam.setTarget(S.tgt);
    }


    // =====================================================================
    // NUMÉROS DANS LE DOS — un panneau par joueur, collé au dos (suit le buste à chaque image).
    // Couleur lisible sur le maillot : foncée sur maillot clair, blanche sinon ; contour pour le contraste.
    // S.numbers = { H: [n…], A: [n…] } (index = place dans le onze, comme S.players)
    // =====================================================================
    const NUM_MATS = new Map();
    function setNumbers(nums) { S.numbers = nums || null; }
    function numMat(n, fg, edge) {
        const key = n + '|' + fg + '|' + edge;
        let m = NUM_MATS.get(key);
        if (m && m.getScene() === S.scene) return m;
        const tx = new S.B.DynamicTexture('num' + key, { width: 256, height: 256 }, S.scene, true);
        const c = tx.getContext();
        c.clearRect(0, 0, 256, 256); c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
        const put = (txt, y, size, w, max) => { c.font = '700 ' + size + 'px Teko, Impact, sans-serif'; c.lineWidth = w; c.strokeStyle = edge; c.strokeText(txt, 128, y, max); c.fillStyle = fg; c.fillText(txt, 128, y, max); };
        put(String(n), 140, 250, 13, 236);
        tx.hasAlpha = true; tx.wrapU = tx.wrapV = 0; tx.anisotropicFilteringLevel = 4; tx.update(true);
        m = new S.B.StandardMaterial('numM' + key, S.scene);
        m.diffuseTexture = tx; m.useAlphaFromDiffuseTexture = true; m.emissiveColor = new S.B.Color3(0.22, 0.22, 0.22);
        m.specularColor = new S.B.Color3(0, 0, 0); m.backFaceCulling = false; m.zOffset = -3;   // éclairé comme le maillot
        NUM_MATS.set(key, m);
        return m;
    }
    // Le numéro n'est plus un panneau posé derrière le joueur (il flottait) : on découpe le dos du maillot dans le
    // corps lui-même, avec les mêmes os. Il plie, se tord et se penche avec le tissu.
    const DECALS = new WeakMap();
    function numDecal(P) {
        const m = P.meshes.filter(x => x.skeleton && x.geometry && x.getTotalVertices()).sort((a, b) => b.getTotalVertices() - a.getTotalVertices())[0];
        if (!m) return null;
        let d = DECALS.get(m.geometry);
        if (d === undefined) {
            const pos = m.getVerticesData('position'), nor = m.getVerticesData('normal'), mi = m.getVerticesData('matricesIndices'), mw = m.getVerticesData('matricesWeights'), ix = fullIndices(m);
            d = null;
            if (pos && nor && mi && mw && ix) {
                let y0 = 1e9, y1 = -1e9; for (let i = 1; i < pos.length; i += 3) { y0 = Math.min(y0, pos[i]); y1 = Math.max(y1, pos[i]); }
                const H = y1 - y0; let fz = 0, fn = 0, bz = 0, bn = 0, cx = 0;
                for (let i = 0; i < pos.length; i += 3) { const r = (pos[i + 1] - y0) / H; if (r < 0.03) { fz += pos[i + 2]; fn++; } if (r > 0.6 && r < 0.78 && Math.abs(pos[i]) < 0.12 * H) { bz += pos[i + 2]; cx += pos[i]; bn++; } }
                const front = Math.sign(fz / fn - bz / bn) || 1; cx /= bn || 1;             // les pointes de pied disent où est l'avant
                const W = 0.15 * H, h = 0.15 * H, top = y0 + 0.785 * H, map = new Map(), o = { p: [], n: [], uv: [], mi: [], mw: [], i: [] };
                for (let t = 0; t < ix.length; t += 3) {
                    const v = [ix[t], ix[t + 1], ix[t + 2]], c = k => (pos[v[0] * 3 + k] + pos[v[1] * 3 + k] + pos[v[2] * 3 + k]) / 3;
                    if (Math.abs(c(0) - cx) > W * 0.72 || c(1) > top + h * 0.12 || c(1) < top - h * 1.12) continue;
                    if (v.some(k => nor[k * 3 + 2] * front > -0.15)) continue;                  // seulement ce qui regarde derrière
                    v.forEach(k => {
                        if (!map.has(k)) {
                            map.set(k, o.p.length / 3);
                            for (let q = 0; q < 3; q++) { o.p.push(pos[k * 3 + q] + nor[k * 3 + q] * 0.004 * H); o.n.push(nor[k * 3 + q]); }
                            o.uv.push(0.5 + (pos[k * 3] - cx) * front * -1 / W, (pos[k * 3 + 1] - (top - h)) / h);
                            for (let q = 0; q < 4; q++) { o.mi.push(mi[k * 4 + q]); o.mw.push(mw[k * 4 + q]); }
                        }
                        o.i.push(map.get(k));
                    });
                }
                if (o.i.length) d = o;
            }
            DECALS.set(m.geometry, d);
        }
        if (!d) return null;
        const g = new S.B.Mesh('num_' + P.tag, S.scene);
        g.setVerticesData('position', d.p, false); g.setVerticesData('normal', d.n, false); g.setVerticesData('uv', d.uv, false);
        g.setVerticesData('matricesIndices', d.mi, false); g.setVerticesData('matricesWeights', d.mw, false); g.setIndices(d.i);
        g.skeleton = m.skeleton; g.numBoneInfluencers = m.numBoneInfluencers; g.parent = m.parent;
        g.position.copyFrom(m.position); g.scaling.copyFrom(m.scaling); if (m.rotationQuaternion) g.rotationQuaternion = m.rotationQuaternion.clone(); else g.rotation.copyFrom(m.rotation);
        g.alwaysSelectAsActiveMesh = true; g.isPickable = false;
        return g;
    }
    function numberColors(side, isGK) {
        if (isGK) return ['#ffffff', '#0a0e17'];
        const hex = kitHex(side === 'H' ? S.teams.home : S.teams.away, side === 'A', false) || '#1e3a8a';
        const [r, g, b] = hexToRgb(hex), lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        return lum > 0.62 ? ['#0a0e17', '#ffffff'] : ['#ffffff', '#0a0e17'];
    }
    function updateNumbers() {
        const N = S.numbers;
        ['H', 'A'].forEach(side => (S.players[side] || []).forEach((P, i) => {
            if (!P) return;
            const n = N && N[side] ? N[side][i] : 0;
            if (P.numMesh && P.numMesh.isDisposed()) { P.numMesh = null; P.numN = null; }
            if (n && !P.numMesh) { P.numMesh = numDecal(P); P.numN = null; }
            if (!P.numMesh) return;
            if (P.numN !== n) {
                P.numN = n;
                if (n) {
                    const [fg, edge] = numberColors(side, P.isGK);
                    P.numMesh.material = numMat(n, fg, edge);
                }
            }
            const on = !!n && P.seen !== false && !P.gone;
            if (P.numMesh.isVisible !== on) P.numMesh.isVisible = on;
        }));
    }

    // Un personnage pèse 5 000 triangles animés, et il y en a 47 avec les bancs : ceux que la caméra
    // ne peut pas voir ne sont pas dessinés. Marge de 3 m autour de chacun : personne n'apparaît d'un coup.
    function cullPlayers() {
        const c = S.scene.activeCamera; if (!c) return;
        const e = c.getViewMatrix(true).multiply(c.getProjectionMatrix(true)).m, pl = [];
        // plans gauche, droite, bas, haut, tirés de la matrice vue x projection
        for (const [k, sg] of [[0, 1], [0, -1], [1, 1], [1, -1]]) {
            const a = e[3] + sg * e[k], b = e[7] + sg * e[k + 4], d = e[11] + sg * e[k + 8], w = e[15] + sg * e[k + 12], L = Math.hypot(a, b, d) || 1;
            pl.push([a / L, b / L, d / L, w / L]);
        }
        const zoom = c.getProjectionMatrix().m[5] * S.engine.getRenderHeight();
        S.tick = (S.tick || 0) + 1; S.beats = S.beats || 0;
        const one = (P, bench) => {
            if (!P || !P.holder) return;
            const p = P.holder.position, y = p.y + 1, see = pl.every(q => q[0] * p.x + q[1] * y + q[2] * p.z + q[3] > -3);
            if (P.seen !== see) { P.seen = see; P.meshes.forEach(m => { m.isVisible = see; }); }
            // taille à l'écran : au loin, silhouette allégée (voir lowBody) ; de près, modèle complet
            const w = e[3] * p.x + e[7] * y + e[11] * p.z + e[15], px = w > 0.1 ? 0.9 * zoom / w : 9999;
            const low = P.low ? px < 125 : px < 105;
            if (see && P.low !== low) { P.low = low; P.meshes.forEach(m => lowBody(m, low)); }
            // animation : inutile hors champ ; une image sur deux pour les bancs vus de loin
            const near = P === S.attachP || !!P.once || !!(S.gkHold && S.gkHold.P === P);
            P.rest = !near && (!see || ((bench || S.eco) && low && ((S.tick + (P.beat || (P.beat = ++S.beats))) & 1) === 1));
        };
        S.players.H.forEach(P => one(P)); S.players.A.forEach(P => one(P)); one(S.ref);
        if (S.bench) S.bench.all.forEach(b => one(b.P, b.st !== 'walk'));
    }
    // Hors du match (cinématique, cérémonie…) : tout le monde redevient complet et animé.
    function uncull() {
        if (!S.tick) return; S.tick = 0;
        S.players.H.concat(S.players.A, S.ref ? [S.ref] : [], S.bench ? S.bench.all.map(b => b.P) : []).forEach(P => {
            if (!P || !P.meshes) return;
            P.rest = false; P.seen = true; P.low = false; P.meshes.forEach(m => { m.isVisible = true; lowBody(m, false); });
        });
    }
    // Silhouette allégée : les sommets voisins (même case de 4 cm, même zone de texture) sont confondus.
    // Mêmes os, même maillot. Sommets et triangles sont rangés à la suite des originaux : passer de l'une à l'autre ne coûte rien.
    const LOWS = new WeakMap();
    function fullIndices(m) { const L = m.geometry && LOWS.get(m.geometry), ix = m.getIndices(); return L ? ix.slice(0, L.full) : ix; }
    function lowBody(m, on) {
        const g = m.geometry, sm = m.subMeshes && m.subMeshes[0];
        if (!g || !sm || m.subMeshes.length !== 1 || !m.skeleton) return;
        let L = LOWS.get(g);
        if (!L) {
            if (!on) return;
            const pos = m.getVerticesData('position'), uv = m.getVerticesData('uv'), ix = m.getIndices(), n = pos.length / 3;
            let lo = 1e9, hi = -1e9; for (let i = 0; i < pos.length; i++) { if (pos[i] < lo) lo = pos[i]; if (pos[i] > hi) hi = pos[i]; }
            // Une position par case (sinon les coutures du maillot s'ouvrent), un point par zone de texture dans la case
            const c = (hi - lo) / 45, cell = new Map(), seen = new Map(), rep = new Uint32Array(n), from = [], out = [];
            for (let i = 0; i < n; i++) {
                const k = Math.floor(pos[i * 3] / c) + '|' + Math.floor(pos[i * 3 + 1] / c) + '|' + Math.floor(pos[i * 3 + 2] / c);
                if (!cell.has(k)) cell.set(k, i);
                const u = k + (uv ? '|' + Math.floor(uv[i * 2] * 40) + '|' + Math.floor(uv[i * 2 + 1] * 40) : '');
                if (!seen.has(u)) { seen.set(u, n + from.length); from.push([cell.get(k), i]); }
                rep[i] = seen.get(u);
            }
            const spot = j => from[j - n][0];
            for (let i = 0; i < ix.length; i += 3) {
                const a = rep[ix[i]], b = rep[ix[i + 1]], d = rep[ix[i + 2]];
                if (spot(a) !== spot(b) && spot(b) !== spot(d) && spot(a) !== spot(d)) out.push(a, b, d);
            }
            const total = n + from.length;
            L = { full: ix.length, low: out.length, verts: seen.size };
            const all = new (total > 65535 ? Uint32Array : Uint16Array)(ix.length + out.length); all.set(ix); all.set(out, ix.length);
            LOWS.set(g, L);
            // tous les corps qui partagent cette géométrie gardent leur liste d'origine jusqu'à leur tour
            const mates = (g.meshes || g._meshes || S.scene.meshes.filter(x => x.geometry === g)).slice();
            // tout lire AVANT d'écrire : dès que les positions s'allongent, les autres listes ne se lisent plus
            m.getVerticesDataKinds().map(kind => [kind, m.getVerticesData(kind)]).forEach(([kind, src]) => {
                const w = Math.round(src.length / n), big = new Float32Array(total * w); big.set(src);
                from.forEach((f, j) => { const o = kind === 'uv' ? f[1] : f[0]; for (let q = 0; q < w; q++) big[(n + j) * w + q] = src[o * w + q]; });
                g.setVerticesData(kind, big, false, w);
            });
            g.setIndices(all, total);
            mates.forEach(x => { const q = x.subMeshes && x.subMeshes[0]; if (q) { q.indexStart = 0; q.indexCount = L.full; } });
        }
        const q = m.subMeshes[0]; q.indexStart = on ? L.full : 0; q.indexCount = on ? L.low : L.full;
    }
    // Un personnage au repos (P.rest) ne fait pas avancer ses animations : l'heure est absolue, il
    // reprend exactement où il doit en être dès l'image suivante.
    function patchRest(scene) {
        const pr = scene.animatables && scene.animatables.length ? Object.getPrototypeOf(scene.animatables[0]) : null;
        if (!pr || pr._aecmRest) return !!pr;
        const run = pr._animate; if (typeof run !== 'function') return true;
        pr._aecmRest = true;
        pr._animate = function (d) {
            let P = this._aecmP;
            if (P === undefined) { let o = this.target; while (o && !o._aecmP && o.parent) o = o.parent; P = this._aecmP = (o && o._aecmP) || null; }
            return P && P.rest ? true : run.apply(this, arguments);
        };
        return true;
    }

    // ---- Boucle d'image -------------------------------------------------
    // Passe en cours : le « porteur » du moteur est déjà le receveur. À l'image, c'est le passeur jusqu'au
    // contact, puis personne : le receveur regarde le ballon arriver au lieu de courir dos à lui.
    function passing(f) {
        const F = MATCHSIM.ball.fly; if (!F) return;
        const w = F.by != null && MATCHSIM.now() < F.t0;
        ['H', 'A'].forEach(k => f[k].forEach((d, i) => { d.carrier = !!(w && k === F.side && i === F.by); d.recv = !w && k === F.side && i === F.idx; }));
    }
    function foeNear(P, r) { return (S.players[/^H/.test(P.tag || '') ? 'A' : 'H'] || []).some(Q => Q && !Q.gone && Math.hypot(Q.x - P.x, Q.z - P.z) < r); }
    function frame() {
        if (!S.ready || typeof MATCHSIM === 'undefined' || !MATCHSIM.active) return;
        { const q = performance.now(); if (!S.cwAt || q - S.cwAt > 250 || !S.cw) { S.cwAt = q; S.cw = S.canvas.clientWidth; S.ch = S.canvas.clientHeight; } }
        if (!S.cw || !S.ch) return;
        const rt = performance.now(), slowmo = !!(S.rp && S.rp.go);
        if (slowmo) { if (rt - S.rp.lastReal < (S.cap30 ? 26 : 0)) return; rpClock(rt); }
        const t = now();
        let dt = (t - S.lastT) / 1000;
        if (!slowmo && S.lastT && dt < (S.cap30 ? 0.026 : 0.0)) return;     // 30 i/s : téléphone faible, ou qui ne tient pas 60
        S.drawn = (S.drawn || 0) + 1;
        S.lastT = t; S.rdt = clamp(dt || 0.016, 0.001, 0.5); dt = clamp(dt || 0.016, 0.001, 0.1);

        let f = S.rp ? replayFrame() : null;
        if (!f) { f = MATCHSIM.frame(); passing(f); if (S.party && !S.rp && !S.camHook) f = partyFrame(f); else if (!S.rp && !S.camHook && !celLive()) recordFrame(f, t); }
        S.lastFrame = f;
        const MB = !S.rp && MATCHSIM.ball ? MATCHSIM.ball : null, FL = MB && MB.fly, MT = MATCHSIM.now();
        const wind = FL && FL.by != null && MT < FL.t0 && S.players[FL.side] ? S.players[FL.side][FL.by] : null;
        const recv = FL && !wind && FL.toX == null && FL.idx != null && S.players[FL.side] ? S.players[FL.side][FL.idx] : null;
        const SH = !S.rp && MATCHSIM.shotFly && MT >= MATCHSIM.shotFly.t0 ? MATCHSIM.shotFly : null;
        const air = SH || (FL && !wind ? FL : null);            // le ballon a quitté le pied

        // minuteries (célébrations différées)
        for (let i = S.timers.length - 1; i >= 0; i--) if (t >= S.timers[i].at) { const fn = S.timers[i].fn; S.timers.splice(i, 1); try { fn(); } catch (e) {} }

        // positions d'abord (les événements ont besoin des positions à jour)
        ['H', 'A'].forEach(side => f[side].forEach((d, i) => {
            const P = S.players[side][i]; if (!P) return;
            const sx = wx(d.x), sz = wz(d.y);
            // saut de la simulation (engagement, remise en jeu) : on suit sans glisser
            if (!P.init || Math.hypot(sx - P.lsx, sz - P.lsz) > 9) { P.init = true; P.off[0] = P.off[1] = 0; P.px = sx; P.pz = sz; P.vx = P.vz = 0; P.smx = null; }
            P.lsx = P.sx = sx; P.lsz = P.sz = sz;
        }));
        // ballon
        // Lissage visuel : le moteur interpole en ligne droite entre deux actions, donc la vitesse change
        // d'un coup à chaque nouvel ordre (arrêts/départs secs, « sauts » dans l'action). Un filtre
        // exponentiel court (~0,1 s) arrondit ces angles ; joueurs et ballon utilisent le MÊME filtre,
        // le ballon reste donc collé au pied du porteur.
        const sk = 1 - Math.exp(-dt * SMOOTH_K);
        const rbx = wx(f.ball.x), rbz = wz(f.ball.y), byT = (S.ballY0 || 0.17) + Math.max(0, f.ball.z || 0);
        // en montée on suit exactement ; en descente brutale (tête, contrôle de la poitrine) il retombe
        if (S.byS == null || byT >= S.byS || S.rp) S.byS = byT; else S.byS = Math.max(byT, S.byS - dt * 6.5);
        // Rebonds : un ballon qui retombe au sol sans être contrôlé rebondit (amorti) au lieu
        // de s'y coller net. Purement visuel : la simulation n'en sait rien.
        const vyT = S.pByT != null ? (byT - S.pByT) / Math.max(dt, 0.008) : 0;
        if (!S.rp && S.pByT != null && byT <= (S.ballY0 || 0.17) + 0.03 && S.pByT > byT && (S.lVy || 0) < -2.2) { S.bV = Math.min(4.5, -(S.lVy) * 0.5); try { if (!S.camHook && SFX.bounce) SFX.bounce(Math.min(0.3, S.bV * 0.07)); } catch (e) {} }
        S.pByT = byT; S.lVy = vyT;
        if (S.bV || S.bH) {
            S.bH = (S.bH || 0) + (S.bV || 0) * dt; S.bV = (S.bV || 0) - 9.8 * dt;
            if (S.bH <= 0) { S.bH = 0; S.bV = -S.bV * 0.48; if (S.bV < 0.6) S.bV = 0; }
            if (byT > (S.ballY0 || 0.17) + 0.05 || S.attach > 0.3) { S.bH = 0; S.bV = 0; }
        }
        if (air) { S.bH = 0; S.bV = 0; S.netB = null; }
        if (S.netB) {                                             // dans le filet : il s'enfonce, le filet le renvoie, il tombe
            const e = (t - S.netB.t0) / 1000;
            if (e > 6) S.netB = null; else S.bsx = rbx + S.netB.s * (0.75 * (1 - Math.exp(-14 * e)) * Math.exp(-3 * e) - 0.1 * (1 - Math.exp(-2 * e)));
        }
        const nb = (typeof MATCHSIM !== 'undefined' && MATCHSIM._newBall) || 0, other = nb !== (S._nb || 0); S._nb = nb;   // un autre ballon est donné au gardien
        if (S.bsx == null || other || Math.hypot(rbx - S.lbx, rbz - S.lbz) > 25) { S.bsx = rbx; S.bsz = rbz; }   // vraie téléportation (remise en jeu) : on suit sans glisser
        else if (air) {
            if (S.airO !== air) { S.airO = air; S.airX = S.bsx - rbx; S.airZ = S.bsz - rbz; if (Math.hypot(S.airX, S.airZ) > 4) S.airX = S.airZ = 0; S.airY = Math.max(0, S.ball.position.y - byT); }
            const k = Math.exp(-dt * 7); S.airX *= k; S.airZ *= k; S.airY *= k;
            S.bsx = rbx + S.airX; S.bsz = rbz + S.airZ; S.byS = byT + S.airY;
            if (recv && recv.smx != null) {
                const a = clamp((MT - FL.t0) / FL.dur, 0, 1), u = clamp((a - 0.3) / 0.7, 0, 1), w = u * u * (3 - 2 * u), q = MATCHSIM.playerNow(FL.side, FL.idx);
                S.bsx += (recv.smx + Math.sin(recv.yaw) * 0.42 - wx(q.x + MATCHSIM.team(FL.side).dir * 0.9)) * w;
                S.bsz += (recv.smz + Math.cos(recv.yaw) * 0.42 - wz(q.y + 0.4)) * w;
            }
        }
        else { S.airO = null; S.bsx += (rbx - S.bsx) * sk; S.bsz += (rbz - S.bsz) * sk; }
        { const h = Math.max(dt, 0.008); S.bvx = (S.bsx - S.ball.position.x) / h; S.bvz = (S.bsz - S.ball.position.z) / h; }
        S.lbx = rbx; S.lbz = rbz;
        const by = S.byS + (S.bH || 0);
        const bx = S.bsx, bz = S.bsz;
        const pbx = S.ball.position.x, pbz = S.ball.position.z;
        S.ball.position.set(bx, by, bz);
        S.ball.rotation.x += (bz - pbz) / 0.15; S.ball.rotation.z -= (bx - pbx) / 0.15;
        if (SH && SH.curve) S.ball.rotation.y += SH.curve * dt * 9;          // frappe enroulée : on voit le ballon tourner
        S.ballShadow.position.set(bx, 0.02, bz);
        // traînée : on garde les dernières positions ; affichée au-dessus de ~15 m/s
        if (S.trail) {
            const tp = S.trail.pts, last = tp[0];
            const v = last ? Math.hypot(bx - last[0], by - last[1], bz - last[2]) / Math.max(dt, 0.008) : 0;
            tp.unshift([bx, by, bz]); if (tp.length > 14) tp.length = 14;
            S.trail.v = (S.trail.v || 0) + (v - (S.trail.v || 0)) * 0.5;
            const shot = typeof MATCHSIM !== 'undefined' && MATCHSIM.shotFly && MATCHSIM.shotFly.started;
            const on = !S.camHook && S.trail.v > 14 && shot;   // frappes (et vrais boulets) seulement
            S.trail.meshes.forEach((m, k) => {
                const q = tp[(k + 1) * 2];
                m.isVisible = on && !!q;
                if (q) m.position.set(q[0], q[1], q[2]);
            });
        }
        const hz = Math.max(0, by - (S.ballY0 || 0.17));
        const ss = 1 + hz * 0.22; S.ballShadow.scaling.set(ss, ss, ss);
        S.shadowMat.alpha = 0.55 / (1 + hz * 0.45);

        // le gardien réagit une demi-seconde avant l'arrivée, dès que le tir est parti
        if (SH && !SH._gk && MATCHSIM.outcome && SH.t0 + SH.dur - MT < 540) { SH._gk = 1; try { gkReact(SH, MATCHSIM.outcome); } catch (e) { console.warn('[3D] gardien', e); } }
        // nouveaux événements
        (f.ev || []).forEach(ev => { if (ev.id > S.lastEvId) { S.lastEvId = ev.id; try { handleEvent(ev); } catch (e) { console.warn('[3D] ev', e); } } });
        updateDecor();
        if (S.tifo) { const on = now() < (S.tifoUntil || 0); if (S.tifo.mesh.isEnabled() !== on) S.tifo.mesh.setEnabled(on); }

        // joueurs
        let carrier = null;
        ['H', 'A'].forEach(side => f[side].forEach((d, i) => {
            const P = S.players[side][i]; if (!P) return;
            if (P.enter && enterStep(P, S.rdt || dt)) return;       // remplaçant qui entre en jeu (temps réel)
            // position effective = simulation + décalage résiduel (après un geste figé)
            if (P.once && (P.once.freeze || P.once.anchor) && t < P.once.until) {
                let gx = 0, gz = 0;
                const gl = P.once.gl;
                if (gl) { const a = Math.min(1, Math.max(0, (t - gl.t0) / gl.ms)), e = 1 - (1 - a) * (1 - a); gx = gl.dx * e; gz = gl.dz * e; }
                P.off[0] = P.once.x + gx - P.sx; P.off[1] = P.once.z + gz - P.sz;
                // geste sur place pendant que l'action file : au-delà de 2,5 m de retard il l'interrompt et repart en courant
                if (P.once.anchor && Math.hypot(P.off[0], P.off[1]) > 2.5) P.once = null;
            } else {
                const m = Math.hypot(P.off[0], P.off[1]);
                if (m > 0.02) {
                    const step = Math.min(m, 7 * dt), r = (m - step) / m;
                    P.off[0] *= r; P.off[1] *= r;
                } else { P.off[0] = P.off[1] = 0; }
            }
            const rx = P.sx + P.off[0], rz = P.sz + P.off[1];
            if (P.smx == null) { P.smx = rx; P.smz = rz; P.nvx = P.nvz = 0; }
            // MOUVEMENT NATUREL, calé sur les données de suivi des joueurs pro : un joueur de champ n'est
            // quasiment jamais immobile en jeu (il marche ou trottine l'essentiel du match), il accélère
            // et freine progressivement (≈ 3 m/s² à l'accélération, ≈ 5 m/s² au freinage, 8,5 m/s au plus).
            // Appliqué seulement à l'image, et seulement loin du ballon (plus de 9 m) : le moteur, ses
            // positions et ses décisions ne changent pas, et les joueurs dans l'action restent calés dessus.
            const natural = S.natural !== false && !d.carrier && !d.recv && !P.isGK && !P.once && !S.rp && !S.camHook && !S.party && Math.hypot(rx - bx, rz - bz) > 9;
            const MS = MATCHSIM, out = P.gs && (P.gs.z ? t > P.gs.hit + 70 ? d.carrier && !MS.shotFly && !MS.ball.fly : t < P.gs.hit - 40 && !d.carrier : !d.carrier);
            if (P.gs && (P.clip !== P.gs.n || !P.once || out)) {
                // ballon perdu ou geste fini : il reprend sa course
                if (P.once && P.clip === P.gs.n && out) { P.once = null; P.tn = null; }
                P.gs = null;
            }
            if (!natural) {
                const ox = P.smx, oz = P.smz;
                if (S.rp && S.rp.d) { const j = 3 + (side === 'A' ? S.players.H.length + i : i) * 3; P.smx = S.rp.d[j]; P.smz = S.rp.d[j + 1]; }
                else if (P.gs) { const q = Math.exp((P.gs.o0 - t) / 300); P.smx = rx + P.gs.ox * q; P.smz = rz + P.gs.oz * q; }
                else {
                    let mx = (rx - P.smx) * sk, mz = (rz - P.smz) * sk;
                    // retard rattrapé en courant, jamais plus vite qu'un sprinteur (avant : pointes à 12-14 m/s quand un joueur entrait dans l'action)
                    if (!d.carrier && !d.recv && !P.isGK && !P.once && !S.camHook && !S.party && !(MATCHSIM.ball && MATCHSIM.ball.fixed)) { const l = Math.hypot(mx, mz), q = 9.2 * dt; if (l > q && Math.hypot(rx - P.smx, rz - P.smz) < 6) { mx *= q / l; mz *= q / l; } }
                    P.smx += mx; P.smz += mz;
                }
                if (dt > 0) { P.nvx = (P.smx - ox) / dt; P.nvz = (P.smz - oz) / dt; }    // vitesse gardée : pas d'à-coup au passage
            } else {
                // il marche autour de sa place (replacement, regard sur le jeu) au lieu de rester planté
                if (P.wph == null) P.wph = Math.random() * 100;
                const tw = t * 0.001, ph = P.wph;
                const tx = rx + 0.6 * Math.sin(tw * 0.55 + ph) + 0.3 * Math.sin(tw * 1.3 + ph * 2);
                const tz = rz + 0.5 * Math.sin(tw * 0.47 + ph * 1.7) + 0.25 * Math.sin(tw * 1.1 + ph * 3);
                const ddx = tx - P.smx, ddz = tz - P.smz, dist = Math.hypot(ddx, ddz);
                const want = Math.min(8.5, dist * 2.2);                    // arrive en douceur, jamais plus vite qu'un sprinteur
                const wvx = dist > 1e-4 ? ddx / dist * want : 0, wvz = dist > 1e-4 ? ddz / dist * want : 0;
                const h = Math.max(dt, 1e-3);
                let ax = (wvx - (P.nvx || 0)) / h, az = (wvz - (P.nvz || 0)) / h;
                const amax = want < Math.hypot(P.nvx || 0, P.nvz || 0) ? 5 : 3.2, am = Math.hypot(ax, az) / 1.5;
                if (am > amax) { ax *= amax / am; az *= amax / am; }
                P.nvx = (P.nvx || 0) + ax * h; P.nvz = (P.nvz || 0) + az * h;
                P.smx += P.nvx * h; P.smz += P.nvz * h;
                // laisse : jamais à plus de 4 m de la place que lui donne le moteur
                const lx = P.smx - rx, lz = P.smz - rz, ll = Math.hypot(lx, lz);
                if (ll > 4) { P.smx = rx + lx * 4 / ll; P.smz = rz + lz * 4 / ll; }
            }
            const x = P.smx, z = P.smz;
            const ivx = (x - P.px) / dt, ivz = (z - P.pz) / dt;
            const a = 1 - Math.exp(-dt * 6);
            P.vx += (ivx - P.vx) * a; P.vz += (ivz - P.vz) * a;
            P.spd = Math.hypot(P.vx, P.vz);
            P.px = x; P.pz = z; P.x = x; P.z = z;

            // Expulsé : il disparaît une fois la ligne de touche franchie.
            const gone = !!d.off && (d.y < 0.5 || d.y > 99.5);
            if (gone !== !!P.gone) { P.gone = gone; P.holder.setEnabled(!gone); P.shadow.setEnabled(!gone); }
            if (gone) return;

            // Allure : un joueur qui recule ou glisse latéralement en surveillant le ballon ne lui
            // tourne pas le dos (avant : tout le monde faisait demi-tour et trottinait « en avant »).
            // back = course arrière, left/right = pas chassés ; seulement à allure modérée et près du jeu.
            const toBall = Math.atan2(bx - x, bz - z), velYaw = Math.atan2(P.vx, P.vz);
            let gait = 'fwd';
            if (P.spd > 0.35 && !d.carrier && P.spd < 3.0 && Math.hypot(bx - x, bz - z) < 45) {
                const rel = angDiff(toBall, velYaw);                  // > 0 : il se déplace vers SA droite
                const ar = Math.abs(rel);
                if (ar > 2.45) gait = 'back';
                else if (ar > 1.75 && P.spd < 3.2) gait = rel > 0 ? 'backR' : 'backL';          // recule en diagonale
                else if (ar > 1.15 && P.spd < 2.8) gait = rel > 0 ? 'right' : 'left';
                else if (ar > 0.5 && P.spd < 3.4) gait = rel > 0 ? 'fwdR' : 'fwdL';             // avance en diagonale, l'œil sur le ballon
            }
            if (gait !== P.gait) {                                    // pas de clignotement : on garde une allure 0,4 s minimum
                // 1,1 s minimum par allure (0,4 s avant) : à chaque changement le corps pivotait vers le
                // ballon puis revenait dans le sens de la course — l'effet « danse classique »
                if (!P.gaitT || t - P.gaitT > 1100) { P.gait = gait; P.gaitT = t; }
            }
            const g8 = P.gait || 'fwd';

            // orientation
            let target = P.yaw;
            if (P.faceUntil > t) target = P.faceYaw;
            else if (P.moving && !P.once && LOCO[P.clip]) target = velYaw - (P.dirA || 0);   // le corps se place pour que les pieds courent exactement où il va
            else if (P.spd > 0.6) target = g8 === 'fwd' ? velYaw : toBall;
            else target = toBall;
            if (P.once && P.once.freeze && t < P.once.until) target = P.yaw;
            const yaw0 = P.yaw;
            {   // un coureur lancé ne pivote pas sur place : virage d'autant plus large qu'il va vite
                const tr = (P.faceUntil > t ? 11 : P.spd > 5 ? 4 : P.spd > 3 ? 6 : 8.5) * dt;
                P.yaw += clamp(angDiff(P.yaw, target) * Math.min(1, dt * (P.spd > 0.6 ? 10 : 6)), -tr, tr);
            }
            if (P.tn) {
                const T = P.tn;
                if (t < T.end && P.clip === T.clip) P.yaw = T.y + (T.dy || 0) * Math.exp((T.t0 - t) / 130) - T.b0 * clamp((t - T.t0) / (T.dy != null ? 140 : 110), 0, 1);
                else if (P.clip === T.clip || t < T.end + 220) { const v = clamp((t - T.end) / 220, 0, 1); if (t < T.end) P.tn = null; else { P.yaw = T.y - T.b0 + T.b1 * v; if (v >= 1) P.tn = null; } }
                else P.tn = null;
            }
            if (S.rp && S.rp.d) P.yaw = S.rp.d[5 + (side === 'A' ? S.players.H.length + i : i) * 3];
            P.holder.position.set(x, 0, z);
            P.holder.rotation.y = P.yaw;
            // Virage en course : le corps s'incline vers l'intérieur du virage
            const bank = (!P.once && P.spd > 2.2) ? clamp(-angDiff(yaw0, P.yaw) / dt * P.spd * 0.016, -0.2, 0.2) : 0;
            P.bank = (P.bank || 0) + (bank - (P.bank || 0)) * Math.min(1, dt * 7);
            { const K = tkNow(P, t), L = K ? tkAt(K.D.l, K.u)[0] * K.s : 0; P.tl = (P.tl || 0) + (L - (P.tl || 0)) * Math.min(1, dt * 16); }
            P.holder.rotation.z = P.bank - P.tl;
            // Sprint : au-delà du trot, le corps se penche vers l'avant au lieu d'accélérer les jambes
            // à l'infini (un trot passé en accéléré donnait des « petits pas » de dessin animé).
            const lean = (!P.once && P.moving && g8 === 'fwd' && !(P.tier > 0)) ? clamp((P.spd - 3.2) * 0.045, 0, 0.16) : 0;
            P.lean = (P.lean || 0) + (lean - (P.lean || 0)) * Math.min(1, dt * 6);
            P.holder.rotation.x = P.lean;
            P.shadow.position.x = x; P.shadow.position.z = z;
            if (d.carrier) carrier = P;

            // choix du clip
            if (P.once && t >= P.once.until) {
                const c = P.clip; P.once = null;
                if (!S.rp && c !== 'standing_up' && c !== 'fallen_idle' && has('standing_up') && endsLow(c))
                    playOnce(P, 'standing_up', 1.9, { fade: 0.2, freeze: true, max: 1200 });
            }
            if (P.once && P.once.drib && (!d.carrier || P.spd > 2.4)) P.once = null;      // il accélère ou perd le ballon
            if (!P.once) {
                // hystérésis : seuils différents pour partir et s'arrêter (0,30/0,55 avant : sous 0,55 m/s le
                // joueur glissait en pose d'attente — un des « joueurs qui flottent »)
                P.moving = P.moving ? P.spd > 0.2 : P.spd > 0.38;
                if (!P.moving) P.wasMoving = false;
                if (P.moving && skillEvents(P, d, t, velYaw, dt)) {
                    // geste de course lancé (feinte, demi-tour, arrêt net)
                } else if (P.moving && d.carrier && !P.isGK && P.spd < 1.9 && has('jp_drib_a1') && foeNear(P, 3.2)) {
                    const c = pickClip(Object.keys(JP_DRIB));
                    if (playOnce(P, c, clamp(P.spd / JP_DRIB[c], 0.8, 1.5), { fade: 0.25 })) P.once.drib = true;
                } else if (P.moving && !P.isGK && !d.carrier && P.spd < 0.6 && jockeying(P, x, z)) {
                    // défenseur face au porteur : appuis bas, il recule et glisse en pas chassés sans se jeter
                    // chaque défenseur garde sa posture (deux variantes captées par direction)
                    if (P.jkAlt == null) P.jkAlt = Math.random() < 0.5;
                    const c = P.jkAlt && has('cm_defense_arret') ? 'cm_defense_arret' : 'cm_defense_course';     // appuis sur place ; dès qu'il bouge, locoPlay choisit le vrai pas chassé
                    P.dirA = 0; play(P, has(c) ? c : 'offensive_idle', true, 1, 0.3);
                } else if (P.moving) {
                    const started = !P.wasMoving; P.wasMoving = true;
                    if (started && !P.isGK && P.spd > 2.5 && Math.random() < 0.12) {   // démarrage : il s'élance (départ arrêté, ou mise en route au trot)
                        const st = pickClip(P.spd > 3.2 ? ['mv_idle_to_sprint', 'cm_demarrage', 'cm_demarrage2', 'cm_demarrage3', 'cm_demarrage4', 'cm_depart_arrete']
                            : ['transition', 'cm_demarrage_trot', 'cm_demarrage_trot2']);
                        if (has(st)) playOnce(P, st, 1.2, { fade: 0.12, max: 620 });
                    }
                    if (!P.once) locoPlay(P, g8, t, d.carrier);
                }
                // à l'arrêt : près du ballon on reste en appui, loin du jeu on souffle ; le gardien
                // place sa défense quand le jeu est loin
                else if (P.isGK) {
                    if (P.gkAlt == null) P.gkAlt = Math.random() < 0.5;
                    play(P, (Math.hypot(bx - x, bz - z) > 40 && has('gk_directing')) ? (P.gkAlt && has('gk_directing_2') ? 'gk_directing_2' : 'gk_directing') : (P.gkAlt && has('gk_idle_2') ? 'gk_idle_2' : 'gk_idle'), true, 1, 0.35);
                }
                else {
                    // Ballon arrêté (touche, faute, changement) : celui qui l'a aux pieds jongle en attendant.
                    const dead = typeof MATCHSIM !== 'undefined' && MATCHSIM.phase !== 'shot' && ((MATCHSIM.now() - (MATCHSIM.deadBall || -1e9)) < 2800 || (MATCHSIM.holdUntil || 0) > MATCHSIM.now() + 600);   // vrai arrêt de jeu, pas une simple pause du porteur
                    if (dead && d.carrier && !S.rp && MATCHSIM.ball.fixed && t > (P.juggleNext || 0) && (P.juggleNext = t + 9000 + Math.random() * 9000) && Math.random() < 0.25) {   // rare : un vrai joueur attend, pied sur le ballon
                        playOnce(P, pickClip(['kick_up_soccerball', 'stall_soccerball_1', 'stall_soccerball_2', 'stall_soccerball_3', 'stall_soccerball_4', 'jp_jongle_1', 'jp_jongle_2', 'jp_jongle_3', 'jp_jongle_4']), 1.0, { fade: 0.2, max: 2200 });
                    } else play(P, (d.carrier || Math.hypot(bx - x, bz - z) < 22) ? 'offensive_idle' : 'soccer_idle', true, 1, 0.3);
                }
            }
            if (P.once || !P.moving) { P.stride = 1; P.tier = 0; }
            stepFade(P, dt);
            groundFeet(P, dt);
            if (P.jump) {                                         // détente du gardien : au plus haut quand il touche le ballon
                const J = P.jump, e = t - J.t0, y = e < J.hit ? J.h * Math.sin(Math.PI / 2 * e / J.hit) : J.h - 4.9 * Math.pow((e - J.hit) / 1000, 2);
                if (e > J.hit && y <= 0) P.jump = null; else P.holder.position.y = Math.max(0, y);
            }
        }));

        // arbitre : suit le jeu à distance
        const R = S.ref;
        if (R) {
            const tx = clamp(bx * 0.9, -48, 48) - 6, tz = clamp(bz, -30, 30) + (bz > 0 ? -9 : 9);
            if (!R.init) { R.init = true; R.x = tx; R.z = tz; }
            const dx = tx - R.x, dz = tz - R.z, dd = Math.hypot(dx, dz);
            const sp = Math.min(dd * 1.2, 4.2), mx = dd > 0.05 ? dx / dd * sp : 0, mz = dd > 0.05 ? dz / dd * sp : 0;
            R.x += mx * dt; R.z += mz * dt; R.spd = Math.hypot(mx, mz);
            const tyaw = R.spd > 0.6 ? Math.atan2(mx, mz) : Math.atan2(bx - R.x, bz - R.z);
            R.yaw += angDiff(R.yaw, tyaw) * Math.min(1, dt * 6);
            R.holder.position.set(R.x, 0, R.z); R.holder.rotation.y = R.yaw;
            R.shadow.position.x = R.x; R.shadow.position.z = R.z;
            if (R.spd > 0.6) play(R, 'jog_forward', true, clamp(R.spd / JOG_SPEED, 0.6, 1.8), 0.3);
            else play(R, 'soccer_idle', true, 1, 0.35);
            stepFade(R, dt);
        }

        holdWhileReplay();
        // GARDE-FOU (retour testeur : « écran noir ») : un fondu au noir dure moins d'une seconde ; si
        // l'événement qui doit rendre l'image se perd (coup de pied arrêté interrompu…), on la rend quand même
        if (S.veilOn && now() - S.veilOn > 3500 && !(S.rp && !S.rp.go)) { console.warn('[3D] fondu au noir resté bloqué : image rendue'); fadeTo(0, 300); }
        if (!S.rp) runSubQueue();
        holdWhileSubbing();
        updateBench(dt, t, bx, bz);

        // Ballon au pied : la simulation le place ~1 m devant le porteur, toujours vers le but
        // adverse, sur la position SIMULÉE du joueur — à l'écran il flottait donc à 1-3 m du
        // corps. On le colle au joueur affiché, devant lui, et on fond la transition.
        {
            const M = MATCHSIM, b = M.ball;
            const loose = !carrier || (b.fly && !wind) || b.fixed || (M.shotFly && (now() >= M.shotFly.t0 || M.shotFly.stay)) || S.rp;
            // nouveau porteur sans vol (récupération au contact) : on repart de zéro, le ballon glisse jusqu'à lui
            if (!loose && S.attachP !== carrier) { S.attachP = carrier; S.attach = Math.hypot(S.ball.position.x - carrier.x, S.ball.position.z - carrier.z) < 1.7 ? 1 : 0; }
            const want = loose ? 0 : 1;
            S.attach = (S.attach || 0) + (want - (S.attach || 0)) * Math.min(1, dt * (want ? 9 : 14));
            const holder = S.attachP;                 // en se décollant, le ballon part du pied de CELUI qui l'avait
            if (loose && S.attach < 0.5) S.attach = 0;  // dès que le ballon vole, la simulation reprend la main
            if (S.attach > 0.01 && holder && !holder.gone) {
                // Conduite de balle : le porteur pousse le ballon devant lui puis le rattrape
                // (une touche tous les ~2,4 m), au lieu de le garder collé au pied.
                // 1.0.43 : pendant un geste technique (feinte, roulette, crochet…), le ballon n'est plus poussé
                // jusqu'à 1,3 m devant lui : il revient en douceur au pied, sinon le pied faisait le geste dans le vide.
                // CONDUITE (31 déc. 2026) : le ballon roule librement et ne change de vitesse que TOUCHÉ. Quand la
                // pointe qui avance arrive sur lui, elle le pousse pour qu'il soit devant l'autre pied deux
                // appuis plus tard, dans le sens de la course. Avant : tiré par un ressort devant le corps.
                const RB = S.rb || (S.rb = { H: null, x: 0, z: 0, vx: 0, vz: 0, y: 0, vy: 0 });
                const h = Math.min(Math.max(dt, 0.008), 0.05), T = now();
                const hs = holder.spd || 0, fy = holder.yaw, sx = Math.sin(fy), sz = Math.cos(fy);
                const hvx = holder.vx || 0, hvz = holder.vz || 0;
                if (RB.H !== holder) {
                    // premier contact : le pied amortit, le ballon garde un peu de sa course et saute légèrement
                    const iv = Math.hypot(S.bvx || 0, S.bvz || 0), kp = iv > 3 ? 0.16 : 0;
                    RB.H = holder; RB.x = S.ball.position.x; RB.z = S.ball.position.z;
                    RB.vx = hvx + (S.bvx || 0) * kp; RB.vz = hvz + (S.bvz || 0) * kp; RB.y = 0; RB.vy = iv > 5 ? Math.min(1.6, iv * 0.09) : 0; RB.t = T - 60; RB.first = iv > 3; holder._cp2 = null;
                    if (iv > 3) touchSound(0.12 + Math.min(0.25, iv * 0.012));
                }
                // où il veut aller (cible du moteur) : la touche emmène le ballon dans sa course à venir, pas dans la passée
                let wvx = hvx, wvz = hvz;
                const id = recTag(holder), sp = id && MATCHSIM.team(id.side).p[id.idx];
                if (sp && sp.vx != null) {
                    const ai = sp.lunge ? { x: sp.qx + sp.lunge.vx, y: sp.qy + sp.lunge.vy * 1.5, sprint: true } : sp.ai;
                    if (ai) { const ax = wx(ai.x) - holder.x, az = wz(ai.y) - holder.z, al = Math.hypot(ax, az); if (al > 0.6) { const sv = Math.min(al, (ai.sprint ? 6.6 : 5) * (ai.slow || 1)); wvx = ax / al * sv; wvz = az / al * sv; } }
                    else { wvx = sp.vx; wvz = -sp.vy; }
                }
                const mv = hs > 0.7, dx = mv ? hvx / hs : sx, dz = mv ? hvz / hs : sz;      // le sens de sa course
                RB.x += RB.vx * h; RB.z += RB.vz * h;
                const v0 = Math.hypot(RB.vx, RB.vz), v1 = Math.max(0, v0 - 1.7 * h);           // le gazon freine le ballon
                if (v0 > 0) { RB.vx *= v1 / v0; RB.vz *= v1 / v0; }
                RB.vy -= 9.8 * h; RB.y += RB.vy * h; if (RB.y < 0) { RB.y = 0; RB.vy = RB.vy < -0.7 ? -RB.vy * 0.4 : 0; }
                const free = T < (RB.freeUntil || 0), K = free ? null : tkNow(holder, T), GS = gsNow(holder, T);
                if (GS) {
                    // geste maison : le ballon suit exactement le trajet prévu avec le mouvement des pieds
                    const e = clamp(GS.u / 0.18, 0, 1), px = RB.x, pz = RB.z;
                    RB.x += (GS.x - RB.x) * (0.3 + 0.7 * e); RB.z += (GS.z - RB.z) * (0.3 + 0.7 * e); RB.y = GS.y; RB.vy = 0;
                    const ax = clamp((RB.x - px) / h, -9, 9), az = clamp((RB.z - pz) / h, -9, 9);
                    if (Math.hypot(ax - RB.vx, az - RB.vz) > 2.4 && T - (RB.t || 0) > 170) { RB.t = T; touchSound(0.1 + Math.min(0.12, hs * 0.016)); S.touches = (S.touches || 0) + 1; S.footTouches = (S.footTouches || 0) + 1; }
                    RB.vx = ax; RB.vz = az; RB.first = false;
                } else if (K) {
                    // geste : le ballon suit le pied ; à la sortie il file avec lui
                    const e = clamp(K.u / 110, 0, 1), px = RB.x, pz = RB.z;
                    RB.x += (K.x - RB.x) * (0.35 + 0.65 * e); RB.z += (K.z - RB.z) * (0.35 + 0.65 * e); RB.y = 0; RB.vy = 0;
                    RB.vx = clamp((RB.x - px) / h, -9, 9); RB.vz = clamp((RB.z - pz) / h, -9, 9); RB.t = T; RB.first = false;
                    const n = K.D.f.filter(f => f[3] !== 2 && K.u >= f[1]).length; if (holder.tk.n !== n) { holder.tk.n = n; touchSound(0.1 + Math.min(0.12, hs * 0.016)); S.touches = (S.touches || 0) + 1; S.footTouches = (S.footTouches || 0) + 1; }
                } else if (!free && holder.tn && holder.once && holder.once.turn && T < holder.tn.end) {
                    // crochet, demi-tour : le ballon reste contre le pied le plus proche de la sortie, qui l'emmène
                    const a = holder.tn.y + angDiff(holder.tn.b0, holder.tn.b1), ex = Math.sin(a), ez = Math.cos(a), px = RB.x, pz = RB.z; let bd = 9, tx = holder.x + ex * 0.42, tz = holder.z + ez * 0.42;
                    for (const nm of ['LeftToeBase', 'RightToeBase']) { const o = holder.bones.get('mixamorig:' + nm); if (!o) continue; const p = o.getAbsolutePosition(), d = Math.hypot(p.x - holder.x - ex * 0.4, p.z - holder.z - ez * 0.4) + p.y; if (d < bd) { bd = d; if (p.y < 0.35) { tx = p.x + ex * 0.16; tz = p.z + ez * 0.16; } } }
                    const k = 1 - Math.exp(-h * 15); RB.x += (tx + hvx * h - RB.x) * k; RB.z += (tz + hvz * h - RB.z) * k; RB.y = 0; RB.vy = 0;
                    RB.vx = clamp((RB.x - px) / h, -8, 8); RB.vz = clamp((RB.z - pz) / h, -8, 8);
                    if (holder.tn.snd == null) { holder.tn.snd = 1; touchSound(0.12); S.touches = (S.touches || 0) + 1; }
                    if (S.turnGap) S.turnGap.push(+Math.hypot(RB.x - tx, RB.z - tz).toFixed(2));
                    RB.t = T;
                } else if (!free) {
                    const rx = RB.x - holder.x, rz = RB.z - holder.z, fr = rx * dx + rz * dz, la = rx * dz - rz * dx;     // devant / à sa droite
                    const cp = holder._cp2 || (holder._cp2 = {});
                    let hitS = 0, near = 9;
                    ['LeftToeBase', 'RightToeBase'].forEach((nm, k) => {
                        const o = holder.bones.get('mixamorig:' + nm); if (!o) return;
                        const p = o.getAbsolutePosition(), tx = p.x + hvx * h, tz = p.z + hvz * h, ff = (tx - holder.x) * dx + (tz - holder.z) * dz;
                        const sw = cp[nm] != null ? (ff - cp[nm]) / h : 0; cp[nm] = ff;
                        // rythme de sa foulée : instant et portée du pied le plus avancé
                        if (cp['s' + k] > 0 && sw <= 0 && ff > 0.12) { if (cp.pk && T - cp.pk > 140 && T - cp.pk < 700) cp.st = (cp.st || (T - cp.pk)) * 0.6 + (T - cp.pk) * 0.4; cp.pk = T; cp.ff = (cp.ff || ff) * 0.6 + ff * 0.4; }
                        cp['s' + k] = sw;
                        const gx = RB.x - tx, gz = RB.z - tz, gd = Math.hypot(gx, gz); near = Math.min(near, gd);
                        if (gd < 0.24 && p.y < 0.45 && (sw > 0.4 || gd < 0.17)) hitS = k ? 1 : -1;
                    });
                    // ballon collé au pied : une touche à chaque pas ; il ne le pousse plus loin qu'en pleine course, seul
                    const since = T - (RB.t || 0), tight = hs < 5.6 || foeNear(holder, 7), far = tight ? 0.72 : 1.05;
                    if (hs < 0.7) {                                          // arrêté : ballon calé devant la pointe
                        const gx = holder.x + sx * 0.42 + sz * 0.1, gz = holder.z + sz * 0.42 - sx * 0.1, k = 1 - Math.exp(-h * 9);
                        RB.vx += ((gx - RB.x) * 6 - RB.vx) * k; RB.vz += ((gz - RB.z) * 6 - RB.vz) * k;
                    } else if (RB.first || (hitS && since > 230) || (since > 170 && (fr < 0.16 || Math.abs(la) > 0.3 || fr > far)) || since > 700) {
                        // il touche : le ballon sera à portée de l'autre pied dans deux appuis
                        const sp0 = clamp((cp.st || 330) / 1000, 0.2, 0.6), st = sp0 * (tight ? 1 : Math.max(1, Math.ceil(0.45 / sp0 - 0.15))), lead = clamp((cp.ff || 0.35) + 0.12, 0.36, tight ? 0.58 : 0.75), sd = (hitS || (la > 0 ? 1 : -1)) * -0.09;
                        RB.first = false;
                        const g = 0.5 * Math.min(1, st * 1.3), mvx = hvx + (wvx - hvx) * g, mvz = hvz + (wvz - hvz) * g, wl = Math.hypot(hvx + (wvx - hvx) * 0.8, hvz + (wvz - hvz) * 0.8) || 1;
                        const ux = (hvx + (wvx - hvx) * 0.8) / wl, uz = (hvz + (wvz - hvz) * 0.8) / wl;
                        const gx = holder.x + mvx * st + ux * lead + uz * sd - RB.x, gz = holder.z + mvz * st + uz * lead - ux * sd - RB.z, gd = Math.hypot(gx, gz) || 1;
                        const kv = Math.min(Math.max(hs, 2) + (tight ? 2.2 : 3.4), gd / st + 0.85 * st);
                        RB.vx = gx / gd * kv; RB.vz = gz / gd * kv; RB.t = T;
                        if (hs > 4.5 && RB.y === 0) RB.vy = 0.5;
                        S.touches = (S.touches || 0) + 1; if (hitS) S.footTouches = (S.footTouches || 0) + 1; if (S.touchLog) S.touchLog.push(+near.toFixed(2));
                        touchSound(0.05 + Math.min(0.12, hs * 0.016));
                    }
                    const lx = RB.x - holder.x, lz = RB.z - holder.z, ld = Math.hypot(lx, lz), lmax = tight ? 0.85 : 1.2;
                    if (S.leadLog) S.leadLog.push(+ld.toFixed(2));
                    if (ld > lmax) { RB.vx += (hvx - RB.vx) * 0.5; RB.vz += (hvz - RB.vz) * 0.5; RB.x = holder.x + lx / ld * lmax; RB.z = holder.z + lz / ld * lmax; }
                }
                const fx = RB.x, fz = RB.z;
                const k = S.attach;
                const nx = S.ball.position.x + (fx - S.ball.position.x) * k, nz = S.ball.position.z + (fz - S.ball.position.z) * k;
                S.ball.rotation.x += (nz - S.ball.position.z) / 0.15; S.ball.rotation.z -= (nx - S.ball.position.x) / 0.15;
                S.ball.position.x = nx; S.ball.position.z = nz; S.ball.position.y += (RB.y || 0) * k;
                S.ballShadow.position.x = nx; S.ballShadow.position.z = nz;
                S.bsx = nx; S.bsz = nz;          // le lissage repart d'ici quand le ballon quitte le pied
            } else if (S.rb) S.rb.H = null;      // ballon parti : la prochaine conduite repart de sa position
            footBall(dt, carrier || S.attachP, wind ? { fly: null, fixed: false } : b);
        }
        // GARDIEN : ballon capté (retour testeur « les gardiens ne captent jamais ») — il est dans ses
        // gants, et y reste jusqu'à la relance, au lieu de rouler au sol devant lui.
        if (S.gkTouch) {
            const G = S.gkTouch, r = G.sh.t0 + G.sh.dur - now();
            if (r < -40 || !SH) S.gkTouch = null;
            else if (r < 120) {
                const bp = S.ball.position, q = handNear(G.P, bp); if (q && r < 40) S.gkErr = Math.hypot(q.x - bp.x, q.y - bp.y, q.z - bp.z);
                if (q && Math.hypot(q.x - bp.x, q.y - bp.y, q.z - bp.z) < 1.1) { const w = clamp(1 - r / 120, 0, 1); bp.set(bp.x + (q.x - bp.x) * w, bp.y + (q.y - bp.y) * w, bp.z + (q.z - bp.z) * w); S.bsx = bp.x; S.bsz = bp.z; S.byS = bp.y; S.airX = bp.x - rbx; S.airZ = bp.z - rbz; S.airY = Math.max(0, bp.y - byT); }
            }
        }
        const gh = S.gkHold;
        if (gh) {
            const M = (typeof MATCHSIM !== 'undefined') ? MATCHSIM : null;
            // (le ballon se lit sur MATCHSIM : `b` n'existe que dans le bloc de conduite au-dessus —
            // l'erreur tuait chaque image de la 3D, écran noir puis repli en 2D)
            if (M && M.gkHas && M.ball.side && M.ball.idx === 0 && S.players[M.ball.side][0] === gh.P) gh.until = Math.max(gh.until, now() + 60);   // il le garde jusqu'à la relance
            const busy = (M && M.ball && M.ball.fly && wind !== gh.P && now() > gh.t0 + 30) || (M && M.shotFly && M.shotFly !== gh.shot);
            if (now() > gh.until || busy || gh.P.gone) S.gkHold = null;
            else {
                const hm = handsMid(gh.P);
                if (hm) {
                    const w = clamp((now() - gh.t0) / 160, 0, 1), bp = S.ball.position;
                    const tx = hm.mid.x + Math.sin(gh.P.yaw) * 0.12, ty = Math.max(0.15, hm.mid.y), tz = hm.mid.z + Math.cos(gh.P.yaw) * 0.12;
                    bp.set(bp.x + (tx - bp.x) * w, bp.y + (ty - bp.y) * w, bp.z + (tz - bp.z) * w);
                    if (wind === gh.P) {                          // relance : dans la main qui lance, ou lâché devant le pied qui dégage
                        const left = FL.t0 - MT, r = gh.P.bones.get('mixamorig:RightHand'), ft = gh.P.bones.get('mixamorig:RightToeBase');
                        if (/throw|k_gk_(relance|roule)/.test(gh.P.clip) && r) { const p = r.getAbsolutePosition(); bp.set(p.x, p.y + 0.08, p.z); }
                        else if (left < 260 && ft) { const p = ft.getAbsolutePosition(), u = 1 - left / 260; bp.set(bp.x + (p.x - bp.x) * u, bp.y + (Math.max(0.2, p.y + 0.1) - bp.y) * u, bp.z + (p.z - bp.z) * u); }
                    }
                    S.bsx = bp.x; S.bsz = bp.z; S.byS = bp.y;
                    S.ballShadow.position.x = bp.x; S.ballShadow.position.z = bp.z;
                }
            }
        }
        if (carrier && !S.camHook && !S.rp) { S.ring.isVisible = true; S.ring.position.x = carrier.x; S.ring.position.z = carrier.z; }
        else S.ring.isVisible = false;

        if (S.rp && S.rp.d) { const d = S.rp.d; S.ball.position.set(d[0], d[1], d[2]); S.ballShadow.position.x = d[0]; S.ballShadow.position.z = d[2]; }
        else if (!S.rp && !S.camHook && !celLive()) recordShown(t);
        updateShadows();
        // la cinématique pilote sa propre caméra (et n'a pas de garde-fou de fluidité)
        if (S.camHook) S.camHook(dt, bx, bz, carrier);
        else if (S.rp && S.rp.go) replayCamera();
        else if (!(S.cel && celCamera(dt))) updateCamera(dt, bx, bz);
        try { updateNumbers(); } catch (e) {}
        // simple économie : si elle échoue, on s'en passe et l'image reste complète
        if (!S.noCull) try { if (S.camHook) uncull(); else { if (!S.restOk) S.restOk = patchRest(S.scene); cullPlayers(); } }
        catch (e) { S.noCull = true; console.warn('[3D] allègement coupé', e); try { S.tick = 1; uncull(); } catch (e2) {} }
        if (!S.noFrz) try { lighten(); } catch (e) { S.noFrz = true; console.warn('[3D] matières', e); }
        S.scene.render();
        if (S.rp && S.rp.rec) recFrame();
        if (!S.camHook) guardFps(rt);
    }

    // VITESSE (2 janv. 2027) : le moteur revérifiait à chaque image la place et la matière de chaque objet, même du stade immobile.
    // Les matières sont figées et relues à tour de rôle (toutes en une seconde environ) : un changement de maillot ou de lumière
    // passe tout de suite après. Les parties fixes du stade gardent leur place. L'image est la même.
    const FIXED = /^(stand|standBack|facade|roof|fascia|track|infield|skyline|goalFrame|flagPoles|cornerPoles|mastPoles)\d*$/;
    // Liste des objets à examiner pour cette image : seulement ceux qui ont une forme et qui sont visibles (environ 90 sur 238).
    function candidates(scene) {
        if (scene._aecmCand) return; scene._aecmCand = true;
        const all = scene.getActiveMeshCandidates, out = { data: [], length: 0 };
        scene.getActiveMeshCandidates = function () {
            if (S.scene !== scene || S.camHook || S.frzOff || S.noFrz) return all.call(scene);
            const l = scene.meshes, d = out.data; let n = 0;
            for (let i = 0; i < l.length; i++) { const m = l[i]; if (m.isVisible && m.visibility > 0 && m.subMeshes && m.subMeshes.length && m.isEnabled()) { d[n++] = m; if (!m._aecmR) readyOnce(m); } }
            d.length = out.length = n; return out;
        };
    }
    // « Prêt à dessiner ? » : une fois oui, la question n'est reposée que toutes les 40 images (ou si la matière change)
    function readyOnce(m) {
        m._aecmR = true; const ask = m.isReady; let ok = false, mat = null, at = 0;
        m.isReady = function () {
            const n = S.frzN || 0;
            if (ok && !S.frzOff && !S.camHook && !arguments.length && mat === this.material && n >= at && n - at < 40) return true;
            ok = ask.apply(this, arguments); mat = this.material; at = n - (this.uniqueId % 12); return ok;
        };
    }
    function lighten() {
        candidates(S.scene);
        if (S.camHook || S.frzOff) { if (S.frz) { S.frz.forEach(m => m.unfreeze()); S.frz = null; } return; }
        const n = S.frzN = (S.frzN || 0) + 1;
        if (!S.frz || n % 90 === 0) {
            const l = new Set();
            S.scene.meshes.forEach(m => {
                if (FIXED.test(m.name) && !m.parent && !m.skeleton) { if (!m.isWorldMatrixFrozen) m.freezeWorldMatrix(); if (m.material) l.add(m.material); }
                else if (m.skeleton && m.name === 'Body' && m.material) l.add(m.material);
            });
            if (S.frz) S.frz.forEach(m => { if (!l.has(m)) m.unfreeze(); });
            S.frz = [...l].filter(m => m.freeze && !m.subMaterials);
        }
        const F = S.frz, k = 1;
        (S.frzW || []).forEach(m => m.freeze());
        S.frzW = []; for (let i = 0; i < k && F.length; i++) { const m = F[(S.frzI = ((S.frzI || 0) + 1) % F.length)]; m.unfreeze(); S.frzW.push(m); }
    }

    // Filet de sécurité : si le téléphone n'arrive vraiment pas à suivre, on allège d'abord
    // (résolution en deux paliers), et seulement en dernier recours on passe en 2D — pour CE match
    // uniquement : ce n'est jamais mémorisé (avant, un démarrage lent coupait la 3D pour toujours).
    function guardFps(t) {
        if (window.__AECM_NO_FPS_GUARD) return;
        if (document.hidden) { S.guardT0 = 0; return; }                   // appli en arrière-plan : on ne mesure rien
        if (!S.guardT0) { S.guardT0 = t; S.guardLast = t; S.slowCount = 0; return; }
        if (t - S.guardT0 < 8000 || t - S.guardLast < 1000) return;      // 8 s de chauffe (chargement, shaders), puis 1 mesure/s
        S.guardLast = t;
        // une bibliothèque d'animations en cours de lecture (ou lue il y a moins de 3 s) : creux normal
        if (S.libBusy > 0 || performance.now() - (S.libT || 0) < 3000) { S.slowCount = 0; S.okCount = 0; return; }
        // FLUIDITÉ SANS PERDRE DE PIXELS (1er janv. 2027). On compte les images vraiment dessinées (getFps comptait aussi
        // celles que le plafond saute). Avant : un creux de 4 s plafonnait à 30 i/s jusqu'à la fin, puis retirait des
        // pixels, sans jamais les rendre. Maintenant :
        //  - pas de plafond tant que l'appareil dépasse 33 i/s (45, 60, 90… selon le téléphone) ;
        //  - plafonné, il réessaie plus tard (20 s, 40 s, 80 s…) ;
        //  - s'il peine, on allège ce qui ne se voit pas (effets, animation des joueurs lointains une image sur deux) ;
        //  - s'il est à l'aise, un petit téléphone GAGNE en définition.
        const n = S.drawn || 0, el = (t - (S.drawnT || t)) / 1000; S.drawn = 0; S.drawnT = t;
        if (el < 0.5 || el > 3) return;
        const fps = S.fpsReal = n / el, cap = S.cap30, max = Math.min(window.devicePixelRatio || 1, 2);
        S.okCount = !cap && fps < 33 ? (S.okCount || 0) + 1 : 0;
        if (S.okCount >= 5) { S.cap30 = true; S.okCount = 0; S.capN = (S.capN || 0) + 1; S.capT = t + 10000 * Math.pow(2, Math.min(5, S.capN)); return; }
        if (S.cap30 && fps >= 28 && t > (S.capT || 0)) { S.cap30 = false; S.okCount = 0; return; }
        S.midCount = fps < 26 ? (S.midCount || 0) + 1 : 0;
        if (S.midCount >= 4) {
            S.midCount = 0;
            if (S.resUp) { S.resTarget = S.resUp; S.resUp = 0; S.resLock = true; S.engine.setHardwareScalingLevel(1 / Math.max(1, S.resTarget)); return; }   // l'essai de définition ne tenait pas
            if (!S.eco) { S.eco = true; return; }
            if (fxLighten()) return;
        }
        S.fineCount = cap && fps >= 28.5 && !S.eco ? (S.fineCount || 0) + 1 : 0;
        if (S.fineCount >= 10 && !S.resLock && S.resTarget < max - 0.05) { S.fineCount = 0; S.resUp = S.resTarget; S.resTarget = Math.min(max, S.resTarget + 0.25); S.engine.setHardwareScalingLevel(1 / Math.max(1, S.resTarget)); return; }
        // dernier recours, sous 12 i/s : mieux vaut une image plus simple que plus de 3D du tout
        S.slowCount = fps < (S.lowEnd ? 10 : 12) ? S.slowCount + 1 : 0;
        if (S.slowCount >= 4 && S.resTarget > 1) {
            S.resTarget = 1; S.resLock = true; S.engine.setHardwareScalingLevel(1);
            S.slowCount = 0; S.guardT0 = t; S.guardLast = t;
            return;
        }
        if (S.slowCount >= 6) {
            console.warn('[Match3D] trop lent (' + fps.toFixed(0) + ' i/s) : 2D pour ce match');
            setEnabled(false, { temp: true });
            try { if (window.app && app.showNotification) app.showNotification('Vue 3D mise en pause pour ce match (appareil trop sollicité). Bouton 2D/3D pour la relancer.', 'info'); } catch (e) {}
        }
    }

    // ---- Chargement -----------------------------------------------------
    async function fetchBytes(url) {
        const r = await fetch(url);
        if (!r.ok) throw new Error(url + ' ' + r.status);
        return r.arrayBuffer();
    }

    async function loadContainer(url, key) {
        S.lastUrl = url;
        const buf = await fetchBytes(url);
        if (!key) { const m = /\/staff\/(\w+)\.glb$/.exec(url); if (m && m[1] !== 'arbitre') key = 'staff:' + m[1]; }   // staff : teint de peau
        if (key) S.glbBytes[key] = buf.slice(0);          // copie : sert à recolorer les textures
        return S.B.LoadAssetContainerAsync(new Uint8Array(buf), S.scene, { pluginExtension: '.glb' });
    }

    // ANIMATIONS À LA DEMANDE (1er janv. 2027). Avant : les 1 300 gestes étaient tous dépliés en mémoire pendant le
    // match (un million d'images clés), d'où des saccades, puis le garde-fou qui retirait des pixels. Maintenant un
    // fichier d'animations reste compact (celui du disque) et un geste n'est déplié que la première fois qu'il est
    // joué : le coût ne dépend plus du nombre de gestes que contient le jeu.
    function rawLib(buf, url) {
        const dv = new DataView(buf); if (dv.getUint32(0, true) !== 0x46546C67) return null;
        const jl = dv.getUint32(12, true), j = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jl)));
        if ((j.extensionsUsed || []).length || !(j.animations || []).length || (j.buffers || []).length !== 1) return null;   // compressé : lecteur habituel
        return { j, buf, at: 20 + jl + 8, nodes: null, url };
    }
    function rawNodes(L) {
        if (L.nodes) return L.nodes;
        const B = S.B, sc = S.scene, mk = nm => { const n = new B.TransformNode(nm, sc); try { sc.removeTransformNode(n); } catch (e) {} return n; };
        const root = mk('__root__'); root.rotationQuaternion = new B.Quaternion(0, 1, 0, 0); root.scaling = new B.Vector3(1, 1, -1);
        L.nodes = L.j.nodes.map((d, i) => {
            const n = mk(d.name || 'node' + i), t = d.translation || [0, 0, 0], q = d.rotation || [0, 0, 0, 1], k = d.scale || [1, 1, 1];
            n.position = new B.Vector3(t[0], t[1], t[2]); n.rotationQuaternion = new B.Quaternion(q[0], q[1], q[2], q[3]); n.scaling = new B.Vector3(k[0], k[1], k[2]); return n;
        });
        L.j.nodes.forEach((d, i) => (d.children || []).forEach(c => { L.nodes[c].parent = L.nodes[i]; }));
        L.nodes.forEach(n => { if (!n.parent) n.parent = root; });
        return L.nodes;
    }
    function rawRead(L, i) {
        const a = L.j.accessors[i], v = L.j.bufferViews[a.bufferView], n = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type], T = a.componentType;
        const sz = T === 5126 ? 4 : T === 5122 || T === 5123 ? 2 : 1, st = v.byteStride || n * sz, p0 = L.at + (v.byteOffset || 0) + (a.byteOffset || 0), dv = new DataView(L.buf), o = new Float32Array(a.count * n);
        for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) {
            const p = p0 + k * st + c * sz;
            o[k * n + c] = T === 5126 ? dv.getFloat32(p, true) : T === 5122 ? Math.max(-1, dv.getInt16(p, true) / 32767) : T === 5123 ? dv.getUint16(p, true) / 65535 : T === 5120 ? Math.max(-1, dv.getInt8(p) / 127) : dv.getUint8(p) / 255;
        }
        return o;
    }
    function rawClip(L, A) {
        const B = S.B, N = rawNodes(L), C = S.animCtor, fps = S.animFps, g = new B.AnimationGroup(A.name, S.scene), times = {};
        try { S.scene.removeAnimationGroup(g); } catch (e) {}
        (A.tracks || A.channels).forEach((c, x) => {
            const pa = c.path || c.target.path, node = c.path ? c.node : c.target.node, sm = c.path ? {} : A.samplers[c.sampler]; if (node == null || (pa !== 'rotation' && pa !== 'translation' && pa !== 'scale')) return;
            const t = c.path ? c.t : times[sm.input] || (times[sm.input] = rawRead(L, sm.input)), v = c.path ? c.v : rawRead(L, sm.output), ks = [];
            for (let i = 0; i < t.length; i++) ks.push({ frame: t[i] * fps, value: pa === 'rotation' ? new B.Quaternion(v[i * 4], v[i * 4 + 1], v[i * 4 + 2], v[i * 4 + 3]) : new B.Vector3(v[i * 3], v[i * 3 + 1], v[i * 3 + 2]), interpolation: sm.interpolation === 'STEP' ? 1 : undefined });
            const an = new C(A.name + '_' + x, pa === 'rotation' ? 'rotationQuaternion' : pa === 'translation' ? 'position' : 'scaling', fps, pa === 'rotation' ? 2 : 1, 1);
            an.setKeys(ks); g.addTargetedAnimation(an, N[node]);
        });
        g.normalize(0, g.to);
        fitClip(g); return g;
    }
    // L'autre pied, sans un octet de plus : le geste reflété gauche/droite, calculé la première fois qu'il sert
    // (même calcul que build_more.py : écart de chaque os à sa pose de repos, dans le repère du monde, reflété).
    function rawMirror(L, A) {
        const nd = L.j.nodes, par = L.par || (L.par = (() => { const p = []; nd.forEach((d, i) => (d.children || []).forEach(c => { p[c] = i; })); return p; })());
        const ix = {}; nd.forEach((d, i) => { ix[d.name] = i; });
        const sw = n => n.replace('Left', '\0').replace('Right', 'Left').replace('\0', 'Right');
        const ord = L.ord || (L.ord = (() => { const o = [], v = i => { o.push(i); (nd[i].children || []).forEach(v); }; nd.forEach((d, i) => { if (par[i] == null) v(i); }); return o; })());
        const mul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
        const cj = q => [-q[0], -q[1], -q[2], q[3]], rest = i => nd[i].rotation || [0, 0, 0, 1], tr = {}; let hip = null, hipN = 0, dur = 0;
        A.channels.forEach(c => {
            const m = A.samplers[c.sampler], t = rawRead(L, m.input), v = rawRead(L, m.output); dur = Math.max(dur, t[t.length - 1]);
            if (c.target.path === 'rotation') tr[c.target.node] = { t, v }; else if (c.target.path === 'translation') { hip = { t, v }; hipN = c.target.node; }
        });
        const at = (o, x, n) => { const t = o.t, v = o.v; let i = 1; while (i < t.length - 1 && t[i] < x) i++; if (t.length < 2) return Array.from(v.slice(0, n)); const w = clamp((x - t[i - 1]) / ((t[i] - t[i - 1]) || 1), 0, 1), a = (i - 1) * n, b = i * n, r = []; let dt = 0; if (n === 4) for (let k = 0; k < 4; k++) dt += v[a + k] * v[b + k]; const sg = n === 4 && dt < 0 ? -1 : 1; for (let k = 0; k < n; k++) r.push(v[a + k] + (v[b + k] * sg - v[a + k]) * w); if (n === 4) { const l = Math.hypot(r[0], r[1], r[2], r[3]) || 1; for (let k = 0; k < 4; k++) r[k] /= l; } return r; };
        const cnt = Math.max(2, Math.round(dur * 30) + 1), out = {}, times = new Float32Array(cnt), G0 = {};
        ord.forEach(i => { G0[i] = par[i] != null ? mul(G0[par[i]], rest(i)) : rest(i); });
        for (let f = 0; f < cnt; f++) {
            const x = times[f] = dur * f / (cnt - 1), GG = {}, GM = {};
            ord.forEach(i => { const q = tr[i] ? at(tr[i], x, 4) : rest(i); GG[i] = par[i] != null ? mul(GG[par[i]], q) : q; });
            ord.forEach(i => {
                const k = ix[sw(nd[i].name || '')] != null ? ix[sw(nd[i].name || '')] : i, D = mul(GG[k], cj(G0[k]));
                GM[i] = mul([D[0], -D[1], -D[2], D[3]], G0[i]);
                if (!tr[i] && !tr[k]) return;
                let q = par[i] != null ? mul(cj(GM[par[i]]), GM[i]) : GM[i]; const o = out[i] || (out[i] = new Float32Array(cnt * 4));
                if (f) { const p = (f - 1) * 4; if (o[p] * q[0] + o[p + 1] * q[1] + o[p + 2] * q[2] + o[p + 3] * q[3] < 0) q = q.map(v => -v); }
                o.set(q, f * 4);
            });
        }
        const tk = Object.keys(out).map(i => ({ node: +i, path: 'rotation', t: times, v: out[i] }));
        if (hip) { const v = Float32Array.from(hip.v); for (let i = 0; i < v.length; i += 3) v[i] = -v[i]; tk.push({ node: hipN, path: 'translation', t: hip.t, v }); }
        return rawClip(L, { name: A.name + '_m', tracks: tk });
    }
    // geste prêt à jouer : sur place si besoin, bassin calé, face au jeu
    function fitClip(g) {
        if (IN_PLACE.test(g.name)) inPlace(g); else restHips(g);
        if (BACKWARD.test(g.name) || GEST[baseClip(g.name)]) try { faceFront(g); } catch (e) { console.warn('[3D] sens du geste', g.name, e); }
    }

    async function loadLib(name) {
        if (S.libs[name]) return S.libs[name];
        S.libs[name] = (async () => {
            // pendant la lecture d'une bibliothèque, le téléphone saccade : le garde-fou de fluidité
            // ne doit pas prendre ce creux pour un appareil trop faible (voir guardFps)
            S.libBusy = (S.libBusy || 0) + 1;
            try {
                if (!/football|goalkeeper|celebration/.test(name) && !window.__AECM_ANIM_TOUT) {
                    await loadLib('anim_football');                       // donne le type d'animation de ce Babylon allégé
                    const book = S.clips, L = S.animCtor && rawLib(await fetchBytes(ROOT + 'animations/' + name + '.glb'), name);
                    if (L && window.__AECM_TEST && name === 'anim_ball') S._rl = L;
                    if (L && book && book.add) { L.j.animations.forEach(A => book.add(A.name, () => rawClip(L, A)));
                        if (name === 'anim_ball' || name === 'anim_gestes') L.j.animations.forEach(A => { const m = A.name + '_m'; if (/_m$/.test(A.name) || book.has(m)) return; book.add(m, () => rawMirror(L, A)); const q = MORE[A.name]; if (q && !MORE[m]) MORE[m] = [q[0], q[1], q[2], -q[3], q[4] != null ? -q[4] : q[4]].concat(q.length > 5 ? [-q[5], -q[6], q[7]] : []); });
                        return L; }
                }
                const c = await loadContainer(ROOT + 'animations/' + name + '.glb');
                if (!S.animCtor) { const t = c.animationGroups[0] && c.animationGroups[0].targetedAnimations[0]; if (t) { S.animCtor = t.animation.constructor; S.animFps = t.animation.framePerSecond; } }
                c.animationGroups.forEach(g => { S.clips.set(g.name, g); fitClip(g); });
                return c;
            } finally { S.libBusy--; S.libT = performance.now(); }
        })();
        return S.libs[name];
    }

    // Bibliothèques build_more, chargées APRÈS le coup d'envoi, l'une après l'autre (pas de saccade au
    // démarrage) : d'abord les gestes avec ballon et les miroirs, puis les contacts ; « anim_body »
    // (échauffement, gestes, réactions : 175 000 images clés) n'est pas chargée sur les petits téléphones.
    // Tant qu'une bibliothèque n'est pas là, les listes de gestes retombent sur les clips d'origine (has()).
    function loadMore() {
        const L = S.libs;                                 // remis à neuf avec chaque nouvelle scène
        if (L._more) return L._more;
        const wait = ms => new Promise(r => setTimeout(r, ms));
        const lib = async (name, ms) => { await wait(ms); if (S.libs === L && S.scene) await loadLib(name).catch(() => null); };   // scène fermée entre-temps : on arrête
        // Toutes les bibliothèques se chargent, sur téléphone aussi, mais ESPACÉES : une lecture à la
        // fois, avec 12 s de jeu normal entre deux, pour qu'il n'y ait qu'un court creux isolé au lieu
        // d'une longue saccade. Le garde-fou de fluidité ignore ces creux (voir guardFps).
        const phone = S.lowEnd || (window.matchMedia && matchMedia('(pointer: coarse)').matches);
        const gap = phone ? 2500 : 1000;                 // (fichiers lus sans être dépliés : plus de saccade)
        return (L._more = (async () => {
            try { Object.assign(MORE, await (await fetch(ROOT + 'animations/anim_more.json')).json()); } catch (e) { return; }
            await lib('anim_courses', 300);
            await lib('anim_ball', phone ? 1500 : 500);
            try {
                const g = await (await fetch(ROOT + 'animations/anim_gestes.json')).json();
                Object.keys(g).forEach(k => { GEST[k] = g[k]; MORE[k] = g[k].m; });
                await lib('anim_gestes', gap);
                if (S.libs === L) window.GESTES26 = { l: GEST, ok: c => !!(S.enabled && S.ready && S.clips && has(c)) };
            } catch (e) { console.warn('[3D] gestes', e); }
            await lib('anim_mirror', gap);
            await lib('anim_contact', gap);
            await lib('anim_body', gap);
        })());
    }

    function showLayers(on3d) {
        if (S.glLost) on3d = false;                          // jamais de canevas noir à l'écran
        const layer = document.getElementById('match-tokens-layer');
        if (layer) layer.style.visibility = on3d ? 'hidden' : '';
        if (S.container) {
            const svg = S.container.querySelector(':scope > svg');
            if (svg) svg.style.visibility = on3d ? 'hidden' : '';
        }
        if (S.canvas) S.canvas.style.display = on3d ? 'block' : 'none';
        if (on3d && S.engine) S.engine.resize();
        if (S.btn) S.btn.textContent = on3d ? '3D' : '2D';
    }

    // ---- Écran de chargement du match (3D) ---------------------------------
    // Avant : la 2D ou un canevas noir pendant tout le chargement. Maintenant une affiche de
    // match : écussons, noms, stade du jour, et une vraie progression racontée par étapes.
    // Charte : fond ui-900/800, orange #f97316, Teko/Inter, aucune bordure.
    const LTXT = (s) => (typeof window.t === 'function' ? window.t(s) : s);
    const LOAD_TIPS = ['Les tactiques se règlent dans l’onglet Tactique, même en plein match.',
        'Un joueur fatigué court moins vite : pensez aux changements.',
        'Un bloc haut étouffe l’adversaire, mais laisse de l’espace dans le dos.',
        'Un joueur averti lève le pied dans ses tacles.',
        'Touchez la pelouse pour passer de la caméra suivie à la vue d’ensemble.'];
    function loaderCSS() {
        if (document.getElementById('m3d-load-css')) return;
        const st = document.createElement('style'); st.id = 'm3d-load-css';
        st.textContent = `
.m3d-load{position:absolute;inset:0;z-index:30;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:clamp(10px,3vh,22px);
  background:radial-gradient(ellipse 80% 70% at 50% 42%,#1f2937 0%,#111827 45%,#0a0e17 100%);color:#fff;font-family:Inter,system-ui,sans-serif;
  opacity:1;transition:opacity .55s ease;overflow:hidden;pointer-events:none}
.m3d-load.is-out{opacity:0}
.m3d-load .ml-glow{position:absolute;width:60vmin;height:60vmin;border-radius:50%;background:radial-gradient(circle,rgba(249,115,22,.16),rgba(249,115,22,0) 65%);top:50%;left:50%;transform:translate(-50%,-62%);animation:mlGlow 3.2s ease-in-out infinite}
@keyframes mlGlow{0%,100%{opacity:.55;transform:translate(-50%,-62%) scale(.96)}50%{opacity:1;transform:translate(-50%,-62%) scale(1.04)}}
.m3d-load .ml-tag{position:relative;font-size:10px;font-weight:800;letter-spacing:.32em;text-transform:uppercase;color:#fb923c}
.m3d-load .ml-vs{position:relative;display:flex;align-items:center;gap:clamp(8px,3vw,40px)}
.m3d-load .ml-team{display:flex;flex-direction:column;align-items:center;gap:6px;width:clamp(110px,34vw,220px)}
.m3d-load .ml-crest{width:clamp(44px,11vh,78px);height:clamp(50px,12.5vh,88px);display:flex;filter:drop-shadow(0 10px 22px rgba(0,0,0,.55));animation:mlIn .7s cubic-bezier(.2,.8,.2,1) both}
.m3d-load .ml-team.is-a .ml-crest{animation-delay:.12s}
.m3d-load .ml-crest svg{width:100%;height:100%}
@keyframes mlIn{from{opacity:0;transform:translateY(14px) scale(.9)}to{opacity:1;transform:none}}
.m3d-load .ml-team b{font-family:Teko,sans-serif;font-weight:600;font-size:clamp(17px,min(4.6vh,5vw),30px);line-height:1;text-transform:uppercase;letter-spacing:.02em;text-align:center;
  max-width:100%;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.m3d-load .ml-x{font-family:Teko,sans-serif;font-size:clamp(20px,5vh,30px);line-height:1;padding:4px 12px 2px;border-radius:9px;background:linear-gradient(135deg,#f97316,#ea580c);box-shadow:0 8px 24px rgba(249,115,22,.35)}
.m3d-load .ml-stad{position:relative;font-size:12px;font-weight:600;color:#cbd5e1;letter-spacing:.06em;text-align:center;min-height:1em}
.m3d-load .ml-prog{position:relative;width:min(70vw,360px);display:flex;flex-direction:column;gap:7px}
.m3d-load .ml-row{display:flex;justify-content:space-between;align-items:baseline;gap:10px}
.m3d-load .ml-step{font-size:11px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.m3d-load .ml-pct{font-family:Teko,sans-serif;font-size:22px;line-height:.8;color:#f97316;min-width:3ch;text-align:end}
.m3d-load .ml-bar{height:6px;border-radius:6px;background:#1f2937;overflow:hidden;position:relative}
.m3d-load .ml-bar i{position:absolute;left:0;top:0;bottom:0;width:0;border-radius:6px;background:linear-gradient(90deg,#ea580c,#f97316 70%,#fdba74);transition:width .45s cubic-bezier(.2,.8,.2,1)}
.m3d-load .ml-bar i::after{content:'';position:absolute;top:0;bottom:0;width:40px;right:0;background:linear-gradient(90deg,rgba(255,255,255,0),rgba(255,255,255,.55));animation:mlShine 1.1s linear infinite}
@keyframes mlShine{from{opacity:.2}50%{opacity:1}to{opacity:.2}}
.m3d-load .ml-tip{position:relative;max-width:min(80vw,440px);font-size:11px;color:#94a3b8;text-align:center;line-height:1.45;min-height:2.9em;transition:opacity .4s}
@media (max-height:420px){.m3d-load{gap:8px}.m3d-load .ml-tip{display:none}}
`;
        document.head.appendChild(st);
    }
    function crestOf(name) { try { return typeof clubCrestSVG === 'function' && name ? clubCrestSVG(name) : ''; } catch (e) { return ''; } }
    function escL(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
    function loaderFill() {
        const L = S.loader; if (!L) return;
        const h = S.teams.home, a = S.teams.away, ci = S.condInfo || {};
        L.querySelector('.ml-team.is-h .ml-crest').innerHTML = crestOf(h);
        L.querySelector('.ml-team.is-a .ml-crest').innerHTML = crestOf(a);
        L.querySelector('.ml-team.is-h b').textContent = h || LTXT('Domicile');
        L.querySelector('.ml-team.is-a b').textContent = a || LTXT('Extérieur');
        L.querySelector('.ml-stad').textContent = ci.name ? ci.name + (ci.capacity ? ' · ' + Number(ci.capacity).toLocaleString('fr-FR') + ' ' + LTXT('places') : '') : '';
    }
    function loaderShow() {
        if (S.loader && !S.loader.isConnected) { clearInterval(S.loaderTipT); S.loader = null; }   // écran de match reconstruit
        if (!S.container || S.loader) return;
        loaderCSS();
        const L = document.createElement('div');
        L.className = 'm3d-load';
        L.innerHTML = `<div class="ml-glow"></div><div class="ml-tag">${escL(LTXT('Avant-match'))}</div>
<div class="ml-vs"><div class="ml-team is-h"><span class="ml-crest"></span><b></b></div><span class="ml-x">VS</span><div class="ml-team is-a"><span class="ml-crest"></span><b></b></div></div>
<div class="ml-stad"></div>
<div class="ml-prog"><div class="ml-row"><span class="ml-step"></span><span class="ml-pct">0%</span></div><div class="ml-bar"><i></i></div></div>
<div class="ml-tip"></div>`;
        S.container.appendChild(L);
        S.loader = L; S.loadP = 0;
        loaderFill();
        let k = Math.floor(Math.random() * LOAD_TIPS.length);
        const tip = L.querySelector('.ml-tip');
        const nextTip = () => { tip.style.opacity = '0'; setTimeout(() => { if (!S.loader) return; tip.textContent = LTXT(LOAD_TIPS[k++ % LOAD_TIPS.length]); tip.style.opacity = '1'; }, 300); };
        nextTip();
        S.loaderTipT = setInterval(nextTip, 4200);
        loaderStep(LTXT('Ouverture du stade'), 0.03);
    }
    function loaderStep(label, p) {
        S.loadT = performance.now();   // 1.0.53 : le match attend tant que le chargement avance (avant : 45 s fixes, puis la 3D surgissait en plein match)
        const L = S.loader; if (!L) return;
        if (p != null) S.loadP = Math.max(S.loadP || 0, Math.min(1, p));
        if (label) L.querySelector('.ml-step').textContent = label;
        L.querySelector('.ml-bar i').style.width = (S.loadP * 100).toFixed(1) + '%';
        L.querySelector('.ml-pct').textContent = Math.round(S.loadP * 100) + '%';
    }
    function loaderHide() {
        const L = S.loader; if (!L) return;
        S.loader = null; clearInterval(S.loaderTipT);
        L.classList.add('is-out');
        setTimeout(() => { try { L.remove(); } catch (e) {} }, 600);
    }

    async function boot() {
        stopShots();
        if (S.booting || S.ready || S.failed) return;
        S.booting = true; S.bootT0 = S.loadT = performance.now();
        S.step = 'démarrage'; S.lastUrl = '';
        if (S.enabled) loaderShow();
        try {
            if (!webglOK()) throw new Error('WebGL indisponible');
            S.step = 'chargement du moteur 3D';
            loaderStep(LTXT('Ouverture du stade'), 0.05);
            await ensureBabylon();
            S.step = 'création du rendu WebGL';
            loaderStep(LTXT('Allumage des projecteurs'), 0.14);
            const B = S.B = window.BABYLON_AECM;
            S.lowEnd = detectLowEnd();
            // À 22 px de haut sur un téléphone, 'far' (1 500-2 700 triangles) est quasi identique à 'match' (5 000) et bien moins lourd.
            S.quality = 'match';                          // modèles détaillés sur tous les appareils

            const dpr = window.devicePixelRatio || 1;
            const engine = S.engine = new B.Engine(S.canvas, !S.lowEnd, { alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false, stencil: false }, false);
            // Résolution de rendu. Babylon : niveau 1 = 1 pixel par pixel CSS, 0,5 = 2x plus fin.
            // Avant : max(1, dpr/1,5) donnait un niveau de 2 (écran dpr 3) à 3 (mobile faible) : le rendu
            // était calculé à 1/2 ou 1/3 de la définition CSS puis étiré = personnages pixélisés.
            S.cap30 = !!S.lowEnd; S.capN = 0; S.capT = performance.now() + 25000; S.eco = false;      // petit téléphone : départ à 30 i/s, puis plus s'il tient (avant : 30 pour toujours)
             S.resUp = 0; S.resLock = false; S.fineCount = S.midCount = S.okCount = 0;
            S.resTarget = S.lowEnd ? Math.min(dpr, 1.25) : Math.min(dpr, 2);
            engine.setHardwareScalingLevel(1 / Math.max(1, S.resTarget));
            const scene = S.scene = new B.Scene(engine);
            scene.clearColor = new B.Color4(0.04, 0.09, 0.07, 1);
            scene.autoClearDepthAndStencil = true;
            scene.skipPointerMovePicking = true;
            scene.pointerMovePredicate = () => false;

            const cam = S.camera = new B.FreeCamera('cam', new B.Vector3(0, 30, -40), scene);
            cam.fov = 0.62; cam.minZ = 1; cam.maxZ = 900;
            S.hemi = new B.HemisphericLight('hemi', new B.Vector3(0.2, 1, -0.3), scene);
            S.hemi.intensity = 1.05; S.hemi.groundColor = new B.Color3(0.45, 0.5, 0.45);
            S.sun = new B.DirectionalLight('sun', new B.Vector3(-0.4, -1, 0.5), scene);
            S.sun.intensity = 0.8;

            scene.onAfterAnimationsObservable.add(() => { try { strideAmp(); } catch (e) {} try { footReach(); } catch (e) {} });
            S.step = 'terrain et ballon';
            loaderStep(LTXT('Tonte de la pelouse'), 0.2);
            try { buildFx({ lite: true }); } catch (e) { console.warn('[3D] effets', e); }
            buildBall();
            S.decor = {};
            try { buildGoals(); } catch (e) { console.warn('[3D] buts', e); }
            buildShadows();
            S.theme = THEMES.clear;

            // Modèles (un fichier par apparence) + bibliothèques d'animations
            S.step = 'modèles des joueurs';
            const q = S.quality;
            const models = OUTFIELD_MODELS.concat(GK_MODELS, [REF_MODEL]);
            let nm = 0;
            loaderStep(LTXT('Arrivée des joueurs'), 0.24);
            await Promise.all(models.map(async k => {
                S.containers[k] = await loadContainer(ROOT + 'personnages/' + (k === REF_MODEL ? 'far' : q) + '/' + k + '.glb', k);
                loaderStep(null, 0.24 + 0.44 * (++nm) / models.length);
            }));
            S.step = 'animations';
            let na = 0;
            loaderStep(LTXT('Échauffement'), 0.68);
            const libDone = () => loaderStep(null, 0.68 + 0.17 * (++na) / 3);
            await Promise.all([loadLib('anim_football').then(libDone), loadLib('anim_goalkeeper').then(libDone), loadLib('anim_skills').then(libDone).catch(() => null), loadLib('anim_walk').catch(() => null)]);
            S.step = 'création des joueurs';
            loaderStep(LTXT('Entrée des équipes'), 0.86);

            for (const side of ['H', 'A']) {
                for (let i = 0; i < 11; i++) {
                    const gk = i === 0;
                    const P = makePlayer(side + i, gk ? GK_FOR[side] : OUTFIELD_MODELS[i % OUTFIELD_MODELS.length], gk);
                    S.players[side].push(P);
                }
            }
            // arbitre : nouveau modèle (repli sur l'ancien s'il manque)
            try { S.containers['staff:arbitre'] = await loadContainer(ROOT + 'staff/arbitre.glb'); S.ref = makePlayer('ref', 'staff:arbitre', false); }
            catch (e) { S.ref = makePlayer('ref', REF_MODEL, false); }
            S.ref.x = 0; S.ref.z = 0;
            S.step = 'bancs de touche';
            loaderStep(null, 0.9);
            await buildBench();

            S.ready = true;
            S.step = 'stade';
            loaderStep(LTXT('Les tribunes se remplissent'), 0.93);
            await new Promise(r => setTimeout(r, 30));          // laisse l'écran afficher l'étape
            rebuildDecor();
            S.step = 'maillots';
            loaderStep(LTXT('Maillots du jour'), 0.97);
            await applyKits();
            loaderStep(LTXT('Coup d’envoi'), 1);
            loadLib('anim_celebration').catch(() => {});       // en arrière-plan : utile seulement au premier but
            loadLib('anim_coach').catch(() => {});             // gestes des entraîneurs (parler, montrer, s'énerver…)
            loadLib('anim_extra').catch(() => {});             // retourné, célébrations acrobatiques, réactions, blessé
            loadMore();                                         // + 1 063 gestes (GRF, CMU, Mixamo, miroirs), en fond
            S.booting = false;
            if (S.enabled) { showLayers(true); }
            if (S.wantRun) start();
            // la première image 3D est dessinée avant de lever le rideau (pas d'éclair noir)
            setTimeout(loaderHide, S.enabled ? 350 : 0);
            if (window.ResizeObserver) { new ResizeObserver(() => S.engine && S.engine.resize()).observe(S.container); }
            window.addEventListener('resize', () => S.engine && S.engine.resize());
        } catch (e) {
            console.warn('[Match3D] repli sur la vue 2D :', e);
            loaderHide();
            S.failed = true; S.booting = false; S.ready = false;
            freeEngine(S.engine);
            S.engine = null;
            showLayers(false);
            if (S.btn) { S.btn.textContent = '2D'; S.btn.style.opacity = '.6'; }
            // On dit POURQUOI (avant : repli silencieux, impossible de savoir ce qui bloquait).
            // Le bouton 2D/3D reste actif : un nouvel appui retente le chargement.
            const why = describeErr(e);
            console.warn('[Match3D] étape « ' + S.step + ' » :', why);
            try { if (window.app && app.showNotification) app.showNotification('3D indisponible (' + S.step + ') : ' + why + '. Bouton 2D/3D pour réessayer.', 'warning'); } catch (e3) {}
        }
    }

    // ---- API publique ---------------------------------------------------
    function setEnabled(on, opts) {
        S.enabled = !!on;
        // le choix n'est mémorisé que s'il vient du joueur (bouton 2D/3D)
        if (opts && opts.user) { try { localStorage.setItem('AECM_3D', on ? '1' : '0'); localStorage.setItem('AECM_3D_USER', '1'); } catch (e) {} }
        if (on) { S.resTarget = S.resTarget || 1; S.guardT0 = 0; }
        if (S.veil) { S.veil.style.transition = 'none'; S.veil.style.opacity = '0'; }
        if (S.rainEl) S.rainEl.style.display = on && S.theme && S.theme.rain ? '' : 'none';
        if (on && !S.ready && !S.failed) { showLayers(false); if (S.booting) loaderShow(); boot(); }
        else showLayers(on && S.ready);
        if (!on) loaderHide();                               // retour en 2D pendant le chargement
        if (!on) stopLoop(); else if (S.wantRun) start();
    }

    // Reconstruction complète après une perte du contexte WebGL (deux essais par match au plus :
    // au-delà, l'appareil n'a pas la mémoire, la 2D reste et le bouton 2D/3D permet de réessayer).
    // un match est en train de se jouer (le chrono tourne)
    function matchLive() {
        try { const a = window.app; return !!(a && a.liveMatch && !a._matchOver && a.liveMatch.minute > 0); } catch (e) { return false; }
    }

    function rebuild3D() {
        if (!S.canvas) return;
        S.rebuildNext = false;
        S.glTries = (S.glTries || 0) + 1;
        const want = S.enabled, old = S.canvas, oldBtn = S.btn;
        freeEngine(S.engine); S.engine = null;
        try { old.remove(); } catch (e) {}
        try { oldBtn && oldBtn.remove(); } catch (e) {}
        S.glLost = false;
        attach();
        if (S.glTries > 2) { setEnabled(false, { temp: true }); return; }
        if (want) setEnabled(true);
    }

    function attach() {
        stopShots();
        const container = document.getElementById('pitch-container');
        if (!container) return;
        if (S.canvas && !S.canvas.isConnected) {             // l'écran de match a été reconstruit
            freeEngine(S.engine);
            if (S.veil) { try { S.veil.remove(); } catch (e) {} S.veil = null; }
            if (S.rainEl) { try { S.rainEl.remove(); } catch (e) {} S.rainEl = null; }
            S.decorObjs = []; S.decorKey = null; S.sh = null;
            Object.assign(S, { engine: null, scene: null, camera: null, ready: false, booting: false, running: false,
                containers: {}, glbBytes: {}, clips: new ClipBook(), libs: {}, players: { H: [], A: [] }, ref: null, bench: null, fx: null, matCache: new Map(), lastEvId: 0, decor: {} });
            S.canvas = null; S.btn = null;
        }
        if (!S.canvas) {
            const cv = document.createElement('canvas');
            cv.id = 'match3d-canvas';
            cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;z-index:10;display:none;outline:none;touch-action:manipulation';
            cv.addEventListener('click', () => {                // tap : vue suivie <-> vue d'ensemble (ou passe le ralenti)
                if (S.rp && S.rp.go && !S.rp.ending) { endReplay(); return; }
                S.camMode = S.camMode === 'follow' ? 'wide' : 'follow';
            });
            // Contexte WebGL perdu (Android à court de mémoire graphique) : avant, le canevas restait
            // noir jusqu'à la fin du match. On montre la vue 2D tout de suite (le match continue),
            // et on revient en 3D dès que le système rend le contexte (Babylon recharge les textures).
            // Babylon ne sait pas reconstruire toute la scène sur un contexte restauré (écran noir
            // mesuré) : on repart d'un canevas et d'un moteur neufs, comme un nouvel appui sur 3D.
            cv.addEventListener('webglcontextlost', e => {
                e.preventDefault();                              // autorise la restauration
                if (S.canvas !== cv) return;
                S.glLost = true;
                console.warn('[Match3D] contexte WebGL perdu : vue 2D en attendant');
                showLayers(false);
                // 1.0.53 : plus de reconstruction en plein match. Recharger toute la 3D (modèles,
                // animations) sur un téléphone qui vient de manquer de mémoire faisait planter le jeu.
                // Le match finit en 2D ; la 3D est reconstruite au match suivant (voir setTeams).
                if (matchLive()) { S.rebuildNext = true; return; }
                // pas de restauration annoncée (Android à court de mémoire) : on retente quand même
                setTimeout(() => { if (S.canvas === cv && S.glLost) { if (matchLive()) S.rebuildNext = true; else rebuild3D(); } }, 4000);
            }, false);
            cv.addEventListener('webglcontextrestored', () => { if (S.canvas !== cv) return; if (matchLive()) { S.rebuildNext = true; return; } setTimeout(rebuild3D, 300); }, false);
            container.insertBefore(cv, container.firstChild);
            S.canvas = cv;
        }
        // Le bouton 2D/3D peut manquer si le canevas a été créé ailleurs (cinématique, aperçu du stade).
        if (!S.btn || !S.btn.isConnected) {
            const btn = document.createElement('button');
            btn.type = 'button'; btn.id = 'pitch-3d-btn';
            btn.className = 'absolute top-2 start-2 z-40 bg-black/50 hover:bg-black/70 text-white text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded-md backdrop-blur-sm transition-colors';
            btn.title = 'Vue 3D / 2D';
            btn.onclick = () => {
                // 3D coupée par le téléphone pendant le match : le joueur choisit de la relancer tout de suite
                if (S.glLost || S.rebuildNext) { S.glTries = 0; rebuild3D(); return; }
                if (S.failed) {                                  // échec précédent : on retente le chargement
                    Object.assign(S, { failed: false, booting: false, ready: false, containers: {}, glbBytes: {}, clips: new ClipBook(), libs: {}, players: { H: [], A: [] }, ref: null, bench: null, fx: null, matCache: new Map() });
                    setEnabled(true, { user: true }); return;
                }
                setEnabled(!S.enabled, { user: true });
            };
            container.appendChild(btn);
            S.btn = btn;
        }
        S.container = container;
        S.enabled = prefOn();
        S.btn.textContent = S.enabled && S.ready ? '3D' : '2D';
        if (S.enabled) { if (!S.ready && !S.failed) boot(); else showLayers(S.ready); }
        else showLayers(false);
    }

    function setTeams(home, away) {
        // 3D perdue au match précédent : reconstruite maintenant, avant le coup d'envoi
        if (S.rebuildNext && S.canvas) { S.glTries = 0; rebuild3D(); }
        S.teams.home = home; S.teams.away = away;
        S.party = null; S.cel = null;
        loaderFill();
        S.lastEvId = (typeof MATCHSIM !== 'undefined' && MATCHSIM.evSeq) || 0;
        S.bsx = null;                      // lissage du ballon repart de la position réelle
        ['H', 'A'].forEach(k => (S.players[k] || []).forEach(P => { P.smx = null; P.moving = false; }));
        if (S.ready) {
            // décor du match (stade du club qui reçoit, météo) : reconstruit seulement s'il change
            const key = JSON.stringify([S.condInfo && S.condInfo.weather, S.condInfo && S.condInfo.pitch, S.condInfo && S.condInfo.capacity, S.condInfo && S.condInfo.name, home, away, (S.condInfo && S.condInfo.design) || '']);
            if (key !== S.decorKey) { try { rebuildDecor(); } catch (e) { console.warn('[3D] décor', e); } }
            const old = Array.from(S.matCache.values());
            S.matCache.clear();
            S.players.H.concat(S.players.A).forEach(P => { P.init = false; P.once = null; P.enter = null; });
            resetBench();
            schedule(1800, () => { try { fxSmoke('H', 3); fxSmoke('A', 2); } catch (e) {} });
            applyKits().then(() => old.forEach(pr => pr.then(e => { try { e.tex.dispose(); e.mat.dispose(); } catch (x) {} }).catch(() => {})));
        }
    }

    function start() {
        S.wantRun = true;
        if (!S.ready || !S.enabled || S.running) return;
        S.running = true; S.lastT = 0; S.guardT0 = 0;
        S.engine.runRenderLoop(frame);
    }

    function stopLoop() {
        if (S.engine && S.running) S.engine.stopRenderLoop(frame);
        S.running = false;
    }

    function pause() { S.wantRun = false; stopLoop(); }

    // Conditions du match : { weather: 'night'|'clear'|..., pitch: 'perfect'|..., capacity, name, fill, cond }.
    // À appeler AVANT setTeams (qui reconstruit le décor si besoin).
    function setConditions(info) { S.condInfo = info || null; loaderFill(); }

    // Essai depuis la console : Match3D.preview({ weather: 'night', capacity: 5000, name: 'Stade Omnisports — X' })
    function preview(over) { S.condInfo = Object.assign({}, S.condInfo || {}, over || {}); S.decorKey = null; if (S.ready) rebuildDecor(); }

    // =====================================================================
    // APERÇU DU STADE (Campus) — une vraie scène 3D du stade du club, construite
    // avec EXACTEMENT les mêmes fonctions que le décor du match (tribunes, toit,
    // piste, projecteurs, sièges aux couleurs du club). Scène et moteur séparés :
    // l'état du match (S) est prêté le temps de la construction, puis rendu.
    // =====================================================================
    const PV = { engine: null, canvas: null, ro: null, info: null };
    function stopStadiumPreview() {
        try { PV.ro && PV.ro.disconnect(); } catch (e) {}
        freeEngine(PV.engine);
        try { PV.canvas && PV.canvas.remove(); } catch (e) {}
        PV.engine = PV.canvas = PV.ro = PV.view = null;
    }
    // section à visiter : entree, tribune, virage, but, banc, rond ; rien = vue d'ensemble
    function stadiumView(k) { if (PV.view) PV.view(k); }
    async function stadiumPreview(container, info) {
        stopStadiumPreview();
        if (!container || !webglOK()) return false;
        try {
            await ensureBabylon();
        } catch (e) { return false; }
        if (!container.isConnected) return false;
        const B = window.BABYLON_AECM;
        const canvas = document.createElement('canvas');
        canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;outline:none;touch-action:none';
        container.appendChild(canvas);
        const lowEnd = detectLowEnd();
        const engine = new B.Engine(canvas, !lowEnd, { alpha: false, preserveDrawingBuffer: false, stencil: false }, false);
        const dpr = window.devicePixelRatio || 1;
        engine.setHardwareScalingLevel(1 / Math.max(1, lowEnd ? Math.min(dpr, 1.25) : Math.min(dpr, 2)));
        const scene = new B.Scene(engine);
        scene.skipPointerMovePicking = true;
        const cam = new B.FreeCamera('pvCam', new B.Vector3(0, 80, -160), scene);
        cam.fov = 0.78; cam.minZ = 1; cam.maxZ = 1200;
        const hemi = new B.HemisphericLight('pvHemi', new B.Vector3(0.2, 1, -0.3), scene);
        const sun = new B.DirectionalLight('pvSun', new B.Vector3(-0.4, -1, 0.5), scene);

        // On prête l'état du décor à cette scène le temps de la construction.
        const keep = {}; ['B', 'scene', 'engine', 'decorObjs', 'decor', 'theme', 'spec', 'lights', 'teams', 'condInfo', 'hemi', 'sun', 'lowEnd', 'tifo', 'tifoSpec'].forEach(k => keep[k] = S[k]);
        const keepHalo = haloMatCache;
        try {
            S.B = B; S.scene = scene; S.engine = engine; S.decorObjs = []; S.decor = {}; S.lights = [];
            S.teams = { home: info.club, away: info.club }; S.lowEnd = lowEnd;
            S.condInfo = { design: info.design || '', fixed: !!info.fixed, weather: info.weather || 'clear', capacity: info.capacity, name: info.name, fill: info.fill || 0.85 };
            S.theme = THEMES[dressTheme(S.condInfo.weather)] || THEMES.clear; S.spec = stadiumSpec(S.condInfo);
            haloMatCache = null;
            buildSky(); paintPitch(S.spec, info.cond || null); buildStadium();
            // le tifo des ultras, déployé dans la tribune principale (aperçu du Campus)
            S.tifo = null; S.tifoSpec = info.tifo || null;
            if (info.tifo) { try { buildTifo(); if (S.tifo) S.tifo.mesh.setEnabled(true); } catch (e) {} }
            try { buildSurroundings(); } catch (e) { console.warn('[Stade 3D] abords', e); }
            try { buildGoals(); } catch (e) {}
            // ambiance (sans la pluie DOM ni les joueurs du match)
            const th = S.theme;
            scene.clearColor = new B.Color4(th.clear[0], th.clear[1], th.clear[2], 1);
            hemi.intensity = th.hemi; hemi.diffuse = new B.Color3(...th.hemiCol); hemi.groundColor = new B.Color3(...th.ground);
            sun.intensity = th.sun; sun.direction = new B.Vector3(...th.sunDir).normalize();
            if (th.fog) { scene.fogMode = 2; scene.fogDensity = th.fog.d * 0.6; scene.fogColor = hex3(th.fog.col); }
            const ip = scene.imageProcessingConfiguration;
            if (ip) { ip.contrast = th.contrast; ip.exposure = th.exposure; ip.toneMappingEnabled = !lowEnd; ip.toneMappingType = 1; ip.vignetteEnabled = true; ip.vignetteWeight = 1.2; ip.vignetteColor = new B.Color4(0, 0, 0, 0); }
        } catch (e) {
            console.warn('[Stade 3D]', e);
        } finally {
            Object.keys(keep).forEach(k => S[k] = keep[k]);
            haloMatCache = keepHalo;
        }

        // Caméra : tour lent en vue aérienne ; on fait tourner au doigt, on zoome à deux doigts / molette.
        const sp = stadiumSpec(info);
        let ang = -Math.PI / 2 + 0.5, elev = 0.5, dist = (sp.track ? 150 : 118) + sp.depMax * 2;
        const dMin = dist * 0.55, dMax = dist * 1.3;
        let drag = null, last = performance.now(), idleUntil = 0;
        const pts = new Map(); let pinch0 = 0;
        canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); pts.set(e.pointerId, e); drag = { x: e.clientX, y: e.clientY }; idleUntil = performance.now() + 4000; });
        canvas.addEventListener('pointermove', e => {
            if (!pts.has(e.pointerId)) return;
            pts.set(e.pointerId, e);
            if (pts.size === 2) {
                const [a, b] = [...pts.values()], d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
                if (pinch0) dist = clamp(dist * pinch0 / d, dMin, dMax);
                pinch0 = d; return;
            }
            if (!drag) return;
            if (spot) { yaw -= (e.clientX - drag.x) * 0.005; pit = clamp(pit + (e.clientY - drag.y) * 0.004, -0.7, 0.8); }
            else { ang -= (e.clientX - drag.x) * 0.008; elev = clamp(elev + (e.clientY - drag.y) * 0.004, 0.18, 1.2); }
            drag = { x: e.clientX, y: e.clientY }; idleUntil = performance.now() + 4000;
        });
        const up = e => { pts.delete(e.pointerId); pinch0 = 0; if (!pts.size) drag = null; };
        canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
        canvas.addEventListener('wheel', e => { e.preventDefault(); dist = clamp(dist * (e.deltaY > 0 ? 1.08 : 0.93), dMin, dMax); idleUntil = performance.now() + 4000; }, { passive: false });
        // visite : des places fixes d'où l'on regarde autour de soi au doigt (PV.view, voir stadiumView)
        const HX = PITCH_W / 2, HZ = PITCH_H / 2, bx = sp.track ? TRK.half + TRK.r0 + TRK.w + 3 : HX + 7, bz = sp.track ? TRK.r0 + TRK.w + 2.6 : HZ + 6.5;
        const seat = (s, f) => s.h0 + (s.h1 - s.h0) * f + 1.7, endS = sp.st.west || sp.st.east, es = sp.st.west ? -1 : 1;
        const gateTop = (sp.st.near.up ? sp.st.near.up[1] : sp.st.near.h1) * 0.8;
        const SPOT = {
            entree: { p: [-17, 2.6, -(bz + sp.depMax + 25 + Math.max(0, gateTop - 10) * 0.8)], l: [3, Math.max(5.5, gateTop * 0.48), -(bz + (sp.st.near.up ? sp.st.near.dep + sp.st.near.up[2] : sp.st.near.dep))] },
            tribune: { p: [4, seat(sp.st.far, 0.8), bz + sp.st.far.dep * 0.8], l: [0, 0, -8] },
            virage: endS ? { p: [es * (bx + endS.dep * 0.5), seat(endS, 0.5), 4], l: [0, 0, 0] } : { p: [-18, seat(sp.st.near, 0.6), -(bz + sp.st.near.dep * 0.6)], l: [0, 0, 6] },
            but: { p: [HX + 4.6, 1.9, 5.5], l: [0, 2.5, 0] },
            banc: { p: [2.5, 1.7, HZ + 2.4], l: [-14, 2, -10] },
            rond: { p: [0, 1.7, 0], l: [0, 6, bz], turn: 0.1 }
        };
        let spot = null, yaw = 0, pit = 0, pan = 0;
        const eye = new B.Vector3(), look = new B.Vector3();
        PV.view = k => {
            spot = SPOT[k] || null; pan = 0; idleUntil = 0;
            if (spot) { const d = spot.l.map((v, i) => v - spot.p[i]); yaw = Math.atan2(d[0], d[2]); pit = Math.atan2(d[1], Math.hypot(d[0], d[2])); }
            cam.fov = spot ? 0.95 : 0.78; cam.minZ = spot ? 0.3 : 1;
        };
        const tgt = new B.Vector3(0, 4, 0);
        engine.runRenderLoop(() => {
            const t = performance.now(), dt = Math.min(0.05, (t - last) / 1000); last = t;
            if (spot) {
                if (!drag && t > idleUntil) { pan += dt; yaw += spot.turn ? dt * spot.turn : Math.cos(pan * 0.35) * dt * 0.05; }
                eye.set(spot.p[0], spot.p[1], spot.p[2]); cam.position.copyFrom(eye);
                look.set(eye.x + Math.sin(yaw) * Math.cos(pit), eye.y + Math.sin(pit), eye.z + Math.cos(yaw) * Math.cos(pit)); cam.setTarget(look);
            } else {
                if (!drag && t > idleUntil) ang += dt * 0.12;
                cam.position.set(Math.cos(ang) * Math.cos(elev) * dist, Math.sin(elev) * dist, Math.sin(ang) * Math.cos(elev) * dist);
                cam.setTarget(tgt);
            }
            if (canvas.clientWidth && canvas.clientHeight) scene.render();
        });
        if (window.ResizeObserver) { PV.ro = new ResizeObserver(() => engine.resize()); PV.ro.observe(container); }
        PV.engine = engine; PV.canvas = canvas; PV.info = info;
        return true;
    }


    // =====================================================================
    // CINÉMATIQUE DE LANCEMENT — façon générique des anciens PES : un VRAI match
    // joué par le moteur (non jouable), filmé comme une retransmission de prestige.
    //   1. les projecteurs s'allument, drone qui plonge dans le stade du club ;
    //   2. les équipes sortent du tunnel en deux files ;
    //   3. l'entraîneur, au bord du terrain, donne ses consignes (celles de VOS tactiques) ;
    //   4. coup d'envoi, attaque, frappe au ralenti filmée derrière le but, filet, célébration ;
    //   5. grue qui s'élève, logo.
    // Moteur et scène séparés ; l'état du match (S) et le moteur de simulation (MATCHSIM)
    // sont prêtés pendant la séquence puis rendus intacts.
    // info : { home, away, stadium, capacity, sim: {...}, coach: [phrases], onCue(name, data) }
    // =====================================================================
    const IN = { engine: null, skip: null };
    // « Passer » pendant le chargement de la scène ne faisait rien : la demande est gardée jusqu'à ce que la scène sache s'arrêter
    function introSkip() {
        if (IN.skip) return IN.skip();
        if (IN.wait) return;
        const ov = document.getElementById('sm-intro'), t0 = Date.now();
        if (!ov) return;
        IN.wait = setInterval(() => {
            const gone = !ov.isConnected || Date.now() - t0 > 30000;
            if (!gone && !IN.skip) return;
            clearInterval(IN.wait); IN.wait = null;
            if (!gone) IN.skip();
        }, 80);
    }
    // Débogage : fait avancer la cinématique de ms millisecondes, image par image (30 i/s).
    function introStep(ms) {
        if (!IN.loop) return false;
        if (IN.fakeNow == null) IN.fakeNow = performance.now();
        for (let t = 0; t < ms && IN.loop; t += 33) { IN.fakeNow += 33; try { IN.loop(); } catch (e) { console.warn(e); return false; } }
        return true;
    }

    async function intro(container, info) {
        info = info || {};
        if (!container || !webglOK() || IN.engine) return false;
        const simOK = typeof MATCHSIM !== 'undefined' && !MATCHSIM.active && info.sim;
        try { await ensureBabylon(); } catch (e) { return false; }
        if (!container.isConnected) return false;
        const B = window.BABYLON_AECM;
        const lowEnd = detectLowEnd();
        const canvas = document.createElement('canvas');
        canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;outline:none;touch-action:none';
        container.appendChild(canvas);
        const engine = new B.Engine(canvas, !lowEnd, { alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false, stencil: false }, false);
        const dpr = window.devicePixelRatio || 1;
        engine.setHardwareScalingLevel(1 / Math.max(1, lowEnd ? Math.min(dpr, 1.25) : Math.min(dpr, 2)));
        IN.engine = engine;
        const scene = new B.Scene(engine);
        scene.skipPointerMovePicking = true;
        const cam = new B.FreeCamera('inCam', new B.Vector3(-24, 1.4, -10), scene);
        cam.fov = 0.72; cam.minZ = 0.3; cam.maxZ = 1400;
        const hemi = new B.HemisphericLight('inHemi', new B.Vector3(0.2, 1, -0.3), scene);
        const sun = new B.DirectionalLight('inSun', new B.Vector3(-0.4, -1, 0.5), scene);

        // --- horloge virtuelle (ralentis) : partagée par le rendu ET le moteur de simulation ---
        let vt = performance.now(), scale = 1;
        const vclock = () => vt;

        // --- prêt de l'état du match et du moteur de simulation ---
        const saved = {}; Object.keys(S).forEach(k => { saved[k] = S[k]; });
        const keepHalo = haloMatCache;
        const simKeep = simOK ? { now: MATCHSIM.now, onCut: MATCHSIM.onCut, cond: MATCHSIM.cond, TICK: MATCHSIM.TICK } : null;
        Object.assign(S, {
            B, engine, scene, camera: cam, hemi, sun, container: null, canvas, rainEl: null, veil: null, sh: null,
            containers: {}, glbBytes: {}, clips: new ClipBook(), libs: {}, players: { H: [], A: [] }, ref: null, bench: null, fx: null, mastHeads: [],
            matCache: new Map(), decorObjs: [], decor: {}, lights: [], timers: [], ready: false, enabled: true,
            teams: { home: info.home || null, away: info.away || null }, lowEnd, quality: 'far',
            condInfo: { weather: 'night', capacity: info.capacity || 12000, name: info.stadium || '', fill: 0.97 },
            nowFn: vclock, camMode: 'follow', camX: 0, camZ: 0, lastEvId: 0, lastT: 0, numbers: null
        });
        haloMatCache = null;
        let ro = null, simOn = false;
        const restore = () => {
            try { ro && ro.disconnect(); } catch (e) {}
            freeEngine(engine);
            try { canvas.remove(); } catch (e) {}
            if (simKeep) {
                try { if (simOn) MATCHSIM.stop(); } catch (e) {}
                MATCHSIM.now = simKeep.now; MATCHSIM.onCut = simKeep.onCut; MATCHSIM.cond = simKeep.cond; MATCHSIM.TICK = simKeep.TICK;
            }
            Object.keys(S).forEach(k => { if (!(k in saved)) delete S[k]; });
            Object.assign(S, saved);
            haloMatCache = keepHalo;
            IN.engine = null; IN.skip = null; IN.loop = null; IN.fakeNow = null;
        };

        const cue = (n, d) => { try { info.onCue && info.onCue(n, d); } catch (e) {} };
        const sfx = (n, ...a) => { try { if (typeof SFX !== 'undefined' && SFX[n]) SFX[n](...a); } catch (e) {} };
        let coach = null, extraLibs = null;
        try {
            try { buildFx(); } catch (e) {}                    // halo des projecteurs, fumigènes, feux d'artifice
            rebuildDecor();
            try { buildSurroundings(); } catch (e) {}
            try { buildGoals(); } catch (e) {}
            // vu du ciel, la nuit : toits et parvis éclairés par la ville, pas par le soleil
            const seen = new Set();
            scene.meshes.forEach(m => { const mt = m.material; if (!/^(roof\d|plaza)/.test(m.name) || !mt || seen.has(mt) || !mt.diffuseColor) return; seen.add(mt); mt.diffuseColor.scaleInPlace(0.4); });
            buildBall();
            S.ball.scaling.setAll(0.68); S.ballY0 = 0.102;    // taille réelle : ici la caméra est au ras des joueurs
            S.ball.position.set(0, 0.17, 0); S.ring.isVisible = false; S.ballShadow.position.set(0, 0.02, 0);
            const models = OUTFIELD_MODELS.concat(GK_MODELS, [REF_MODEL]);
            await Promise.all(models.map(async k => {
                S.containers[k] = await loadContainer(ROOT + 'personnages/' + (k === REF_MODEL ? 'far' : 'match') + '/' + k + '.glb', k);
            }));
            await loadLib('anim_football');
            // gardiens, gestes de l'entraîneur et célébrations : chargés pendant le début de la séquence
            extraLibs = Promise.all([loadLib('anim_goalkeeper'), loadLib('anim_celebration'), loadLib('anim_coach')]).catch(() => null);
            ['H', 'A'].forEach(side => {
                for (let i = 0; i < 11; i++) {
                    const P = makePlayer('in' + side + i, i === 0 ? GK_FOR[side] : OUTFIELD_MODELS[i % OUTFIELD_MODELS.length], i === 0);
                    S.players[side].push(P);
                }
            });
            S.ready = true;
            await applyKits();
            // l'entraîneur : le vrai modèle en costume (repli : gardien recoloré en sombre)
            try {
                S.containers['staff:coach_costume'] = await loadContainer(ROOT + 'staff/coach_costume.glb');
                coach = makePlayer('coach', 'staff:coach_costume', false);
            } catch (e) {
                coach = makePlayer('coach', GK_MODEL, false);
                try { const m = (await teamMaterial(GK_MODEL, '#111827')).mat; coach.meshes.forEach(x => { x.material = m; }); } catch (e2) {}
            }
            coach.holder.setEnabled(false);
            // l'arbitre
            if (simOK) {
                try { S.containers['staff:arbitre'] = await loadContainer(ROOT + 'staff/arbitre.glb'); S.ref = makePlayer('ref', 'staff:arbitre', false); }
                catch (e) { S.ref = makePlayer('ref', REF_MODEL, false); }
                S.ref.holder.setEnabled(false);
            }
            tunePlayerMats();
        } catch (e) {
            console.warn('[Intro 3D]', e);
            restore();
            return false;
        }
        if (!container.isConnected) { restore(); return false; }

        // --- projecteurs : éteints au départ, allumés un groupe après l'autre ---
        const th = S.theme;
        const halos = scene.meshes.filter(m => m.name.indexOf('halo') === 0);
        const groups = [[], [], [], []];
        halos.forEach(m => { groups[(m.position.x < 0 ? 0 : 2) + (m.position.z < 0 ? 0 : 1)].push(m); });
        const ORDER = [1, 3, 0, 2];
        halos.forEach(m => { m._k = m.visibility; m.visibility = 0; });
        const ip = scene.imageProcessingConfiguration;
        const EXPO = th.exposure, H0 = hemi.intensity, S0 = sun.intensity;

        // --- sortie du tunnel : deux files vers la caméra ---
        const HZt = PITCH_H / 2, HXt = PITCH_W / 2;
        const WALK_T0 = 1.5, WALK_SPD = 2.9, STOP_Z = 12, GAP = 1.55;
        ['H', 'A'].forEach((side, s) => S.players[side].forEach((P, k) => {
            P.lane = s ? 1.25 : -1.25; P.k = k;
            P.z0 = HZt + 4 + k * GAP; P.zStop = STOP_Z + k * GAP;
            P.x = P.lane; P.z = P.z0; P.yaw = Math.PI;
            P.holder.position.set(P.x, 0, P.z); P.holder.rotation.y = P.yaw;
            play(P, 'soccer_idle', true, 1, 0.01);
        }));
        const ease = u => u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u);
        const lerp = (a, b, u) => a + (b - a) * u;
        const V = (x, y, z) => new B.Vector3(x, y, z);
        const lead = () => S.players.H[0].z;
        const WALK_SHOTS = [
            [0.0, 1.9, u => V(lerp(-24, -20, u), lerp(1.4, 2.0, u), lerp(-10, -6, u)), u => V(lerp(-62, -40, ease(u)), lerp(17, 13, u), 48)],
            [1.9, 4.6, u => { const a = lerp(-2.25, -1.62, ease(u)); const r = lerp(170, 58, ease(u)); return V(Math.cos(a) * r * 0.55, lerp(150, 24, ease(u)), Math.sin(a) * r); },
                       u => V(0, lerp(0, 2, u), lerp(4, 22, u))],
            [4.6, 7.4, u => V(lerp(-5.5, -4.2, u), 1.7, lead() - lerp(3.5, 1.5, u)), u => V(lerp(-1.2, 0.6, u), 1.55, lead() + lerp(3, 7, u))]
        ];
        const CUT_T = 7.4;                 // fondu au noir : on passe au match

        // --- entraîneur au bord du terrain, devant son banc ---
        const CX = -11.5, CZ = HZt + 0.9;
        // cadrage sur le BASSIN du squelette : ses gestes d'indication déplacent tout le corps (mouvement inclus dans le clip)
        const coachAt = () => { const h = coach && coach.bones && (coach.bones.get('mixamorig:Hips') || [...coach.bones.values()].find(n => /hips/i.test(n.name))); if (!h) return { x: CX, z: CZ }; const p = h.getAbsolutePosition(); return { x: p.x, z: p.z }; };
        const cc = { x: CX, z: CZ };
        const coachCam = (u) => { const a = coachAt(); if (!cc.init) { cc.init = true; cc.x = a.x; cc.z = a.z; } cc.x += (a.x - cc.x) * 0.12; cc.z += (a.z - cc.z) * 0.12; cam.position.set(cc.x + lerp(2.6, 2.1, u), 1.58, cc.z - lerp(3.0, 2.5, u)); cam.setTarget(V(cc.x - 0.2, 1.38, cc.z)); };
        const coachLines = (info.coach && info.coach.length ? info.coach : ['Restez compacts !', 'On joue simple, on joue vite !']).slice(0, 3);

        // --- scénario du match (temps virtuel en ms depuis le coup d'envoi) ---
        let G0 = 0, nextTick = 0, step = 0, shotSeen = 0, goalAt = 0, slowUntil = 0, celebAt = 0;
        function startSim() {
            if (!simOK) return false;
            try {
                MATCHSIM.now = vclock; MATCHSIM.onCut = null; MATCHSIM.cond = null;
                MATCHSIM.TICK = 2600;
                MATCHSIM.init(info.sim);
                simOn = true;
                S.lastEvId = MATCHSIM.evSeq || 0;
                ['H', 'A'].forEach(k => S.players[k].forEach(P => { P.init = false; P.smx = null; P.once = null; P.moving = false; P.holder.rotation.x = 0; }));
                if (S.ref) S.ref.holder.setEnabled(true);
                MATCHSIM.director('center'); MATCHSIM.hold(MATCHSIM.TICK * 1.1);
                G0 = vt; nextTick = vt + MATCHSIM.TICK * 1.1;
                return true;
            } catch (e) { console.warn('[Intro 3D] simulation', e); simOn = false; return false; }
        }
        const order = (st, opts, dur) => {
            try { MATCHSIM.director(st, opts); const d = dur || MATCHSIM.TICK; if (!(MATCHSIM.holdUntil && MATCHSIM.holdUntil > MATCHSIM.now() + d)) MATCHSIM.hold(d); nextTick = vt + d; } catch (e) {}
        };
        // caméras du match
        const cs = { x: 0, y: 8, z: -20, tx: 0, ty: 1, tz: 0 };
        const glide = (dt, p, l, k) => {
            const a = 1 - Math.exp(-dt * (k || 4));
            cs.x += (p.x - cs.x) * a; cs.y += (p.y - cs.y) * a; cs.z += (p.z - cs.z) * a;
            cs.tx += (l.x - cs.tx) * a; cs.ty += (l.y - cs.ty) * a; cs.tz += (l.z - cs.tz) * a;
            cam.position.set(cs.x, cs.y, cs.z); cam.setTarget(V(cs.tx, cs.ty, cs.tz));
        };
        const snapCam = (p, l) => { cs.x = p.x; cs.y = p.y; cs.z = p.z; cs.tx = l.x; cs.ty = l.y; cs.tz = l.z; cam.position.copyFrom(p); cam.setTarget(l); };
        let camShot = '', camShotT = 0;
        const cutTo = (name) => { if (camShot !== name) { camShot = name; camShotT = vt; return true; } return false; };

        return new Promise(resolve => {
            let t0 = 0, done = false, last = 0, ci = 0, lit = 0, phase = 'walk', blackAt = 0, endAt = 0, coachLine = -1, libsReady = false, libsHooked = false;
            const finish = () => { if (done) return; done = true; cue('end'); setTimeout(() => { restore(); resolve(true); }, 650); };
            IN.skip = finish;
            const WALK_CUES = [[0.25, 'start'], [2.0, 'stadium'], [4.7, 'teams']];

            // l'entraîneur : gestes d'indication (gardien « qui dirige »), tourné vers le jeu
            const coachStep = (dt) => {
                if (!coach || !coach.holder.isEnabled()) return;
                const t = vt;
                if (!coach.once) {
                    const busy = (t / 1000) % 4.2;
                    const talk = has('co_talking'), point = has('co_pointing');
                    const clip = celebAt && t - celebAt < 3000 ? null
                        : busy < 2.6 ? (talk ? 'co_talking' : has('gk_directing') ? 'gk_directing' : 'offensive_idle')
                        : (point ? 'co_pointing' : has('gk_directing_2') ? 'gk_directing_2' : 'soccer_idle');
                    if (clip) play(coach, clip, true, 1, 0.3);
                }
                const bx = S.ball ? S.ball.position.x : 0, bz = S.ball ? S.ball.position.z : 0;
                // face à la caméra de trois quarts (tourné vers son équipe) pendant ses consignes, sinon vers le ballon
                const want = (camShot === 'coach' || camShot === 'coachjoy') ? Math.atan2(cam.position.x - CX, cam.position.z - CZ) - 0.55 : Math.atan2(bx - CX, bz - CZ);
                coach.yaw = (coach.yaw == null ? Math.PI : coach.yaw) + angDiff(coach.yaw == null ? Math.PI : coach.yaw, want) * Math.min(1, dt * 3);
                coach.holder.position.set(CX + Math.sin(t / 1700) * 0.25, 0, CZ); coach.holder.rotation.y = coach.yaw;
                stepFade(coach, dt);
            };

            // caméra pendant le match (appelée par frame() à la place de la caméra de retransmission)
            S.camHook = (dt, bx, bz, carrier) => {
                const G = vt - G0;
                if (goalAt && vt > goalAt + 3600 && celebAt === 0) { celebAt = vt; }
                if (endAt && vt >= endAt) {                                  // grue finale + logo
                    const u = clamp((vt - endAt) / 4200, 0, 1);
                    if (cutTo('crane')) snapCam(V(0, 2.2, -16), V(0, 1.6, 4));
                    cam.position.set(lerp(0, 2, u), lerp(2.2, 36, ease(u)), lerp(-16, -84, ease(u))); cam.setTarget(V(0, lerp(1.6, 3, u), lerp(4, 10, u)));
                    return;
                }
                if (celebAt && vt - celebAt < 2200) {                       // l'entraîneur exulte
                    if (cutTo('coachjoy')) { cue('coachjoy'); const c = has('co_happy_hand_gesture') ? 'co_happy_hand_gesture' : CELEBRATIONS.find(has) || (has('gk_directing_2') ? 'gk_directing_2' : null); if (coach && c) playOnce(coach, c, 1, { fade: 0.15, max: 2600 }); }
                    coachCam(0.5); return;
                }
                if (goalAt && vt >= goalAt) {                                // célébration : caméra serrée sur le buteur
                    const P = S.players.H[MATCHSIM.lastShooter != null ? MATCHSIM.lastShooter : 9] || carrier;
                    if (P) {
                        const ang = (vt - goalAt) / 2600;
                        const p = V(P.x + Math.cos(ang) * 4.2, 1.5, P.z - 3.6 + Math.sin(ang) * 1.2), l = V(P.x, 1.15, P.z);
                        if (cutTo('celeb')) snapCam(p, l); else glide(dt, p, l, 3);
                    }
                    return;
                }
                if (shotSeen) {                                              // frappe : derrière le but, au ralenti
                    const gx = HXt + 3.3;                          // juste derrière le filet, devant les panneaux
                    const p = V(gx, 1.85, clamp(bz * 0.4, -5, 5)), l = V(bx, 0.9, bz);
                    if (cutTo('goalcam')) snapCam(p, l); else glide(dt, p, l, 6);
                    return;
                }
                if (G < 2600) { coachCam(clamp(G / 2600, 0, 1)); cutTo('coach'); return; }          // consignes de l'entraîneur
                if (G < 6200) {                                              // plan large de retransmission
                    if (cutTo('tv')) { S.camX = bx; S.camZ = 0; S.camSnap = true; }
                    updateCamera(dt, bx, bz); return;
                }
                // travelling au ras de la pelouse, le long de la touche, à hauteur du porteur
                const tx = carrier ? carrier.x : bx, tz = carrier ? carrier.z : bz;
                const p = V(tx - 7.5, 1.35, tz - 8.5), l = V(tx + 2.5, 1.0, tz);
                if (cutTo('low')) snapCam(p, l); else glide(dt, p, l, 3.5);
            };

            const loopFn = () => {
                const nowT = IN.fakeNow != null ? IN.fakeNow : performance.now();       // débogage : temps simulé (introStep)
                if (!t0) { t0 = nowT; last = nowT; vt = nowT; }
                const rdt = Math.min(0.05, (nowT - last) / 1000); last = nowT;
                vt += rdt * 1000 * scale;
                scene.animationTimeScale = scale;
                const T = (nowT - t0) / 1000, dt = rdt * scale;

                if (phase === 'walk') {
                    while (ci < WALK_CUES.length && T >= WALK_CUES[ci][0]) { cue(WALK_CUES[ci][1]); ci++; }
                    const want = Math.min(4, Math.floor((T - 0.35) / 0.32) + 1);
                    while (lit < want && lit < 4) { groups[ORDER[lit]].forEach(m => { m.visibility = m._k * 1.6; m._flash = nowT; }); cue('light', lit); lit++; }
                    halos.forEach(m => { if (m._flash) { const e = (nowT - m._flash) / 300; if (e >= 1) { m.visibility = m._k; m._flash = 0; } else m.visibility = m._k * (1 + 0.6 * (1 - e)); } });
                    const on = Math.min(1, Math.max(0, (T - 0.3) / 1.4));
                    if (ip) ip.exposure = lerp(0.12, EXPO, ease(on));
                    hemi.intensity = lerp(H0 * 0.25, H0, on); sun.intensity = lerp(0, S0, on);
                    ['H', 'A'].forEach(side => S.players[side].forEach(P => {
                        P.z = Math.max(P.zStop, P.z0 - WALK_SPD * Math.max(0, T - WALK_T0));
                        const walking = T >= WALK_T0 && P.z > P.zStop + 0.02;
                        if (walking) { P.x = P.lane + Math.sin((T + P.k) * 1.7) * 0.05; play(P, 'jog_forward', true, WALK_SPD / JOG_SPEED * 0.92, 0.25); }
                        else if (T >= WALK_T0) play(P, P.isGK && has('gk_idle') ? 'gk_idle' : 'soccer_idle', true, 1, 0.35);
                        P.holder.position.set(P.x, 0, P.z); P.holder.rotation.y = P.yaw;
                        stepFade(P, dt);
                    }));
                    let sh = WALK_SHOTS[WALK_SHOTS.length - 1];
                    for (const s of WALK_SHOTS) { if (T < s[1]) { sh = s; break; } }
                    const u = clamp((T - sh[0]) / (sh[1] - sh[0]), 0, 1), p = sh[2](u), l = sh[3](u);
                    const wob = 0.05 * Math.sin(T * 1.3) + 0.03 * Math.sin(T * 2.7);
                    cam.position.set(p.x + wob, p.y + wob * 0.6, p.z); cam.setTarget(l);
                    if (canvas.clientWidth && canvas.clientHeight) scene.render();
                    if (T >= CUT_T) { phase = 'black'; blackAt = nowT; cue('black'); }
                    return;
                }

                if (phase === 'black') {
                    // sous le noir : placement des équipes pour le coup d'envoi, entraîneur au bord du terrain
                    if (nowT - blackAt < 380) { if (canvas.clientWidth) scene.render(); return; }
                    if (extraLibs && !libsReady) { if (!libsHooked) { libsHooked = true; extraLibs.then(() => { libsReady = true; }); } if (nowT - blackAt < 4000) return; }
                    if (coach) { coach.holder.setEnabled(true); coach.yaw = Math.PI; }
                    if (!startSim()) { phase = 'end'; endAt = vt; cue('logo'); return; }
                    sfx('whistle');
                    phase = 'match'; cue('match');
                    coachLine = -1;
                    return;
                }

                if (phase === 'match' || phase === 'end') {
                    const G = vt - G0;
                    // consignes : une phrase après l'autre pendant le plan sur l'entraîneur
                    const li = Math.floor((G + 200) / 1300);
                    if (G < 2600 && li !== coachLine && li < coachLines.length) { coachLine = li; cue('coach', coachLines[li]); }
                    if (G >= 2600 && coachLine !== 99) { coachLine = 99; cue('coachoff'); }
                    // ordres au moteur, comme le ferait le match : engagement, attaque, frappe
                    if (step === 0 && G > 1400) { step = 1; order('home_attack'); }
                    else if (step === 1 && G > 1400 + MATCHSIM.TICK) { step = 2; order('home_attack'); }
                    else if (step === 2 && G > 1400 + MATCHSIM.TICK * 2.1) {
                        step = 3; order('home_shot', { shooterIdx: 9 });
                        try { MATCHSIM.setShotOutcome('goal'); } catch (e) {}
                        const eta = Math.max(0, MATCHSIM.shotEta());
                        goalAt = vt + Math.max(400, eta - 200);
                    }
                    if (simOn && vt >= nextTick && step < 4) { try { MATCHSIM.tick(); } catch (e) {} nextTick = vt + MATCHSIM.TICK; }
                    // frappe repérée : ralenti jusqu'au fond des filets
                    if (step === 3 && !shotSeen && (MATCHSIM.evq || []).some(e => e.type === 'shot' && e.id > (G0 ? 0 : 0) && e.t >= G0)) { shotSeen = vt; scale = 0.32; sfx('kick'); cue('slowmo'); }
                    if (step === 3 && goalAt && vt >= goalAt) {
                        step = 4; scale = 1;
                        try { MATCHSIM.note('goal', 'H', MATCHSIM.lastShooter != null ? MATCHSIM.lastShooter : 9); MATCHSIM.celebrate('H', MATCHSIM.lastShooter != null ? MATCHSIM.lastShooter : 9, 3800); } catch (e) {}
                        sfx('goal');
                        let scorer = ''; try { scorer = (MATCHSIM.team('H').names || [])[MATCHSIM.lastShooter != null ? MATCHSIM.lastShooter : 9] || ''; } catch (e) {}
                        cue('goal', scorer);
                    }
                    if (step === 4 && !endAt && celebAt && vt - celebAt > 2200) { endAt = vt; cue('logo'); }
                    if (endAt && vt - endAt > 3000 && ci < 99) { ci = 99; cue('tap'); }
                    if (endAt && vt - endAt > 8000) finish();
                    // le moteur de simulation continue après le but (retour au rond central)
                    if (step === 4 && vt >= nextTick) { try { MATCHSIM.tick(); } catch (e) {} nextTick = vt + MATCHSIM.TICK; }
                    coachStep(dt);
                    if (simOn) { try { frame(); } catch (e) { console.warn('[Intro 3D] image', e); } }
                    else { S.camHook(dt, 0, 0, null); if (canvas.clientWidth) scene.render(); }       // sans simulation : grue + logo seuls
                }
            };
            IN.loop = loopFn;
            engine.runRenderLoop(loopFn);
            if (window.ResizeObserver) { ro = new ResizeObserver(() => engine.resize()); ro.observe(container); }
        });
    }


    // =====================================================================
    // CINÉMATIQUE DU TROPHÉE — le club (ou la sélection) vient de remporter un titre :
    //   1. stade de nuit, projecteurs qui s'allument, drone qui plonge vers le podium ;
    //   2. le capitaine tient la coupe contre lui, ses coéquipiers applaudissent autour ;
    //   3. il la soulève au-dessus de sa tête : flash, confettis, feux d'artifice, le stade bondit ;
    //   4. l'entraîneur exulte ; 5. la grue s'élève, le titre s'affiche.
    // Même prêt de l'état S que la cinématique de lancement (rendu intact ensuite).
    // info : { home, stadium, capacity, onCue(name) }
    // =====================================================================
    // tour (révolution d'un profil [rayon, hauteur]) avec normales : le bundle n'a ni CreateLathe ni VertexData
    function latheMesh(name, prof, seg, mat) {
        const p = [], n = [], ix = [], uv = [], J = prof.length;
        for (let j = 0; j < J; j++) {
            const a = prof[Math.max(0, j - 1)], b = prof[Math.min(J - 1, j + 1)];
            let nr = b[1] - a[1], ny = -(b[0] - a[0]); const l = Math.hypot(nr, ny) || 1; nr /= l; ny /= l;
            for (let k = 0; k <= seg; k++) {
                const t = k / seg * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
                p.push(prof[j][0] * c, prof[j][1], prof[j][0] * s); n.push(nr * c, ny, nr * s); uv.push(k / seg, j / Math.max(1, J - 1));
            }
        }
        for (let j = 0; j < J - 1; j++) for (let k = 0; k < seg; k++) {
            const a = j * (seg + 1) + k, b = a + seg + 1;
            ix.push(a, b, a + 1, a + 1, b, b + 1);
        }
        const m = new S.B.Mesh(name, S.scene);
        m.setVerticesData('position', p, false); m.setVerticesData('normal', n, false); m.setVerticesData('uv', uv, false); m.setIndices(ix);
        m.material = mat; m.isPickable = false;
        return m;
    }
    // tube le long d'un chemin dans le plan (x, y) : les anses de la coupe
    function sweepMesh(name, path, r, seg, mat) {
        const p = [], n = [], ix = [], J = path.length;
        for (let j = 0; j < J; j++) {
            const a = path[Math.max(0, j - 1)], b = path[Math.min(J - 1, j + 1)];
            let tx = b[0] - a[0], ty = b[1] - a[1]; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
            const nx = -ty, ny = tx;                                       // normale dans le plan ; l'autre axe est z
            for (let k = 0; k <= seg; k++) {
                const t = k / seg * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
                const ox = nx * c, oy = ny * c, oz = s;
                p.push(path[j][0] + ox * r, path[j][1] + oy * r, oz * r); n.push(ox, oy, oz);
            }
        }
        for (let j = 0; j < J - 1; j++) for (let k = 0; k < seg; k++) {
            const a = j * (seg + 1) + k, b = a + seg + 1;
            ix.push(a, a + 1, b, a + 1, b + 1, b);
        }
        const m = new S.B.Mesh(name, S.scene);
        m.setVerticesData('position', p, false); m.setVerticesData('normal', n, false); m.setIndices(ix);
        m.material = mat; m.isPickable = false;
        return m;
    }
    // Les coupes : socle sombre, pied et coupe dorés. Une forme par trophée ; toutes celles à anses
    // gardent leurs anses au même endroit (≈ ±20 cm, 44 cm du bas) : le capitaine les saisit là.
    const BODY = [[0, 0.08], [0.062, 0.082], [0.058, 0.1], [0.032, 0.122], [0.022, 0.2], [0.034, 0.238], [0.021, 0.27], [0.042, 0.292],
        [0.09, 0.33], [0.118, 0.4], [0.13, 0.48], [0.124, 0.55], [0.138, 0.572], [0.121, 0.574], [0.11, 0.55], [0.104, 0.48], [0.088, 0.405], [0.03, 0.37], [0, 0.365]];
    const TROPHY_SHAPES = {
        league: { body: BODY, h: { cx: 0.118, rx: 0.085, cy: 0.445, ry: 0.095, r: 0.012 }, top: 'ring' },
        // Coupe nationale : couvercle et longues anses
        cup: { body: BODY, h: { cx: 0.122, rx: 0.075, cy: 0.445, ry: 0.13, r: 0.011 }, top: 'lid' },
        // Supercoupe : coupe basse et large
        supercup: { body: [[0, 0.08], [0.07, 0.082], [0.06, 0.1], [0.03, 0.12], [0.026, 0.25], [0.05, 0.28], [0.12, 0.33], [0.16, 0.4], [0.17, 0.46], [0.178, 0.48],
            [0.16, 0.48], [0.15, 0.45], [0.13, 0.4], [0.03, 0.35], [0, 0.345]], h: { cx: 0.15, rx: 0.05, cy: 0.42, ry: 0.06, r: 0.011 }, top: null },
        // Coupe de la Confédération : panse ronde, grandes boucles
        conf: { body: [[0, 0.08], [0.06, 0.082], [0.05, 0.1], [0.028, 0.13], [0.024, 0.22], [0.05, 0.26], [0.1, 0.3], [0.135, 0.37], [0.14, 0.44], [0.12, 0.52], [0.09, 0.56],
            [0.1, 0.59], [0.085, 0.59], [0.075, 0.56], [0.03, 0.5], [0, 0.49]], h: { cx: 0.13, rx: 0.08, cy: 0.445, ry: 0.11, r: 0.013 }, top: 'ring' },
        // Ligue Elite Africaine : les « grandes oreilles »
        caf: { body: BODY, h: { cx: 0.11, rx: 0.12, cy: 0.445, ry: 0.15, r: 0.014 }, top: 'ring' },
        // CAN : coupe élancée, anses fines
        can: { body: [[0, 0.08], [0.058, 0.082], [0.05, 0.1], [0.026, 0.13], [0.02, 0.3], [0.04, 0.33], [0.085, 0.38], [0.105, 0.47], [0.11, 0.6], [0.12, 0.625], [0.1, 0.625], [0.095, 0.6],
            [0.09, 0.47], [0.03, 0.4], [0, 0.395]], h: { cx: 0.105, rx: 0.095, cy: 0.47, ry: 0.11, r: 0.009 }, top: null },
        // Coupe du monde : deux bandes sombres au socle, pied effilé, globe
        wc: { body: [[0, 0.1], [0.075, 0.1], [0.07, 0.13], [0.05, 0.2], [0.04, 0.3], [0.055, 0.36], [0.075, 0.4], [0, 0.4]], h: null, top: 'globe', grip: 'base' }
    };
    function buildTrophy(kind) {
        const B = S.B, sc = S.scene, sh = TROPHY_SHAPES[kind] || TROPHY_SHAPES.league;
        const gold = new B.StandardMaterial('trGold', sc);
        // sous le seuil du halo nocturne (bloom) : sinon la coupe devient une boule blanche
        gold.diffuseColor = B.Color3.FromHexString('#facc15').scale(0.58);
        gold.specularColor = B.Color3.FromHexString('#fde68a').scale(0.4); gold.specularPower = 70;
        gold.emissiveColor = B.Color3.FromHexString('#ca8a04').scale(0.26);
        gold.backFaceCulling = false;
        const dark = new B.StandardMaterial('trBase', sc);
        dark.diffuseColor = B.Color3.FromHexString('#111827'); dark.specularColor = new B.Color3(0.35, 0.35, 0.35); dark.specularPower = 32;
        dark.emissiveColor = B.Color3.FromHexString('#0a0e17');
        const root = new B.TransformNode('trophy', sc);
        const seg = S.lowEnd ? 18 : 28;
        if (sh.grip === 'base') {
            latheMesh('trSocle', [[0, 0], [0.17, 0], [0.17, 0.03], [0.15, 0.04], [0, 0.04]], 10, dark).parent = root;
            latheMesh('trBandes', [[0, 0.04], [0.14, 0.04], [0.135, 0.06], [0.12, 0.065], [0.115, 0.07], [0.1, 0.075], [0.095, 0.1], [0, 0.1]], seg, gold).parent = root;
            latheMesh('trBande', [[0.142, 0.05], [0.142, 0.056], [0.122, 0.067], [0.122, 0.061]], seg, dark).parent = root;
        } else latheMesh('trSocle', [[0, 0], [0.1, 0], [0.1, 0.07], [0.078, 0.082], [0, 0.082]], 8, dark).parent = root;
        latheMesh('trCoupe', sh.body, seg, gold).parent = root;
        if (sh.h) [-1, 1].forEach(sx => {
            const h = sh.h, path = [];
            for (let k = 0; k <= 12; k++) { const a = (80 - k * 160 / 12) * Math.PI / 180; path.push([sx * (h.cx + h.rx * Math.cos(a)), h.cy + h.ry * Math.sin(a)]); }
            sweepMesh('trAnse' + sx, path, h.r, 8, gold).parent = root;
        });
        if (sh.top === 'ring') latheMesh('trBague', [[0, 0.57], [0.03, 0.575], [0.026, 0.6], [0.012, 0.615], [0, 0.62]], 12, gold).parent = root;
        else if (sh.top === 'lid') latheMesh('trCouvercle', [[0, 0.57], [0.128, 0.578], [0.11, 0.6], [0.05, 0.63], [0.03, 0.68], [0.045, 0.7], [0.03, 0.73], [0, 0.74]], seg, gold).parent = root;
        else if (sh.top === 'globe') {
            const g = B.CreateSphere('trGlobe', { diameter: 0.22, segments: S.lowEnd ? 10 : 16 }, sc);
            g.material = gold; g.position.y = 0.5; g.parent = root; g.isPickable = false;
            // les bras qui portent le globe
            [0, 1, 2].forEach(k => { const a = k * Math.PI * 2 / 3, path = [];
                for (let j = 0; j <= 10; j++) { const u = j / 10; path.push([0.045 + Math.sin(u * Math.PI) * 0.05, 0.33 + u * 0.12]); }
                const m = sweepMesh('trBras' + k, path, 0.012, 6, gold); m.parent = root; m.rotation.y = a; });
        }
        root.metadata = { grip: sh.grip || 'handles' };
        return root;
    }

    async function trophy(container, info) {
        info = info || {};
        if (!container || !webglOK() || IN.engine) return false;
        try { await ensureBabylon(); } catch (e) { return false; }
        if (!container.isConnected) return false;
        const B = window.BABYLON_AECM;
        const lowEnd = detectLowEnd();
        const canvas = document.createElement('canvas');
        canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;outline:none;touch-action:none';
        container.appendChild(canvas);
        const engine = new B.Engine(canvas, !lowEnd, { alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false, stencil: false }, false);
        const dpr = window.devicePixelRatio || 1;
        engine.setHardwareScalingLevel(1 / Math.max(1, lowEnd ? Math.min(dpr, 1.25) : Math.min(dpr, 2)));
        IN.engine = engine;
        const scene = new B.Scene(engine);
        scene.skipPointerMovePicking = true;
        const cam = new B.FreeCamera('trCam', new B.Vector3(-60, 55, -90), scene);
        cam.fov = 0.72; cam.minZ = 0.2; cam.maxZ = 1400;
        const hemi = new B.HemisphericLight('trHemi', new B.Vector3(0.2, 1, -0.3), scene);
        const sun = new B.DirectionalLight('trSun', new B.Vector3(-0.4, -1, 0.5), scene);
        let vt = performance.now();
        const vclock = () => vt;

        const saved = {}; Object.keys(S).forEach(k => { saved[k] = S[k]; });
        const keepHalo = haloMatCache;
        Object.assign(S, {
            B, engine, scene, camera: cam, hemi, sun, container: null, canvas, rainEl: null, veil: null, sh: null,
            containers: {}, glbBytes: {}, clips: new ClipBook(), libs: {}, players: { H: [], A: [] }, ref: null, bench: null, fx: null, mastHeads: [],
            matCache: new Map(), decorObjs: [], decor: {}, lights: [], timers: [], ready: false, enabled: true,
            teams: { home: info.home || null, away: null }, lowEnd, quality: 'far',
            condInfo: { weather: 'night', capacity: info.capacity || 12000, name: info.stadium || '', fill: 1 },
            nowFn: vclock, camMode: 'follow', camX: 0, camZ: 0, lastEvId: 0, lastT: 0
        });
        haloMatCache = null;
        let ro = null;
        const restore = () => {
            try { ro && ro.disconnect(); } catch (e) {}
            freeEngine(engine);
            try { canvas.remove(); } catch (e) {}
            Object.keys(S).forEach(k => { if (!(k in saved)) delete S[k]; });
            Object.assign(S, saved);
            haloMatCache = keepHalo;
            IN.engine = null; IN.skip = null; IN.loop = null; IN.fakeNow = null;
        };
        const cue = (n, d) => { try { info.onCue && info.onCue(n, d); } catch (e) {} };
        const sfx = (n, ...a) => { try { if (typeof SFX !== 'undefined' && SFX[n]) SFX[n](...a); } catch (e) {} };

        const PODIUM_H = 0.42, CAP = 9;                     // hauteur du podium ; le capitaine (numéro 10 du onze)
        let coach = null, cup = null;
        try {
            try { buildFx(); } catch (e) {}
            rebuildDecor();
            try { buildSurroundings(); } catch (e) {}
            try { buildGoals(); } catch (e) {}
            const seen = new Set();
            scene.meshes.forEach(m => { const mt = m.material; if (!/^(roof\d|plaza)/.test(m.name) || !mt || seen.has(mt) || !mt.diffuseColor) return; seen.add(mt); mt.diffuseColor.scaleInPlace(0.4); });
            const models = OUTFIELD_MODELS.concat([GK_FOR.H]);
            await Promise.all(models.map(async k => { S.containers[k] = await loadContainer(ROOT + 'personnages/match/' + k + '.glb', k); }));
            await Promise.all([loadLib('anim_football'), loadLib('anim_celebration').catch(() => null), loadLib('anim_coach').catch(() => null)]);
            for (let i = 0; i < 11; i++) S.players.H.push(makePlayer('tr' + i, i === 0 ? GK_FOR.H : OUTFIELD_MODELS[i % OUTFIELD_MODELS.length], i === 0));
            S.ready = true;
            await applyKits();
            try { S.containers['staff:coach_costume'] = await loadContainer(ROOT + 'staff/coach_costume.glb'); coach = makePlayer('coach', 'staff:coach_costume', false); }
            catch (e) { coach = null; }
            tunePlayerMats();
            // podium : estrade sombre, liseré orange
            // toute l'équipe tient dessus (9 m × 3,6 m), une marche devant
            const pg = geo(); gBox(pg, 0, PODIUM_H / 2, 1.0, 9, PODIUM_H, 3.6); gBox(pg, 0, PODIUM_H / 4, -1.05, 4.2, PODIUM_H / 2, 0.5);
            toMesh('trPodium', pg, flatMat('trPodium', 0.122, 0.161, 0.216));
            const sg = geo(); gBox(sg, 0, PODIUM_H - 0.035, -0.802, 9.02, 0.05, 0.01); gBox(sg, 0, PODIUM_H / 2 - 0.03, -1.302, 4.22, 0.04, 0.01);
            toMesh('trLiseré', sg, flatMat('trOrange', 0.976, 0.451, 0.086));
            cup = buildTrophy(info.kind);
            // pas de reflets d'objectif : la caméra vise la coupe, ils la recouvraient d'une boule blanche
            if (S.fx) { (S.fx.flares || []).forEach(f => { try { f.dispose(); } catch (e) {} }); S.fx.flares = []; if (S.fx.pipe) S.fx.pipe.bloomWeight = 0.16; }
        } catch (e) {
            console.warn('[Trophée 3D]', e);
            restore();
            return false;
        }
        if (!container.isConnected) { restore(); return false; }

        // projecteurs éteints au départ, allumés par groupes
        const th = S.theme;
        const halos = scene.meshes.filter(m => m.name.indexOf('halo') === 0);
        const groups = [[], [], [], []];
        halos.forEach(m => { groups[(m.position.x < 0 ? 0 : 2) + (m.position.z < 0 ? 0 : 1)].push(m); });
        const ORDER = [1, 3, 0, 2];
        halos.forEach(m => { m._k = m.visibility; m.visibility = 0; });
        const ip = scene.imageProcessingConfiguration;
        const EXPO = th.exposure, H0 = hemi.intensity, S0 = sun.intensity;

        // le groupe : capitaine sur le podium, les autres en arc derrière lui, face à la caméra (−z)
        const team = S.players.H, capP = team[CAP];
        const others = team.filter(P => P !== capP);
        others.forEach((P, k) => {
            const row = k < 6 ? 0 : 1, n = row ? 4 : 6, j = row ? k - 6 : k;
            const a = (j - (n - 1) / 2) * (row ? 0.42 : 0.36);
            const r = row ? 3.0 : 1.9;
            P.x = Math.sin(a) * r * 1.25; P.z = 0.55 + Math.cos(a) * r * 0.55 + (row ? 0.4 : 0); P.y0 = PODIUM_H;   // tous sur l'estrade
            P.yaw = Math.PI + clamp(-P.x * 0.12, -0.5, 0.5);
            P.mood = k % 3;                                                    // 0 bras levés, 1 danse, 2 applaudit
            P.holder.position.set(P.x, P.y0, P.z); P.holder.rotation.y = P.yaw;
            play(P, has('co_acknowledging') ? 'co_acknowledging' : 'soccer_idle', true, 0.8 + Math.random() * 0.3, 0.01);
        });
        capP.x = 0; capP.z = 0; capP.yaw = Math.PI;
        capP.holder.position.set(0, PODIUM_H, 0); capP.holder.rotation.y = Math.PI;
        setPose(capP, 'stand');
        const capBase = capP.baseQ;
        const bone = n => capP.bones.get('mixamorig:' + n);
        const hands = [bone('LeftHand'), bone('RightHand')];
        // bras du capitaine : k = 0 coupe contre la poitrine, k = 1 brandie au-dessus de la tête.
        // Angles (épaule x y z, coude x y z) trouvés par recherche : chaque main tombe sur une anse
        // contre la poitrine, une main sur chaque anse (40 cm d'écart, 1,04 m du sol) ; brandie, les deux
        // mains sous le socle (23 cm d'écart, 1,80 m) : la coupe passe au-dessus de la tête, pas devant le visage.
        const ARMS = {
            Left: { hold: [24, 1, 50, 8, 17, -13], up: [91, 62, 80, 17, -9, -8] },
            Right: { hold: [10, -3, -41, 5, -8, 7], up: [-33, 44, -124, -4, 0, -3] }
        };
        const armQ = (side, k) => {
            const nm = side ? 'Right' : 'Left', A = ARMS[nm];
            const qa = capBase[nm + 'Arm'], qf = capBase[nm + 'ForeArm'];
            const arm = v => qa.multiply(qAx('x', v[0])).multiply(qAx('y', v[1])).multiply(qAx('z', v[2]));
            const fore = v => qf.multiply(qAx('x', v[3])).multiply(qAx('y', v[4])).multiply(qAx('z', v[5]));
            return [B.Quaternion.Slerp(arm(A.hold), arm(A.up), k), B.Quaternion.Slerp(fore(A.hold), fore(A.up), k)];
        };
        // position des mains APRÈS la pose de cette image (sinon la coupe a une image de retard)
        const handAt = (b) => { const a = []; let n = b; while (n) { a.unshift(n); n = n.parent; } a.forEach(x => x.computeWorldMatrix(true)); return b.getAbsolutePosition(); };
        const setArms = (k) => {
            [0, 1].forEach(side => {
                const nm = side ? 'Right' : 'Left', [qa, qf] = armQ(side, k);
                const A = bone(nm + 'Arm'), F = bone(nm + 'ForeArm');
                if (A) A.rotationQuaternion = qa; if (F) F.rotationQuaternion = qf;
            });
        };
        if (coach) { coach.x = -5.4; coach.z = 0.2; coach.yaw = Math.PI - 0.6; coach.holder.position.set(coach.x, 0, coach.z); coach.holder.rotation.y = coach.yaw; play(coach, has('co_standing_idle') ? 'co_standing_idle' : 'soccer_idle', true, 1, 0.01); }

        const ease = u => u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u);
        const lerp = (a, b, u) => a + (b - a) * u;
        const V = (x, y, z) => new B.Vector3(x, y, z);
        const HEAD = PODIUM_H + 1.62;
        const LIFT0 = 6.8, LIFT_D = 1.05, LIFTED = LIFT0 + LIFT_D;
        const coachHips = () => { const h = coach && (coach.bones.get('mixamorig:Hips')); if (!h) return { x: -5.4, z: 0.2 }; const p = h.getAbsolutePosition(); return { x: p.x, z: p.z }; };
        // les plans (temps réel, secondes)
        const SHOTS = [
            [0, 3.4, u => { const e = ease(u); return [V(lerp(-58, -7, e), lerp(52, 4.5, e), lerp(-86, -12, e)), V(0, lerp(0, 1.4, e), 0)]; }],
            [3.4, 6.6, u => [V(lerp(1.5, 0.9, u), PODIUM_H + 1.5, -lerp(3.3, 2.5, u)), V(0, PODIUM_H + 1.32, 0)]],
            [6.6, 8.2, u => [V(lerp(-0.9, -0.6, u), 0.55, -lerp(2.6, 2.3, u)), V(0, lerp(HEAD - 0.1, HEAD + 0.35, ease(u)), 0)]],
            [8.2, 11.6, u => { const a = lerp(-1.0, 0.95, ease(u)); return [V(Math.sin(a) * 4.4, lerp(0.9, 1.6, u), -Math.cos(a) * 4.4), V(0, HEAD + 0.15, 0)]; }],
            [11.6, 13.8, u => { const c = coachHips(); return [V(c.x + lerp(2.2, 1.8, u), 1.55, c.z - lerp(2.4, 2.0, u)), V(c.x - 0.1, 1.35, c.z)]; }],
            [13.8, 99, u => { const e = ease(Math.min(1, u * 5.5)); return [V(lerp(0.4, 6, e), lerp(2.2, 26, e), lerp(-8.5, -58, e)), V(0, lerp(1.7, 5, e), lerp(0, 6, e))]; }]
        ];
        const fireworks = (n) => {
            const cols = teamHex('H').concat(['#f97316', '#facc15']);
            for (let k = 0; k < n; k++) schedule(k * 360, () => {
                const col = cols[(Math.random() * cols.length) | 0];
                burst({ x: (Math.random() * 2 - 1) * 45, y: 38 + Math.random() * 14, z: 55 + Math.random() * 30, w: 0.2, d: 0.2, cap: 260, burst: 220, add: true,
                    c1: hexColor4(col, 1), c2: hexColor4('#ffffff', 1), dead: hexColor4(col, 0), s0: 0.5, s1: 1.1, l0: 1.1, l1: 1.9, dur: 0.2,
                    d1: new B.Vector3(-1, -1, -1), d2: new B.Vector3(1, 1, 1), p0: 9, p1: 15, g: new B.Vector3(0, -4, 0) });
            });
        };
        const confetti = () => {
            const [c0, c1] = teamHex('H');
            burst({ x: 0, y: 7.5, z: 0.5, w: 4, d: 3, cap: lowEnd ? 380 : 700, tex: 'square', burst: lowEnd ? 320 : 620,
                c1: hexColor4('#facc15', 1), c2: hexColor4(Math.random() < 0.5 ? c0 : c1, 1), dead: hexColor4('#f97316', 0.6),
                s0: 0.07, s1: 0.13, l0: 4, l1: 6.5, dur: 0.5, d1: new B.Vector3(-1, -0.2, -1), d2: new B.Vector3(1, 0.6, 1), p0: 0.6, p1: 2,
                g: new B.Vector3(0, -1.1, 0), spin: 7 });
        };

        return new Promise(resolve => {
            let t0 = 0, last = 0, done = false, lit = 0, lifted = false, coachJoy = false, ci = 0, fwNext = 0;
            const finish = () => { if (done) return; done = true; cue('end'); setTimeout(() => { restore(); resolve(true); }, 650); };
            IN.skip = finish;
            const CUES = [[0.25, 'start'], [1.6, 'stadium'], [3.4, 'hold'], [LIFT0, 'liftgo'], [11.6, 'coach'], [14.0, 'title'], [16.5, 'tap']];
            const loopFn = () => {
                const nowT = IN.fakeNow != null ? IN.fakeNow : performance.now();
                if (!t0) { t0 = nowT; last = nowT; vt = nowT; }
                const dt = Math.min(0.05, (nowT - last) / 1000); last = nowT;
                vt += dt * 1000;
                const T = (nowT - t0) / 1000, t = vt;
                while (ci < CUES.length && T >= CUES[ci][0]) { cue(CUES[ci][1]); ci++; }
                // lumière
                const want = Math.min(4, Math.floor((T - 0.3) / 0.3) + 1);
                while (lit < want && lit < 4) { groups[ORDER[lit]].forEach(m => { m.visibility = m._k * 1.6; m._flash = nowT; }); cue('light', lit); lit++; }
                halos.forEach(m => { if (m._flash) { const e = (nowT - m._flash) / 300; if (e >= 1) { m.visibility = m._k; m._flash = 0; } else m.visibility = m._k * (1 + 0.6 * (1 - e)); } });
                const on = clamp((T - 0.25) / 1.3, 0, 1);
                if (ip) ip.exposure = lerp(0.12, EXPO, ease(on));
                hemi.intensity = lerp(H0 * 0.25, H0, on); sun.intensity = lerp(0, S0, on);
                // minuteries (feux d'artifice) et décor (public, écran)
                for (let i = S.timers.length - 1; i >= 0; i--) if (t >= S.timers[i].at) { const fn = S.timers[i].fn; S.timers.splice(i, 1); try { fn(); } catch (e) {} }
                try { updateDecor(); } catch (e) {}

                // le capitaine soulève la coupe
                const k = ease(clamp((T - LIFT0) / LIFT_D, 0, 1));
                setArms(k);
                if (!lifted && T >= LIFT0 + LIFT_D * 0.8) {
                    lifted = true; cue('lift'); sfx('goal');
                    S.decor.cheer = now();
                    confetti(); try { fxGoal('H'); } catch (e) {}
                    fireworks(6); fwNext = T + 2.6;
                    others.forEach(P => {
                        const c = P.mood === 1 ? pickClip(CELEBRATIONS) : (has('co_happy_hand_gesture') ? 'co_happy_hand_gesture' : pickClip(CELEBRATIONS));
                        if (has(c)) play(P, c, true, 0.9 + Math.random() * 0.2, 0.25);
                    });
                }
                if (lifted && T > fwNext) { fwNext = T + 2.4 + Math.random(); fireworks(3); if (Math.random() < 0.5) confetti(); }
                // le capitaine sautille une fois la coupe levée ; les autres bondissent ou applaudissent
                capP.holder.position.y = PODIUM_H + (lifted ? Math.abs(Math.sin(T * 5.2)) * 0.07 : 0);
                others.forEach((P, j) => {
                    P.holder.position.y = P.y0;
                    stepFade(P, dt);
                });
                // la coupe est tenue par ses anses, puis par son socle une fois levée ; toujours droite
                if (hands[0] && hands[1]) {
                    const a = handAt(hands[0]).clone(), b = handAt(hands[1]).clone();
                    const byBase = cup.metadata && cup.metadata.grip === 'base';
                    cup.position.set((a.x + b.x) / 2, (a.y + b.y) / 2 - (byBase ? 0.03 : lerp(0.425, 0.04, k)), (a.z + b.z) / 2);
                    cup.rotation.y = Math.atan2(-(a.z - b.z), a.x - b.x);
                }
                // l'entraîneur
                if (coach) {
                    if (!coachJoy && T >= 11.4) {
                        coachJoy = true;
                        const c = ['co_happy_hand_gesture', 'co_being_cocky'].find(has) || CELEBRATIONS.find(has);
                        if (c) play(coach, c, true, 1, 0.25);
                    }
                    const want2 = T >= 11.6 && T < 13.8 ? Math.atan2(cam.position.x - coach.x, cam.position.z - coach.z) - 0.4 : Math.atan2(-coach.x, -coach.z);
                    coach.yaw += angDiff(coach.yaw, want2) * Math.min(1, dt * 3);
                    coach.holder.rotation.y = coach.yaw;
                    stepFade(coach, dt);
                }
                // caméra
                let sh = SHOTS[SHOTS.length - 1];
                for (const s of SHOTS) { if (T < s[1]) { sh = s; break; } }
                const u = clamp((T - sh[0]) / (sh[1] - sh[0]), 0, 1), [p, l] = sh[2](u);
                const wob = 0.04 * Math.sin(T * 1.3) + 0.025 * Math.sin(T * 2.9);
                cam.position.set(p.x + wob, p.y + wob * 0.6, p.z); cam.setTarget(l);
                if (canvas.clientWidth && canvas.clientHeight) scene.render();
                if (T > 26) finish();
            };
            IN.loop = loopFn;
            engine.runRenderLoop(loopFn);
            if (window.ResizeObserver) { ro = new ResizeObserver(() => engine.resize()); ro.observe(container); }
        });
    }


    // =====================================================================
    // TIFO DES ULTRAS — grands matchs à domicile : une mosaïque de cartons couvre la tribune
    // principale au coup d'envoi, puis revient à chaque but des locaux.
    // spec : { style: 'crest' | 'colors' | 'message' | 'stars', text, stars }
    // =====================================================================
    function setTifo(spec) {
        S.tifoSpec = spec || null;
        S.tifoUntil = spec ? now() + 40000 : 0;
        try { buildTifo(); } catch (e) { console.warn('[3D] tifo', e); }
    }
    function crestImage(name, cb) {
        try {
            if (typeof clubCrestSVG !== 'function' || !name) return cb(null);
            const im = new Image();
            im.onload = () => cb(im); im.onerror = () => cb(null);
            im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(clubCrestSVG(name));
        } catch (e) { cb(null); }
    }
    // dessin à basse définition puis agrandi sans lissage : on voit les cartons, comme un vrai tifo
    function drawTifo(tex, spec, crest, home) {
        const W = 1024, H = 400, w = 208, h = 82;
        const sm = document.createElement('canvas'); sm.width = w; sm.height = h;
        const c = sm.getContext('2d');
        let base = '#f97316', acc = '#ffffff';
        try { const k = clubKit(home, false); base = k.base || base; acc = k.accent || k.trim || acc; } catch (e) {}
        const club = String(home || '').toUpperCase();
        c.fillStyle = base; c.fillRect(0, 0, w, h);
        const crestAt = (x, y, s) => { if (crest) c.drawImage(crest, x - s / 2, y - s * 0.55, s, s * 1.1); };
        c.textAlign = 'center'; c.textBaseline = 'middle';
        if (spec.style === 'colors') {
            for (let i = 0; i < 13; i++) { c.fillStyle = i % 2 ? acc : base; c.fillRect(i * w / 13, 0, w / 13 + 1, h); }
            crestAt(w / 2, h / 2, 54);
        } else if (spec.style === 'message') {
            c.fillStyle = acc; c.font = '700 30px Teko, Impact, sans-serif';
            const txt = String(spec.text || club).toUpperCase().slice(0, 24);
            let fs = 34; c.font = '700 ' + fs + 'px Teko, Impact, sans-serif';
            while (c.measureText(txt).width > w - 64 && fs > 14) { fs -= 2; c.font = '700 ' + fs + 'px Teko, Impact, sans-serif'; }
            c.fillText(txt, w / 2, h / 2 + 2);
            crestAt(18, h / 2, 26); crestAt(w - 18, h / 2, 26);
        } else if (spec.style === 'stars') {
            const n = Math.max(1, Math.min(9, spec.stars || 1));
            c.fillStyle = '#facc15';
            for (let i = 0; i < n; i++) {
                const x = w / 2 + (i - (n - 1) / 2) * 20, y = 24, R = 8;
                c.beginPath();
                for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, r = k % 2 ? R * 0.45 : R; c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
                c.closePath(); c.fill();
            }
            c.fillStyle = acc; c.font = '700 26px Teko, Impact, sans-serif';
            c.fillText(club.slice(0, 20), w / 2, 58);
        } else {
            crestAt(w / 2, h / 2 - 4, 62);
            c.fillStyle = acc; c.font = '700 16px Teko, Impact, sans-serif'; c.fillText(club.slice(0, 26), w / 2, h - 9);
        }
        // quelques cartons mal tenus : le tifo vit
        const id = c.getImageData(0, 0, w, h), d = id.data;
        for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 26; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
        c.putImageData(id, 0, 0);
        const ctx = tex.getContext();
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(sm, 0, 0, W, H);
        tex.update(true);
    }
    function buildTifo() {
        if (S.tifo) { try { S.tifo.mesh.dispose(); S.tifo.tex.dispose(); S.tifo.mat.dispose(); } catch (e) {} S.tifo = null; }
        const spec = S.tifoSpec, sp = S.spec;
        if (!spec || !sp || !S.scene || !S.B) return;
        const HZ = PITCH_H / 2;
        const BZ = sp.track ? TRK.r0 + TRK.w + 2.5 : HZ + 6.5;
        const st = sp.st.far;
        const W = sp.tier === 'small' ? 40 : 56;
        const g = geo();
        const z0 = BZ + 0.7, z1 = BZ + st.dep - 0.8, y0 = st.h0 + 0.75, y1 = st.h1 + 0.35;
        gQuad(g, [W / 2, y0, z0], [-W / 2, y0, z0], [-W / 2, y1, z1], [W / 2, y1, z1], [1, 0], [0, 0], [0, 1], [1, 1]);   // lu depuis la pelouse
        const tex = new S.B.DynamicTexture('tifoTex', { width: 1024, height: 400 }, S.scene, true);
        const mat = texMat('tifoMat', tex, (S.theme && S.theme.crowdK) ? Math.min(1.1, S.theme.crowdK + 0.12) : 0.95);
        const mesh = toMesh('tifo', g, mat);
        mesh.setEnabled(false);
        S.tifo = { mesh, tex, mat };
        const home = S.teams.home;
        drawTifo(tex, spec, null, home);
        crestImage(home, im => { if (im && tex.getInternalTexture && tex.getInternalTexture()) { try { drawTifo(tex, spec, im, home); } catch (e) {} } });
    }

    // =====================================================================
    // SALLE DES TROPHÉES — le musée du club : chaque titre sur son socle éclairé, les maillots
    // retirés au mur, les statues des légendes. Glisser pour tourner ; ‹ › d'une vitrine à l'autre.
    // info : { club, items: [{ kind, title, season }], legends: [{ name, season, seasons, statue, shirt, jubile }], onFocus(i, n, item) }
    // =====================================================================
    const trR = (k) => recLabel(k);
    const tfR = (k, v) => { try { return typeof tf === 'function' ? tf(k, v) : k; } catch (e) { return k; } };
    // normales par face (les maillages faits main n'en ont pas) : sans elles, pas d'ombrage
    function faceNormals(m) {
        const p = m.getVerticesData('position'), ix = fullIndices(m), n = new Array(p.length).fill(0);
        for (let i = 0; i < ix.length; i += 3) {
            const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3;
            const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
            let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
            [a, b, c].forEach(k => { n[k] += nx; n[k + 1] += ny; n[k + 2] += nz; });
        }
        m.setVerticesData('normal', n, false);
        return m;
    }
    const ROOM = { go: null };
    function roomGo(d) { if (ROOM.go) ROOM.go(d); }
    async function trophyRoom(container, info) {
        info = info || {};
        if (!container || !webglOK() || IN.engine) return false;
        try { await ensureBabylon(); } catch (e) { return false; }
        if (!container.isConnected) return false;
        const B = window.BABYLON_AECM;
        const lowEnd = detectLowEnd();
        const canvas = document.createElement('canvas');
        canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;outline:none;touch-action:none';
        container.appendChild(canvas);
        const engine = new B.Engine(canvas, !lowEnd, { alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false, stencil: false }, false);
        const dpr = window.devicePixelRatio || 1;
        engine.setHardwareScalingLevel(1 / Math.max(1, lowEnd ? Math.min(dpr, 1.25) : Math.min(dpr, 2)));
        IN.engine = engine;
        const scene = new B.Scene(engine);
        scene.skipPointerMovePicking = true;
        scene.clearColor = B.Color4.FromHexString('#0a0e17ff');
        const cam = new B.FreeCamera('roomCam', new B.Vector3(0, 1.5, 0), scene);
        cam.fov = 0.78; cam.minZ = 0.1; cam.maxZ = 80;
        const hemi = new B.HemisphericLight('roomHemi', new B.Vector3(0, 1, 0), scene); hemi.intensity = 0.55;
        hemi.groundColor = B.Color3.FromHexString('#111827');
        const key = new B.DirectionalLight('roomKey', new B.Vector3(0.2, -1, 0.35), scene); key.intensity = 0.9;
        const saved = {}; Object.keys(S).forEach(k => { saved[k] = S[k]; });
        Object.assign(S, { B, engine, scene, camera: cam, canvas, containers: {}, glbBytes: {}, clips: new ClipBook(), libs: {}, players: { H: [], A: [] },
            matCache: new Map(), decorObjs: [], decor: {}, timers: [], lowEnd, ready: true, teams: { home: info.club || null, away: null }, nowFn: null, fx: null });
        let ro = null, done = false;
        const restore = () => {
            try { ro && ro.disconnect(); } catch (e) {}
            freeEngine(engine);
            try { canvas.remove(); } catch (e) {}
            Object.keys(S).forEach(k => { if (!(k in saved)) delete S[k]; });
            Object.assign(S, saved);
            IN.engine = null; IN.skip = null; IN.loop = null; IN.fakeNow = null; ROOM.go = null;
        };
        // vitrines : titres d'abord (du plus récent au plus ancien), puis les légendes
        const items = (info.items || []).slice();
        const legends = (info.legends || []).filter(l => l.statue || l.shirt);
        const exhibits = items.map(it => ({ type: 'trophy', it })).concat(legends.map(l => ({ type: l.statue ? 'statue' : 'shirt', it: l })));
        if (!exhibits.length) exhibits.push({ type: 'empty', it: {} });
        const N = exhibits.length, STEP = Math.min(0.46, Math.PI * 2 / Math.max(N, 6)), R = 5.2;
        const C3 = h => B.Color3.FromHexString(h);
        const mat = (name, hex, em, spec) => { const m = new B.StandardMaterial(name, scene); m.diffuseColor = C3(hex); m.emissiveColor = em ? C3(em) : new B.Color3(0, 0, 0); m.specularColor = new B.Color3(spec || 0.05, spec || 0.05, spec || 0.05); m.backFaceCulling = false; return m; };
        const plinthM = mat('plinth', '#1f2937', '#111827', 0.15), floorM = mat('floor', '#111827', '#0a0e17', 0.3), wallM = mat('wall', '#111827', '#0a0e17');
        const orangeM = flatMat('roomOrange', 0.976, 0.451, 0.086);
        const plate = (lines) => {
            const tx = new B.DynamicTexture('plate' + Math.random(), { width: 512, height: 160 }, scene, true);
            const c = tx.getContext();
            c.fillStyle = '#111827'; c.fillRect(0, 0, 512, 160);
            c.fillStyle = '#f97316'; c.fillRect(0, 0, 512, 8);
            c.textAlign = 'center'; c.textBaseline = 'middle';
            c.fillStyle = '#ffffff'; c.font = '600 54px Teko, Impact, sans-serif';
            const t0 = String(lines[0] || '').toUpperCase(); let fs = 54;
            while (c.measureText(t0).width > 488 && fs > 26) { fs -= 2; c.font = '600 ' + fs + 'px Teko, Impact, sans-serif'; }
            c.fillText(t0, 256, 66);
            c.fillStyle = '#cbd5e1'; c.font = '600 26px Inter, Arial, sans-serif'; c.fillText(String(lines[1] || ''), 256, 122);
            tx.update(true);
            return texMat('plateM' + Math.random(), tx, 1);
        };
        const quad = (name, w, h, m) => { const g = geo(); gQuad(g, [-w / 2, 0, 0], [w / 2, 0, 0], [w / 2, h, 0], [-w / 2, h, 0], [0, 0], [1, 0], [1, 1], [0, 1]); return toMesh(name, g, m, true); };
        // sol, mur circulaire, halo des spots
        const fl = geo(); for (let k = 0; k < 48; k++) { const a0 = k / 48 * Math.PI * 2, a1 = (k + 1) / 48 * Math.PI * 2, r = R + 3; gTri(fl, [0, 0, 0], [Math.sin(a1) * r, 0, Math.cos(a1) * r], [Math.sin(a0) * r, 0, Math.cos(a0) * r], Z2, Z2, Z2); }
        faceNormals(toMesh('roomFloor', fl, floorM));
        { let base = '#1f2937'; try { base = clubKit(info.club, false).base || base; } catch (e) {}
          const wt = textTex('roomWallT', 1024, 256, (c, w, h) => {
              c.fillStyle = '#111827'; c.fillRect(0, 0, w, h);
              const g = c.createLinearGradient(0, 0, 0, h * 0.62); g.addColorStop(0, '#0a0e17'); g.addColorStop(1, base); c.globalAlpha = 0.55; c.fillStyle = g; c.fillRect(0, 0, w, h * 0.62); c.globalAlpha = 1;
              for (let x = 0; x < w; x += 128) { c.fillStyle = 'rgba(255,255,255,0.05)'; c.fillRect(x + 60, 0, 8, h * 0.62); }
              c.fillStyle = '#6b3f22'; c.fillRect(0, h * 0.62, w, h * 0.38);
              for (let x = 0; x < w; x += 64) { c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(x, h * 0.62, 3, h * 0.38); c.fillStyle = 'rgba(168,122,42,0.25)'; c.fillRect(x + 8, h * 0.66, 48, h * 0.3); }
              c.fillStyle = '#f97316'; c.fillRect(0, h * 0.62 - 4, w, 4);
              for (let x = 64; x < w; x += 256) { c.fillStyle = '#0a0e17'; c.fillRect(x, h * 0.12, 120, 80); c.fillStyle = '#1f2937'; c.fillRect(x + 8, h * 0.12 + 8, 104, 64);
                  c.fillStyle = '#334155'; c.beginPath(); c.arc(x + 60, h * 0.12 + 36, 14, 0, Math.PI * 2); c.fill(); c.fillRect(x + 36, h * 0.12 + 52, 48, 20); }
          });
          wt.uScale = 6;
          latheMesh('roomWall', [[R + 2.6, 0], [R + 2.6, 4.2]], 48, texMat('roomWallM', wt, 0.85)); }
        latheMesh('roomCeil', [[R + 2.6, 4.2], [0, 4.2]], 48, wallM);
        for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2, rr = (R + 1.2); try { halo(Math.sin(a) * rr, 4.0, Math.cos(a) * rr, 0.6, 0.35); } catch (e) {} }
        const wallBand = latheMesh('roomBand', [[R + 2.55, 3.1], [R + 2.55, 3.16]], 48, orangeM);
        // une tache de lumière au sol devant chaque vitrine (disque dégradé, additif)
        const glowTex = new B.DynamicTexture('glow', { width: 128, height: 128 }, scene, true);
        { const c = glowTex.getContext(), gr = c.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(253,230,138,0.55)'); gr.addColorStop(1, 'rgba(253,230,138,0)'); c.clearRect(0, 0, 128, 128); c.fillStyle = gr; c.fillRect(0, 0, 128, 128); glowTex.hasAlpha = true; glowTex.update(true); }
        const glowM = new B.StandardMaterial('glowM', scene); glowM.diffuseTexture = glowTex; glowM.useAlphaFromDiffuseTexture = true; glowM.emissiveColor = new B.Color3(1, 1, 1); glowM.disableLighting = true; glowM.backFaceCulling = false; glowM.alphaMode = B.Engine.ALPHA_ADD;
        // statues : un vrai joueur, figé bras levés, en bronze
        let statueReady = null;
        if (exhibits.some(e => e.type === 'statue')) {
            statueReady = (async () => {
                S.containers.perso_03 = await loadContainer(ROOT + 'personnages/match/perso_03.glb', 'perso_03');
                await loadLib('anim_football');
            })().catch(() => null);
        }
        const bronze = mat('bronze', '#ca8a04', null, 0.35); bronze.diffuseColor = C3('#ca8a04').scale(0.55); bronze.emissiveColor = C3('#0a0e17'); bronze.specularPower = 24;
        const spinners = [];
        const nodes = exhibits.map((ex, i) => {
            const th = -(N - 1) / 2 * STEP + i * STEP, node = new B.TransformNode('ex' + i, scene);
            node.position.set(Math.sin(th) * R, 0, Math.cos(th) * R); node.rotation.y = th;
            const it = ex.it;
            if (ex.type === 'shirt') {
                // le maillot encadré au mur, aux couleurs du club
                const tx = new B.DynamicTexture('shirt' + i, { width: 256, height: 300 }, scene, true), c = tx.getContext();
                let base = '#f97316', acc = '#ffffff'; try { const k = clubKit(info.club, false); base = k.base || base; acc = k.accent || k.trim || acc; } catch (e) {}
                c.fillStyle = '#1f2937'; c.fillRect(0, 0, 256, 300);
                c.fillStyle = base; c.beginPath(); c.moveTo(70, 40); c.lineTo(104, 30); c.quadraticCurveTo(128, 52, 152, 30); c.lineTo(186, 40); c.lineTo(232, 96); c.lineTo(200, 124); c.lineTo(186, 110);
                c.lineTo(186, 270); c.lineTo(70, 270); c.lineTo(70, 110); c.lineTo(56, 124); c.lineTo(24, 96); c.closePath(); c.fill();
                c.fillStyle = acc; c.textAlign = 'center'; c.font = '700 30px Teko, Impact, sans-serif';
                c.fillText(String(it.name || '').split(' ').slice(-1)[0].toUpperCase().slice(0, 12), 128, 120);
                if (it.num) { c.font = '700 110px Teko, Impact, sans-serif'; c.fillText(String(it.num), 128, 240); }
                else { c.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? 16 : 36; c.lineTo(128 + Math.cos(a) * rr, 200 + Math.sin(a) * rr); } c.closePath(); c.fill(); }
                tx.update(true);
                const fr = quad('frame' + i, 1.3, 1.5, plinthM); fr.parent = node; fr.position.set(0, 0.95, 0.04);
                const sh = quad('shirtQ' + i, 1.1, 1.3, texMat('shirtM' + i, tx, 1)); sh.parent = node; sh.position.set(0, 1.05, 0);
                const pl = quad('pl' + i, 1.2, 0.375, plate([it.name, trR('Maillot retiré') + ' · ' + trR('Saison') + ' ' + (it.season || '')])); pl.parent = node; pl.position.set(0, 0.45, 0);
            } else {
                const tall = ex.type === 'statue' ? 0.95 : 1.0;
                const pg = geo(); gBox(pg, 0, tall / 2, 0, 0.8, tall, 0.8);
                const pm = faceNormals(toMesh('plinthM' + i, pg, plinthM, true)); pm.parent = node;
                const sg = geo(); gBox(sg, 0, tall - 0.02, -0.405, 0.81, 0.035, 0.01);
                const sm = toMesh('strip' + i, sg, orangeM, true); sm.parent = node;
                const lab = ex.type === 'trophy' ? [it.title, trR('Saison') + ' ' + (it.season || '')]
                    : ex.type === 'statue' ? [it.name, tfR('{n} saisons au club', { n: it.seasons || '—' }) + (it.jubile ? ' · ' + trR('Jubilé') : '')]
                    : [trR('Votre premier trophée vous attend'), info.club || ''];
                const pl = quad('pl' + i, 0.78, 0.245, plate(lab)); pl.parent = node; pl.position.set(0, tall * 0.42, -0.41);
                const gl = geo(); gQuad(gl, [-1, 0.01, -1.6], [1, 0.01, -1.6], [1, 0.01, 0.4], [-1, 0.01, 0.4], [0, 0], [1, 0], [1, 1], [0, 1]);
                const gm = toMesh('glow' + i, gl, glowM, true); gm.parent = node;
                if (ex.type === 'trophy') {
                    const cup = buildTrophy(it.kind); cup.parent = node; cup.position.y = tall; cup.scaling.setAll(1.45); spinners.push(cup);
                } else if (ex.type === 'statue' && statueReady) {
                    statueReady.then(() => {
                        if (done || !S.containers.perso_03) return;
                        const P = makePlayer('statue' + i, 'perso_03', false);
                        P.holder.parent = node; P.holder.position.set(0, tall, 0); P.holder.rotation.y = Math.PI;
                        P.meshes.forEach(m => { m.material = bronze; });
                        const c = ['co_happy_hand_gesture', 'co_being_cocky'].find(has);
                        const g = c && getGroup(P, c);
                        if (g) { g.start(false, 1, g.from, g.to); g.goToFrame(g.from + (g.to - g.from) * 0.45); g.pause(); }
                    });
                }
            }
            return { th, node, ex };
        });
        let idx = Math.max(0, Math.min(N - 1, info.start || 0)), yaw = nodes[idx].th, want = yaw, drag = null, last = 0, t0 = 0, frame3 = null;
        const focus = () => { try { info.onFocus && info.onFocus(idx, N, exhibits[idx]); } catch (e) {} };
        ROOM.go = (d) => { idx = Math.max(0, Math.min(N - 1, idx + d)); want = nodes[idx].th; focus(); };
        const down = e => { drag = { x: e.clientX, yaw: want, moved: 0 }; };
        const move = e => { if (!drag) return; const dx = e.clientX - drag.x; drag.moved = Math.max(drag.moved, Math.abs(dx)); want = drag.yaw - dx * 0.006; };
        const up = () => {
            if (!drag) return; drag = null;
            let best = 0; nodes.forEach((n, k) => { if (Math.abs(n.th - want) < Math.abs(nodes[best].th - want)) best = k; });
            if (best !== idx) { idx = best; focus(); }
            want = nodes[idx].th;
        };
        canvas.addEventListener('pointerdown', down); window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
        const unhook = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
        return new Promise(resolve => {
            IN.skip = () => { if (done) return; done = true; unhook(); restore(); resolve(true); };
            focus();
            const loopFn = () => {
                const nowT = IN.fakeNow != null ? IN.fakeNow : performance.now();
                if (!t0) { t0 = nowT; last = nowT; }
                const dt = Math.min(0.05, (nowT - last) / 1000); last = nowT;
                const k = 1 - Math.exp(-dt * 6);
                yaw += (want - yaw) * k;
                const fr = exhibits[idx].type === 'statue' ? [4.6, 1.75, 1.6] : exhibits[idx].type === 'shirt' ? [2.9, 1.2, 1.05] : [2.7, 1.72, 1.42];
                frame3 = frame3 ? frame3.map((v, j) => v + (fr[j] - v) * k) : fr.slice();
                const r = R - frame3[0], T = (nowT - t0) / 1000;
                cam.position.set(Math.sin(yaw) * r, frame3[1] + Math.sin(T * 0.6) * 0.02, Math.cos(yaw) * r);
                cam.setTarget(new B.Vector3(Math.sin(yaw) * R, frame3[2], Math.cos(yaw) * R));
                spinners.forEach(c => { c.rotation.y += dt * 0.5; });
                if (canvas.clientWidth && canvas.clientHeight) scene.render();
            };
            IN.loop = loopFn;
            engine.runRenderLoop(loopFn);
            if (window.ResizeObserver) { ro = new ResizeObserver(() => engine.resize()); ro.observe(container); }
        });
    }


    // =====================================================================
    // GRANDS MATCHS (derby, choc au sommet, demi-finale, finale, soirée CAF)
    // 1. pressRoom : conférence de presse de la veille. Le coach au pupitre devant le mur des
    //    partenaires, les journalistes de dos, les flashs. La réponse choisie (pressAnswer) se joue
    //    en gros plan avec le geste qui va avec.
    // 2. gala : avant le coup d'envoi. Le stade (tifo, fumigènes, feux d'artifice la nuit), les deux
    //    équipes alignées au rond central, travelling sur les visages, puis le plan large du titre.
    // Même prêt de l'état S que les autres cinématiques.
    // =====================================================================
    const PRESS = { answer: null };
    function pressAnswer(kind) { if (PRESS.answer) PRESS.answer(kind); }
    function lendScene(B, canvas, engine, scene, cam, extra) {
        // la boucle 3D du match ne doit pas tourner sur la scène prêtée : on la suspend, puis on la relance
        const wasRunning = !!(S.running && S.engine);
        if (wasRunning) { try { S.engine.stopRenderLoop(frame); } catch (e) {} S.running = false; }
        const saved = {}; Object.keys(S).forEach(k => { saved[k] = S[k]; });
        const keepHalo = haloMatCache;
        Object.assign(S, { B, engine, scene, camera: cam, canvas, container: null, rainEl: null, veil: null, sh: null, containers: {}, glbBytes: {}, clips: new ClipBook(), libs: {},
            players: { H: [], A: [] }, ref: null, bench: null, fx: null, mastHeads: [], matCache: new Map(), decorObjs: [], decor: {}, lights: [], timers: [], ready: false, enabled: true,
            camMode: 'follow', camX: 0, camZ: 0, lastEvId: 0, lastT: 0, tifo: null, tifoSpec: null, numbers: null }, extra);
        haloMatCache = null; SHOT.lent++; let back = false;
        return () => { if (back) return; back = true; SHOT.lent--; Object.keys(S).forEach(k => { if (!(k in saved)) delete S[k]; }); Object.assign(S, saved); haloMatCache = keepHalo; if (wasRunning) start(); };
    }
    function cineEngine(container, clear) {
        const B = window.BABYLON_AECM, lowEnd = detectLowEnd();
        const canvas = document.createElement('canvas');
        canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;outline:none;touch-action:none';
        container.appendChild(canvas);
        const engine = new B.Engine(canvas, !lowEnd || !!clear, { alpha: !!clear, powerPreference: 'high-performance', preserveDrawingBuffer: false, stencil: false }, false);
        const dpr = window.devicePixelRatio || 1;
        engine.setHardwareScalingLevel(1 / Math.max(1, lowEnd ? Math.min(dpr, 1.25) : Math.min(dpr, 2)));
        const scene = new B.Scene(engine); scene.skipPointerMovePicking = true;
        return { B, lowEnd, canvas, engine, scene };
    }
    const SPONSORS = ['SAHEL BANK', 'KILI AIR', 'NIL TELECOM', 'BAOBAB COLA', 'OKAPI MOBILE', 'ZAMBEZI ÉNERGIE', 'TERANGA ASSUR'];
    // ═══ KIT DE DÉCOR (1.0.39) ═══════════════════════════════════════════════════════
    // Tout est dessiné par le code (aucun fichier en plus) : logos des sponsors, mur des
    // partenaires, silhouettes 3D du public, bois, carrelage. Utilisé par les panneaux du stade,
    // la salle de presse, la signature, le vestiaire et l'entraînement.
    const SP_LOOK = {   // [fond, texte, icône] — mêmes couleurs que les anciens panneaux
        'SAHEL BANK': ['#0b6b3a', '#ffffff', 'sun'], 'KILI AIR': ['#0d47a1', '#ffffff', 'plane'], 'NIL TELECOM': ['#b71c1c', '#ffffff', 'wave'],
        'BAOBAB COLA': ['#5b1d0e', '#ffd54f', 'tree'], 'OKAPI MOBILE': ['#4a148c', '#ffffff', 'bars'], 'ZAMBEZI ÉNERGIE': ['#00695c', '#e0f2f1', 'bolt'],
        'TERANGA ASSUR': ['#e65100', '#ffffff', 'shield'], 'AECM 26': ['#0a0e17', '#f97316', 'aecm']
    };
    function spIcon(c, kind, cx, cy, r, col) {
        c.save(); c.fillStyle = col; c.strokeStyle = col; c.lineWidth = Math.max(2, r * 0.18); c.lineCap = 'round'; c.lineJoin = 'round';
        c.beginPath();
        if (kind === 'sun') { c.arc(cx, cy, r * 0.45, 0, Math.PI * 2); c.fill(); c.beginPath(); for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; c.moveTo(cx + Math.cos(a) * r * 0.65, cy + Math.sin(a) * r * 0.65); c.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } c.stroke(); }
        else if (kind === 'plane') { c.moveTo(cx - r, cy + r * 0.2); c.lineTo(cx + r, cy - r * 0.55); c.lineTo(cx - r * 0.1, cy + r * 0.15); c.lineTo(cx + r * 0.1, cy + r * 0.85); c.closePath(); c.fill(); }
        else if (kind === 'wave') { for (let k = 0; k < 3; k++) { const y = cy - r * 0.5 + k * r * 0.5; c.moveTo(cx - r, y); c.bezierCurveTo(cx - r * 0.4, y - r * 0.4, cx + r * 0.2, y + r * 0.4, cx + r, y); } c.stroke(); }
        else if (kind === 'tree') { c.fillRect(cx - r * 0.14, cy - r * 0.1, r * 0.28, r * 1.05); c.ellipse(cx, cy - r * 0.35, r, r * 0.55, 0, 0, Math.PI * 2); c.fill(); }
        else if (kind === 'bars') { for (let k = 0; k < 4; k++) c.fillRect(cx - r + k * r * 0.52, cy + r - (k + 1) * r * 0.48, r * 0.36, (k + 1) * r * 0.48); }
        else if (kind === 'bolt') { c.moveTo(cx + r * 0.2, cy - r); c.lineTo(cx - r * 0.55, cy + r * 0.15); c.lineTo(cx - r * 0.02, cy + r * 0.15); c.lineTo(cx - r * 0.25, cy + r); c.lineTo(cx + r * 0.6, cy - r * 0.2); c.lineTo(cx + r * 0.05, cy - r * 0.2); c.closePath(); c.fill(); }
        else if (kind === 'shield') { c.moveTo(cx, cy - r); c.lineTo(cx + r * 0.85, cy - r * 0.6); c.quadraticCurveTo(cx + r * 0.8, cy + r * 0.6, cx, cy + r); c.quadraticCurveTo(cx - r * 0.8, cy + r * 0.6, cx - r * 0.85, cy - r * 0.6); c.closePath(); c.fill(); }
        c.restore();
    }
    // texte ajusté à la largeur disponible
    function fitText(c, txt, x, y, maxW, px, weight, fam) {
        let s = px; c.font = `${weight} ${s}px ${fam}`;
        while (s > 8 && c.measureText(txt).width > maxW) { s -= 1; c.font = `${weight} ${s}px ${fam}`; }
        c.fillText(txt, x, y);
    }
    // un logo de sponsor : badge arrondi (mur) ou plein cadre (panneau)
    function drawSponsor(c, name, x, y, w, h, full) {
        const L = SP_LOOK[name] || ['#111827', '#e2e8f0', 'sun'];
        c.save();
        if (full) { const g = c.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, L[0]); g.addColorStop(1, '#0a0e17'); c.fillStyle = g; c.fillRect(x, y, w, h); c.fillStyle = L[1]; c.fillRect(x, y, w, Math.max(2, h * 0.04)); }
        else { const r = h * 0.18; c.fillStyle = L[0]; c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); c.fill(); }
        c.textBaseline = 'middle'; c.fillStyle = L[1];
        if (L[2] === 'aecm') { c.textAlign = 'center'; fitText(c, 'AECM 26', x + w / 2, y + h * 0.56, w * 0.86, Math.round(h * 0.78), 700, 'Teko, Impact, sans-serif'); }
        else {
            const ir = h * 0.24, ix = x + h * 0.38;
            spIcon(c, L[2], ix, y + h / 2, ir, L[1]);
            c.textAlign = 'left'; fitText(c, name, ix + ir + h * 0.16, y + h * 0.54, w - (ix - x) - ir - h * 0.26, Math.round(h * (full ? 0.5 : 0.42)), 800, 'Inter, Arial, sans-serif');
        }
        c.restore();
    }
    // mur des partenaires (« step and repeat ») : écusson du club, AECM 26 et sponsors en quinconce
    function sponsorWall(name, scene, crestOf) {
        const W = S.lowEnd ? 1024 : 2048, H = W / 2, tex = new S.B.DynamicTexture(name, { width: W, height: H }, scene, true);
        const draw = (crest) => {
            const c = tex.getContext(); if (!c) return; const cols = 7, rows = 5, cw = W / cols, rh = H / rows;
            const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#1f2937'); g.addColorStop(1, '#111827'); c.fillStyle = g; c.fillRect(0, 0, W, H);
            const names = Object.keys(SP_LOOK);
            for (let r = 0; r < rows; r++) for (let q = -1; q <= cols; q++) {
                const cx = (q + (r % 2 ? 0.5 : 0) + 0.5) * cw, cy = (r + 0.5) * rh, k = ((q + 7) * 3 + r * 2) % 4;
                if (k === 0) { if (crest) { const s = rh * 0.74; c.drawImage(crest, cx - s * 0.45, cy - s / 2, s * 0.9, s); } else { c.fillStyle = '#f97316'; c.fillRect(cx - 4, cy - 4, 8, 8); } }
                else drawSponsor(c, names[((q + 9) * 5 + r * 3 + k) % names.length], cx - cw * 0.42, cy - rh * 0.3, cw * 0.84, rh * 0.6, false);
            }
            // reflet de lumière (mur brillant)
            const s = c.createRadialGradient(W * 0.5, H * 0.3, 0, W * 0.5, H * 0.3, W * 0.55); s.addColorStop(0, 'rgba(255,255,255,0.10)'); s.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = s; c.fillRect(0, 0, W, H);
            tex.update(true);
        };
        draw(null); if (crestOf) crestImage(crestOf, im => { if (im) draw(im); });
        tex.anisotropicFilteringLevel = 8;
        return tex;
    }
    // une personne en 3D simplifiée (public, journalistes) : buste, épaules, cou, tête, cheveux
    const PERSON_WEAR = ['#1f2937', '#111827', '#334155', '#475569', '#e2e8f0', '#0a0e17', '#64748b'];
    let personMats = null;
    function person3D(name, x, y, z, o) {
        const B = S.B, sc = S.scene; o = o || {};
        // teints selon le pays du club mis en scène (le vôtre par défaut)
        const band = clubBand((S.teams && S.teams.home) || (window.app && app.userClubName));
        if (!personMats || personMats.scene !== sc || personMats.band !== band) {
            const PERSON_SKIN = crowdSkins(band).slice(0, 7);
            personMats = { scene: sc, band, skin: PERSON_SKIN.map((h, i) => stdMat('psk' + band + i, h, null, 0.12)), wear: PERSON_WEAR.map((h, i) => stdMat('pwr' + i, h, null, 0.08)), hair: stdMat('phair', '#0e0a08', null, 0.2) };
        }
        const PERSON_SKIN = personMats.skin;
        const R = o.rnd || Math.random, root = new B.TransformNode(name, sc);
        const wear = o.wear != null ? (typeof o.wear === 'string' ? stdMat(name + 'w', o.wear, null, 0.08) : personMats.wear[o.wear]) : personMats.wear[(R() * PERSON_WEAR.length) | 0];
        const skin = personMats.skin[(R() * PERSON_SKIN.length) | 0], k = 0.92 + R() * 0.14;
        const torso = latheMesh(name + 't', [[0, 0], [0.15, 0], [0.18, 0.62], [0, 0.62]], 10, wear); torso.scaling.z = 0.62; torso.material = wear; torso.parent = root;
        const sh = B.CreateSphere(name + 's', { diameter: 0.46, segments: 8 }, sc); sh.scaling.set(1, 0.42, 0.6); sh.position.y = 0.6; sh.material = wear; sh.parent = root;
        const nk = latheMesh(name + 'n', [[0, 0], [0.05, 0], [0.05, 0.12], [0, 0.12]], 8, skin); nk.position.y = 0.64; nk.material = skin; nk.parent = root;
        const hd = B.CreateSphere(name + 'h', { diameter: 0.21, segments: 10 }, sc); hd.scaling.set(0.9, 1.08, 1); hd.position.y = 0.84; hd.material = skin; hd.parent = root;
        if (R() < 0.8) { const hr = B.CreateSphere(name + 'r', { diameter: 0.22, segments: 8, slice: 0.55 }, sc); hr.scaling.set(0.93, 0.9, 1.02); hr.position.y = 0.86; hr.material = personMats.hair; hr.parent = root; }
        root.position.set(x, y, z); root.scaling.setAll(k); root.rotation.y = o.yaw || 0;
        return root;
    }

    // faisceau de lumière (additif) qui tombe d'un spot
    let beamTexCache = null;
    function beam(name, x, y, z, len, tilt, k) {
        const B = S.B, sc = S.scene;
        if (!beamTexCache || beamTexCache.getScene() !== sc) {
            beamTexCache = new B.DynamicTexture('beamTex', { width: 64, height: 256 }, sc, true);
            const c = beamTexCache.getContext(); c.clearRect(0, 0, 64, 256);
            const g = c.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, 'rgba(255,240,210,0.55)'); g.addColorStop(1, 'rgba(255,240,210,0)');
            const h = c.createLinearGradient(0, 0, 64, 0); h.addColorStop(0, 'rgba(0,0,0,1)'); h.addColorStop(0.5, 'rgba(0,0,0,0)'); h.addColorStop(1, 'rgba(0,0,0,1)');
            c.fillStyle = g; c.fillRect(0, 0, 64, 256); c.globalCompositeOperation = 'destination-out'; c.fillStyle = h; c.fillRect(0, 0, 64, 256);
            beamTexCache.hasAlpha = true; beamTexCache.update(true);
        }
        const m = new B.StandardMaterial(name + 'M', sc); m.diffuseTexture = beamTexCache; m.useAlphaFromDiffuseTexture = true; m.emissiveColor = new B.Color3(k || 0.7, (k || 0.7) * 0.9, (k || 0.7) * 0.75);
        m.disableLighting = true; m.backFaceCulling = false; m.alphaMode = B.Engine.ALPHA_ADD;
        const root = new B.TransformNode(name, sc); root.position.set(x, y, z); root.rotation.z = tilt || 0;
        [0, Math.PI / 2].forEach((ry, i) => { const g = geo(); gQuad(g, [-0.5, -len, 0], [0.5, -len, 0], [0.12, 0, 0], [-0.12, 0, 0], [0, 1], [1, 1], [1, 0], [0, 0]);
            const q = toMesh(name + i, g, m, true); q.parent = root; q.rotation.y = ry; });
        return root;
    }
    // une salle habillée : mur des partenaires au fond, murs latéraux, bandes LED, rampe de spots, faisceaux, sol brillant
    function hall(o) {
        const B = S.B, sc = S.scene, Z = o.z, W = o.w || 8, H = o.h || 6, Zf = o.front != null ? o.front : -8;
        const wallTex = sponsorWall('hlWall', sc, o.club || null);
        wallTex.uScale = Math.max(1, Math.round(W / 4.5));
        qz('hlBack', -W, W, 0, H, Z, texMat('hlBackM', wallTex, o.wallK || 0.75));
        // murs latéraux : panneaux sombres rainurés avec bande LED orange
        const side = textTex('hlSide', 512, 256, (c, w, h) => { c.fillStyle = '#111827'; c.fillRect(0, 0, w, h);
            for (let x = 0; x < w; x += 64) { c.fillStyle = 'rgba(255,255,255,0.04)'; c.fillRect(x, 0, 30, h); }
            c.fillStyle = '#f97316'; c.fillRect(0, h * 0.62, w, 5); c.fillStyle = 'rgba(249,115,22,0.25)'; c.fillRect(0, h * 0.62 - 6, w, 17); });
        side.uScale = Math.max(1, Math.round((Z - Zf) / 3));
        [-1, 1].forEach(sd => { const g = geo(); const x = sd * W;
            gQuad(g, [x, 0, Zf], [x, 0, Z], [x, H, Z], [x, H, Zf], [0, 0], [1, 0], [1, 1], [0, 1]); toMesh('hlSide' + sd, g, texMat('hlSideM' + sd, side, 0.9), true); });
        // colonnes LED verticales sur le mur du fond
        const led = flatMat('hlLed', 0.976, 0.451, 0.086);
        (o.leds || [-W * 0.92, W * 0.92]).forEach((x, i) => bxz('hlLedV' + i, x, H / 2, Z - 0.03, 0.08, H, 0.02, led));
        // plafond et rampe de spots
        { const g = geo(); gQuad(g, [-W, H, Zf], [W, H, Zf], [W, H, Z], [-W, H, Z]); toMesh('hlCeil', g, stdMat('hlCeilM', '#0a0e17', null, 0.02), true); }
        const truss = stdMat('hlTruss', '#475569', '#111827', 0.5), tY = H - 0.6, tZ = o.trussZ != null ? o.trussZ : Z - 2.2;
        { const g = geo(); gTube(g, [-W + 0.4, tY, tZ], [W - 0.4, tY, tZ], 0.05, 6); gTube(g, [-W + 0.4, tY + 0.35, tZ], [W - 0.4, tY + 0.35, tZ], 0.05, 6);
          for (let x = -W + 0.6; x < W - 0.4; x += 0.7) gTube(g, [x, tY, tZ], [x + 0.35, tY + 0.35, tZ], 0.02, 4);
          toMesh('hlTrussM', g, truss, true); }
        const nS = o.spots || 6;
        for (let i = 0; i < nS; i++) {
            const x = -W * 0.75 + i * (W * 1.5) / Math.max(1, nS - 1);
            bxz('hlSpot' + i, x, tY - 0.14, tZ, 0.2, 0.24, 0.22, stdMat('hlSpotM' + i, '#1f2937', null, 0.6));
            try { halo(x, tY - 0.28, tZ - 0.05, 0.7, 0.5); } catch (e) {}
            if (o.beams !== false) beam('hlBeam' + i, x, tY - 0.3, tZ, tY - 0.2, (x > 0 ? 1 : -1) * Math.min(0.35, Math.abs(x) * 0.06), o.beamK);
        }
        // sol brillant carrelé
        const tiles = tileTex('hlTiles', 8, '#111827', '#0a0e17'); tiles.uScale = tiles.vScale = 6;
        const fl = B.CreateGround('hlFloor', { width: W * 2 + 2, height: Z - Zf + 4 }, sc); fl.position.z = (Z + Zf) / 2; fl.position.y = -0.002;
        const fm = texMat('hlFloorM', tiles, 0.9); fm.specularColor = new B.Color3(0.35, 0.35, 0.35); fm.specularPower = 48; fl.material = fm;
    }
    // textures de matières
    function woodTex(name, w, h, dark) {
        return textTex(name, w, h, (c) => {
            c.fillStyle = dark ? '#4a2d1c' : '#6b3f22'; c.fillRect(0, 0, w, h);
            for (let i = 0; i < 90; i++) { const y = Math.random() * h; c.strokeStyle = `rgba(${dark ? '20,10,5' : '168,122,42'},${0.08 + Math.random() * 0.18})`; c.lineWidth = 1 + Math.random() * 3;
                c.beginPath(); c.moveTo(0, y); for (let x = 0; x <= w; x += w / 8) c.lineTo(x, y + Math.sin(x * 0.02 + i) * 4); c.stroke(); }
        });
    }
    function tileTex(name, n, a, b) {
        return textTex(name, 512, 512, (c, w, h) => {
            c.fillStyle = '#0a0e17'; c.fillRect(0, 0, w, h); const s = w / n;
            for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { c.fillStyle = (i + j) % 2 ? a : b; c.fillRect(i * s + 2, j * s + 2, s - 4, s - 4);
                c.fillStyle = 'rgba(255,255,255,0.05)'; c.fillRect(i * s + 2, j * s + 2, s - 4, (s - 4) * 0.35); }
        });
    }

    async function pressRoom(container, info) {
        info = info || {};
        if (!container || !webglOK() || IN.engine) return false;
        try { await ensureBabylon(); } catch (e) { return false; }
        if (!container.isConnected) return false;
        const { B, lowEnd, canvas, engine, scene } = cineEngine(container);
        IN.engine = engine;
        scene.clearColor = B.Color4.FromHexString('#0a0e17ff');
        const cam = new B.FreeCamera('prCam', new B.Vector3(0.6, 1.45, -4.8), scene);
        cam.fov = 0.62; cam.minZ = 0.1; cam.maxZ = 60;
        const hemi = new B.HemisphericLight('prHemi', new B.Vector3(0, 1, -0.4), scene); hemi.intensity = 0.62; hemi.groundColor = B.Color3.FromHexString('#111827');
        const key = new B.DirectionalLight('prKey', new B.Vector3(0.25, -0.55, 1), scene); key.intensity = 1.05;
        let vt = performance.now();
        const unlend = lendScene(B, canvas, engine, scene, cam, { lowEnd, teams: { home: info.club || null, away: null }, nowFn: () => vt, quality: 'far' });
        let ro = null, coach = null;
        const restore = () => {
            try { ro && ro.disconnect(); } catch (e) {}
            freeEngine(engine);
            try { canvas.remove(); } catch (e) {}
            unlend(); IN.engine = null; IN.skip = null; IN.loop = null; IN.fakeNow = null; PRESS.answer = null;
        };
        const cue = (n, d) => { try { info.onCue && info.onCue(n, d); } catch (e) {} };
        const C3 = h => B.Color3.FromHexString(h);
        const mat = (name, hex, em, spec) => { const m = new B.StandardMaterial(name, scene); m.diffuseColor = C3(hex); m.emissiveColor = em ? C3(em) : new B.Color3(0, 0, 0); m.specularColor = new B.Color3(spec || 0.05, spec || 0.05, spec || 0.05); m.backFaceCulling = false; return m; };
        const quad = (name, x0, x1, y0, y1, z, m) => { const g = geo(); gQuad(g, [x1, y0, z], [x0, y0, z], [x0, y1, z], [x1, y1, z], [1, 0], [0, 0], [0, 1], [1, 1]); return toMesh(name, g, m, true); };
        const box = (name, cx, cy, cz, sx, sy, sz, m) => { const g = geo(); gBox(g, cx, cy, cz, sx, sy, sz); return faceNormals(toMesh(name, g, m, true)); };
        let base = '#f97316', acc = '#ffffff';
        try { const k = clubKit(info.club, false); base = k.base || base; acc = k.accent || k.trim || acc; } catch (e) {}
        try {
            // mur des partenaires : l'écusson du club, AECM 26 et les sponsors, en damier
            const wallTex = sponsorWall('prWall', scene, info.club);
            quad('prWallQ', -4.4, 4.4, 0, 4.4, 2.3, texMat('prWallM', wallTex, 0.95));
            // sol, pupitre aux couleurs du club, micros
            box('prFloor', 0, -0.05, 0, 14, 0.1, 14, mat('prFloorM', '#111827', '#0a0e17', 0.05)); box('prStage', 0, 0.04, 1.4, 4.2, 0.08, 1.9, mat('prStageM', '#1f2937', '#0a0e17', 0.15)); box('prStageE', 0, 0.06, 0.44, 4.2, 0.05, 0.03, mat('prStageEM', '#f97316', '#7c2d12', 0.1));
            const lect = box('prLect', 0, 0.55, 0.95, 0.75, 1.1, 0.5, mat('prLectM', '#111827', '#0a0e17', 0.2));
            const front = new B.DynamicTexture('prLectF', { width: 256, height: 320 }, scene, true);
            const drawFront = (crest) => { const c = front.getContext(); if (!c) return; c.fillStyle = '#111827'; c.fillRect(0, 0, 256, 320); c.fillStyle = base; c.fillRect(0, 286, 256, 34); c.fillStyle = '#f97316'; c.fillRect(0, 280, 256, 6); if (crest) c.drawImage(crest, 58, 70, 140, 154); front.update(true); };
            drawFront(null); crestImage(info.club, im => { if (im) drawFront(im); });
            quad('prLectQ', -0.36, 0.36, 0.02, 1.08, 0.695, texMat('prLectFM', front, 1));
            const black = mat('prMic', '#0a0e17', null, 0.6);
            [-0.12, 0.02, 0.15].forEach((x, i) => { const g = geo(); gTube(g, [x, 1.1, 0.8], [x * 0.6, 1.42, 0.98 - i * 0.02], 0.008, 6); faceNormals(toMesh('prMicT' + i, g, black, true));
                const h = B.CreateSphere('prMicH' + i, { diameter: 0.05, segments: 6 }, scene); h.material = black; h.position.set(x * 0.6, 1.43, 0.98 - i * 0.02); });
            // kakémonos du club de chaque côté
            const roll = new B.DynamicTexture('prRoll', { width: 128, height: 512 }, scene, true);
            const drawRoll = (crest) => { const c = roll.getContext(); if (!c) return; c.fillStyle = base; c.fillRect(0, 0, 128, 512); c.fillStyle = acc; c.fillRect(0, 470, 128, 42); if (crest) c.drawImage(crest, 18, 60, 92, 101); roll.update(true); };
            drawRoll(null); crestImage(info.club, im => { if (im) drawRoll(im); });
            [-2.95, 2.95].forEach((x, i) => quad('prRollQ' + i, x - 0.4, x + 0.4, 0, 2.3, 1.9, texMat('prRollM' + i, roll, 0.95)));
            // les journalistes, de dos, au premier plan ; certains avec un appareil photo
            // les journalistes, de dos, sur leurs chaises ; certains avec un appareil photo
            const chairM = mat('prChair', '#1f2937', '#0a0e17', 0.2);
            PRESS.flashes = [];
            for (let r = 0; r < 2; r++) for (let q = 0; q < 7; q++) {
                const x = -2.4 + q * 0.8 + (r ? 0.4 : 0) + (Math.random() - 0.5) * 0.15, z = -2.2 - r * 0.9, y = 1.0 + Math.random() * 0.08;
                box('prChair' + r + q, x, 0.45, z - 0.24, 0.5, 0.9, 0.06, chairM);
                person3D('prJ' + r + q, x, y - 0.62, z, { yaw: (Math.random() - 0.5) * 0.35 });
                if ((r + q) % 3 === 0) {
                    box('prCam' + r + q, x + 0.05, y + 0.2, z + 0.18, 0.16, 0.11, 0.12, black);
                    const fl = B.CreateSphere('prFlash' + r + q, { diameter: 0.07, segments: 6 }, scene);
                    fl.material = flatMat('prFlashM' + r + q, 1, 1, 1); fl.position.set(x + 0.08, y + 0.28, z + 0.24); fl.setEnabled(false);
                    PRESS.flashes.push(fl);
                }
            }
            // l'entraîneur debout derrière le pupitre, ou le joueur interviewé devant le mur des partenaires
            const isPlayer = info.mode === 'player';
            const pl = info.player || {};
            let h = 0; const nm = String(pl.name || 'x'); for (let i = 0; i < nm.length; i++) h = (h * 31 + nm.charCodeAt(i)) >>> 0;
            const model = isPlayer ? (pl.position === 'GB' ? GK_FOR.H : OUTFIELD_MODELS[h % OUTFIELD_MODELS.length]) : 'staff:coach_costume';
            S.containers[model] = await loadContainer(ROOT + (isPlayer ? 'personnages/match/' + model + '.glb' : 'staff/coach_costume.glb'), isPlayer ? model : undefined);
            await Promise.all([loadLib('anim_football'), loadLib('anim_coach').catch(() => null)]);
            S.ready = true;
            coach = makePlayer(isPlayer ? 'pr' + h : 'coach', model, isPlayer && pl.position === 'GB');
            if (isPlayer) {
                S.players.H = [coach]; await applyKits();
                scene.meshes.filter(m => /^prLect|^prMic/.test(m.name)).forEach(m => m.setEnabled(false));
                const g = geo(); gTube(g, [0.32, 0, 0.95], [0.3, 1.38, 1.12], 0.012, 6); faceNormals(toMesh('prStand', g, black, true));
                const hd = B.CreateSphere('prStandH', { diameter: 0.07, segments: 8 }, scene); hd.material = black; hd.position.set(0.29, 1.42, 1.16);
            }
            coach.holder.position.set(0, 0, isPlayer ? 1.5 : 1.38); coach.holder.rotation.y = Math.PI;
            play(coach, has('co_standing_idle') ? 'co_standing_idle' : 'soccer_idle', true, 1, 0.01);
            tunePlayerMats();
        } catch (e) { console.warn('[Presse 3D]', e); restore(); return false; }
        if (!container.isConnected) { restore(); return false; }

        const lerp = (a, b, u) => a + (b - a) * u, ease = u => u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u);
        const V = (x, y, z) => new B.Vector3(x, y, z);
        const hips = () => { const h = coach.bones.get('mixamorig:Hips'); return h ? h.getAbsolutePosition() : V(0, 1, 1.38); };
        // hauteur visée : plus haut derrière le pupitre (le pupitre cache le bas du corps)
        const TY = info.mode === 'player' ? [1.2, 1.36] : [1.46, 1.52];
        const GEST = { calm: ['co_talking', 'co_acknowledging', 'co_head_nod_yes'], fire: ['co_being_cocky', 'co_pointing', 'co_talking'], ref: ['co_dismissing_gesture', 'co_talking', 'co_hard_head_nod'],
            megaphone: ['co_pointing', 'co_talking'], target: ['co_being_cocky', 'co_talking'], shield: ['co_talking', 'co_acknowledging'], clipboard: ['co_talking', 'co_head_nod_yes'], alert: ['co_dismissing_gesture', 'co_talking'],
            happy: ['co_happy_hand_gesture', 'co_head_nod_yes'], nod: ['co_head_nod_yes', 'co_acknowledging'], annoyed: ['co_annoyed_head_shake', 'co_dismissing_gesture'], neutral: ['co_weight_shift', 'co_standing_idle'] };
        return new Promise(resolve => {
            let t0 = 0, last = 0, done = false, phase = 'wide', phaseAt = 0, gest = null, gi = 0, gUntil = 0, flashAt = 0, ci = 0;
            const finish = () => { if (done) return; done = true; cue('end'); setTimeout(() => { restore(); resolve(true); }, 450); };
            IN.skip = finish;
            PRESS.answer = (kind) => {
                if (phase === 'answer') return;
                phase = 'answer'; phaseAt = vt; gest = (GEST[kind] || GEST.calm).filter(has); gi = 0; gUntil = 0;
                flashAt = vt + 200; cue('answer', kind);
            };
            const flashBurst = (n) => {
                PRESS.flashes.forEach(f => f.setEnabled(false));
                for (let k = 0; k < n; k++) { const f = PRESS.flashes[(Math.random() * PRESS.flashes.length) | 0]; if (f) { f.setEnabled(true); setTimeout(() => f.setEnabled(false), 70); } }
                try { if (typeof SFX !== 'undefined') SFX.noise(0.035, 2600, 1.2, 0.05); } catch (e) {}
                cue('flash');
            };
            const loopFn = () => {
                const nowT = IN.fakeNow != null ? IN.fakeNow : performance.now();
                if (!t0) { t0 = nowT; last = nowT; vt = nowT; phaseAt = nowT; }
                const dt = Math.min(0.05, (nowT - last) / 1000); last = nowT; vt += dt * 1000;
                const T = (vt - t0) / 1000, P = (vt - phaseAt) / 1000;
                if (ci === 0 && T > 0.2) { ci = 1; cue('start'); }
                if (phase === 'wide' && P > (info.mode === 'player' ? 1.8 : 2.6)) {
                    phase = 'ask'; phaseAt = vt; cue('question');
                    const c = info.mode === 'player' ? (has('co_talking') ? 'co_talking' : 'soccer_idle') : (has('co_weight_shift') ? 'co_weight_shift' : 'soccer_idle');
                    play(coach, c, true, 1, 0.4);
                }
                if (phase === 'ask' && info.mode === 'player' && P > 4.5 && coach.clip === 'co_talking' && has('co_standing_idle')) play(coach, 'co_standing_idle', true, 1, 0.5);
                // des flashs de temps en temps, une rafale pendant la réponse
                if (vt > flashAt) { flashBurst(phase === 'answer' && P < 3 ? 3 : 1); flashAt = vt + (phase === 'answer' && P < 3 ? 260 + Math.random() * 300 : 900 + Math.random() * 1600); }
                if (phase === 'answer') {
                    if (gest && gi < gest.length && vt >= gUntil) { const g = getGroup(coach, gest[gi]); play(coach, gest[gi], false, 1, 0.25); gUntil = vt + (g ? clipSeconds(g) * 1000 - 150 : 2000); gi++; }
                    if (P > 6.2 && ci < 2) { ci = 2; cue('tap'); }
                    if (P > 9) finish();
                }
                stepFade(coach, dt);
                // caméra : plan large depuis les journalistes, plan taille à la question, gros plan à la réponse
                const h = hips();
                let p, l;
                if (phase === 'wide') { const u = ease(P / 2.6); p = V(lerp(0.9, 0.5, u), 1.5, lerp(-5.2, -4.4, u)); l = V(0, 1.3, 1.3); }
                // la question et les réponses occupent le bas de l'écran : le visage reste dans le tiers haut
                else if (phase === 'ask') { const u = ease(Math.min(1, P / 1.4)); p = V(lerp(0.5, 0.15, u), lerp(1.5, 1.74, u), lerp(-4.4, -2.3, u)); l = V(h.x * 0.5, lerp(1.4, TY[0], u), 1.3); }
                else { const u = ease(Math.min(1, P / 0.9)); p = V(lerp(0.15, 0.3, u), 1.74, lerp(-2.3, -1.15, u)); l = V(h.x * 0.6, lerp(TY[0], TY[1], u), 1.32); }
                const wob = 0.012 * Math.sin(T * 1.7);
                cam.position.set(p.x + wob, p.y + wob * 0.5, p.z); cam.setTarget(l);
                if (canvas.clientWidth && canvas.clientHeight) scene.render();
            };
            IN.loop = loopFn;
            engine.runRenderLoop(loopFn);
            if (window.ResizeObserver) { ro = new ResizeObserver(() => engine.resize()); ro.observe(container); }
        });
    }

    async function gala(container, info) {
        info = info || {};
        if (!container || !webglOK() || IN.engine) return false;
        try { await ensureBabylon(); } catch (e) { return false; }
        if (!container.isConnected) return false;
        const { B, lowEnd, canvas, engine, scene } = cineEngine(container);
        IN.engine = engine;
        const cam = new B.FreeCamera('gaCam', new B.Vector3(-60, 52, -88), scene);
        cam.fov = 0.72; cam.minZ = 0.2; cam.maxZ = 1400;
        const hemi = new B.HemisphericLight('gaHemi', new B.Vector3(0.2, 1, -0.3), scene);
        const sun = new B.DirectionalLight('gaSun', new B.Vector3(-0.4, -1, 0.5), scene);
        let vt = performance.now();
        const weather = info.weather || 'night';
        const unlend = lendScene(B, canvas, engine, scene, cam, { hemi, sun, lowEnd, quality: 'far', nowFn: () => vt, teams: { home: info.home || null, away: info.away || null },
            condInfo: { weather, capacity: info.capacity || 15000, name: info.stadium || '', fill: Math.max(0.85, info.fill || 0.95) }, tifoSpec: info.tifo || null });
        let ro = null;
        const restore = () => {
            try { ro && ro.disconnect(); } catch (e) {}
            freeEngine(engine);
            try { canvas.remove(); } catch (e) {}
            unlend(); IN.engine = null; IN.skip = null; IN.loop = null; IN.fakeNow = null;
        };
        const cue = (n, d) => { try { info.onCue && info.onCue(n, d); } catch (e) {} };
        try {
            try { buildFx(); } catch (e) {}
            rebuildDecor();
            try { buildSurroundings(); } catch (e) {}
            try { buildGoals(); } catch (e) {}
            if (S.fx) { (S.fx.flares || []).forEach(f => { try { f.dispose(); } catch (e) {} }); S.fx.flares = []; }
            const models = OUTFIELD_MODELS.concat([GK_FOR.H, GK_FOR.A]);
            await Promise.all(models.map(async k => { S.containers[k] = await loadContainer(ROOT + 'personnages/match/' + k + '.glb', k); }));
            await loadLib('anim_football');
            ['H', 'A'].forEach(side => { for (let i = 0; i < 11; i++) S.players[side].push(makePlayer('ga' + side + i, i === 0 ? GK_FOR[side] : OUTFIELD_MODELS[(i + (side === 'A' ? 2 : 0)) % OUTFIELD_MODELS.length], i === 0)); });
            S.ready = true;
            await applyKits();
            tunePlayerMats();
        } catch (e) { console.warn('[Gala 3D]', e); restore(); return false; }
        if (!container.isConnected) { restore(); return false; }
        const th = S.theme, night = !!th.flood;
        const ip = scene.imageProcessingConfiguration, EXPO = th.exposure;
        // alignement au rond central, face à la tribune principale (caméra côté -z)
        ['H', 'A'].forEach(side => S.players[side].forEach((P, k) => {
            const s = side === 'H' ? -1 : 1;
            P.x = s * (1.1 + k * 0.92); P.z = 0; P.yaw = Math.PI;
            P.holder.position.set(P.x, 0, P.z); P.holder.rotation.y = P.yaw;
            play(P, P.isGK && has('gk_idle') ? 'gk_idle' : 'soccer_idle', true, 0.9 + Math.random() * 0.2, 0.01);
        }));
        if (S.tifo) S.tifo.mesh.setEnabled(true);
        const ease = u => u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u);
        const lerp = (a, b, u) => a + (b - a) * u;
        const V = (x, y, z) => new B.Vector3(x, y, z);
        const SHOTS = [
            [0, 3.4, u => { const e = ease(u); return [V(lerp(-60, -16, e), lerp(52, 9, e), lerp(-88, -22, e)), V(0, lerp(0, 2, e), lerp(0, 18, e))]; }],
            [3.4, 7.0, u => { const x = lerp(-11.2, -0.8, ease(u)); return [V(x - 0.6, 1.58, -2.6), V(x + 0.4, 1.42, 0)]; }],
            [7.0, 10.6, u => { const x = lerp(11.2, 0.8, ease(u)); return [V(x + 0.6, 1.58, -2.6), V(x - 0.4, 1.42, 0)]; }],
            [10.6, 99, u => { const e = ease(Math.min(1, u * 2.4)); return [V(lerp(0, 3, e), lerp(1.1, 7, e), lerp(-7, -24, e)), V(0, lerp(1.6, 4, e), lerp(0, 14, e))]; }]
        ];
        const fireworks = (n) => {
            if (!night) return;
            const cols = teamHex('H').concat(teamHex('A'), ['#f97316']);
            for (let k = 0; k < n; k++) schedule(k * 380, () => {
                const col = cols[(Math.random() * cols.length) | 0];
                burst({ x: (Math.random() * 2 - 1) * 45, y: 38 + Math.random() * 14, z: 55 + Math.random() * 30, w: 0.2, d: 0.2, cap: 260, burst: 220, add: true,
                    c1: hexColor4(col, 1), c2: hexColor4('#ffffff', 1), dead: hexColor4(col, 0), s0: 0.5, s1: 1.1, l0: 1.1, l1: 1.9, dur: 0.2,
                    d1: new B.Vector3(-1, -1, -1), d2: new B.Vector3(1, 1, 1), p0: 9, p1: 15, g: new B.Vector3(0, -4, 0) });
            });
        };
        return new Promise(resolve => {
            let t0 = 0, last = 0, done = false, ci = 0, fwNext = 0;
            const finish = () => { if (done) return; done = true; cue('end'); setTimeout(() => { restore(); resolve(true); }, 600); };
            IN.skip = finish;
            const CUES = [[0.2, 'start'], [0.6, 'stadium'], [3.4, 'home'], [7.0, 'away'], [10.6, 'title'], [13.2, 'tap']];
            const loopFn = () => {
                const nowT = IN.fakeNow != null ? IN.fakeNow : performance.now();
                if (!t0) { t0 = nowT; last = nowT; vt = nowT; try { fxSmoke('H', 3); fxSmoke('A', 2); } catch (e) {} S.decor.cheer = now(); }
                const dt = Math.min(0.05, (nowT - last) / 1000); last = nowT; vt += dt * 1000;
                const T = (vt - t0) / 1000;
                while (ci < CUES.length && T >= CUES[ci][0]) { cue(CUES[ci][1]); ci++; }
                if (ip) ip.exposure = lerp(0.3, EXPO, ease(T / 1.2));
                if (T > fwNext) { fireworks(T < 4 ? 4 : 2); fwNext = T + (T < 4 ? 3.5 : 4.5); if (T > 9 && T < 11) S.decor.cheer = now(); }
                for (let i = S.timers.length - 1; i >= 0; i--) if (vt >= S.timers[i].at) { const fn = S.timers[i].fn; S.timers.splice(i, 1); try { fn(); } catch (e) {} }
                try { updateDecor(); } catch (e) {}
                ['H', 'A'].forEach(side => S.players[side].forEach(P => stepFade(P, dt)));
                let sh = SHOTS[SHOTS.length - 1];
                for (const s of SHOTS) { if (T < s[1]) { sh = s; break; } }
                const u = clamp((T - sh[0]) / (sh[1] - sh[0]), 0, 1), [p, l] = sh[2](u);
                const wob = 0.03 * Math.sin(T * 1.3);
                cam.position.set(p.x + wob, p.y + wob * 0.5, p.z); cam.setTarget(l);
                if (canvas.clientWidth && canvas.clientHeight) scene.render();
                if (T > 22) finish();
            };
            IN.loop = loopFn;
            engine.runRenderLoop(loopFn);
            if (window.ResizeObserver) { ro = new ResizeObserver(() => engine.resize()); ro.observe(container); }
        });
    }


    // =====================================================================
    // SCÈNES 3D DES MOMENTS DE CARRIÈRE
    // Chacune crée son propre moteur, à la demande, et libère tout en sortant. Les modèles, les
    // animations et le stade sont ceux du match : rien de nouveau à télécharger.
    //   awardStage  : gala des trophées / joueur du mois (le lauréat monte sur l'estrade et brandit son trophée)
    //   lockerRoom  : vestiaire (causerie, mi-temps, entretien individuel, visite)
    //   training    : séance d'entraînement selon l'attribut travaillé
    //   jubilee     : jubilé d'une légende (haie d'honneur)
    //   cupDraw     : tirage au sort d'une coupe
    //   cardReveal  : ouverture de pack / récompense de la roue
    //   highlights  : résumé 3D d'un match de la sélection
    //   officePreview / modelViewer : vues intégrées (bureau du manager, fiche joueur)
    // =====================================================================
    const GRIP = { Left: { hold: [24, 1, 50, 8, 17, -13], up: [91, 62, 80, 17, -9, -8] }, Right: { hold: [10, -3, -41, 5, -8, 7], up: [-33, 44, -124, -4, 0, -3] } };
    // bras d'un modèle posé (setPose 'stand') : k = 0 objet tenu contre la poitrine, k = 1 brandi au-dessus de la tête
    function gripArms(P, k) {
        const B = S.B, base = P.baseQ; if (!base) return;
        ['Left', 'Right'].forEach(nm => {
            const A = GRIP[nm], qa = base[nm + 'Arm'], qf = base[nm + 'ForeArm'];
            if (!qa || !qf) return;
            const arm = v => qa.multiply(qAx('x', v[0])).multiply(qAx('y', v[1])).multiply(qAx('z', v[2]));
            const fore = v => qf.multiply(qAx('x', v[3])).multiply(qAx('y', v[4])).multiply(qAx('z', v[5]));
            const a = P.bones.get('mixamorig:' + nm + 'Arm'), f = P.bones.get('mixamorig:' + nm + 'ForeArm');
            if (a) a.rotationQuaternion = B.Quaternion.Slerp(arm(A.hold), arm(A.up), k);
            if (f) f.rotationQuaternion = B.Quaternion.Slerp(fore(A.hold), fore(A.up), k);
        });
    }
    function handsMid(P) {
        const at = (b) => { const a = []; let n = b; while (n) { a.unshift(n); n = n.parent; } a.forEach(x => x.computeWorldMatrix(true)); return b.getAbsolutePosition().clone(); };
        const l = P.bones.get('mixamorig:LeftHand'), r = P.bones.get('mixamorig:RightHand');
        if (!l || !r) return null;
        const a = at(l), b = at(r);
        return { a, b, mid: a.add(b).scale(0.5) };
    }
    function stdMat(name, hex, em, spec) {
        const B = S.B, m = new B.StandardMaterial(name, S.scene);
        m.diffuseColor = B.Color3.FromHexString(hex); m.emissiveColor = em ? B.Color3.FromHexString(em) : new B.Color3(0, 0, 0);
        m.specularColor = new B.Color3(spec || 0.05, spec || 0.05, spec || 0.05); m.backFaceCulling = false; return m;
    }
    const qz = (name, x0, x1, y0, y1, z, m) => { const g = geo(); gQuad(g, [x1, y0, z], [x0, y0, z], [x0, y1, z], [x1, y1, z], [1, 0], [0, 0], [0, 1], [1, 1]); return toMesh(name, g, m, true); };
    const bxz = (name, cx, cy, cz, sx, sy, sz, m) => { const g = geo(); gBox(g, cx, cy, cz, sx, sy, sz); return faceNormals(toMesh(name, g, m, true)); };
    function playerModelFor(name, position) {
        let h = 0; const s = String(name || 'x'); for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
        return { model: position === 'GB' ? GK_FOR.H : OUTFIELD_MODELS[h % OUTFIELD_MODELS.length], h };
    }
    // fiche du visage d'un joueur connu par son nom (même fiche que son portrait)
    function lookByName(name, club) { try { return window.playerLook ? window.playerLook(name, club) : null; } catch (e) { return null; } }
    // un joueur dans le maillot de son club
    async function kitPlayer(tag, club, name, position) {
        const look = lookByName(name, club), model = look && position !== 'GB' ? headModel(look, look.body) : playerModelFor(name, position).model;
        if (!S.containers[model]) S.containers[model] = await loadContainer(ROOT + 'personnages/match/' + model + '.glb', model);
        const P = makePlayer(tag, model, position === 'GB'); P.holder.setEnabled(false);      // caché tant que sa tenue se prépare : sinon il apparaît bras en croix au milieu de la scène
        const band = nameBand(name, club);
        const hex = position !== 'GB' ? kitHex(club, false, false) : null, sh = hex ? shortsHex(club, false) : null;
        if (hex || band || look) { try { const m = (await teamMaterial(model, hex, sh, look ? 0 : band, hex ? kitPat(club, false) : '', look)).mat; P.meshes.forEach(x => { x.material = m; }); if (look) { shed(P); putHair(P, look, await scalpOf(model), m); } } catch (e) {} }
        P.holder.setEnabled(true); return P;
    }
    // panneau de texte (écran géant, plaques)
    function textTex(name, w, h, draw) {
        const t = new S.B.DynamicTexture(name, { width: w, height: h }, S.scene, true);
        const c = t.getContext(); draw(c, w, h); t.update(true); return t;
    }
    function audience(rows, cols, z0, zStep, xStep, y0) {
        const chair = stdMat('audChair', '#1f2937', '#0a0e17', 0.15);
        for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) {
            const x = (q - (cols - 1) / 2) * xStep + (r % 2 ? xStep / 2 : 0) + (Math.random() - 0.5) * 0.12, z = z0 - r * zStep, y = y0 + r * 0.18;
            bxz('audCh' + r + '_' + q, x, y - 0.45, z - 0.2, 0.5, 0.7, 0.06, chair);
            person3D('aud' + r + '_' + q, x, y - 0.8, z, { yaw: (Math.random() - 0.5) * 0.3 });
        }
    }
    // squelette commun : moteur, prêt de S, horloge, boucle, saut
    async function cineRun(container, setup, opts) {
        opts = opts || {};
        if (!container || !webglOK() || IN.engine) return false;
        try { await ensureBabylon(); } catch (e) { return false; }
        if (!container.isConnected) return false;
        const { B, lowEnd, canvas, engine, scene } = cineEngine(container);
        IN.engine = engine;
        scene.clearColor = B.Color4.FromHexString(opts.clear || '#0a0e17ff');
        const cam = new B.FreeCamera('ciCam', new B.Vector3(0, 1.6, -5), scene);
        cam.fov = opts.fov || 0.7; cam.minZ = 0.1; cam.maxZ = opts.far || 400;
        const hemi = new B.HemisphericLight('ciHemi', new B.Vector3(0.2, 1, -0.3), scene); hemi.intensity = opts.hemi != null ? opts.hemi : 0.62;
        hemi.groundColor = B.Color3.FromHexString('#111827');
        const sun = new B.DirectionalLight('ciSun', new B.Vector3(0.25, -0.6, 1), scene); sun.intensity = opts.sun != null ? opts.sun : 1.0;
        const clock = { vt: performance.now(), scale: 1 };
        const unlend = lendScene(B, canvas, engine, scene, cam, Object.assign({ hemi, sun, lowEnd, quality: 'far', nowFn: () => clock.vt, teams: { home: opts.home || null, away: opts.away || null } }, opts.lend || {}));
        let ro = null;
        const restore = () => {
            try { ro && ro.disconnect(); } catch (e) {}
            freeEngine(engine);
            try { canvas.remove(); } catch (e) {}
            unlend(); IN.engine = null; IN.skip = null; IN.loop = null; IN.fakeNow = null;
        };
        const cue = (n, d) => { try { opts.onCue && opts.onCue(n, d); } catch (e) {} };
        let step;
        try { step = await setup({ B, scene, cam, hemi, sun, lowEnd, cue, clock }); }
        catch (e) { console.warn('[Scène 3D]', e); restore(); return false; }
        if (!container.isConnected || !step) { restore(); return false; }
        return new Promise(resolve => {
            let t0 = 0, last = 0, done = false;
            const finish = () => { if (done) return; done = true; cue('end'); setTimeout(() => { restore(); resolve(true); }, 450); };
            IN.skip = finish;
            const loopFn = () => {
                const nowT = IN.fakeNow != null ? IN.fakeNow : performance.now();
                if (!t0) { t0 = nowT; last = nowT; clock.vt = nowT; }
                const dt = Math.min(0.05, (nowT - last) / 1000) * (clock.scale || 1); last = nowT; clock.vt += dt * 1000;
                const T = (clock.vt - t0) / 1000;
                for (let i = S.timers.length - 1; i >= 0; i--) if (clock.vt >= S.timers[i].at) { const fn = S.timers[i].fn; S.timers.splice(i, 1); try { fn(); } catch (e) {} }
                let r; try { r = step(T, dt); } catch (e) { console.warn('[Scène 3D] image', e); r = 'end'; }
                if (canvas.clientWidth && canvas.clientHeight) scene.render();
                if (r === 'end') finish();
            };
            IN.loop = loopFn;
            engine.runRenderLoop(loopFn);
            if (window.ResizeObserver) { ro = new ResizeObserver(() => engine.resize()); ro.observe(container); }
        });
    }
    const ease3 = u => u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u);
    const lerp3 = (a, b, u) => a + (b - a) * u;
    function flashPoints(n, area) {
        const out = [];
        for (let k = 0; k < n; k++) {
            const f = S.B.CreateSphere('fl' + k, { diameter: 0.07, segments: 6 }, S.scene);
            f.material = flatMat('flM' + k, 1, 1, 1); f.position.set((Math.random() - 0.5) * area.w, area.y + Math.random() * 0.3, area.z - Math.random() * area.d); f.setEnabled(false); out.push(f);
        }
        return { burst: (c) => { for (let i = 0; i < c; i++) { const f = out[(Math.random() * out.length) | 0]; if (f) { f.setEnabled(true); setTimeout(() => f.setEnabled(false), 70); } } } };
    }

    // ── 1. GALA DES TROPHÉES / JOUEUR DU MOIS ──
    // info : { title, items: [{ label, name, club, position }], onCue }
    async function awardStage(container, info) {
        info = info || {};
        let players = [], cups = [], screen = null, fl = null;
        return cineRun(container, async ({ B, scene, cam, cue }) => {
            await Promise.all([loadLib('anim_football'), loadLib('anim_coach').catch(() => null)]);
            S.ready = true;
            const floor = stdMat('agFloor', '#111827', '#0a0e17', 0.35), stage = stdMat('agStage', '#1f2937', '#111827', 0.2);
            bxz('agFloorM', 0, -0.05, 0, 30, 0.1, 30, floor);
            hall({ z: 3.8, w: 9, h: 7, club: ((info.items || [])[0] || {}).club, spots: 7, trussZ: 1.2 });
            bxz('agScrFrame', 0, 2.85, 3.66, 8.7, 3.6, 0.08, stdMat('agScrFrameM', '#0a0e17', null, 0.4));
            bxz('agStageM', 0, 0.25, 2.2, 8, 0.5, 3, stage);
            bxz('agStrip', 0, 0.48, 0.69, 8.02, 0.04, 0.02, flatMat('agOr', 0.976, 0.451, 0.086));
            const drawScreen = (lab, sub) => (c, w, h) => {
                const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#111827'); g.addColorStop(1, '#0a0e17'); c.fillStyle = g; c.fillRect(0, 0, w, h);
                c.fillStyle = '#f97316'; c.fillRect(0, h - 10, w, 10);
                c.textAlign = 'center'; c.textBaseline = 'middle';
                c.fillStyle = '#fb923c'; c.font = '700 34px Inter, Arial, sans-serif'; c.fillText(String(info.title || '').toUpperCase(), w / 2, 70);
                c.fillStyle = '#ffffff'; let fs = 120; c.font = '700 ' + fs + 'px Teko, Impact, sans-serif';
                const L = String(lab || '').toUpperCase(); while (c.measureText(L).width > w - 80 && fs > 40) { fs -= 6; c.font = '700 ' + fs + 'px Teko, Impact, sans-serif'; }
                c.fillText(L, w / 2, h / 2 + 10);
                c.fillStyle = '#cbd5e1'; c.font = '600 30px Inter, Arial, sans-serif'; c.fillText(sub || '', w / 2, h - 60);
            };
            screen = textTex('agScreen', 1024, 400, drawScreen('', ''));
            qz('agScreenQ', -4.2, 4.2, 1.2, 4.5, 3.6, texMat('agScreenM', screen, 1));
            audience(3, 9, -2.6, 0.9, 0.8, 0.55);          // public assis : il ne masque pas l'estrade
            fl = flashPoints(10, { w: 7, y: 0.85, z: -2.4, d: 2.4 });
            for (let i = 0; i < (info.items || []).length; i++) {
                const it = info.items[i];
                const P = await kitPlayer('ag' + i, it.club, it.name, it.position);
                P.holder.setEnabled(false); P.holder.position.set(-3.6, 0.5, 2.2); P.holder.rotation.y = Math.PI / 2;
                players.push(P);
                const cup = buildTrophy(it.kind || 'league'); cup.scaling.setAll(0.9); cup.setEnabled(false); cups.push(cup);
            }
            tunePlayerMats();
            let cur = -1, at = 0;
            const ITEM = 6.2;
            return (T, dt) => {
                const i = Math.floor(T / ITEM), u = T - i * ITEM;
                if (i >= players.length) { if (T > players.length * ITEM + 0.8) return 'end'; return; }
                const P = players[i], cup = cups[i], it = info.items[i];
                if (i !== cur) {
                    if (cur >= 0) { players[cur].holder.setEnabled(false); cups[cur].setEnabled(false); }
                    cur = i; at = T;
                    const c = screen.getContext(); drawScreen(it.label, it.name + ' · ' + it.club)(c, 1024, 400); screen.update(true);
                    P.holder.setEnabled(true); cup.setEnabled(true);
                    play(P, has('walk') ? 'walk' : 'jog_forward', true, 1, 0.1);
                    cue('item', i);
                    try { if (typeof SFX !== 'undefined') SFX.applause(0.7); } catch (e) {}
                }
                // il traverse l'estrade, se tourne vers la salle, reçoit le trophée et le brandit
                if (u < 2.2) { const k = ease3(u / 2.2); P.holder.position.x = lerp3(-3.6, 0, k); P.holder.rotation.y = Math.PI / 2; }
                else if (!P.posed) { setPose(P, 'stand'); P.holder.rotation.y = Math.PI; P.holder.position.x = 0; fl.burst(3); }
                if (P.posed) {
                    const k = ease3(clamp((u - 3.0) / 1.0, 0, 1));
                    gripArms(P, k);
                    const hm = handsMid(P);
                    if (hm) cup.position.set(hm.mid.x, hm.mid.y - lerp3(0.425, 0.04, k), hm.mid.z);
                    if (u > 3.9 && u < 4.0) { fl.burst(5); try { SFX.applause(1); } catch (e) {} }
                    if (Math.random() < 0.05) fl.burst(1);
                } else { cup.position.set(1.2, 0.5, 1.6); }
                stepFade(P, dt);
                // caméra : salle → plan taille → contre-plongée au moment où il brandit
                let p, l;
                if (u < 2.2) { p = new B.Vector3(lerp3(1.8, 0.8, u / 2.2), 2.1, -4.4); l = new B.Vector3(P.holder.position.x * 0.6, 1.5, 2.2); }
                else if (u < 3.6) { p = new B.Vector3(0.4, 1.9, -1.6); l = new B.Vector3(0, 1.75, 2.2); }
                else { const k = ease3((u - 3.6) / 1.2); p = new B.Vector3(lerp3(0.4, -0.5, k), lerp3(1.9, 1.1, k), lerp3(-1.6, -0.9, k)); l = new B.Vector3(0, lerp3(1.75, 2.25, k), 2.2); }
                cam.position.copyFrom(p); cam.setTarget(l);
            };
        }, { onCue: info.onCue, fov: 0.72 });
    }

    // ── 2. VESTIAIRE ──
    // info : { club, players: [{ name, position, mood }], mode: 'talk' | 'tour' | 'single', onCue }
    const LOCK = { answer: null };
    function lockerAnswer(gesture, reaction) { if (LOCK.answer) LOCK.answer(gesture, reaction); }
    async function lockerRoom(container, info) {
        info = info || {};
        let coach = null, seated = [];
        return cineRun(container, async ({ B, scene, cam, cue }) => {
            let base = '#f97316', acc = '#ffffff';
            try { const k = clubKit(info.club, false); base = k.base || base; acc = k.accent || k.trim || acc; } catch (e) {}
            // sol carrelé
            const tiles = tileTex('lkTiles', 8, '#1f2937', '#111827'); tiles.uScale = tiles.vScale = 4;
            const fl = B.CreateGround('lkFloor', { width: 14, height: 14 }, scene); fl.material = texMat('lkFloorM', tiles, 0.9); fl.material.specularColor = new B.Color3(0.25, 0.25, 0.25);
            const wall = stdMat('lkWall', '#111827', '#0a0e17', 0.05);
            qz('lkBack', -6, 6, 0, 3.4, 3.4, wall);
            qz('lkCeil', -6, 6, 3.4, 3.4, -2.6, wall);
            { const st = tileTex('lkSideT', 8, '#475569', '#334155'); st.uScale = 3; st.vScale = 2;
              const band = textTex('lkSideB', 512, 64, (c, w, h) => { c.fillStyle = base; c.fillRect(0, 0, w, h); c.fillStyle = '#f97316'; c.fillRect(0, h - 6, w, 6); });
              [-1, 1].forEach(sd => { const x = sd * 6, g = geo(); gQuad(g, [x, 0, -2.6], [x, 0, 3.4], [x, 3.4, 3.4], [x, 3.4, -2.6], [0, 0], [1, 0], [1, 1], [0, 1]); toMesh('lkSide' + sd, g, texMat('lkSideM' + sd, st, 0.7), true);
                  const g2 = geo(); gQuad(g2, [x - sd * 0.01, 2.6, -2.6], [x - sd * 0.01, 2.6, 3.4], [x - sd * 0.01, 2.8, 3.4], [x - sd * 0.01, 2.8, -2.6], [0, 0], [1, 0], [1, 1], [0, 1]); toMesh('lkSideBd' + sd, g2, texMat('lkSideBM' + sd, band, 1), true);
                  // patères avec serviettes
                  for (let k = 0; k < 4; k++) { const z = -1.6 + k * 1.2; bxz('lkTow' + sd + k, x - sd * 0.06, 1.45, z, 0.06, 0.6, 0.34, stdMat('lkTowM' + sd + k, k % 2 ? '#e2e8f0' : base, null, 0.1)); } }); }
            { const g = geo(); gQuad(g, [-6, 3.4, -2.6], [6, 3.4, -2.6], [6, 3.4, 3.4], [-6, 3.4, 3.4]); toMesh('lkCeilQ', g, stdMat('lkCeilM', '#0a0e17', null, 0.02), true); }
            // casiers ouverts en bois : un maillot suspendu par joueur, son nom au-dessus
            const woodM = texMat('lkWoodM', woodTex('lkWood', 256, 256, false), 0.95), backM = texMat('lkWoodD', woodTex('lkWoodDk', 256, 256, true), 0.8);
            const roster = (info.players || []).slice(0, 11);
            const jersey = (k, nm, num) => textTex('lkJer' + k, 256, 300, (c, w, h) => {
                c.clearRect(0, 0, w, h); c.fillStyle = base;
                c.beginPath(); c.moveTo(70, 30); c.lineTo(104, 20); c.quadraticCurveTo(128, 34, 152, 20); c.lineTo(186, 30); c.lineTo(240, 86); c.lineTo(206, 118); c.lineTo(190, 104);
                c.lineTo(190, 290); c.lineTo(66, 290); c.lineTo(66, 104); c.lineTo(50, 118); c.lineTo(16, 86); c.closePath(); c.fill();
                const g = c.createLinearGradient(0, 0, w, 0); g.addColorStop(0, 'rgba(0,0,0,0.28)'); g.addColorStop(0.5, 'rgba(255,255,255,0.06)'); g.addColorStop(1, 'rgba(0,0,0,0.28)'); c.fillStyle = g; c.fill();
                c.fillStyle = acc; c.textAlign = 'center'; c.textBaseline = 'middle';
                fitText(c, String(nm || '').split(' ').pop().toUpperCase(), 128, 92, 120, 26, 800, 'Inter, Arial, sans-serif');
                c.font = '700 120px Teko, Impact, sans-serif'; c.fillText(String(num), 128, 196);
            });
            const plate = (k, nm, num) => textTex('lkPl' + k, 256, 48, (c, w, h) => { c.fillStyle = '#0a0e17'; c.fillRect(0, 0, w, h); c.fillStyle = '#f97316'; c.fillRect(0, 0, 44, h);
                c.fillStyle = '#0a0e17'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '700 34px Teko, Impact, sans-serif'; c.fillText(String(num), 22, 26);
                c.fillStyle = '#e2e8f0'; c.textAlign = 'left'; fitText(c, String(nm || '').toUpperCase(), 54, 25, 192, 22, 700, 'Inter, Arial, sans-serif'); });
            const rod = stdMat('lkRod', '#94a3b8', null, 0.6);
            for (let i = 0; i < 11; i++) {
                const x = -5 + i * 1.0, o = roster[i] || {}, num = o.num || (i + 1), nm = o.name || '';
                bxz('lkSide' + i, x - 0.48, 1.25, 3.1, 0.05, 2.5, 0.56, woodM);
                bxz('lkBot' + i, x, 0.2, 3.1, 0.96, 0.4, 0.56, woodM);
                bxz('lkShelf' + i, x, 2.05, 3.05, 0.96, 0.04, 0.5, woodM);
                bxz('lkTop' + i, x, 2.45, 3.1, 0.96, 0.1, 0.56, woodM);
                qz('lkBk' + i, x - 0.46, x + 0.46, 0.4, 2.4, 3.36, backM);
                const g = geo(); gTube(g, [x - 0.38, 1.92, 3.12], [x + 0.38, 1.92, 3.12], 0.012, 6); toMesh('lkRodT' + i, g, rod, true);
                if (i % 5 !== 4 || nm) { const jq = qz('lkJ' + i, x - 0.36, x + 0.36, 1.02, 1.9, 3.18, texMat('lkJM' + i, jersey(i, nm, num), 1, true)); jq.rotation.y = 0; }
                qz('lkP' + i, x - 0.42, x + 0.42, 2.18, 2.34, 2.81, texMat('lkPM' + i, plate(i, nm || '—', num), 1));
            }
            bxz('lkSideEnd', 5.48, 1.25, 3.1, 0.05, 2.5, 0.56, woodM);
            const plateTex = textTex('lkPlate', 1024, 64, (c, w, h) => { c.fillStyle = base; c.fillRect(0, 0, w, h); c.fillStyle = acc; c.fillRect(0, h * 0.4, w, h * 0.2); });
            qz('lkStripe', -5.5, 5.5, 2.52, 2.62, 2.81, texMat('lkStripeM', plateTex, 1.1));
            const crestT = new B.DynamicTexture('lkCrest', { width: 256, height: 280 }, scene, true);
            const dc = (im) => { const c = crestT.getContext(); c.clearRect(0, 0, 256, 280); c.fillStyle = '#0a0e17'; c.fillRect(0, 0, 256, 280); if (im) c.drawImage(im, 28, 20, 200, 220); crestT.update(true); };
            dc(null); crestImage(info.club, im => { if (im) dc(im); });
            qz('lkCrestQ', -0.45, 0.45, 2.68, 3.32, 3.0, texMat('lkCrestM', crestT, 1));
            // spots au plafond : disques lumineux + halo
            for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) {
                const d = B.CreateDisc('lkSpot' + i + j, { radius: 0.09, tessellation: 16 }, scene); d.rotation.x = Math.PI / 2; d.position.set(-4.5 + i * 1.8, 3.38, 0.4 + j * 2);
                d.material = flatMat('lkSpotM' + i + j, 1, 0.95, 0.85);
                try { halo(-4.5 + i * 1.8, 3.3, 0.4 + j * 2, 0.9, 0.35); } catch (e) {}
            }
            const pl = new B.PointLight('lkPL', new B.Vector3(0, 3.0, 2.2), scene); pl.intensity = 0.55; pl.range = 7; pl.diffuse = B.Color3.FromHexString('#ffe7c2');
            // mur d'en face : le tableau tactique derrière le coach
            { const ft = textTex('lkFrontT', 2048, 580, (c, w, h) => {
                  c.fillStyle = '#111827'; c.fillRect(0, 0, w, h);
                  c.fillStyle = '#4a2d1c'; c.fillRect(0, h * 0.7, w, h * 0.3); for (let x = 0; x < w; x += 96) { c.fillStyle = 'rgba(0,0,0,0.3)'; c.fillRect(x, h * 0.7, 4, h * 0.3); }
                  c.fillStyle = base; c.fillRect(0, h * 0.7 - 10, w, 10); c.fillStyle = '#f97316'; c.fillRect(0, h * 0.7, w, 4);
                  c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = 'rgba(249,115,22,0.9)'; c.font = '700 64px Teko, Impact, sans-serif';
                  c.fillText((typeof window.t === 'function' ? window.t('UNE ÉQUIPE · UN OBJECTIF') : 'UNE ÉQUIPE · UN OBJECTIF'), w * 0.5, h * 0.09);
                  c.fillStyle = 'rgba(226,232,240,0.5)'; c.font = '700 40px Teko, Impact, sans-serif';
                  c.fillText((typeof window.t === 'function' ? window.t('TRAVAIL · RESPECT · VICTOIRE') : 'TRAVAIL · RESPECT · VICTOIRE'), w * 0.5, h * 0.62);
                  // horloge
                  const cx = w * 0.84, cy = h * 0.32; c.fillStyle = '#e2e8f0'; c.beginPath(); c.arc(cx, cy, 60, 0, Math.PI * 2); c.fill(); c.fillStyle = '#0a0e17'; c.beginPath(); c.arc(cx, cy, 52, 0, Math.PI * 2); c.fill();
                  c.strokeStyle = '#e2e8f0'; c.lineWidth = 5; c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx, cy - 38); c.moveTo(cx, cy); c.lineTo(cx + 26, cy + 10); c.stroke();
                  // fanion du club et calendrier
                  c.fillStyle = base; c.beginPath(); c.moveTo(w * 0.12, h * 0.18); c.lineTo(w * 0.18, h * 0.18); c.lineTo(w * 0.15, h * 0.5); c.closePath(); c.fill();
                  c.fillStyle = '#1f2937'; c.fillRect(w * 0.22, h * 0.2, 150, 170); c.fillStyle = '#f97316'; c.fillRect(w * 0.22, h * 0.2, 150, 30);
                  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { c.fillStyle = (i + j) % 3 ? '#334155' : '#e2e8f0'; c.fillRect(w * 0.22 + 14 + i * 34, h * 0.2 + 44 + j * 30, 24, 20); }
              });
              qz('lkFront', -6, 6, 0, 3.4, -2.6, texMat('lkFrontM', ft, 0.95)); }
            const board = textTex('lkBoard', 512, 300, (c, w, h) => {
                c.fillStyle = '#e2e8f0'; c.fillRect(0, 0, w, h); c.strokeStyle = '#334155'; c.lineWidth = 3;
                c.strokeRect(30, 25, w - 60, h - 50); c.beginPath(); c.moveTo(w / 2, 25); c.lineTo(w / 2, h - 25); c.stroke();
                c.beginPath(); c.arc(w / 2, h / 2, 34, 0, Math.PI * 2); c.stroke();
                const dot = (x, y, col) => { c.fillStyle = col; c.beginPath(); c.arc(x, y, 9, 0, Math.PI * 2); c.fill(); };
                [[80, 150], [150, 70], [150, 130], [150, 190], [150, 240], [230, 90], [230, 150], [230, 210], [320, 110], [320, 190], [400, 150]].forEach(([x, y]) => dot(x, y, base));
                c.strokeStyle = '#f97316'; c.lineWidth = 4; c.beginPath(); c.moveTo(230, 150); c.quadraticCurveTo(300, 60, 400, 120); c.stroke();
                c.beginPath(); c.moveTo(392, 108); c.lineTo(404, 122); c.lineTo(388, 126); c.stroke();
            });
            qz('lkBoardQ', -1.3, 1.3, 1.0, 2.5, -2.58, texMat('lkBoardM', board, 0.95));
            const bench = texMat('lkBench', woodTex('lkBenchW', 256, 64, false), 1);
            bxz('lkBenchM', 0, 0.22, 2.35, 11, 0.44, 0.5, bench);
            await Promise.all([loadLib('anim_football'), loadLib('anim_coach').catch(() => null)]);
            S.ready = true;
            const list = (info.players || []).slice(0, info.mode === 'single' ? 1 : 9);
            for (let i = 0; i < list.length; i++) {
                const o = list[i], P = await kitPlayer('lk' + i, info.club, o.name, o.position);
                const x = info.mode === 'single' ? 0.6 : (i - (list.length - 1) / 2) * 1.05;
                P.holder.position.set(x, 0, 2.3); P.holder.rotation.y = Math.PI;
                setPose(P, 'sit');
                P.holder.position.y = SEAT_TOP - SIT_DROP * P.holder.scaling.y;
                P.mood = o.mood; seated.push(P);
            }
            S.containers['staff:coach_costume'] = await loadContainer(ROOT + 'staff/coach_costume.glb');
            coach = makePlayer('lkCoach', 'staff:coach_costume', false);
            coach.holder.position.set(info.mode === 'single' ? -0.5 : 0, 0, 0.4); coach.holder.rotation.y = 0;
            play(coach, has('co_standing_idle') ? 'co_standing_idle' : 'soccer_idle', true, 1, 0.01);
            if (info.mode === 'tour') coach.holder.setEnabled(false);
            tunePlayerMats();
            let phase = info.mode === 'tour' ? 'tour' : 'wide', phaseAt = 0, gest = [], gi = 0, gUntil = 0, reactAt = 0, reaction = null, ended = false;
            LOCK.answer = (g, r) => {
                if (phase === 'answer') return;
                phase = 'answer'; phaseAt = -1;
                const G = { calm: ['co_talking', 'co_acknowledging'], fire: ['co_angry_gesture', 'co_pointing', 'co_talking'], praise: ['co_happy_hand_gesture', 'co_talking'],
                    firm: ['co_pointing', 'co_dismissing_gesture'], listen: ['co_head_nod_yes', 'co_talking'] };
                gest = (G[g] || G.calm).filter(has); gi = 0; gUntil = 0; reaction = r || 'clap'; reactAt = 0;
                cue('answer', g);
            };
            return (T, dt) => {
                if (phaseAt < 0) phaseAt = T;
                const P = T - phaseAt;
                if (phase === 'wide' && P > 2.2) { phase = 'ask'; phaseAt = T; cue('question'); if (has('co_talking')) play(coach, 'co_talking', true, 1, 0.3); }
                if (phase === 'answer') {
                    if (gi < gest.length && S.nowFn() >= gUntil) { const g = getGroup(coach, gest[gi]); play(coach, gest[gi], false, 1, 0.25); gUntil = S.nowFn() + (g ? clipSeconds(g) * 1000 - 150 : 2000); gi++; }
                    if (!reactAt && P > 2.4) {
                        reactAt = T;
                        const list = reaction === 'head' ? ['co_shaking_head_no', 'co_annoyed_head_shake'] : reaction === 'up' ? ['co_being_cocky', 'co_happy_hand_gesture'] : ['co_head_nod_yes', 'co_acknowledging', 'co_happy_hand_gesture'];
                        const ok = list.filter(has);
                        seated.forEach((x, i) => { if (!ok.length) return; clearPose(x); x.holder.position.y = 0; x.holder.position.z = 2.0; play(x, ok[i % ok.length], true, 0.9 + Math.random() * 0.2, 0.35); });
                        cue('react', reaction); try { if (reaction !== 'head') SFX.applause(0.5); } catch (e) {}
                    }
                    seated.forEach(x => stepFade(x, dt));
                    if (P > 6.5 && !ended) { ended = true; cue('tap'); }
                    if (P > 9) return 'end';
                }
                if (phase === 'tour' && T > 7.5) return 'end';
                stepFade(coach, dt);
                // caméra
                const cx = coach.holder.position.x;
                let p, l;
                if (phase === 'tour') { const u = ease3(T / 7.5); p = new B.Vector3(lerp3(-3.5, 3.5, u), 1.5, -0.6); l = new B.Vector3(lerp3(-2.5, 2.5, u), 0.9, 2.3); }
                else if (phase === 'wide') { const u = ease3(P / 2.2); p = new B.Vector3(lerp3(2.6, 1.6, u), 1.75, lerp3(-2.6, -1.8, u)); l = new B.Vector3(0, 1.0, 2.0); }
                else if (phase === 'ask') { p = new B.Vector3(cx + 1.1, 1.3, 2.1); l = new B.Vector3(cx - 0.2, 1.6, 0.0); }
                else if (P < 2.4) { p = new B.Vector3(cx + 0.55, 1.5, 1.6); l = new B.Vector3(cx, 1.6, 0.4); }
                else if (info.mode === 'single') { const sx = seated[0] ? seated[0].holder.position.x : 0.6; p = new B.Vector3(sx - 0.9, 1.15, 1.1); l = new B.Vector3(sx, 0.95, 2.3); }
                else { const u = ease3((P - 2.4) / 4); p = new B.Vector3(lerp3(-2.6, 2.6, u), 1.2, 0.7); l = new B.Vector3(lerp3(-2.2, 2.2, u), 0.85, 2.3); }
                cam.position.copyFrom(p); cam.setTarget(l);
            };
        }, { onCue: info.onCue, fov: 0.78, home: info.club });
    }

    // ── 3. ENTRAÎNEMENT ──
    // info : { club, focus: 'finishing' | 'passing' | 'pace' | 'defending' | 'general', players: [{ name, position }], onCue }
    async function training(container, info) {
        info = info || {};
        const crew = [];
        return cineRun(container, async ({ B, scene, cam, cue }) => {
            S.condInfo = { weather: 'clear', capacity: 3000, name: "Centre d'entraînement", fill: 0.05 };
            S.teams = { home: info.club, away: info.club };
            try { buildFx(); } catch (e) {}
            rebuildDecor();
            try { buildGoals(); } catch (e) {}
            await loadLib('anim_football'); await loadLib('anim_goalkeeper').catch(() => null);
            S.ready = true;
            buildBall(); S.ball.scaling.setAll(0.7); S.ring.isVisible = false;
            const list = (info.players || []).slice(0, 8);
            for (let i = 0; i < list.length; i++) crew.push(await kitPlayer('tr' + i, info.club, list[i].name, list[i].position === 'GB' ? 'DEF' : list[i].position));
            const gk = await kitPlayer('trGK', info.club, 'gk', 'GB');
            tunePlayerMats();
            // cônes orange
            const coneM = flatMat('trCone', 0.976, 0.451, 0.086);
            for (let k = 0; k < 10; k++) { const m = latheMesh('cone' + k, [[0, 0], [0.12, 0], [0.02, 0.28], [0, 0.28]], 8, coneM); m.position.set(-6 + k * 1.5, 0, -6); }
            const focus = info.focus || 'general';
            const GX = PITCH_W / 2;
            // mannequins de mur (orange AECM) devant le but, comme à l'entraînement des coups francs
            const manM = stdMat('trMan', '#f97316', '#7c2d12', 0.2), poleM = stdMat('trPole', '#f97316', '#7c2d12', 0.3), poleW = stdMat('trPoleW', '#e2e8f0', null, 0.3);
            for (let k = 0; k < 4; k++) {
                const z = -1.2 + k * 0.62, x = GX - 18.3;
                const b = latheMesh('trManB' + k, [[0, 0], [0.13, 0], [0.14, 0.75], [0.17, 0.95], [0.23, 1.32], [0.2, 1.42], [0.07, 1.47], [0.06, 1.52], [0, 1.52]], 12, manM); b.scaling.z = 0.45; b.position.set(x, 0, z); b.material = manM;
                const h = B.CreateSphere('trManH' + k, { diameter: 0.26, segments: 10 }, scene); h.position.set(x, 1.64, z); h.material = manM; h.scaling.set(0.9, 1.1, 0.9);
                const st = latheMesh('trManS' + k, [[0, 0], [0.25, 0], [0.25, 0.05], [0, 0.05]], 12, poleW); st.position.set(x, 0, z); st.material = poleW;
            }
            // piquets de slalom
            for (let k = 0; k < 8; k++) { const g = geo(); gTube(g, [-14 + k * 1.4, 0, -10], [-14 + k * 1.4, 1.6, -10], 0.02, 6); toMesh('trPoleT' + k, g, k % 2 ? poleM : poleW, true); }
            // ballons éparpillés et sac à ballons
            const ballM = stdMat('trBall', '#e2e8f0', '#334155', 0.4);
            for (let k = 0; k < 9; k++) { const b = B.CreateSphere('trBl' + k, { diameter: 0.15, segments: 8 }, scene); b.position.set(GX - 24 + Math.random() * 4, 0.075, -3 + Math.random() * 6); b.material = ballM; }
            // mini-buts
            const mg = geo(); [[-30, -8], [-30, 8]].forEach(([x, z]) => { gTube(mg, [x, 0, z - 0.9], [x, 0.9, z - 0.9], 0.03, 6); gTube(mg, [x, 0, z + 0.9], [x, 0.9, z + 0.9], 0.03, 6); gTube(mg, [x, 0.9, z - 0.9], [x, 0.9, z + 0.9], 0.03, 6); });
            toMesh('trMini', mg, poleW, true);
            // l'entraîneur en survêtement au bord du terrain
            try {
                S.containers['staff:coach_survet'] = await loadContainer(ROOT + 'staff/coach_survet.glb');
                await loadLib('anim_coach').catch(() => null);
                const co = makePlayer('trCoach', 'staff:coach_survet', false);
                co.holder.position.set(focus === 'finishing' ? GX - 26 : -16, 0, focus === 'passing' ? -7 : 4); co.holder.rotation.y = Math.PI * 0.8;
                play(co, has('co_pointing') ? 'co_pointing' : has('co_standing_idle') ? 'co_standing_idle' : 'soccer_idle', true, 1, 0.01);
                crew.coach = co;
            } catch (e) {}
            gk.holder.position.set(GX - 0.6, 0, 0); gk.holder.rotation.y = -Math.PI / 2; play(gk, has('gk_idle') ? 'gk_idle' : 'soccer_idle', true, 1, 0.01);
            crew.forEach((P, i) => {
                if (focus === 'finishing') { P.x = GX - 22 - i * 1.2; P.z = 0; P.yaw = Math.PI / 2; }
                else if (focus === 'passing') { const a = i / crew.length * Math.PI * 2; P.x = Math.cos(a) * 5; P.z = Math.sin(a) * 5; P.yaw = Math.atan2(-P.x, -P.z); }
                else { P.x = -20; P.z = -6 + i * 1.7; P.yaw = Math.PI / 2; }
                P.holder.position.set(P.x, 0, P.z); P.holder.rotation.y = P.yaw; play(P, 'soccer_idle', true, 1, 0.01);
            });
            cue('start', focus);
            let ball = { from: null, to: null, t0: 0, dur: 1 }, passer = 0, shooter = 0, next = 0.6;
            const BY = 0.11;
            const fly = (from, to, dur, peak) => { ball = { from, to, t0: S.nowFn(), dur: dur * 1000, peak: peak || 0 }; };
            return (T, dt) => {
                const now = S.nowFn();
                if (focus === 'passing') {
                    if (T > next) {
                        const a = crew[passer], j = (passer + 1 + Math.floor(Math.random() * (crew.length - 1))) % crew.length, b = crew[j];
                        a.yaw = Math.atan2(b.x - a.x, b.z - a.z); a.holder.rotation.y = a.yaw;
                        playOnce(a, has('soccer_pass') ? 'soccer_pass' : 'kick_soccerball', 1.3, { fade: 0.08, max: 900 });
                        fly(new B.Vector3(a.x, BY, a.z), new B.Vector3(b.x, BY, b.z), 0.75, 0);
                        b.yaw = Math.atan2(a.x - b.x, a.z - b.z); b.holder.rotation.y = b.yaw;
                        passer = j; next = T + 1.1;
                    }
                } else if (focus === 'finishing') {
                    if (T > next) {
                        const P = crew[shooter % crew.length];
                        P._run = { t0: T, x0: P.x }; shooter++; next = T + 2.3;
                    }
                    crew.forEach(P => {
                        if (!P._run) return;
                        const u = T - P._run.t0;
                        if (u < 1.0) { P.x = lerp3(P._run.x0, GX - 16, u); play(P, 'jog_forward', true, 1.4, 0.15); }
                        else if (!P._shot) {
                            P._shot = true; playOnce(P, 'kick_soccerball', 1.3, { fade: 0.08 });
                            const tz = (Math.random() - 0.5) * 5.2, goal = Math.random() < 0.65;
                            fly(new B.Vector3(P.x + 0.5, BY, P.z), new B.Vector3(GX + (goal ? 0.6 : -0.2), goal ? 0.4 + Math.random() * 1.6 : 1.2, tz), 0.6, 0.6);
                            schedule(250, () => { const s = tz; /* gardien tourné de -90° : sa droite est le côté z > 0 */ const dive = Math.abs(s) < 0.9 ? 'gk_catch' : pickSide(['gk_diving_save', 'gk_diving_save_2'], s > 0 ? 1 : -1); if (has(dive)) playOnce(gk, dive, 1.1, { fade: 0.08 }); });
                        } else if (u > 1.8) { P.x = GX - 24 - Math.random() * 4; P.z = (Math.random() - 0.5) * 3; P._run = null; P._shot = false; play(P, 'soccer_idle', true, 1, 0.3); }
                        P.holder.position.set(P.x, 0, P.z);
                    });
                } else {
                    // sprints aller-retour entre les cônes
                    crew.forEach((P, i) => {
                        const cyc = (T * 0.55 + i * 0.07) % 2, dir = cyc < 1 ? 1 : -1, u = cyc < 1 ? cyc : cyc - 1;
                        P.x = dir > 0 ? lerp3(-20, 20, ease3(u)) : lerp3(20, -20, ease3(u)); P.yaw = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
                        play(P, 'jog_forward', true, 1.6, 0.25);
                        P.holder.position.set(P.x, 0, P.z); P.holder.rotation.y = P.yaw;
                    });
                }
                if (ball.from) {
                    const u = clamp((now - ball.t0) / ball.dur, 0, 1);
                    const p = B.Vector3.Lerp(ball.from, ball.to, u); p.y += Math.sin(u * Math.PI) * (ball.peak || 0);
                    S.ball.position.copyFrom(p); S.ballShadow.position.set(p.x, 0.02, p.z);
                }
                crew.forEach(P => stepFade(P, dt)); stepFade(gk, dt);
                // caméra : tour lent, puis plan serré sur l'action
                let p, l;
                const c = focus === 'finishing' ? new B.Vector3(GX - 14, 0, 0) : focus === 'passing' ? new B.Vector3(0, 0, 0) : new B.Vector3(0, 0, 0);
                if (T < 5) { const a = -2.2 + T * 0.22; p = new B.Vector3(c.x + Math.sin(a) * 16, 6, c.z + Math.cos(a) * 16); l = new B.Vector3(c.x, 0.8, c.z); }
                else if (T < 10) { const b = S.ball.position; p = new B.Vector3(b.x - 5, 1.6, b.z - 6); l = new B.Vector3(b.x, 0.9, b.z); }
                else { const a = 0.8 + (T - 10) * 0.15; p = new B.Vector3(c.x + Math.sin(a) * 11, 3.2, c.z + Math.cos(a) * 11); l = new B.Vector3(c.x, 1, c.z); }
                cam.position.copyFrom(p); cam.setTarget(l);
                if (T > 13.5 && !crew._tap) { crew._tap = true; cue('tap'); }
                if (T > 22) return 'end';
            };
        }, { onCue: info.onCue, fov: 0.7, far: 1400, home: info.club, away: info.club, clear: '#0a0e17ff' });
    }

    // ── 4. JUBILÉ D'UNE LÉGENDE ──
    // info : { club, legend: { name, position }, mates: [{ name, position }], stadium, capacity, onCue }
    async function jubilee(container, info) {
        info = info || {};
        let L = null; const mates = [];
        return cineRun(container, async ({ B, scene, cam, cue }) => {
            S.condInfo = { weather: 'night', capacity: info.capacity || 15000, name: info.stadium || '', fill: 1 };
            S.teams = { home: info.club, away: info.club };
            try { buildFx(); } catch (e) {}
            rebuildDecor();
            try { buildSurroundings(); } catch (e) {}
            if (S.fx) { (S.fx.flares || []).forEach(f => { try { f.dispose(); } catch (e) {} }); S.fx.flares = []; }
            await Promise.all([loadLib('anim_football'), loadLib('anim_coach').catch(() => null)]);
            S.ready = true;
            L = await kitPlayer('jbL', info.club, info.legend.name, info.legend.position === 'GB' ? 'DEF' : info.legend.position);
            const list = (info.mates || []).slice(0, 12);
            for (let i = 0; i < list.length; i++) {
                const P = await kitPlayer('jb' + i, info.club, list[i].name, list[i].position === 'GB' ? 'DEF' : list[i].position);
                const side = i % 2 ? 1 : -1, k = Math.floor(i / 2);
                P.holder.position.set(-2 - k * 1.4, 0, side * 1.4); P.holder.rotation.y = side > 0 ? Math.PI : 0;
                play(P, pick(['co_happy_hand_gesture', 'co_acknowledging'].filter(has).concat(['soccer_idle'])), true, 0.85 + Math.random() * 0.3, 0.01); mates.push(P);
            }
            tunePlayerMats();
            L.holder.position.set(-12, 0, 0); L.holder.rotation.y = Math.PI / 2;
            play(L, has('walk') ? 'walk' : 'jog_forward', true, 1, 0.01);
            S.decor.cheer = now();
            try { fxSmoke('H', 4); } catch (e) {}
            cue('start');
            let waved = false, fw = 0;
            return (T, dt) => {
                if (T < 7.5) { L.holder.position.x = lerp3(-12, 1.5, T / 7.5); }
                else if (!waved) { waved = true; L.holder.rotation.y = Math.PI; const c = ['co_waving', 'co_happy_hand_gesture'].find(has); if (c) play(L, c, true, 1, 0.3); cue('wave'); try { fxGoal('H'); } catch (e) {} S.decor.cheer = now(); }
                if (T > fw && (S.theme || {}).flood) { fw = T + 2.2; const cols = teamHex('H').concat(['#f97316']);
                    for (let k = 0; k < 3; k++) schedule(k * 300, () => burst({ x: (Math.random() * 2 - 1) * 40, y: 38 + Math.random() * 12, z: 55 + Math.random() * 25, w: 0.2, d: 0.2, cap: 220, burst: 200, add: true,
                        c1: hexColor4(cols[k % cols.length], 1), c2: hexColor4('#ffffff', 1), dead: hexColor4(cols[0], 0), s0: 0.5, s1: 1.1, l0: 1.1, l1: 1.9, dur: 0.2,
                        d1: new B.Vector3(-1, -1, -1), d2: new B.Vector3(1, 1, 1), p0: 9, p1: 15, g: new B.Vector3(0, -4, 0) })); }
                mates.forEach(P => stepFade(P, dt));
                try { updateDecor(); } catch (e) {}
                stepFade(L, dt);
                const x = L.holder.position.x;
                let p, l;
                if (T < 3.5) { p = new B.Vector3(x - 4, 1.7, 0.4); l = new B.Vector3(x + 2, 1.5, 0); }
                else if (T < 7.5) { p = new B.Vector3(x + 3.2, 1.55, -0.3); l = new B.Vector3(x, 1.6, 0); }
                else { const u = ease3((T - 7.5) / 5); p = new B.Vector3(lerp3(x + 2.5, x + 4, u), lerp3(1.6, 9, u), lerp3(-1.5, -14, u)); l = new B.Vector3(x, lerp3(1.6, 3, u), 0); }
                cam.position.copyFrom(p); cam.setTarget(l);
                if (T > 10 && !mates._tap) { mates._tap = true; cue('tap'); }
                if (T > 20) return 'end';
            };
        }, { onCue: info.onCue, fov: 0.72, far: 1400, home: info.club, away: info.club });
    }

    // ── 5. TIRAGE AU SORT ──
    // info : { title, pairs: [[home, away], …], onCue }
    async function cupDraw(container, info) {
        info = info || {};
        return cineRun(container, async ({ B, scene, cam, cue }) => {
            bxz('cdFloor', 0, -0.05, 0, 20, 0.1, 20, stdMat('cdFloorM', '#111827', '#0a0e17', 0.3));
            hall({ z: 2.75, w: 7, h: 6, spots: 5, trussZ: 0.6 });
            bxz('cdScrFrame', 0, 2.6, 2.68, 7.0, 2.25, 0.06, stdMat('cdScrFrameM', '#0a0e17', null, 0.4));
            const scr = textTex('cdScreen', 1024, 300, (c, w, h) => {
                c.fillStyle = '#111827'; c.fillRect(0, 0, w, h); c.fillStyle = '#f97316'; c.fillRect(0, h - 8, w, 8);
                c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff';
                const T0 = String(info.title || '').toUpperCase(); let fs = 96; c.font = '700 96px Teko, Impact, sans-serif';
                while (c.measureText(T0).width > w - 60 && fs > 36) { fs -= 4; c.font = '700 ' + fs + 'px Teko, Impact, sans-serif'; }
                c.fillText(T0, w / 2, h / 2);
            });
            qz('cdScreenQ', -3.4, 3.4, 1.6, 3.6, 2.6, texMat('cdScreenM', scr, 1));
            const ped = stdMat('cdPed', '#1f2937', '#111827', 0.2);
            const glass = new B.StandardMaterial('cdGlass', scene); glass.diffuseColor = B.Color3.FromHexString('#cbd5e1'); glass.alpha = 0.22; glass.specularColor = new B.Color3(0.9, 0.9, 0.9); glass.specularPower = 64; glass.backFaceCulling = false;
            const bowls = [-1.5, 1.5].map((x, i) => {
                bxz('cdPed' + i, x, 0.5, 1.0, 0.7, 1.0, 0.7, ped);
                const b = latheMesh('cdBowl' + i, [[0.05, 1.0], [0.28, 1.06], [0.42, 1.25], [0.44, 1.45], [0.36, 1.62], [0.22, 1.66]], 20, glass); b.position.x = x; b.position.z = 1.0;
                return x;
            });
            const ballM = [flatMat('cdBallA', 0.95, 0.96, 0.98), flatMat('cdBallB', 0.976, 0.451, 0.086)];
            const pairs = (info.pairs || []).slice(0, 16);
            const balls = pairs.map((pr, i) => [0, 1].map(s => { const m = B.CreateSphere('cdB' + i + s, { diameter: 0.14, segments: 8 }, scene); m.material = ballM[s];
                m.position.set(bowls[s] + (Math.random() - 0.5) * 0.4, 1.12 + Math.random() * 0.25, 1.0 + (Math.random() - 0.5) * 0.4); return m; }));
            const cards = pairs.map((pr, i) => [0, 1].map(s => {
                const tx = new B.DynamicTexture('cdC' + i + s, { width: 256, height: 300 }, scene, true);
                const draw = (im) => { const c = tx.getContext(); c.fillStyle = '#1f2937'; c.fillRect(0, 0, 256, 300); c.fillStyle = '#f97316'; c.fillRect(0, 0, 256, 8);
                    if (im) c.drawImage(im, 48, 26, 160, 176); c.fillStyle = '#fff'; c.textAlign = 'center'; c.font = '700 30px Teko, Impact, sans-serif';
                    let n = String(pr[s] || '').toUpperCase(); while (c.measureText(n).width > 236 && n.length > 4) n = n.slice(0, -1); c.fillText(n, 128, 250); tx.update(true); };
                draw(null); crestImage(pr[s], im => { if (im) draw(im); });
                const q = qz('cdQ' + i + s, -0.32, 0.32, 0, 0.75, 0, texMat('cdQM' + i + s, tx, 1)); q.setEnabled(false); return q;
            }));
            cue('start');
            const PER = 2.4;
            return (T) => {
                const i = Math.floor((T - 0.8) / PER), u = (T - 0.8) - i * PER;
                pairs.forEach((pr, k) => [0, 1].forEach(s => {
                    const b = balls[k][s], c = cards[k][s], t0 = s * 0.7;
                    if (k < i || (k === i && u > t0 + 1.6)) { b.setEnabled(false); c.setEnabled(k === i && u < PER - 0.1); if (k === i) c.position.set(s ? 0.45 : -0.45, 1.55, 0.4); return; }
                    if (k === i && u > t0) {
                        const v = ease3(Math.min(1, (u - t0) / 0.8));
                        b.position.set(lerp3(bowls[s], s ? 0.45 : -0.45, v), lerp3(1.3, 1.9, v), lerp3(1.0, 0.45, v));
                        if (u > t0 + 0.8) { b.setEnabled(false); c.setEnabled(true); c.position.set(s ? 0.45 : -0.45, 1.55, 0.4); if (!c._cued) { c._cued = true; if (s) cue('pair', k); } }
                    }
                }));
                const wob = Math.sin(T * 0.5) * 0.15;
                cam.position.set(wob, 1.85, -2.1); cam.setTarget(new B.Vector3(0, 1.6, 1.0));
                if (i >= pairs.length) { if (!pairs._tap) { pairs._tap = true; cue('tap'); } if (T > 0.8 + pairs.length * PER + 6) return 'end'; }
            };
        }, { onCue: info.onCue, fov: 0.75 });
    }

    // ── 6. CARTES (packs, roue) ──
    // info : { cards: [{ title, sub, ovr, position, tier, face }], onCue }
    async function cardReveal(container, info) {
        info = info || {};
        return cineRun(container, async ({ B, scene, cam, cue }) => {
            try { buildFx(); } catch (e) {}
            bxz('crFloor', 0, -0.05, 0, 20, 0.1, 20, stdMat('crFloorM', '#0a0e17', '#0a0e17', 0.4));
            hall({ z: 4.2, w: 6, h: 5, spots: 5, trussZ: 1.6, wallK: 0.3, beamK: 0.45 });
            { const p = latheMesh('crPlinth', [[0, 0], [1.6, 0], [1.6, 0.12], [1.5, 0.16], [0, 0.16]], 32, stdMat('crPlinthM', '#1f2937', '#0a0e17', 0.5)); p.position.set(0, 0, 0.8);
              const r = latheMesh('crRing', [[1.62, 0.13], [1.62, 0.16]], 32, flatMat('crRingM', 0.976, 0.451, 0.086)); r.position.set(0, 0, 0.8); }
            const TIER = { gold: ['#fde68a', '#ca8a04'], silver: ['#e2e8f0', '#94a3b8'], bronze: ['#fb923c', '#9a3412'], prize: ['#f97316', '#ea580c'] };
            const list = (info.cards || []).slice(0, 7), n = list.length;
            const back = textTex('crBack', 256, 360, (c, w, h) => { c.fillStyle = '#111827'; c.fillRect(0, 0, w, h); c.fillStyle = '#f97316'; c.font = '700 64px Teko, Impact, sans-serif'; c.textAlign = 'center'; c.fillText('AECM', w / 2, h / 2 - 10); c.fillText('26', w / 2, h / 2 + 50); });
            const backM = texMat('crBackM', back, 1);
            const nodes = list.map((cd, i) => {
                const tx = new B.DynamicTexture('crF' + i, { width: 256, height: 360 }, scene, true);
                const [c1, c2] = TIER[cd.tier] || TIER.bronze;
                const draw = (face) => {
                    const c = tx.getContext(), g = c.createLinearGradient(0, 0, 256, 360); g.addColorStop(0, c1); g.addColorStop(1, c2); c.fillStyle = g; c.fillRect(0, 0, 256, 360);
                    c.fillStyle = 'rgba(10,14,23,.85)'; c.fillRect(10, 220, 236, 130);
                    c.fillStyle = '#0a0e17'; c.textAlign = 'left'; c.font = '700 64px Teko, Impact, sans-serif'; if (cd.ovr != null) c.fillText(String(cd.ovr), 20, 66);
                    c.font = '700 28px Inter, Arial, sans-serif'; if (cd.position) c.fillText(cd.position, 22, 98);
                    if (face) c.drawImage(face, 78, 40, 160, 170);
                    c.textAlign = 'center'; c.fillStyle = '#fff'; c.font = '700 34px Teko, Impact, sans-serif';
                    let t = String(cd.title || '').toUpperCase(); while (c.measureText(t).width > 226 && t.length > 4) t = t.slice(0, -1); c.fillText(t, 128, 268);
                    c.fillStyle = '#cbd5e1'; c.font = '600 20px Inter, Arial, sans-serif'; c.fillText(String(cd.sub || ''), 128, 312);
                    tx.update(true);
                };
                draw(null);
                if (cd.face) { const im = new Image(); im.onload = () => draw(im); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(cd.face); }
                const node = new B.TransformNode('crN' + i, scene);
                const x = (i - (n - 1) / 2) * 1.0;
                node.position.set(x, 1.3, 0.8); node.rotation.y = Math.PI;
                const f = qz('crFq' + i, -0.42, 0.42, -0.59, 0.59, 0, texMat('crFM' + i, tx, 1)); f.parent = node;
                const b = qz('crBq' + i, -0.42, 0.42, -0.59, 0.59, 0, backM); b.parent = node; b.rotation.y = Math.PI;
                return { node, x, cd, f, b };
            });
            cue('start');
            return (T) => {
                nodes.forEach((o, i) => {
                    const t0 = 0.9 + i * 0.9, u = clamp((T - t0) / 0.6, 0, 1);
                    o.node.rotation.y = Math.PI * (1 - ease3(u));
                    const front = o.node.rotation.y < Math.PI / 2;            // une seule face à la fois : pas de conflit de profondeur
                    if (o.f.isEnabled() !== front) { o.f.setEnabled(front); o.b.setEnabled(!front); }
                    o.node.position.y = 1.3 + Math.sin(T * 1.6 + i) * 0.03 + (u > 0 && u < 1 ? Math.sin(u * Math.PI) * 0.2 : 0);
                    if (u > 0 && !o.done) {
                        o.done = true; cue('flip', i);
                        const [c1] = TIER[o.cd.tier] || TIER.bronze;
                        try { burst({ x: o.x, y: 1.3, z: 0.6, w: 0.3, d: 0.1, h: 0.6, cap: 160, burst: o.cd.tier === 'gold' ? 140 : 70, add: true, tex: 'soft', c1: hexColor4(c1, 1), c2: hexColor4('#ffffff', 1), dead: hexColor4(c1, 0),
                            s0: 0.04, s1: 0.1, l0: 0.6, l1: 1.2, dur: 0.2, d1: new B.Vector3(-1, -0.5, -1), d2: new B.Vector3(1, 1.5, 0.2), p0: 1, p1: 3, g: new B.Vector3(0, -1.5, 0) }); } catch (e) {}
                    }
                });
                const w = Math.max(3.2, n * 1.15);
                cam.position.set(Math.sin(T * 0.3) * 0.2, 1.4, 0.8 - w * 1.05); cam.setTarget(new B.Vector3(0, 1.3, 0.8));
                if (T > 1.2 + n * 0.9 && !nodes._tap) { nodes._tap = true; cue('tap'); }
                if (T > 9 + n * 0.9) return 'end';
            };
        }, { onCue: info.onCue, fov: 0.6 });
    }

    // ── 6 bis. OUVERTURE D'UN PACK DE JOUEURS (30 déc. 2026) ──
    // Un sachet brillant tourne sur scène, se déchire, puis chaque recrue apparaît en ombre avant d'être éclairée,
    // dans le maillot du club. info : { club, label, sub, count, players: [{ name, position }], ctl, onCue }
    // ctl reçoit : shake(), burst(), walk(i), reveal(i), end(). Le jeu garde les textes et les cartes par-dessus.
    async function packStage(container, info) {
        info = info || {}; const ctl = info.ctl || {};
        return cineRun(container, async ({ B, scene, cam, hemi, sun, cue }) => {
            try { buildFx(); } catch (e) {}
            bxz('pkFloor', 0, -0.05, 0, 20, 0.1, 20, stdMat('pkFloorM', '#0a0e17', '#0a0e17', 0.4));
            hall({ z: 4.2, w: 6, h: 5, spots: 6, trussZ: 1.6, wallK: 0.3, beamK: 0.5, club: info.club });
            const wide = container.clientWidth > container.clientHeight, PX = wide ? -1.05 : 0, PZ = 0.9;
            const plinth = latheMesh('pkPl', [[0, 0], [1.0, 0], [1.0, 0.1], [0.94, 0.13], [0, 0.13]], 40, stdMat('pkPlM', '#1f2937', '#0a0e17', 0.5));
            const ring = latheMesh('pkRg', [[1.02, 0.1], [1.02, 0.13]], 40, flatMat('pkRgM', 0.976, 0.451, 0.086));
            [plinth, ring].forEach(m => m.position.set(0, 0, PZ));
            // ── le sachet : deux faces gonflées, bords soudés, froissures ──
            const W = 0.98, H = 1.42, NX = 26, NY = 38, CUT = 0.84;           // CUT : hauteur de la déchirure
            const big = info.count >= 6, mid = info.count >= 3 && !big;
            const [c1, c2, c3, ink] = big ? ['#fff3c4', '#f59e0b', '#92400e', '#0a0e17'] : mid ? ['#fdba74', '#f97316', '#9a3412', '#ffffff'] : ['#475569', '#1f2937', '#0a0e17', '#ffffff'];
            const paint = (c, w, h, ball) => {
                const g = c.createLinearGradient(0, 0, w, h); g.addColorStop(0, c1); g.addColorStop(0.45, c2); g.addColorStop(1, c3); c.fillStyle = g; c.fillRect(0, 0, w, h);
                c.save(); c.globalAlpha = 0.16; c.fillStyle = '#fff'; c.translate(w / 2, h * 0.46); for (let k = 0; k < 18; k++) { c.rotate(Math.PI / 9); c.beginPath(); c.moveTo(0, 0); c.lineTo(-26, -h); c.lineTo(26, -h); c.fill(); } c.restore();
                c.fillStyle = 'rgba(10,14,23,.28)'; for (let y = 0; y < h * 0.06; y += 7) { c.fillRect(0, y, w, 3); c.fillRect(0, h - y - 3, w, 3); }
                if (ball) { const z = w * 0.62; c.drawImage(ball, (w - z) / 2, h * 0.46 - z / 2, z, z); }
                c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = ink; c.shadowColor = 'rgba(0,0,0,.35)'; c.shadowBlur = 10;
                c.font = '700 124px Teko, Impact, sans-serif'; c.fillText('AECM 26', w / 2, h * 0.2);
                c.shadowBlur = 0; c.fillStyle = '#0a0e17'; c.fillRect(0, h * 0.72, w, h * 0.13);
                c.fillStyle = '#fff'; fitText(c, String(info.label || '').toUpperCase(), w / 2, h * 0.765, w * 0.86, 62, 700, 'Teko, Impact, sans-serif');
                c.fillStyle = '#fb923c'; fitText(c, String(info.sub || '').toUpperCase(), w / 2, h * 0.822, w * 0.8, 30, 800, 'Inter, Arial, sans-serif');
            };
            const tex = textTex('pkTex', 512, 740, (c, w, h) => paint(c, w, h, null));
            { const im = new Image(); im.onload = () => { try { if (S.scene === scene) { paint(tex.getContext(), 512, 740, im); tex.update(true); } } catch (e) {} }; im.src = 'img/r3/ball.webp'; }
            const shine = textTex('pkShine', 256, 256, (c, w, h) => { c.fillStyle = '#000'; c.fillRect(0, 0, w, h); const g = c.createLinearGradient(80, 60, 176, 116); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,.7)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); });
            shine.uScale = 0.6; shine.vScale = 0.6;
            const foil = new B.StandardMaterial('pkFoil', scene); foil.diffuseTexture = tex; foil.emissiveTexture = shine; foil.specularColor = new B.Color3(0.75, 0.75, 0.75); foil.specularPower = 26; foil.backFaceCulling = false; foil.twoSidedLighting = true;
            const R = rng(7), wr = []; for (let k = 0; k < 16; k++) wr.push([R() * 14 - 7, R() * 14 - 7, R() * 6.28, 0.0016 + R() * 0.003]);
            const bulge = (u, v) => { const x = u * 2 - 1, y = v * 2 - 1, e = Math.max(0, 1 - Math.pow(Math.abs(x), 3)) * Math.max(0, 1 - Math.pow(Math.abs(y) / 0.9, 6));
                let z = 0.13 * Math.sqrt(e); wr.forEach(([a, b, p, k]) => { z += Math.sin(a * x * 2 + b * y * 2 + p) * k * (0.35 + e); }); return z; };
            const face = (g, v0, v1, sd) => {
                const base = g.p.length / 3, ny = Math.max(2, Math.round(NY * (v1 - v0)));
                for (let j = 0; j <= ny; j++) for (let i = 0; i <= NX; i++) {
                    const u = i / NX; let v = v0 + (v1 - v0) * j / ny;
                    if (v > CUT - 0.001 && v < CUT + 0.001) v += (i % 2 ? 0.008 : -0.008);           // déchirure en dents de scie
                    if (v1 === 1 && j === ny) v -= i % 2 ? 0.012 : 0; if (v0 === 0 && j === 0) v += i % 2 ? 0.012 : 0;
                    g.p.push((u - 0.5) * W, (v - 0.5) * H, -sd * bulge(u, v)); g.uv.push(sd > 0 ? u : 1 - u, v);
                }
                for (let j = 0; j < ny; j++) for (let i = 0; i < NX; i++) { const a = base + j * (NX + 1) + i, b = a + 1, c = a + NX + 1, d = c + 1; if (sd > 0) g.i.push(a, c, b, b, c, d); else g.i.push(a, b, c, b, d, c); }
            };
            const pack = new B.TransformNode('pkNode', scene), strip = new B.TransformNode('pkStrip', scene); strip.parent = pack;
            [[0, CUT, pack], [CUT, 1, strip]].forEach(([a, b, par], n) => { const g = geo(); face(g, a, b, 1); face(g, a, b, -1); const m = faceNormals(toMesh('pkB' + n, g, foil, true)); m.parent = par; });
            const glowT = textTex('pkGlow', 128, 128, (c) => { const g = c.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,250,235,1)'); g.addColorStop(0.3, 'rgba(253,186,116,.7)'); g.addColorStop(1, 'rgba(249,115,22,0)'); c.clearRect(0, 0, 128, 128); c.fillStyle = g; c.fillRect(0, 0, 128, 128); });
            glowT.hasAlpha = true; const glowM = texMat('pkGlowM', glowT, 1, true); glowM.alphaMode = 1; glowM.disableDepthWrite = true;
            const glow = qz('pkGlowQ', -1, 1, -1, 1, 0, glowM); glow.setEnabled(false);
            // ── les recrues, préparées l'une après l'autre pendant que le sachet tourne ──
            await loadLib('anim_football'); S.ready = true;
            const list = info.players || [], men = [];
            const joys = () => CX_MATES.filter(has);
            (async () => {
                await loadLib('anim_extra').catch(() => null);
                for (let i = 0; i < list.length; i++) {
                    if (S.scene !== scene) return;
                    try {
                        const o = list[i], P = await kitPlayer('pk' + i, info.club, o.name, o.position); if (S.scene !== scene) return;
                        P.holder.position.set(PX, 0.13, PZ); P.holder.rotation.y = Math.PI; P.shadow.setEnabled(false);
                        play(P, o.position === 'GB' && has('gk_idle') ? 'gk_idle' : 'soccer_idle', true, 1, 0.01); tunePlayerMats();
                        P.holder.setEnabled(false); men[i] = P;
                        if (st.i === i) P.holder.setEnabled(true);
                    } catch (e) { console.warn('[pack]', e); }
                    await new Promise(r => setTimeout(r, 60));
                }
            })();
            const rim = new B.DirectionalLight('pkRim', new B.Vector3(0.7, -0.5, -0.9), scene); rim.intensity = 1.0; rim.diffuse = B.Color3.FromHexString('#fdba74');
            const st = { mode: 'pack', at: 0, i: -1, lit: 1, want: 1, T: 0 };
            const spark = (x, y, n) => { try { burst({ x, y, z: PZ - 0.2, w: 0.5, d: 0.1, h: 0.4, cap: 220, burst: n, add: true, tex: 'soft', c1: hexColor4('#f97316', 1), c2: hexColor4('#ffffff', 1), dead: hexColor4('#f97316', 0), s0: 0.03, s1: 0.09, l0: 0.6, l1: 1.4, dur: 0.2, d1: new B.Vector3(-1.4, -0.3, -1), d2: new B.Vector3(1.4, 2, 0.2), p0: 1, p1: 3.2, g: new B.Vector3(0, -2, 0) }); } catch (e) {} };
            ctl.shake = () => { st.mode = 'shake'; st.at = st.T; };
            ctl.burst = () => { st.mode = 'open'; st.at = st.T; spark(0, 1.75, 170); };
            const on = i => { men.forEach((P, k) => P && P.holder.setEnabled(k === i)); st.i = i; };
            ctl.walk = i => { st.mode = 'man'; st.at = st.T; st.want = 0; st.lit = 0; on(i); };
            ctl.reveal = i => { if (st.i !== i) on(i); st.mode = 'man'; st.want = 1; spark(PX, 1.2, 120); const P = men[i], j = joys(); if (P && j.length) { const c = j[i % j.length]; getGroup(P, c); play(P, c, true, 1, 0.25); } };
            ctl.end = () => { st.mode = 'end'; };
            cue('start');
            const h0 = hemi.intensity, s0 = sun.intensity;
            return (T, dt) => {
                st.T = T; const P = T - st.at; if (st.mode === 'end') return 'end';
                shine.uOffset = -((T * 0.45) % 2) + 0.7;
                let y = 1.28 + Math.sin(T * 1.7) * 0.035, ry = Math.sin(T * 0.8) * 0.55, rz = Math.sin(T * 1.1) * 0.03, sc = Math.min(1, 0.4 + ease3(T / 0.5) * 0.6);
                if (st.mode === 'shake') { const u = Math.min(1, P / 0.9); ry *= 1 - u; rz = Math.sin(P * 46) * 0.09 * u; sc = 1 + u * 0.12; }
                if (st.mode === 'open') {
                    const u = Math.min(1, P / 0.55); ry = 0; rz = 0; sc = 1.12; y -= Math.max(0, P - 0.25) * 3.4;
                    strip.position.set(u * 0.9, u * 0.7, -u * 0.5); strip.rotation.set(-u * 2.2, 0, -u * 2.6);
                    glow.setEnabled(P < 0.9); glow.position.set(0, 1.28 + H * 0.4, PZ - 0.35); const k = Math.sin(Math.min(1, P / 0.9) * Math.PI) * 2.6; glow.scaling.set(k + 0.01, k + 0.01, 1);
                } else glow.setEnabled(false);
                pack.setEnabled(st.mode === 'pack' || st.mode === 'shake' || (st.mode === 'open' && P < 0.95));
                pack.position.set(0, y, PZ); pack.rotation.set(0, ry, rz); pack.scaling.setAll(sc);
                const man = st.mode === 'man';
                plinth.position.x = ring.position.x = man ? PX : 0;
                st.lit += (st.want - st.lit) * Math.min(1, dt * (st.want ? 7 : 20));
                hemi.intensity = h0 * (0.12 + 0.95 * st.lit); sun.intensity = s0 * (0.02 + 1.05 * st.lit);
                const M = men[st.i]; if (M && man) { stepFade(M, dt); M.holder.rotation.y = Math.PI + (wide ? -0.22 : 0) + Math.sin(T * 0.5) * 0.12; }
                if (man) { const z = lerp3(-2.5, -2.95, ease3(P / 0.8)); cam.position.set(Math.sin(T * 0.3) * 0.12, 1.25, wide ? z : z - 1.5); cam.setTarget(new B.Vector3(0, wide ? 1.03 : 0.35, PZ)); }
                else { cam.position.set(Math.sin(T * 0.35) * 0.15, 1.35, wide ? -1.9 : -3.1); cam.setTarget(new B.Vector3(0, 1.2, PZ)); }
            };
        }, { onCue: info.onCue, fov: 0.6, home: info.club });
    }

    // ── 7. RÉSUMÉ 3D D'UN MATCH DE LA SÉLECTION ──
    // info : { home, away, sim (comme la cinématique d'ouverture), events: [{ side: 'H'|'A', goal: bool, minute, scorer }], onCue }
    async function highlights(container, info) {
        info = info || {};
        if (typeof MATCHSIM === 'undefined' || MATCHSIM.active || !info.sim) return false;
        const simKeep = { now: MATCHSIM.now, onCut: MATCHSIM.onCut, cond: MATCHSIM.cond, TICK: MATCHSIM.TICK };
        let simOn = false;
        const res = await cineRun(container, async ({ B, scene, cam, cue, clock }) => {
            S.condInfo = { weather: 'night', capacity: info.capacity || 40000, name: info.stadium || '', fill: 0.97 };
            try { buildFx(); } catch (e) {}
            rebuildDecor();
            try { buildSurroundings(); } catch (e) {}
            try { buildGoals(); } catch (e) {}
            if (S.fx) { (S.fx.flares || []).forEach(f => { try { f.dispose(); } catch (e) {} }); S.fx.flares = []; }
            buildBall();
            const models = OUTFIELD_MODELS.concat([GK_FOR.H, GK_FOR.A, REF_MODEL]);
            await Promise.all(models.map(async k => { S.containers[k] = await loadContainer(ROOT + 'personnages/' + (k === REF_MODEL ? 'far' : 'match') + '/' + k + '.glb', k); }));
            await Promise.all([loadLib('anim_football'), loadLib('anim_goalkeeper').catch(() => null), loadLib('anim_celebration').catch(() => null), loadLib('anim_skills').catch(() => null), loadLib('anim_extra').catch(() => null)]);
            ['H', 'A'].forEach(side => { for (let i = 0; i < 11; i++) S.players[side].push(makePlayer('hl' + side + i, i === 0 ? GK_FOR[side] : OUTFIELD_MODELS[i % OUTFIELD_MODELS.length], i === 0)); });
            S.ready = true;
            await applyKits();
            try { S.containers['staff:arbitre'] = await loadContainer(ROOT + 'staff/arbitre.glb'); S.ref = makePlayer('ref', 'staff:arbitre', false); } catch (e) { S.ref = makePlayer('ref', REF_MODEL, false); }
            tunePlayerMats();
            MATCHSIM.now = () => clock.vt; MATCHSIM.onCut = null; MATCHSIM.cond = null; MATCHSIM.TICK = 2400;
            MATCHSIM.init(info.sim); simOn = true;
            S.lastEvId = MATCHSIM.evSeq || 0;
            const evs = (info.events || []).slice(0, 7);
            let ei = -1, stage = 0, nextT = 0, shotAt = 0, goalAt = 0, slow = 1, cut = 0;
            const order = (st, o) => { try { MATCHSIM.director(st, o); MATCHSIM.hold(MATCHSIM.TICK); } catch (e) {} };
            const begin = (k) => {
                ei = k; stage = 0; shotAt = 0; goalAt = 0; slow = 1; cut = clock.vt;
                ['H', 'A'].forEach(s => S.players[s].forEach(P => { P.init = false; P.smx = null; P.once = null; }));
                try { MATCHSIM.director('center'); MATCHSIM.hold(MATCHSIM.TICK * 0.6); } catch (e) {}
                nextT = clock.vt + 900;
                cue('event', k);
            };
            S.camHook = (dt, bx, bz, carrier) => {
                const e = evs[ei]; if (!e) return;
                if (shotAt) { const gx = (e.side === 'H' ? 1 : -1) * (PITCH_W / 2 + 3.3); const p = new B.Vector3(gx, 1.85, clamp(bz * 0.4, -5, 5)); cam.position.copyFrom(p); cam.setTarget(new B.Vector3(bx, 0.9, bz)); return; }
                updateCamera(dt, bx, bz);
            };
            return (T, dt) => {
                if (ei < 0) begin(0);
                const e = evs[ei];
                if (!e) return 'end';
                const side = e.side, att = side === 'H' ? 'home' : 'away';
                if (clock.vt >= nextT && stage < 3) {
                    stage++;
                    if (stage < 3) { order(att + '_attack'); nextT = clock.vt + MATCHSIM.TICK; }
                    else { order(att + '_shot'); try { MATCHSIM.setShotOutcome(e.goal ? 'goal' : (Math.random() < 0.5 ? 'save' : 'miss')); } catch (er) {} shotAt = clock.vt; slow = 0.4; goalAt = clock.vt + Math.max(400, MATCHSIM.shotEta()); }
                }
                if (goalAt && clock.vt >= goalAt && stage === 3) {
                    stage = 4; slow = 1;
                    if (e.goal) { try { MATCHSIM.note('goal', side, MATCHSIM.lastShooter != null ? MATCHSIM.lastShooter : 9); MATCHSIM.celebrate(side, MATCHSIM.lastShooter != null ? MATCHSIM.lastShooter : 9, 2600); } catch (er) {} cue('goal', ei); try { SFX.goal(); } catch (er) {} }
                    else { cue('miss', ei); try { SFX.ooh(); } catch (er) {} }
                    nextT = clock.vt + (e.goal ? 3200 : 1600);
                }
                if (stage === 4 && clock.vt >= nextT) { if (ei + 1 >= evs.length) { cue('tap'); return 'end'; } begin(ei + 1); }
                scene.animationTimeScale = 1; clock.scale = slow;
                try { frame(); } catch (er) { console.warn('[résumé 3D]', er); }
            };
        }, { onCue: info.onCue, fov: 0.72, far: 1400, home: info.home, away: info.away, lend: { condInfo: { weather: 'night', capacity: info.capacity || 40000, name: info.stadium || '', fill: 0.97 } } });
        try { if (simOn) MATCHSIM.stop(); } catch (e) {}
        MATCHSIM.now = simKeep.now; MATCHSIM.onCut = simKeep.onCut; MATCHSIM.cond = simKeep.cond; MATCHSIM.TICK = simKeep.TICK;
        return res;
    }

    // ── 8. VUES INTÉGRÉES : bureau du manager, joueur en 3D ──
    // Un moteur à part, dans un cadre de la page. La scène est construite d'un coup (S n'est prêté
    // que pendant la construction), puis la boucle n'utilise plus que ses propres objets.
    const EMB = new Map();
    function stopEmbedded(container) {
        const e = EMB.get(container); if (!e) return;
        EMB.delete(container);
        try { e.ro && e.ro.disconnect(); } catch (x) {}
        freeEngine(e.engine);
        try { e.canvas.remove(); } catch (x) {}
    }
    async function embedded(container, build, clear) {
        stopEmbedded(container);
        if (!container || !webglOK() || IN.engine) return false;
        try { await ensureBabylon(); } catch (e) { return false; }
        // le match a pu commencer à charger pendant l'attente du moteur : lui prendre sa scène à ce moment-là vidait ses modèles (repli en 2D)
        if (S.booting || !container.isConnected) return false;
        const { B, lowEnd, canvas, engine, scene } = cineEngine(container, clear);
        engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, 1.5));
        scene.clearColor = B.Color4.FromHexString('#0a0e17ff');
        const cam = new B.FreeCamera('emCam', new B.Vector3(0, 1.5, -4), scene); cam.fov = 0.6; cam.minZ = 0.1; cam.maxZ = 100;
        const hemi = new B.HemisphericLight('emHemi', new B.Vector3(0.2, 1, -0.4), scene); hemi.intensity = 0.7; hemi.groundColor = B.Color3.FromHexString('#111827');
        const sun = new B.DirectionalLight('emSun', new B.Vector3(0.3, -0.6, 1), scene); sun.intensity = 1.0;
        const unlend = lendScene(B, canvas, engine, scene, cam, { hemi, sun, lowEnd, quality: 'far' });
        let step = null;
        if (SHOT.on) { SHOT.on = false; SHOT.end = unlend; }
        try { step = await build({ B, scene, cam, canvas }); }
        catch (e) { console.warn('[3D intégrée]', e); }
        finally { unlend(); }
        if (!step || !container.isConnected) { freeEngine(engine); try { canvas.remove(); } catch (e) {} return false; }
        const ent = { engine, canvas, ro: null };
        EMB.set(container, ent);
        let t0 = 0, last = 0;
        engine.runRenderLoop(() => {
            if (!container.isConnected) { stopEmbedded(container); return; }
            const now = performance.now(); if (!t0) { t0 = now; last = now; }
            const dt = Math.min(0.05, (now - last) / 1000); last = now;
            step((now - t0) / 1000, dt);
            if (canvas.clientWidth && canvas.clientHeight) scene.render();
        });
        if (window.ResizeObserver) { ent.ro = new ResizeObserver(() => engine.resize()); ent.ro.observe(container); }
        return true;
    }
    const dragYaw = (canvas, st) => {
        let d = null;
        canvas.addEventListener('pointerdown', e => { d = { x: e.clientX, y: st.yaw }; st.idle = performance.now() + 4000; });
        window.addEventListener('pointermove', e => { if (d) st.yaw = d.y + (e.clientX - d.x) * 0.01; });
        window.addEventListener('pointerup', () => { d = null; });
    };
    // info : { club, suit: 'costume' | 'survet', trophies: [kind…] }
    function officePreview(container, info) {
        info = info || {};
        return embedded(container, async ({ B, scene, cam, canvas }) => {
            let base = '#f97316'; try { base = clubKit(info.club, false).base || base; } catch (e) {}
            const parquet = woodTex('ofParq', 512, 512, true); parquet.uScale = parquet.vScale = 3;
            const flo = B.CreateGround('ofFloor', { width: 10, height: 10 }, scene); flo.material = texMat('ofFloorM', parquet, 0.75); flo.material.specularColor = new B.Color3(0.2, 0.2, 0.2);
            const panel = textTex('ofPanel', 1024, 384, (c, w, h) => { c.fillStyle = '#111827'; c.fillRect(0, 0, w, h);
                c.fillStyle = '#4a2d1c'; c.fillRect(0, h * 0.6, w, h * 0.4); for (let x = 0; x < w; x += 128) { c.fillStyle = 'rgba(0,0,0,0.3)'; c.fillRect(x, h * 0.6, 4, h * 0.4); c.fillStyle = 'rgba(168,122,42,0.2)'; c.fillRect(x + 14, h * 0.65, 100, h * 0.3); }
                c.fillStyle = '#f97316'; c.fillRect(0, h * 0.6 - 4, w, 4);
                for (let x = 0; x < w; x += 96) { c.fillStyle = 'rgba(255,255,255,0.035)'; c.fillRect(x + 40, 0, 6, h * 0.6 - 6); } });
            qz('ofWall', -4, 4, 0, 3, 2.2, texMat('ofWallM', panel, 0.9));
            [-1, 1].forEach(sd => { const g = geo(), x = sd * 4; gQuad(g, [x, 0, -3], [x, 0, 2.2], [x, 3, 2.2], [x, 3, -3], [0, 0], [1, 0], [1, 1], [0, 1]); toMesh('ofSide' + sd, g, texMat('ofSideM' + sd, panel, 0.75), true); });
            { const g = geo(); gQuad(g, [-4, 3, -3], [4, 3, -3], [4, 3, 2.2], [-4, 3, 2.2]); toMesh('ofCeil', g, stdMat('ofCeilM', '#0a0e17', null, 0.02), true); }
            [[-1.2, 0.6], [1.2, 0.6], [0, -0.8]].forEach(([x, z], i) => { const d = B.CreateDisc('ofSpot' + i, { radius: 0.08, tessellation: 14 }, scene); d.rotation.x = Math.PI / 2; d.position.set(x, 2.98, z); d.material = flatMat('ofSpotM' + i, 1, 0.95, 0.85); try { halo(x, 2.9, z, 0.7, 0.3); } catch (e) {} });
            // bibliothèque à gauche : rangées de livres et classeurs
            const bookC = ['#1f2937', '#334155', '#f97316', '#475569', '#e2e8f0', '#6b3f22', '#0a0e17'];
            const shelfW = woodTex('ofShelfW', 256, 64, false), shelfM = texMat('ofShelfWM', shelfW, 0.95);
            bxz('ofBookBack', -3.3, 1.2, 2.1, 1.3, 2.4, 0.05, stdMat('ofBookBk', '#0a0e17', null, 0.05));
            for (let r = 0; r < 4; r++) { const y = 0.3 + r * 0.55; bxz('ofBS' + r, -3.3, y, 1.95, 1.3, 0.04, 0.32, shelfM);
                let x = -3.9; while (x < -2.75) { const bw = 0.05 + Math.random() * 0.06, bh = 0.3 + Math.random() * 0.15; bxz('ofBk' + r + '_' + x.toFixed(2), x + bw / 2, y + 0.02 + bh / 2, 1.95, bw, bh, 0.24, stdMat('ofBkM' + r + '_' + x.toFixed(2), bookC[(Math.random() * bookC.length) | 0], null, 0.15)); x += bw + 0.008; } }
            // plante verte dans un pot
            const pot = latheMesh('ofPot', [[0, 0], [0.16, 0], [0.2, 0.42], [0, 0.42]], 14, stdMat('ofPotM', '#1f2937', null, 0.4)); pot.position.set(3.3, 0, 0.2);
            const leafM = stdMat('ofLeaf', '#166534', '#052e16', 0.15);
            for (let k = 0; k < 7; k++) { const l = B.CreateSphere('ofLeaf' + k, { diameter: 0.32, segments: 8 }, scene); l.scaling.set(1, 1.5, 0.5); l.material = leafM;
                const a = k / 7 * Math.PI * 2; l.position.set(3.3 + Math.cos(a) * 0.15, 0.62 + (k % 3) * 0.16, 0.2 + Math.sin(a) * 0.15); l.rotation.set(Math.cos(a) * 0.5, a, Math.sin(a) * 0.5); }
            // cadres photo au mur (équipe, poignée de main, stade)
            [[-3.0, 1.7], [-2.4, 2.25], [3.0, 1.9]].forEach(([x, y], i) => {
                bxz('ofFr' + i, x, y, 2.17, 0.5, 0.38, 0.03, stdMat('ofFrM' + i, '#0a0e17', null, 0.5));
                const ph = textTex('ofPh' + i, 128, 96, (c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#334155'); g.addColorStop(1, i === 2 ? '#166534' : '#1f2937'); c.fillStyle = g; c.fillRect(0, 0, w, h);
                    c.fillStyle = base; for (let k = 0; k < (i === 1 ? 2 : 6); k++) { const px = 16 + k * (i === 1 ? 60 : 19); c.beginPath(); c.arc(px + 8, h * 0.45, 7, 0, Math.PI * 2); c.fill(); c.fillRect(px, h * 0.52, 16, 30); } });
                qz('ofPhQ' + i, x - 0.22, x + 0.22, y - 0.16, y + 0.16, 2.15, texMat('ofPhM' + i, ph, 1)); });
            // baie vitrée : le stade la nuit
            const win = textTex('ofWin', 1024, 512, (c, w, h) => {
                const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#0a0e17'); g.addColorStop(0.55, '#1f2937'); g.addColorStop(1, '#334155'); c.fillStyle = g; c.fillRect(0, 0, w, h);
                for (let i = 0; i < 80; i++) { c.fillStyle = 'rgba(226,232,240,' + (0.2 + Math.random() * 0.6) + ')'; c.fillRect(Math.random() * w, Math.random() * h * 0.4, 2, 2); }
                // la ville au loin
                for (let x = 0; x < w; x += 22 + Math.random() * 30) { const bh = 30 + Math.random() * 90; c.fillStyle = '#111827'; c.fillRect(x, h * 0.62 - bh, 18 + Math.random() * 16, bh);
                    for (let k = 0; k < 6; k++) if (Math.random() < 0.5) { c.fillStyle = 'rgba(253,230,138,0.7)'; c.fillRect(x + 3 + Math.random() * 12, h * 0.62 - bh + 6 + Math.random() * (bh - 10), 3, 3); } }
                // le stade éclairé : tribunes, pelouse, projecteurs
                c.fillStyle = '#111827'; c.beginPath(); c.ellipse(w / 2, h * 0.8, w * 0.42, h * 0.2, 0, 0, Math.PI * 2); c.fill();
                c.fillStyle = base; c.globalAlpha = 0.55; c.beginPath(); c.ellipse(w / 2, h * 0.8, w * 0.38, h * 0.16, 0, 0, Math.PI * 2); c.fill(); c.globalAlpha = 1;
                c.fillStyle = '#166534'; c.beginPath(); c.ellipse(w / 2, h * 0.82, w * 0.26, h * 0.1, 0, 0, Math.PI * 2); c.fill();
                c.strokeStyle = 'rgba(255,255,255,0.6)'; c.lineWidth = 2; c.beginPath(); c.moveTo(w / 2, h * 0.72); c.lineTo(w / 2, h * 0.92); c.stroke();
                [[0.16, 0.42], [0.84, 0.42], [0.3, 0.5], [0.7, 0.5]].forEach(([x, y]) => { c.fillStyle = '#334155'; c.fillRect(w * x - 2, h * y, 4, h * 0.3);
                    const r = c.createRadialGradient(w * x, h * y, 0, w * x, h * y, 60); r.addColorStop(0, 'rgba(253,230,138,0.9)'); r.addColorStop(1, 'rgba(253,230,138,0)'); c.fillStyle = r; c.fillRect(w * x - 60, h * y - 60, 120, 120); });
                for (let i = 0; i < 160; i++) { c.fillStyle = 'rgba(253,230,138,' + (0.2 + Math.random() * 0.5) + ')'; c.fillRect(w * 0.1 + Math.random() * w * 0.8, h * 0.66 + Math.random() * h * 0.28, 2, 2); }
                // montants de la baie vitrée
                c.fillStyle = '#0a0e17'; [0.33, 0.66].forEach(x => c.fillRect(w * x - 4, 0, 8, h)); c.fillRect(0, h * 0.5 - 3, w, 6);
            });
            qz('ofWinQ', -1.6, 1.6, 1.0, 2.6, 2.18, texMat('ofWinM', win, 1));
            const wood = texMat('ofDesk', woodTex('ofDeskW', 256, 128, true), 1);
            bxz('ofDeskT', 0, 0.76, 0.9, 1.8, 0.06, 0.8, wood); bxz('ofDeskB', 0, 0.38, 1.15, 1.7, 0.72, 0.3, wood);
            bxz('ofLap', -0.35, 0.8, 0.85, 0.4, 0.02, 0.28, stdMat('ofLapM', '#0a0e17', null, 0.6));
            const scr = qz('ofLapS', -0.55, -0.15, 0.81, 1.08, 0.99, flatMat('ofLapSM', 0.976, 0.451, 0.086));
            // étagère : les trophées gagnés
            bxz('ofShelf', 2.6, 1.3, 1.9, 1.4, 0.05, 0.4, wood); bxz('ofShelf2', 2.6, 0.7, 1.9, 1.4, 0.05, 0.4, wood);
            (info.trophies || []).slice(0, 6).forEach((k, i) => { const t = buildTrophy(k); t.scaling.setAll(0.55); t.position.set(2.15 + (i % 3) * 0.45, i < 3 ? 1.33 : 0.73, 1.9); });
            // fanion du club
            const pen = textTex('ofPen', 256, 384, (c, w, h) => { c.fillStyle = base; c.beginPath(); c.moveTo(0, 0); c.lineTo(w, 0); c.lineTo(w, h * 0.7); c.lineTo(w / 2, h); c.lineTo(0, h * 0.7); c.closePath(); c.fill(); });
            const penQ = qz('ofPenQ', -2.9, -2.1, 1.0, 2.2, 2.15, texMat('ofPenM', pen, 1));
            crestImage(info.club, im => { if (!im) return; const c = pen.getContext(); c.drawImage(im, 48, 60, 160, 176); pen.update(true); });
            await Promise.all([loadLib('anim_football'), loadLib('anim_coach').catch(() => null)]);
            const key = info.suit === 'survet' ? 'coach_survet' : 'coach_costume';
            S.containers['staff:' + key] = await loadContainer(ROOT + 'staff/' + key + '.glb');
            S.ready = true;
            const C = makePlayer('ofCoach', 'staff:' + key, false);
            C.holder.position.set(0.2, 0, 1.55); C.holder.rotation.y = Math.PI;
            const idles = ['co_standing_idle', 'co_weight_shift', 'co_look_away_gesture', 'co_talking'].filter(has);
            idles.forEach(c => getGroup(C, c));                // créés maintenant, pendant que S est prêté
            play(C, idles[0] || 'soccer_idle', true, 1, 0.01);
            tunePlayerMats();
            const st = { yaw: 0, idle: 0 }; dragYaw(canvas, st);
            let nextG = 6, gi = 0;
            return (T, dt) => {
                if (T > nextG && idles.length) { gi = (gi + 1) % idles.length; play(C, idles[gi], true, 1, 0.4); nextG = T + 5 + Math.random() * 4; }
                stepFade(C, dt);
                if (performance.now() > st.idle) st.yaw = Math.sin(T * 0.15) * 0.25;
                const r = 3.2; cam.position.set(Math.sin(st.yaw) * r, 1.6, 1.2 - Math.cos(st.yaw) * r); cam.setTarget(new B.Vector3(0.3, 1.25, 1.4));
            };
        });
    }
    // Portraits de coachs : le même modèle, le même visage, photographié en buste (fond transparent).
    // list : [{ look, suit }] → list des images (data:image/webp). Une seule scène pour toute la série.
    async function coachShots(list, each) {
        if (IN.engine || S.libBusy || SHOT.lent || SHOT.on || S.booting) return false;
        const box = document.createElement('div'); box.style.cssText = 'position:fixed;left:-900px;top:0;width:220px;height:264px;pointer-events:none';
        document.body.appendChild(box);
        try {
            SHOT.on = true;
            return await embedded(box, async ({ B, scene, cam, canvas }) => {
                scene.clearColor = new B.Color4(0, 0, 0, 0); cam.fov = 0.36;
                S.hemi.intensity = 0.95; S.hemi.groundColor = B.Color3.FromHexString('#4b5563');
                const rim = new B.DirectionalLight('csRim', new B.Vector3(-0.7, -0.3, -0.8), scene); rim.intensity = 1.1; rim.diffuse = B.Color3.FromHexString('#ffd9b8');
                S.containers['staff:coach_costume'] = await loadContainer(ROOT + 'staff/coach_costume.glb'); S.ready = true;
                cam.position.set(0, 1.6, -1.98); cam.setTarget(new B.Vector3(0, 1.52, 0));
                for (let k = 0; k < list.length; k++) {
                    if (S.scene !== scene) break;
                    coachTry = list[k]; let P; try { P = makePlayer('cs' + k, 'staff:coach_costume', false); } finally { coachTry = null; }
                    P.shadow.setEnabled(false); await P.dressed; if (S.scene !== scene) break;
                    [['LeftArm', 1], ['RightArm', -1]].forEach(([n, d]) => { const b = P.bones.get('mixamorig:' + n); if (b && b.rotationQuaternion) b.rotationQuaternion = b.rotationQuaternion.multiply(B.Quaternion.RotationAxis(new B.Vector3(1, 0, 0), 1.2)); });
                    P.holder.rotation.y = Math.PI - 0.26; tunePlayerMats(); await scene.whenReadyAsync(); if (S.scene !== scene) break;
                    scene.render(); const c = document.createElement('canvas'); c.width = 220; c.height = 264; c.getContext('2d').drawImage(canvas, 0, 0, 220, 264);
                    each(list[k], c.toDataURL('image/webp', 0.86)); P.holder.dispose();
                }
                return null;
            }, true);
        } finally { SHOT.on = false; SHOT.end = null; stopEmbedded(box); box.remove(); }
    }
    // Personnage détouré pour les décors en photo (photos26.js) : même place, même lumière et même cadrage que
    // dans la scène 3D d'où vient le décor. q : { kind, look, suit } (coach) ou { kind, club, name, position, num, shirt } (joueur)
    const FIG = {                                         // cadrage : position, cible, champ, hauteur de l'image pour 640 de large
        office: { p: [0, 1.6, -2.0], l: [0.3, 1.25, 1.4], fov: 0.6, h: 220, at: [0.2, 0, 1.55], hemi: 0.7, sun: 1.0, dir: [0.3, -0.6, 1] },
        press: { p: [0.34, 1.6, -3.45], l: [0, 1.31, 1.3], fov: 0.62, h: 360, at: [0, 0, 1.38], hemi: 0.62, sun: 1.05, dir: [0.25, -0.55, 1] },
        locker: { p: [1.1, 1.3, 2.1], l: [-0.2, 1.6, 0], fov: 0.78, h: 360, at: [0, 0, 0.4], yaw: 0, hemi: 0.62, sun: 1.0, dir: [0.25, -0.6, 1], lamp: true },
        signing: { p: [0.4, 1.52, -2.1], l: [0, 1.32, 1.5], fov: 0.62, h: 360, at: [0, 0, 1.5], hemi: 0.62, sun: 1.0, dir: [0.25, -0.6, 1] }
    };
    async function figureShot(q) {
        const F = FIG[q.kind];
        if (!F || IN.engine || S.libBusy || SHOT.lent || SHOT.on || S.booting) return null;
        const box = document.createElement('div'); box.style.cssText = 'position:fixed;left:-900px;top:0;width:640px;height:' + F.h + 'px;pointer-events:none';
        document.body.appendChild(box);
        let out = null;
        try {
            SHOT.on = true;
            await embedded(box, async ({ B, scene, cam, canvas }) => {
                const V = a => new B.Vector3(a[0], a[1], a[2]);
                S.engine.setHardwareScalingLevel(0.5); S.engine.resize();
                scene.clearColor = new B.Color4(0, 0, 0, 0); cam.fov = F.fov; cam.position.copyFrom(V(F.p)); cam.setTarget(V(F.l));
                S.hemi.intensity = F.hemi; S.sun.intensity = F.sun; S.sun.direction = V(F.dir);
                if (F.lamp) { const pl = new B.PointLight('fgPL', new B.Vector3(0, 3.0, 2.2), scene); pl.intensity = 0.55; pl.range = 7; pl.diffuse = B.Color3.FromHexString('#ffe7c2'); }
                await Promise.all([loadLib('anim_football'), loadLib('anim_coach').catch(() => null)]); if (S.scene !== scene) return null;
                let P;
                if (q.name) {
                    let base = '#f97316', acc = '#ffffff'; try { const k = clubKit(q.club, false); base = k.base || base; acc = k.accent || k.trim || acc; } catch (e) {}
                    S.ready = true; P = await kitPlayer('fg', q.club, q.name, q.position); if (S.scene !== scene) return null;
                    P.holder.position.copyFrom(V(F.at)); P.holder.rotation.y = Math.PI; setPose(P, 'stand');
                    if (q.shirt) { gripArms(P, 0); const hm = handsMid(P), sh = signShirt(q, base, acc); if (hm) sh.position.set(hm.mid.x, hm.mid.y - 0.12, hm.mid.z - 0.06); }
                } else {
                    S.containers['staff:coach_costume'] = await loadContainer(ROOT + 'staff/coach_costume.glb'); if (S.scene !== scene) return null; S.ready = true;
                    coachTry = q; try { P = makePlayer('fg', 'staff:coach_costume', false); } finally { coachTry = null; }
                    await P.dressed; if (S.scene !== scene) return null;
                    P.holder.position.copyFrom(V(F.at)); P.holder.rotation.y = F.yaw != null ? F.yaw : Math.PI;
                    const clip = has('co_standing_idle') ? 'co_standing_idle' : 'soccer_idle', g = play(P, clip, true, 1, 0.01); stepFade(P, 1);
                    if (g) { g.goToFrame(g.from + 5); g.pause(); }
                }
                P.shadow.setEnabled(false); tunePlayerMats(); await scene.whenReadyAsync(); if (S.scene !== scene) return null;
                scene.render(); scene.render();
                const c = document.createElement('canvas'); c.width = 1280; c.height = F.h * 2; c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height);
                out = c.toDataURL('image/webp', 0.86);
                return null;
            }, true);
        } finally { SHOT.on = false; SHOT.end = null; stopEmbedded(box); box.remove(); }
        return out;
    }
    // Portraits de JOUEURS : même principe, tête et haut du maillot. Un seul modèle par silhouette, on ne repeint
    // que sa texture (réduite à 512) : quelques centièmes de seconde par visage.
    // list : [{ look, gk, kit, pat }] ; each(demande, image)
    async function faceShots(list, each) {
        if (IN.engine || S.libBusy || SHOT.lent || SHOT.on || S.booting) return false;
        const Z = 144, box = document.createElement('div'); box.style.cssText = 'position:fixed;left:-900px;top:0;width:' + Z + 'px;height:' + Z + 'px;pointer-events:none';
        document.body.appendChild(box);
        try {
            SHOT.on = true;
            return await embedded(box, async ({ B, scene, cam, canvas }) => {
                scene.clearColor = new B.Color4(0, 0, 0, 0); cam.fov = 0.36; S.ready = true;
                const rim = new B.DirectionalLight('fsRim', new B.Vector3(-0.7, -0.3, -0.8), scene); rim.intensity = 1.1; rim.diffuse = B.Color3.FromHexString('#ffd9b8');
                cam.fov = 0.275; cam.position.set(0, 1.69, -1.5); cam.setTarget(new B.Vector3(0, 1.655, 0)); S.hemi.intensity = 1.05; S.hemi.groundColor = B.Color3.FromHexString('#4b5563'); S.sun.intensity = 1.25;
                const rigs = {}, N = 512, out = document.createElement('canvas'); out.width = out.height = Z; const ox = out.getContext('2d');
                const rigOf = async key => {
                    if (rigs[key]) return rigs[key];
                    S.containers[key] = await loadContainer(ROOT + 'personnages/match/' + key + '.glb', key); if (S.scene !== scene) return null;
                    const P = makePlayer('fs', key, false); P.extra = []; const sc = await scalpOf(key); if (S.scene !== scene) return null;
                    P.shadow.setEnabled(false); P.holder.scaling.set(1, 1, 1);
                    [['LeftArm', 1], ['RightArm', -1]].forEach(([n]) => { const b = P.bones.get('mixamorig:' + n); if (b && b.rotationQuaternion) b.rotationQuaternion = b.rotationQuaternion.multiply(B.Quaternion.RotationAxis(new B.Vector3(1, 0, 0), 1.2)); });
                    P.holder.rotation.y = Math.PI - 0.24;
                    const bmp = await baseColorBitmap(S.glbBytes[key]); if (S.scene !== scene) return null;
                    const cv = document.createElement('canvas'); cv.width = cv.height = N;
                    const c = cv.getContext('2d', { willReadFrequently: true }); c.drawImage(bmp, 0, 0, N, N);
                    const base = c.getImageData(0, 0, N, N), masks = kitMasks(key, base.data, N, N);
                    const tex = new B.DynamicTexture('fsT' + key, { width: N, height: N }, scene, false, B.Texture.BILINEAR_SAMPLINGMODE, undefined, false);
                    const mat = S.containers[key].materials[0].clone('fsM' + key); mat.albedoTexture = tex; mat.metallic = 0; mat.roughness = 0.78; P.meshes.forEach(m => { m.material = mat; });
                    return rigs[key] = { P, sc, mat, base, masks, tex };
                };
                for (let k = 0; k < list.length; k++) {
                    const q = list[k], key = q.gk ? 'gardien_vert' : headModel(q.look, q.body);
                    const R = rigs[key] || await rigOf(key); if (!R || S.scene !== scene) break;
                    const im = new ImageData(new Uint8ClampedArray(R.base.data), N, N);
                    if (q.kit) { const z = q.pat ? patternZone(R.masks, q.pat.split('#')[0]) : R.masks.zone; if (q.pat) paintZone(im.data, z, 3, kitRgb('#' + q.pat.split('#')[1])); paintZone(im.data, z, 1, kitRgb(q.kit)); }
                    paintLook(im.data, N, N, key, q.look, R.masks.zone); padIslands(im.data, R.masks.ids, N, N);
                    R.tex.getContext().putImageData(im, 0, 0); R.tex.update(false);
                    shed(R.P);
                    putHair(R.P, q.look, R.sc, R.mat);
                    { const hb = R.P.bones.get('mixamorig:Head'), w = q.look.w || 1, l = q.look.l || 1; if (hb) { R.hs = R.hs || hb.scaling.clone(); hb.scaling.set(R.hs.x * w, R.hs.y * l, R.hs.z * (1 + (w - 1) * 0.4)); } }
                    for (const o in rigs) rigs[o].P.holder.setEnabled(rigs[o] === R);
                    await scene.whenReadyAsync(); if (S.scene !== scene) break;
                    scene.render(); ox.clearRect(0, 0, Z, Z); ox.drawImage(canvas, 0, 0, Z, Z);
                    each(q, out.toDataURL('image/webp', 0.82));
                    await new Promise(r => setTimeout(r, 0)); if (S.scene !== scene) break;
                }
                return null;
            }, true);
        } finally { SHOT.on = false; SHOT.end = null; stopEmbedded(box); box.remove(); }
    }
    // info : { club, suit (clé de MANAGER_SUITS), bare (sans décor : images de la garde-robe) } — votre coach essaie une tenue
    function coachViewer(container, info) {
        return embedded(container, async ({ B, scene, cam, canvas }) => {
            if (info.bare) scene.clearColor = new B.Color4(0, 0, 0, 0);
            else { const disc = B.CreateDisc('cvRing', { radius: 0.95, tessellation: 40 }, scene); disc.rotation.x = Math.PI / 2; disc.position.y = 0.005; disc.material = flatMat('cvRingM', 0.976, 0.451, 0.086);
                try { hall({ z: 3.2, w: 5, h: 4.5, spots: 4, trussZ: 1.6, wallK: 0.4, beamK: 0.35, club: info.club, front: -6 }); } catch (e) {} }
            await Promise.all([loadLib('anim_football'), loadLib('anim_coach').catch(() => null)]);
            S.containers['staff:coach_costume'] = await loadContainer(ROOT + 'staff/coach_costume.glb');
            S.ready = true; coachTry = Object.assign({}, coachSpec(), { suit: info.suit });
            let C; try { C = makePlayer('cvCoach', 'staff:coach_costume', false); } finally { coachTry = null; }
            await C.dressed;
            C.shadow.setEnabled(false);
            const clip = ['co_weight_shift', 'co_standing_idle'].filter(has)[0] || 'soccer_idle';
            getGroup(C, clip); play(C, clip, true, 1, 0.01); tunePlayerMats();
            const st = { yaw: Math.PI, idle: 0 }; dragYaw(canvas, st);
            return (T, dt) => {
                if (!info.bare && performance.now() > st.idle) st.yaw = Math.PI + Math.sin(T * 0.6) * 0.7;
                C.holder.rotation.y = info.bare ? Math.PI - 0.32 : st.yaw; stepFade(C, dt);
                if (info.bare) { cam.position.set(0, 1.42, -2.15); cam.setTarget(new B.Vector3(0, 1.22, 0)); }
                else { cam.position.set(0, 1.25, -3.9); cam.setTarget(new B.Vector3(0, 0.93, 0)); }
            };
        });
    }
    // info : { club, name, position }
    function modelViewer(container, info) {
        info = info || {};
        return embedded(container, async ({ B, scene, cam, canvas }) => {
            const disc = B.CreateDisc('mvDisc', { radius: 0.9, tessellation: 40 }, scene); disc.rotation.x = Math.PI / 2; disc.material = stdMat('mvDiscM', '#1f2937', '#111827', 0.3);
            const ring = B.CreateDisc('mvRing', { radius: 0.95, tessellation: 40 }, scene); ring.rotation.x = Math.PI / 2; ring.position.y = -0.005; ring.material = flatMat('mvRingM', 0.976, 0.451, 0.086);
            try { hall({ z: 3.2, w: 5, h: 4.5, spots: 4, trussZ: 1.6, wallK: 0.4, beamK: 0.35, club: info.club, front: -6 }); disc.position.y = 0.01; ring.position.y = 0.005; } catch (e) {}
            await loadLib('anim_football'); if (info.cel) await loadLib('anim_extra').catch(() => null);
            S.ready = true;
            const P = await kitPlayer('mv', info.club, info.name, info.position);
            const idle = info.position === 'GB' && has('gk_idle') ? 'gk_idle' : 'soccer_idle';
            getGroup(P, idle); play(P, idle, true, 1, 0.01);
            tunePlayerMats();
            const st = { yaw: Math.PI, idle: 0 }; dragYaw(canvas, st);
            const own = info.cel && SHOP_CEL[info.cel], clip = info.cel ? (own && has(own) ? own : ['cx_victoire', 'cx_poing', 'mv_victory'].filter(has)[0]) : null;
            if (clip) {
                getGroup(P, clip);
                const len = (() => { try { const g = getGroup(P, clip); return (g.to - g.from) / 60 || 2; } catch (e) { return 2; } })(), tr = CX_TRAVEL[clip], D = tr ? tr[0] : Math.min(Math.max(len, 1.6), 6);
                let next = 0.7, end = 0;
                return (T, dt) => {
                    if (!end && T > next) { play(P, clip, false, 1, 0.15); end = T + D; }
                    if (end && T > end) { play(P, idle, true, 1, 0.3); end = 0; next = T + 1.1; }
                    const u = tr && end ? clamp(1 - (end - T) / D, 0, 1) : 0;
                    if (performance.now() > st.idle) st.yaw += (Math.PI * (tr ? 0.62 : 1) - st.yaw) * Math.min(1, dt * 2);
                    P.holder.rotation.y = st.yaw; stepFade(P, dt);
                    const run = tr ? (u - 0.5) * tr[1] * 0.55 * (end ? 1 : 0) : 0;
                    P.holder.position.x = Math.sin(st.yaw) * run; P.holder.position.z = Math.cos(st.yaw) * run;
                    cam.position.set(0, 1.35, -5.0); cam.setTarget(new B.Vector3(0, 0.95, 0));
                };
            }
            return (T, dt) => {
                if (performance.now() > st.idle) st.yaw += dt * 0.5;
                P.holder.rotation.y = st.yaw; stepFade(P, dt);
                cam.position.set(0, 1.2, -4.0); cam.setTarget(new B.Vector3(0, 0.9, 0));
            };
        });
    }


    function signShirt(info, base, acc) {
        const sh = textTex('sgShirt', 256, 300, (c, w, h) => {
            c.clearRect(0, 0, w, h); c.fillStyle = base;
            c.beginPath(); c.moveTo(70, 30); c.lineTo(104, 20); c.quadraticCurveTo(128, 42, 152, 20); c.lineTo(186, 30); c.lineTo(240, 86); c.lineTo(206, 118); c.lineTo(190, 104);
            c.lineTo(190, 290); c.lineTo(66, 290); c.lineTo(66, 104); c.lineTo(50, 118); c.lineTo(16, 86); c.closePath(); c.fill();
            c.fillStyle = acc; c.textAlign = 'center'; c.font = '700 36px Teko, Impact, sans-serif';
            c.fillText(String(info.name || '').split(' ').slice(-1)[0].toUpperCase().slice(0, 12), 128, 150);
            if (info.num) { c.font = '700 100px Teko, Impact, sans-serif'; c.fillText(String(info.num), 128, 262); }
            else { c.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? 14 : 32; c.lineTo(128 + Math.cos(a) * rr, 225 + Math.sin(a) * rr); } c.closePath(); c.fill(); }
        });
        sh.hasAlpha = true;
        const shM = texMat('sgShirtM', sh, 1, true);
        return qz('sgShirtQ', -0.3, 0.3, -0.36, 0.34, 0, shM);
    }
    // ── 9. PRÉSENTATION D'UNE RECRUE ──
    // info : { club, name, position, from, onCue } — devant le mur des partenaires, il tient le maillot du club
    async function signing(container, info) {
        info = info || {};
        let P = null, shirt = null, fl = null;
        return cineRun(container, async ({ B, scene, cam, cue }) => {
            let base = '#f97316', acc = '#ffffff';
            try { const k = clubKit(info.club, false); base = k.base || base; acc = k.accent || k.trim || acc; } catch (e) {}
            const wallTex = sponsorWall('sgWall', scene, info.club);
            qz('sgWallQ', -4.4, 4.4, 0, 4.4, 2.3, texMat('sgWallM', wallTex, 0.95));
            bxz('sgFloor', 0, -0.05, 0, 14, 0.1, 14, stdMat('sgFloorM', '#1f2937', '#0a0e17', 0.25));
            audience(2, 7, -2.2, 0.9, 0.8, 1.0);
            fl = flashPoints(10, { w: 5.6, y: 1.25, z: -2, d: 1.6 });
            await Promise.all([loadLib('anim_football'), loadLib('anim_coach').catch(() => null)]);
            S.ready = true;
            P = await kitPlayer('sg', info.club, info.name, info.position);
            P.holder.position.set(0, 0, 1.5); P.holder.rotation.y = Math.PI;
            tunePlayerMats();
            setPose(P, 'stand');
            // le maillot tendu entre ses mains : couleurs du club et son nom
            shirt = signShirt(info, base, acc);
            cue('start');
            return (T, dt) => {
                gripArms(P, 0);
                const hm = handsMid(P);
                if (hm) { shirt.position.set(hm.mid.x, hm.mid.y - 0.12, hm.mid.z - 0.06); }
                if (Math.random() < (T > 2 && T < 5 ? 0.25 : 0.06)) fl.burst(T > 2 && T < 5 ? 2 : 1);
                if (T > 2 && !P._said) { P._said = true; cue('present'); try { SFX.applause(0.6); } catch (e) {} }
                let p, l;
                if (T < 2) { const u = ease3(T / 2); p = new B.Vector3(lerp3(1.2, 0.6, u), 1.5, lerp3(-4.6, -3.6, u)); l = new B.Vector3(0, 1.35, 1.5); }
                else if (T < 5) { const u = ease3((T - 2) / 3); p = new B.Vector3(lerp3(0.5, 0.25, u), 1.55, lerp3(-2.4, -1.5, u)); l = new B.Vector3(0, 1.32, 1.5); }
                else { const u = ease3(Math.min(1, (T - 5) / 1.2)); p = new B.Vector3(lerp3(0.25, -0.35, u), 1.62, lerp3(-1.5, -1.1, u)); l = new B.Vector3(0, 1.45, 1.5); }
                cam.position.copyFrom(p); cam.setTarget(l);
                if (T > 6 && !P._tap) { P._tap = true; cue('tap'); }
                if (T > 12) return 'end';
            };
        }, { onCue: info.onCue, fov: 0.62, home: info.club });
    }

    // ── LA COUR : la veille du match capital, le coach rejoint son meilleur joueur chez lui ──
    // Une cour familiale de Yopougon à la tombée de la nuit : sable rouge, manguier, tôles, linge, ampoule nue.
    // info : { club, player: { name, position }, lines: [{ who: 'coach'|'joueur', pose, pause, dur, g }], portrait, onCue }
    // portrait : cadrage vertical (Reels, 9:16) — champ élargi, personnages recentrés.
    // Le temps suit l'horloge réelle (celle des voix), pas l'horloge ralentie de cineRun.
    // Signaux : start, line (i), title, tap, end.
    const COUR_IN = 6.4, COUR_OUT = 8.5;
    async function courtyard(container, info) {
        info = info || {};
        const lines = (info.lines || []).map(l => Object.assign({}, l));
        let at = COUR_IN;
        lines.forEach(l => { l.start = at + (l.pause || 0); at = l.start + Math.max(1, l.dur || 3); });
        const outT = at + 0.6;
        return cineRun(container, async ({ B, scene, cam, hemi, sun, lowEnd, cue }) => {
            const V = (x, y, z) => new B.Vector3(x, y, z);
            const tex = (name, w, h, draw) => { const t = textTex(name, w, h, draw); t.wrapU = t.wrapV = 1; return t; };
            const litMat = (name, t, spec, em) => { const m = new B.StandardMaterial(name, scene); m.diffuseTexture = t; m.specularColor = new B.Color3(spec || 0.02, spec || 0.02, spec || 0.02);
                if (em) m.emissiveColor = B.Color3.FromHexString(em); m.backFaceCulling = false; return m; };
            const R = rng(20261130);
            // mur vertical de (x0, z0) à (x1, z1), texture répétée tous les « rep » mètres
            const vq = (g, x0, z0, x1, z1, y0, y1, rep) => { const L = Math.hypot(x1 - x0, z1 - z0) / (rep || 2.5);
                gQuad(g, [x0, y0, z0], [x1, y0, z1], [x1, y1, z1], [x0, y1, z0], [0, 0], [L, 0], [L, 1], [0, 1]); };
            // éclairage des deux faces : l'ordre des sommets n'a plus d'importance
            const mesh = (name, build, mat, flat) => { const g = geo(); build(g); if (!flat && mat.getClassName() === 'StandardMaterial') mat.twoSidedLighting = true;
                const m = toMesh(name, g, mat, true); return m && !flat ? faceNormals(m) : m; };

            // ── lumière du soir : ciel bleu nuit, soleil couchant orange rasant, ampoule nue sous la tôle ──
            scene.clearColor = B.Color4.FromHexString('#1a1730ff');
            hemi.intensity = 0.62; hemi.diffuse = B.Color3.FromHexString('#9fb2e0'); hemi.groundColor = B.Color3.FromHexString('#4a2a1c');
            sun.direction = V(0.85, -0.32, 0.4); sun.intensity = 0.95; sun.diffuse = B.Color3.FromHexString('#ff9450');
            const bulb = new B.PointLight('cBulb', V(3.9, 2.18, 3.0), scene);
            bulb.diffuse = B.Color3.FromHexString('#ffbd70'); bulb.intensity = 1.6; bulb.range = 10;
            const tv = new B.PointLight('cTv', V(4.6, 1.2, -0.8), scene);
            tv.diffuse = B.Color3.FromHexString('#7fa8ff'); tv.intensity = 0.25; tv.range = 3.5;
            scene.fogMode = 2; scene.fogDensity = 0.012; scene.fogColor = B.Color3.FromHexString('#3b3050');

            // ── ciel : dégradé crépuscule (bleu nuit → violet → orange sur l'horizon, côté soleil) ──
            const skyT = tex('cSky', 64, 512, (c, w, h) => {
                const g = c.createLinearGradient(0, 0, 0, h);
                g.addColorStop(0, '#0b1230'); g.addColorStop(0.45, '#2c2552'); g.addColorStop(0.72, '#7a3f5e'); g.addColorStop(0.86, '#e0703a'); g.addColorStop(0.93, '#ffb066'); g.addColorStop(1, '#ffcf8a');
                c.fillStyle = g; c.fillRect(0, 0, w, h);
            });
            const skyM = texMat('cSkyM', skyT, 1); skyM.fogEnabled = false;
            const skyDim = texMat('cSkyD', skyT, 0.55); skyDim.fogEnabled = false;      // l'est est déjà dans la nuit
            mesh('cSkyW', g => vq(g, -70, -70, -70, 70, -6, 55, 140), skyM, true);
            mesh('cSkyN', g => vq(g, -70, 70, 70, 70, -6, 55, 140), skyM, true);
            mesh('cSkyS', g => vq(g, 70, -70, -70, -70, -6, 55, 140), skyDim, true);
            mesh('cSkyE', g => vq(g, 70, 70, 70, -70, -6, 55, 140), skyDim, true);
            const zen = flatMat('cZen', 0.043, 0.07, 0.19); zen.fogEnabled = false;
            mesh('cSkyTop', g => gQuad(g, [-70, 55, -70], [70, 55, -70], [70, 55, 70], [-70, 55, 70]), zen, true);
            // première étoile et croissant de lune
            const star0 = B.CreateSphere('cStar', { diameter: 0.25, segments: 4 }, scene); star0.material = flatMat('cStarM', 1, 0.95, 0.85); star0.material.fogEnabled = false; star0.position = V(30, 38, 55);

            // ── sol : latérite rouge, tassée, avec des traces ──
            const groundT = tex('cGround', 512, 512, (c, w, h) => {
                c.fillStyle = '#9b4a2a'; c.fillRect(0, 0, w, h);
                for (let i = 0; i < 2600; i++) { const r = R(); c.fillStyle = r < 0.33 ? 'rgba(70,30,15,.35)' : r < 0.66 ? 'rgba(190,105,60,.3)' : 'rgba(230,170,120,.18)';
                    const s = 1 + R() * 5; c.fillRect(R() * w, R() * h, s, s); }
                for (let i = 0; i < 14; i++) { const g = c.createRadialGradient(R() * w, R() * h, 0, R() * w, R() * h, 40 + R() * 80); g.addColorStop(0, 'rgba(60,25,12,.25)'); g.addColorStop(1, 'rgba(60,25,12,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); }
                c.strokeStyle = 'rgba(55,22,10,.28)'; c.lineWidth = 6;
                for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(0, R() * h); c.bezierCurveTo(w * 0.3, R() * h, w * 0.6, R() * h, w, R() * h); c.stroke(); }
            });
            const groundM = litMat('cGroundM', groundT, 0.01);
            mesh('cGroundQ', g => gQuad(g, [-40, 0, -40], [40, 0, -40], [40, 0, 40], [-40, 0, 40], [0, 0], [26, 0], [26, 26], [0, 26]), groundM);

            // ── murs de la cour : ciment badigeonné, bas peint en vert qui s'écaille ──
            const wallT = tex('cWall', 512, 256, (c, w, h) => {
                c.fillStyle = '#d4b07a'; c.fillRect(0, 0, w, h);
                for (let i = 0; i < 900; i++) { c.fillStyle = R() < 0.5 ? 'rgba(120,90,50,.12)' : 'rgba(255,240,210,.1)'; c.fillRect(R() * w, R() * h, 2 + R() * 9, 2 + R() * 9); }
                const band = h * 0.62;
                c.fillStyle = '#3e6b54'; c.fillRect(0, band, w, h - band);
                for (let i = 0; i < 40; i++) { c.fillStyle = '#c9a774'; c.beginPath(); c.ellipse(R() * w, band + R() * (h - band), 3 + R() * 14, 2 + R() * 8, R() * 3, 0, Math.PI * 2); c.fill(); }
                c.fillStyle = 'rgba(40,20,10,.35)'; c.fillRect(0, h - 18, w, 18);
                for (let i = 0; i < 12; i++) { const x = R() * w, g = c.createLinearGradient(0, 0, 0, band); g.addColorStop(0, 'rgba(90,60,30,.25)'); g.addColorStop(1, 'rgba(90,60,30,0)'); c.fillStyle = g; c.fillRect(x, 0, 4 + R() * 10, band); }
                c.fillStyle = '#b8955e'; c.fillRect(0, 0, w, 8);
            });
            const wallM = litMat('cWallM', wallT, 0.03);
            const WH = 2.3;
            mesh('cWalls', g => {
                vq(g, -5, -4.5, -5, 5.5, 0, WH); vq(g, -5, 5.5, -4.2, 5.5, 0, WH); vq(g, -2.8, 5.5, 5, 5.5, 0, WH);
                vq(g, 5, -4.5, -5, -4.5, 0, WH);
                // dessus des murs (chaperon)
                gQuad(g, [-5.12, WH, -4.5], [-4.88, WH, -4.5], [-4.88, WH, 5.5], [-5.12, WH, 5.5]);
                gQuad(g, [-5, WH, 5.38], [5, WH, 5.38], [5, WH, 5.62], [-5, WH, 5.62]);
                gQuad(g, [-5, WH, -4.62], [5, WH, -4.62], [5, WH, -4.38], [-5, WH, -4.38]);
            }, wallM);
            // tessons de bouteille sur le mur du fond (classique des cours d'Abidjan)
            const glassM = stdMat('cGlass', '#2f6b3a', '#0b2a12', 0.6);
            mesh('cShards', g => { for (let x = -4.9; x < 4.9; x += 0.16) { if (x > -4.3 && x < -2.7) continue; const hh = 0.05 + R() * 0.07;
                gTri(g, [x, WH, 5.5], [x + 0.06, WH, 5.5], [x + 0.03, WH + hh, 5.5], Z2, Z2, Z2); } }, glassM);
            // portail en tôle bleue, entrouvert
            const gateT = tex('cGate', 256, 256, (c, w, h) => {
                c.fillStyle = '#2d5a86'; c.fillRect(0, 0, w, h);
                for (let x = 0; x < w; x += 16) { c.fillStyle = 'rgba(0,0,0,.18)'; c.fillRect(x, 0, 4, h); }
                for (let i = 0; i < 60; i++) { c.fillStyle = 'rgba(150,70,30,' + (0.2 + R() * 0.4) + ')'; c.fillRect(R() * w, R() * h, 3 + R() * 10, 2 + R() * 6); }
                c.fillStyle = '#1d3d5c'; c.fillRect(0, 0, w, 10); c.fillRect(0, h - 10, w, 10); c.fillRect(0, h / 2 - 4, w, 8);
            });
            const gateM = litMat('cGateM', gateT, 0.15);
            mesh('cGateA', g => gQuad(g, [-4.2, 0.03, 5.5], [-3.5, 0.03, 5.5], [-3.5, 2.05, 5.5], [-4.2, 2.05, 5.5], [0, 0], [1, 0], [1, 1], [0, 1]), gateM);
            mesh('cGateB', g => gQuad(g, [-2.8, 0.03, 5.5], [-2.8, 0.03, 6.2], [-2.8, 2.05, 6.2], [-2.8, 2.05, 5.5], [0, 0], [1, 0], [1, 1], [0, 1]), gateM);

            // ── la maison (côté droit) : façade, porte au rideau en pagne, fenêtre où brille la télé ──
            const houseT = tex('cHouse', 512, 256, (c, w, h) => {
                c.fillStyle = '#e3c9a0'; c.fillRect(0, 0, w, h);
                for (let i = 0; i < 700; i++) { c.fillStyle = 'rgba(110,80,50,.1)'; c.fillRect(R() * w, R() * h, 2 + R() * 8, 2 + R() * 8); }
                c.fillStyle = '#7a4b2c'; c.fillRect(0, h * 0.8, w, h * 0.2);
            });
            const houseM = litMat('cHouseM', houseT, 0.03);
            mesh('cHouseW', g => vq(g, 4.98, -4.5, 4.98, 5.5, 0, 2.9, 3.3), houseM);
            const wax = (name, a, b, cc) => tex(name, 256, 256, (c, w, h) => {
                c.fillStyle = a; c.fillRect(0, 0, w, h);
                for (let y = 0; y < h; y += 64) for (let x = 0; x < w; x += 64) {
                    c.fillStyle = b; c.beginPath(); c.arc(x + 32, y + 32, 24, 0, Math.PI * 2); c.fill();
                    c.fillStyle = cc; c.beginPath(); c.arc(x + 32, y + 32, 12, 0, Math.PI * 2); c.fill();
                    c.fillStyle = a; c.beginPath(); c.arc(x + 32, y + 32, 5, 0, Math.PI * 2); c.fill();
                    c.fillStyle = b; c.fillRect(x, y + 60, 64, 4);
                }
            });
            const curtM = litMat('cCurtM', wax('cWax1', '#f2a20c', '#0f5d8c', '#d6371f'), 0.02);
            mesh('cDoor', g => gQuad(g, [4.96, 0, 1.6], [4.96, 0, 2.5], [4.96, 2.05, 2.5], [4.96, 2.05, 1.6], [0, 0], [1.2, 0], [1.2, 2.6], [0, 2.6]), curtM);
            const winT = tex('cWin', 128, 128, (c, w, h) => { c.fillStyle = '#0b1220'; c.fillRect(0, 0, w, h); c.fillStyle = '#2b4f8f'; c.fillRect(18, 30, 70, 50);
                c.strokeStyle = '#3a3f46'; c.lineWidth = 6; for (let x = 10; x < w; x += 22) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); } });
            const winM = texMat('cWinM', winT, 0.9);
            mesh('cWindow', g => gQuad(g, [4.96, 0.95, -1.4], [4.96, 0.95, -0.3], [4.96, 1.85, -0.3], [4.96, 1.85, -1.4], [0, 0], [1, 0], [1, 1], [0, 1]), winM, true);
            // auvent en tôle ondulée rouillée, porté par deux poteaux en bois
            const tinT = tex('cTin', 256, 256, (c, w, h) => {
                for (let x = 0; x < w; x += 4) { const k = (Math.sin(x / 4 * 0.9) + 1) / 2; c.fillStyle = `rgb(${110 + k * 50},${100 + k * 40},${92 + k * 30})`; c.fillRect(x, 0, 4, h); }
                for (let i = 0; i < 90; i++) { c.fillStyle = 'rgba(140,60,20,' + (0.15 + R() * 0.45) + ')'; c.beginPath(); c.ellipse(R() * w, R() * h, 4 + R() * 26, 3 + R() * 14, 0, 0, Math.PI * 2); c.fill(); }
            });
            const tinM = litMat('cTinM', tinT, 0.25);
            mesh('cAwning', g => gQuad(g, [3.2, 2.32, 0.6], [5.0, 2.62, 0.6], [5.0, 2.62, 5.4], [3.2, 2.32, 5.4], [0, 0], [1, 0], [1, 3], [0, 3]), tinM);
            const woodM = stdMat('cWood', '#5b3a22', '#120a05', 0.04);
            mesh('cPosts', g => { gTube(g, [3.25, 0, 0.7], [3.25, 2.33, 0.7], 0.05, 6); gTube(g, [3.25, 0, 5.3], [3.25, 2.33, 5.3], 0.05, 6); }, woodM);
            // l'ampoule nue au bout de son fil
            mesh('cCord', g => gTube(g, [3.9, 2.42, 3.0], [3.9, 2.24, 3.0], 0.006, 4), flatMat('cCordM', 0.05, 0.05, 0.05));
            const bulbM = flatMat('cBulbM', 1, 0.86, 0.6); const bulbS = B.CreateSphere('cBulbS', { diameter: 0.09, segments: 8 }, scene); bulbS.material = bulbM; bulbS.position = V(3.9, 2.18, 3.0);
            const halo = B.CreatePlane('cHalo', { size: 0.32 }, scene); halo.billboardMode = 7; halo.position = bulbS.position.clone();
            halo.material = texMat('cHaloM', tex('cHaloT', 64, 64, (c, w, h) => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,210,140,.9)'); g.addColorStop(1, 'rgba(255,190,110,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); }), 1, true);
            halo.material.alpha = 0.55; halo.material.fogEnabled = false;

            // ── le manguier et le banc en bois dessous ──
            const barkM = stdMat('cBark', '#3d2a1c', '#0a0604', 0.02);
            mesh('cTrunk', g => { gTube(g, [2.1, 0, 4.4], [2.0, 1.9, 4.5], 0.2, 9); gTube(g, [2.0, 1.8, 4.5], [1.2, 2.9, 4.2], 0.11, 7); gTube(g, [2.0, 1.8, 4.5], [2.9, 3.0, 4.9], 0.12, 7); gTube(g, [2.0, 1.9, 4.5], [2.1, 3.3, 3.9], 0.1, 7); }, barkM);
            const leafA = stdMat('cLeafA', '#1f3d1c', '#050d04', 0.08), leafB = stdMat('cLeafB', '#2c5226', '#081206', 0.08);
            for (let i = 0; i < 26; i++) {
                const a = R() * Math.PI * 2, r = R() * 2.0, l = B.CreateSphere('cLeaf' + i, { diameter: 1.1 + R() * 1.0, segments: 7 }, scene);
                l.position = V(2.0 + Math.cos(a) * r, 3.0 + R() * 1.3 - r * 0.25, 4.3 + Math.sin(a) * r * 0.8); l.scaling.y = 0.72; l.material = R() < 0.5 ? leafA : leafB;
            }
            mesh('cMangos', g => { for (let i = 0; i < 9; i++) gBox(g, 1.2 + R() * 1.8, 2.45 + R() * 0.4, 3.6 + R() * 1.4, 0.07, 0.1, 0.07); }, stdMat('cMango', '#a8b33a', '#1e2108', 0.2));
            mesh('cBench', g => { gBox(g, 2.0, 0.42, 3.42, 2.5, 0.06, 0.36); [0.9, 3.1].forEach(x => { gBox(g, x, 0.2, 3.3, 0.06, 0.4, 0.06); gBox(g, x, 0.2, 3.54, 0.06, 0.4, 0.06); }); }, woodM);
            // chaises en plastique, bassines, bouteille de gaz, fourneau à charbon, linge
            const chairM = stdMat('cChair', '#e8e6df', '#1b1a18', 0.3), chairR = stdMat('cChairR', '#b3221b', '#200504', 0.3);
            const chair = (name, x, z, yaw, m) => mesh(name, g => {
                const c = Math.cos(yaw), s = Math.sin(yaw), P = (dx, dy, dz) => [x + dx * c + dz * s, dy, z - dx * s + dz * c];
                gQuad(g, P(-0.22, 0.44, -0.2), P(0.22, 0.44, -0.2), P(0.22, 0.44, 0.2), P(-0.22, 0.44, 0.2));
                gQuad(g, P(-0.22, 0.44, 0.2), P(0.22, 0.44, 0.2), P(0.2, 0.9, 0.27), P(-0.2, 0.9, 0.27));
                [[-0.2, -0.18], [0.2, -0.18], [-0.2, 0.18], [0.2, 0.18]].forEach(([a, b]) => gTube(g, P(a, 0.44, b), P(a * 1.15, 0, b * 1.15), 0.02, 5));
            }, m);
            chair('cChair1', 4.1, 0.2, -1.9, chairM); chair('cChair2', 3.5, -0.8, -1.2, chairM); chair('cChair3', -3.6, 0.8, 0.6, chairR);
            const basinM = stdMat('cBasin', '#2f7fbf', '#06121e', 0.4), basinR = stdMat('cBasinR', '#d24a2a', '#200a05', 0.4);
            mesh('cBasins', g => { gTube(g, [-4.3, 0, 3.6], [-4.3, 0.22, 3.6], 0.33, 12); gTube(g, [-3.6, 0, 4.4], [-3.6, 0.38, 4.4], 0.16, 10); }, basinM);
            mesh('cBasins2', g => { gTube(g, [-4.4, 0.22, 3.0], [-4.4, 0.36, 3.0], 0.3, 12); gTube(g, [4.4, 0, 4.6], [4.4, 0.55, 4.6], 0.15, 10); }, basinR);
            mesh('cStove', g => { gTube(g, [3.8, 0, -2.8], [3.8, 0.28, -2.8], 0.15, 8); gTube(g, [3.8, 0.28, -2.8], [3.8, 0.34, -2.8], 0.2, 8); }, stdMat('cIron', '#26221f', '#080706', 0.3));
            const ember = B.CreateSphere('cEmber', { diameter: 0.18, segments: 6 }, scene); ember.material = flatMat('cEmberM', 1, 0.35, 0.08); ember.position = V(3.8, 0.33, -2.8); ember.scaling.y = 0.3;
            const ropeM = flatMat('cRope', 0.12, 0.11, 0.1);
            mesh('cLine', g => { gTube(g, [-4.6, 1.85, -2.6], [-0.4, 1.8, -3.4], 0.008, 4); gTube(g, [-0.4, 0, -3.4], [-0.4, 1.9, -3.4], 0.03, 5); }, ropeM, true);
            const waxM = [litMat('cW2', wax('cWax2', '#0e7a4a', '#f5d20a', '#e2451c'), 0.02), litMat('cW3', wax('cWax3', '#7b1fa2', '#f39c12', '#ffffff'), 0.02), litMat('cW4', wax('cWax4', '#c0392b', '#1f2b6c', '#f1c40f'), 0.02)];
            const cloths = [];
            [[-4.1, 0.75], [-3.1, 0.6], [-2.2, 0.85], [-1.2, 0.55]].forEach(([x, w], i) => {
                const z0 = -2.6 - (x + 4.6) / 4.2 * 0.8, x1 = x + w, z1 = -2.6 - (x1 + 4.6) / 4.2 * 0.8, y = 1.84 - (x + 4.6) / 4.2 * 0.05;
                const m = mesh('cCloth' + i, g => gQuad(g, [x, y - 1.0, z0], [x1, y - 1.0, z1], [x1, y, z1], [x, y, z0], [0, 0], [w * 2, 0], [w * 2, 2], [0, 2]), waxM[i % 3]);
                m.setPivotPoint(V(x + w / 2, y, (z0 + z1) / 2)); cloths.push(m);
            });

            // ── au-delà des murs : toits de tôle, immeubles, poteaux et fils électriques, antenne-relais ──
            const roofM = stdMat('cRoofs', '#2a2230', '#0b0810', 0.05), winLit = flatMat('cWinLit', 1, 0.72, 0.38);
            mesh('cCity', g => {
                for (let i = 0; i < 70; i++) {
                    const a = R() * Math.PI * 2, r = 9 + R() * 30, x = Math.cos(a) * r, z = Math.sin(a) * r + 1;
                    if (Math.abs(x) < 6.5 && z > -5.5 && z < 6.5) continue;
                    const hh = r < 16 ? 2.6 + R() * 2.5 : 3 + R() * 10;
                    gBox(g, x, hh / 2, z, 2.5 + R() * 4, hh, 2.5 + R() * 4);
                }
            }, roofM);
            mesh('cCityWin', g => { for (let i = 0; i < 90; i++) { const a = R() * Math.PI * 2, r = 16 + R() * 22, x = Math.cos(a) * r, z = Math.sin(a) * r + 1, y = 1.5 + R() * 7;
                const nx = -Math.cos(a), nz = -Math.sin(a), tx = -nz * 0.2, tz = nx * 0.2;
                gQuad(g, [x - tx, y, z - tz], [x + tx, y, z + tz], [x + tx, y + 0.35, z + tz], [x - tx, y + 0.35, z - tz]); } }, winLit, true);
            mesh('cPoles', g => { gTube(g, [-6.2, 0, 7.2], [-6.2, 7.5, 7.2], 0.09, 6); gTube(g, [6.5, 0, 7.6], [6.5, 7.5, 7.6], 0.09, 6); gBox(g, -6.2, 7.0, 7.2, 1.2, 0.08, 0.08);
                [[-6.7, -5.5], [-6.2, -0.4], [-5.7, 4.9]].forEach(([a, b], k) => { gTube(g, [a, 7.0, 7.2], [b, 3.2 + k * 0.3, -2.5], 0.012, 4); gTube(g, [a, 7.0, 7.2], [6.0 + k * 0.5, 7.0, 7.6], 0.012, 4); });
                gTube(g, [-14, 0, 22], [-14, 24, 22], 0.25, 6); gTube(g, [-15, 0, 21], [-14, 24, 22], 0.07, 4); gTube(g, [-13, 0, 23], [-14, 24, 22], 0.07, 4); }, flatMat('cPoleM', 0.09, 0.08, 0.1), true);
            const mastLamp = B.CreateSphere('cMastL', { diameter: 0.35, segments: 6 }, scene); mastLamp.material = flatMat('cMastLM', 1, 0.1, 0.05); mastLamp.material.fogEnabled = false; mastLamp.position = V(-14, 24.3, 22);
            // le ballon, posé dans le sable
            const ballT = tex('cBallT', 256, 128, (c, w, h) => { c.fillStyle = '#efefe8'; c.fillRect(0, 0, w, h); c.fillStyle = '#1b1b1b';
                for (let i = 0; i < 12; i++) { const x = (i % 6) * 44 + (i < 6 ? 0 : 22), y = i < 6 ? 34 : 94; c.beginPath(); for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; c.lineTo(x + Math.cos(a) * 13, y + Math.sin(a) * 13); } c.fill(); }
                c.fillStyle = 'rgba(155,74,42,.35)'; c.fillRect(0, h * 0.7, w, h * 0.3); });
            const ball = B.CreateSphere('cBall', { diameter: 0.22, segments: 14 }, scene); ball.material = litMat('cBallM', ballT, 0.2); ball.position = V(2.75, 0.11, 2.75);

            // ── l'air du soir : papillons de nuit autour de l'ampoule, fumée du fourneau ──
            const dot = tex('cDot', 32, 32, (c, w, h) => { const g = c.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); });
            const psys = [];
            try {
                const moths = new B.ParticleSystem('cMoths', lowEnd ? 8 : 24, scene);
                moths.particleTexture = dot; moths.emitter = bulbS.position.clone(); moths.minEmitBox = V(-0.4, -0.3, -0.4); moths.maxEmitBox = V(0.4, 0.2, 0.4);
                moths.color1 = new B.Color4(1, 0.85, 0.6, 0.9); moths.color2 = new B.Color4(1, 0.75, 0.5, 0.6); moths.colorDead = new B.Color4(0, 0, 0, 0);
                moths.minSize = 0.015; moths.maxSize = 0.035; moths.minLifeTime = 1.2; moths.maxLifeTime = 3; moths.emitRate = lowEnd ? 4 : 10; moths.blendMode = 0;
                moths.direction1 = V(-0.3, -0.2, -0.3); moths.direction2 = V(0.3, 0.25, 0.3); moths.minEmitPower = 0.05; moths.maxEmitPower = 0.25; moths.gravity = V(0, 0, 0);
                moths.start(); psys.push(moths);
                if (!lowEnd) {
                    const smoke = new B.ParticleSystem('cSmoke', 40, scene);
                    smoke.particleTexture = dot; smoke.emitter = V(3.8, 0.36, -2.8); smoke.minEmitBox = V(-0.08, 0, -0.08); smoke.maxEmitBox = V(0.08, 0, 0.08);
                    smoke.color1 = new B.Color4(0.6, 0.58, 0.6, 0.18); smoke.color2 = new B.Color4(0.5, 0.48, 0.5, 0.12); smoke.colorDead = new B.Color4(0.3, 0.3, 0.35, 0);
                    smoke.minSize = 0.25; smoke.maxSize = 0.6; smoke.minLifeTime = 2.5; smoke.maxLifeTime = 4.5; smoke.emitRate = 6; smoke.blendMode = 2;
                    smoke.direction1 = V(-0.05, 1, -0.05); smoke.direction2 = V(0.15, 1, 0.1); smoke.minEmitPower = 0.15; smoke.maxEmitPower = 0.3; smoke.gravity = V(0.04, 0.02, 0);
                    smoke.start(); psys.push(smoke);
                }
            } catch (e) {}

            // ── image : étalonnage film (ACES, contraste, vignettage, grain, halo des lumières) ──
            try {
                const p = new B.DefaultRenderingPipeline('cPipe', !lowEnd, scene, [cam]);
                p.fxaaEnabled = true;
                p.bloomEnabled = !lowEnd; p.bloomThreshold = 0.86; p.bloomWeight = 0.25; p.bloomKernel = 48; p.bloomScale = 0.5;
                p.imageProcessingEnabled = true;
                const ip = p.imageProcessing;
                ip.toneMappingEnabled = true; ip.toneMappingType = 1; ip.contrast = 1.18; ip.exposure = 1.3;
                ip.vignetteEnabled = true; ip.vignetteWeight = 2.6; ip.vignetteStretch = 0.4; ip.vignetteColor = new B.Color4(0.02, 0.01, 0.03, 0);
                p.grainEnabled = !lowEnd; if (p.grain) { p.grain.intensity = 7; p.grain.animated = true; }
                p.chromaticAberrationEnabled = !lowEnd; if (p.chromaticAberration) p.chromaticAberration.aberrationAmount = 10;
            } catch (e) { console.warn('[La cour] post-traitements', e); }

            // ── les deux personnages ──
            await Promise.all([loadLib('anim_football'), loadLib('anim_coach').catch(() => null)]);
            S.ready = true;
            const pl = info.player || {};
            const star = await kitPlayer('cStar', info.club, pl.name || 'Joueur', pl.position || 'MC');
            S.containers['staff:coach_survet'] = await loadContainer(ROOT + 'staff/coach_survet.glb');
            const coach = makePlayer('cCoach', 'staff:coach_survet', false);
            S.players.H = [star]; S.players.A = [coach];
            tunePlayerMats();
            const idle = has('co_standing_idle') ? 'co_standing_idle' : 'soccer_idle', walk = has('walk') ? 'walk' : 'jog_forward';
            const sitAt = (P, x, z) => { setPose(P, 'sit'); P.holder.position.set(x, SEAT_TOP - SIT_DROP * P.holder.scaling.y, z); P.holder.rotation.y = Math.PI; P.hy = 0; };
            const standAt = (P, x, z) => { clearPose(P); P.holder.position.set(x, 0, z); play(P, idle, true, 1, 0.01); };
            const face = (P, Q) => { P.holder.rotation.y = Math.atan2(Q.holder.position.x - P.holder.position.x, Q.holder.position.z - P.holder.position.z); };
            sitAt(star, 2.45, 3.32);
            coach.holder.position.set(-3.2, 0, 6.8); coach.holder.rotation.y = Math.PI; play(coach, walk, true, 1, 0.01);
            const ROLE = { coach, joueur: star };
            const other = P => P === coach ? star : coach;
            const headOf = P => { const p = P.holder.position; return V(p.x, p.y + (P.posed ? 1.6 : 1.62) * P.holder.scaling.y, p.z); };
            // assis (os figés) : la tête se tourne vers l'autre et bouge quand il parle
            const headLive = (P, talk, T) => {
                const bq = P.baseQ; if (!P.posed || !bq || !bq.Head) return;
                const Q = other(P), rel = clamp(angDiff(P.holder.rotation.y, Math.atan2(Q.holder.position.x - P.holder.position.x, Q.holder.position.z - P.holder.position.z)), -1.2, 1.2);
                P.hy = (P.hy || 0) + (-rel * 57.3 * 0.85 - (P.hy || 0)) * 0.06;
                const nod = talk ? Math.sin(T * 6.3) * 2.6 + Math.sin(T * 2.1) * 2.2 : Math.sin(T * 0.9) * 1.2 - 4;
                const hb = P.bones.get('mixamorig:Head'); if (hb) hb.rotationQuaternion = bq.Head.multiply(qAx('y', P.hy)).multiply(qAx('x', nod + (talk ? 0 : 6)));
                const sb = P.bones.get('mixamorig:Spine1'); if (sb && bq.Spine1) sb.rotationQuaternion = bq.Spine1.multiply(qAx('x', talk ? 9 : 5)).multiply(qAx('y', P.hy * 0.25));
            };

            // ── déplacements : le coach entre par le portail, et repart à la fin ──
            const pathIn = [[-3.2, 6.8], [-3.2, 4.7], [-1.4, 3.0], [1.35, 2.15]], pathOut = [[1.3, 2.1], [-1.4, 3.1], [-3.2, 4.7], [-3.2, 7.2]];
            const walker = (P, pts, t0, speed) => {
                const seg = []; let L = 0; for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(d); L += d; }
                return { L, end: t0 + L / speed, at(T) {
                    let s = clamp((T - t0) * speed, 0, L);
                    for (let i = 0; i < seg.length; i++) { if (s <= seg[i] || i === seg.length - 1) { const u = seg[i] ? Math.min(1, s / seg[i]) : 1, a = pts[i], b = pts[i + 1];
                        P.holder.position.x = lerp3(a[0], b[0], u); P.holder.position.z = lerp3(a[1], b[1], u);
                        const yaw = Math.atan2(b[0] - a[0], b[1] - a[1]); P.holder.rotation.y += angDiff(P.holder.rotation.y, yaw) * 0.12; return; } s -= seg[i]; }
                } };
            };
            const wIn = walker(coach, pathIn, 0.6, 1.3);
            let wOut = null;

            // ── découpage : chaque réplique a son plan ; coupe franche à chaque changement ──
            const PORT = !!info.portrait, SK = PORT ? 0.4 : 1, FK = PORT ? 1.55 : 1;   // vertical : décalages latéraux réduits, champ élargi
            const flat = (a, b) => { const d = b.subtract(a); d.y = 0; d.normalize(); return d; };
            const ots = (A, T, side, back, up) => { const a = headOf(A), b = headOf(T), d = flat(a, b), r = V(d.z, 0, -d.x);
                return { p: a.subtract(d.scale(back)).add(r.scale(side * SK)).add(V(0, up, 0)), l: b.add(V(0, -0.04, 0)) }; };
            const cu = (T, F, dist, side, up) => { const t = headOf(T), d = flat(t, headOf(F)), r = V(d.z, 0, -d.x);
                return { p: t.add(d.scale(dist)).add(r.scale(side * SK)).add(V(0, up, 0)), l: t.add(V(0, -0.03, 0)) }; };
            const mid = () => headOf(coach).add(headOf(star)).scale(0.5);
            const SHOTS = [
                u => Object.assign(ots(star, coach, 0.34, lerp3(0.62, 0.48, u), 0.02), { fov: 0.62 }),
                u => Object.assign(cu(star, coach, lerp3(1.25, 1.08, u), -0.28, 0.12), { fov: 0.5 }),
                u => Object.assign(cu(coach, star, lerp3(1.35, 1.12, u), 0.3, -0.2), { fov: 0.5 }),
                u => Object.assign(cu(star, coach, lerp3(1.0, 0.82, u), -0.18, 0.06), { fov: 0.44 }),
                u => u < 0.42 ? { p: V(lerp3(1.55, 1.85, u / 0.42), 0.32, 2.2), l: V(2.55, 0.12, 2.95), fov: 0.55 }
                    : { p: V(lerp3(1.75, 1.95, u), 1.0, lerp3(1.05, 1.25, u)), l: mid().add(V(0, -0.1, 0)), fov: 0.6 },
                u => ({ p: V(lerp3(-0.35, -0.15, u), 1.12, lerp3(2.85, 2.95, u)), l: headOf(coach).add(V(0.25, -0.05, 0)), fov: 0.52 }),
                u => Object.assign(cu(star, V0, lerp3(0.95, 0.85, u), 0.12, 0.04), { fov: 0.44 }),
                u => Object.assign(cu(coach, V1, lerp3(0.95, 0.78, u), -0.12, 0.02), { fov: 0.44 }),
                // contre-plongée de côté : le coach reste hors du champ
                u => { const h = headOf(star), d = flat(h, headOf(coach)), r = V(d.z, 0, -d.x); return { p: h.add(d.scale(0.5)).add(r.scale(lerp3(1.7, 1.5, u))).add(V(0, -1.0, 0)), l: h.add(V(0, 0.08, 0)), fov: 0.6 }; },
                u => Object.assign(ots(star, coach, -0.32, lerp3(0.55, 0.45, u), 0.05), { fov: 0.55 }),
                u => { const m = mid(), d = flat(headOf(coach), headOf(star)), r = V(d.z, 0, -d.x); return { p: m.add(r.scale(-3.1)).add(V(lerp3(-0.3, 0.3, u), -0.1, 0)), l: m.add(V(0, -0.15, 0)), fov: 0.58 }; }
            ];
            // un point de vue « de face » pour les gros plans assis (le banc regarde vers -z)
            const V0 = { holder: { position: V(2.0, 0, 0.5), scaling: V(1, 1, 1) }, posed: true }, V1 = { holder: { position: V(3.1, 0, 1.5), scaling: V(1, 1, 1) }, posed: true };

            let cur = -1, outro = false, titled = false, tapped = false, rt0 = 0, wasFake = false, talkUntil = 0;
            const state = { coach: 'stand', joueur: 'sit' };
            const setTalk = (P, l) => {
                if (P.posed) return;
                if (l.g && has(l.g) && l.g !== 'co_talking') { const g = play(P, l.g, false, 1, 0.25); talkUntil = g ? (IN.fakeNow != null ? IN.fakeNow : performance.now()) + clipSeconds(g) * 1000 - 200 : 0; }
                else { if (has('co_talking')) play(P, 'co_talking', true, 1, 0.3); talkUntil = 0; }
            };
            const startLine = i => {
                const l = lines[i], P = ROLE[l.who] || coach;
                // les changements de position se font sur la coupe : on ne les voit jamais se lever ou s'asseoir
                if (l.pose === 'sit' && state[l.who] !== 'sit') { state[l.who] = 'sit'; if (P === coach) sitAt(coach, 1.5, 3.32); else sitAt(star, 2.45, 3.32); }
                if (l.pose === 'stand' && l.who === 'joueur' && state.joueur === 'sit') {
                    state.joueur = 'stand'; state.coach = 'stand';
                    standAt(star, 2.3, 2.85); standAt(coach, 1.3, 2.1); face(star, coach); face(coach, star);
                    ball.position.set(2.85, 0.11, 2.55);
                }
                const Q = other(P); if (!Q.posed && has(idle)) play(Q, idle, true, 1, 0.35);
                setTalk(P, l);
                cue('line', i);
            };
            cue('start');
            return (T0, dt) => {
                // passage au temps simulé (introStep, tournage vidéo) : la scène repart de zéro sur cette horloge
                const fake = IN.fakeNow != null, nowT = fake ? IN.fakeNow : performance.now();
                if (!rt0 || fake !== wasFake) { rt0 = nowT; wasFake = fake; }
                const T = (nowT - rt0) / 1000;
                // entrée du coach
                if (T < wIn.end + 0.2) {
                    wIn.at(T);
                    if (T >= wIn.end && coach.clip === walk) { play(coach, idle, true, 1, 0.4); }
                }
                // debout et à l'arrêt : chacun se tourne vers l'autre
                const turn = (P, k) => { if (P.posed) return; const Q = other(P); P.holder.rotation.y += angDiff(P.holder.rotation.y, Math.atan2(Q.holder.position.x - P.holder.position.x, Q.holder.position.z - P.holder.position.z)) * k; };
                if (T >= wIn.end && !outro) { turn(coach, 0.1); turn(star, 0.1); }
                // réplique en cours
                let i = cur;
                while (i + 1 < lines.length && T >= lines[i + 1].start) { i++; startLine(i); }
                cur = i;
                const L = cur >= 0 ? lines[cur] : null, speaking = L && T < L.start + L.dur ? (ROLE[L.who] || coach) : null;
                if (L && speaking && talkUntil && nowT >= talkUntil) { talkUntil = 0; if (has('co_talking')) play(speaking, 'co_talking', true, 1, 0.3); }
                if (L && !speaking && !outro) { const P = ROLE[L.who] || coach; if (!P.posed && P.clip === 'co_talking') play(P, idle, true, 1, 0.5); }
                headLive(star, speaking === star, T); headLive(coach, speaking === coach, T + 1.7);
                // fin : le coach repart vers le portail, le joueur le regarde partir, la caméra s'élève au-dessus des toits
                if (!outro && T >= outT) { outro = true; if (coach.posed) standAt(coach, 1.3, 2.1); play(coach, walk, true, 1, 0.4); wOut = walker(coach, pathOut, T + 0.4, 1.1); }
                if (outro) {
                    wOut.at(T); if (T > wOut.end) coach.holder.setEnabled(false);
                    if (!star.posed) star.holder.rotation.y += angDiff(star.holder.rotation.y, Math.atan2(coach.holder.position.x - star.holder.position.x, coach.holder.position.z - star.holder.position.z)) * 0.03;
                    if (!titled && T > outT + 2.4) { titled = true; cue('title'); }
                    if (!tapped && T > outT + 4.2) { tapped = true; cue('tap'); }
                    if (T > outT + COUR_OUT) return 'end';
                }
                stepFade(star, dt); stepFade(coach, dt);
                // décor vivant : ampoule qui grésille, télé qui papillonne, linge dans la brise, braises
                bulb.intensity = 1.6 + Math.sin(T * 23) * 0.03 + (R() < 0.01 ? -0.35 : 0);
                tv.intensity = 0.2 + Math.abs(Math.sin(T * 3.1) * Math.sin(T * 7.7)) * 0.35;
                cloths.forEach((m, k) => { m.rotation.x = Math.sin(T * 1.3 + k) * 0.06; });
                ember.material.emissiveColor.g = 0.3 + Math.sin(T * 4) * 0.06;
                mastLamp.setEnabled(Math.floor(T * 0.8) % 2 === 0);
                // caméra
                let s;
                if (outro) {
                    const u = ease3(clamp((T - outT) / 7, 0, 1));
                    s = { p: V(lerp3(3.4, 2.6, u), lerp3(1.25, 7.4, u), lerp3(1.0, -2.2, u)), l: V(lerp3(1.6, -2.5, u), lerp3(1.2, 3.0, u), lerp3(2.6, 12, u)), fov: lerp3(0.6, 0.85, u) };
                } else if (cur >= 0) {
                    const u = ease3(clamp((T - L.start) / Math.max(1, (lines[cur + 1] ? lines[cur + 1].start : outT) - L.start), 0, 1));
                    s = (SHOTS[cur] || (u2 => Object.assign(cu(ROLE[L.who] || coach, other(ROLE[L.who] || coach), 1.1, 0.2, 0), { fov: 0.5 })))(u);
                } else if (T < 3.2) {
                    const u = ease3(T / 3.2);
                    s = { p: V(lerp3(-3.0, -1.6, u), lerp3(6.2, 2.4, u), lerp3(-6.8, -3.7, u)), l: V(lerp3(0.5, 1.2, u), lerp3(1.6, 1.05, u), lerp3(6, 3.4, u)), fov: 0.82 };
                } else {
                    const c = coach.holder.position, u = ease3((T - 3.2) / 3);
                    s = { p: V(c.x - 1.0, 1.45, c.z - 1.9 - u * 0.2), l: V(lerp3(c.x, 2.4, u * 0.6), 1.25, lerp3(c.z + 1, 3.3, u * 0.6)), fov: 0.68 };
                }
                // caméra portée, très légère
                const hx = Math.sin(T * 0.83) * 0.012 + Math.sin(T * 1.91) * 0.006, hy = Math.sin(T * 1.13) * 0.009 + Math.sin(T * 2.7) * 0.004;
                cam.position.set(s.p.x + hx, s.p.y + hy, s.p.z); cam.fov = (s.fov || 0.6) * FK; cam.setTarget(s.l.add(V(hx * 0.5, hy * 0.5, 0)));
            };
        }, { onCue: info.onCue, fov: 0.7, far: 200, hemi: 0.42, sun: 0.95, home: info.club });
    }

    window.Match3D = { packStage, figureShot, FIG, fullTime, coachViewer, coachShots, faceShots, stadiumView, stopStadium: stopStadiumPreview, stadiumPlan: i => stadiumSpec(i), _fx: { pv: () => PV.engine, group: (P, c) => getGroup(P, c), mirror: (c) => S._rl && rawMirror(S._rl, S._rl.j.animations.find(a => a.name === c)), anims: () => Object.assign({}, S.animStat), loops: () => Object.assign({}, S.loopStat), goal: (s) => fxGoal(s), smoke: (s, n) => fxSmoke(s, n), replay: (s) => startReplay(s) }, attach, loading: () => { const n = performance.now(); return !!(S.enabled && (S.booting || S.loader) && !S.failed && n - (S.loadT || S.bootT0 || 0) < 40000 && n - (S.bootT0 || 0) < 180000); }, setTeams, substitute, setConditions, preview, start, pause, setEnabled, stadiumPreview, stopStadiumPreview, intro, introSkip, introStep, trophy, trophyRoom, roomGo, setTifo, pressRoom, pressAnswer, gala, awardStage, lockerRoom, lockerAnswer, training, jubilee, cupDraw, cardReveal, highlights, signing, officePreview, modelViewer, stopEmbedded, setNumbers, courtyard, _S: S };
})();
