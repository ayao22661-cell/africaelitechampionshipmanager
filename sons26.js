/* ═══════════════════════════════════════════════════════════════════════════
 * SONS — vrais enregistrements à la place des bruits fabriqués par code (1.0.56).
 * Tous en CC0 (domaine public, usage commercial, sans mention) :
 *   freesound.org  829454, 829455 (stade, but) · 619007 (ooh) · 324893 (huées) · 733614 (chant) · 160493 (bravos)
 *                  538422, 218318 (sifflets) · 555042, 261267 (frappes) · 485401 (djembé) · 209578 (caisse)
 *                  17502 (pièces) · 607207 (succès)
 *   kenney.nl      « Interface Sounds » (boutons)
 * Fichiers coupés et compressés dans audio/sfx (≈ 0,8 Mo). Si un fichier manque, l'ancien son prend le relais.
 * ═══════════════════════════════════════════════════════════════════════════ */
(() => {
    'use strict';
    if (typeof SFX === 'undefined') return;
    const UI = ['tap', 'select', 'confirm', 'retour', 'erreur', 'recompense', 'caisse', 'pieces', 'succes'];
    const MATCH = ['foule', 'but1', 'but2', 'ooh', 'huees', 'chant', 'bravo', 'sifflet', 'sifflet_long', 'frappe1', 'frappe2', 'djembe'];
    const buf = {}, asked = {}, last = {};
    const old = {};
    ['init', 'tap', 'select', 'confirm', 'cancel', 'error', 'cash', 'reward', 'whistle', 'kick', 'goal', 'miss', 'ooh', 'applause', 'jeer', 'chant', 'startCrowd', 'crowdIntensity', 'startDrums', 'stopDrums'].forEach(k => { old[k] = SFX[k]; });

    const load = names => Promise.all(names.map(n => asked[n] || (asked[n] = fetch('audio/sfx/' + n + '.mp3').then(r => r.ok ? r.arrayBuffer() : Promise.reject(r.status))
        .then(b => new Promise((ok, no) => SFX.ctx.decodeAudioData(b, ok, no))).then(b => { buf[n] = b; }).catch(e => console.warn('[Sons]', n, e)))));

    SFX.init = function () {
        const had = this.ctx, c = old.init.call(this);
        if (c && !had) load(UI).then(() => load(MATCH));
        return c;
    };
    // Joue un fichier ; renvoie faux si pas encore prêt (l'appelant garde alors l'ancien son).
    function play(n, vol, o) {
        if (!SFX.enabled) return true;
        const c = SFX.init(); if (!c || !buf[n]) return false;
        o = o || {};
        const s = c.createBufferSource(), g = c.createGain(), t = c.currentTime + (o.at || 0);
        s.buffer = buf[n]; s.playbackRate.value = (o.rate || 1) * (o.vary ? 1 + (Math.random() - 0.5) * o.vary : 1);
        g.gain.value = vol; s.connect(g); g.connect(SFX.master); s.start(t);
        return true;
    }
    // Un même bruit de foule ne se superpose pas à lui-même.
    const once = (n, ms) => { const t = Date.now(); if (t - (last[n] || 0) < ms) return false; last[n] = t; return true; };
    const swap = (k, fn) => { SFX[k] = function () { return fn.apply(this, arguments) || old[k].apply(this, arguments); }; };

    swap('tap', () => play('tap', 0.5, { vary: 0.08 }));
    swap('select', () => play('select', 0.35));
    swap('confirm', () => play('confirm', 0.45));
    swap('cancel', () => play('retour', 0.5));
    swap('error', () => play('erreur', 0.5));
    swap('cash', () => play('caisse', 0.5));
    swap('reward', () => play('recompense', 0.5) && play('pieces', 0.35, { at: 0.12 }));
    swap('whistle', long => long ? play('sifflet_long', 0.4) && play('sifflet_long', 0.4, { at: 0.62 }) && play('sifflet_long', 0.45, { at: 1.24, rate: 0.62 / 0.66 }) : play('sifflet', 0.4, { vary: 0.05 }));
    swap('kick', (v = 0.75) => play(Math.random() < 0.5 ? 'frappe1' : 'frappe2', v, { vary: 0.16 }));
    // ── LE BALLON ── touche, rebond, gants, poteau et filet (31 déc. 2026). La touche et le rebond viennent des vraies
    // frappes enregistrées, ralenties et étouffées ; gants, poteau et filet sont fabriqués.
    function soft(vol, rate, cut) {
        if (!SFX.enabled) return; const c = SFX.init(), n = Math.random() < 0.5 ? 'frappe1' : 'frappe2'; if (!c || !buf[n]) return;
        const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
        s.buffer = buf[n]; s.playbackRate.value = rate * (0.92 + Math.random() * 0.16); f.type = 'lowpass'; f.frequency.value = cut; g.gain.value = vol;
        s.connect(f); f.connect(g); g.connect(SFX.master); s.start();
    }
    const gate = (n, ms) => { const t = performance.now(); if (t - (last[n] || 0) < ms) return false; last[n] = t; return true; };
    SFX.touch = v => { if (gate('touch', 130)) soft(v * 1.5, 1.25, 1500); };
    SFX.bounce = v => { if (gate('bounce', 120)) soft(v * 1.6, 0.8, 900); };
    SFX.gloves = v => { soft(v, 1.05, 2200); SFX.noise(0.07, 1500, 0.8, v * 0.5); };
    SFX.post = v => { soft(v, 1.4, 6000); [[523, 0.55], [1187, 0.4], [2090, 0.22], [3310, 0.12]].forEach(([f, d], i) => SFX.tone(f, d, 'sine', v * 0.22 / (i + 1))); };
    // filet : le claquement des mailles tendues, puis un froissement qui s'éteint
    SFX.net = v => {
        if (!SFX.enabled) return; const c = SFX.init(); if (!c) return;
        const D = 0.95, N = Math.floor(c.sampleRate * D), b = c.createBuffer(1, N, c.sampleRate), d = b.getChannelData(0); let e = 0;
        for (let i = 0; i < N; i++) {
            const t = i / c.sampleRate; if (Math.random() < 0.012) e = 0.5 + Math.random() * 0.5; e *= 0.992;          // grains : les mailles qui frottent
            d[i] = (Math.random() * 2 - 1) * (Math.exp(-t * 26) * 0.9 + e * Math.exp(-t * 4.6) * Math.min(1, t / 0.02));
        }
        const s = c.createBufferSource(), h = c.createBiquadFilter(), l = c.createBiquadFilter(), g = c.createGain();
        s.buffer = b; h.type = 'highpass'; h.frequency.value = 900; l.type = 'lowpass'; l.frequency.setValueAtTime(8500, c.currentTime); l.frequency.exponentialRampToValueAtTime(2600, c.currentTime + D);
        g.gain.value = v; s.connect(h); h.connect(l); l.connect(g); g.connect(SFX.master); s.start(); soft(v * 0.5, 0.7, 700);
    };
    swap('miss', () => !once('ooh', 1500) || play('ooh', 0.55, { rate: 0.96 }));
    swap('ooh', () => !once('ooh', 1500) || play('ooh', 0.8, { vary: 0.06 }));
    swap('applause', (a = 1) => !once('bravo', 1200) || play('bravo', Math.min(0.9, 0.35 + a * 0.3), { vary: 0.06 }));
    swap('jeer', () => !once('huees', 2500) || play('huees', 0.75, { vary: 0.05 }));
    swap('chant', () => !once('chant', 14000) || play('chant', 0.5));
    SFX.goal = function () {
        if (!buf.but1 || !buf.but2) return old.goal.call(this);
        if (!once('but', 2500)) return;
        play(Math.random() < 0.5 ? 'but1' : 'but2', 1);
        this.whistle(false);
        this.drumFever = (this.ctx ? this.ctx.currentTime : 0) + 8;
    };

    // ── Ambiance ── la nappe du vrai stade tourne en boucle ; elle s'ouvre quand le ballon approche du but
    SFX.startCrowd = function () {
        if (!this.enabled) return;
        const c = this.init(); if (!c || this.crowdSrc) return;
        if (!buf.foule) {                                       // fichiers encore en route : on attend, sinon l'ancien bruit
            if (this._wait) return;
            this._wait = true; this._want = true;
            Promise.race([load(MATCH), new Promise(r => setTimeout(r, 4000))]).then(() => { this._wait = false; if (this._want) (buf.foule ? this.startCrowd : old.startCrowd).call(this); });
            return;
        }
        const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
        s.buffer = buf.foule; s.loop = true; s.loopStart = 0.12; s.loopEnd = 0.12 + 28.5;
        f.type = 'lowpass'; f.frequency.value = 5000; g.gain.value = 0;
        s.connect(f); f.connect(g); g.connect(this.master);
        s.start(0, 0.12 + Math.random() * 20);
        g.gain.linearRampToValueAtTime(0.5, c.currentTime + 1.5);
        this.crowdSrc = s; this.crowdGain = g; this.crowdFilter = f; this._real = true;
        this.startDrums();
    };
    SFX.crowdIntensity = function (v) {
        if (!this._real || !this.crowdGain || !this.ctx) return old.crowdIntensity.call(this, v);
        const t = this.ctx.currentTime;
        this.crowdGain.gain.setTargetAtTime((this._bigNight ? 0.55 : 0.42) + v * 0.4, t, 0.25);
        this.crowdFilter.frequency.setTargetAtTime(4000 + v * 9000, t, 0.25);
    };
    const stop0 = SFX.stopCrowd;
    SFX.stopCrowd = function () { this._want = false; const r = stop0.apply(this, arguments); this._real = false; return r; };

    // ── Tambours ── vraie boucle de djembé ; plus forte près du but, plus rapide après un but
    SFX.startDrums = function () {
        if (!buf.djembe) return old.startDrums.call(this);
        if (!this.enabled || this.drumTimer) return;
        const c = this.init(); if (!c) return;
        const s = c.createBufferSource(), g = c.createGain();
        s.buffer = buf.djembe; s.loop = true; s.loopStart = 0.05; s.loopEnd = 4.05; g.gain.value = 0;
        s.connect(g); g.connect(this.master); s.start(c.currentTime + 0.1, 0.05);
        this._dj = { s, g };
        this.drumTimer = setInterval(() => {
            const fever = this.drumFever && c.currentTime < this.drumFever;
            let heat = 0.35;
            try { if (typeof MATCHSIM !== 'undefined' && MATCHSIM.active && MATCHSIM.ball) heat = clamp01(Math.abs(MATCHSIM.ball.x - 50) / 50); } catch (e) {}
            if (this.crowdGain) this.crowdIntensity(fever ? 1 : heat * 0.8);
            g.gain.setTargetAtTime(fever ? 0.42 : 0.14 + heat * 0.14, c.currentTime, 0.4);
            s.playbackRate.setTargetAtTime(fever ? 1.18 : 1, c.currentTime, 0.3);
        }, 300);
    };
    const clamp01 = v => Math.max(0, Math.min(1, v));
    SFX.stopDrums = function () {
        const d = this._dj; this._dj = null;
        if (d) { d.g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.2); setTimeout(() => { try { d.s.stop(); } catch (e) {} }, 1200); }
        return old.stopDrums.call(this);
    };
    window.Sons26 = { ready: () => Object.keys(buf).length, all: UI.length + MATCH.length };
})();
