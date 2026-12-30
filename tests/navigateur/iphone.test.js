const { page } = require('./outils.js');
const VUES = ['jour', 'semaine', 'mois', 'annee', 'objectifs'];
const iphone = { width: 390, height: 664 };

page('petit iPhone (320 px) : rien ne dépasse', { width: 320, height: 568 }, async ({ p, assert, tab, shot }) => {
  const over = () => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  for (const v of VUES) { await tab(v); await shot('petit-' + v); assert.ok(await over() <= 0, `${v} déborde de ${await over()}`); }
});

page('boutons et champs assez grands pour le doigt', iphone, async ({ p, assert, tab }) => {
  // Exceptions : blocs dont la taille suit la durée, et cases du calendrier (toute la case réagit).
  const petits = () => p.evaluate(() => [...(document.querySelector('dialog[open]') || document).querySelectorAll('button:not(.blk):not(.cell .d):not(.mini-grid button):not(.todo .t):not(.todo .sub button), select, input:not([type=checkbox]):not([type=radio])')]
    .filter(e => e.offsetParent && e.getBoundingClientRect().height < 43.5).map(e => `${e.className || e.name} ${e.textContent.slice(0, 20)} ${Math.round(e.getBoundingClientRect().height)}`));
  for (const v of VUES) { await tab(v); assert.deepEqual(await petits(), [], v); }
  await p.click('.top [data-act=new]'); assert.deepEqual(await petits(), [], 'ajouter');
  const h = await p.$$eval('.cols.when select, .cols.when input', l => l.map(e => Math.round(e.getBoundingClientRect().height)));
  assert.equal(new Set(h).size, 1, 'hauteurs ' + h);
});

page('toucher juste à côté d’une case ou d’un titre suffit', iphone, async ({ p, assert, count }) => {
  const c = p.locator('.todo .check').first(); await c.scrollIntoViewIfNeeded(); const r = await c.boundingBox();
  await p.mouse.click(r.x - 6, r.y + r.height / 2); assert.equal(await count('.todo.is-done'), 1);
  const s = p.locator('.todo:not(.is-done) .sub').first(); await s.scrollIntoViewIfNeeded(); const q = await s.boundingBox();
  await p.mouse.click(q.x + 10, q.y + q.height / 2); assert.equal(await count('#dlg[open]'), 1);
});

page('premier lancement : la journée est visible sans défiler', iphone, async ({ p, assert, shot }) => {
  const bas = await p.locator('.hero').evaluate(e => e.getBoundingClientRect().bottom), tabs = await p.locator('#tabs').evaluate(e => e.getBoundingClientRect().top);
  assert.ok(bas <= tabs, `${bas} > ${tabs}`); await p.waitForSelector('.notice [data-act=fixedDlg]'); await shot('premier-lancement', false);
});

page('année : ouverte sur le mois en cours', iphone, async ({ p, assert, tab, nav, shot }) => {
  await p.clock.setFixedTime(new Date('2027-12-06T09:30:00')); await p.reload(); await tab('annee'); await shot('annee-decembre', false);
  const box = () => p.locator('.mini:has(.today)').evaluate(e => { const r = e.getBoundingClientRect(); return [r.top, r.bottom]; });
  const [a, z] = await box(); assert.ok(a >= 60 && z <= 664 - 50, `${a} – ${z}`);
  await p.evaluate(() => scrollTo(0, 0)); await nav(1); await p.click('[data-act=today]'); assert.ok((await box())[1] <= 664 - 50);
});

page('une heure n’est jamais coupée en fin de ligne', { width: 320, height: 568 }, async ({ p, assert }) => {
  const coupes = await p.evaluate(() => {
    const w = document.createTreeWalker(document.querySelector('#main'), NodeFilter.SHOW_TEXT), out = [];
    for (let n; (n = w.nextNode());) for (const m of n.data.matchAll(/\d+\sh(\s\d\d)?(\s–\u2060?\s\d+\sh(\s\d\d)?)?|\d+\smin\b/g)) {
      const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length);
      if (new Set([...r.getClientRects()].filter(x => x.width > 1).map(x => Math.round(x.top))).size > 1) out.push(m[0]);
    }
    return out;
  });
  assert.deepEqual(coupes, []);
});

page('tâche cochée : durée alignée et facile à toucher, pourcentage dans le cercle', iphone, async ({ p, assert, count, shot }) => {
  const marge = () => p.evaluate(() => { // espace entre le texte et le bord intérieur du cercle
    const r = document.createRange(); r.selectNodeContents(document.querySelector('.ring b'));
    const c = document.querySelector('.ring .bg'), w = c.getBoundingClientRect().width / 100 * (100 - 11);
    return (w - r.getBoundingClientRect().width) / 2;
  });
  await p.locator('.todo .check').first().click(); assert.ok(await marge() >= 6, 'marge ' + await marge());
  const mid = s => p.locator('.todo.is-done ' + s).first().evaluate(e => { const r = e.getBoundingClientRect(); return r.top + r.height / 2; });
  assert.ok(Math.abs(await mid('.sub span') - await mid('.sub .link')) <= 2); await shot('tache-cochee', false);
  const l = p.locator('.todo.is-done .sub .link'); await l.scrollIntoViewIfNeeded(); const r = await l.boundingBox();
  await p.mouse.click(r.x + r.width / 2, r.y + r.height + 8); assert.equal(await count('#ask[open]'), 1); await p.click('#ask button:has-text("Annuler")');
  while (await count('.todo:not(.is-done) .check')) await p.locator('.todo:not(.is-done) .check').first().click();
  assert.equal(await p.textContent('.ring b'), '100 %'); assert.ok(await marge() >= 4, 'marge à 100 % : ' + await marge());
});
