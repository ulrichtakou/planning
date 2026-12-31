// Lancer avec : node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/core.js');
const Seed = require('../js/seed.js');

const MON = '2027-01-04', SUN = '2027-01-10';
const empty = () => Object.assign(Seed.ancien(MON), { activities: [] });
const weekly = (days, extra) => Object.assign({ title: 'Anglais', cat: 'anglais', priority: 'important', date: MON, start: '14:00', dur: 60,
  recur: { freq: 'weekly', days, every: 1, until: null } }, extra);
const dates = (s, a = MON, b = '2027-01-31') => C.occurrences(s, a, b).map(o => o.date.slice(5));
const occAt = (s, d) => C.occurrences(s, d, d)[0];

test('dates : semaine, mois, changement d’année et d’heure', () => {
  assert.equal(C.weekStart('2027-01-03'), '2026-12-28');
  assert.equal(C.addDays('2027-03-27', 2), '2027-03-29');
  assert.equal(C.monthEnd('2028-02-10'), '2028-02-29');
  assert.equal(C.addMonths('2026-12-31', 1), '2027-01-01');
  assert.equal(C.fmtDur(150), '2\u00a0h\u00a030');
});

test('une série ne se duplique jamais, même après sauvegarde et relecture', () => {
  let s = empty(); C.addActivity(s, weekly([1, 3]));
  const before = dates(s);
  for (let i = 0; i < 5; i++) s = JSON.parse(JSON.stringify(s));
  assert.deepEqual(dates(s), before);
  assert.deepEqual(before.slice(0, 3), ['01-04', '01-06', '01-11']);
});

test('modifier une seule occurrence laisse la série intacte', () => {
  const s = empty(); C.addActivity(s, weekly([1]));
  C.updateOcc(s, occAt(s, '2027-01-11').key, { date: '2027-01-12', start: '09:00' }, 'one');
  assert.deepEqual(dates(s), ['01-04', '01-12', '01-18', '01-25']);
  assert.equal(occAt(s, '2027-01-12').start, '09:00');
  assert.equal(occAt(s, '2027-01-18').start, '14:00');
});

test('modifier les futures ne touche pas au passé ni aux validations', () => {
  const s = empty(); C.addActivity(s, weekly([1]));
  C.setDone(s, occAt(s, MON).key, true);
  C.setDone(s, occAt(s, '2027-01-18').key, true, 45);
  C.updateOcc(s, occAt(s, '2027-01-11').key, { start: '10:00' }, 'future');
  assert.deepEqual(dates(s), ['01-04', '01-11', '01-18', '01-25']);
  assert.equal(occAt(s, MON).start, '14:00'); assert.ok(occAt(s, MON).done);
  assert.equal(occAt(s, '2027-01-18').start, '10:00');
  assert.equal(occAt(s, '2027-01-18').done.minutes, 45);
});

test('déplacer toute la série vers un autre jour, sans doublon', () => {
  const s = empty(); C.addActivity(s, weekly([1, 4]));
  C.updateOcc(s, occAt(s, '2027-01-14').key, { date: '2027-01-12' }, 'future'); // jeudi → mardi
  assert.deepEqual(dates(s), ['01-04', '01-07', '01-11', '01-12', '01-18', '01-19', '01-25', '01-26']);
  const t = empty(); C.addActivity(t, weekly([1, 4]));
  C.updateOcc(t, occAt(t, '2027-01-11').key, { date: '2027-01-13' }, 'future'); // lundi → mercredi
  assert.deepEqual(dates(t), ['01-04', '01-07', '01-13', '01-14', '01-20', '01-21', '01-27', '01-28']);
});

test('une séance validée survit si la série change de jour', () => {
  const s = empty(); C.addActivity(s, weekly([1]));
  C.setDone(s, occAt(s, '2027-01-18').key, true);
  C.updateOcc(s, occAt(s, '2027-01-11').key, { date: '2027-01-13' }, 'future');
  assert.ok(occAt(s, '2027-01-18').done);
  assert.equal(C.occurrences(s, MON, '2027-01-31').filter(o => o.done).length, 1);
});

