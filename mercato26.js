/* AECM 26 — Mercato en images : la table des négociations et la carte d'Afrique du recruteur. */
(function () {
    'use strict';
    if (typeof GameManager === 'undefined') return;
    const G = GameManager.prototype, T = k => t(k), im = n => `<i style="background-image:url(img/r3/${n}.webp)"></i>`;

    G.openNegotiation = function (feedback) {
        const n = this.nego; if (!n) return;
        const p = this.findAnyPlayer(n.id); if (!p) return;
        const old = document.getElementById('nego-modal'); if (old) old.remove();
        const w = document.createElement('div');
        w.id = 'nego-modal'; w.className = 'ng-wrap'; w.setAttribute('role', 'dialog'); w.setAttribute('aria-modal', 'true');
        const O = [[0.80, 'Offre basse', 'coin1'], [0.95, 'Offre mesurée', 'cash'], [1.10, 'Offre généreuse', 'coin3']];
        const club = (this.clubByName && this.clubByName(p.clubName) || {}).name || p.clubName || '';
        w.innerHTML = `<div class="sp-scrim" data-close="1"></div><div class="ng">
            <div class="ng-l"><span class="ng-face">${playerFaceSVG(p, { full: true })}</span><b>${p.name}</b><small>${p.position} · ${p.age} · ${p.ovr}${club ? ' · ' + club : ''}</small>
                <div class="ng-ask"><small>${T('Prix demandé')}</small><strong>${formatMoney(n.ask)}</strong></div></div>
            <div class="ng-r"><div class="ng-h"><b>${T('Négociation')}</b><span class="ng-rd" aria-label="${n.round}/3">${[1, 2, 3].map(i => `<u class="${i < n.round ? 'ko' : i === n.round ? 'on' : ''}">${i}</u>`).join('')}</span><button type="button" class="sp-close" data-close="1" aria-label="${T('Fermer')}">&#10005;</button></div>
                <p class="ng-say${feedback ? ' is-no' : ''}">${feedback || T('Chaque refus durcit la position du vendeur, et vos rivaux suivent le même joueur.')}</p>
                <div class="ng-o">${O.map(([v, l, i]) => `<button type="button" onclick="app.negotiationOffer(${v})">${im(i)}<small>${T(l)}</small><b>${formatMoney(Math.round(n.ask * v))}</b></button>`).join('')}</div>
                <button type="button" class="ng-b${this.negoBonus ? ' is-on' : ''}" aria-pressed="${!!this.negoBonus}" onclick="app.negoBonus=!app.negoBonus;this.classList.toggle('is-on',app.negoBonus);this.setAttribute('aria-pressed',app.negoBonus)">${im('gift')}<span>${tf('Prime à la signature de {amount} : salaire -15%, arrivée motivée.', { amount: formatMoney(this.signingBonusFor(p)) })}</span><u></u></button>
            </div></div>`;
        this.attachSheet(w, 'nego-modal');
    };

    // carte d'Afrique simplifiée (longitude, latitude)
    const REG = {
        north: '-17,21 -13,27.7 -9.5,30 -6,35.8 -2,35 3,36.8 10,37.3 11,33.5 15,32.3 20,31 22,32.8 29,31 34,31 35,27 36.5,22 25,22 24,19.5 15,23 11,23.5 4,19 -5,25 -8.7,27 -12,23 -13,21',
        west: '-17,21 -13,21 -12,23 -8.7,27 -5,25 4,19 11,23.5 15,23 13.5,14 13,10 9,4.5 6,4.3 2,6.3 -3,5 -7.5,4.4 -11,6.5 -13.5,9.5 -16.8,12.5 -17.3,15 -16.3,19',
        central: '15,23 24,19.5 23,11 27.5,5 30,3 29.5,-1.5 30,-8 28.5,-12 24,-11 22,-16.5 12,-17.2 13.5,-11 12.3,-6 9,-1 9.8,3.5 9,4.5 13,10 13.5,14',
        south: '24,19.5 25,22 36.5,22 38.5,18 43,11.7 51,12 47.5,4.5 42,-1.5 39,-6 40.6,-14 35,-20 35.5,-24 32.5,-26 31,-30 26,-34 19,-34.6 17,-29 14.5,-22.5 12,-17.2 22,-16.5 24,-11 28.5,-12 30,-8 29.5,-1.5 30,3 27.5,5 23,11'
    };
    const MADA = '49.3,-12 50.3,-16 47,-25 44,-24.5 44,-17';
    const HOME = { CIV: [-5.5, 7.5], MAR: [-6.5, 32], RSA: [25, -29], EGY: [30, 27], TUN: [9.5, 34], ALG: [3, 29], SEN: [-14.5, 14.5], NGA: [8, 9.5], CMR: [12.5, 6], COD: [23, -3], GHA: [-1.2, 7.8], GUI: [-11, 10.5], ZAM: [27.5, -14] };
    const P = s => s.split(' ').map(a => { const [x, y] = a.split(',').map(Number); return `${((x + 19) * 3).toFixed(0)},${((39 - y) * 3).toFixed(0)}`; }).join(' ');
    G.openScoutMissionForm = function () {
        const old = document.getElementById('scout-mission-modal'); if (old) old.remove();
        const f = this._scoutForm || (this._scoutForm = { zone: 'mine', pos: 'all', age: 0, value: 0, weeks: 4 });
        const set = (k, v) => `app._scoutForm['${k}']=${typeof v === 'string' ? `'${v}'` : v};app.openScoutMissionForm()`;
        const row = (k, lab, opts) => `<div class="ms-row"><small>${lab}</small><div>${opts.map(([v, l, i]) => `<button type="button" class="${f[k] === v ? 'is-on' : ''}" onclick="${set(k, v)}">${i ? im(i) : ''}<b>${l}</b></button>`).join('')}</div></div>`;
        const zones = this.scoutZones(), z = zones.find(x => x[0] === f.zone) || zones[0], h = HOME[String(this.userLeagueId || '').split('_')[0]] || HOME.CIV;
        const J = n => tf('{n} journées', { n });
        const w = document.createElement('div');
        w.id = 'scout-mission-modal'; w.className = 'ng-wrap';
        w.innerHTML = `<div class="ng ms"><div class="ms-map"><svg viewBox="0 0 212 224" aria-hidden="true">${Object.keys(REG).map(k => `<g class="${f.zone === k || f.zone === 'all' ? 'is-on' : ''}" onclick="${set('zone', k)}"><polygon points="${P(REG[k])}"/>${k === 'south' ? `<polygon points="${P(MADA)}"/>` : ''}</g>`).join('')}<g class="ms-pin${f.zone === 'mine' ? ' is-on' : ''}" transform="translate(${(h[0] + 19) * 3} ${(39 - h[1]) * 3})"><path d="M0 0C-9 -11 -9 -20 0 -20S9 -11 0 0Z"/><circle cy="-13" r="3.4"/></g></svg>
                <b>${z[1]}</b><div><button type="button" class="${f.zone === 'mine' ? 'is-on' : ''}" onclick="${set('zone', 'mine')}">${zones[0][1]}</button><button type="button" class="${f.zone === 'all' ? 'is-on' : ''}" onclick="${set('zone', 'all')}">${zones[zones.length - 1][1]}</button></div></div>
            <div class="ng-r"><div class="ng-h">${im('scout')}<b>${T('Nouvelle mission de recrutement')}</b><button type="button" class="sp-close" aria-label="${T('Fermer')}" onclick="document.getElementById('scout-mission-modal').remove()">&#10005;</button></div>
                ${row('pos', T('Poste'), [['all', T('Tous'), 'kit'], ['GB', 'GB', 'glove'], ['DEF', 'DEF', 'shield'], ['MIL', 'MIL', 'boot'], ['ATT', 'ATT', 'ball']])}
                ${row('age', T('Âge max'), [[0, T('Tous')], [21, '≤ 21'], [25, '≤ 25'], [29, '≤ 29']])}
                ${row('value', T('Valeur max'), [[0, T('Sans limite')], [1000000, '1 M€'], [3000000, '3 M€'], [8000000, '8 M€']])}
                ${row('weeks', T('Durée'), [[2, J(2)], [4, J(4)], [8, J(8)]])}
                <button type="button" class="ms-go" onclick="if(app.startScoutMission(Object.assign({}, app._scoutForm))){document.getElementById('scout-mission-modal').remove();app.renderScoutCenter();}">${T('Lancer la mission')} · ${formatMoney(this.missionCost(f))}</button>
            </div></div>`;
        document.body.appendChild(w);
    };
})();
