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

page('accueil : le sexe, puis le prénom, qui s’affiche en haut', { width: 320, height: 568 }, async ({ p, assert, st, shot, count, tab }) => {
  await p.evaluate(() => localStorage.clear()); await p.reload();
  assert.equal(await count('#main input'), 3); assert.equal(await p.isVisible('.top'), false); await shot('accueil', false);
  assert.ok(await p.locator('.hello').evaluate(e => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }), 'tout tient à l’écran');
  assert.equal(await p.isVisible('.hello [name=name]'), false, 'le prénom vient après'); assert.equal(await p.isVisible('.hello button'), false);
  await p.check('.hello [value=f]'); assert.ok(await p.isVisible('.hello [name=name]') && await p.isVisible('.hello button'));
  await p.fill('.hello [name=name]', '   '); await p.click('.hello button'); assert.equal((await st()).name, ''); assert.equal(await count('.hello'), 1);
  await p.fill('.hello [name=name]', '  Marie-Antoinette '); await p.click('.hello button');
  assert.equal(await p.textContent('#brandName'), 'Marie-Antoinette'); assert.equal(await count('.hello'), 0); assert.ok(await p.isVisible('.top'));
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('.brand').getBoundingClientRect().right <= document.querySelector('.top-actions').getBoundingClientRect().left), 'le prénom ne passe pas sous les boutons'); await shot('accueil-apres', false);
  await p.reload(); assert.equal(await count('.hello'), 0); assert.equal(await p.textContent('#brandName'), 'Marie-Antoinette');
});

page('nouvel utilisateur : l’application démarre vide', { width: 320, height: 568 }, async ({ p, assert, st, shot, count, tab }) => {
  await p.evaluate(() => localStorage.clear()); await p.reload(); await p.check('.hello [value=f]'); await p.fill('.hello [name=name]', 'Zoé'); await p.click('.hello button');
  const s = await st(); for (const k of ['activities', 'habits', 'projects']) assert.deepEqual(s[k], [], k); assert.ok(s.categories.every(c => !c.goal));
  for (const v of VUES) {
    await tab(v); await shot('vide-' + v); assert.equal(await count('.blk, .wrow, .todo, .habit'), 0, v); assert.equal(await count('[data-act=fixedDlg]'), 0, v);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), v + ' déborde');
    assert.doesNotMatch(await p.textContent('#main'), /[Aa]nglais|[Cc]hinois|\bDU\b|migrations|NaN|undefined/, v);
  }
  await tab('semaine'); if (await count('[data-act=weekTab][data-arg=bilan]')) { await p.click('[data-act=weekTab][data-arg=bilan]'); await shot('vide-bilan'); await p.click('[data-act=weekTab][data-arg=planning]'); }
  await tab('jour'); await p.fill('.meal-form [name=text]', 'Riz'); await p.fill('.meal-form [name=kcal]', '450'); await p.click('.meal-form button'); assert.match(await p.textContent('#main'), /Total du jour : 450 kcal/);
  await p.click('.notice [data-act=new]'); await p.fill('dialog [name=title]', 'Dentiste'); await p.click('dialog form button.btn:not([type=button])');
  assert.equal(await count('.todo:has-text("Dentiste")'), 1); assert.equal(await count('.notice'), 0); assert.equal((await st()).activities.length, 1);
  await p.reload(); assert.equal((await st()).activities.length, 1);
});