test('supprimer une occurrence ou toutes les suivantes', () => {
  const s = empty(); C.addActivity(s, weekly([1]));
  C.deleteOcc(s, occAt(s, '2027-01-11').key, 'one');
  assert.deepEqual(dates(s), ['01-04', '01-18', '01-25']);
  C.deleteOcc(s, occAt(s, '2027-01-18').key, 'future');
  assert.deepEqual(dates(s), ['01-04']);
  C.deleteOcc(s, occAt(s, MON).key, 'future');
  assert.equal(s.activities.length, 0);
});

test('ponctuelle ↔ récurrente en gardant la validation', () => {
  const s = empty(); C.addActivity(s, weekly([1], { recur: null }));
  C.setDone(s, occAt(s, MON).key, true);
  C.updateOcc(s, occAt(s, MON).key, { recur: { freq: 'weekly', days: [1], every: 2, until: null } });
  assert.deepEqual(dates(s), ['01-04', '01-18']); assert.ok(occAt(s, MON).done);
  C.updateOcc(s, occAt(s, '2027-01-18').key, { recur: null }, 'future');
  assert.deepEqual(dates(s, MON, '2027-03-01'), ['01-04', '01-18']);
});

test('ponctuelle validée transformée en série sur un autre jour : validation conservée', () => {
  const s = empty(); C.addActivity(s, weekly([1], { recur: null }));
  C.setDone(s, occAt(s, MON).key, true);
  C.updateOcc(s, occAt(s, MON).key, { recur: { freq: 'weekly', days: [3], every: 1, until: null } });
  assert.ok(occAt(s, MON).done); assert.equal(occAt(s, '2027-01-06').done, null);
});

test('récurrence mensuelle le 31', () => {
  const s = empty(); C.addActivity(s, weekly([], { date: '2027-01-31', recur: { freq: 'monthly', until: null } }));
  assert.deepEqual(dates(s, MON, '2027-04-30'), ['01-31', '02-28', '03-31', '04-30']);
  C.updateOcc(s, occAt(s, '2027-02-28').key, { start: '08:00' }, 'future');
  assert.deepEqual(dates(s, MON, '2027-04-30'), ['01-31', '02-28', '03-31', '04-30']);
  assert.equal(occAt(s, '2027-03-31').start, '08:00');
});

test('une séance seulement programmée ne compte jamais comme faite', () => {
  const s = Seed.ancien(MON);
  const r = C.computeReview(s, MON, '2027-02-01');
  assert.equal(r.done, 0); assert.equal(r.tasksDone, 0); assert.ok(r.planned > 0);
});

test('bilan : 2 h 30 sur 3 h = 83 %, l’examen ne gonfle pas l’objectif', () => {
  const s = Seed.ancien(MON);
  const e = C.occurrences(s, MON, SUN).filter(o => o.cat === 'anglais' && o.track);
  const pc = e.filter(o => o.goal);
  assert.equal(pc.reduce((n, o) => n + o.dur, 0), 180);
  assert.ok(pc.every(o => o.date < '2027-01-07'), 'tout avant le jeudi');
  C.setDone(s, pc[0].key, true); C.setDone(s, pc[1].key, true);
  C.setDone(s, e.find(o => o.milestone).key, true);
  const r = C.computeReview(s, MON, '2027-01-11').rows.find(x => x.id === 'anglais');
  assert.equal(r.real, 150); assert.equal(r.target, 180); assert.equal(r.pct, 83); assert.equal(r.done, 210);
});

test('report : tracé dans la semaine d’origine, prévu dans la nouvelle', () => {
  const s = empty(); C.addActivity(s, weekly([1], { recur: null }));
  C.postpone(s, occAt(s, MON).key, '2027-01-11');
  let r = C.computeReview(s, MON, '2027-01-12');
  assert.equal(r.planned, 60); assert.equal(r.tasksPostponed, 1); assert.equal(r.tasksLeft, 1);
  C.setDone(s, occAt(s, '2027-01-11').key, true);
  assert.equal(C.computeReview(s, MON, '2027-01-12').done, 0);
  assert.equal(C.computeReview(s, '2027-01-11', '2027-01-12').done, 60);
});

test('report : évite les créneaux occupés', () => {
  const s = empty(); C.addActivity(s, weekly([1]));
  C.postpone(s, occAt(s, MON).key, '2027-01-11');
  const [a, b] = C.occurrences(s, '2027-01-11', '2027-01-11');
  assert.ok(C.toMin(a.start) + a.dur <= C.toMin(b.start));
});

