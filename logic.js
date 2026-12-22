// Reine Trainingslogik: keine Oberfläche, kein Speicherzugriff.

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// ---------- Datum (immer lokale Zeit, Format JJJJ-MM-TT) ----------
const pad = n => String(n).padStart(2, '0');
export const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const toDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const addDays = (s, n) => { const d = toDate(s); d.setDate(d.getDate() + n); return iso(d); };
export const weekday = s => toDate(s).getDay() || 7; // Mo=1 … So=7
export const monday = s => addDays(s, 1 - weekday(s));
export const daysBetween = (a, b) => Math.round((toDate(b) - toDate(a)) / 864e5);
export const isDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && iso(toDate(s)) === s;

// ---------- Trainingsplan ----------
// equip: KH = Kurzhantel, LH = Langhantel, KB = Kabel/Maschine, BW = Körpergewicht
// ss: Superset mit der Übung davor. optional: Anzahl freiwilliger Sätze am Ende.
export function defaultPlan() {
  const ex = (name, equip, target, weight, range, extra = {}) =>
    ({ id: uid(), name, equip, target, weight, range, ss: false, optional: 0, dismissed: null, ...extra });
  return [
    { id: 'push', name: 'Push', exercises: [
      ex('Bankdrücken LH', 'LH', [7, 7, 7, 7], 60, '60–75 kg'),
      ex('Schrägbank KH', 'KH', [9, 9, 9], 20, '20–26 kg'),
      ex('Kabel Flys', 'KB', [12, 12, 12], 10, '10–20 kg'),
      ex('Schulterdrücken KH', 'KH', [7, 7, 7], 15, '16–22 kg'),
      ex('Seitheben Kabelzug', 'KB', [10, 10, 10], 5, '6–10 kg'),
      ex('Trizeps Pushdown', 'KB', [12, 12, 12], 40, '20–35 kg'),
    ] },
    { id: 'pull', name: 'Pull', exercises: [
      ex('Klimmzüge', 'BW', [7, 7, 7, 5], 0, 'Körpergewicht'),
      ex('Langhantel Rudern', 'LH', [7, 7, 7, 9], 60, '50–70 kg'),
      ex('Rudern einarmig KH', 'KH', [10, 10, 10], 30, '20–34 kg'),
      ex('Face Pulls', 'KB', [15, 15, 15], 25, '20–30 kg'),
      ex('Bizeps Curls KH', 'KH', [11, 11, 11], 7.5, '10–16 kg'),
      ex('Hammer Curls KH', 'KH', [10, 10, 10], 15, '10–18 kg'),
    ] },
    { id: 'upper', name: 'Upper + Beine', exercises: [
      ex('Schrägbank KH', 'KH', [8, 8, 8, 8], 20, '20–26 kg'),
      ex('Kabel Flys', 'KB', [12, 12, 12], 10, '10–20 kg'),
      ex('Seitheben KH', 'KH', [16, 16, 16, 16], 5, '6–10 kg'),
      ex('Kabelrudern eng', 'KB', [11, 11, 11], 50, '40–60 kg'),
      ex('Bizeps Curls KH', 'KH', [11, 11, 11], 10, 'wie Mittwoch'),
      ex('Trizeps Pushdown', 'KB', [11, 11, 11], 35, 'wie Montag', { ss: true }),
      ex('Kniebeugen (leicht)', 'LH', [9, 9, 9], 70, '60–80 kg', { optional: 1 }),
    ] },
  ];
}
export const defaultSchedule = today => [{ from: today, days: { push: 1, pull: 3, upper: 5 } }];

export const stepFor = equip => (equip === 'KH' ? 1 : 2.5);

// Übungen, die zusammen ein Superset bilden, landen im selben Block.
export function blocks(items) {
  const out = [];
  items.forEach((x, i) => { if (x.ss && i > 0) out[out.length - 1].push(i); else out.push([i]); });
  return out;
}
// Reihenfolge der Sätze. Supersets werden abwechselnd abgefragt.
export function buildSteps(entries) {
  const steps = [];
  blocks(entries).forEach((b, bi) => {
    const rounds = Math.max(...b.map(i => entries[i].sets.length));
    for (let s = 0; s < rounds; s++) {
      const inRound = b.filter(i => s < entries[i].sets.length);
      inRound.forEach((e, k) => steps.push({ e, s, block: bi, rest: k === inRound.length - 1 }));
    }
  });
  return steps;
}

