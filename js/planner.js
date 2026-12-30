/* Organise la semaine autour des horaires fixes. Sans interface, testé avec Node.
   Principes : journées équilibrées, 15 min de battement entre deux séances, peu d'activités
   différentes par jour, l'anglais placé avant l'examen, le facultatif seulement s'il reste de la place. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./core.js'));
  else root.Planner = factory(root.Core);
})(typeof self !== 'undefined' ? self : this, function (Core) {
  'use strict';
  const WEEK = [1, 2, 3, 4, 5, 6, 7];
  const GAP = 15;
  // [titre, catégorie, durée, heure préférée, options]
  const SESSIONS = [
    ...Array(3).fill(['Anglais sur ordinateur', 'anglais', 60, '14:00', { exam: true }]),
    ['Devoirs du DU', 'du', 60, '16:00'],
    ['Formation migrations', 'migrations', 90, '14:00'],
    ['Développer mon business', 'business', 90, '14:00'],
    ['Création de contenu', 'contenu', 90, '14:30'],
    ...Array(3).fill(['Révisions du DU', 'revisions', 60, '16:00']),
    ['Formation migrations', 'migrations', 60, '10:00'],
    ...Array(2).fill(['Sport ou marche active', 'sport', 45, '18:00', { light: true }]),
    ...Array(2).fill(['Chinois', 'chinois', 30, '18:00']),
    ['Bilan de la semaine et épargne', 'perso', 30, '17:30', { days: [7], light: true }],
    ['Certification : avancer d’un module', 'certif', 45, '11:30', { optional: true }],
    ['Cours supplémentaire', 'coursup', 60, '16:15', { optional: true }]
  ];
  const MEALS = [['Petit-déjeuner', '08:00', '06:00', '10:00', [30]], ['Déjeuner', '12:30', '11:30', '14:45', [60, 45, 30]], ['Dîner', '19:30', '18:30', '22:00', [45, 30]]];

  /* fixed / own : [{ title, cat, days, start, dur, track }]. own = activités personnelles à contourner. */
  function plan(fixed, own, catIds) {
    const days = {};
    for (const d of WEEK) days[d] = { busy: [], load: 0, flex: [] };
    for (const x of [...fixed, ...(own || [])]) for (const d of x.days) {
      if (x.start) days[d].busy.push([Core.toMin(x.start), Core.toMin(x.start) + x.dur]);
      if (x.track !== false) days[d].load += x.dur;
    }
    const has = c => !catIds || catIds.includes(c);
    const free = (d, s, dur, gap) => days[d].busy.every(([a, b]) => s + dur + gap <= a || s >= b + gap);
    const slot = (d, dur, pref, from, to, gap) => {
      let best = null;
      for (let s = from; s + dur <= to; s += 15) if (free(d, s, dur, gap) && (best === null || Math.abs(s - pref) < Math.abs(best - pref))) best = s;
      return best;
    };
    const out = [], unplaced = [];
    const put = (d, s, dur, item) => {
      days[d].busy.push([s, s + dur]);
      const start = Core.toHM(s);
      const same = out.find(o => o.title === item.title && o.start === start && o.dur === dur);
      if (same) same.days.push(d); else out.push(Object.assign({ priority: 'important', track: true, goal: true, milestone: false }, item, { days: [d], start, dur }));
      if (item.track !== false) { days[d].load += dur; days[d].flex.push(item.title); }
    };

    if (has('alimentation')) for (const [title, pref, from, to, durs] of MEALS) for (const d of WEEK)
      for (const dur of durs) {
        const s = slot(d, dur, Core.toMin(pref), Core.toMin(from), Core.toMin(to), 0);
        if (s !== null) { put(d, s, dur, { title, cat: 'alimentation', track: false }); break; }
      }

    const examRow = fixed.find(x => x.cat === 'anglais');
    const exam = examRow ? Math.min(...examRow.days) : 0;
    // Examen tôt dans la semaine : les jours qui suivent préparent l'examen suivant.
    const beforeExam = !exam ? WEEK : exam >= 4 ? WEEK.filter(d => d < exam) : WEEK.filter(d => d !== exam);

    const place = (sess, allowed, cap, end, max = 3) => {
      const [title, cat, dur, pref, o = {}] = sess;
      let best = null;
      for (const d of allowed) {
        const x = days[d];
        if (x.load + dur > cap || x.flex.length >= max) continue;
        const s = slot(d, dur, Core.toMin(pref), 510, end, GAP);
        if (s === null) continue;
        const cost = x.load / 60 * (o.light ? .6 : 1) + x.flex.length * .5 + x.flex.filter(t => t === title).length * 4 +
          Math.abs(s - Core.toMin(pref)) / 60 * .3 + (s + dur > 1170 ? 1.5 : 0) + (d === 7 ? .5 : 0);
        if (!best || cost < best.cost) best = { d, s, cost };
      }
      if (!best) return false;
      put(best.d, best.s, dur, { title, cat, priority: o.optional ? 'facultatif' : 'important', goal: !o.noGoal });
      return true;
    };
    for (const sess of SESSIONS) {
      if (!has(sess[1])) continue;
      const o = sess[4] || {}, allowed = o.days || (o.exam ? beforeExam : WEEK);
      if (place(sess, allowed, o.optional ? 390 : 480, 1200)) continue;
      if (o.optional) continue;
      if (!place(sess, allowed, 570, 1290, 4)) unplaced.push({ title: sess[0], dur: sess[2] });
    }
    // Un peu d'anglais les jours où il n'y en a pas
    if (has('anglais')) for (const d of WEEK) {
      if ((examRow && examRow.days.includes(d)) || days[d].flex.includes('Anglais sur ordinateur')) continue;
      place(['Anglais plaisir : podcast ou série', 'anglais', 30, '18:45', { optional: true, light: true, noGoal: true }], [d], 510, 1290);
    }
    if (has('libre')) for (const d of [3, 4, 5, 6]) if (free(d, 1230, 90, 0)) put(d, 1230, 90, { title: 'Temps libre', cat: 'libre', priority: 'facultatif', track: false });

    out.forEach(x => x.days.sort());
    return { items: out, unplaced, load: Object.fromEntries(WEEK.map(d => [d, days[d].load])) };
  }

  const active = (a, day) => a.recur && (!a.recur.until || a.recur.until >= day);
  // Lignes modifiables dans « Mes horaires fixes »
  const fixedRows = (state, day) => state.activities.filter(a => active(a, day) && a.priority === 'fixe' && a.recur.freq === 'weekly' && (a.recur.every || 1) === 1 && a.start);
  const asRow = a => ({ id: a.id, title: a.title, cat: a.cat, days: [...a.recur.days].sort(), start: a.start, dur: a.dur, track: a.track });

  // Deux horaires fixes en même temps : à signaler plutôt qu'à deviner.
  function clash(rows) {
    for (const [i, a] of rows.entries()) for (const b of rows.slice(i + 1))
      if (a.days.some(d => b.days.includes(d)) && Core.toMin(a.start) < Core.toMin(b.start) + b.dur && Core.toMin(b.start) < Core.toMin(a.start) + a.dur) return [a, b];
    return null;
  }

  function propose(state, rows, day) {
    const managed = new Set(fixedRows(state, day).map(a => a.id));
    const own = state.activities.filter(a => active(a, day) && !a.auto && !managed.has(a.id) && a.recur.freq === 'weekly').map(asRow);
    return plan(rows, own, state.categories.map(c => c.id));
  }

  /* Remplace les séances proposées par l'application, sans toucher au passé, aux validations
     ni aux activités personnelles. */
  function apply(state, rows, result, today, nowMin) {
    const doneToday = Core.occurrences(state, today, today).some(o => o.done);
    const start = doneToday ? Core.addDays(today, 1) : today;
    const same = (a, r) => JSON.stringify(asRow(a)) === JSON.stringify(Object.assign({}, asRow(a), r));
    const keep = new Set();
    for (const a of fixedRows(state, today)) {
      const r = rows.find(x => x.id === a.id);
      if (r && same(a, r)) { keep.add(r.id); delete a.toCheck; a.auto = false; continue; }
      const next = r && Object.assign({}, a, r);
      Core.cutSeries(state, a, start);
      if (next) { r.milestone = next.milestone; r.goal = next.goal; r.detail = next.detail; }
    }
    for (const a of [...state.activities]) if (a.auto && a.recur && !keep.has(a.id)) Core.cutSeries(state, a, start);
    const add = (x, auto) => {
      const a = Core.addActivity(state, Object.assign({}, x, { date: start, recur: { freq: 'weekly', days: x.days, every: 1, until: null } }));
      a.auto = auto;
      // une séance dont l'heure est déjà passée aujourd'hui n'est pas créée en retard
      if (start === today && a.date === today && a.start && Core.toMin(a.start) < nowMin) a.overrides[today] = { deleted: true };
    };
    for (const r of rows) if (!keep.has(r.id)) add(Object.assign({ track: true, goal: r.cat !== 'anglais', milestone: r.cat === 'anglais' }, r, { priority: 'fixe' }), false);
    for (const x of result.items) add(x, true);
    state.fixedChecked = true;
    return start;
  }
  return { plan, clash, propose, apply, fixedRows, asRow };
});