test('bilans archivés : objectifs figés, validation tardive prise en compte, rien ne disparaît', () => {
  const s = empty(); C.addActivity(s, weekly([1, 2, 3]));
  C.setDone(s, occAt(s, MON).key, true);
  C.archiveReviews(s, '2027-01-18');
  assert.deepEqual(Object.keys(s.reviews), ['2027-01-04', '2027-01-11']);
  s.categories[0].goal = 600;
  const late = occAt(s, '2027-01-05').key;
  C.setDone(s, late, true); C.refreshReviews(s, ['2027-01-05'], '2027-01-18');
  const r = s.reviews[MON].rows[0];
  assert.equal(r.target, 180); assert.equal(r.real, 120); assert.equal(r.pct, 67);
  C.drop(s, occAt(s, '2027-01-06').key); C.refreshReviews(s, ['2027-01-06'], '2027-01-18');
  assert.equal(s.reviews[MON].tasksLeft, 1);
  assert.equal(C.archiveReviews(s, '2027-01-18'), false);
});

test('résumé fondé sur les données réelles', () => {
  const s = empty(); C.addActivity(s, weekly([1, 2, 3]));
  for (const o of C.occurrences(s, MON, SUN)) C.setDone(s, o.key, true);
  const txt = C.summary(C.computeReview(s, MON, '2027-01-11'), true).join(' ');
  assert.match(txt, /100 % de ton objectif « Anglais »/);
  assert.match(C.summary(C.computeReview(empty(), MON, '2027-01-11'), true)[0], /Aucune séance n’était planifiée/);
});

test('calories : total issu des repas', () => {
  const s = empty(), k = s.habits.find(h => h.id === 'kcal');
    s.meals[MON] = [{ id: 1, kcal: 400 }, { id: 2, kcal: 600 }];
  assert.equal(C.habitValue(s, k, MON), 1000);
});

test('planning de départ : aucun chevauchement', () => {
  const s = Seed.ancien(MON);
  for (const d of C.range(MON, SUN)) {
    const o = C.occurrences(s, d, d);
    for (let i = 1; i < o.length; i++) assert.ok(C.toMin(o[i - 1].start) + o[i - 1].dur <= C.toMin(o[i].start), d + ' ' + o[i].title);
  }
});

test('nouvel utilisateur : planning vide, bilan et statistiques sans erreur', () => {
  const s = Seed.create(MON);
  assert.deepEqual([s.activities, s.habits, s.projects], [[], [], []]); assert.equal(s.name, ''); assert.ok(s.categories.length);
  assert.deepEqual(Object.keys(s).sort(), Object.keys(Seed.ancien(MON)).sort());
  C.archiveReviews(s, '2027-01-18'); assert.deepEqual(C.occurrences(s, MON, '2027-02-28'), []);
});

test('style : seules les catégories non personnalisées changent', () => {
  const s = Seed.create(MON), perso = () => s.categories.find(c => c.id === 'perso');
  s.sexe = 'm'; Seed.accorde(s); assert.equal(perso().icon, '🏡'); s.sexe = 'f'; Seed.accorde(s); assert.equal(perso().icon, '🌸');
  perso().icon = '🎸'; s.sexe = 'm'; Seed.accorde(s); assert.equal(perso().icon, '🎸');
});

test('dépenses : total sur une période, et ce qui revient le plus souvent', () => {
  const s = Seed.create(MON); assert.equal(C.spent(s, MON), 0);
  s.expenses = { '2026-12-31': [{ cat: 'resto', amount: 99 }], '2027-01-04': [{ cat: 'courses', amount: 0.1 }, { cat: 'resto', amount: 0.2 }], '2027-01-05': [{ cat: 'courses', amount: 0.1 }] };
  assert.equal(C.spent(s, MON), 0.3); assert.equal(C.spent(s, '2027-01-01', '2027-01-31'), 0.4);
  assert.deepEqual(C.frequent(s.expenses, x => x.cat + x.amount, 2), [{ cat: 'courses', amount: 0.1 }, { cat: 'resto', amount: 0.2 }]);
});