export const newEntries = day => day.exercises.map(x => ({
  exId: x.id, name: x.name, equip: x.equip, ss: x.ss, optional: x.optional, range: x.range,
  weight: x.weight, note: '',
  sets: x.target.map(t => ({ target: t, reps: null, weight: x.equip === 'BW' ? 0 : x.weight, state: null })),
}));

// ---------- Kennzahlen ----------
export const doneSets = e => e.sets.filter(s => s.state === 'done');
export const isBody = e => e.equip === 'BW';
export const totalReps = e => doneSets(e).reduce((a, s) => a + s.reps, 0);
export const maxReps = e => Math.max(0, ...doneSets(e).map(s => s.reps));
export const volume = e => (isBody(e) ? 0 : doneSets(e).reduce((a, s) => a + s.reps * s.weight, 0));
export const topWeight = e => Math.max(0, ...doneSets(e).filter(s => s.reps > 0).map(s => s.weight));
export const epley = (w, r) => (r <= 0 ? 0 : r === 1 ? w : w * (1 + r / 30));
export const best1RM = e => (isBody(e) ? 0 : Math.max(0, ...doneSets(e).map(s => epley(s.weight, s.reps))));

export function sessionStats(s) {
  const e = s.entries;
  const sets = e.flatMap(doneSets);
  return {
    volume: e.reduce((a, x) => a + volume(x), 0),
    bodyReps: e.filter(isBody).reduce((a, x) => a + totalReps(x), 0),
    sets: sets.length,
    hit: sets.filter(x => x.reps >= x.target).length,
    minutes: s.startedAt && s.endedAt ? Math.max(1, Math.round((s.endedAt - s.startedAt) / 6e4)) : null,
  };
}

// ---------- Verlauf ----------
const order = (a, b) => a.date.localeCompare(b.date) || (a.endedAt || 0) - (b.endedAt || 0) || a.id.localeCompare(b.id);
export const trained = sessions => sessions.filter(s => s.status === 'done').sort(order);

export function lastEntry(sessions, exId, before = null) {
  const list = trained(sessions).filter(s => !before || (s.id !== before.id && order(s, before) < 0));
  for (let i = list.length - 1; i >= 0; i--) {
    const entry = list[i].entries.find(e => e.exId === exId && doneSets(e).length);
    if (entry) return { session: list[i], entry };
  }
  return null;
}
export function previousSession(sessions, s) {
  return trained(sessions).filter(x => x.id !== s.id && x.dayId === s.dayId && order(x, s) < 0).pop() || null;
}

// Hinweis, wenn beim letzten Mal alle Pflichtsätze das heutige Ziel beim heutigen Gewicht erreicht haben.
export function progression(ex, sessions) {
  const last = lastEntry(sessions, ex.id);
  if (!last || ex.dismissed === last.session.id) return null;
  const need = ex.target.length - ex.optional;
  for (let i = 0; i < need; i++) {
    const s = last.entry.sets[i];
    if (!s || s.state !== 'done' || s.reps < ex.target[i]) return null;
    if (ex.equip !== 'BW' && s.weight < ex.weight) return null;
  }
  return { sessionId: last.session.id, steps: ex.equip === 'BW' ? [1] : ex.equip === 'KH' ? [1, 2] : [2.5], body: ex.equip === 'BW' };
}

// 1 = gesteigert, 0 = gehalten, -1 = weniger
export function compareEntries(now, prev) {
  const keys = isBody(now) ? [totalReps] : [best1RM, volume];
  const diff = keys.map(f => f(now) - f(prev));
  if (diff.some(d => d > 0.01)) return 1;
  return diff.every(d => Math.abs(d) <= 0.01) ? 0 : -1;
}

// ---------- Termine ----------
export function slots(schedule, from, to) {
  const out = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const rule = [...schedule].reverse().find(r => r.from <= d) || schedule[0];
    for (const [dayId, wd] of Object.entries(rule.days)) if (wd === weekday(d)) out.push({ date: d, dayId });
  }
  return out;
}
// done | madeup | missed | open (vorbei, nichts eingetragen) | upcoming
export function slotStatus(slot, sessions, today) {
  const mine = sessions.filter(s => s.plannedDate === slot.date && s.dayId === slot.dayId);
  const done = mine.find(s => s.status === 'done');
  if (done) return done.date > slot.date ? 'madeup' : 'done';
  if (mine.some(s => s.status === 'missed')) return 'missed';
  return slot.date < today ? 'open' : 'upcoming';
}
const filled = st => st === 'done' || st === 'madeup';

