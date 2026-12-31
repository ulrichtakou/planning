/* Logique du planning : dates, récurrences, validations, reports, bilans.
   Aucune dépendance à l'interface, pour pouvoir être testée avec Node.

   Source de données unique (state) :
   - activities : une ligne par activité ponctuelle OU par série récurrente.
     Les occurrences ne sont jamais stockées : elles sont calculées à la volée,
     donc elles ne peuvent pas se dupliquer.
   - activity.overrides[dateOrigine] : ce qui change pour UNE occurrence.
   - done[clé] : séances réellement validées (clé = "id|dateOrigine" ou "id|once").
*/
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Core = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- Dates (chaînes AAAA-MM-JJ, calcul en UTC : insensible à l'heure d'été) ----------
  const DAY = 86400000;
  const pad = n => String(n).padStart(2, '0');
  const toUTC = d => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
  const fromUTC = t => new Date(t).toISOString().slice(0, 10);
  const addDays = (d, n) => fromUTC(toUTC(d) + n * DAY);
  const diffDays = (a, b) => Math.round((toUTC(b) - toUTC(a)) / DAY);
  const dow = d => ((new Date(toUTC(d)).getUTCDay() + 6) % 7) + 1; // 1 = lundi … 7 = dimanche
  const weekStart = d => addDays(d, 1 - dow(d));
  const monthStart = d => d.slice(0, 8) + '01';
  const daysInMonth = d => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7), 0)).getUTCDate();
  const monthEnd = d => d.slice(0, 8) + pad(daysInMonth(d));
  const addMonths = (d, n) => {
    const t = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1 + n, 1));
    return t.toISOString().slice(0, 10);
  };
  const localDate = (dt = new Date()) => `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
  const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && fromUTC(toUTC(s)) === s;
  const range = (from, to) => { const r = []; for (let d = from; d <= to; d = addDays(d, 1)) r.push(d); return r; };

  // ---------- Heures ----------
  const toMin = h => +h.slice(0, 2) * 60 + +h.slice(3, 5);
  const toHM = m => pad(Math.floor(m / 60)) + ':' + pad(m % 60);
  // Espaces insécables (\u00a0) : une heure n'est jamais coupée en fin de ligne.
  const fmtDur = m => {
    m = Math.round(m);
    const h = Math.floor(m / 60), r = m % 60;
    if (!h) return r + '\u00a0min';
    return h + '\u00a0h' + (r ? '\u00a0' + pad(r) : '');
  };

  let counter = 0;
  const uid = () => 'a' + Date.now().toString(36) + (counter++).toString(36) + Math.random().toString(36).slice(2, 6);
  const clone = o => JSON.parse(JSON.stringify(o));

  // ---------- Occurrences ----------
  const FIELDS = ['title', 'cat', 'priority', 'start', 'dur', 'track', 'goal', 'milestone', 'detail'];

  function matches(act, d) {
    const r = act.recur;
    if (!r || d < act.date || (r.until && d > r.until)) return false;
    if (r.freq === 'monthly') {
      const want = Math.min(+act.date.slice(8, 10), daysInMonth(d));
      return +d.slice(8, 10) === want;
    }
    if (!r.days.includes(dow(d))) return false;
    const every = r.every || 1;
    return every === 1 || (diffDays(weekStart(act.date), weekStart(d)) / 7) % every === 0;
  }

  function build(state, act, orig) {
    const key = act.id + '|' + (act.recur ? orig : 'once');
    const o = (act.recur && act.overrides && act.overrides[orig]) || {};
    const occ = { key, id: act.id, orig, date: o.date || orig, recurring: !!act.recur };
    for (const f of FIELDS) occ[f] = f in o ? o[f] : act[f];
    occ.done = state.done[key] || null;
    return occ;
  }

  function occurrences(state, from, to) {
    const out = [];
    for (const act of state.activities) {
      if (!act.recur) {
        if (act.date >= from && act.date <= to) out.push(build(state, act, act.date));
        continue;
      }
      const ov = act.overrides || {};
      for (let d = from < act.date ? act.date : from; d <= to; d = addDays(d, 1)) {
        if (act.recur.until && d > act.recur.until) break;
        if (matches(act, d) && !ov[d]) out.push(build(state, act, d));
      }
      for (const orig in ov) {
        if (ov[orig].deleted || !matches(act, orig)) continue;
        const occ = build(state, act, orig);
        if (occ.date >= from && occ.date <= to) out.push(occ);
      }
    }
    return out.sort(byTime);
  }
  const byTime = (a, b) => a.date.localeCompare(b.date) ||
    (a.start || '99').localeCompare(b.start || '99') || a.title.localeCompare(b.title);

  function getOcc(state, key) {
    const i = key.lastIndexOf('|');
    const act = state.activities.find(a => a.id === key.slice(0, i));
    if (!act) return null;
    const orig = act.recur ? key.slice(i + 1) : act.date;
    if (act.recur && (!matches(act, orig) || (act.overrides[orig] || {}).deleted)) return null;
    return build(state, act, orig);
  }
  const getAct = (state, id) => state.activities.find(a => a.id === id);

  // ---------- Modifications ----------
  function pick(src) {
    const o = {};
    for (const f of FIELDS) if (f in src) o[f] = src[f];
    return o;
  }

  function addActivity(state, data) {
    const act = Object.assign({ title: 'Sans titre', cat: 'perso', priority: 'important', start: null, dur: 60,
      track: true, goal: true, milestone: false, detail: '' }, pick(data));
    act.id = uid();
    act.date = data.date;
    act.recur = data.recur ? clone(data.recur) : null;
    act.overrides = {};
    if (act.recur && act.recur.freq === 'weekly') alignStart(act);
    state.activities.push(act);
    return act;
  }
  // La série commence à la première date qui correspond réellement aux jours choisis.
  function alignStart(act) {
    for (let i = 0; i < 7 && !act.recur.days.includes(dow(act.date)); i++) act.date = addDays(act.date, 1);
  }

  // Une séance validée survit à tout changement de série : elle devient une activité ponctuelle.
  function keepDone(state, occ) {
    const act = { id: uid(), date: occ.date, recur: null, overrides: {} };
    for (const f of FIELDS) act[f] = occ[f];
    state.activities.push(act);
    state.done[act.id + '|once'] = state.done[occ.key];
    delete state.done[occ.key];
  }

  /* scope : 'one' (cette occurrence) ou 'future' (celle-ci et les suivantes).
     changes : champs + date + (recur, seulement en 'future' ou pour une activité ponctuelle). */
  function updateOcc(state, key, changes, scope) {
    const occ = getOcc(state, key);
    if (!occ) return null;
    const act = getAct(state, occ.id);

    if (!act.recur) {
      Object.assign(act, pick(changes));
      if (changes.date) act.date = changes.date;
      if (changes.recur) {
        const day = act.date;
        act.recur = clone(changes.recur);
        act.overrides = {};
        if (act.recur.freq === 'weekly') alignStart(act);
        const d = state.done[key];
        if (d) {
          delete state.done[key];
          if (matches(act, day)) state.done[act.id + '|' + day] = d;
          else { // la séance validée n'est pas sur un jour de la nouvelle série : on la conserve à part
            const k = Object.assign(clone(act), { id: uid(), date: day, recur: null, overrides: {} });
            state.activities.push(k);
            state.done[k.id + '|once'] = d;
          }
        }
      }
      return act.id;
    }

    if (scope !== 'future') {
      const ov = Object.assign({}, act.overrides[occ.orig], pick(changes));
      if (changes.date) ov.date = changes.date;
      for (const f of FIELDS) if (f in ov && ov[f] === act[f]) delete ov[f];
      if (ov.date === occ.orig) delete ov.date;
      if (Object.keys(ov).length) act.overrides[occ.orig] = ov; else delete act.overrides[occ.orig];
      return act.id;
    }

    // 'future' : on coupe la série en deux, le passé reste intact.
    const cut = occ.orig;
    const newDate = changes.date || occ.date;
    const toOne = 'recur' in changes && !changes.recur;
    const old = clone(act);
    const next = Object.assign(clone(act), pick(changes), { id: uid(), overrides: {} });
    // Une valeur propre à cette occurrence, affichée dans le formulaire, ne s'étend pas à la série
    // si elle n'a pas été modifiée.
    for (const f of FIELDS) if (f in changes && changes[f] === occ[f]) next[f] = act[f];

    if (toOne) {
      next.recur = null;
      next.date = newDate;
      for (const f of FIELDS) if (f in changes) next[f] = changes[f];
    } else {
      next.recur = clone(changes.recur || act.recur);
      const moved = changes.date && changes.date !== occ.date;
      if (moved && next.recur.freq === 'weekly') {
        const same = JSON.stringify([...next.recur.days].sort()) === JSON.stringify([...act.recur.days].sort());
        if (same) next.recur.days = [...new Set(next.recur.days.map(x => x === dow(occ.orig) ? dow(newDate) : x))].sort();
      }
      if (moved) next.date = newDate < cut || diffDays(cut, newDate) >= 7 || next.recur.freq === 'monthly' ? newDate : cut;
      else next.date = cut;
      if (next.recur.freq === 'weekly') alignStart(next);
      if (next.recur.freq === 'monthly' && !moved && act.recur.freq === 'monthly') {
        // conserve le jour du mois d'origine (ex. le 31) même si l'on coupe sur un mois court
        const wanted = +act.date.slice(8, 10);
        if (wanted > +cut.slice(8, 10)) {
          let m = cut; while (daysInMonth(m) < wanted) m = addMonths(m, 1);
          if (m !== cut) {
            // les mois courts intermédiaires sont gardés comme activités ponctuelles
            for (let x = cut; x < monthStart(m); x = addMonths(x, 1)) {
              const one = Object.assign(clone(next), { id: uid(), date: monthEnd(x), recur: null, overrides: {} });
              state.activities.push(one);
              const od = state.done[act.id + '|' + monthEnd(x)];
              if (od) { state.done[one.id + '|once'] = od; delete state.done[act.id + '|' + monthEnd(x)]; }
            }
            next.date = m.slice(0, 8) + pad(wanted);
          }
        }
      }
      // évite un doublon avec l'ancienne série si l'on avance la date
      for (let d = next.date; d < cut; d = addDays(d, 1)) {
        if (matches(old, d) && matches(next, d)) next.overrides[d] = { deleted: true };
      }
    }

    // Transfert des validations et exceptions postérieures à la coupure.
    for (const k of Object.keys(state.done)) {
      if (!k.startsWith(act.id + '|')) continue;
      const orig = k.slice(act.id.length + 1);
      if (orig < cut) continue;
      if (orig === cut) {
        const nk = toOne ? next.id + '|once' : next.id + '|' + newDate;
        if (toOne || (matches(next, newDate) && !next.overrides[newDate])) { state.done[nk] = state.done[k]; delete state.done[k]; }
        else keepDone(state, build(state, old, orig));
      } else if (!toOne && matches(next, orig)) {
        state.done[next.id + '|' + orig] = state.done[k]; delete state.done[k];
        if (old.overrides[orig]) next.overrides[orig] = clone(old.overrides[orig]);
      } else {
        const o = getOccFrom(state, old, orig);
        if (o) keepDone(state, o); else delete state.done[k];
      }
    }
    for (const orig in old.overrides) {
      if (orig <= cut || toOne || next.overrides[orig] || !matches(next, orig)) continue;
      next.overrides[orig] = clone(old.overrides[orig]);
    }
    state.activities.push(next);
    truncate(state, act, cut);
    return next.id;
  }

  function getOccFrom(state, act, orig) {
    if (!matches(act, orig) || (act.overrides[orig] || {}).deleted) return null;
    return build(state, act, orig);
  }

  function truncate(state, act, cut) {
    act.recur.until = addDays(cut, -1);
    for (const o in act.overrides) if (o >= cut) delete act.overrides[o];
    if (act.recur.until < act.date) state.activities.splice(state.activities.indexOf(act), 1);
  }

  // Arrête une série à partir d'une date, en gardant tout ce qui a été validé.
  function cutSeries(state, act, from) {
    const old = clone(act);
    for (const k of Object.keys(state.done)) {
      if (!k.startsWith(act.id + '|') || k.slice(act.id.length + 1) < from) continue;
      const o = getOccFrom(state, old, k.slice(act.id.length + 1));
      if (o) keepDone(state, o); else delete state.done[k];
    }
    if (act.recur.until && act.recur.until < from) return;
    truncate(state, act, from);
  }

  function deleteOcc(state, key, scope) {
    const occ = getOcc(state, key);
    if (!occ) return;
    const act = getAct(state, occ.id);
    if (!act.recur) {
      state.activities.splice(state.activities.indexOf(act), 1);
      delete state.done[key];
      return;
    }
    if (scope !== 'future') {
      act.overrides[occ.orig] = { deleted: true };
      delete state.done[key];
      return;
    }
    const old = clone(act);
    delete state.done[key];
    for (const k of Object.keys(state.done)) {
      if (!k.startsWith(act.id + '|')) continue;
      const orig = k.slice(act.id.length + 1);
      if (orig > occ.orig) { const o = getOccFrom(state, old, orig); if (o) keepDone(state, o); }
    }
    truncate(state, act, occ.orig);
  }

  // ---------- Validation, report ----------
  function setDone(state, key, on, minutes) {
    const occ = getOcc(state, key);
    if (!occ) return;
    if (on) state.done[key] = { minutes: minutes == null ? occ.dur : minutes, at: new Date().toISOString() };
    else delete state.done[key];
  }

  function freeSlot(state, date, dur, wanted, ignoreKey, notBefore) {
    if (!wanted) return null;
    const busy = occurrences(state, date, date).filter(o => o.start && o.key !== ignoreKey)
      .map(o => [toMin(o.start), toMin(o.start) + o.dur]);
    const free = (s, gap) => s >= Math.max(480, notBefore || 0) && s + dur <= 1290 && busy.every(([a, b]) => s + dur + gap <= a || s >= b + gap);
    const w = Math.round(toMin(wanted) / 15) * 15;
    for (const gap of [15, 0]) for (let k = 0; k <= 900; k += 15) {
      if (free(w + k, gap)) return toHM(w + k);
      if (free(w - k, gap)) return toHM(w - k);
    }
    return null; // journée pleine : la tâche est posée sans horaire
  }

  // Report volontaire d'une séance : conserve la trace dans le bilan de la semaine d'origine.
  function postpone(state, key, to, start) {
    const occ = getOcc(state, key);
    if (!occ || occ.done || to === occ.date) return;
    state.postponed.push({ key, title: occ.title, cat: occ.cat, minutes: occ.dur, goal: occ.goal, from: occ.date, to, at: new Date().toISOString() });
    updateOcc(state, key, { date: to, start: start !== undefined ? start : freeSlot(state, to, occ.dur, occ.start, key) }, 'one');
  }

  // Répartit plusieurs tâches en retard sur 7 jours, en remplissant d'abord les jours les plus légers.
  function spread(state, keys, from, nowMin) {
    const load = {};
    for (const d of range(from, addDays(from, 6))) load[d] = occurrences(state, d, d).reduce((n, o) => n + (o.track && !keys.includes(o.key) ? o.dur : 0), 0);
    for (const key of keys) {
      const o = getOcc(state, key);
      if (!o || o.done) continue;
      const d = Object.keys(load).filter(x => x !== o.date).sort((a, b) => load[a] - load[b] || a.localeCompare(b))[0];
      load[d] += o.dur;
      postpone(state, key, d, freeSlot(state, d, o.dur, o.start, key, d === from ? nowMin : 0));
    }
  }

  // Suppression depuis le bilan : la séance reste comptée « prévue, non faite ».
  function drop(state, key) {
    const occ = getOcc(state, key);
    if (!occ || occ.done) return;
    state.dropped.push({ key, title: occ.title, cat: occ.cat, minutes: occ.dur, goal: occ.goal, date: occ.date });
    deleteOcc(state, key, 'one');
  }

  // ---------- Bilan hebdomadaire ----------
  function computeReview(state, week, today, frozenCats) {
    const end = addDays(week, 6);
    const inWeek = d => d >= week && d <= end;
    const occ = occurrences(state, week, end).filter(o => o.track);
    const present = new Set(occ.map(o => o.key));
    // Une séance reportée hors de la semaine reste « initialement prévue » ici ; comptée une seule fois.
    const seen = new Set();
    const out = state.postponed.filter(p => inWeek(p.from) && !present.has(p.key) && !seen.has(p.key) && seen.add(p.key));
    const dropped = state.dropped.filter(x => inWeek(x.date));
    const reported = new Set(state.postponed.filter(p => inWeek(p.from)).map(p => p.key));

    const cats = (frozenCats || []).map(clone);
    for (const c of state.categories) if (!cats.some(x => x.id === c.id))
      cats.push({ id: c.id, name: c.name, icon: c.icon, color: c.color, goal: c.goal || 0 });

    const rows = [];
    for (const c of cats) {
      const o = occ.filter(x => x.cat === c.id), p = out.filter(x => x.cat === c.id), s = dropped.filter(x => x.cat === c.id);
      if (!o.length && !p.length && !s.length && !c.goal) continue;
      const sum = (l, f) => l.reduce((n, x) => n + f(x), 0);
      const planned = sum(o, x => x.dur) + sum(p, x => x.minutes) + sum(s, x => x.minutes);
      const plannedGoal = sum(o, x => x.goal ? x.dur : 0) + sum(p, x => x.goal ? x.minutes : 0) + sum(s, x => x.goal ? x.minutes : 0);
      const done = sum(o, x => x.done ? x.done.minutes : 0);
      const doneGoal = sum(o, x => x.done && x.goal ? x.done.minutes : 0);
      let goal = c.goal || 0;
      // semaine de démarrage incomplète : on ne demande pas plus que ce qui a pu être prévu
      if (goal && state.firstDate > week && inWeek(state.firstDate)) goal = Math.min(goal, plannedGoal);
      const target = goal || planned;
      const real = goal ? doneGoal : done;
      rows.push({ id: c.id, name: c.name, icon: c.icon, color: c.color, hasGoal: !!goal, target, real, planned, done,
        pct: target ? Math.round(real / target * 100) : (real ? 100 : 0),
        sessions: o.length + p.length + s.length, sessionsDone: o.filter(x => x.done).length,
        missed: [
          ...o.filter(x => !x.done && x.date < today).map(x => ({ title: x.title, date: x.date, minutes: x.dur, status: 'non faite' })),
          ...p.map(x => ({ title: x.title, date: x.from, minutes: x.minutes, status: 'reportée', to: x.to })),
          ...s.map(x => ({ title: x.title, date: x.date, minutes: x.minutes, status: 'supprimée' }))
        ] });
    }
    const planned = rows.reduce((n, r) => n + r.planned, 0);
    const done = rows.reduce((n, r) => n + r.done, 0);
    const total = occ.length + out.length + dropped.length;
    const tasksDone = occ.filter(o => o.done).length;
    return { week, cats, rows, planned, done, rate: planned ? Math.round(done / planned * 100) : 0,
      total, tasksDone, tasksLeft: total - tasksDone, tasksPostponed: reported.size };
  }

  // Les bilans des semaines finies sont enregistrés (objectifs de l'époque compris).
  function archiveReviews(state, today) {
    const current = weekStart(today);
    let changed = false;
    for (let w = weekStart(state.firstDate); w < current; w = addDays(w, 7)) {
      if (state.reviews[w]) continue;
      state.reviews[w] = computeReview(state, w, today);
      changed = true;
    }
    return changed;
  }
  // Après une action sur une semaine passée (ex. validation tardive), seuls les chiffres sont recalculés.
  function refreshReviews(state, dates, today) {
    for (const w of new Set(dates.filter(Boolean).map(weekStart)))
      if (state.reviews[w]) state.reviews[w] = computeReview(state, w, today, state.reviews[w].cats);
  }
  function review(state, week, today) {
    return state.reviews[week] || computeReview(state, week, today);
  }

  function summary(rev, finished) {
    const s = [];
    if (!rev.total) return ['Aucune séance n’était planifiée cette semaine.'];
    if (!rev.tasksDone) s.push(finished ? 'Aucune séance n’a été validée cette semaine.' : 'Aucune séance validée pour le moment. La semaine n’est pas terminée.');
    const rows = rev.rows.filter(r => r.target > 0);
    const full = rows.filter(r => r.pct >= 100);
    for (const r of full) s.push(r.hasGoal ? `Tu as atteint ${r.pct} % de ton objectif « ${r.name} ».` : `Tu as effectué toutes tes heures prévues en « ${r.name} ».`);
    for (const r of rows.filter(r => r.pct > 0 && r.pct < 100).sort((a, b) => b.pct - a.pct))
      s.push(`« ${r.name} » : ${fmtDur(r.real)} sur ${fmtDur(r.target)}, soit ${r.pct} %.`);
    const zero = rows.filter(r => r.pct === 0);
    if (rev.tasksDone && zero.length) s.push(`${finished ? 'Sans séance validée' : 'Pas encore commencé'} : ${zero.map(r => r.name).join(', ')}.`);
    if (rev.tasksPostponed) s.push(rev.tasksPostponed === 1 ? '1 tâche a été reportée.' : `${rev.tasksPostponed} tâches ont été reportées.`);
    return s;
  }

  // ---------- Suivis quotidiens (eau, pas, calories…) ----------
  function habitValue(state, h, date) {
    if (h.source === 'meals') return (state.meals[date] || []).reduce((n, m) => n + (+m.kcal || 0), 0);
    if (h.source && h.source.startsWith('cat:')) {
      const c = h.source.slice(4);
      return occurrences(state, date, date).reduce((n, o) => n + (o.cat === c && o.done ? o.done.minutes : 0), 0);
    }
    return (state.logs[h.id] || {})[date] || 0;
  }
  // Un maximum est un simple repère : manger très peu, par exemple, n'est pas une réussite.
  function habitMet(h, v) { return !h.max && v >= h.target; }
  function habitStats(state, h, from, to) {
    let total = 0, filled = 0, met = 0;
    for (const d of range(from, to)) {
      const v = habitValue(state, h, d);
      total += v; if (v > 0) filled++; if (habitMet(h, v)) met++;
    }
    return { total, filled, met, avg: filled ? total / filled : 0 };
  }

  // Dépenses : { date: [{ cat, amount }] }
  function spent(state, from, to) {
    let n = 0;
    for (const d of Object.keys(state.expenses)) if (d >= from && (to || from) >= d) for (const x of state.expenses[d]) n += +x.amount || 0;
    return Math.round(n * 100) / 100;
  }
  // Ce qui revient le plus souvent dans un journal { date: [entrées] } ; à égalité, le plus récent d'abord.
  function frequent(log, key, n) {
    const m = new Map();
    for (const d of Object.keys(log).sort()) for (const x of log[d]) { const k = key(x), v = m.get(k); m.set(k, { n: v ? v.n + 1 : 1, d, x }); }
    return [...m.values()].sort((a, b) => b.n - a.n || b.d.localeCompare(a.d)).slice(0, n).map(v => v.x);
  }

  // Avancement d'un projet : étapes cochées, ou valeur chiffrée.
  function projectProgress(p) {
    const steps = p.steps || [];
    const current = p.bySteps ? steps.filter(x => x.done).length : p.current, target = p.bySteps ? steps.length : p.target;
    return { current, target, pct: target ? Math.round(current / target * 100) : 0 };
  }

  // Heures par catégorie sur une période
  function hours(state, from, to) {
    const r = {};
    for (const o of occurrences(state, from, to)) {
      if (!o.track) continue;
      const x = r[o.cat] || (r[o.cat] = { planned: 0, done: 0, doneGoal: 0, count: 0, countDone: 0 });
      x.planned += o.dur; x.count++;
      if (o.done) { x.done += o.done.minutes; x.countDone++; if (o.goal) x.doneGoal += o.done.minutes; }
    }
    return r;
  }

  return { spent, frequent, addDays, diffDays, dow, weekStart, monthStart, monthEnd, daysInMonth, addMonths, localDate, isDate, range,
    toMin, toHM, fmtDur, uid, clone, matches, occurrences, getOcc, getAct, addActivity, updateOcc, deleteOcc, cutSeries, setDone,
    freeSlot, postpone, spread, drop, computeReview, archiveReviews, refreshReviews, review, summary,
    habitValue, habitMet, habitStats, projectProgress, hours };
});
