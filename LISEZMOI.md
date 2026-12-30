# Mon planning

Ouvrir `index.html` dans un navigateur (double-clic). Aucune installation, fonctionne hors ligne.

- `js/core.js` : dates, récurrences, reports, bilans (sans interface)
- `js/planner.js` : organise la semaine autour des horaires fixes
- `js/calendar.js` : fichier de rappels pour l’agenda du téléphone (.ics)
- `js/seed.js` : planning de départ, lu seulement au premier lancement
- `js/app.js` et `css/style.css` : interface
- `sw.js` : ouverture immédiate et hors connexion
- `tests/` : `npm test` (logique) et `npm run test:navigateur` (parcours complets avec les moteurs de Chrome et de Safari,
  après `npm install` puis `npx playwright-core install chromium webkit`)

Avant chaque publication : `npm run version`, sinon les téléphones gardent l’ancienne version.

Les données sont enregistrées dans le navigateur, sur l'appareil utilisé. Pour les sauvegarder
ou changer d'appareil : bouton Réglages, puis Exporter / Importer.
