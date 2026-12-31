// ═══════════════════════════════════════════════════════════════════════════
// RAPPELS DU COACH (à la Duolingo) — notifications du téléphone, 100 % locales.
// - Série de jours : un jour compte quand au moins un match a été joué.
// - Quand le joueur quitte le jeu, on programme quelques rappels (J+1, J+2, J+3, J+7, J+14) avec
//   un ton qui monte : le prochain adversaire, l'adjoint, le président, les supporters.
// - Annulés dès qu'il revient (côté Android). Demande d'autorisation après le premier match,
//   jamais au premier lancement. Réglages dans Paramètres › Rappels.
// ═══════════════════════════════════════════════════════════════════════════
(function () {
    'use strict';
    const B = () => window.AndroidBridge;
    const KEY = 'AECM_NOTIFY', SKEY = 'AECM_STREAK';
    const t = s => (typeof window.t === 'function' ? window.t(s) : s);
    const load = (k, d) => { try { return Object.assign(d, JSON.parse(localStorage.getItem(k) || '{}')); } catch (e) { return d; } };
    const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
    let cfg = load(KEY, { on: true, hour: 19, asked: false });
    let streak = load(SKEY, { last: '', n: 0, best: 0 });

    const day = d => { const x = d || new Date(); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
    const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00') - new Date(a + 'T12:00')) / 864e5);
    function markToday() {
        const today = day();
        if (streak.last === today) return;
        streak.n = streak.last && daysBetween(streak.last, today) === 1 ? streak.n + 1 : 1;
        streak.best = Math.max(streak.best || 0, streak.n); streak.last = today; save(SKEY, streak);
    }
    // série encore « vivante » : jouée hier ou aujourd'hui
    const liveStreak = () => (streak.last && daysBetween(streak.last, day()) <= 1 ? streak.n : 0);

    // un match joué (la journée avance) = un jour de série
    let md0 = null;
    setInterval(() => {
        const a = window.app; if (!a || !a.userClubName) return;
        if (md0 == null) md0 = a.matchday || 0;
        if ((a.matchday || 0) > md0) { md0 = a.matchday; markToday(); maybeAsk(); }
    }, 20000);

    function context() {
        const a = window.app || {};
        const club = a.userClubName || 'ton club';
        let opp = '';
        try {
            const f = (a.fixtures || []).filter(x => !x.played && x.home && x.away && (x.home.isUser || x.away.isUser) && x.matchday >= (a.matchday || 0))
                .sort((x, y) => x.matchday - y.matchday)[0];
            if (f) opp = f.home.isUser ? f.away.name : f.home.name;
        } catch (e) {}
        return { club, opp, lang: a.lang || 'fr', n: liveStreak() };
    }
    const deClub = c => (/^[aeiouyhéèêàâîôûAEIOUYHÉÈÊÀÂÎÔÛ]/.test(c.club) ? "d'" : 'de ') + c.club;   // « d'Abidjan », « de Bouaké »
    const fill = (s, c) => s.replace(/\{de_club\}/g, deClub(c)).replace(/\{club\}/g, c.club).replace(/\{opp\}/g, c.opp || '').replace(/\{n\}/g, c.n);
    // [jours après le départ, titre, texte] — le ton monte comme chez Duolingo.
    // 1.0.51 : un rappel par jour la première semaine, puis J+10, 14, 21, 30
    // (avant : 5 rappels, le dernier à J+14, et l'on oubliait le jeu).
    const MSG = {
        fr: [[1, 'Ne casse pas ta série de {n} jours', '{club} t\'attend pour la suite de la saison. Un match suffit à la garder.'],
             [1, 'Ton prochain match t\'attend', '{club} affronte {opp}. Le vestiaire attend ta composition.'],
             [2, 'Ton adjoint a une question', 'Il faut fixer le onze avant d\'affronter {opp}. Tu passes au centre d\'entraînement ?'],
             [3, 'Le président s\'impatiente', 'Trois jours sans nouvelles du coach {de_club}… Les supporters commencent à parler.'],
             [4, 'Ton recruteur a repéré une pépite', 'Un joueur pourrait renforcer {club}. Il attend ton feu vert au mercato.'],
             [5, 'Tes joueurs s\'entraînent sans toi', 'Le centre d\'entraînement {de_club} attend tes consignes de la semaine.'],
             [6, 'La presse parle de {club}', 'Les journalistes veulent savoir qui sera aligné contre {opp}.'],
             [7, 'Les supporters {de_club} te réclament', 'Ils ont préparé un tifo pour ton retour. Ne les fais pas attendre.'],
             [10, 'Le classement bouge sans toi', 'Tes rivaux avancent. {club} a besoin de son coach pour remonter.'],
             [14, 'Ton bureau t\'attend toujours, coach', 'La saison {de_club} ne s\'est pas arrêtée. On reprend où tu l\'avais laissée ?'],
             [21, 'Le conseil {de_club} se réunit', 'Ils veulent savoir si tu es toujours leur coach. Montre-leur que oui.'],
             [30, '{club} n\'a pas oublié son coach', 'Ton vestiaire t\'attend toujours. Reviens quand tu veux, coach.']],
        en: [[1, 'Don\'t break your {n}-day streak', '{club} is waiting for the rest of the season. One match keeps it alive.'],
             [1, 'Your next match is waiting', '{club} faces {opp}. The dressing room is waiting for your line-up.'],
             [2, 'Your assistant has a question', 'The starting eleven must be set before facing {opp}. Coming to the training ground?'],
             [3, 'The chairman is getting impatient', 'Three days without news from the {club} coach… The fans are starting to talk.'],
             [4, 'Your scout has found a gem', 'A player could strengthen {club}. He is waiting for your green light in the transfer market.'],
             [5, 'Your players are training without you', 'The {club} training ground is waiting for this week\'s instructions.'],
             [6, 'The press is talking about {club}', 'Journalists want to know who will start against {opp}.'],
             [7, '{club} fans are calling for you', 'They\'ve prepared a tifo for your return. Don\'t keep them waiting.'],
             [10, 'The table is moving without you', 'Your rivals are pulling ahead. {club} needs its coach to climb back.'],
             [14, 'Your office is still waiting, coach', '{club}\'s season hasn\'t stopped. Pick up where you left off?'],
             [21, 'The {club} board is meeting', 'They want to know if you are still their coach. Show them you are.'],
             [30, '{club} hasn\'t forgotten its coach', 'Your dressing room is still waiting. Come back whenever you want, coach.']],
        ar: [[1, 'لا تقطع سلسلتك من {n} أيام', '{club} ينتظرك لمواصلة الموسم. مباراة واحدة تكفي للحفاظ عليها.'],
             [1, 'مباراتك القادمة تنتظرك', '{club} يواجه {opp}. غرفة الملابس تنتظر تشكيلتك.'],
             [2, 'مساعدك لديه سؤال', 'يجب تحديد التشكيلة قبل مواجهة {opp}. هل تمر على مركز التدريب؟'],
             [3, 'الرئيس بدأ يفقد صبره', 'ثلاثة أيام دون أخبار من مدرب {club}… الجماهير بدأت تتحدث.'],
             [4, 'كشّافك وجد جوهرة', 'لاعب قد يدعم {club}. ينتظر موافقتك في سوق الانتقالات.'],
             [5, 'لاعبوك يتدربون بدونك', 'مركز تدريب {club} ينتظر تعليمات هذا الأسبوع.'],
             [6, 'الصحافة تتحدث عن {club}', 'الصحفيون يريدون معرفة التشكيلة أمام {opp}.'],
             [7, 'جماهير {club} تطالب بك', 'لقد حضّروا تيفو لعودتك. لا تجعلهم ينتظرون.'],
             [10, 'الترتيب يتغير بدونك', 'منافسوك يتقدمون. {club} يحتاج مدربه للعودة إلى القمة.'],
             [14, 'مكتبك ما زال ينتظرك أيها المدرب', 'موسم {club} لم يتوقف. هل نكمل من حيث توقفت؟'],
             [21, 'مجلس إدارة {club} يجتمع', 'يريدون معرفة إن كنت ما زلت مدربهم. أثبت لهم ذلك.'],
             [30, '{club} لم ينسَ مدربه', 'غرفة الملابس ما زالت تنتظرك. عد متى شئت أيها المدرب.']],
        pt: [[1, 'Não quebre sua sequência de {n} dias', 'O {club} espera você para o resto da temporada. Um jogo basta para mantê-la.'],
             [1, 'Seu próximo jogo está esperando', 'O {club} enfrenta o {opp}. O vestiário espera a sua escalação.'],
             [2, 'Seu auxiliar tem uma pergunta', 'É preciso definir o time titular antes de enfrentar o {opp}. Passa no centro de treinamento?'],
             [3, 'O presidente está impaciente', 'Três dias sem notícias do técnico do {club}… A torcida começa a falar.'],
             [4, 'Seu olheiro achou uma joia', 'Um jogador pode reforçar o {club}. Ele espera seu sinal verde no mercado.'],
             [5, 'Seus jogadores treinam sem você', 'O centro de treinamento do {club} espera as instruções da semana.'],
             [6, 'A imprensa fala do {club}', 'Os jornalistas querem saber quem vai jogar contra o {opp}.'],
             [7, 'A torcida do {club} chama você', 'Eles prepararam um mosaico para a sua volta. Não os faça esperar.'],
             [10, 'A tabela anda sem você', 'Seus rivais estão avançando. O {club} precisa do técnico para subir.'],
             [14, 'Sua sala ainda espera por você, técnico', 'A temporada do {club} não parou. Vamos continuar de onde você parou?'],
             [21, 'A diretoria do {club} está reunida', 'Eles querem saber se você ainda é o técnico. Mostre que sim.'],
             [30, 'O {club} não esqueceu seu técnico', 'O vestiário ainda espera por você. Volte quando quiser, técnico.']],
        es: [[1, 'No rompas tu racha de {n} días', '{club} te espera para el resto de la temporada. Un partido basta para mantenerla.'],
             [1, 'Tu próximo partido te espera', '{club} se enfrenta a {opp}. El vestuario espera tu alineación.'],
             [2, 'Tu asistente tiene una pregunta', 'Hay que fijar el once antes de enfrentar a {opp}. ¿Pasas por la ciudad deportiva?'],
             [3, 'El presidente se impacienta', 'Tres días sin noticias del entrenador de {club}… La afición empieza a hablar.'],
             [4, 'Tu ojeador encontró una joya', 'Un jugador podría reforzar a {club}. Espera tu luz verde en el mercado.'],
             [5, 'Tus jugadores entrenan sin ti', 'La ciudad deportiva de {club} espera las consignas de la semana.'],
             [6, 'La prensa habla de {club}', 'Los periodistas quieren saber quién jugará contra {opp}.'],
             [7, 'La afición de {club} te reclama', 'Han preparado un tifo para tu regreso. No los hagas esperar.'],
             [10, 'La clasificación se mueve sin ti', 'Tus rivales avanzan. {club} necesita a su entrenador para remontar.'],
             [14, 'Tu despacho te sigue esperando, míster', 'La temporada de {club} no se ha detenido. ¿Seguimos donde lo dejaste?'],
             [21, 'La directiva de {club} se reúne', 'Quieren saber si sigues siendo su entrenador. Demuéstrales que sí.'],
             [30, '{club} no ha olvidado a su entrenador', 'Tu vestuario te sigue esperando. Vuelve cuando quieras, míster.']],
        id: [[1, 'Jangan putuskan rekor {n} harimu', '{club} menunggumu untuk lanjutan musim. Satu laga cukup untuk menjaganya.'],
             [1, 'Laga berikutnya menunggumu', '{club} menghadapi {opp}. Ruang ganti menanti susunan pemainmu.'],
             [2, 'Asistenmu punya pertanyaan', 'Susunan pemain harus ditentukan sebelum menghadapi {opp}. Mampir ke pusat latihan?'],
             [3, 'Presiden mulai tidak sabar', 'Tiga hari tanpa kabar dari pelatih {club}… Suporter mulai bicara.'],
             [4, 'Pencari bakatmu menemukan permata', 'Seorang pemain bisa memperkuat {club}. Ia menunggu lampu hijau darimu di bursa transfer.'],
             [5, 'Pemainmu berlatih tanpamu', 'Pusat latihan {club} menunggu instruksimu minggu ini.'],
             [6, 'Pers membicarakan {club}', 'Wartawan ingin tahu siapa yang akan bermain lawan {opp}.'],
             [7, 'Suporter {club} memanggilmu', 'Mereka menyiapkan tifo untuk kembalinya kamu. Jangan biarkan mereka menunggu.'],
             [10, 'Klasemen bergerak tanpamu', 'Para rival terus maju. {club} butuh pelatihnya untuk naik lagi.'],
             [14, 'Kantormu masih menunggu, coach', 'Musim {club} belum berhenti. Kita lanjutkan dari tempatmu berhenti?'],
             [21, 'Dewan direksi {club} sedang rapat', 'Mereka ingin tahu apakah kamu masih pelatihnya. Buktikan bahwa jawabannya ya.'],
             [30, '{club} tidak melupakan pelatihnya', 'Ruang gantimu masih menunggu. Kembalilah kapan pun kamu mau, coach.']],
        tr: [[1, '{n} günlük serini bozma', '{club} sezonun devamı için seni bekliyor. Tek bir maç seriyi korumaya yeter.'],
             [1, 'Sıradaki maçın seni bekliyor', '{club} - {opp} maçı yaklaşıyor. Soyunma odası kadronu bekliyor.'],
             [2, 'Yardımcının bir sorusu var', '{opp} maçından önce ilk 11 belirlenmeli. Antrenman tesislerine uğrar mısın?'],
             [3, 'Başkan sabırsızlanıyor', '{club} teknik direktöründen üç gündür haber yok… Taraftarlar konuşmaya başladı.'],
             [4, 'Gözlemcin bir cevher buldu', 'Bir oyuncu {club} kadrosunu güçlendirebilir. Transfer için onayını bekliyor.'],
             [5, 'Oyuncuların sensiz çalışıyor', '{club} tesisleri bu haftanın talimatlarını bekliyor.'],
             [6, 'Basın {club} takımını konuşuyor', 'Gazeteciler {opp} maçında kimlerin oynayacağını merak ediyor.'],
             [7, '{club} taraftarı seni çağırıyor', 'Dönüşün için bir koreografi hazırladılar. Onları bekletme.'],
             [10, 'Puan durumu sensiz değişiyor', 'Rakiplerin ilerliyor. {club} yükselmek için teknik direktörüne ihtiyaç duyuyor.'],
             [14, 'Ofisin hâlâ seni bekliyor hocam', '{club} için sezon durmadı. Kaldığın yerden devam edelim mi?'],
             [21, '{club} yönetimi toplantıda', 'Hâlâ teknik direktörleri olup olmadığını bilmek istiyorlar. Onlara evet dedirt.'],
             [30, '{club} teknik direktörünü unutmadı', 'Soyunma odan hâlâ seni bekliyor. Ne zaman istersen dön hocam.']],
        ru: [[1, 'Не прерывайте серию: {n} дн.', '{club} ждёт вас, чтобы продолжить сезон. Достаточно одного матча, чтобы сохранить серию.'],
             [1, 'Вас ждёт следующий матч', '{club} — {opp}. Раздевалка ждёт ваш состав.'],
             [2, 'У помощника есть вопрос', 'Нужно определить состав перед матчем с {opp}. Заглянете на базу?'],
             [3, 'Президент теряет терпение', 'Три дня нет вестей от тренера {club}… Болельщики начинают говорить.'],
             [4, 'Скаут нашёл самородка', 'Этот игрок может усилить {club}. Нужно ваше согласие на трансфер.'],
             [5, 'Игроки тренируются без вас', 'База {club} ждёт ваших указаний на неделю.'],
             [6, 'Пресса говорит о {club}', 'Журналисты хотят знать, кто сыграет против {opp}.'],
             [7, 'Болельщики {club} зовут вас', 'Они подготовили баннер к вашему возвращению. Не заставляйте их ждать.'],
             [10, 'Таблица меняется без вас', 'Соперники уходят вперёд. {club} нужен тренер, чтобы подняться.'],
             [14, 'Ваш кабинет всё ещё ждёт, тренер', 'Сезон {club} не остановился. Продолжим с того же места?'],
             [21, 'Совет директоров {club} собрался', 'Они хотят знать, остаётесь ли вы тренером. Докажите, что да.'],
             [30, '{club} не забыл своего тренера', 'Раздевалка всё ещё ждёт вас. Возвращайтесь, когда захотите, тренер.']]
    };
    // Rappels de la mi-journée (semaine 1) et des jours sans message dédié (semaine 2).
    const MID = {
        fr: [['Match du jour', '{club} attend son coach. Lance la journée et va chercher 3 points.'],
             ['Ton vestiaire a besoin de toi', 'Un discours de motivation peut tout changer avant le prochain match.'],
             ['Le mercato ne dort jamais', 'Des joueurs cherchent un club. Et si c\'était {club} ?'],
             ['Ta récompense du jour', 'Elle t\'attend dans le jeu. Passe la récupérer, coach.'],
             ['Un jeune talent progresse', 'Ton académie a du nouveau. Viens voir qui monte en équipe première.']],
        en: [['Matchday', '{club} is waiting for its coach. Start the day and go get 3 points.'],
             ['Your dressing room needs you', 'A team talk can change everything before the next match.'],
             ['The transfer market never sleeps', 'Players are looking for a club. What if it\'s {club}?'],
             ['Your daily reward', 'It\'s waiting for you in the game. Come and collect it, coach.'],
             ['A young talent is progressing', 'Your academy has news. Come and see who\'s moving up to the first team.']],
        ar: [['يوم المباراة', '{club} ينتظر مدربه. ابدأ الجولة واحصد 3 نقاط.'],
             ['غرفة الملابس تحتاجك', 'خطاب تحفيزي قد يغيّر كل شيء قبل المباراة القادمة.'],
             ['سوق الانتقالات لا ينام', 'لاعبون يبحثون عن نادٍ. ماذا لو كان {club}؟'],
             ['مكافأتك اليومية', 'تنتظرك في اللعبة. تعال لاستلامها أيها المدرب.'],
             ['موهبة شابة تتطور', 'أكاديميتك لديها جديد. تعال لترى من يصعد إلى الفريق الأول.']],
        pt: [['Dia de jogo', 'O {club} espera seu técnico. Comece a rodada e busque os 3 pontos.'],
             ['Seu vestiário precisa de você', 'Uma palestra motivacional pode mudar tudo antes do próximo jogo.'],
             ['O mercado nunca dorme', 'Jogadores procuram um clube. E se for o {club}?'],
             ['Sua recompensa do dia', 'Ela espera por você no jogo. Venha buscar, técnico.'],
             ['Um jovem talento está evoluindo', 'Sua base tem novidades. Venha ver quem sobe para o time principal.']],
        es: [['Día de partido', '{club} espera a su entrenador. Empieza la jornada y ve a por los 3 puntos.'],
             ['Tu vestuario te necesita', 'Una charla motivadora puede cambiarlo todo antes del próximo partido.'],
             ['El mercado nunca duerme', 'Hay jugadores buscando club. ¿Y si fuera {club}?'],
             ['Tu recompensa del día', 'Te espera en el juego. Ven a recogerla, míster.'],
             ['Un joven talento progresa', 'Tu cantera tiene novedades. Ven a ver quién sube al primer equipo.']],
        id: [['Hari pertandingan', '{club} menunggu pelatihnya. Mulai pekan ini dan raih 3 poin.'],
             ['Ruang gantimu membutuhkanmu', 'Arahan motivasi bisa mengubah segalanya sebelum laga berikutnya.'],
             ['Bursa transfer tidak pernah tidur', 'Ada pemain yang mencari klub. Bagaimana kalau {club}?'],
             ['Hadiah harianmu', 'Hadiahnya menunggu di dalam game. Ayo ambil, coach.'],
             ['Seorang talenta muda berkembang', 'Akademimu punya kabar baru. Lihat siapa yang naik ke tim utama.']],
        tr: [['Maç günü', '{club} teknik direktörünü bekliyor. Haftayı başlat ve 3 puanı al.'],
             ['Soyunma odanın sana ihtiyacı var', 'Bir motivasyon konuşması sonraki maçtan önce her şeyi değiştirebilir.'],
             ['Transfer piyasası hiç uyumaz', 'Kulüp arayan oyuncular var. Ya {club} olursa?'],
             ['Günlük ödülün', 'Oyunda seni bekliyor. Gel ve al hocam.'],
             ['Genç bir yetenek gelişiyor', 'Akademinden haber var. A takıma kim çıkıyor, gel ve gör.']],
        ru: [['День матча', '{club} ждёт своего тренера. Начните тур и возьмите 3 очка.'],
             ['Раздевалке нужны вы', 'Мотивирующая речь может всё изменить перед следующим матчем.'],
             ['Трансферный рынок не спит', 'Игроки ищут клуб. А вдруг это {club}?'],
             ['Ваша награда дня', 'Она ждёт вас в игре. Заберите её, тренер.'],
             ['Молодой талант растёт', 'В академии новости. Узнайте, кто переходит в основную команду.']]
    };
    // Calendrier : J+1 à J+7 deux rappels (midi + soir), J+8 à J+14 un rappel
    // le soir, puis J+21 et J+30. 23 rappels au plus, jamais la nuit.
    function plan() {
        const c = context(), L = MSG[c.lang] || MSG.en, M = MID[c.lang] || MID.en, out = [], base = new Date();
        const noon = cfg.hour === 12 ? 17 : 12;
        const at = (d, h) => { const x = new Date(base); x.setDate(x.getDate() + d); x.setHours(h, Math.floor(Math.random() * 20), 0, 0); return x.getTime(); };
        const ok = m => c.opp || !/\{opp\}/.test(m[m.length - 1]) && !/\{opp\}/.test(m[m.length - 2]);
        const push = (d, h, title, text, go) => out.push({ at: at(d, h), title: fill(title, c), text: fill(text, c), go: go || '' });
        const byDay = {};
        for (const m of L.slice(2)) byDay[m[0]] = m;
        // jour 1 au soir : la série s'il y en a une, sinon le prochain adversaire
        const first = c.n >= 2 ? L[0] : (c.opp ? L[1] : null);
        let k = 0;
        const mid = () => M[(k++) % M.length];
        for (let d = 1; d <= 14; d++) {
            if (d <= 7) {
                const i = window.AECMInvite && AECMInvite.midday(at(d, noon));   // bonus ou partage, à la place du message habituel (invite26.js)
                if (i) push(d, noon, i.title, i.text, i.go); else { const m = mid(); push(d, noon, m[0], m[1]); }
            }
            let e = d === 1 ? first : byDay[d];
            if (!e || !ok(e)) { const m = mid(); e = [d, m[0], m[1]]; }
            push(d, cfg.hour, e[1], e[2]);
        }
        for (const d of [21, 30]) if (byDay[d]) push(d, cfg.hour, byDay[d][1], byDay[d][2]);
        return out;
    }
    function scheduleNow() {
        const b = B(); if (!b || !b.scheduleReminders) return;
        if (!cfg.on || !(window.app && window.app.userClubName)) { try { b.cancelReminders(); } catch (e) {} return; }
        try { b.scheduleReminders(JSON.stringify(plan())); } catch (e) {}
    }
    // le joueur quitte le jeu (écran éteint, autre appli) : on programme
    document.addEventListener('visibilitychange', () => { if (document.hidden) scheduleNow(); });
    addEventListener('pagehide', scheduleNow);

    // ── Demande d'autorisation : après le premier match, ou après 2 minutes de jeu
    //    avec un club signé (beaucoup quittaient avant le 1er match et n'avaient
    //    jamais de rappel). Jamais pendant l'écran de création. ──
    let played = 0;
    setInterval(() => {
        const a = window.app;
        if (!a || !a.userClubName || document.hidden) return;
        played += 15;
        if (played >= 120) maybeAsk(true);
    }, 15000);
    function maybeAsk(byTime) {
        if (cfg.asked || !B() || !B().askNotificationPermission) return;
        const a = window.app; if (!a || !a.userClubName) return;
        if (!byTime && (a.matchday || 0) < 1) return;
        const sm = document.getElementById('setup-modal');
        if (sm && !sm.classList.contains('hidden')) return;
        if (B().notificationsEnabled && B().notificationsEnabled() && cfg.on) { cfg.asked = true; save(KEY, cfg); return; }
        setTimeout(() => {
            if (document.getElementById('view-match') && !document.getElementById('view-match').classList.contains('hidden-view')) return;   // pas en plein match
            cfg.asked = true; save(KEY, cfg);
            const ov = document.createElement('div');
            ov.style.cssText = 'position:fixed;inset:0;z-index:99990;background:rgba(10,14,23,.78);display:flex;align-items:center;justify-content:center;padding:16px';
            ov.innerHTML = `<div style="background:#111827;border-radius:18px;padding:24px;max-width:380px;color:#e2e8f0;font-family:Inter,Arial,sans-serif;box-shadow:0 20px 60px rgba(0,0,0,.5)">
                <div style="font:700 26px Teko,Inter,sans-serif;color:#f97316;letter-spacing:.04em;text-transform:uppercase">${t('Rappels du coach')}</div>
                <p style="font-size:13px;line-height:1.55;color:#cbd5e1;margin:8px 0 18px">${t('On te prévient quand ton prochain match approche, et pour ne pas casser ta série. Deux rappels par jour au plus, jamais la nuit.')}</p>
                <div style="display:flex;gap:10px"><button type="button" data-k="no" style="flex:1;padding:11px;border-radius:12px;background:#1f2937;color:#94a3b8;font-weight:700;font-size:12px;border:0">${t('Plus tard')}</button>
                <button type="button" data-k="yes" style="flex:1;padding:11px;border-radius:12px;background:#f97316;color:#0a0e17;font-weight:800;font-size:12px;border:0">${t('Activer')}</button></div></div>`;
            ov.addEventListener('click', e => {
                const k = e.target && e.target.getAttribute && e.target.getAttribute('data-k'); if (!k) return;
                ov.remove();
                if (k === 'yes') { cfg.on = true; save(KEY, cfg); try { B().askNotificationPermission(); } catch (err) {} }
                else { cfg.on = false; save(KEY, cfg); refresh(); }
            });
            document.body.appendChild(ov);
        }, 2500);
    }
    window.AECMNotify = { onPermission(ok) { cfg.on = !!ok; save(KEY, cfg); refresh(); }, plan, streak: () => liveStreak() };

    // ── Paramètres : rubrique « Rappels » ──
    function panelHTML() {
        const sys = B() && B().notificationsEnabled ? B().notificationsEnabled() : null;
        const btn = 'flex:1;padding:8px 0;border-radius:8px;font-size:10px;font-weight:700;border:0;';
        const n = liveStreak();
        return `<div class="panel-glass rounded-2xl p-5 mb-4" id="x26-notify-panel">
            <div class="sec-head"><span>${R3.art('clock', 'w-6 h-6')} ${t('Rappels')}</span></div>
            <div class="flex items-center gap-3 mb-3">
                <button type="button" onclick="AECMNotifyUI.toggle()" class="w-11 h-11 shrink-0 rounded-xl flex items-center justify-center transition-colors ${cfg.on ? 'bg-brand-500/15 text-brand-400' : 'bg-ui-900 text-slate-600'}" aria-label="${t('Rappels')}">
                    <svg viewBox="0 0 24 24" fill="currentColor" class="w-5 h-5"><path d="M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22zm7-6V11a7 7 0 0 0-5.5-6.84V3a1.5 1.5 0 0 0-3 0v1.16A7 7 0 0 0 5 11v5l-2 2v1h18v-1l-2-2z"/></svg>
                </button>
                <div style="display:flex;gap:6px;flex:1">${[12, 19, 21].map(h => `<button type="button" onclick="AECMNotifyUI.hour(${h})" style="${btn}background:${cfg.on && cfg.hour === h ? '#f97316' : '#0a0e17'};color:${cfg.on && cfg.hour === h ? '#fff' : '#64748b'}">${h} h</button>`).join('')}</div>
            </div>
            <p class="text-[10px] text-slate-400">${t('Série en cours')} : <b class="text-white">${n} ${n > 1 ? t('jours') : t('jour')}</b> · ${t('Record')} : ${streak.best || 0}</p>
            ${sys === false && cfg.on ? `<p class="text-[10px] text-slate-500 mt-1">${t('Les notifications sont coupées dans les réglages du téléphone.')}</p>` : ''}
        </div>`;
    }
    function inject() {
        const root = document.getElementById('view-settings'); if (!root) return;
        const old = document.getElementById('x26-notify-panel'); if (old) old.remove();
        const anchor = document.getElementById('x26-music-panel') || [...root.querySelectorAll('.sec-head')].map(h => h.closest('.panel-glass')).find(Boolean);
        if (anchor) anchor.insertAdjacentHTML('afterend', panelHTML());
    }
    function refresh() { if (document.getElementById('x26-notify-panel')) inject(); }
    window.AECMNotifyUI = {
        toggle() { cfg.on = !cfg.on; save(KEY, cfg); if (cfg.on && B() && B().askNotificationPermission) { try { B().askNotificationPermission(); } catch (e) {} } refresh(); },
        hour(h) { cfg.hour = h; cfg.on = true; save(KEY, cfg); refresh(); }
    };
    if (typeof GameManager !== 'undefined' && GameManager.prototype.renderSettings) {
        const _rs = GameManager.prototype.renderSettings;
        GameManager.prototype.renderSettings = function () { const r = _rs.apply(this, arguments); try { inject(); } catch (e) {} return r; };
    }
})();
