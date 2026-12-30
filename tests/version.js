// Écrit dans sw.js l'empreinte des fichiers publiés. À lancer avant chaque publication : npm run version
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), file = path.join(root, 'sw.js');
const read = () => fs.readFileSync(file, 'utf8');
const files = () => new Function(read().match(/const FILES = (\[[\s\S]*?\]);/)[0] + 'return FILES')().filter(f => f !== './');
function expected() {
  const h = require('crypto').createHash('sha256').update(read().replace(/const VERSION = '.*?'/, ''));
  for (const f of files()) h.update(f).update(fs.readFileSync(path.join(root, f)));
  return h.digest('hex').slice(0, 10);
}
const current = () => read().match(/const VERSION = '(.*?)'/)[1];
module.exports = { files, expected, current };
if (require.main === module) {
  fs.writeFileSync(file, read().replace(/const VERSION = '.*?'/, `const VERSION = '${expected()}'`));
  console.log('Version', current());
}
