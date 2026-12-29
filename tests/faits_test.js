// Faits de jeu (modèle FGA) : chaque coup de pied arrêté doit avoir une cause visible.
//   node tests/faits_test.js [app.js] [nbMatchs]
// Joue des matchs complets (horloge du match + simulation de placement) et mesure :
//   • fautes : distance fautif ↔ victime au coup de sifflet (doit être un contact, < 2 m) ;
//   • corners : le ballon est sorti derrière la ligne du défenseur, touché en dernier par la défense ;
//   • coups francs dangereux : installés sur le point exact de la faute ;
//   • fréquences par match (corners, fautes, penalties, coups francs dangereux, cartons demandés).
const fs = require('fs'), vm = require('vm');
// SEED=n : tirages reproductibles (pour rejouer exactement un match qui pose problème)
if (process.env.SEED) { let s = +process.env.SEED >>> 0; Math.random = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const file = process.argv[2] || require('path').join(__dirname, '..', 'app.js');
const N = parseInt(process.argv[3] || '30');
const src = fs.readFileSync(file, 'utf8').split(String.fromCharCode(13)).join('');
const a = src.indexOf('const MATCHSIM = {');
const b = src.indexOf('\n};\n', a) + 3;
const code = src.slice(a, b) + '\n;globalThis.MATCHSIM = MATCHSIM;';
let T = 0;
const ctx = { globalThis: {}, console, Math };
ctx.globalThis = ctx;
vm.createContext(ctx);
vm.runInContext(code, ctx);
const M = ctx.MATCHSIM;
M.now = () => T;
M.TICK = 3300;
const CLOCK = 2200;
// Gestes vus à l'écran, par match : duels 1c1 (et réussis = dribble), épaules, tacles, interceptions, contres
const NOTES = {};
{ const n0 = M.note; M.note = function (type, side, idx, extra) { const k = type + (type === 'duel' ? (extra && extra.win ? '-gagné' : '-perdu') : '') + (type === 'tackle' ? (extra && extra.foul ? '-faute' : extra && extra.intercept ? '-interception' : '-propre') : ''); NOTES[k] = (NOTES[k] || 0) + 1; return n0.call(this, type, side, idx, extra); }; }
let JUMPS = [];
const F442 = [[5,50],[20,20],[15,40],[15,60],[20,80],[35,20],[30,40],[30,60],[35,80],[45,40],[45,60]];
const tac = { style: process.env.STH || 'possession', mentality: 'balanced', chan: 'mixed', press: 'half', line: 'normal' };
const tac2 = { style: process.env.STA || 'counter', mentality: 'balanced', chan: 'flanks', press: 'half', line: 'normal' };

// minuteries façon setTimeout, pilotées par l'horloge simulée
let timers = [];
const later = (ms, fn) => timers.push({ at: T + ms, fn });
function runTimers() { const due = timers.filter(t => t.at <= T); timers = timers.filter(t => t.at > T); due.forEach(t => t.fn()); }

const S = { corners: 0, cornersForced: 0, cornersNatural: 0, parries: 0, fouls: 0, foulsForced: 0, pens: 0, fkDanger: 0, fkQuick: 0,
  foulDist: [], cornerBad: 0, fkSpotErr: [], req: {}, ok: {}, goals: 0, shots: 0, maxJump: 0 };
let forcedPending = null, lastBlock = null;

// le moteur du match (GameManager), réduit à ce qui compte ici
M.onCall = (kind, key, d) => {
  if (kind === 'corner') {
    S.corners++;
    if (forcedPending === 'corner') { S.cornersForced++; forcedPending = null; } else S.cornersNatural++;
    // le ballon doit être DERRIÈRE la ligne de but défendue par l'adversaire de key
    const Tk = M.team(key);
    if ((M.ball.x - Tk.atkX) * Tk.dir < 0.5) S.cornerBad++;
    if (Math.abs(M.ball.y - 50) < 5.5) S.cornerBad++;               // entre les poteaux : ce serait un but
    later(700, () => {
      if (Math.random() < 0.36) shot(key, 'corner');
      else { const ms = M.setPiece('corner', key, -1, -1); M.holdScene(ms + 2200); later(ms + 250, () => M.release(key, 'corner')); }
    });
    return true;
  }
  if (kind === 'foul') {
    S.fouls++;
    const ok = M.other(key);
    const f = M.playerNow(ok, d.off), v = M.playerNow(key, d.vic);
    S.foulDist.push(Math.hypot((f.x - v.x) * 1.05, (f.y - v.y) * 0.68));
    if (d.kind === 'penalty') { S.pens++; later(2000, () => shot(key, 'penalty')); return true; }
    if (d.kind === 'freekick') {
      S.fkDanger++;
      const fx = d.x, fy = d.y;
      later(2000, () => {
        const ms = M.setPiece('freekick', key, -1, -1);
        S.fkSpotErr.push(Math.hypot(M.spot.x - fx, M.spot.y - fy));
        M.holdScene(ms + 2200);
        later(ms + 250, () => M.release(key, 'freekick'));
      });
      return true;
    }
    S.fkQuick++;
    return false;
  }
  if (kind === 'potBlocked') { S.potBlk = (S.potBlk || 0) + 1; return true; }
  if (kind === 'pot') {
    // frappe d'initiative : xG ~0,05, ~30 % cadrées (comme executeShot)
    S.pots = (S.pots || 0) + 1;
    const C = M.team(key).p[d.idx];
    S.potDist = S.potDist || []; S.potDist.push(Math.hypot((M.team(key).atkX - C.qx) * 1.05, (C.qy - 50) * 0.68));
    M.director(key === 'H' ? 'home_shot' : 'away_shot', { shooterIdx: d.idx, pot: true });
    const r = Math.random(), o = r < 0.05 ? 'goal' : r < 0.32 ? (Math.random() < 0.35 ? 'parry' : 'save') : 'miss';
    if (o === 'goal') { S.potGoals = (S.potGoals || 0) + 1; S.goals++; SIDE[key+'but'] = (SIDE[key+'but']||0)+1; }
    M.setShotOutcome(o);
    M.holdScene(M.shotEta() + 1800);
    if (o === 'goal') later(M.shotEta() + 200, () => { M.celebrate(key, M.lastShooter, 3800); later(3800, () => M.director('center')); });
    return true;
  }
  return false;
};

function shot(key, sp) {
  S.shots++;
  if (sp) {
    const ms = M.setPiece(sp, key, 9, 10); M.holdScene(ms + 9000);
    later(ms + 250, () => fire(key, sp));
  } else { M.director(key === 'H' ? 'home_attack' : 'away_attack'); later(900, () => fire(key, null)); }
}
function fire(key, sp) {
  let shIdx = 9; XQ._pend = key;
  if (!sp && process.env.PICK) { const Tm = M.team(key); const w = Tm.p.map(q => { if (q.off || q.role === 'GK') return 0; const t = q.role === 'ATT' ? 5 : 2; const d = Math.hypot((q.x - Tm.atkX) * 1.05, (q.y - 50) * 0.68); return t * Math.exp(-Math.max(0, d - 14) / (M.engine === 'fga' ? 8 : 13)); }); let r = Math.random() * w.reduce((x, y) => x + y, 0); for (let i = 0; i < 11; i++) { r -= w[i]; if (r <= 0) { shIdx = i; break; } } }
  M.director(key === 'H' ? 'home_shot' : 'away_shot', { shooterIdx: shIdx, setPiece: sp });
  if (!sp && M.lastShot) { XQ[key + 'n'] = (XQ[key + 'n'] || 0) + 1; XQ[key + 'q'] = (XQ[key + 'q'] || 0) + M.lastShot.quality; XQ['st:' + (M.lastShot.style || '-')] = (XQ['st:' + (M.lastShot.style || '-')] || 0) + 1; }
  const r = Math.random();
  const o = r < 0.1 ? 'goal' : r < 0.42 ? (sp !== 'penalty' && Math.random() < 0.35 ? 'parry' : 'save') : 'miss';
  if (o === 'parry') S.parries++;
  if (o === 'goal') { S.goals++; SIDE[key+'but'] = (SIDE[key+'but']||0)+1; }
  M.setShotOutcome(o);
  M.holdScene(M.shotEta() + 1800);
  if (o === 'goal') later(M.shotEta() + 200, () => { M.celebrate(key, M.lastShooter, 3800); later(3800, () => M.director('center')); });
}

function pick(m) {
  const c = [];
  if (m > 15 && m < 85) c.push(['penalty', 0.012]);
  if (m > 5) c.push(['corner', 0.18]);
  if (m > 10 && m < 88) c.push(['freekick', 0.075]);
  if (m > 5) c.push(['yellow', 0.015]);
  if (m > 20) c.push(['red', 0.001]);
  if (m > 10) c.push(['injury', 0.005]);
  c.push(['action', 0.24]);
  let r = Math.random();
  for (const [n, w] of c) { if (r < w) return n; r -= w; }
  return null;
}
const WHY = {};
function why() {
  if (M.busy()) {
    const r = [];
    if (M.ball.fly) r.push('passe'); if (M.shotFly) r.push('tir'); if (M.spot) r.push('cpa'); if (M.pendingRestart || M.pendingGoalKick) r.push('relance');
    if (M.ball.fixed) r.push('fixe'); if (M.locked > 0) r.push('verrou'); if (M.sceneBusy()) r.push('scène');
    if (['kickoff', 'setpiece', 'celebration', 'shot'].includes(M.phase)) r.push(M.phase);
    return r.join('+');
  }
  const Tb = M.team(M.ball.side);
  return 'prof' + Math.floor((M.ball.x - Tb.goalX) * Tb.dir / 10) * 10;
}
function trySim(ev) {
  S.req[ev] = (S.req[ev] || 0) + 1;
  if (process.env.WHY) { const k = ev + ':' + why(); WHY[k] = (WHY[k] || 0) + 1; }
  let ok;
  if (ev === 'corner') { ok = M.forceCorner(); if (ok) forcedPending = 'corner'; }
  else { ok = M.forceFoul(ev === 'freekick' ? 'fk' : ev, null); if (ok) S.foulsForced++; }
  if (ok) S.ok[ev] = (S.ok[ev] || 0) + 1;
  return ok;
}

let lastB = null; const XQ = {};
if (process.env.ENG) M.ENGINE = process.env.ENG; const LOCKW = {}; const SHR = []; const SHD = []; { const s0 = M.shoot; M.shoot = function (key, sh, o) { const r = s0.call(this, key, sh, o); const f = this.shotFly; if (f && !(o && o.sp) && this.phase !== 'setpiece') { const T = this.team(key); const d = Math.hypot((f.fromX - T.atkX) * 1.05, (f.fromY - 50) * 0.68); const q = this.playerNow(key, sh.i); SHD.push([d, this.lastShot ? this.lastShot.dist : -1, Math.hypot((q.x - f.fromX) * 1.05, (q.y - f.fromY) * 0.68), Math.hypot((q.x - T.atkX) * 1.05, (q.y - 50) * 0.68)]); } return r; }; } let LASTSP = null, SPT0 = 0, SPDBG = 0; const SIDE = {}, LATE0 = {}, PK = {}; { const p0 = M.pass; M.pass = function (key, i, kind, ...a) { PK[key+':'+kind] = (PK[key+':'+kind]||0)+1; { const Tq = M.team(key), c = Tq.p[M.ball.idx], r = Tq.p[i]; if (c && r) { const pr = (r.x - c.x) * Tq.dir, dp = (c.x - Tq.goalX) * Tq.dir; const z = dp < 33 ? 'z1' : dp < 66 ? 'z2' : 'z3'; PK[key+'#'+z+'n'] = (PK[key+'#'+z+'n']||0)+1; PK[key+'#'+z+'p'] = (PK[key+'#'+z+'p']||0)+pr; if (z === 'z2') { PK[key+'@'+kind+'n'] = (PK[key+'@'+kind+'n']||0)+1; PK[key+'@'+kind+'p'] = (PK[key+'@'+kind+'p']||0)+pr; PK[key+'@ahead'] = (PK[key+'@ahead']||0) + Tq.p.filter(q => !q.off && (q.x - c.x) * Tq.dir > 3).length; } } } return p0.call(this, key, i, kind, ...a); }; } let PREVS = null; const FST = {}; let FRAMES = 0, FREE = 0, DBG = 0, LASTCH = false;    // moteur physique : tacles, dribbles, fautes, contacts nés du jeu continu
for (let g = 0; g < N; g++) {
  M.init({ homeForm: F442, awayForm: F442, homeTac: tac, awayTac: tac2, homeForce: +(process.env.FH || 72), awayForce: +(process.env.FA || 70), homeNames: [], awayNames: [], homeRoles: null, awayRoles: null });
  timers = []; forcedPending = null; lastB = null;
  M.director('center');
  let minute = 0, due = null, dueFk = null, nextClock = T + CLOCK, lastTick = T, penAsked = false;
  while (minute < 93) {
    T += 16;
    runTimers();
    if (T - lastTick >= M.TICK) { lastTick = T; M.tick(); }
    const f = M.frame();
    FRAMES++; if (M.aiFree && M.aiFree(T)) FREE++;
    { const sf = M.shotFly; if (sf && sf.started && !sf._m && M.phase !== 'setpiece' && !M.spot) { sf._m = true; const Tk = M.team(sf.side), sh = Tk.p[M.lastShooter != null ? M.lastShooter : M.ball.idx]; const q = sh ? M.playerNow(sf.side, sh.i) : { x: sf.fromX, y: sf.fromY }; SHR.push([(Math.abs(sf.fromX - Tk.atkX) * 1.05 < 16.5 && Math.abs(sf.fromY - 50) * 0.68 < 20.16) ? 0 : 99, Math.hypot((q.x - sf.fromX) * 1.05, (q.y - sf.fromY) * 0.68), Math.hypot((q.x - Tk.atkX) * 1.05, (q.y - 50) * 0.68)]); } }
    if (M.chance && M.aiFree && !M.aiFree(T)) { const r = []; if (['kickoff','setpiece','celebration','shot'].includes(M.phase)) r.push('ph:'+M.phase); if (M.shotFly) r.push('tir'); if (M.spot) r.push('spot:' + M.spot.kind + ':' + M.phase + (M.spot === LASTSP ? '' : '')); if (M.spot && M.spot !== LASTSP) { LASTSP = M.spot; SPT0 = T; } if (M.spot && T - SPT0 > 15000 && SPDBG < 3) { SPDBG++; console.log('SPOT coincé', M.spot.kind, M.spot.key, 'depuis', T - SPT0, 'phase', M.phase, 'ch', M.chance.key, 'scene', Math.max(0,(M.sceneUntil||0)-T), 'fp', forcedPending); } if (M.pendingRestart) r.push('relance'); if (M.pendingGoalKick) r.push('6m'); if (M.ball.fixed) r.push('fixe'); if (M.locked > 0) r.push('lock'); if (T < (M.holdUntil||0)) r.push('hold'); if (T < (M.sceneUntil||0)) r.push('scene'); if (T < (M.regainUntil||0)) r.push('regain'); const f = M.ball.fly; if (f && (f.toX != null || f.hard || f.rest || f.endSide)) r.push('fly:' + (f.toX != null ? 'toX' : f.hard ? 'hard' : f.rest ? 'rest' : 'end')); const k = r.join('+') || '?'; LOCKW[k] = (LOCKW[k]||0)+1; } if (M.chance) LOCKW._tot = (LOCKW._tot||0)+1;
    { const sd = M.ball.side, Tb = M.team(sd), dp = (M.ball.x - Tb.goalX) * Tb.dir; SIDE[sd+'poss'] = (SIDE[sd+'poss']||0)+1; if (dp > 66) SIDE[sd+'tiers'] = (SIDE[sd+'tiers']||0)+1; if (dp > 84 && Math.abs(M.ball.y-50)*0.68 < 20) SIDE[sd+'surf'] = (SIDE[sd+'surf']||0)+1; if (sd !== PREVS) { SIDE[sd+'gain'] = (SIDE[sd+'gain']||0)+1; PREVS = sd; } }
    if (process.env.DBGCH && M.chance && DBG < 6 && T % 800 < 16) { const Tb = M.team(M.ball.side), C = Tb.p[M.ball.idx]; console.log('CH', M.chance.key, 'el', T - (M.chance.until - 22000), 'ball', M.ball.side + M.ball.idx, 'prof', ((M.ball.x - Tb.goalX) * Tb.dir).toFixed(0), 'ph', M.phase, 'libre', M.aiFree(T), 'fly', !!M.ball.fly, 'v', C && Math.hypot(C.vx, C.vy).toFixed(1), 'ai', C && C.ai && JSON.stringify([+C.ai.x.toFixed(0), +C.ai.y.toFixed(0), C.ai.sprint]), 'hold', Math.max(0, M.holdUntil - T), 'scene', Math.max(0, M.sceneUntil - T), 'lock', M.locked); }
    if (process.env.DBGCH && LASTCH && !M.chance) DBG++; LASTCH = !!M.chance;
    if (lastB) { const d = Math.hypot((f.ball.x - lastB.x) * 1.05, (f.ball.y - lastB.y) * 0.68); if (d > S.maxJump && !(f.ev || []).some(e => e.type === 'snap')) S.maxJump = d;
      if (d > 3 && JUMPS.length < 3 && !(f.ev || []).some(e => e.type === 'snap')) JUMPS.push(`${d.toFixed(1)} m : (${lastB.x.toFixed(1)},${lastB.y.toFixed(1)}) → (${f.ball.x.toFixed(1)},${f.ball.y.toFixed(1)}) phase ${M.phase} fly ${JSON.stringify(M.ball.fly && { fromX: +M.ball.fly.fromX.toFixed(1), toX: M.ball.fly.toX, dur: M.ball.fly.dur, el: T - M.ball.fly.t0, then: !!M.ball.fly.then, endSide: M.ball.fly.endSide })} tir ${!!M.shotFly} fixe ${M.ball.fixed}/${M.ball.hard} porteur ${M.ball.side}${M.ball.idx} spot ${!!M.spot} ev ${(f.ev || []).slice(-6).map(e => e.type + (e.foul ? '(faute)' : '') + '@' + (T - e.t)).join(',')}`); }
    lastB = { x: f.ball.x, y: f.ball.y };
    // comme le jeu (moteur physique) : la demande en attente est guettée en continu
    if (M.engine === 'fga' && dueFk && T % 352 >= 176 && T % 352 < 192 && !M.sceneBusy()) { if (M.forceFoul('fk', null)) { S.foulsForced++; S.ok.freekick = (S.ok.freekick || 0) + 1; dueFk = null; } }
    if (M.engine === 'fga' && due && T % 352 < 16 && (!M.chance || due.ev === 'freekick') && !M.sceneBusy()) { const ok = due.ev === 'corner' ? M.forceCorner() : M.forceFoul(due.ev === 'freekick' ? 'fk' : due.ev, null); if (ok) { if (due.ev === 'corner') forcedPending = 'corner'; else S.foulsForced++; S.ok[due.ev] = (S.ok[due.ev] || 0) + 1; due = null; } }
    if (T < nextClock) continue;
    nextClock = T + CLOCK;
    if (M.sceneBusy()) continue;                       // l'horloge du match attend la scène
    if (M.chance) continue;                            // occasion en construction (moteur physique)
    minute++;
    let ev = pick(minute);
    if (ev === 'penalty') { if (penAsked) ev = null; penAsked = true; }     // comme le jeu : une seule demande par match
    if (due) { if (trySim(due.ev)) { due = null; ev = null; } else if (minute > due.until) due = null; }
    // comme le jeu : coup franc dangereux dans sa propre file (6 minutes)
    if (dueFk && !trySim('freekick') && minute > dueFk.until) dueFk = null; else if (dueFk && S.ok.freekick > (dueFk.n || 0)) dueFk = null;
    if (ev === 'freekick' && M.engine === 'fga') { if (!dueFk) { const n0 = S.ok.freekick || 0; if (!trySim('freekick')) dueFk = { until: minute + 6, n: n0 }; } ev = null; }
    if (['penalty', 'corner', 'freekick', 'yellow', 'red', 'injury'].includes(ev)) {
      if (!due && !trySim(ev)) due = { ev, until: minute + (M.engine === 'fga' ? 4 : 2) };
      ev = null;
    }
    const PHYS = M.engine === 'fga';
    if (ev === 'action' && PHYS) {
      // comme le jeu : l'occasion se construit sur la pelouse, la frappe part à portée
      if (Math.random() < 0.45) { let k = Math.random() < 0.5 ? 'H' : 'A'; if (process.env.PICK) { const kB = M.ball.side, TB = M.team(kB), dB = (M.ball.x - TB.goalX) * TB.dir, bo = dB > 66 ? 1.5 : dB > 50 ? 1.2 : dB < 34 ? 0.85 : 1, fh = Math.pow(M.H.force, 2), fa = Math.pow(M.A.force, 2), p0 = kB === 'H' ? fh / (fh + fa) : fa / (fh + fa), pk = p0 * bo / (p0 * bo + (1 - p0)); k = Math.random() < pk ? kB : M.other(kB); } M.requestChance(k, (kf) => { S.shots++; SIDE[(kf||k)+'tir'] = (SIDE[(kf||k)+'tir']||0)+1; SIDE[k+'dem'] = (SIDE[k+'dem']||0)+1; if (M.fstats.chanceLate > (LATE0[g]||0)) { SIDE[k+'late'] = (SIDE[k+'late']||0)+1; LATE0[g] = M.fstats.chanceLate; } fire(kf || k, null); }, 22000); }
    } else if (ev === 'action') {
      M.director(Math.random() < 0.5 ? 'home_attack' : 'away_attack'); M.hold(M.TICK);
      if (Math.random() < 0.45) shot(M.ball.side, null);
    } else if (!ev && minute % 2 === 0 && !M.sceneBusy() && !PHYS) { M.director('midfield'); }
  }
  if (M.fstats) Object.entries(M.fstats).forEach(([k, v]) => { FST[k] = (FST[k] || 0) + v; });
}
const per = v => (v / N).toFixed(2);
const fd = S.foulDist.slice().sort((x, y) => x - y);
if (process.env.WHY) console.log(Object.entries(WHY).sort((x, y) => y[1] - x[1]).map(([k, v]) => k + ' ' + v).join('\n'));
console.log(`${N} matchs`);
console.log('corners / match      ', per(S.corners), `(provoqués ${per(S.cornersForced)}, nés du jeu ${per(S.cornersNatural)}, dont parades ${per(S.parries)})`);
console.log('fautes / match       ', per(S.fouls), `(provoquées ${per(S.foulsForced)})  → penalties ${per(S.pens)}, coups francs dangereux ${per(S.fkDanger)}, joués vite ${per(S.fkQuick)}`);
console.log('demandes réussies    ', Object.keys(S.req).map(k => `${k} ${S.ok[k] || 0}/${S.req[k]}`).join('  '));
console.log('distance fautif-victime au sifflet (m) : médiane', fd.length ? fd[Math.floor(fd.length / 2)].toFixed(2) : '-', '| max', fd.length ? fd[fd.length - 1].toFixed(2) : '-',
  '| > 2 m :', fd.filter(x => x > 2).length, '/', fd.length);
console.log('corners avec un ballon mal sorti :', S.cornerBad);
console.log('écart coup franc ↔ point de faute (unités) : max', S.fkSpotErr.length ? Math.max(...S.fkSpotErr).toFixed(2) : '-');
console.log('plus grand saut du ballon en une image (m) :', S.maxJump.toFixed(2));
console.log('gestes / match :', Object.entries(NOTES).filter(([k]) => /duel|shoulder|tackle|block|aerial|tkl|drib|beaten/.test(k)).map(([k, v]) => `${k} ${per(v)}`).join('  '));
if (Object.keys(FST).length) console.log('moteur physique / match :', Object.entries(FST).map(([k, v]) => `${k} ${per(v)}`).join('  '), '| moteur', M.engine, '| jeu libre', (100 * FREE / Math.max(1, FRAMES)).toFixed(0) + ' %');
console.log('par camp (H=possession, A=contre) :', ['poss','tiers','surf','gain','dem','tir'].map(k => k + ' H ' + (k.length>3&&k!=='poss'&&k!=='tiers'&&k!=='surf'&&k!=='gain' ? per(SIDE['H'+k]||0) : (k==='dem'||k==='tir'||k==='gain' ? per(SIDE['H'+k]||0) : (100*(SIDE['H'+k]||0)/FRAMES).toFixed(1)+'%')) + ' / A ' + ((k==='dem'||k==='tir'||k==='gain') ? per(SIDE['A'+k]||0) : (100*(SIDE['A'+k]||0)/FRAMES).toFixed(1)+'%')).join('  |  '));
['H','A'].forEach(k => console.log('progression moy. par passe', k, ['z1','z2','z3'].map(z => z + ' n' + per(PK[k+'#'+z+'n']||0) + ' ' + ((PK[k+'#'+z+'p']||0)/Math.max(1,PK[k+'#'+z+'n']||0)).toFixed(1)).join('  ')));
['H','A'].forEach(k => console.log('z2 par geste', k, 'devant moy', ((PK[k+'@ahead']||0)/Math.max(1,PK[k+'#z2n']||0)).toFixed(1), ['short','carry','switch','through','recycle','long','cross'].map(a => a + ' ' + per(PK[k+'@'+a+'n']||0) + '/' + ((PK[k+'@'+a+'p']||0)/Math.max(1,PK[k+'@'+a+'n']||0)).toFixed(1)).join(' ')));
console.log('bloqué pendant occasion :', Object.entries(LOCKW).sort((a,b)=>b[1]-a[1]).slice(0,12).map(([k,v]) => k + ' ' + (100*v/LOCKW._tot).toFixed(1) + '%').join('  '));
{ const a = SHD.map(x => x[0]).sort((x,y)=>x-y), b = SHD.map(x => x[1]).sort((x,y)=>x-y); console.log('frappes jeu : n', a.length, '| distance réelle médiane', a[a.length>>1]?.toFixed(1), '| dans la surface (<16,5 m approx)', (100*a.filter(x=>x<17).length/Math.max(1,a.length)).toFixed(0)+'%', '| distance du xG médiane', b[b.length>>1], '| écart moyen', (SHD.reduce((s,x)=>s+x[0]-x[1],0)/Math.max(1,SHD.length)).toFixed(1)); }
{ const c = SHD.map(x => x[2]).sort((x,y)=>x-y), e = SHD.map(x => x[3]).sort((x,y)=>x-y); console.log('tireur (corps) ↔ ballon au départ : médiane', c[c.length>>1]?.toFixed(1), 'm | > 3 m', (100*c.filter(x=>x>3).length/Math.max(1,c.length)).toFixed(0)+'% | distance du CORPS au but médiane', e[e.length>>1]?.toFixed(1), '| corps dans la surface', (100*e.filter(x=>x<17).length/Math.max(1,e.length)).toFixed(0)+'%'); }
{ const m = (i) => { const v = SHR.map(x => x[i]).sort((x,y)=>x-y); return v[v.length>>1]?.toFixed(1); }; console.log('AU DÉPART DU BALLON : n', SHR.length, '| ballon dans la VRAIE surface', (100*SHR.filter(x=>x[0]<17).length/Math.max(1,SHR.length)).toFixed(0)+'%', '| corps↔ballon médiane', m(1), 'm, > 2 m', (100*SHR.filter(x=>x[1]>2).length/Math.max(1,SHR.length)).toFixed(0)+'%', '| corps↔but médiane', m(2)); }
console.log('QUALITÉ frappes jeu : H n', per(XQ.Hn||0), 'q moy', ((XQ.Hq||0)/Math.max(1,XQ.Hn||0)).toFixed(3), 'q totale', per(XQ.Hq||0), '| A n', per(XQ.An||0), 'q moy', ((XQ.Aq||0)/Math.max(1,XQ.An||0)).toFixed(3), 'q totale', per(XQ.Aq||0));
console.log('façons de conclure :', Object.keys(XQ).filter(k => k.startsWith('st:')).map(k => k.slice(3) + ' ' + per(XQ[k])).join('  '));
console.log('OCCASIONS / match : frappes jeu', per(S.shots), '| corners', per(S.corners), '| cf dangereux', per(S.fkDanger), '| penalties', per(S.pens), '| buts', per(S.goals));
console.log('buts H', per(SIDE.Hbut||0), 'A', per(SIDE.Abut||0), '| late H', per(SIDE.Hlate||0), 'A', per(SIDE.Alate||0), '| passes', Object.entries(PK).sort().map(([k,v]) => k+' '+per(v)).join(' '));
{ const pd = (S.potDist || []).sort((x, y) => x - y); console.log("FRAPPES D'INITIATIVE / match :", per(S.pots || 0), '| buts', per(S.potGoals || 0), '| distance médiane', pd.length ? pd[pd.length >> 1].toFixed(1) : '-', 'm | contrées', per(S.potBlk || 0), '| total frappes', per(S.shots + (S.pots || 0) + (S.potBlk || 0))); }
JUMPS.forEach(j => console.log('SAUT', j));