// Welcher geplante Termin wird durch ein Training an diesem Datum erfüllt?
// Zuerst der Tag selbst, dann ein offener der letzten 6 Tage, dann einer später in derselben Woche.
export function linkSlot(schedule, sessions, dayId, date, exceptId = null) {
  const others = sessions.filter(s => s.id !== exceptId);
  const free = slots(schedule, addDays(date, -6), addDays(monday(date), 6))
    .filter(s => s.dayId === dayId && !filled(slotStatus(s, others, date)));
  const hit = free.find(s => s.date === date) || free.filter(s => s.date < date).pop() || free.find(s => s.date > date);
  return hit ? hit.date : null;
}

export function firstDay(startDate, sessions) {
  return sessions.reduce((m, s) => [m, s.date, s.plannedDate || s.date].sort()[0], startDate);
}

export function regularity(schedule, sessions, from, today) {
  const r = { planned: 0, done: 0, madeup: 0, missed: 0, open: 0 };
  for (const s of slots(schedule, from, today)) {
    const st = slotStatus(s, sessions, today);
    if (st === 'upcoming') continue;
    r.planned++; r[st]++;
  }
  r.rate = r.planned ? Math.round((r.done + r.madeup) / r.planned * 100) : null;
  return r;
}

// Wochen in Folge, in denen alle geplanten Trainings gemacht wurden.
export function weekStreak(schedule, sessions, start, today) {
  let n = 0;
  for (let w = monday(today); w >= monday(start); w = addDays(w, -7)) {
    const st = slots(schedule, w < start ? start : w, addDays(w, 6)).map(s => slotStatus(s, sessions, today));
    if (!st.length) continue;
    if (st.every(filled)) n++;
    else if (w !== monday(today)) break;
  }
  return n;
}

export function weekSummaries(sessions, from, today) {
  const map = new Map();
  for (const s of trained(sessions)) {
    if (s.date < from || s.date > today) continue;
    const w = monday(s.date);
    const r = map.get(w) || { week: w, compared: 0, kept: 0, up: 0, sessions: 0 };
    r.sessions++;
    for (const e of s.entries) {
      if (!doneSets(e).length) continue;
      const prev = lastEntry(sessions, e.exId, s);
      if (!prev || isBody(prev.entry) !== isBody(e)) continue;
      const c = compareEntries(e, prev.entry);
      r.compared++; if (c >= 0) r.kept++; if (c > 0) r.up++;
    }
    map.set(w, r);
  }
  return [...map.values()].sort((a, b) => b.week.localeCompare(a.week));
}

// Alle Einträge einer Übung (gleicher Name = gleiche Übung, auch an verschiedenen Tagen).
export function history(sessions, name) {
  const all = trained(sessions).flatMap(s => s.entries
    .filter(e => e.name === name && doneSets(e).length).map(entry => ({ date: s.date, entry })));
  const body = all.length ? isBody(all[all.length - 1].entry) : false;
  return { body, points: all.filter(p => isBody(p.entry) === body) };
}

// Ist dieser Satz ein Rekord? Verglichen wird mit allen früheren Trainings der Übung
// und den anderen Sätzen von heute. Ohne frühere Werte gibt es keinen Rekord.
export function record(sessions, entries, entry, set, reps, weight) {
  const body = isBody(entry), same = e => e.name === entry.name && isBody(e) === body;
  const past = trained(sessions).flatMap(s => s.entries.filter(same)).flatMap(doneSets).filter(x => x.reps > 0);
  if (!past.length || reps <= 0) return null;
  const all = past.concat(entries.filter(same).flatMap(doneSets).filter(x => x !== set && x.reps > 0));
  const best = f => Math.max(...all.map(f));
  if (body) return reps > best(x => x.reps) ? { kind: 'reps', value: reps } : null;
  if (weight > best(x => x.weight)) return { kind: 'weight', value: weight };
  const rm = epley(weight, reps);
  return rm > best(x => epley(x.weight, x.reps)) + 0.01 ? { kind: 'rm', value: rm } : null;
}

// ---------- Kalender ----------
export const addMonths = (month, n) => { const d = toDate(month + '-01'); d.setMonth(d.getMonth() + n); return iso(d).slice(0, 7); };
// Alle Tage eines Monats mit Status: done | madeup | missed | open | planned | null
export function monthDays(schedule, sessions, month, start, today) {
  const first = month + '-01', last = addDays(addMonths(month, 1) + '-01', -1);
  const plan = slots(schedule, first, last).filter(s => s.date >= start);
  const out = [];
  for (let d = first; d <= last; d = addDays(d, 1)) {
    const own = sessions.filter(s => s.date === d), done = own.filter(s => s.status === 'done');
    let status = null;
    if (done.length) status = done.every(s => s.plannedDate && s.plannedDate < d) ? 'madeup' : 'done';
    else {
      const st = plan.filter(s => s.date === d).map(s => slotStatus(s, sessions, today));
      if (own.length || st.includes('missed') || st.includes('madeup')) status = 'missed';
      else if (st.includes('open')) status = 'open';
      else if (st.includes('upcoming')) status = 'planned';
    }
    out.push({ date: d, status, count: own.length });
  }
  return out;
}

