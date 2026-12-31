/* Interface. Toutes les vues lisent le même `state` et passent par commit() pour le modifier. */
(function () {
  'use strict';
  const C = window.Core, P = window.Planner, Cal = window.Calendar;
  const KEY = 'planning_v1';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const DAYS = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];
  const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  const PRIO = {
    fixe: { name: 'Obligation fixe', group: 'Indispensable', hint: 'à ne pas manquer' },
    important: { name: 'Important', group: 'Important', hint: 'à faire aujourd’hui si possible' },
    facultatif: { name: 'Facultatif', group: 'Facultatif', hint: 'peut être reporté' }
  };
  const VIEWS = { jour: 'Journée', semaine: 'Semaine', mois: 'Mois', annee: 'Année', objectifs: 'Objectifs' };
  const nf = n => (Math.round(n * 100) / 100).toLocaleString('fr-FR');
  const dfmt = (d, o) => new Date(d + 'T12:00:00Z').toLocaleDateString('fr-FR', Object.assign({ timeZone: 'UTC' }, o));
  const long = d => dfmt(d, { weekday: 'long', day: 'numeric', month: 'long' });
  const short = d => dfmt(d, { weekday: 'short', day: 'numeric', month: 'short' });
  const hm = t => t ? t.replace(/^0/, '').replace(':', '\u00a0h\u00a0').replace('h\u00a000', 'h') : '';
  const endOf = o => C.toHM(Math.min(C.toMin(o.start) + o.dur, 1439));
  // \u2060 empêche aussi la coupure juste après le tiret
  const times = o => o.start ? `${hm(o.start)}\u00a0–\u2060\u00a0${hm(endOf(o))}` : `sans horaire, ${C.fmtDur(o.dur)}`;

  // ---------- Sauvegarde ----------
  let today = C.localDate();
  let state = load();
  const ui = { view: 'jour', date: today, weekTab: 'planning' };
  let undoData = null;

  function valid(s) { return s && Array.isArray(s.activities) && Array.isArray(s.categories) && s.done && s.reviews && C.isDate(s.firstDate); }
  function load() {
    let raw = null;
    try {
      raw = localStorage.getItem(KEY);
      if (!raw) { // reprise des données enregistrées par une version antérieure
        const old = Object.keys(localStorage).find(k => /^planning_[a-z]+_v1$/.test(k));
        if (old) raw = localStorage.getItem(old);
      }
      if (raw) { const s = JSON.parse(raw); if (valid(s)) return normalise(s); }
    } catch (e) { console.error(e); }
    if (raw) { // données illisibles : on les met de côté au lieu de les écraser
      try { localStorage.setItem(KEY + '_illisible_' + Date.now(), raw); } catch (e) { /* rien */ }
    }
    return Seed.create(today);
  }
  function normalise(s) {
    const base = Seed.ancien(today);
    if (typeof s.name !== 'string') s.name = '';
    if (s.sexe !== 'm' && s.sexe !== 'f') s.sexe = '';
    if (s.theme !== 'sombre' && s.theme !== 'clair') s.theme = '';
    for (const k of ['postponed', 'dropped', 'habits', 'projects']) if (!Array.isArray(s[k])) s[k] = k === 'habits' || k === 'projects' ? base[k] : [];
    s.budget = Math.max(0, +s.budget || 0);
    for (const k of ['logs', 'meals', 'expenses']) if (!s[k] || typeof s[k] !== 'object') s[k] = {};
    for (const a of s.activities) if (!a.overrides) a.overrides = {};
    if (!(s.version >= 2)) { // repère les séances proposées par l'application et jamais modifiées
      const id = a => [a.title, a.cat, a.start, a.dur, [...a.recur.days].sort()].join('|');
      const auto = new Set(base.activities.filter(a => a.auto).map(id));
      for (const a of s.activities) a.auto = !!a.recur && a.recur.freq === 'weekly' && auto.has(id(a));
      s.version = 2;
    }
    if (s.version < 3) { // le business se suit par étapes, sauf si un pourcentage a déjà été saisi
      const p = s.projects.find(x => x.id === 'p-business');
      if (p && p.unit === '%' && !p.current) Object.assign(p, { bySteps: true, steps: p.steps || [] });
      s.version = 3;
    }
    return s;
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); $('#alert').textContent = ''; }
    catch (e) { $('#alert').textContent = 'La sauvegarde n’a pas fonctionné dans ce navigateur. Exporte tes données depuis les réglages pour ne rien perdre.'; }
  }
  /* dates : jours concernés, pour recalculer les bilans déjà archivés. msg : affiche « Annuler ». */
  function commit(fn, dates, msg) {
    const before = JSON.stringify(state);
    fn(state);
    C.refreshReviews(state, dates || [], today);
    save(); render();
    if (msg) { undoData = before; toast(msg, true); }
    else { undoData = null; $('#toast').innerHTML = ''; }
  }
  const since = d => d < today ? C.range(d, today) : [d];

  let toastTimer;
  function toast(msg, undo) {
    $('#toast').innerHTML = `<div>${esc(msg)}${undo ? '<button data-act="undo">Annuler</button>' : ''}</div>`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $('#toast').innerHTML = ''; }, 7000);
  }

  // ---------- Aides d'affichage ----------
  const catMap = () => Object.fromEntries(state.categories.map(c => [c.id, c]));
  const cat = id => state.categories.find(c => c.id === id) || { id, name: 'Sans catégorie', icon: '•', color: '#5B7083', goal: 0 };
  const color = c => /^#[0-9a-f]{6}$/i.test(c) ? c : '#5B7083';
  const occs = (a, b) => C.occurrences(state, a, b || a);
  // Emoji dans sa pastille, teintée par la couleur de l'activité. Le nom est toujours écrit à côté : rien à lire à voix haute.
  const ico = (icon, col, size = '') => icon ? `<span class="ico ${size}" style="--c:${color(col)}" aria-hidden="true">${esc(icon)}</span>` : '';
  const icoCat = (c, size) => ico(c.icon, c.color, size);
  const icoHabit = (h, size) => ico(h.icon, /^cat:/.test(h.source || '') ? cat(h.source.slice(4)).color : '#1FB5BF', size);
  const STAR = '<span class="sg sg-star" aria-hidden="true">★</span>', OK = '<span class="sg sg-ok" aria-hidden="true">✓</span>';
  const meter = pct => `<div class="meter" aria-hidden="true"><i style="width:${Math.max(0, Math.min(100, pct))}%"></i></div>`;
  const cls = o => `p-${o.priority}${o.track ? '' : ' untracked'}${o.done ? ' is-done' : ''}`;
  const legend = () => `<div class="legend"><span><i class="l-fixe"></i>Obligation fixe</span><span><i class="l-important"></i>Important</span><span><i class="l-facultatif"></i>Facultatif</span><span>${OK}Séance validée</span></div>`;
  const askDetail = o => cat(o.cat).askDetail && !o.detail && o.track;

  function block(o, style, opts = {}) {
    const c = cat(o.cat);
    const label = `${o.title}, ${c.name}, ${times(o)}${o.done ? ', validée' : ''}`;
    return `<button class="blk ${cls(o)} ${opts.cls || ''}" style="--c:${color(c.color)};${style || ''}" data-act="open" data-key="${esc(o.key)}" data-drag="${esc(o.key)}" aria-label="${esc(label)}" title="${esc(label)}">` +
      (opts.duo ? icoCat(c) : '') + `<span class="t">${o.done ? OK : ''}${o.milestone ? STAR : ''}${opts.duo ? '' : icoCat(c, 'in')}${esc(o.title)}</span>` +
      (opts.time ? `<time>${times(o)}</time>` : '') +
      (o.start && opts.resize ? '<span class="rs" data-resize></span>' : '') + '</button>';
  }

  function bounds(list) {
    let a = 7, b = 22;
    for (const o of list) if (o.start) {
      a = Math.min(a, Math.floor(C.toMin(o.start) / 60));
      b = Math.max(b, Math.ceil((C.toMin(o.start) + o.dur) / 60));
    }
    return [a, Math.min(24, b)];
  }
  // Activités qui se chevauchent : affichées côte à côte.
  function layout(list) {
    const items = list.filter(o => o.start).map(o => ({ o, a: C.toMin(o.start), b: C.toMin(o.start) + Math.max(o.dur, 15) }));
    let group = [], end = -1;
    const flush = () => { const n = Math.max(0, ...group.map(x => x.col + 1)); group.forEach(x => { x.n = n; }); group = []; };
    for (const it of items) {
      if (it.a >= end) { flush(); end = -1; }
      const used = group.filter(x => x.b > it.a).map(x => x.col);
      it.col = 0; while (used.includes(it.col)) it.col++;
      group.push(it); end = Math.max(end, it.b);
    }
    flush();
    return items;
  }
  function column(date, list, h0, h1, ppm, compact) {
    const now = new Date(), nm = now.getHours() * 60 + now.getMinutes();
    const duo = (h, n, c) => !!c.icon && h >= 38 && n <= (compact ? 1 : 2); // assez de place pour une grande pastille
    return `<div class="col" data-drop="${date}" data-h0="${h0}" data-ppm="${ppm}" style="height:${(h1 - h0) * 60 * ppm}px;--hour:${60 * ppm}px">` +
      layout(list).map(({ o, a, n, col }) => {
        const h = Math.max(o.dur * ppm - 2, 18), c = cat(o.cat);
        return block(o, `top:${(a - h0 * 60) * ppm + 1}px;height:${h}px;left:calc(${col / n * 100}% + 2px);width:calc(${100 / n}% - 4px)`,
          { time: !compact || h >= 38, cls: (h < 38 ? 'inl one' : h < 56 ? 'one' : '') + (duo(h, n, c) ? ' duo' : ''), duo: duo(h, n, c), resize: true });
      }).join('') +
      (date === today && nm >= h0 * 60 && nm <= h1 * 60 ? `<div class="now" style="top:${(nm - h0 * 60) * ppm}px"></div>` : '') + '</div>';
  }
  const hoursCol = (h0, h1, ppm) => `<div class="tl-hours">${Array.from({ length: h1 - h0 }, (_, i) => i ? `<span style="top:${i * 60 * ppm}px">${h0 + i} h</span>` : '').join('')}</div>`;

  const navBar = (title, extra = '') => `<div class="bar"><h1>${esc(title)}</h1>${extra}<div class="nav">
    <button class="icon-btn" data-act="nav" data-arg="-1" aria-label="Précédent">‹</button>
    <button class="btn btn-line btn-sm" data-act="today">Aujourd’hui</button>
    <button class="icon-btn" data-act="nav" data-arg="1" aria-label="Suivant">›</button></div></div>`;

  // ---------- Vue Journée ----------
  function viewDay() {
    const d = ui.date, all = occs(d), tasks = all.filter(o => o.track);
    const done = tasks.filter(o => o.done), left = tasks.filter(o => !o.done);
    const pct = tasks.length ? Math.round(done.length / tasks.length * 100) : 0;
    const leftMin = left.reduce((n, o) => n + o.dur, 0);
    const [h0, h1] = bounds(all), ppm = 1;
    const untimed = all.filter(o => !o.start);
    const R = 50, L = 2 * Math.PI * R;
    const hello = d === today ? `${new Date().getHours() >= 18 ? 'Bonsoir' : 'Bonjour'}${state.name ? ' ' + state.name : ''}, on est ${long(d)}` : long(d);

    return navBar(hello) + (d === today ? backupNotice() + calendarNotice() + leftovers() : '') +
    `<section class="hero" aria-label="Progression du jour">
      ${state.sexe === 'm' ? `<div class="score" role="img" aria-label="${done.length} sur ${tasks.length}"><b>${done.length}</b><span>${tasks.length}</span></div>` : `<div class="ring" role="img" aria-label="${pct} % des tâches terminées"><svg viewBox="0 0 116 116"><circle class="bg" cx="58" cy="58" r="${R}"/>${pct ? `<circle class="fg" cx="58" cy="58" r="${R}" stroke-dasharray="${L}" stroke-dashoffset="${L * (1 - pct / 100)}"/>` : ''}</svg><b>${pct} %</b></div>`}
      <div>${tasks.length ? `<strong>${done.length} tâche${done.length > 1 ? 's' : ''} terminée${done.length > 1 ? 's' : ''} sur ${tasks.length}</strong><p>${left.length ? `Il te reste ${left.length} tâche${left.length > 1 ? 's' : ''}, environ ${C.fmtDur(leftMin)}.` : 'Tout est fait. Profite du reste de ta journée !'}</p>` : '<strong>Aucune tâche prévue</strong><p>Une journée libre, ou une tâche à ajouter.</p>'}${state.sexe === 'm' && tasks.length ? `<div class="segs" aria-hidden="true">${tasks.map((o, i) => `<i class="${i < done.length ? 'on' : ''}"></i>`).join('')}</div>` : ''}</div>
      ${nextCard(d, all)}
    </section>${d <= today ? quickCard(d) : ''}${d === today ? emptyNotice() + fixedNotice() : ''}
    <div class="day-grid">
      <section class="card"><div class="card-head"><h2>Mon planning horaire</h2><button class="btn btn-soft btn-sm" data-act="new" data-date="${d}">+ Ajouter</button></div>
        <div class="untimed" data-drop="${d}" data-untimed style="${untimed.length ? 'margin-bottom:10px' : 'min-height:12px'}">${untimed.map(o => block(o, '')).join('')}</div>
        <div class="tl">${hoursCol(h0, h1, ppm)}${column(d, all, h0, h1, ppm)}</div>${legend()}
        <p class="muted" style="margin-top:8px">Glisse une activité pour changer son heure, tire son bord bas pour changer sa durée.</p>
        <button class="link" style="margin-top:10px" data-act="calDlg">Recevoir des rappels sur mon téléphone</button></section>
      <div class="stack todo-side">
        <section class="card"><h2>Mes objectifs du jour</h2>${todoList(tasks)}</section>
        <section class="card"><h2>Mes suivis</h2>${state.habits.length ? `<div class="habits">${state.habits.map(h => habitCard(h, d)).join('')}</div>` : '<p class="muted" style="margin-bottom:12px">Suis ce que tu veux chaque jour : pas, eau, lecture…</p><button class="btn btn-soft btn-sm" data-act="habitEdit">+ Ajouter un suivi</button>'}</section>
        ${mealsCard(d)}${d <= today ? moneyCard(d) : ''}
      </div>
    </div>`;
  }
  function nextCard(d, all) {
    if (d !== today) return '';
    const n = new Date(), m = n.getHours() * 60 + n.getMinutes();
    const timed = all.filter(o => o.start && !o.done);
    const cur = timed.find(o => C.toMin(o.start) <= m && C.toMin(o.start) + o.dur > m);
    const nxt = timed.find(o => C.toMin(o.start) > m);
    const show = cur || nxt;
    if (!show) return `<div class="next"><span class="muted">Ensuite</span><strong>${all.length ? 'Plus rien au programme' : 'Rien de prévu'}</strong></div>`;
    return `<div class="next"><span class="muted">${cur ? `Maintenant, jusqu’à ${hm(endOf(cur))}` : `Ensuite, à ${hm(nxt.start)}`}</span><strong class="with-ico">${icoCat(cat(show.cat), 'lg')}<span>${esc(show.title)}</span></strong>${cur && nxt ? `<span class="muted">Puis ${esc(nxt.title)} à ${hm(nxt.start)}</span>` : ''}</div>`;
  }
  function todoList(tasks) {
    if (!tasks.length) return '<p class="empty">Rien à cocher ce jour-là.</p>';
    return Object.keys(PRIO).map(p => {
      const l = tasks.filter(o => o.priority === p);
      if (!l.length) return '';
      l.sort((a, b) => !!a.done - !!b.done);
      return `<div class="group"><h3>${PRIO[p].group} <span>${PRIO[p].hint}</span></h3>${l.map(todo).join('')}</div>`;
    }).join('');
  }
  function todo(o) {
    const k = esc(o.key), c = cat(o.cat);
    return `<div class="todo ${o.done ? 'is-done' : ''}"><input type="checkbox" class="check" data-act="toggle" data-key="${k}" ${o.done ? 'checked' : ''} aria-label="Terminée : ${esc(o.title)}">${icoCat(c) || '<span></span>'}
      <div><button class="t" data-act="open" data-key="${k}">${esc(o.title)}</button>
      <div class="sub"><span>${times(o)}</span><span>${esc(c.name)}</span>${o.detail ? `<span>${esc(o.detail)}</span>` : ''}
      ${o.done ? `<button class="link" data-act="minutes" data-key="${k}">fait en ${C.fmtDur(o.done.minutes)}</button>` : askDetail(o) ? `<button class="tag" data-act="open" data-key="${k}" data-arg="detail">contenu à préciser</button>` : ''}</div></div>
      ${o.done ? '<span></span>' : `<button class="btn btn-line btn-sm" data-act="postpone" data-key="${k}" aria-label="Reporter ${esc(o.title)}">Reporter</button>`}</div>`;
  }
  // Tout premier écran : le sexe, qui choisit le style, puis le prénom. Rien d'autre n'est affiché tant que le prénom manque.
  const sexes = v => `<div class="pills">${[['f', 'Une fille'], ['m', 'Un garçon']].map(([k, t]) => `<label><input type="radio" name="sexe" value="${k}" required ${v === k ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div>`;
  function welcome() {
    return `<form class="hello" data-form="hello"><svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="12" width="48" height="44" rx="10"/><path d="M8 26h48M21 6v11M43 6v11M22 41l7 7 13-13"/></svg><h1>Bienvenue !</h1>
      <fieldset><legend>Tu es…</legend>${sexes(state.sexe)}</fieldset>
      <div class="suite" ${state.sexe ? '' : 'hidden'}><label class="field"><span>Comment t’appelles-tu ?</span><input name="name" required maxlength="30" placeholder="Ton prénom" autocomplete="given-name" autocapitalize="words" enterkeyhint="go"></label>
      <button class="btn">Commencer</button></div><p>Le style de l’application s’adapte à ton choix. Tes réponses restent sur cet appareil.</p></form>`;
  }
  // Planning créé avec l'ancien modèle : l'application peut réorganiser les séances qu'elle avait proposées.
  const guided = () => state.activities.some(a => a.auto || a.toCheck);
  function emptyNotice() {
    return state.activities.length ? '' : `<section class="notice"><h2>Ton planning est vide</h2><p>Ajoute un cours, un rendez-vous ou une tâche : il apparaîtra ici, au jour et à l’heure choisis.</p>
      <div class="actions" style="justify-content:flex-start;margin-top:12px"><button class="btn" data-act="new">Ajouter ma première activité</button></div></section>`;
  }
  function fixedNotice() {
    if (state.fixedChecked) return '';
    const l = state.activities.filter(a => a.toCheck && a.recur);
    if (!l.length) return '';
    return `<section class="notice"><h2>Entre tes vrais horaires</h2><p>Donne tes heures de cours, de travail et d’examen : ta semaine s’organisera autour. Pour l’instant, ces horaires sont provisoires :</p>
      <ul>${l.map(a => `<li><span class="grow"><b>${esc(a.title)}</b>, ${a.recur.freq === 'weekly' ? a.recur.days.map(x => DAYS[x - 1]).join(' ') : 'chaque mois'}, ${times(a)}</span></li>`).join('')}</ul>
      <div class="actions" style="justify-content:flex-start"><button class="btn" data-act="fixedDlg">Entrer mes horaires</button><button class="btn btn-line" data-act="fixedOk">Ils sont déjà bons</button></div></section>`;
  }
  function backupNotice() {
    const last = state.lastExport || state.firstDate;
    if (C.diffDays(last, today) < 7 || (state.backupSnooze && state.backupSnooze > today)) return '';
    return `<section class="notice"><h2>Garde une copie de ton planning</h2><p>${state.lastExport ? `Ta dernière copie date du ${long(state.lastExport)}.` : 'Tes données ne sont que sur cet appareil.'} Envoie-toi le fichier ou range-le dans tes documents : tu pourras tout retrouver en cas de problème.</p>
      <div class="actions" style="justify-content:flex-start;margin-top:12px"><button class="btn" data-act="export">Garder une copie</button><button class="btn btn-line" data-act="backupLater">Me le rappeler demain</button></div></section>`;
  }
  function calendarNotice() {
    const c = state.calendar;
    if (!c || C.diffDays(today, c.until) > 3) return '';
    return `<section class="notice slim"><p><b>${c.until < today ? 'Tes rappels se sont arrêtés' : 'Tes rappels s’arrêtent'} ${c.until === today ? 'aujourd’hui' : 'le ' + long(c.until)}.</b></p><div class="actions"><button class="btn btn-line btn-sm" data-act="calStop">Ne plus me le dire</button><button class="btn btn-sm" data-act="calDlg">Ajouter la suite</button></div></section>`;
  }
  function pending() {
    const from = [C.addDays(today, -7), state.firstDate].sort()[1];
    return from >= today ? [] : occs(from, C.addDays(today, -1)).filter(o => o.track && !o.done);
  }
  function leftovers() {
    const n = pending().length;
    return n ? `<section class="notice slim"><p><b>${n === 1 ? '1 tâche des jours passés n’est pas cochée' : n + ' tâches des jours passés ne sont pas cochées'}</b></p><button class="btn btn-sm" data-act="sort">Faire le tri</button></section>` : '';
  }
  function triage(o) {
    const k = esc(o.key);
    return `<li><span class="grow"><b>${esc(o.title)}</b> <span class="muted">${short(o.date)}, ${C.fmtDur(o.dur)}</span></span>
      <button class="btn btn-soft btn-sm" data-act="toggle" data-key="${k}">Je l’ai faite</button>
      <button class="btn btn-line btn-sm" data-act="postpone" data-key="${k}">Reporter</button>
      <button class="btn btn-danger btn-sm" data-act="drop" data-key="${k}">Supprimer</button></li>`;
  }

  function habitCard(h, d) {
    const v = C.habitValue(state, h, d), met = C.habitMet(h, v), id = esc(h.id);
    const text = h.max ? `${nf(v)} <small>${esc(h.unit)}</small>` : `${nf(v)} <small>/ ${nf(h.target)} ${esc(h.unit)}</small>`;
    return `<div class="habit"><div class="row"><b class="with-ico">${icoHabit(h)}<span>${esc(h.name)}</span></b>${h.source ? '' : `<span class="pm"><button data-act="habit" data-key="${id}" data-arg="-1" aria-label="Retirer ${nf(h.step)} ${esc(h.unit)}">−</button><button data-act="habit" data-key="${id}" data-arg="1" aria-label="Ajouter ${nf(h.step)} ${esc(h.unit)}">+</button></span>`}</div>
      ${h.source ? `<div class="val">${text}</div>` : `<button class="val" data-act="habitSet" data-key="${id}" title="Saisir la valeur">${text}</button>`}
      ${h.max ? `<span class="muted">repère : ${nf(h.target)} ${esc(h.unit)}</span><br>` : meter(h.target ? v / h.target * 100 : 0)}<span class="muted">${h.source === 'meals' ? 'calculé avec tes repas' : h.source ? 'calculé avec tes séances validées' : met ? `${OK}objectif atteint` : '&nbsp;'}</span></div>`;
  }
  function mealsCard(d) {
    const l = state.meals[d] || [];
    return `<section class="card"><h2>Mes repas</h2>${l.length ? `<ul class="meals">${l.map(m => `<li><span><b>${esc(m.slot)}</b> : ${esc(m.text)}</span><span class="muted num">${m.kcal ? nf(m.kcal) + ' kcal' : ''}</span><button class="icon-btn sm" data-act="mealDel" data-key="${esc(m.id)}" aria-label="Supprimer ${esc(m.text)}">×</button></li>`).join('')}</ul>${state.habits.some(h => h.source === 'meals') ? '' : `<p class="muted" style="margin-bottom:12px">Total du jour : ${nf(l.reduce((n, m) => n + (+m.kcal || 0), 0))} kcal</p>`}` : '<p class="muted" style="margin-bottom:12px">Note ce que tu manges, le total de calories se fait tout seul.</p>'}
      <form class="meal-form" data-form="meal"><select name="slot" aria-label="Repas">${['Petit-déj.', 'Déjeuner', 'Dîner', 'Collation'].map(s => `<option>${s}</option>`).join('')}</select><input name="text" required maxlength="120" placeholder="Qu’as-tu mangé ?" aria-label="Contenu du repas"><input name="kcal" type="number" min="0" max="9999" inputmode="numeric" placeholder="kcal" aria-label="Calories"><button class="btn btn-soft">Noter</button></form></section>`;
  }

  function moneyCard(d) {
    const l = state.expenses[d] || [];
    return `<section class="card"><h2>Mes dépenses</h2>${l.length ? `<ul class="meals">${l.map(x => spentRow(x, d)).join('')}</ul>` : '<p class="muted" style="margin-bottom:12px">Rien de noté ce jour-là.</p>'}${monthMoney(d)}
      <button class="btn btn-soft btn-sm" style="margin-top:12px" data-act="quick" data-arg="depenses">+ Noter une dépense</button></section>`;
  }

  // ---------- Remplissage rapide ----------
  // Toute la journée sur une fiche : un toucher enregistre, un curseur ajuste, le clavier reste facultatif.
  const TAILLES = ['léger', 'normal', 'copieux'];
  const REPAS = { 'Petit-déj.': [250, 400, 600], 'Déjeuner': [400, 650, 900], 'Collation': [100, 200, 350], 'Dîner': [400, 650, 900] }; // kcal, à ajuster au curseur
  const DEPENSES = [['courses', 'Courses', '🛒', '#3C9D6B'], ['resto', 'Resto', '🍔', '#D98324'], ['transport', 'Transport', '🚌', '#2F74C0'], ['loisirs', 'Loisirs', '🎬', '#8A5CC2'],
    ['achats', 'Achats', '🛍️', '#D9577E'], ['sante', 'Santé', '💊', '#C0392B'], ['maison', 'Maison', '🏠', '#5B7083'], ['autre', 'Autre', '💶', '#7FA63A']];
  const SUIVIS = [['Eau', '💧', 'L', 1.5, .25], ['Pas', '👟', 'pas', 5000, 500], ['Sommeil', '😴', 'h', 8, .5], ['Lecture', '📖', 'min', 20, 5], ['Sport', '💪', 'min', 30, 5]];
  const dep = id => DEPENSES.find(x => x[0] === id) || DEPENSES[7];
  const eur = n => (+n || 0).toLocaleString('fr-FR', { minimumFractionDigits: Number.isInteger(+n) ? 0 : 2, maximumFractionDigits: 2 }) + '\u00a0€';
  const cents = n => Math.round(Math.max(0, n) * 100) / 100;
  let fiche = { date: today, slot: '', amount: 0 };

  const spentRow = (x, d) => { const c = dep(x.cat); return `<li><span class="with-ico">${ico(c[2], c[3])}<span><b>${c[1]}</b></span></span><span class="num">${eur(x.amount)}</span><button class="icon-btn sm" data-act="spentDel" data-key="${esc(x.id)}" data-date="${d}" aria-label="Supprimer ${c[1]}, ${eur(x.amount)}">×</button></li>`; };
  function monthMoney(d) {
    const n = C.spent(state, C.monthStart(d), C.monthEnd(d)), b = state.budget, m = dfmt(d, { month: 'long' });
    return `<div class="mois"><p><b>${eur(n)}</b> <span class="muted">en ${m}${b ? `, sur ${eur(b)}` : ''}</span></p>${b ? meter(n / b * 100) + `<p class="muted">${n > b ? `Budget dépassé de ${eur(cents(n - b))}` : `Il reste ${eur(cents(b - n))}`}</p>` : ''}<button class="link" data-act="budget">${b ? 'Changer mon budget' : 'Fixer un budget du mois'}</button></div>`;
  }
  const manual = () => state.habits.filter(h => !h.source);
  // Le raccourci posé en haut de la journée : où j'en suis, et un accès direct à chaque partie.
  function quickCard(d) {
    const t = occs(d).filter(o => o.track), h = manual(), ok = h.filter(x => C.habitValue(state, x, d) > 0).length, r = (state.meals[d] || []).length;
    const b = (k, i, col, name, v) => `<button data-act="quick" data-arg="${k}">${ico(i, col)}<b>${name}</b><span>${v}</span></button>`;
    return `<section class="card rapide"><div class="card-head"><h2>Remplir ma journée</h2><button class="btn btn-sm" data-act="quick">Remplir</button></div>
      <div class="raccourcis">${b('taches', '✅', '#3C9D6B', 'Tâches', t.length ? `${t.filter(o => o.done).length} sur ${t.length}` : 'aucune')}${b('suivis', '💧', '#1FB5BF', 'Suivis', h.length ? `${ok} sur ${h.length}` : 'à choisir')}${b('repas', '🍽️', '#D98324', 'Repas', r ? `${r} noté${r > 1 ? 's' : ''}` : 'à noter')}${b('depenses', '💶', '#7FA63A', 'Dépenses', eur(C.spent(state, d)))}</div></section>`;
  }
  const slider = (q, key, v, max, step, label) => { max = Math.ceil(Math.max(max, v) / step) * step; return `<input type="range" class="curseur" data-q="${q}" data-key="${esc(key)}" min="0" max="${max}" step="${step}" value="${v}" style="--p:${v / max * 100}%" aria-label="${esc(label)}">`; };
  const chip = (act, attrs, html, on) => `<button type="button" class="chip" data-act="${act}" ${attrs} ${on == null ? '' : `aria-pressed="${on}"`}>${html}</button>`;
  function quickHtml() {
    const d = fiche.date, t = occs(d).filter(o => o.track), meals = state.meals[d] || [], out = state.expenses[d] || [];
    const jours = [...new Set([C.addDays(today, -1), today, d])].filter(x => x <= today).sort();
    const nom = x => x === today ? 'Aujourd’hui' : x === C.addDays(today, -1) ? 'Hier' : short(x);
    const libres = SUIVIS.filter(([n]) => !state.habits.some(h => h.name.toLowerCase() === n.toLowerCase()));
    const memes = C.frequent(Object.fromEntries(Object.entries(state.meals).map(([k, l]) => [k, l.filter(m => m.slot === fiche.slot && !m.rapide)])), m => m.text.toLowerCase(), 4);
    const achats = C.frequent(state.expenses, x => x.cat + x.amount, 4);
    const sec = (id, title, html) => `<section class="qs" id="q-${id}"><h3>${title}</h3>${html}</section>`;
    return `<div id="rapide" class="stack">${head('Remplir ma journée')}
      <div class="chips">${jours.map(x => chip('qDay', `data-arg="${x}"`, nom(x), x === d)).join('')}</div>
      ${sec('taches', 'Ce que j’ai fait', t.length ? `<div class="chips">${t.map(o => chip('qDone', `data-key="${esc(o.key)}"`, (o.done ? OK : icoCat(cat(o.cat), 'in')) + esc(o.title), !!o.done)).join('')}</div>` : '<p class="muted">Aucune tâche prévue ce jour-là.</p>')}
      ${sec('suivis', 'Mes suivis', manual().map(h => {
        const v = C.habitValue(state, h, d), st = h.step || 1, id = esc(h.id);
        const reperes = [...new Set([.25, .5, .75, 1].map(r => cents(Math.round(h.target * r / st) * st)))].filter(x => x > 0);
        return `<div class="qrow"><div class="qtop"><b class="with-ico">${icoHabit(h)}<span>${esc(h.name)}</span></b><button type="button" class="qv" data-act="qExact" data-key="${id}" aria-label="Saisir la valeur exacte : ${esc(h.name)}"><span data-v>${nf(v)}</span> ${esc(h.unit)}</button></div>
          ${slider('habit', h.id, v, h.target * 2 || st * 20, st, h.name)}<div class="chips">${reperes.map(x => chip('qLog', `data-key="${id}" data-arg="${x}"`, nf(x), v === x)).join('')}</div></div>`; }).join('') +
        (manual().length < 4 && libres.length ? `<p class="muted">${manual().length ? 'Suivre aussi :' : 'Que veux-tu suivre chaque jour ?'}</p><div class="chips">${libres.map(x => chip('qTrack', `data-arg="${x[0]}"`, ico(x[1], '#1FB5BF', 'in') + x[0])).join('')}</div>` : ''))}
      ${sec('repas', 'Mes repas', `<div class="chips">${Object.keys(REPAS).map(s => chip('qSlot', `data-arg="${s}"`, s, s === fiche.slot)).join('')}</div>
        <div class="trois">${TAILLES.map((n, i) => `<button type="button" class="tuile" data-act="qMeal" data-arg="${i}"><b>${n[0].toUpperCase() + n.slice(1)}</b><span>env. ${REPAS[fiche.slot][i]} kcal</span></button>`).join('')}</div>
        ${memes.length ? `<p class="muted">Comme d’habitude :</p><div class="chips">${memes.map(m => chip('qSame', `data-key="${esc(m.id)}"`, esc(m.text))).join('')}</div>` : ''}
        <form class="step-form" data-form="qMeal"><input name="text" maxlength="120" placeholder="Ou écris ton plat" aria-label="Ton plat"><button class="btn btn-soft">Noter</button></form>
        ${meals.map(m => `<div class="qrow"><div class="qtop"><span><b>${esc(m.slot)}</b> : ${esc(m.text)}</span><span class="qfin"><span class="num"><span data-v>${nf(+m.kcal || 0)}</span> kcal</span><button type="button" class="icon-btn sm" data-act="qMealDel" data-key="${esc(m.id)}" aria-label="Supprimer ${esc(m.text)}">×</button></span></div>${slider('kcal', m.id, +m.kcal || 0, 1500, 50, 'Calories : ' + m.text)}</div>`).join('')}`)}
      ${sec('depenses', 'Mes dépenses', `${achats.length ? `<p class="muted">Encore la même :</p><div class="chips">${achats.map(x => chip('qSpend', `data-arg="${esc(x.cat)}" data-key="${+x.amount}"`, ico(dep(x.cat)[2], dep(x.cat)[3], 'in') + dep(x.cat)[1] + ' ' + eur(x.amount))).join('')}</div>` : ''}
        <div class="qrow"><div class="qtop"><b>1. Le montant</b><button type="button" class="qv" data-act="qAmount" aria-label="Saisir le montant exact"><span data-v>${eur(fiche.amount)}</span></button></div>
        ${slider('amount', '', fiche.amount, 100, 1, 'Montant en euros')}<div class="chips">${[1, 5, 10, 20, 50].map(n => chip('qPlus', `data-arg="${n}"`, '+' + n)).join('')}${chip('qPlus', `data-arg="0"`, 'Effacer')}</div></div>
        <div class="qrow"><p><b>2. Pour quoi ?</b> <span class="muted">${fiche.amount ? `Touche pour enregistrer ${eur(fiche.amount)}` : "Choisis d’abord un montant"}</span></p><div class="quatre">${DEPENSES.map(c => `<button type="button" class="tuile" data-act="qSpend" data-arg="${c[0]}" ${fiche.amount ? '' : 'disabled'}>${ico(c[2], c[3])}<b>${c[1]}</b></button>`).join('')}</div></div>
        ${out.length ? `<ul class="meals">${out.map(x => spentRow(x, d)).join('')}</ul>` : ''}${monthMoney(d)}`)}
      <button type="button" class="link" data-act="soirDlg">${state.soir ? `Rappel créé pour ${hm(state.soir)} : changer l’heure` : 'Me le rappeler chaque soir'}</button>
      <div class="fin"><button type="button" class="btn" data-act="close">C’est noté</button></div></div>`;
  }
  // Redessine la fiche sans perdre la position, le bouton actif ni un plat en cours de saisie.
  function quickRender(garder = true) {
    if (!$('#rapide', dlg)) return;
    const sig = e => [e.tagName, e.name || '', e.dataset.act, e.dataset.q, e.dataset.key, e.dataset.arg].join('|');
    const y = dlg.scrollTop, a = dlg.contains(document.activeElement) ? sig(document.activeElement) : '', txt = garder ? $('#rapide [name=text]').value : '';
    $('.dlg-in', dlg).innerHTML = quickHtml(); $('#rapide [name=text]').value = txt; dlg.scrollTop = y;
    const f = a && $$('button, input', dlg).find(e => sig(e) === a); if (f) f.focus({ preventScroll: true });
  }
  function quick(part) {
    const h = new Date().getHours();
    fiche = { date: ui.date <= today ? ui.date : today, slot: h < 11 ? 'Petit-déj.' : h < 15 ? 'Déjeuner' : h < 18 ? 'Collation' : 'Dîner', amount: 0 };
    openDlg(quickHtml());
    const s = part && $('#q-' + part, dlg); if (s) s.scrollIntoView({ block: 'start' });
  }
  const note = (fn, dates) => { commit(fn, dates); quickRender(); };
  const addMeal = (text, kcal, rapide) => s => { (s.meals[fiche.date] || (s.meals[fiche.date] = [])).push(Object.assign({ id: C.uid(), slot: fiche.slot, text, kcal }, rapide ? { rapide } : {})); };
  function soirDlg() {
    openDlg(`<form data-form="soir" class="stack" style="gap:16px">${head('Un rappel chaque soir')}
      <p>L’agenda de ton téléphone t’enverra une notification « Remplir ma journée ». Il te restera à ouvrir l’application et à toucher « Remplir ».</p>
      <fieldset><legend>À quelle heure ?</legend><div class="pills">${['19:00', '20:00', '21:00', '22:00'].map(h => `<label><input type="radio" name="heure" value="${h}" ${h === (state.soir || '21:00') ? 'checked' : ''}><span>${hm(h)}</span></label>`).join('')}</div></fieldset>
      <p class="muted">${state.soir ? 'Supprime d’abord l’ancien rappel « Remplir ma journée » dans ton agenda, sinon tu en auras deux.' : 'Pour l’arrêter, supprime « Remplir ma journée » dans ton agenda.'}</p>
      <div class="actions"><button type="button" class="btn btn-line" data-act="quick">Retour</button><button class="btn">Créer le rappel</button></div></form>`);
  }

  // ---------- Vue Semaine ----------
  function viewWeek() {
    const w = C.weekStart(ui.date), e = C.addDays(w, 6);
    const title = ui.weekTab === 'bilan' ? 'Bilan de la semaine' : 'Ma semaine';
    const seg = `<div class="seg">${[['planning', 'Planning'], ['bilan', 'Bilan de la semaine']].map(([k, t]) => `<button data-act="weekTab" data-arg="${k}" aria-pressed="${ui.weekTab === k}">${t}</button>`).join('')}</div>`;
    const head = navBar(`${title}, ${dfmt(w, { day: 'numeric', month: 'short' })} – ${dfmt(e, { day: 'numeric', month: 'short', year: 'numeric' })}`, seg);
    if (ui.weekTab === 'bilan') return head + viewReview(w, e);
    const list = occs(w, e), days = C.range(w, e), [h0, h1] = bounds(list), ppm = .8;
    const by = d => list.filter(o => o.date === d);
    if (phone.matches) return head + weekList(days, by);
    return head + `<section class="card"><div class="scroll-x" data-keep="week"><div class="week">
      <div class="week-row"><span></span>${days.map((d, i) => `<button class="wh ${d === today ? 'today' : ''}" data-act="goDay" data-arg="${d}" aria-label="Ouvrir ${long(d)}">${DAYS[i]}<b>${+d.slice(8)}</b></button>`).join('')}</div>
      <div class="week-row"><span class="side">Sans horaire</span>${days.map(d => `<div class="untimed" data-drop="${d}" data-untimed>${by(d).filter(o => !o.start).map(o => block(o, '')).join('')}</div>`).join('')}</div>
      <div class="week-row">${hoursCol(h0, h1, ppm)}${days.map(d => column(d, by(d), h0, h1, ppm, true)).join('')}</div>
      </div></div>${legend()}</section>`;
  }

  // Sur téléphone : une liste jour par jour. Les jours passés sont repliés.
  function weekList(days, by) {
    return `<div class="stack" style="gap:10px">${days.map(d => {
      const all = by(d), l = all.filter(o => o.track), done = l.filter(o => o.done).length;
      const min = l.reduce((n, o) => n + o.dur, 0);
      return `<details class="card wday ${d === today ? 'today' : ''}" data-open="${d}" data-drop="${d}" ${d >= today ? 'open' : ''}><summary><b>${dfmt(d, { weekday: 'long', day: 'numeric' })}</b><span class="muted">${l.length ? `${done} faite${done > 1 ? 's' : ''} sur ${l.length}, ${C.fmtDur(min)}` : 'journée libre'}</span></summary>
        ${l.map(o => `<div class="wrow ${cls(o)}" style="--c:${color(cat(o.cat).color)}" data-drag="${esc(o.key)}"><input type="checkbox" class="check" data-act="toggle" data-key="${esc(o.key)}" ${o.done ? 'checked' : ''} aria-label="Terminée : ${esc(o.title)}"><button data-act="open" data-key="${esc(o.key)}"><span class="t">${o.milestone ? STAR : ''}${icoCat(cat(o.cat), 'in')}${esc(o.title)}</span><br><time>${times(o)}</time></button></div>`).join('')}
        <div class="wfoot"><button class="link" data-act="new" data-date="${d}">+ Ajouter</button><button class="link" data-act="goDay" data-arg="${d}">Voir la journée</button></div></details>`;
    }).join('')}</div>${legend()}<p class="muted" style="margin-top:8px">Appuie longuement sur une activité pour la glisser vers un autre jour. Les repas et le temps libre sont dans l’onglet Journée.</p>`;
  }

  function viewReview(w, e) {
    const finished = e < today, future = w > today;
    const r = C.review(state, w, today);
    const undone = occs(w, e).filter(o => o.track && !o.done && o.date <= today && (o.date < today || C.dow(today) === 7));
    const rows = [...r.rows].sort((a, b) => b.pct - a.pct);
    const level = x => x.pct >= 80 ? 'bien avancé' : !finished ? 'en cours' : x.pct < 50 ? 'à renforcer' : 'avancé en partie';
    const missed = r.rows.flatMap(x => x.missed.map(m => Object.assign({ icon: x.icon, color: x.color }, m))).sort((a, b) => a.date.localeCompare(b.date));
    const other = missed.filter(m => m.status !== 'non faite');
    const intro = finished ? 'Semaine terminée, bilan enregistré.' : future ? 'Cette semaine n’a pas commencé.' : 'Semaine en cours : le bilan évolue à chaque séance validée.';
    return `<div class="stack"><p class="muted">${intro} Seules les séances que tu as validées comptent.</p>
      <div class="stats">${[[C.fmtDur(r.planned), 'prévues'], [C.fmtDur(r.done), 'effectuées'], [r.rate + ' %', 'taux de réalisation'], [r.tasksDone, 'tâches terminées'], [r.tasksLeft, 'tâches non terminées'], [r.tasksPostponed, 'tâches reportées']].map(([v, t]) => `<div class="stat"><b>${v}</b><span>${t}</span></div>`).join('')}</div>
      <div class="two"><section class="card"><h2>En résumé</h2><ul class="summary">${(future ? ['Le résumé apparaîtra quand la semaine aura commencé.'] : C.summary(r, finished)).map(s => `<li>${esc(s)}</li>`).join('')}</ul></section>${history(w)}</div>
      <section class="card"><h2>Objectifs et résultats</h2>${rows.length ? `<div class="scroll-x"><table class="tbl"><thead><tr><th>Activité</th><th class="opt-col">Prévu</th><th>Objectif</th><th>Réalisé</th><th>Progression</th><th class="opt-col">Séances</th></tr></thead><tbody>${rows.map(x => `<tr><td><div class="with-ico">${icoCat(x)}<span><b>${esc(x.name)}</b>${future ? '' : `<br><span class="muted">${level(x)}</span>`}</span></div></td><td class="n opt-col">${C.fmtDur(x.planned)}</td><td class="n">${C.fmtDur(x.target)}</td><td class="n">${C.fmtDur(x.real)}${x.done > x.real ? `<br><span class="muted">+ ${C.fmtDur(x.done - x.real)} hors objectif</span>` : ''}</td><td><div class="pct">${meter(x.pct)}<span class="num">${x.pct} %</span></div></td><td class="n opt-col">${x.sessionsDone} / ${x.sessions}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">Aucune séance prévue cette semaine.</p>'}</section>
      <section class="card"><div class="card-head"><h2>Séances non effectuées</h2>${undone.length ? `<button class="btn btn-soft btn-sm" data-act="sort" data-arg="${w}">En traiter plusieurs</button>` : ''}</div>
      ${undone.length ? `<ul class="missed">${undone.map(triage).join('')}</ul>` : `<p class="muted">${future ? 'Rien à afficher pour l’instant.' : 'Aucune séance en attente de décision.'}</p>`}
      ${other.length ? `<h3 style="margin-top:16px">Déjà traitées</h3><ul class="missed">${other.map(m => `<li><span>${icoCat(m, 'in')}${esc(m.title)} <span class="muted">${short(m.date)}, ${C.fmtDur(m.minutes)}</span></span><span class="tag">${m.status}${m.to ? ' au ' + short(m.to) : ''}</span></li>`).join('')}</ul>` : ''}</section></div>`;
  }
  function history(sel) {
    const cur = C.weekStart(today), first = C.weekStart(state.firstDate);
    const weeks = []; for (let x = first; x <= cur; x = C.addDays(x, 7)) weeks.push(x);
    const all = weeks.map(x => ({ x, r: C.review(state, x, today) }));
    const shown = all.slice(-8);
    return `<section class="card"><h2>Mes semaines précédentes</h2><div class="hist">${shown.map(({ x, r }) => `<button data-act="goWeek" data-arg="${x}" class="${x === sel ? 'sel' : ''}" title="Semaine du ${short(x)} : ${C.fmtDur(r.done)} sur ${C.fmtDur(r.planned)}, ${r.rate} %"><b>${r.rate} %</b><i style="height:${Math.min(100, r.rate) * 1.1}px"></i><span>${dfmt(x, { day: 'numeric', month: 'numeric' })}</span></button>`).join('')}</div>
      <p class="muted" style="margin-top:8px">Taux de réalisation par semaine. Clique sur une semaine pour ouvrir son bilan.</p>
      ${all.length > 8 ? `<label class="field" style="margin-top:10px"><span>Toutes mes semaines</span><select data-change="goWeek">${[...all].reverse().map(({ x, r }) => `<option value="${x}" ${x === sel ? 'selected' : ''}>Semaine du ${dfmt(x, { day: 'numeric', month: 'long', year: 'numeric' })} (${r.rate} %)</option>`).join('')}</select></label>` : ''}</section>`;
  }

  // ---------- Vue Mois ----------
  function viewMonth() {
    const a = C.monthStart(ui.date), z = C.monthEnd(ui.date);
    const from = C.weekStart(a), to = C.addDays(C.weekStart(z), 6);
    const list = occs(from, to), rank = { fixe: 0, important: 1, facultatif: 2 };
    const cells = C.range(from, to).map(d => {
      const l = list.filter(o => o.date === d && o.track).sort((x, y) => y.milestone - x.milestone || rank[x.priority] - rank[y.priority]);
      return `<div class="cell ${d < a || d > z ? 'out' : ''} ${d === today ? 'today' : ''}" data-drop="${d}" data-act="dayDlg" data-arg="${d}"><button class="d" data-act="dayDlg" data-arg="${d}" aria-label="${long(d)}, ${l.length} activités">${+d.slice(8)}</button>${l.slice(0, 3).map(o => block(o, '')).join('')}${l.length > 3 ? `<span class="more">+ ${l.length - 3}</span>` : ''}</div>`;
    }).join('');
    const inMonth = list.filter(o => o.date >= a && o.date <= z);
    const stars = inMonth.filter(o => o.milestone);
    const start = [a, state.firstDate].sort()[1], nDays = start > z ? 0 : C.diffDays(start, z) + 1;
    const h = C.hours(state, a, z);
    const goals = state.categories.map(c => ({ c, x: h[c.id] || { planned: 0, done: 0, doneGoal: 0 } })).filter(({ c, x }) => x.planned || c.goal).map(({ c, x }) => {
      const target = c.goal ? Math.round(c.goal / 7 * nDays / 5) * 5 : x.planned, real = c.goal ? x.doneGoal : x.done;
      return { c, target, real, pct: target ? Math.round(real / target * 100) : 0 };
    }).filter(g => g.target);
    const upTo = z < today ? z : today;
    const meals = C.range(a, z).filter(d => (state.meals[d] || []).length).reverse();
    return navBar(`${MONTHS[+a.slice(5, 7) - 1]} ${a.slice(0, 4)}`) +
      `<div class="stack"><section><div class="month">${DAYS.map(d => `<div class="dn">${d}</div>`).join('')}${cells}</div>${legend()}</section>
      <div class="two"><section class="card"><h2>Mes heures du mois</h2>${goals.length ? goals.map(g => `<div class="goal"><div class="row">${icoCat(g.c)}<span class="grow">${esc(g.c.name)}</span><span class="num">${C.fmtDur(g.real)} / ${C.fmtDur(g.target)}</span></div><div class="pct">${meter(g.pct)}<span class="num">${g.pct} %</span></div></div>`).join('') : '<p class="muted">Aucune activité ce mois-ci.</p>'}<p class="muted" style="margin-top:8px">Objectif du mois : ton objectif hebdomadaire rapporté au nombre de jours, ou les heures prévues s’il n’y en a pas.</p></section>
      <div class="stack"><section class="card"><h2>${STAR}Échéances et événements importants</h2>${stars.length ? `<ul class="plain">${stars.map(o => `<li><span class="grow"><button class="link" data-act="open" data-key="${esc(o.key)}">${esc(o.title)}</button><br><span class="muted">${long(o.date)}${o.start ? ' à ' + hm(o.start) : ''}</span></span>${o.done ? '<span class="tag">fait</span>' : ''}</li>`).join('')}</ul>` : '<p class="muted">Rien d’important noté ce mois-ci. Coche « échéance importante » dans une activité pour la voir ici.</p>'}</section>
      <section class="card"><h2>Mes suivis du mois</h2><ul class="plain">${state.habits.map(x => {
        const s = upTo < a ? { filled: 0 } : C.habitStats(state, x, a, upTo);
        const txt = !s.filled ? 'Rien noté' : x.max || x.source === 'meals' ? `${nf(Math.round(s.avg))} ${esc(x.unit)} par jour en moyenne` : `${nf(s.total)} ${esc(x.unit)} au total`;
        return `<li>${icoHabit(x)}<span class="grow"><b>${esc(x.name)}</b><br><span class="muted">${txt}</span></span>${s.filled && x.max ? `<span class="muted">${s.filled} jour${s.filled > 1 ? 's' : ''} noté${s.filled > 1 ? 's' : ''}</span>` : s.filled ? `<span class="muted">objectif tenu ${s.met} j sur ${s.filled} noté${s.filled > 1 ? 's' : ''}</span>` : ''}</li>`;
      }).join('') || '<li class="muted">Aucun suivi pour l’instant.</li>'}</ul></section>
      <section class="card"><h2>Ce que j’ai mangé</h2>${meals.length ? `<ul class="plain scroll-y">${meals.map(d => `<li><span class="grow"><b>${short(d)}</b><br>${state.meals[d].map(m => esc(m.text)).join(', ')}</span><span class="muted num">${nf(state.meals[d].reduce((n, m) => n + (+m.kcal || 0), 0))} kcal</span></li>`).join('')}</ul>` : '<p class="muted">Les repas notés dans l’onglet Journée apparaîtront ici.</p>'}</section></div></div></div>`;
  }

  // ---------- Vue Année ----------
  function viewYear() {
    const y = ui.date.slice(0, 4), list = occs(y + '-01-01', y + '-12-31');
    const by = {}, tot = {};
    for (const o of list) {
      const x = by[o.date] || (by[o.date] = { p: 0, d: 0, s: [] });
      if (o.milestone) x.s.push(o.title);
      if (!o.track) continue;
      x.p += o.dur; if (o.done) x.d += o.done.minutes;
      const t = tot[o.cat] || (tot[o.cat] = { p: 0, d: 0 }); t.p += o.dur; if (o.done) t.d += o.done.minutes;
    }
    const minis = MONTHS.map((name, i) => {
      const a = `${y}-${String(i + 1).padStart(2, '0')}-01`; let p = 0, dn = 0;
      const days = C.range(a, C.monthEnd(a)).map(d => {
        const x = by[d] || { p: 0, d: 0, s: [] }; p += x.p; dn += x.d;
        const k = x.d >= 240 ? 'h3' : x.d >= 120 ? 'h2' : x.d > 0 ? 'h1' : x.p ? 'plan' : '';
        const t = `${long(d)} : ${C.fmtDur(x.d)} effectuées sur ${C.fmtDur(x.p)}${x.s.length ? '. ★ ' + x.s.join(', ') : ''}`;
        return `<button class="${k} ${d === today ? 'today' : ''} ${x.s.length ? 'star' : ''}" data-act="goDay" data-arg="${d}" title="${esc(t)}" aria-label="${esc(t)}">${+d.slice(8)}</button>`;
      }).join('');
      return `<section class="card mini"><button data-act="goMonth" data-arg="${a}">${name}</button><p class="muted">${C.fmtDur(dn)} effectuées sur ${C.fmtDur(p)}</p><div class="mini-grid">${'<span></span>'.repeat(C.dow(a) - 1)}${days}</div></section>`;
    }).join('');
    const rows = state.categories.filter(c => tot[c.id]).map(c => ({ c, t: tot[c.id] })).sort((a, b) => b.t.d - a.t.d || b.t.p - a.t.p);
    const max = Math.max(1, ...rows.map(r => r.t.d));
    return navBar('Mon année ' + y) + `<div class="legend" style="margin:0 0 14px"><span><i class="sw" style="background:var(--surf)"></i>Prévu</span><span><i class="sw" style="background:var(--h1)"></i>Moins de 2 h effectuées</span><span><i class="sw" style="background:var(--h2)"></i>2 à 4 h</span><span><i class="sw" style="background:var(--h3)"></i>4 h et plus</span><span><i class="sw" style="background:var(--rose-deep);border-radius:50%;width:10px;height:10px;vertical-align:0"></i>Échéance importante</span></div>
      <div class="stack"><div class="year">${minis}</div><section class="card"><h2>Mes heures effectuées dans l’année</h2>${rows.length ? `<table class="tbl"><thead><tr><th>Activité</th><th>Effectuées</th><th>Prévues</th><th class="opt-col" style="width:45%"></th></tr></thead><tbody>${rows.map(({ c, t }) => `<tr><td><div class="with-ico">${icoCat(c)}<b>${esc(c.name)}</b></div></td><td class="n">${C.fmtDur(t.d)}</td><td class="n">${C.fmtDur(t.p)}</td><td class="opt-col">${meter(t.d / max * 100)}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">Aucune activité cette année-là.</p>'}</section></div>`;
  }

  // ---------- Vue Objectifs ----------
  function viewGoals() {
    const w = C.weekStart(today), hw = C.hours(state, w, C.addDays(w, 6));
    const series = state.activities.filter(a => a.recur && (!a.recur.until || a.recur.until >= today)).sort((a, b) => a.title.localeCompare(b.title));
    return `<div class="bar"><h1>Mes objectifs</h1><button class="btn btn-soft" data-act="projEdit">+ Ajouter un objectif</button></div>
    <div class="two"><div class="stack">
      <section class="card"><h2>Mes projets</h2>${state.projects.length ? state.projects.map(p => {
        const { current, target, pct } = C.projectProgress(p), k = esc(p.id);
        const sub = p.bySteps ? (target ? `${current} étape${current > 1 ? 's' : ''} terminée${current > 1 ? 's' : ''} sur ${target}` : 'Ajoute une première étape') : target ? `${nf(current)} sur ${nf(target)} ${esc(p.unit)}` : `${nf(current)} ${esc(p.unit)}, montant visé à définir`;
        return `<div class="goal"><div class="row">${icoCat(cat(p.cat))}<span class="grow">${esc(p.name)}<br><span class="muted">${sub}</span></span>${p.bySteps ? '' : `<span class="pm"><button data-act="proj" data-key="${k}" data-arg="-1" aria-label="Diminuer ${esc(p.name)}">−</button><button data-act="proj" data-key="${k}" data-arg="1" aria-label="Augmenter ${esc(p.name)}">+</button></span>`}<button class="btn btn-line btn-sm" data-act="projEdit" data-key="${k}" aria-label="Modifier ${esc(p.name)}">Modifier</button></div>${target ? `<div class="pct">${meter(pct)}<span class="num">${pct} %</span></div>` : ''}${p.bySteps ? stepList(p) : ''}</div>`;
      }).join('') : '<p class="muted">Aucun projet pour l’instant.</p>'}</section>
      <section class="card"><div class="card-head"><h2>Mes suivis quotidiens</h2><button class="btn btn-soft btn-sm" data-act="habitEdit">+ Ajouter</button></div><ul class="plain">${state.habits.map(h => `<li>${icoHabit(h)}<span class="grow"><b>${esc(h.name)}</b><br><span class="muted">${h.max ? 'repère :' : 'au moins'} ${nf(h.target)} ${esc(h.unit)} par jour</span></span><button class="btn btn-line btn-sm" data-act="habitEdit" data-key="${esc(h.id)}" aria-label="Modifier ${esc(h.name)}">Modifier</button></li>`).join('') || '<li class="muted">Aucun suivi pour l’instant.</li>'}</ul></section>
      <section class="card"><div class="card-head"><h2>Mes activités récurrentes</h2>${guided() ? '<button class="btn btn-soft btn-sm" data-act="fixedDlg">Réorganiser ma semaine</button>' : ''}</div><ul class="plain">${series.map(a => `<li>${icoCat(cat(a.cat))}<span class="grow"><b>${esc(a.title)}</b><br><span class="muted">${recurText(a.recur)}, ${times(a)}</span></span><button class="btn btn-line btn-sm" data-act="editSeries" data-arg="${a.id}" aria-label="Modifier ${esc(a.title)}">Modifier</button></li>`).join('') || '<li class="muted">Aucune activité récurrente.</li>'}</ul></section></div>
      <section class="card"><div class="card-head"><h2>Mes catégories et heures par semaine</h2><button class="btn btn-soft btn-sm" data-act="catEdit">+ Ajouter</button></div>${state.categories.map(c => {
        const x = hw[c.id] || { done: 0, doneGoal: 0 }, pct = c.goal ? Math.round(x.doneGoal / c.goal * 100) : 0;
        return `<div class="goal"><div class="row">${icoCat(c)}<span class="grow">${esc(c.name)}<br><span class="muted">${c.goal ? `${C.fmtDur(x.doneGoal)} sur ${C.fmtDur(c.goal)} cette semaine` : x.done ? `${C.fmtDur(x.done)} cette semaine` : 'pas d’objectif chiffré'}</span></span><button class="btn btn-line btn-sm" data-act="catEdit" data-key="${esc(c.id)}" aria-label="Modifier ${esc(c.name)}">Modifier</button></div>${c.goal ? `<div class="pct">${meter(pct)}<span class="num">${pct} %</span></div>` : ''}</div>`;
      }).join('')}</section></div>`;
  }
  function stepList(p) {
    const k = esc(p.id);
    return `<ul class="steps">${(p.steps || []).map(x => `<li class="${x.done ? 'is-done' : ''}"><input type="checkbox" class="check" data-act="step" data-key="${k}" data-arg="${esc(x.id)}" ${x.done ? 'checked' : ''} aria-label="Étape terminée : ${esc(x.text)}"><span class="grow t">${esc(x.text)}</span><button class="icon-btn sm" data-act="stepDel" data-key="${k}" data-arg="${esc(x.id)}" aria-label="Supprimer l’étape ${esc(x.text)}">×</button></li>`).join('')}</ul>
      <form class="step-form" data-form="step" data-key="${k}"><input name="text" required maxlength="140" autocomplete="off" aria-label="Nouvelle étape pour ${esc(p.name)}" placeholder="Nouvelle étape"><button class="btn btn-soft">Ajouter</button></form>`;
  }
  const recurText = r => r.freq === 'monthly' ? 'chaque mois' : (r.days.length === 7 ? 'tous les jours' : r.days.map(d => DAYS[d - 1]).join(' ')) + (r.every === 2 ? ', une semaine sur deux' : '');

  // ---------- Rendu ----------
  const ICONS = { jour: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>', semaine: '<path d="M4 5v14M9.3 5v9M14.6 5v14M20 5v6"/>', mois: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>', annee: '<path d="M4 20V13M9.3 20V8M14.6 20v-9M20 20V4"/>', objectifs: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><path d="M12 12h.01"/>' };
  const tabIcon = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[k]}</svg>`;
  // Style « garçon » ou d'origine. index.html fait la même chose avant le premier affichage, pour éviter un flash.
  const FLEUR = $('link[rel=icon]').href, COCHE = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#0C1016"/><path d="M8.5 16.5l5 5 10-11" fill="none" stroke="#C9F23B" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>');
  const GRIS = COCHE.replace(encodeURIComponent('#0C1016'), encodeURIComponent('#2B2B2E')).replace(encodeURIComponent('#C9F23B'), 'white');
  const themeOf = sexe => state.theme || (sexe === 'm' ? 'sombre' : 'clair'); // sans choix : le mode d'origine de chaque style
  function dress(sexe) {
    const g = sexe === 'm', neutre = !sexe && !state.name, root = document.documentElement; // accueil sans réponse : style neutre
    if (g || neutre) root.dataset.style = g ? 'garcon' : 'neutre'; else delete root.dataset.style;
    const t = root.dataset.theme = neutre ? 'clair' : themeOf(sexe), b = $('#theme');
    b.title = t === 'sombre' ? 'Passer au mode clair' : 'Passer au mode sombre'; b.setAttribute('aria-label', b.title);
    $('meta[name=theme-color]').content = neutre ? '#E9E9EB' : g ? '#0C1016' : t === 'sombre' ? '#542361' : '#45C7CF';
    const i = $('link[rel=icon]'), h = neutre ? GRIS : g ? COCHE : FLEUR; if (i.href !== h) i.href = h;
  }
  function render() {
    const f = document.activeElement, main = $('#main');
    const focus = f && main.contains(f) && f.dataset.act ? [f.dataset.act, f.dataset.key, f.dataset.arg] : null;
    const keep = $$('[data-keep]', main).map(e => [e.dataset.keep, e.scrollLeft]);
    const open = $$('details[data-open]', main).map(e => [e.dataset.open, e.open]);
    $('#brandPre').textContent = state.name ? 'Le planning de' : 'Mon';
    $('#brandName').textContent = state.name || 'Planning'; $('#brandName').classList.toggle('long', state.name.length > 9);
    document.title = state.name ? 'Le planning de ' + state.name : 'Mon planning';
    document.body.classList.toggle('accueil', !state.name);
    if (state.name || !$('.hello', main)) dress(state.sexe);
    if (!state.name) { // déjà affiché : on garde ce qui est en train d'être écrit
      if (!$('.hello', main)) main.innerHTML = welcome();
      return;
    }
    $('#tabs').innerHTML = Object.entries(VIEWS).map(([k, t]) => `<button data-act="view" data-arg="${k}" ${ui.view === k ? 'aria-current="page"' : ''}>${state.sexe === 'm' ? tabIcon(k) : ''}${t}</button>`).join('');
    main.innerHTML = { jour: viewDay, semaine: viewWeek, mois: viewMonth, annee: viewYear, objectifs: viewGoals }[ui.view]();
    for (const [k, x] of keep) { const e = $(`[data-keep="${k}"]`, main); if (e) e.scrollLeft = x; }
    for (const [k, x] of open) { const e = $(`details[data-open="${k}"]`, main); if (e) e.open = x; }
    if (focus) {
      const e = $$(`[data-act="${focus[0]}"]`, main).find(x => x.dataset.key === focus[1] && x.dataset.arg === focus[2]);
      if (e) e.focus({ preventScroll: true });
    }
  }
  const phone = window.matchMedia('(max-width: 700px)');
  phone.addEventListener('change', () => { if (!drag) render(); });
  // Vue Année : amène le mois en cours à l'écran s'il est plus bas.
  function showMonth() {
    const t = $('.mini-grid .today'), m = t && t.closest('.mini');
    if (m && m.getBoundingClientRect().bottom > window.innerHeight) m.scrollIntoView();
  }
  function go(view, date) {
    ui.view = view; if (date) ui.date = date;
    render(); window.scrollTo(0, 0); showMonth();
    const sc = $('[data-keep="week"]');
    if (sc && sc.scrollWidth > sc.clientWidth) { const t = $('.wh.today', sc); if (t) sc.scrollLeft += t.getBoundingClientRect().left - sc.getBoundingClientRect().left - 48; }
  }

  // ---------- Fenêtres ----------
  const dlg = $('#dlg'), askDlg = $('#ask');
  function openDlg(html) { dlg.innerHTML = `<div class="dlg-in">${html}</div>`; if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; }
  const closeDlg = () => { if (dlg.open) dlg.close(); };
  const head = t => `<div class="dlg-head"><h2>${esc(t)}</h2><button type="button" class="icon-btn" data-act="close" aria-label="Fermer">×</button></div>`;
  // Question à choix : renvoie la valeur choisie, ou null.
  function ask(title, text, choices, body = '') {
    return new Promise(res => {
      askDlg.innerHTML = `<form class="dlg-in" method="dialog"><h2>${esc(title)}</h2>${text ? `<p>${esc(text)}</p>` : ''}${body}<div class="choices">${choices.map(([v, t, k]) => `<button class="btn ${k || 'btn-soft'}" value="${esc(v)}">${esc(t)}</button>`).join('')}<button class="btn btn-line" value="" formnovalidate>Annuler</button></div></form>`;
      askDlg.returnValue = '';
      askDlg.onclose = () => {
        const data = Object.fromEntries(new FormData($('form', askDlg)));
        res(askDlg.returnValue ? { v: askDlg.returnValue, data } : null);
      };
      askDlg.showModal();
    });
  }
  const askScope = verb => ask(`${verb} une activité récurrente`, 'À quoi appliquer ce changement ?', [['one', 'Seulement cette fois'], ['future', 'Cette fois et toutes les suivantes']]).then(r => r && r.v);

  // ---------- Éditeur d'activité ----------
  let ed = null;
  const TYPES = { tache: 'Tâche', evenement: 'Événement', cours: 'Cours', recurrente: 'Activité récurrente', objectif: 'Objectif' };
  function editor(o, preset = {}, focusField) {
    const isNew = !o;
    if (isNew) o = Object.assign({ title: '', cat: 'perso', priority: 'important', date: ui.date, start: '14:00', dur: 60, track: true, goal: true, milestone: false, detail: '' }, preset);
    if (!state.categories.some(c => c.id === o.cat)) o.cat = state.categories[0].id;
    const recur = isNew ? preset.recur || null : (C.getAct(state, o.id).recur);
    ed = { key: isNew ? null : o.key, occ: o, recur };
    const mode = !recur ? 'none' : recur.freq === 'monthly' ? 'monthly' : recur.every === 2 ? 'biweekly' : 'weekly';
    const days = recur && recur.days ? recur.days : [C.dow(o.date)];
    openDlg(`<form data-form="activity" class="stack" style="gap:16px" novalidate>${head(isNew ? 'Ajouter' : 'Modifier l’activité')}
      ${isNew ? `<fieldset><legend>Que veux-tu ajouter ?</legend><div class="pills">${Object.entries(TYPES).map(([k, t]) => `<label><input type="radio" name="type" value="${k}" ${k === (preset.type || 'tache') ? 'checked' : ''}><span>${t}</span></label>`).join('')}</div></fieldset>` :
      o.track ? `<div class="validate">${o.done ? `<b>${OK}Validée, ${C.fmtDur(o.done.minutes)} effectuées</b><button type="button" class="btn btn-line btn-sm" data-act="minutes" data-key="${esc(o.key)}">Corriger la durée</button><button type="button" class="btn btn-line btn-sm" data-act="toggle" data-key="${esc(o.key)}">Annuler la validation</button>` : `<button type="button" class="btn btn-sm" data-act="toggle" data-key="${esc(o.key)}">✓ Valider cette séance</button><button type="button" class="btn btn-line btn-sm" data-act="postpone" data-key="${esc(o.key)}">Reporter</button>`}</div>` : ''}
      <label class="field"><span>Nom</span><input name="title" maxlength="120" value="${esc(o.title)}" autocomplete="off"></label>
      <div class="cols when"><label class="field"><span>Catégorie</span><select name="cat">${state.categories.map(c => `<option value="${esc(c.id)}" ${c.id === o.cat ? 'selected' : ''}>${esc(c.icon)} ${esc(c.name)}</option>`).join('')}</select></label>
      <label class="field"><span>Date</span><input type="date" name="date" value="${o.date}"></label>
      <label class="field"><span>Début</span><input type="time" name="start" value="${o.start || ''}"></label><label class="field"><span>Fin</span><input type="time" name="end" value="${o.start ? endOf(o) : ''}"></label><label class="field"><span>Durée (min)</span><input type="number" name="dur" min="5" max="1435" step="5" inputmode="numeric" value="${o.dur}"></label></div>
      <p class="muted" style="margin-top:-8px">Laisse le début vide pour une tâche sans horaire.</p>
      <fieldset><legend>Priorité</legend><div class="pills">${Object.entries(PRIO).map(([k, p]) => `<label><input type="radio" name="priority" value="${k}" ${k === o.priority ? 'checked' : ''}><span>${p.name}</span></label>`).join('')}</div></fieldset>
      <label class="field"><span>Répétition</span><select name="mode">${[['none', 'Une seule fois'], ['weekly', 'Chaque semaine'], ['biweekly', 'Une semaine sur deux'], ['monthly', 'Chaque mois, à la même date']].map(([k, t]) => `<option value="${k}" ${k === mode ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <div data-if="days" class="stack" style="gap:12px"><fieldset><legend>Jours</legend><div class="pills">${DAYS.map((d, i) => `<label><input type="checkbox" name="days" value="${i + 1}" ${days.includes(i + 1) ? 'checked' : ''}><span>${d}</span></label>`).join('')}</div></fieldset></div>
      <label class="field" data-if="recur"><span>Jusqu’au (facultatif)</span><input type="date" name="until" value="${(recur && recur.until) || ''}"></label>
      <label class="field"><span>Contenu à travailler, notes</span><textarea name="detail" rows="2" maxlength="600">${esc(o.detail)}</textarea></label>
      <div class="stack" style="gap:10px"><label class="opt"><input type="checkbox" class="check" name="track" ${o.track ? 'checked' : ''}><span>À cocher, compte dans mon bilan</span></label>
      <label class="opt"><input type="checkbox" class="check" name="goal" ${o.goal ? 'checked' : ''}><span>Compte dans l’objectif d’heures de la catégorie</span></label>
      <label class="opt"><input type="checkbox" class="check" name="milestone" ${o.milestone ? 'checked' : ''}><span>Échéance ou événement important ${STAR}</span></label></div>
      <p class="err" role="alert" hidden></p>
      <div class="actions">${isNew ? '' : '<button type="button" class="btn btn-danger left" data-act="delete">Supprimer</button>'}<button type="button" class="btn btn-line" data-act="close">Annuler</button><button class="btn">${isNew ? 'Ajouter' : 'Enregistrer'}</button></div></form>`);
    syncEditor();
    const el = $(`[name="${focusField || 'title'}"]`, dlg);
    if (isNew || focusField) el.focus();
  }
  function syncEditor() {
    const f = $('form', dlg), m = f.mode.value;
    $('[data-if=days]', f).hidden = m !== 'weekly' && m !== 'biweekly';
    $('[data-if=recur]', f).hidden = m === 'none';
  }
  function onEditorInput(e) {
    const f = e.target.form, n = e.target.name;
    if (n === 'type') return applyType(f, e.target.value);
    if (n === 'mode') return syncEditor();
    if (n === 'date' && f.mode.value !== 'none' && C.isDate(f.date.value) && !ed.key) {
      const boxes = $$('[name=days]', f); // nouvelle série : le jour suit la date
      if (boxes.filter(b => b.checked).length <= 1) boxes.forEach(b => { b.checked = +b.value === C.dow(f.date.value); });
    }
    const s = f.start.value, d = +f.dur.value;
    if (n === 'start') { if (!s) f.end.value = ''; else if (d) f.end.value = C.toHM(Math.min(C.toMin(s) + d, 1439)); }
    if (n === 'dur' && s && d) f.end.value = C.toHM(Math.min(C.toMin(s) + d, 1439));
    if (n === 'end' && s && f.end.value) { const x = C.toMin(f.end.value) - C.toMin(s); if (x > 0) f.dur.value = x; }
  }
  function applyType(f, t) {
    if (t === 'objectif') return projEditor();
    const set = (p, m, star, c) => { f.priority.value = p; f.mode.value = m; f.milestone.checked = star; if (c && cat(c).id && state.categories.some(x => x.id === c)) f.cat.value = c; };
    if (t === 'tache') set('important', 'none', false);
    if (t === 'evenement') set('fixe', 'none', true);
    if (t === 'cours') set('fixe', 'weekly', false, 'du');
    if (t === 'recurrente') set('important', 'weekly', false);
    syncEditor();
  }
  function readEditor(f) {
    const v = { title: f.title.value.trim(), cat: f.cat.value, date: f.date.value, start: f.start.value || null, dur: +f.dur.value, priority: f.priority.value,
      detail: f.detail.value.trim(), track: f.track.checked, goal: f.goal.checked, milestone: f.milestone.checked };
    const m = f.mode.value, until = f.until.value || null;
    if (!v.title) return { err: 'Donne un nom à l’activité.', at: 'title' };
    if (!C.isDate(v.date)) return { err: 'Choisis une date.', at: 'date' };
    if (v.start && f.end.value && C.toMin(f.end.value) <= C.toMin(v.start)) return { err: 'L’heure de fin doit être après l’heure de début.', at: 'end' };
    if (v.start && f.end.value) v.dur = C.toMin(f.end.value) - C.toMin(v.start);
    if (!(v.dur >= 1)) return { err: 'Indique une durée en minutes.', at: 'dur' };
    if (m === 'monthly') v.recur = { freq: 'monthly', until };
    else if (m !== 'none') {
      const days = $$('[name=days]:checked', f).map(b => +b.value);
      if (!days.length) return { err: 'Choisis au moins un jour de la semaine.', at: 'mode' };
      v.recur = { freq: 'weekly', days, every: m === 'biweekly' ? 2 : 1, until };
    } else v.recur = null;
    if (v.recur && until && until < v.date) return { err: 'La date de fin de répétition est avant la date de l’activité.', at: 'until' };
    return { v };
  }
  const sameRecur = (a, b) => (!a && !b) || (!!a && !!b && a.freq === b.freq && (a.every || 1) === (b.every || 1) && (a.until || null) === (b.until || null) &&
    JSON.stringify([...(a.days || [])].sort()) === JSON.stringify([...(b.days || [])].sort()));

  async function submitActivity(f) {
    const { v, err, at } = readEditor(f);
    const p = $('.err', f);
    if (err) { p.textContent = err; p.hidden = false; f[at].focus(); return; }
    if (!ed.key) {
      closeDlg();
      commit(s => C.addActivity(s, v), since(v.date), 'Ajouté à ton planning.');
      return;
    }
    const occ = C.getOcc(state, ed.key);
    if (!occ) { closeDlg(); render(); return; }
    const changes = {};
    for (const k of Object.keys(v)) if (k !== 'recur' && v[k] !== occ[k]) changes[k] = v[k];
    const recurChanged = !sameRecur(v.recur, ed.recur);
    if (!Object.keys(changes).length && !recurChanged) { closeDlg(); return; }
    let scope = 'one';
    if (occ.recurring && recurChanged) {
      const r = await ask('Changer la répétition', v.recur ? 'La nouvelle répétition s’appliquera à cette séance et aux suivantes. Le passé ne change pas.' : 'Cette séance restera à sa date et les suivantes seront retirées. Le passé ne change pas.', [['ok', 'Appliquer', 'btn-main']]);
      if (!r) return;
      scope = 'future'; changes.recur = v.recur;
    } else if (occ.recurring) {
      scope = await askScope('Modifier');
      if (!scope) return;
    } else if (v.recur) changes.recur = v.recur;
    closeDlg();
    applyChange(occ, changes, scope, 'Modification enregistrée.');
  }
  // Point de passage unique pour modifier/déplacer : un retard volontaire est tracé comme report.
  function applyChange(occ, changes, scope, msg) {
    const late = scope !== 'future' && !changes.recur && changes.date > occ.date && occ.date <= today && !occ.done && occ.track;
    const dates = [...(scope === 'future' || changes.recur ? since([occ.date, changes.date || occ.date].sort()[0]) : []), occ.date, changes.date];
    commit(s => {
      if (late) C.postpone(s, occ.key, changes.date, 'start' in changes ? changes.start : occ.start);
      const a = C.getAct(s, C.updateOcc(s, occ.key, changes, scope));
      if (a && scope === 'future') a.auto = false; // modifiée à la main : ne sera plus réorganisée
    }, dates, msg);
  }
  async function deleteActivity() {
    const occ = C.getOcc(state, ed.key);
    if (!occ) return closeDlg();
    let scope = 'one';
    if (occ.recurring) { scope = await askScope('Supprimer'); if (!scope) return; }
    closeDlg();
    const past = scope === 'one' && occ.date < C.weekStart(today) && occ.track && !occ.done;
    commit(s => past ? C.drop(s, occ.key) : C.deleteOcc(s, occ.key, scope), scope === 'future' ? since(occ.date) : [occ.date], 'Activité supprimée.');
  }
  function editSeries(id) {
    const a = C.getAct(state, id);
    if (!a) return;
    const from = a.date > today ? a.date : today;
    const next = C.occurrences({ activities: [a], done: state.done }, from, C.addDays(from, 366))[0];
    if (next) editor(next); else toast('Cette série n’a plus de séance à venir.');
  }

  async function postponeDlg(key) {
    const occ = C.getOcc(state, key);
    if (!occ) return;
    const base = occ.date > today ? occ.date : today;
    const list = [['tomorrow', `Demain, ${short(C.addDays(today, 1))}`], ['week', `Semaine prochaine, ${short(C.addDays(occ.date, 7))}`], ['date', 'À la date choisie', 'btn-main']];
    if (occ.date < today) list.unshift(['today', 'Aujourd’hui']);
    if (occ.date > today) list.shift();
    if (C.addDays(occ.date, 7) <= today) list.splice(list.findIndex(x => x[0] === 'week'), 1);
    const r = await ask('Reporter « ' + occ.title + ' »', 'Un créneau libre sera proposé ce jour-là. Tu pourras changer l’heure.', list,
      `<label class="field"><span>Choisir une date</span><input type="date" name="date" value="${C.addDays(base, 2)}" min="${today}" required></label>`);
    if (!r) return;
    const to = { today, tomorrow: C.addDays(today, 1), week: C.addDays(occ.date, 7), date: r.data.date }[r.v];
    if (!C.isDate(to) || to === occ.date) return;
    closeDlg();
    move(occ, to);
  }
  function nowMin(date) { const n = new Date(); return date === today ? n.getHours() * 60 + n.getMinutes() : 0; }
  function move(occ, to) {
    const start = C.freeSlot(state, to, occ.dur, occ.start, occ.key, nowMin(to));
    if (to > occ.date && occ.date <= today) commit(s => C.postpone(s, occ.key, to, start), [occ.date, to], `Reporté au ${short(to)}${start ? ' à ' + hm(start) : ', sans horaire'}.`);
    else applyChange(occ, { date: to, start }, 'one', `Déplacé au ${short(to)}.`);
  }
  // Tri groupé des tâches en retard. Rien n'est présélectionné ni reporté sans son accord.
  function sortDlg(w) {
    const l = w ? occs(w, C.addDays(w, 6)).filter(o => o.track && !o.done && o.date <= today && (o.date < today || C.dow(today) === 7)) : pending();
    if (!l.length) return;
    const byDay = [...new Set(l.map(o => o.date))];
    openDlg(`<form data-form="sort" class="stack" style="gap:14px">${head('Faire le tri')}
      <div class="card-head" style="margin:0"><p>Coche les tâches concernées, puis choisis quoi en faire. Les autres ne bougent pas.</p><button type="button" class="btn btn-soft btn-sm" data-act="selectAll">Tout cocher</button></div>
      ${byDay.map(d => `<fieldset><legend>${long(d)}</legend>${l.filter(o => o.date === d).map(o => `<label class="opt" style="padding:7px 0"><input type="checkbox" class="check" name="k" value="${esc(o.key)}"><span><b>${icoCat(cat(o.cat), 'in')}${esc(o.title)}</b> <span class="muted">${C.fmtDur(o.dur)}</span></span></label>`).join('')}</fieldset>`).join('')}
      <div class="actions sticky"><button type="button" class="btn btn-danger" data-act="sortDrop">Supprimer</button><button class="btn btn-soft" value="later">Reporter</button><button class="btn" value="done">Je les ai faites</button></div></form>`);
    syncSort();
  }
  function syncSort() {
    const f = $('[data-form=sort]', dlg); if (!f) return;
    const b = $$('[name=k]', f), n = b.filter(x => x.checked).length;
    $$('.actions .btn', f).forEach(x => { x.disabled = !n; });
    $('[data-act=selectAll]', f).textContent = n === b.length ? 'Tout décocher' : 'Tout cocher';
  }
  async function submitSort(f, action) {
    const l = $$('[name=k]:checked', f).map(x => C.getOcc(state, x.value)).filter(Boolean);
    if (!l.length) return;
    const keys = l.map(o => o.key), n = l.length, many = n > 1;
    const dates = [...l.map(o => o.date), today];
    if (action === 'done') { closeDlg(); return commit(s => keys.forEach(k => C.setDone(s, k, true)), dates, many ? `${n} tâches validées.` : '1 tâche validée.'); }
    if (action === 'drop') { closeDlg(); return commit(s => keys.forEach(k => C.drop(s, k)), dates, many ? `${n} tâches supprimées.` : '1 tâche supprimée.'); }
    const next = C.addDays(C.weekStart(today), 7);
    const r = await ask(many ? `Reporter ${n} tâches` : 'Reporter 1 tâche', 'Un créneau libre est cherché pour chaque tâche.', [['spread', 'Répartir sur les 7 prochains jours'], ['next', `Répartir sur la semaine du ${dfmt(next, { day: 'numeric', month: 'long' })}`], ['date', 'Tout mettre à la date choisie', 'btn-main']],
      `<label class="field"><span>Choisir une date</span><input type="date" name="date" value="${C.addDays(today, 1)}" min="${today}" required></label>`);
    if (!r) return;
    const to = r.data.date;
    if (r.v === 'date' && !C.isDate(to)) return;
    closeDlg();
    commit(s => {
      if (r.v === 'date') keys.forEach((k, i) => C.postpone(s, k, to, C.freeSlot(s, to, l[i].dur, l[i].start, k, nowMin(to))));
      else C.spread(s, keys, r.v === 'next' ? next : C.addDays(today, 1), 0);
    }, dates, many ? `${n} tâches reportées.` : '1 tâche reportée.');
  }

  // ---------- Mes horaires fixes ----------
  let proposal = null;
  function fixedRow(r) {
    return `<div class="frow" data-id="${esc(r.id || '')}"><div class="cols c2"><label class="field"><span>Nom</span><input name="title" maxlength="80" value="${esc(r.title)}" placeholder="Ex. Travail" autocomplete="off"></label>
      <label class="field"><span>Catégorie</span><select name="cat">${state.categories.map(c => `<option value="${esc(c.id)}" ${c.id === r.cat ? 'selected' : ''}>${esc(c.icon)} ${esc(c.name)}</option>`).join('')}</select></label></div>
      <fieldset><legend>Jours</legend><div class="pills days">${DAYS.map((d, i) => `<label><input type="checkbox" name="d" value="${i + 1}" ${r.days.includes(i + 1) ? 'checked' : ''}><span>${d}</span></label>`).join('')}</div></fieldset>
      <div class="ftime"><label class="field"><span>De</span><input type="time" name="start" value="${r.start}"></label><label class="field"><span>À</span><input type="time" name="end" value="${endOf(r)}"></label><button type="button" class="btn btn-danger btn-sm" data-act="fixedDel">Retirer</button></div></div>`;
  }
  function fixedDlg(rows) {
    rows = rows || P.fixedRows(state, today).map(P.asRow);
    openDlg(`<form data-form="fixed" class="stack" style="gap:16px" novalidate>${head('Mes horaires fixes')}
      <p>Indique ce que tu ne peux pas déplacer : cours, travail, examen. S’il y a une pause au milieu, fais deux lignes. Range l’examen d’anglais dans la catégorie Anglais : les 3 h de travail seront placées avant.</p>
      <div id="rows" class="stack" style="gap:12px">${rows.map(fixedRow).join('')}</div>
      <div><button type="button" class="btn btn-soft btn-sm" data-act="fixedAdd">+ Ajouter un horaire</button></div>
      <p class="err" role="alert" hidden></p>
      <div class="actions"><button type="button" class="btn btn-line" data-act="close">Annuler</button><button class="btn">Voir ma semaine</button></div></form>`);
  }
  function submitFixed(f) {
    const p = $('.err', f), fail = (t, el) => { p.textContent = t; p.hidden = false; if (el) el.focus(); };
    const rows = [];
    for (const e of $$('.frow', f)) {
      const v = n => $(`[name=${n}]`, e), title = v('title').value.trim(), days = $$('[name=d]:checked', e).map(x => +x.value), a = v('start').value, b = v('end').value;
      if (!title) return fail('Donne un nom à chaque horaire.', v('title'));
      if (!days.length) return fail(`Choisis au moins un jour pour « ${title} ».`, v('d'));
      if (!a || !b || C.toMin(b) <= C.toMin(a)) return fail(`Vérifie les heures de « ${title} » : la fin doit être après le début.`, v('end'));
      const r = { title, cat: v('cat').value, days, start: a, dur: C.toMin(b) - C.toMin(a) };
      const old = e.dataset.id && C.getAct(state, e.dataset.id);
      if (old) { r.id = old.id; r.track = old.track; }
      rows.push(r);
    }
    const x = P.clash(rows);
    if (x) return fail(`« ${x[0].title} » et « ${x[1].title} » se chevauchent. Corrige l’un des deux.`);
    proposal = { rows, res: P.propose(state, rows, today) };
    const all = [...rows.map(r => Object.assign({ priority: 'fixe' }, r)), ...proposal.res.items.filter(i => i.track)];
    openDlg(`${head('Voici ta semaine')}
      ${proposal.res.unplaced.length ? `<p class="notice" style="margin:0"><b>Pas assez de place pour :</b> ${proposal.res.unplaced.map(u => `${esc(u.title)} (${C.fmtDur(u.dur)})`).join(', ')}. Ta semaine est déjà bien remplie, tu pourras les ajouter à la main.</p>` : ''}
      <ul class="plain">${DAYS.map((d, i) => { const l = all.filter(r => r.days.includes(i + 1)).sort((a, b) => a.start.localeCompare(b.start)); return `<li style="align-items:flex-start"><b style="width:44px">${d}</b><span class="grow">${l.length ? l.map(r => `<span class="num">${hm(r.start)}</span> ${r.priority === 'fixe' ? `<b>${esc(r.title)}</b>` : esc(r.title)}${r.priority === 'facultatif' ? ' <span class="muted">facultatif</span>' : ''}`).join('<br>') : 'Journée libre'}</span></li>`; }).join('')}</ul>
      <p class="muted">Remplace les séances proposées par l’application. Tes propres activités récurrentes, le passé et tout ce que tu as validé restent en place. Tu pourras encore tout modifier.</p>
      <div class="actions"><button class="btn btn-line" data-act="fixedBack">Changer mes horaires</button><button class="btn" data-act="fixedApply">Utiliser ce planning</button></div>`);
  }
  function applyPlan() {
    if (!proposal) return;
    const { rows, res } = proposal, n = new Date(); proposal = null; closeDlg();
    commit(s => P.apply(s, rows, res, today, n.getHours() * 60 + n.getMinutes()), [today], 'Ta semaine est organisée.');
  }

  // ---------- Petits éditeurs ----------
  const input = (name, label, value, attrs = '') => `<label class="field"><span>${label}</span><input name="${name}" value="${esc(value)}" ${attrs}></label>`;
  const catSelect = v => `<label class="field"><span>Catégorie</span><select name="cat">${state.categories.map(c => `<option value="${esc(c.id)}" ${c.id === v ? 'selected' : ''}>${esc(c.icon)} ${esc(c.name)}</option>`).join('')}</select></label>`;
  const foot = (key, act) => `<div class="actions">${key ? `<button type="button" class="btn btn-danger left" data-act="${act}" data-key="${esc(key)}">Supprimer</button>` : ''}<button type="button" class="btn btn-line" data-act="close">Annuler</button><button class="btn">Enregistrer</button></div>`;
  function projEditor(id) {
    const p = state.projects.find(x => x.id === id) || { name: '', cat: 'perso', current: 0, target: 100, unit: '%', step: 5 };
    openDlg(`<form data-form="project" data-key="${esc(id || '')}" class="stack" style="gap:16px">${head(id ? 'Modifier l’objectif' : 'Ajouter un objectif')}
      ${input('name', 'Nom de l’objectif', p.name, 'required maxlength="100"')}${catSelect(p.cat)}
      <label class="opt"><input type="checkbox" class="check" name="bySteps" ${p.bySteps ? 'checked' : ''}><span>Suivre avec des étapes à cocher</span></label>
      <fieldset class="cols c2" ${p.bySteps ? 'disabled hidden' : ''}>${input('current', 'Où j’en suis', p.current, 'type="number" step="any" min="0" required')}${input('target', 'Ce que je vise', p.target || '', 'type="number" step="any" min="0"')}${input('unit', 'Unité (%, €, livres…)', p.unit, 'maxlength="24"')}${input('step', 'Pas des boutons + et −', p.step, 'type="number" step="any" min="0.01" required')}</fieldset>
      ${id ? '' : '<p class="muted">Pour un objectif en heures par semaine (comme les 3 h d’anglais), modifie plutôt la catégorie dans l’onglet Objectifs.</p>'}${foot(id, 'projDel')}</form>`);
  }
  function habitEditor(id) {
    const h = state.habits.find(x => x.id === id) || { name: '', icon: '⭐', unit: '', target: 1, step: 1 };
    openDlg(`<form data-form="habit" data-key="${esc(id || '')}" class="stack" style="gap:16px">${head(id ? 'Modifier le suivi' : 'Ajouter un suivi quotidien')}
      <div class="cols c2">${input('name', 'Nom', h.name, 'required maxlength="40"')}${input('icon', 'Emoji', h.icon, 'maxlength="8"')}${input('target', 'Objectif par jour', h.target, 'type="number" step="any" min="0.01" required')}${input('unit', 'Unité', h.unit, 'maxlength="16"')}${h.source ? '' : input('step', 'Pas des boutons + et −', h.step, 'type="number" step="any" min="0.01" required')}</div>
      <label class="opt"><input type="checkbox" class="check" name="max" ${h.max ? 'checked' : ''}><span>C’est un maximum (affiché comme simple repère)</span></label>${h.source === 'meals' ? '<p class="muted">Les besoins varient beaucoup d’une personne à l’autre. Fais valider ce repère par un professionnel de santé.</p>' : ''}${foot(id, 'habitDel')}</form>`);
  }
  function catEditor(id) {
    const c = state.categories.find(x => x.id === id) || { name: '', icon: '⭐', color: '#1FB5BF', goal: 0 };
    openDlg(`<form data-form="category" data-key="${esc(id || '')}" class="stack" style="gap:16px">${head(id ? 'Modifier la catégorie' : 'Ajouter une catégorie')}
      ${input('name', 'Nom', c.name, 'required maxlength="40"')}<div class="cols">${input('icon', 'Emoji', c.icon, 'maxlength="8"')}${input('color', 'Couleur', color(c.color), 'type="color"')}${input('goal', 'Heures par semaine', c.goal / 60 || '', 'type="number" min="0" max="168" step="any" placeholder="aucun"')}</div>
      <label class="opt"><input type="checkbox" class="check" name="askDetail" ${c.askDetail ? 'checked' : ''}><span>Me rappeler de préciser le contenu de chaque séance</span></label>${foot(id && state.categories.length > 1 ? id : '', 'catDel')}</form>`);
  }
  async function catDelete(id) {
    const used = state.activities.some(a => a.cat === id || Object.values(a.overrides).some(o => o.cat === id));
    const rest = state.categories.filter(c => c.id !== id);
    const r = await ask('Supprimer « ' + cat(id).name + ' » ?', used ? 'Ses activités seront rangées dans une autre catégorie.' : '', [['ok', 'Supprimer', 'btn-danger']],
      used ? `<label class="field"><span>Ranger les activités dans</span><select name="to">${rest.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></label>` : '');
    if (!r) return;
    const to = r.data.to || rest[0].id;
    closeDlg();
    commit(s => {
      for (const a of s.activities) { if (a.cat === id) a.cat = to; for (const o of Object.values(a.overrides)) if (o.cat === id) o.cat = to; }
      for (const p of s.projects) if (p.cat === id) p.cat = to;
      for (const h of s.habits) if (h.source === 'cat:' + id) h.source = 'cat:' + to;
      s.categories = s.categories.filter(c => c.id !== id);
    }, [], 'Catégorie supprimée.');
  }
  async function askNumber(title, label, value, attrs = '') {
    const r = await ask(title, '', [['ok', 'Enregistrer', 'btn-main']], `<label class="field"><span>${esc(label)}</span><input type="number" name="n" value="${value}" min="0" step="any" required inputmode="decimal" ${attrs}></label>`);
    return r ? Math.max(0, +r.data.n) : null;
  }
  function dayDialog(d) {
    const l = occs(d);
    openDlg(`${head(long(d))}${l.length ? `<ul class="plain">${l.map(o => `<li>${o.track ? `<input type="checkbox" class="check" data-act="toggle" data-key="${esc(o.key)}" data-day="${d}" ${o.done ? 'checked' : ''} aria-label="Terminée : ${esc(o.title)}">` : '<span style="width:26px"></span>'}<span class="grow ${o.done ? 'is-done' : ''}"><button class="link t" data-act="open" data-key="${esc(o.key)}">${o.milestone ? STAR : ''}${icoCat(cat(o.cat), 'in')}${esc(o.title)}</button><br><span class="muted">${times(o)}${o.track ? ', ' + PRIO[o.priority].name.toLowerCase() : ''}</span></span></li>`).join('')}</ul>` : '<p class="muted">Rien de prévu ce jour-là.</p>'}
      <div class="actions"><button class="btn btn-soft" data-act="new" data-date="${d}">+ Ajouter ce jour-là</button><button class="btn" data-act="goDay" data-arg="${d}">Ouvrir la journée</button></div>`);
  }
  function settings() {
    openDlg(`<form data-form="settings" class="stack" style="gap:16px">${head('Réglages et sauvegarde')}${input('name', 'Ton prénom', state.name, 'required maxlength="30"')}
      <fieldset><legend>Tu es… (change le style de l’application)</legend>${sexes(state.sexe).replaceAll(' required', '')}</fieldset>
      <div class="actions"><button class="btn">Enregistrer</button></div></form>
      <div class="stack" style="gap:10px"><h3>Sauvegarde</h3><p class="muted">Tout est enregistré automatiquement dans ce navigateur, sur cet appareil. Une fois par semaine, l’application te propose d’en garder une copie ailleurs.<br><b>${state.lastExport ? 'Dernière copie : ' + long(state.lastExport) : 'Aucune copie pour l’instant.'}</b></p>
      <div class="actions" style="justify-content:flex-start"><button class="btn btn-soft" data-act="export">Exporter mes données</button><button class="btn btn-line" data-act="import">Importer un fichier</button><button class="btn btn-danger" data-act="reset">Tout remettre à zéro</button></div></div>
      <div class="stack" style="gap:10px"><h3>Rappels</h3><p class="muted">L’agenda de ton téléphone peut te prévenir avant tes séances.${state.calendar ? `<br><b>Rappels créés jusqu’au ${long(state.calendar.until)}</b>` : ''}</p>
      <div class="actions" style="justify-content:flex-start"><button class="btn btn-soft" data-act="calDlg">Recevoir des rappels</button></div></div>`);
  }
  // Au téléphone : menu de partage (Fichiers, messagerie…). Ailleurs : téléchargement.
  async function exportData() {
    const text = JSON.stringify(Object.assign({}, state, { lastExport: today }), null, 1), name = `mon-planning-${today}`;
    // certains téléphones refusent de partager un .json
    if (!await giveFile(text, name, [['json', 'application/json'], ['txt', 'text/plain']])) return;
    state.lastExport = today; save(); closeDlg(); render(); toast('Copie de ton planning créée.');
  }
  // Renvoie false si la personne a refermé le menu de partage.
  async function giveFile(text, name, formats) {
    if (navigator.canShare && window.matchMedia('(pointer: coarse)').matches) {
      for (const [ext, type] of formats) {
        const files = [new File([text], `${name}.${ext}`, { type })];
        if (!navigator.canShare({ files })) continue;
        try { await navigator.share({ files }); return true; }
        catch (e) { if (e.name === 'AbortError') return false; break; }
      }
    }
    const [ext, type] = formats[0], a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = `${name}.${ext}`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    return true;
  }

  // ---------- Rappels par l'agenda du téléphone ----------
  function calendarDlg() {
    const c = state.calendar || { level: 'important', alarm: 15 }, active = state.calendar && c.until >= today;
    const opt = (v, t, cur) => `<option value="${v}" ${String(cur) === String(v) ? 'selected' : ''}>${t}</option>`;
    openDlg(`<form data-form="calendar" class="stack" style="gap:16px">${head('Recevoir des rappels')}
      <p>L’application crée un fichier avec tes 4 prochaines semaines. Ajoute-le à l’agenda de ton téléphone : c’est lui qui te préviendra.</p>
      <div class="stack" style="gap:12px"><label class="field"><span>Pour quelles séances</span><select name="level">${opt('fixe', 'Obligations fixes', c.level)}${opt('important', 'Fixes et importantes', c.level)}${opt('tout', 'Toutes', c.level)}</select></label>
      <label class="field"><span>Me prévenir</span><select name="alarm">${opt(0, 'à l’heure pile', c.alarm)}${[10, 15, 30].map(n => opt(n, n + ' min avant', c.alarm)).join('')}${opt(60, '1 h avant', c.alarm)}</select></label></div>
      ${active ? `<fieldset class="stack" style="gap:8px"><legend>Tu as déjà des rappels jusqu’au ${long(c.until)}</legend>
        <label class="opt"><input type="radio" name="from" value="next" checked><span>Ajouter seulement la suite</span></label>
        <label class="opt"><input type="radio" name="from" value="all"><span>Tout refaire, car mon planning a changé. Supprime d’abord les anciens rappels de ton agenda, sinon ils seront en double.</span></label></fieldset>` : ''}
      <p class="muted">Si l’agenda te le propose, range ces séances dans un calendrier à part : ce sera plus simple de les remplacer. Un changement fait ici ensuite n’est pas reporté dans l’agenda. Google Agenda peut utiliser son propre délai de rappel.</p>
      <p id="calCount" role="status"></p><div class="actions"><button type="button" class="btn btn-line" data-act="close">Annuler</button><button class="btn">Créer le fichier</button></div></form>`);
    syncCalendar();
  }
  function calendarOpts(f) {
    const from = f.from && f.from.value === 'next' ? C.addDays(state.calendar.until, 1) : today;
    return { from, until: C.addDays(from, 27), level: f.level.value, alarm: +f.alarm.value, today, nowMin: nowMin(today) };
  }
  function syncCalendar() {
    const f = $('[data-form=calendar]', dlg), o = calendarOpts(f), n = Cal.select(state, o).length;
    $('#calCount').innerHTML = n ? `<b>${n} séance${n > 1 ? 's' : ''}</b>, du ${long(o.from)} au ${long(o.until)}.` : 'Aucune séance avec un horaire sur cette période.';
    $('button.btn:not([type=button])', f).disabled = !n;
  }
  async function submitCalendar(f) {
    const o = calendarOpts(f), file = Cal.build(state, o);
    if (!file.count || !await giveFile(file.text, `mes-rappels-${o.from}`, [['ics', 'text/calendar']])) return;
    state.calendar = { until: o.until, level: o.level, alarm: o.alarm };
    save(); closeDlg(); render(); toast('Fichier créé. Ouvre-le pour l’ajouter à ton agenda.');
  }
  function importData() {
    const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,.txt,application/json,text/plain';
    i.onchange = async () => {
      let s; try { s = JSON.parse(await i.files[0].text()); } catch (e) { s = null; }
      if (!valid(s)) return ask('Fichier non reconnu', 'Ce fichier n’est pas une sauvegarde du planning. Rien n’a été modifié.', []);
      const r = await ask('Remplacer les données actuelles ?', 'Le contenu du fichier remplacera tout ce qui est dans l’application.', [['ok', 'Remplacer', 'btn-danger']]);
      if (!r) return;
      closeDlg(); const before = JSON.stringify(state);
      state = normalise(s); C.archiveReviews(state, today); save(); render(); undoData = before; toast('Données importées.', true);
    };
    i.click();
  }

  // ---------- Actions ----------
  const setLog = (s, id, v, d = ui.date) => { (s.logs[id] || (s.logs[id] = {}))[d] = Math.round(Math.max(0, v) * 100) / 100; };
  const ACT = {
    view: e => { if (e.arg === 'jour' && ui.view === 'jour') ui.date = today; go(e.arg); },
    nav: e => {
      const n = +e.arg;
      ui.date = ui.view === 'jour' ? C.addDays(ui.date, n) : ui.view === 'semaine' ? C.addDays(ui.date, 7 * n) : C.addMonths(ui.date, ui.view === 'annee' ? 12 * n : n);
      render();
    },
    today: () => { ui.date = today; render(); showMonth(); },
    goDay: e => { closeDlg(); go('jour', e.arg); },
    goMonth: e => go('mois', e.arg),
    goWeek: e => { ui.date = e.arg; ui.weekTab = 'bilan'; render(); },
    weekTab: e => { ui.weekTab = e.arg; render(); },
    new: e => editor(null, { date: e.date || (ui.view === 'jour' || ui.view === 'mois' && ui.date.slice(0, 7) !== today.slice(0, 7) ? ui.date : today) }),
    open: e => { const o = C.getOcc(state, e.key); if (o) editor(o, {}, e.arg); },
    editSeries: e => editSeries(e.arg),
    close: closeDlg,
    delete: deleteActivity,
    toggle: e => {
      const o = C.getOcc(state, e.key);
      if (!o) return;
      commit(s => C.setDone(s, e.key, !o.done), [o.date]);
      if (e.day) dayDialog(e.day); else closeDlg();
    },
    minutes: async e => {
      const o = C.getOcc(state, e.key); if (!o || !o.done) return;
      const n = await askNumber('Durée réellement effectuée', 'Minutes', o.done.minutes, 'max="1440"');
      if (n !== null) { closeDlg(); commit(s => C.setDone(s, e.key, true, n), [o.date]); }
    },
    postpone: e => postponeDlg(e.key),
    sort: e => sortDlg(e.arg), selectAll: () => { const b = $$('[name=k]', dlg), on = b.some(x => !x.checked); b.forEach(x => { x.checked = on; }); syncSort(); },
    sortDrop: () => submitSort($('form', dlg), 'drop'),
    fixedDlg: () => fixedDlg(), fixedAdd: () => { $('#rows', dlg).insertAdjacentHTML('beforeend', fixedRow({ title: '', cat: 'travail', days: [], start: '09:00', dur: 180 })); $('#rows > :last-child [name=title]', dlg).focus(); },
    fixedDel: (e, el) => el.closest('.frow').remove(), fixedApply: applyPlan, fixedBack: () => fixedDlg(proposal.rows),
    backupLater: () => { state.backupSnooze = C.addDays(today, 1); save(); render(); },
    drop: e => { const o = C.getOcc(state, e.key); if (o) commit(s => C.drop(s, e.key), [o.date], 'Tâche supprimée.'); },
    fixedOk: () => commit(s => { s.fixedChecked = true; }),
    habit: e => { const h = state.habits.find(x => x.id === e.key); commit(s => setLog(s, h.id, C.habitValue(s, h, ui.date) + h.step * +e.arg)); },
    habitSet: async e => {
      const h = state.habits.find(x => x.id === e.key), n = await askNumber(h.name, `Valeur du jour (${h.unit})`, C.habitValue(state, h, ui.date));
      if (n !== null) commit(s => setLog(s, h.id, n));
    },
    mealDel: e => commit(s => { s.meals[ui.date] = s.meals[ui.date].filter(m => m.id !== e.key); }, [], 'Repas supprimé.'),
    quick: e => quick(e.arg), soirDlg,
    qDay: e => { fiche.date = e.arg; quickRender(); }, qSlot: e => { fiche.slot = e.arg; quickRender(); },
    qDone: e => { const o = C.getOcc(state, e.key); if (o) note(s => C.setDone(s, e.key, !o.done), [o.date]); },
    qLog: e => note(s => setLog(s, e.key, +e.arg, fiche.date)),
    qExact: async e => {
      const h = state.habits.find(x => x.id === e.key), n = await askNumber(h.name, `Valeur du jour (${h.unit})`, C.habitValue(state, h, fiche.date));
      if (n !== null) note(s => setLog(s, h.id, n, fiche.date));
    },
    qTrack: e => { const [name, icon, unit, target, step] = SUIVIS.find(x => x[0] === e.arg); note(s => { s.habits.push({ id: C.uid(), name, icon, unit, target, step }); }); },
    qMeal: e => note(addMeal('repas ' + TAILLES[e.arg], REPAS[fiche.slot][e.arg], true)),
    qSame: e => { const m = Object.values(state.meals).flat().find(x => x.id === e.key); if (m) note(addMeal(m.text, m.kcal)); },
    qMealDel: e => note(s => { s.meals[fiche.date] = s.meals[fiche.date].filter(m => m.id !== e.key); }),
    qPlus: e => { fiche.amount = +e.arg ? cents(fiche.amount + +e.arg) : 0; quickRender(); },
    qAmount: async () => { const n = await askNumber('Montant de la dépense', 'En euros', fiche.amount || ''); if (n !== null) { fiche.amount = cents(n); quickRender(); } },
    qSpend: e => {
      const amount = e.key ? +e.key : fiche.amount; if (!amount) return;
      if (!e.key) fiche.amount = 0;
      note(s => { (s.expenses[fiche.date] || (s.expenses[fiche.date] = [])).push({ id: C.uid(), cat: e.arg, amount }); });
    },
    spentDel: e => { const fn = s => { s.expenses[e.date] = s.expenses[e.date].filter(x => x.id !== e.key); }; if (dlg.open) note(fn); else commit(fn, [], 'Dépense supprimée.'); },
    budget: async () => { const n = await askNumber('Mon budget du mois', 'En euros (0 pour ne pas en avoir)', state.budget || ''); if (n !== null) note(s => { s.budget = cents(n); }); },
    proj: e => commit(s => { const p = s.projects.find(x => x.id === e.key); p.current = Math.round(Math.max(0, p.current + p.step * +e.arg) * 100) / 100; }),
    step: e => commit(s => { const x = s.projects.find(p => p.id === e.key).steps.find(x => x.id === e.arg); x.done = !x.done; }),
    stepDel: e => commit(s => { const p = s.projects.find(p => p.id === e.key); p.steps = p.steps.filter(x => x.id !== e.arg); }, [], 'Étape supprimée.'),
    calDlg: calendarDlg, calStop: () => commit(s => { delete s.calendar; }),
    projEdit: e => projEditor(e.key), habitEdit: e => habitEditor(e.key), catEdit: e => catEditor(e.key),
    projDel: e => { closeDlg(); commit(s => { s.projects = s.projects.filter(p => p.id !== e.key); }, [], 'Objectif supprimé.'); },
    habitDel: e => { closeDlg(); commit(s => { s.habits = s.habits.filter(h => h.id !== e.key); }, [], 'Suivi supprimé.'); },
    catDel: e => catDelete(e.key),
    dayDlg: e => dayDialog(e.arg),
    settings, export: exportData, import: importData,
    reset: async () => {
      const r = await ask('Tout remettre à zéro ?', 'Tes activités, validations et bilans seront effacés. L’application repartira vide et te redemandera ton prénom et ton style.', [['ok', 'Tout effacer', 'btn-danger']]);
      if (!r) return;
      closeDlg(); const before = JSON.stringify(state); state = Seed.create(today); save(); go('jour', today); undoData = before; toast('Planning remis à zéro.', true);
    },
    theme: () => { state.theme = themeOf(state.sexe) === 'sombre' ? 'clair' : 'sombre'; save(); dress(state.sexe); }, // sans redessiner : une saisie en cours est gardée
    undo: () => { if (!undoData) return; const theme = state.theme; state = JSON.parse(undoData); state.theme = theme; undoData = null; save(); render(); toast('C’est annulé.'); }
  };

  const FORM = {
    activity: submitActivity,
    sort: (f, by) => submitSort(f, by && by.value), fixed: submitFixed,
    meal: f => {
      const m = { id: C.uid(), slot: f.slot.value, text: f.text.value.trim(), kcal: Math.max(0, +f.kcal.value || 0) };
      if (m.text) commit(s => { (s.meals[ui.date] || (s.meals[ui.date] = [])).push(m); });
    },
    step: f => {
      const id = f.dataset.key, text = f.elements.text.value.trim();
      if (!text) return;
      commit(s => { const p = s.projects.find(x => x.id === id); (p.steps || (p.steps = [])).push({ id: C.uid(), text, done: false }); });
      const next = $$('[data-form=step]').find(x => x.dataset.key === id); // pour enchaîner les étapes
      if (next) next.elements.text.focus({ preventScroll: true });
    },
    calendar: submitCalendar,
    qMeal: f => { const x = f.elements.text.value.trim(); if (!x) return; f.elements.text.value = ''; note(addMeal(x, REPAS[fiche.slot][1])); },
    soir: async f => {
      const h = f.elements.heure.value, from = C.toMin(h) > nowMin(today) ? today : C.addDays(today, 1);
      if (!await giveFile(Cal.soir(h, from), 'remplir-ma-journee', [['ics', 'text/calendar']])) return;
      state.soir = h; save(); closeDlg(); toast('Rappel créé. Ouvre le fichier pour l’ajouter à ton agenda.');
    },
    project: f => save1(f, 'projects', { name: f.elements.name.value.trim(), cat: f.cat.value, current: +f.current.value, target: +f.elements.target.value || 0, unit: f.unit.value.trim(), step: +f.step.value || 1, bySteps: f.bySteps.checked }),
    habit: f => {
      const v = { name: f.elements.name.value.trim(), icon: f.icon.value.trim(), target: +f.elements.target.value, unit: f.unit.value.trim(), max: f.max.checked };
      if (f.step) v.step = +f.step.value;
      save1(f, 'habits', v);
    },
    category: f => save1(f, 'categories', { name: f.elements.name.value.trim(), icon: f.icon.value.trim(), color: f.color.value, goal: Math.round(+f.goal.value * 60) || 0, askDetail: f.askDetail.checked }),
    hello: f => {
      const n = f.elements.name.value.trim();
      if (!n) { f.elements.name.value = ''; f.elements.name.focus(); return; }
      commit(s => { s.name = n; s.sexe = f.elements.sexe.value; Seed.accorde(s); }); window.scrollTo(0, 0); $('#main').focus({ preventScroll: true });
    },
    settings: f => { const n = f.elements.name.value.trim(); const x = f.elements.sexe.value; closeDlg(); if (n) commit(s => { s.name = n; if (x) { s.sexe = x; Seed.accorde(s); } }); }
  };
  function save1(f, list, v) {
    const id = f.dataset.key; if (!v.name) return;
    closeDlg();
    commit(s => { if (id) Object.assign(s[list].find(x => x.id === id), v); else s[list].push(Object.assign({ id: C.uid() }, v)); }, [], 'Enregistré.');
  }

  let suppressClick = false, downOn = null;
  document.addEventListener('pointerdown', e => { downOn = e.target; }, true);
  document.addEventListener('click', e => {
    if (suppressClick) { suppressClick = false; e.preventDefault(); e.stopPropagation(); return; }
    if (e.target === dlg) { if (downOn === dlg) closeDlg(); return; }
    const el = e.target.closest('[data-act]');
    if (el) { if (ACT[el.dataset.act]) ACT[el.dataset.act](Object.assign({}, el.dataset), el); return; }
    const col = e.target.closest('.col'); // clic sur un créneau vide : nouvelle activité à cette heure
    if (col) {
      const m = Math.floor(((e.clientY - col.getBoundingClientRect().top) / +col.dataset.ppm + +col.dataset.h0 * 60) / 30) * 30;
      editor(null, { date: col.dataset.drop, start: C.toHM(Math.min(m, 1380)) });
    }
  }, true);
  document.addEventListener('submit', e => { const n = e.target.dataset.form; if (n) { e.preventDefault(); FORM[n](e.target, e.submitter); } });
  document.addEventListener('input', e => {
    const q = e.target.dataset.q; // le curseur bouge : la valeur suit, l'enregistrement se fait au relâchement
    if (q) { const v = +e.target.value; e.target.style.setProperty('--p', v / e.target.max * 100 + '%'); $('[data-v]', e.target.closest('.qrow')).textContent = q === 'amount' ? eur(v) : nf(v); return; }
    if (e.target.form && e.target.form.dataset.form === 'activity') onEditorInput(e); });
  document.addEventListener('change', e => {
    if (e.target.name === 'sexe' && e.target.closest('.hello')) { // la page s'adapte, puis demande le prénom
      dress(e.target.value); $('.suite').hidden = false;
      // à la souris, on peut écrire tout de suite ; au doigt, le clavier ne vient pas cacher le nouveau style
      if (window.matchMedia('(pointer: fine)').matches && !e.target.matches(':focus-visible')) $('.hello [name=name]').focus();
    }
    const q = e.target.dataset.q, v = +e.target.value, key = e.target.dataset.key;
    if (q === 'habit') note(s => setLog(s, key, v, fiche.date));
    if (q === 'kcal') note(s => { s.meals[fiche.date].find(m => m.id === key).kcal = v; });
    if (q === 'amount') { fiche.amount = v; quickRender(); }
    if (e.target.name === 'k') syncSort();
    if (e.target.name === 'bySteps') { const x = $('fieldset', e.target.form); x.disabled = x.hidden = e.target.checked; }
    if (e.target.form && e.target.form.dataset.form === 'calendar') syncCalendar();
    if (e.target.dataset.change === 'goWeek') ACT.goWeek({ arg: e.target.value }); });

  // ---------- Glisser-déposer (souris, et appui long au doigt) ----------
  let drag = null;
  document.addEventListener('pointerdown', e => {
    if (e.button !== 0 || drag) return;
    suppressClick = false;
    const el = e.target.closest('[data-drag]');
    if (!el) return;
    const r = el.getBoundingClientRect();
    drag = { el, key: el.dataset.drag, id: e.pointerId, x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, r, touch: e.pointerType !== 'mouse', resize: !!e.target.closest('[data-resize]'), on: false };
    if (drag.touch && !drag.resize) drag.timer = setTimeout(() => { if (drag) begin(); }, 350);
  });
  function begin() {
    drag.on = true; drag.occ = C.getOcc(state, drag.key);
    if (!drag.occ) { drag = null; return; }
    document.body.classList.add('dragging');
    if (drag.touch && navigator.vibrate) navigator.vibrate(15);
    if (drag.resize) return;
    const g = drag.ghost = drag.el.cloneNode(true);
    g.classList.add('ghost'); g.removeAttribute('data-drag');
    Object.assign(g.style, { left: drag.r.left + 'px', top: drag.r.top + 'px', width: drag.r.width + 'px', height: drag.r.height + 'px' });
    document.body.append(g); drag.el.classList.add('drag-src');
  }
  document.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const far = Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 6;
    if (!drag.on) {
      if (!far) return;
      if (drag.touch && !drag.resize) { clearTimeout(drag.timer); drag = null; return; } // c'est un défilement
      begin(); if (!drag) return;
    }
    drag.last = e; track(e);
  });
  function track(e) {
    if (drag.resize) {
      const col = drag.el.closest('.col'), ppm = +col.dataset.ppm;
      const start = C.toMin(drag.occ.start);
      const end = Math.round(((e.clientY - col.getBoundingClientRect().top) / ppm + +col.dataset.h0 * 60) / 15) * 15;
      drag.dur = Math.max(15, Math.min(end, 1425) - start);
      drag.el.style.height = drag.dur * ppm - 2 + 'px';
      const t = $('time', drag.el); if (t) t.textContent = times(Object.assign({}, drag.occ, { dur: drag.dur }));
      return;
    }
    drag.ghost.style.left = e.clientX - drag.dx + 'px'; drag.ghost.style.top = e.clientY - drag.dy + 'px';
    if (e.clientY < 90) window.scrollBy(0, -12); else if (e.clientY > innerHeight - 70) window.scrollBy(0, 12);
    const sc = $('[data-keep="week"]');
    if (sc) { const b = sc.getBoundingClientRect(); if (e.clientX > b.right - 30) sc.scrollLeft += 12; else if (e.clientX < b.left + 30) sc.scrollLeft -= 12; }
    clearMarks();
    const under = document.elementFromPoint(e.clientX, e.clientY), zone = under && under.closest('[data-drop]');
    drag.drop = null;
    if (!zone) return;
    drag.drop = { date: zone.dataset.drop };
    if (zone.classList.contains('col')) {
      const ppm = +zone.dataset.ppm, h0 = +zone.dataset.h0 * 60;
      let m = Math.round(((e.clientY - drag.dy - zone.getBoundingClientRect().top) / ppm + h0) / 15) * 15;
      m = Math.max(0, Math.min(m, 1425 - drag.occ.dur));
      drag.drop.start = C.toHM(m);
      const s = document.createElement('div'); s.className = 'slot'; s.textContent = hm(drag.drop.start);
      s.style.top = (m - h0) * ppm + 'px'; s.style.height = Math.max(18, drag.occ.dur * ppm) + 'px'; zone.append(s);
    } else { zone.classList.add('drop-on'); if ('untimed' in zone.dataset) drag.drop.start = null; }
  }
  const clearMarks = () => { $$('.slot').forEach(x => x.remove()); $$('.drop-on').forEach(x => x.classList.remove('drop-on')); };
  function endDrag(cancel) {
    if (!drag) return;
    const d = drag; drag = null; clearTimeout(d.timer);
    if (!d.on) return;
    document.body.classList.remove('dragging'); clearMarks();
    if (d.ghost) d.ghost.remove(); d.el.classList.remove('drag-src');
    if (cancel) return render();
    suppressClick = true; setTimeout(() => { suppressClick = false; }, 60);
    const ch = {};
    if (d.resize) { if (d.dur && d.dur !== d.occ.dur) ch.dur = d.dur; }
    else if (d.drop) {
      if (d.drop.date !== d.occ.date) ch.date = d.drop.date;
      if ('start' in d.drop && d.drop.start !== d.occ.start) ch.start = d.drop.start;
    }
    if (!Object.keys(ch).length) return render();
    drop(d.occ, ch, d.resize ? 'Durée modifiée.' : 'Activité déplacée.');
  }
  async function drop(occ, ch, msg) {
    let scope = 'one';
    if (occ.recurring) { scope = await askScope(ch.dur ? 'Modifier' : 'Déplacer'); if (!scope) return render(); }
    applyChange(occ, ch, scope, msg);
  }
  document.addEventListener('pointerup', e => { if (drag && e.pointerId === drag.id) endDrag(false); });
  document.addEventListener('pointercancel', () => endDrag(true));
  document.addEventListener('touchmove', e => { if (drag && drag.on) e.preventDefault(); }, { passive: false });
  document.addEventListener('contextmenu', e => { if (e.target.closest('[data-drag]') && drag && drag.touch) e.preventDefault(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && drag && drag.on) endDrag(true); });

  // ---------- Vie de l'application ----------
  window.addEventListener('storage', e => { // autre onglet ouvert : on reste synchronisé
    if (e.key !== KEY || !e.newValue) return;
    try { const s = JSON.parse(e.newValue); if (valid(s)) { state = normalise(s); undoData = null; $('#toast').innerHTML = ''; render(); } } catch (x) { /* ignoré */ }
  });
  function tick() {
    const d = C.localDate();
    if (d !== today) {
      const follow = ui.date === today; today = d; if (follow) ui.date = d;
      if (C.archiveReviews(state, today)) save();
      if (!dlg.open && !drag) render();
      return;
    }
    const typing = document.activeElement && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName) && document.activeElement.type !== 'checkbox';
    if (ui.view === 'jour' && ui.date === today && !dlg.open && !askDlg.open && !drag && !typing) render();
  }
  setInterval(tick, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { tick(); refreshApp(); } });
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  C.archiveReviews(state, today);
  save();
  render();

  // ---------- Mises à jour ----------
  // Une application installée peut rester ouverte des jours : on cherche une nouvelle version à chaque retour,
  // et on ne recharge que si rien n'est en cours de saisie.
  let registration = null, newVersion = false;
  function refreshApp() {
    if (!newVersion) { if (registration) registration.update().catch(() => {}); return; }
    if (!dlg.open && !askDlg.open && !drag && !$$('#main input:not([type=checkbox])').some(i => i.value)) location.reload();
  }
  if (location.protocol !== 'file:' && 'serviceWorker' in navigator) {
    const sw = navigator.serviceWorker;
    if (sw.controller) sw.addEventListener('controllerchange', () => { newVersion = true; });
    sw.register('sw.js').then(r => { registration = r; }).catch(e => console.warn(e));
  }
})();
