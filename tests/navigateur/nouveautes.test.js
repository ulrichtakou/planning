const fs = require('fs'), path = require('path');
const { page, root } = require('./outils.js');
const phone = { width: 390, height: 844 };

page('rappels : fichier d’agenda, suite, arrêt', phone, async ({ p, assert, st, shot, ok, count, tab }) => {
  await p.click('#main [data-act=calDlg]'); await shot('rappels', false);
  const n = parseInt(await p.textContent('#calCount')); assert.ok(n > 40);
  await p.selectOption('[name=level]', 'fixe'); assert.ok(parseInt(await p.textContent('#calCount')) < n);
  await p.selectOption('[name=level]', 'important'); await p.selectOption('[name=alarm]', '30');
  const create = async () => { const [d] = await Promise.all([p.waitForEvent('download'), p.click('dialog button:has-text("Créer le fichier")')]); return { name: d.suggestedFilename(), text: fs.readFileSync(await d.path(), 'utf8') }; };
  const a = await create();
  assert.equal(a.name, 'mes-rappels-2027-01-04.ics'); assert.equal(a.text.match(/BEGIN:VEVENT/g).length, n); assert.equal(a.text.match(/TRIGGER:-PT30M/g).length, n);
  assert.deepEqual((await st()).calendar, { until: '2027-01-31', level: 'important', alarm: 30 }); ok('fichier créé');
  await p.clock.setFixedTime(new Date('2027-01-29T08:00:00')); await p.reload();
  await p.click('.notice [data-act=calDlg]'); assert.equal(await p.inputValue('[name=alarm]'), '30'); await shot('rappels-suite', false);
  const b = await create(); assert.equal(b.name, 'mes-rappels-2027-02-01.ics');
  const uid = t => t.match(/UID:.*/g); assert.ok(!uid(b.text).some(u => uid(a.text).includes(u))); assert.equal(await count('.notice [data-act=calDlg]'), 0); ok('suite sans doublon');
  await p.clock.setFixedTime(new Date('2027-03-05T08:00:00')); await p.reload();
  assert.ok((await p.textContent('.notice:has([data-act=calStop])')).includes('se sont arrêtés')); await p.click('[data-act=calStop]'); assert.equal((await st()).calendar, undefined);
  // menu de partage refermé : rien n'est noté
  await p.evaluate(() => { window.matchMedia = (o => q => q.includes('coarse') ? { matches: true } : o.call(window, q))(window.matchMedia); navigator.canShare = () => true; navigator.share = async () => { window.asked = true; throw new DOMException('', 'AbortError'); }; });
  await p.click('#main [data-act=calDlg]'); await p.click('dialog button:has-text("Créer le fichier")'); await p.waitForFunction(() => window.asked); assert.equal((await st()).calendar, undefined); assert.ok(await count('dialog[open]')); ok('partage annulé');
});

page('projets : étapes à cocher', phone, async ({ p, assert, st, shot, ok, count, tab }) => {
  await tab('objectifs'); const G = '.goal:has-text("Développement de mon business")', proj = async () => (await st()).projects[0];
  assert.ok((await p.textContent(G)).includes('première étape')); assert.equal(await count(G + ' .pm'), 0);
  await p.fill(G + ' [name=text]', 'Choisir un nom <b>'); await p.keyboard.press('Enter');
  await p.keyboard.type('Fixer mes tarifs'); await p.keyboard.press('Enter'); await p.keyboard.type('Écrire ma première offre'); await p.keyboard.press('Enter');
  assert.equal(await count(G + ' .steps li'), 3); await p.locator(G + ' .steps .check').first().click(); assert.ok((await p.textContent(G)).includes('1 étape terminée sur 3')); assert.ok((await p.textContent(G)).includes('33 %')); await shot('etapes', false); ok('ajout à la suite, avancement');
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await p.locator(G + ' [data-act=stepDel]').last().click(); assert.equal((await proj()).steps.length, 2); await p.click('[data-act=undo]'); assert.equal((await proj()).steps.length, 3); ok('suppression, annulation');
  await p.click(G + ' [data-act=projEdit]'); assert.ok(await p.isHidden('dialog [name=current]')); await p.uncheck('dialog [name=bySteps]'); assert.ok(await p.isVisible('dialog [name=current]')); await p.click('dialog button:has-text("Enregistrer")');
  assert.equal(await count(G + ' .pm'), 1); await p.click(G + ' [data-act=projEdit]'); await p.check('dialog [name=bySteps]'); await p.click('dialog button:has-text("Enregistrer")'); assert.equal(await count(G + ' .steps li'), 3); assert.equal((await proj()).target, 100); ok('passage étapes / pourcentage sans perte');
});

page('les données de la version précédente sont conservées', phone, async ({ p, assert, st, count }) => {
  const old = JSON.parse(fs.readFileSync(path.join(root, 'tests/donnees/version-2.json')));
  const open = async s => { await p.evaluate(x => localStorage.setItem('planning_v1', x), JSON.stringify(s)); await p.reload(); return st(); };
  let n = await open(old); assert.equal(n.version, 3); assert.equal(n.name, 'Léa'); assert.deepEqual(n.done, old.done); assert.deepEqual(n.activities, old.activities); assert.equal(n.projects[0].bySteps, true); assert.equal(await count('.todo.is-done'), 1);
  old.projects[0].current = 35; n = await open(old); assert.deepEqual(n.projects, old.projects); // pourcentage déjà saisi : inchangé
});