// ---------- Import prüfen ----------
const num = (v, min, max, fallback) => (typeof v === 'number' && isFinite(v) && v >= min && v <= max ? v : fallback);
const str = (v, n = 80) => (typeof v === 'string' ? v.slice(0, n) : '');
const EQ = ['KH', 'LH', 'KB', 'BW'];
const need = (ok, what) => { if (!ok) throw new Error(what); };

export function cleanBackup(b, today) {
  need(b && b.app === 'fitness-tracker' && b.version === 1, 'Das ist keine Sicherung dieser App.');
  need(Array.isArray(b.plan) && b.plan.length && Array.isArray(b.sessions) && Array.isArray(b.schedule) && b.schedule.length, 'Die Sicherung ist unvollständig.');
  const plan = b.plan.map(d => {
    need(d && str(d.id) && Array.isArray(d.exercises), 'Der Trainingsplan ist beschädigt.');
    return { id: str(d.id), name: str(d.name) || 'Training', exercises: d.exercises.map(x => {
      need(x && Array.isArray(x.target) && x.target.length, 'Eine Übung ist beschädigt.');
      return { id: str(x.id) || uid(), name: str(x.name) || 'Übung', equip: EQ.includes(x.equip) ? x.equip : 'KB',
        target: x.target.slice(0, 10).map(t => num(t, 1, 999, 10)), weight: num(x.weight, 0, 999, 0), range: str(x.range),
        ss: !!x.ss, optional: x.optional && x.target.length > 1 ? 1 : 0, dismissed: str(x.dismissed) || null };
    }) };
  });
  const ids = plan.map(d => d.id);
  const schedule = b.schedule.map(r => {
    need(r && isDate(r.from) && r.days, 'Die Trainingstage sind beschädigt.');
    return { from: r.from, days: Object.fromEntries(ids.map(id => [id, num(r.days[id], 1, 7, 1)])) };
  }).sort((a, c) => a.from.localeCompare(c.from));
  const sessions = b.sessions.map(s => {
    need(s && isDate(s.date) && ['done', 'missed'].includes(s.status) && Array.isArray(s.entries), 'Ein Training ist beschädigt.');
    return { id: str(s.id) || uid(), dayId: str(s.dayId), dayName: str(s.dayName), status: s.status, date: s.date,
      plannedDate: isDate(s.plannedDate) ? s.plannedDate : null,
      startedAt: num(s.startedAt, 0, 1e14, null), endedAt: num(s.endedAt, 0, 1e14, null),
      entries: s.entries.map(e => {
        need(e && Array.isArray(e.sets), 'Ein Training ist beschädigt.');
        return { exId: str(e.exId), name: str(e.name) || 'Übung', equip: EQ.includes(e.equip) ? e.equip : 'KB', ss: !!e.ss,
          optional: e.optional ? 1 : 0, range: str(e.range), weight: num(e.weight, 0, 999, 0), note: str(e.note, 1000),
          sets: e.sets.map(x => {
            const reps = num(x && x.reps, 0, 999, null);
            return { target: num(x && x.target, 1, 999, 1), reps, weight: num(x && x.weight, 0, 999, 0),
              state: x && x.state === 'done' && reps !== null ? 'done' : 'skipped' };
          }) };
      }) };
  });
  const st = b.settings || {};
  // Ältere Sicherungen haben noch kein Körpergewicht.
  const bw = new Map();
  for (const x of Array.isArray(b.bodyweights) ? b.bodyweights : []) {
    const v = num(x && x.kg, 20, 400, null);
    if (x && isDate(x.date) && v !== null) bw.set(x.date, v);
  }
  return { plan, schedule, sessions, startDate: isDate(b.startDate) ? b.startDate : today,
    bodyweights: [...bw].map(([date, kg]) => ({ date, kg })).sort((a, c) => a.date.localeCompare(c.date)),
    settings: { rest: num(st.rest, 10, 600, 90), timer: st.timer !== false, sound: st.sound !== false } };
}
