const test = require('node:test'), assert = require('node:assert/strict');
const { devices } = require('playwright-core');
const { server, launch } = require('./outils.js');

test('ouverture hors connexion, réseau lent et mise à jour', { timeout: 120000 }, async t => {
  const b = await launch(), s = await server();
  try {
    const ctx = await b.newContext(devices['Pixel 7']), p = await ctx.newPage(), errs = [];
    p.setDefaultTimeout(8000); p.on('pageerror', e => errs.push(e.message)); p.on('response', r => r.status() >= 400 && errs.push(r.status() + ' ' + r.url()));
    await p.goto(s.url); await p.evaluate(() => navigator.serviceWorker.ready); await p.reload();
    await p.check('.hello [value=f]'); await p.fill('.hello [name=name]', 'Léa'); await p.click('.hello button');
    const name = () => p.textContent('#brandName');

    s.delay = 6000; const t0 = Date.now(); await p.reload(); assert.equal(await name(), 'Léa'); const ms = Date.now() - t0;
    assert.ok(ms < 2000, ms + ' ms'); t.diagnostic(`serveur à 6 s par fichier : ouverture en ${ms} ms`); s.delay = 0;

    // nouvelle version : téléchargée en arrière-plan, visible à l'ouverture suivante, données intactes
    s.edit = (f, x) => f === 'sw.js' ? x.replace(/const VERSION = '/, "const VERSION = 'neuf") : f === 'index.html' ? x.replace('<body', '<body data-neuf') : x;
    await p.evaluate(async () => { const r = await navigator.serviceWorker.ready; const done = new Promise(z => navigator.serviceWorker.addEventListener('controllerchange', z, { once: true })); await r.update(); await done; });
    assert.equal(await p.locator('body[data-neuf]').count(), 0);
    await Promise.all([p.waitForNavigation(), p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))]);
    assert.equal(await p.locator('body[data-neuf]').count(), 1); assert.equal(await name(), 'Léa');
    assert.equal(await p.evaluate(async () => (await caches.keys()).length), 1); t.diagnostic('mise à jour reçue, ancienne copie effacée');

    await s.stop(); await p.reload(); assert.equal(await name(), 'Léa'); t.diagnostic('ouverture sans aucun réseau');
    await p.evaluate(() => { const x = localStorage.planning_v1; localStorage.clear(); localStorage.planning_abc_v1 = x; }); await p.reload(); assert.equal(await name(), 'Léa');
    assert.deepEqual(errs, []);
  } finally { await b.close(); await s.stop().catch(() => {}); }
});
