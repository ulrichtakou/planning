const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const V = require('./version.js');

test('version publiée à jour (sinon : npm run version)', () => assert.equal(V.current(), V.expected()));
test('tous les fichiers de la page sont disponibles hors connexion', () => {
  const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  const used = [...html.matchAll(/(?:src|href)="((?!data:|http)[^"]+)"/g)].map(m => m[1]);
  assert.ok(used.length > 5);
  for (const f of used) assert.ok(V.files().includes(f), f);
});
