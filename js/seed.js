/* Contenu de départ. create : planning vide, au premier lancement ou après une remise à zéro.
   ancien : modèle rempli des premières versions, gardé pour relire leurs données et pour les tests ;
   il n'est jamais proposé à un nouvel utilisateur. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./core.js'));
  else root.Seed = factory(root.Core);
})(typeof self !== 'undefined' ? self : this, function (Core) {
  'use strict';

  // Quelques catégories générales, nécessaires pour ranger la première activité.
  const base = [
    { id: 'travail', name: 'Travail', icon: '💼', color: '#5B7083', goal: 0 },
    { id: 'etudes', name: 'Études', icon: '🎓', color: '#7A6FDB', goal: 0 },
    { id: 'projets', name: 'Projets', icon: '💡', color: '#D4528F', goal: 0 },
    { id: 'sport', name: 'Sport & santé', icon: '🌿', color: '#3C9D6B', goal: 0 },
    { id: 'alimentation', name: 'Alimentation', icon: '🥗', color: '#7FA63A', goal: 0 },
    { id: 'perso', name: 'Vie personnelle', icon: '🌸', color: '#C76BB0', goal: 0 },
    { id: 'libre', name: 'Temps libre', icon: '☁️', color: '#6FB7C4', goal: 0 }
  ];
  const create = today => ({ version: 3, name: '', sexe: '', theme: '', firstDate: today, fixedChecked: true, categories: Core.clone(base),
    activities: [], done: {}, postponed: [], dropped: [], reviews: {}, habits: [], logs: {}, meals: {}, expenses: {}, budget: 0, projects: [] });

  // Catégories de départ dont l'emoji ou la couleur suit le style choisi : [fille, garçon].
  // Une catégorie déjà personnalisée n'est jamais modifiée.
  const ACCORD = {
    perso: [{ icon: '🌸', color: '#C76BB0' }, { icon: '🏡', color: '#3E8E9C' }],
    projets: [{ icon: '💡', color: '#D4528F' }, { icon: '💡', color: '#E0772B' }]
  };
  function accorde(state) {
    for (const c of state.categories) {
      const l = ACCORD[c.id], g = state.sexe === 'm';
      if (l && l.some(x => x.icon === c.icon && x.color === c.color)) Object.assign(c, l[g ? 1 : 0]);
    }
  }

  // ---------- Ancien modèle ----------
  // goal = objectif hebdomadaire en minutes (0 = pas d'objectif chiffré)
  const categories = [
    { id: 'anglais', name: 'Anglais', icon: '💬', color: '#0FA3B1', goal: 180 },
    { id: 'chinois', name: 'Chinois', icon: '🏮', color: '#E4577B', goal: 60 },
    { id: 'du', name: 'DU', icon: '🎓', color: '#7A6FDB', goal: 0 },
    { id: 'revisions', name: 'Révisions du DU', icon: '📖', color: '#B07CE0', goal: 180 },
    { id: 'migrations', name: 'Formation migrations', icon: '🌍', color: '#2F80C9', goal: 150, askDetail: true },
    { id: 'travail', name: 'Travail', icon: '💼', color: '#5B7083', goal: 0 },
    { id: 'coursup', name: 'Cours supplémentaires', icon: '✏️', color: '#D98A1F', goal: 0 },
    { id: 'certif', name: 'Certifications', icon: '🏅', color: '#B8860B', goal: 0 },
    { id: 'business', name: 'Mon business', icon: '💡', color: '#D4528F', goal: 90 },
    { id: 'contenu', name: 'Création de contenu', icon: '🎬', color: '#F0719A', goal: 90 },
    { id: 'sport', name: 'Sport & santé', icon: '🌿', color: '#3C9D6B', goal: 90 },
    { id: 'alimentation', name: 'Alimentation', icon: '🥗', color: '#7FA63A', goal: 0 },
    { id: 'perso', name: 'Vie personnelle', icon: '🌸', color: '#C76BB0', goal: 0 },
    { id: 'libre', name: 'Temps libre', icon: '☁️', color: '#6FB7C4', goal: 0 }
  ];

  const F = 'fixe', I = 'important', O = 'facultatif';
  // [titre, catégorie, priorité, jours, début, fin, options]
  const week = [
    ['Petit-déjeuner', 'alimentation', I, [1, 2, 3, 4, 5, 6, 7], '08:00', '08:30', { track: false }],
    ['Déjeuner', 'alimentation', I, [1, 2, 3, 4, 5, 6, 7], '12:30', '13:30', { track: false }],
    ['Dîner', 'alimentation', I, [1, 2, 3, 4, 5, 6, 7], '19:30', '20:15', { track: false }],

    ['Cours du DU', 'du', F, [1, 2], '09:00', '12:30', { check: true }],
    ['Travail (matin)', 'travail', F, [3, 5], '09:00', '12:30', { check: true }],
    ['Travail (après-midi)', 'travail', F, [3, 5], '13:30', '17:00', { check: true }],
    ['Examen d’anglais en présentiel', 'anglais', F, [4], '10:00', '11:00', { goal: false, milestone: true, check: true }],

    // 3 h d'anglais sur ordinateur, toutes placées avant le jeudi
    ['Anglais sur ordinateur', 'anglais', I, [1, 2], '14:00', '15:15'],
    ['Anglais sur ordinateur (dernière révision)', 'anglais', I, [3], '18:00', '18:30'],
    ['Anglais plaisir : podcast ou série', 'anglais', O, [5], '17:30', '18:00', { goal: false }],
    ['Anglais plaisir : podcast ou série', 'anglais', O, [6, 7], '18:45', '19:15', { goal: false }],

    ['Révisions du DU', 'revisions', I, [1, 4], '16:00', '17:00'],
    ['Révisions du DU', 'revisions', I, [7], '11:15', '12:15'],
    ['Devoirs du DU', 'du', I, [2], '16:00', '17:00'],
    ['Formation migrations', 'migrations', I, [4], '14:00', '15:30'],
    ['Formation migrations', 'migrations', I, [6], '10:00', '11:00'],
    ['Chinois', 'chinois', I, [2], '18:00', '18:30'],
    ['Chinois', 'chinois', I, [7], '10:30', '11:00'],
    ['Certification : avancer d’un module', 'certif', O, [4], '11:30', '12:15'],
    ['Développer mon business', 'business', I, [6], '14:00', '15:30'],
    ['Cours supplémentaire', 'coursup', O, [6], '16:15', '17:15'],
    ['Création de contenu', 'contenu', I, [7], '14:30', '16:00'],
    ['Sport ou marche active', 'sport', I, [1], '18:00', '18:45'],
    ['Sport ou marche active', 'sport', I, [5], '18:15', '19:00'],
    ['Bilan de la semaine et épargne', 'perso', I, [7], '17:30', '18:00'],
    ['Temps libre', 'libre', O, [3, 4, 5, 6], '20:30', '22:00', { track: false }]
  ];

  function ancien(today) {
    const state = {
      version: 3,
      name: '', sexe: '', theme: '', // demandés au premier lancement
      firstDate: today,
      fixedChecked: false,
      categories: Core.clone(categories),
      activities: [], done: {}, postponed: [], dropped: [], reviews: {},
      habits: [
        { id: 'pas', name: 'Pas', icon: '👟', unit: 'pas', target: 5000, step: 1000 },
        { id: 'eau', name: 'Eau', icon: '💧', unit: 'L', target: 1.5, step: 0.25 },
        { id: 'kcal', name: 'Calories', icon: '🍓', unit: 'kcal', target: 1500, max: true, source: 'meals' },
        { id: 'ang30', name: 'Anglais', icon: '💬', unit: 'min', target: 30, source: 'cat:anglais' }
      ],
      logs: {}, meals: {}, expenses: {}, budget: 0,
      projects: [
        { id: 'p-business', name: 'Développement de mon business', cat: 'business', current: 0, target: 100, unit: '%', step: 5, bySteps: true, steps: [] },
        { id: 'p-epargne', name: 'Mon épargne', cat: 'perso', current: 0, target: 0, unit: '€', step: 10 },
        { id: 'p-certif', name: 'Certifications obtenues', cat: 'certif', current: 0, target: 1, unit: 'certification(s)', step: 1 }
      ]
    };
    for (const [title, cat, priority, days, start, end, opt = {}] of week) {
      const a = Core.addActivity(state, Object.assign({ title, cat, priority, date: today, start,
        dur: Core.toMin(end) - Core.toMin(start), recur: { freq: 'weekly', days, every: 1, until: null } }, opt));
      a.auto = !opt.check; // séance proposée par l'application : peut être réorganisée
      if (opt.check) a.toCheck = true; // horaires supposés, à vérifier au premier lancement
    }
    return state;
  }
  return { create, ancien, accorde };
});
