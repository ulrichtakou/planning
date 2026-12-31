const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../js/core.js'), Seed = require('../js/seed.js'), Cal = require('../js/calendar.js');

const MON = '2027-01-04';
const opts = { from: MON, until: '2027-01-31', level: 'important', alarm: 15, today: MON, nowMin: 570 };
const make = (...list) => { const s = Object.assign(Seed.ancien(MON), { activities: [] }); for (const a of list) C.addActivity(s, Object.assign({ date: MON, start: '14:00', dur: 60 }, a)); return s; };
const unfold = t => t.replace(/\r\n /g, '');
const starts = t => [...unfold(t).matchAll(/DTSTART:(\S+)/g)].map(m => m[1]);

test('agenda : heures locales, rappel, durée, fin après minuit', () => {
  const { text, count } = Cal.build(make({ title: 'Anglais', start: '23:30', dur: 60 }), opts);
  assert.equal(count, 1);
  assert.match(text, /DTSTART:20270104T233000\r\nDTEND:20270105T003000\r\n/);
  assert.match(text, /TRIGGER:-PT15M/);
  assert.match(Cal.build(make({ title: 'A' }), { ...opts, alarm: 0 }).text, /TRIGGER:PT0M/);
});
test('agenda : ni passé, ni validé, ni sans horaire, ni sous la priorité choisie', () => {
  const s = make({ title: 'Passé', start: '09:00' }, { title: 'Sans horaire', start: null }, { title: 'Facultatif', priority: 'facultatif' },
    { title: 'Repas', track: false }, { title: 'Fait', start: '15:00' }, { title: 'Bon', start: '16:00' });
  C.setDone(s, C.occurrences(s, MON, MON).find(o => o.title === 'Fait').key, true);
  assert.deepEqual(Cal.select(s, opts).map(o => o.title), ['Bon']);
  assert.deepEqual(Cal.select(s, { ...opts, level: 'tout' }).map(o => o.title), ['Facultatif', 'Bon']);
  assert.equal(Cal.select(s, { ...opts, level: 'fixe' }).length, 0);
});
test('agenda : une séance déplacée ou supprimée suit le planning', () => {
  const s = make({ title: 'Cours', recur: { freq: 'weekly', days: [1], every: 1, until: null } });
  C.updateOcc(s, C.occurrences(s, '2027-01-11', '2027-01-11')[0].key, { date: '2027-01-12', start: '10:00' }, 'one');
  C.deleteOcc(s, C.occurrences(s, '2027-01-18', '2027-01-18')[0].key, 'one');
  const { text } = Cal.build(s, opts);
  assert.deepEqual(starts(text), ['20270104T140000', '20270112T100000', '20270125T140000']);
  assert.equal(new Set(text.match(/UID:.*/g)).size, 3);
});
test('agenda : caractères spéciaux et lignes de 75 octets au plus', () => {
  const title = 'Révisions, partie 1 ; chapitre \\ « été » 🌸 '.repeat(4).trim();
  const { text } = Cal.build(make({ title, detail: 'Ligne 1\nEND:VCALENDAR' }), opts);
  for (const l of text.split('\r\n')) assert.ok(Buffer.byteLength(l) <= 75, l);
  assert.ok(!text.includes('\ufffd'));
  const back = unfold(text).match(/SUMMARY:(.*)\r/)[1].replace(/\\(.)/g, '$1');
  assert.equal(back, title);
  assert.equal(text.match(/^END:VCALENDAR/gm).length, 1);
});
test('projet : avancement par étapes ou par valeur', () => {
  assert.deepEqual(C.projectProgress({ current: 20, target: 80 }), { current: 20, target: 80, pct: 25 });
  assert.deepEqual(C.projectProgress({ bySteps: true, current: 20, target: 80, steps: [{ done: true }, { done: false }, { done: false }] }), { current: 1, target: 3, pct: 33 });
  assert.equal(C.projectProgress({ bySteps: true, steps: [] }).pct, 0);
});

test('rappel du soir : un seul événement, répété chaque jour', () => {
  const x = Cal.soir('21:00', '2027-01-04');
  assert.equal(x.match(/BEGIN:VEVENT/g).length, 1); assert.match(x, /DTSTART:20270104T210000\r\n/); assert.match(x, /RRULE:FREQ=DAILY\r\n/); assert.match(x, /TRIGGER:PT0M/);
  for (const l of x.split('\r\n')) assert.ok(Buffer.byteLength(l) <= 75, l);
});