page('garçon : le style change dès le choix, reste au rechargement et se règle', { width: 320, height: 568 }, async ({ p, assert, st, shot, count, tab }) => {
  const style = () => p.evaluate(() => [document.documentElement.dataset.style || '', getComputedStyle(document.querySelector('.top')).backgroundColor, document.querySelector('meta[name=theme-color]').content]);
  const fille = ['', 'rgb(69, 199, 207)', '#45C7CF'], garcon = ['garcon', 'rgb(12, 16, 22)', '#0C1016'];
  await p.evaluate(() => localStorage.clear()); await p.reload(); assert.deepEqual(await style(), ['neutre', 'rgb(233, 233, 235)', '#E9E9EB']); await shot('neutre-accueil', false);
  await p.check('.hello [value=f]'); assert.deepEqual(await style(), fille); await shot('fille-accueil', false);
  await p.fill('.hello [name=name]', 'Marc-Antoine'); await p.check('.hello [value=m]'); // changer d'avis garde le prénom
  assert.deepEqual(await style(), garcon); await shot('garcon-accueil', false);
  assert.ok(await p.locator('.hello').evaluate(e => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }), 'tout tient à l’écran');
  assert.equal(await p.inputValue('.hello [name=name]'), 'Marc-Antoine'); await p.click('.hello button'); assert.deepEqual(await style(), garcon);
  const perso = async () => (await st()).categories.find(c => c.id === 'perso').icon; assert.equal(await perso(), '🏡');
  await p.reload(); assert.deepEqual(await style(), garcon); assert.equal((await st()).sexe, 'm');
  // semaine remplie : rien ne déborde dans aucune vue
  await p.evaluate(() => { const x = Seed.ancien('2027-01-04'); x.name = 'Marc-Antoine'; x.sexe = 'm'; Seed.accorde(x); localStorage.planning_v1 = JSON.stringify(x); }); await p.reload();
  for (const v of VUES) { await tab(v); await shot('garcon-' + v); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), v + ' déborde'); assert.ok(await p.evaluate(() => [...document.querySelectorAll('#tabs button')].every(b => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && b.scrollWidth <= b.clientWidth + 1; })), 'menu du bas coupé'); }
  await p.click('[data-act=settings]'); assert.ok(await p.isChecked('dialog [value=m]')); await p.check('dialog [value=f]'); await p.click('dialog form button.btn');
  assert.deepEqual(await style(), fille); assert.equal(await perso(), '🌸');
});

page('clair ou sombre : bouton toujours visible, choix gardé, contrastes lisibles', { width: 320, height: 568 }, async ({ p, assert, st, shot, tab }) => {
  // rapport de contraste réel entre un texte et le premier fond uni derrière lui
  const faibles = () => p.evaluate(() => {
    const cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const rgba = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data]; };
    const lum = c => { const [r, g, b] = c.map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
    const fond = e => { for (; e; e = e.parentElement) for (const q of ['::before', null]) { const b = getComputedStyle(e, q); if (q && (b.content === 'none' || !e.matches('.btn'))) continue; const c = rgba(b.backgroundColor); if (c[3] > 250) return c; if (b.backgroundImage !== 'none') return null; } return [255, 255, 255, 255]; };
    return [...document.querySelectorAll('dialog[open]').length ? document.querySelectorAll('dialog[open] *') : document.querySelectorAll('#main *, .top *')].filter(e => e.checkVisibility() && [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()) && !e.closest('.ico, .is-done, .out, .cell .blk, :disabled')).map(e => {
      const f = fond(e); if (!f) return 0; const a = lum(rgba(getComputedStyle(e).color).slice(0, 3)), b = lum(f.slice(0, 3)), k = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
      return k < 4 ? e.className + ' « ' + e.textContent.trim().slice(0, 25) + ' » ' + k.toFixed(1) : 0; }).filter(Boolean);
  });
  for (const [sexe, defaut, autre] of [['f', 'clair', 'sombre'], ['m', 'sombre', 'clair']]) {
    await p.evaluate(x => { const s = Seed.ancien('2027-01-04'); s.name = 'Marie-Antoinette'; s.sexe = x; Seed.accorde(s); localStorage.planning_v1 = JSON.stringify(s); }, sexe); await p.reload();
    const theme = () => p.evaluate(() => document.documentElement.dataset.theme); assert.equal(await theme(), defaut);
    await p.fill('.meal-form [name=text]', 'Riz'); await p.click('#theme'); assert.equal(await theme(), autre); assert.equal(await p.inputValue('.meal-form [name=text]'), 'Riz', 'saisie gardée');
    await p.reload(); assert.equal(await theme(), autre); assert.equal((await st()).theme, autre);
    for (const th of [autre, defaut]) {
      for (const v of VUES) {
        await tab(v); await shot(`${sexe}-${th}-${v}`); assert.deepEqual(await faibles(), [], `${sexe} ${th} ${v}`);
        const r = await p.locator('#theme').boundingBox(); assert.ok(r.x >= 0 && r.x + r.width <= 320 && r.width >= 43.5 && r.height >= 43.5);
        assert.ok(await p.evaluate(() => document.querySelector('.brand').getBoundingClientRect().right <= document.querySelector('.top-actions').getBoundingClientRect().left + 1), 'prénom sous les boutons');
      }
      await tab('jour'); await p.click('.rapide .btn'); await p.click('[data-act=qDone] >> nth=0'); await p.click('[data-act=qPlus][data-arg="5"]'); await shot(`${sexe}-${th}-rapide`, false); assert.deepEqual(await faibles(), [], `${sexe} ${th} fiche rapide`); await p.click('.fin .btn');
      if (th === autre) await p.click('#theme');
    }
  }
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
