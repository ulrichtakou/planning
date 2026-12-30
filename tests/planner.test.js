const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/core.js');
const Seed = require('../js/seed.js');
const P = require('../js/planner.js');
const MON = '2027-01-04', SUN = '2027-01-10';
const row = (title, cat, days, start, end) => ({ title, cat, days, start, dur: C.toMin(end) - C.toMin(start), track: true });
const exam = d => row('Examen', 'anglais', [d], '10:00', '11:00');
const CASES = {
  provisoire: [row('DU', 'du', [1, 2], '09:00', '12:30'), row('T1', 'travail', [3, 5], '09:00', '12:30'), row('T2', 'travail', [3, 5], '13:30', '17:00'), exam(4)],
  'plein temps': [row('T1', 'travail', [1, 2, 3, 4, 5], '09:00', '12:30'), row('T2', 'travail', [1, 2, 3, 4, 5], '13:30', '17:30')],
  'travail du soir': [row('DU', 'du', [1, 2, 3], '09:00', '12:00'), row('Soir', 'travail', [1, 3, 5, 6], '17:00', '22:00'), exam(4)],
  'examen mardi': [row('DU', 'du', [3, 4], '09:00', '16:00'), exam(2)],
  'aucun horaire': []
};
for (const [name, fixed] of Object.entries(CASES)) test('organisation : ' + name, () => {
  const r = P.plan(fixed, [], null);
  for (let d = 1; d <= 7; d++) {
    const l = [...fixed, ...r.items].filter(x => x.days.includes(d)).map(x => ({ t: x.title, a: C.toMin(x.start), b: C.toMin(x.start) + x.dur, meal: x.track === false })).sort((x, y) => x.a - y.a);
    for (let i = 1; i < l.length; i++) assert.ok(l[i].a >= l[i - 1].b + (l[i].meal || l[i - 1].meal ? 0 : 15) , `jour ${d} ${l[i - 1].t} / ${l[i].t}`);
    assert.ok(r.load[d] <= 570, 'charge jour ' + d + ' ' + r.load[d]);
  }
  const min = (c, g) => r.items.filter(x => x.cat === c && x.goal === g).reduce((n, x) => n + x.dur * x.days.length, 0);
  const missing = r.unplaced.filter(x => x.title.startsWith('Anglais')).reduce((n, x) => n + x.dur, 0);
  assert.equal(min('anglais', true) + missing, 180);
  if (fixed.some(x => x.cat === 'anglais' && x.days[0] === 4)) for (const x of r.items) if (x.title === 'Anglais sur ordinateur') assert.ok(x.days.every(d => d < 4));
  if (name === 'provisoire' || name === 'aucun horaire') { assert.deepEqual(r.unplaced, []); assert.ok(Math.max(...Object.values(r.load)) <= 480); }
});
test('appliquer : passé, validations et activités personnelles conservés, pas de doublon', () => {
  const s = Seed.create('2026-12-28');
  const mine = C.addActivity(s, { title: 'Danse', cat: 'sport', date: MON, start: '18:00', dur: 60, recur: { freq: 'weekly', days: [2], every: 1, until: null } });
  const past = C.occurrences(s, '2026-12-28', '2027-01-03');
  C.setDone(s, past.find(o => o.track).key, true);
  const before = JSON.stringify(C.occurrences(s, '2026-12-28', '2027-01-03').map(o => [o.title, o.date, o.start, !!o.done]));
  const rows = P.fixedRows(s, MON).map(P.asRow);
  rows.find(r => r.cat === 'du').days = [1, 6];
  const res = P.propose(s, rows, MON);
  P.apply(s, rows, res, MON, 0);
  assert.equal(JSON.stringify(C.occurrences(s, '2026-12-28', '2027-01-03').map(o => [o.title, o.date, o.start, !!o.done])), before);
  assert.ok(C.getAct(s, mine.id));
  const w = C.occurrences(s, MON, SUN);
  assert.deepEqual(w.filter(o => o.title === 'Cours du DU').map(o => C.dow(o.date)), [1, 6]);
  assert.equal(w.filter(o => o.title === 'Déjeuner').length, 7);
  for (let i = 1; i < w.length; i++) if (w[i].date === w[i - 1].date) assert.ok(C.toMin(w[i].start) >= C.toMin(w[i - 1].start) + w[i - 1].dur, w[i].date + w[i].title);
  const n = s.activities.length; const rows2 = P.fixedRows(s, MON).map(P.asRow);
  P.apply(s, rows2, P.propose(s, rows2, MON), MON, 0);
  assert.equal(C.occurrences(s, MON, SUN).length, w.length); assert.ok(s.activities.length <= n + 1);
});
test('appliquer en cours de journée : rien n’est créé en retard, le fait du jour reste', () => {
  const s = Seed.create(MON), rows = P.fixedRows(s, MON).map(P.asRow); rows[0].start = '08:45';
  P.apply(s, rows, P.propose(s, rows, MON), MON, 15 * 60);
  assert.ok(C.occurrences(s, MON, MON).every(o => C.toMin(o.start) >= 900));
  const t = Seed.create(MON); const k = C.occurrences(t, MON, MON).find(o => o.track); C.setDone(t, k.key, true);
  const r2 = P.fixedRows(t, MON).map(P.asRow); r2[0].start = '08:45';
  assert.equal(P.apply(t, r2, P.propose(t, r2, MON), MON, 900), '2027-01-05');
  assert.equal(C.occurrences(t, MON, MON).filter(o => o.done).length, 1);
});
test('répartition des tâches en retard sur les jours les moins chargés', () => {
  const s = Object.assign(Seed.create(MON), { activities: [] });
  for (const h of ['09:00', '11:00', '14:00']) C.addActivity(s, { title: 'T' + h, date: MON, start: h, dur: 60 });
  C.spread(s, C.occurrences(s, MON, MON).map(o => o.key), '2027-01-05', 600);
  assert.equal(new Set(C.occurrences(s, '2027-01-05', '2027-01-11').map(o => o.date)).size, 3);
  assert.equal(s.postponed.length, 3);
});
test('un maximum (calories) n’est jamais présenté comme « réussi »', () => {
  const s = Seed.create(MON), k = s.habits.find(h => h.id === 'kcal');
  s.meals[MON] = [{ id: 1, kcal: 300 }];
  assert.equal(C.habitMet(k, 300), false); assert.equal(C.habitStats(s, k, MON, SUN).met, 0);
});
