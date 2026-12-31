const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), http = require('http');
const { chromium, webkit } = require('playwright-core');
const root = path.join(__dirname, '../..'), captures = path.join(__dirname, 'captures');

// Chromium de Playwright ; NAVIGATEUR=/chemin/vers/chromium pour en utiliser un autre.
const launch = () => chromium.launch({ timeout: 15000, executablePath: process.env.NAVIGATEUR || undefined });

// Ouvre l'application un lundi matin et vérifie qu'aucune erreur n'apparaît.
// Chaque parcours est joué avec le moteur de Chrome, puis avec celui de Safari (iPhone).
function page(name, viewport, fn, moteurs = ['chrome', 'safari']) {
  for (const m of moteurs) un(name, viewport, fn, m);
}
function un(name, viewport, fn, moteur) {
  const captures = path.join(__dirname, 'captures', moteur);
  fs.mkdirSync(captures, { recursive: true });
  test(`${name} (${moteur})`, { timeout: 120000 }, async t => {
    const b = moteur === 'safari' ? await webkit.launch({ timeout: 15000 }) : await launch(), s = await server();
    try {
      const p = await (await b.newContext({ viewport, locale: 'fr-FR', serviceWorkers: 'block' })).newPage(), errs = [];
      p.setDefaultTimeout(4000);
      p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
      await p.clock.install({ time: new Date('2027-01-04T09:30:00') });
      await p.goto(s.url); await p.check('.hello [value=f]'); await p.fill('.hello [name=name]', 'Léa'); await p.click('.hello button'); // écran d'accueil
      // les parcours partent d'une semaine déjà remplie
      await p.evaluate(() => { const x = Seed.ancien('2027-01-04'); x.name = 'Léa'; localStorage.planning_v1 = JSON.stringify(x); }); await p.reload();
      const h = { p, assert, captures, moteur,
        st: () => p.evaluate(() => JSON.parse(localStorage.planning_v1)),
        shot: (n, full = true) => p.screenshot({ path: path.join(captures, n + '.png'), fullPage: full }),
        ok: m => t.diagnostic(m), tab: v => p.click(`#tabs [data-arg=${v}]`), count: q => p.locator(q).count(),
        ask: async x => { await p.click(`#ask button:has-text("${x}")`); await p.waitForSelector('#ask:not([open])', { state: 'attached' }); await new Promise(r => setTimeout(r, 80)); },
        nav: n => p.click(`[data-act=nav][data-arg="${n}"]`),
        drag: async (sel, to, off, snap) => {
          const L = p.locator(sel).first(); await L.scrollIntoViewIfNeeded();
          const a = await L.boundingBox(), c = await p.locator(to).boundingBox();
          await p.mouse.move(a.x + 20, a.y + 6); await p.mouse.down(); await p.mouse.move(a.x + 35, a.y + 20, { steps: 3 });
          await p.mouse.move(c.x + c.width / 2, c.y + off + 6, { steps: 8 }); if (snap) await h.shot(snap, false); await p.mouse.up();
        } };
      await fn(h).catch(async e => { await h.shot('echec', false).catch(() => {}); throw e; });
      assert.deepEqual(errs, []);
    } finally { await b.close(); await s.stop(); }
  });
}

// Petit serveur dont on règle la lenteur et le contenu.
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.woff2': 'font/woff2' };
async function server() {
  const o = { delay: 0, edit: (f, body) => body };
  const s = http.createServer(async (q, r) => {
    const f = decodeURIComponent(new URL(q.url, 'http://x').pathname).slice(1) || 'index.html', full = path.join(root, f);
    if (o.delay) await new Promise(z => setTimeout(z, o.delay));
    if (!full.startsWith(root + path.sep) || !fs.existsSync(full)) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
    r.end(TYPES[path.extname(f)] && !/png|woff2/.test(f) ? o.edit(f, fs.readFileSync(full, 'utf8')) : fs.readFileSync(full));
  });
  await new Promise(z => s.listen(0, '127.0.0.1', z));
  return Object.assign(o, { url: `http://127.0.0.1:${s.address().port}/`, stop: () => new Promise(z => { s.close(z); s.closeAllConnections(); }) });
}
module.exports = { page, server, launch, captures, root };
