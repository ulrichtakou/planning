const fs = require('fs');
const { page } = require('./outils.js');

page('remplissage rapide : toute la journée au toucher, sans clavier', { width: 320, height: 568 }, async ({ p, assert, st, shot, ok, count, ask }) => {
  // on part d'une application vide, comme une nouvelle personne
  await p.evaluate(() => { const x = Seed.create('2027-01-04'); x.name = 'Léa'; x.sexe = 'f'; localStorage.planning_v1 = JSON.stringify(x); }); await p.reload();
  const J = '2027-01-04', H = '2027-01-03', q = '#rapide '; await shot('rapide-carte', false);
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await p.click('.raccourcis [data-arg=suivis]'); await p.click(q + '[data-act=qTrack][data-arg=Eau]'); await p.click(q + '[data-act=qTrack][data-arg=Pas]');
  const [eau, pas] = (await st()).habits; assert.equal(eau.name, 'Eau');
  await p.click(q + `[data-act=qLog][data-key="${eau.id}"][data-arg="0.75"]`); assert.equal((await st()).logs[eau.id][J], .75);
  // curseur : au doigt ou à la souris, la valeur suit puis s'enregistre au relâchement
  const c = p.locator(q + `.curseur[data-key="${pas.id}"]`); await c.scrollIntoViewIfNeeded(); const y0 = await p.evaluate(() => document.querySelector('#dlg').scrollTop);
  const b = await c.boundingBox(); await p.mouse.move(b.x + 16, b.y + 22); await p.mouse.down(); await p.mouse.move(b.x + b.width / 2, b.y + 22, { steps: 5 });
  const vu = await p.locator(q + '.qrow:has(.curseur[data-key="' + pas.id + '"]) [data-v]').textContent(); await p.mouse.up();
  const n = (await st()).logs[pas.id][J]; assert.ok(n >= 4500 && n <= 5500, String(n)); assert.equal(+vu.replace(/\D/g, ''), n); assert.equal(await p.evaluate(() => document.querySelector('#dlg').scrollTop), y0, 'la fiche ne saute pas'); ok('suivis');
  assert.equal(await p.getAttribute(q + '[data-act=qSlot][aria-pressed=true]', 'data-arg'), 'Petit-déj.');
  await p.click(q + '[data-act=qMeal][data-arg="1"]'); let m = (await st()).meals[J]; assert.equal(m.length, 1); assert.equal(m[0].kcal, 400);
  await p.locator(q + '.curseur[data-q=kcal]').fill('550'); assert.equal((await st()).meals[J][0].kcal, 550);
  await p.fill(q + '[name=text]', 'Porridge'); await p.click(q + '[data-act=qSlot][data-arg="Petit-déj."]'); assert.equal(await p.inputValue(q + '[name=text]'), 'Porridge', 'saisie gardée');
  await p.click(q + '[data-form=qMeal] button'); assert.equal((await st()).meals[J][1].text, 'Porridge'); assert.equal(await p.inputValue(q + '[name=text]'), '');
  await p.click(q + '[data-act=qSame]'); assert.equal((await st()).meals[J].length, 3); await p.click(q + '[data-act=qMealDel] >> nth=2'); assert.equal((await st()).meals[J].length, 2); ok('repas');
  assert.ok(await p.isDisabled(q + '[data-act=qSpend][data-arg=courses]')); await p.click(q + '[data-arg="20"][data-act=qPlus]'); await p.click(q + '[data-arg="5"][data-act=qPlus]'); await p.click(q + '.tuile[data-arg=courses]');
  await p.click(q + '[data-act=qAmount]'); await p.fill('#ask [name=n]', '3.5'); await ask('Enregistrer'); await p.click(q + '.tuile[data-arg=transport]');
  assert.deepEqual((await st()).expenses[J].map(x => [x.cat, x.amount]), [['courses', 25], ['transport', 3.5]]); await shot('rapide-depenses', false);
  await p.click(q + '[data-act=budget]'); await p.fill('#ask [name=n]', '100'); await ask('Enregistrer'); assert.ok((await p.textContent(q + '.mois')).includes('Il reste 71,50')); ok('dépenses');
  // hier : rien n'est mélangé avec aujourd'hui
  await p.click(q + `[data-act=qDay][data-arg="${H}"]`); await p.click(q + '.chip[data-act=qSpend][data-arg=courses]'); await p.click(q + `[data-act=qLog][data-key="${eau.id}"][data-arg="1.5"]`);
  const s = await st(); assert.equal(s.expenses[H].length, 1); assert.equal(s.expenses[J].length, 2); assert.equal(s.logs[eau.id][H], 1.5); assert.equal(s.logs[eau.id][J], .75);
  const petits = await p.evaluate(() => [...document.querySelectorAll('#rapide button, #rapide input')].filter(e => e.getBoundingClientRect().height < 43.5).map(e => e.className + ' ' + e.textContent)); assert.deepEqual(petits, []);
  assert.ok(await p.evaluate(() => { const d = document.querySelector('#dlg'); return d.scrollWidth <= d.clientWidth; }), 'la fiche déborde');
  await p.click('.fin .btn'); assert.equal(await count('dialog[open]'), 0); assert.ok((await p.textContent('.raccourcis')).includes('28,50')); await shot('rapide-rempli');
  await p.click('#main [data-act=spentDel] >> nth=0'); assert.equal((await st()).expenses[J].length, 1); await p.click('[data-act=undo]'); assert.equal((await st()).expenses[J].length, 2);
  await p.reload(); assert.ok((await p.textContent('.raccourcis')).includes('2 sur 2')); ok('gardé après fermeture');
  await p.click('.rapide .btn'); await p.click('[data-act=soirDlg]'); await p.click('dialog .pills label:has([value="20:00"])'); await shot('rapide-rappel', false);
  const [d] = await Promise.all([p.waitForEvent('download'), p.click('dialog button:has-text("Créer le rappel")')]);
  assert.equal(d.suggestedFilename(), 'remplir-ma-journee.ics'); assert.match(fs.readFileSync(await d.path(), 'utf8'), /DTSTART:20270104T200000/); assert.equal((await st()).soir, '20:00');
});
