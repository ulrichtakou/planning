/* Fichier d'agenda (.ics) : c'est l'agenda du téléphone qui envoie les rappels, même application fermée.
   Les séances sont écrites une par une sur une période limitée : après un changement de planning,
   d'anciens rappels ne sonnent donc pas indéfiniment. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./core.js'));
  else root.Calendar = factory(root.Core);
})(typeof self !== 'undefined' ? self : this, function (C) {
  'use strict';
  const LEVELS = { fixe: ['fixe'], important: ['fixe', 'important'], tout: ['fixe', 'important', 'facultatif'] };
  const text = s => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  // Heure locale sans fuseau : une séance à 9 h reste à 9 h, y compris au changement d'heure.
  const stamp = (date, min) => C.addDays(date, Math.floor(min / 1440)).replace(/-/g, '') + 'T' + C.toHM(min % 1440).replace(':', '') + '00';
  // La norme limite chaque ligne à 75 octets, sans couper un caractère accentué ou un emoji.
  function fold(line) {
    const enc = new TextEncoder();
    let out = '', size = 0;
    for (const ch of line) {
      const n = enc.encode(ch).length;
      if (size + n > 74) { out += '\r\n '; size = 1; }
      out += ch; size += n;
    }
    return out;
  }

  // Séances à venir avec un horaire, pas encore validées.
  function select(state, { from, until, level, nowMin = 0, today }) {
    return C.occurrences(state, from, until).filter(o => o.track && o.start && !o.done && LEVELS[level].includes(o.priority) &&
      !(o.date === today && C.toMin(o.start) <= nowMin));
  }

  function build(state, opts) {
    const list = select(state, opts), now = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Mon planning//FR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Mon planning'];
    for (const o of list) {
      const s = C.toMin(o.start);
      lines.push('BEGIN:VEVENT', `UID:${o.id}-${o.orig}@mon-planning`, `DTSTAMP:${now}`, `DTSTART:${stamp(o.date, s)}`, `DTEND:${stamp(o.date, s + o.dur)}`,
        `SUMMARY:${text(o.title)}`);
      if (o.detail) lines.push(`DESCRIPTION:${text(o.detail)}`);
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${text(o.title)}`, `TRIGGER:${opts.alarm ? '-' : ''}PT${opts.alarm || 0}M`, 'END:VALARM', 'END:VEVENT');
    }
    lines.push('END:VCALENDAR');
    return { count: list.length, text: lines.map(fold).join('\r\n') + '\r\n' };
  }
  // Un seul rappel, répété chaque jour : il ne dépend pas du planning, il n'a donc pas besoin de date de fin.
  function soir(time, from) {
    const s = C.toMin(time), now = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Mon planning//FR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
      'BEGIN:VEVENT', 'UID:remplir-ma-journee@mon-planning', `DTSTAMP:${now}`, `DTSTART:${stamp(from, s)}`, `DTEND:${stamp(from, s + 5)}`, 'RRULE:FREQ=DAILY',
      'SUMMARY:Remplir ma journée', `DESCRIPTION:${text('Ouvre ton planning et touche « Remplir » : tâches, suivis, repas, dépenses.')}`, 'TRANSP:TRANSPARENT',
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Remplir ma journée', 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
  }
  return { LEVELS, select, build, soir };
});
