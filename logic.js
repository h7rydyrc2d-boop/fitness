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
// startReps: Startziel pro Satz, bleibt fix. targetReps: aktuelles Ziel pro Satz.
// previousWeight: Gewicht vor der letzten Steigerung. heavySets: Sätze, die schon das nächste Gewicht haben.
// dismissed: Training, dessen Vorschlag beantwortet ist. dismissedWeight: nicht vorhandenes Gewicht, das bleiben soll.
export const newExercise = (name, equip, startReps, weight, range = '', extra = {}) => ({
  id: uid(), name, equip, startReps, targetReps: [...startReps], weight, previousWeight: null, heavySets: 0,
  range, ss: false, optional: 0, dismissed: null, dismissedWeight: null, ...extra });
export function defaultPlan() {
  const ex = newExercise;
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
      ex('Langhantel Rudern', 'LH', [8, 8, 8, 8], 60, '50–70 kg'),
      ex('Rudern einarmig KH', 'KH', [10, 10, 10], 30, '20–34 kg'),
      ex('Face Pulls', 'KB', [15, 15, 15], 25, '20–30 kg'),
      ex('Bizeps Curls KH', 'KH', [11, 11, 11], 10, '10–16 kg'),
      ex('Hammer Curls KH', 'KH', [10, 10, 10], 15, '10–18 kg'),
    ] },
    { id: 'upper', name: 'Upper + Beine', exercises: [
      ex('Kniebeugen (leicht)', 'LH', [9, 9, 9], 70, '60–80 kg', { optional: 1 }),
      ex('Schrägbank KH', 'KH', [8, 8, 8, 8], 20, '20–26 kg'),
      ex('Rumänisches Kreuzheben KH', 'KH', [10, 10, 10], 20, '20–30 kg'),
      ex('Seitheben KH', 'KH', [8, 8, 8, 8], 7.5, '6–10 kg'),
      ex('Kabelrudern eng', 'KB', [11, 11, 11], 50, '40–60 kg'),
      ex('Bizeps Curls KH', 'KH', [11, 11, 11], 10, 'wie Mittwoch'),
      ex('Trizeps Pushdown', 'KB', [11, 11, 11], 35, 'wie Montag', { ss: true }),
    ] },
    extraDay(),
  ];
}
// Spontanes Training ohne festen Wochentag (free). Schont Brust, Schultern und Trizeps für den Montag.
// Übungen, die es im Plan schon gibt, übernehmen das Gewicht von dort.
export function extraDay(plan = []) {
  const ex = (name, equip, reps, weight, range) =>
    newExercise(name, equip, reps, plan.flatMap(d => d.exercises).find(x => x.name === name && x.equip === equip)?.weight ?? weight, range);
  return { id: 'extra', name: 'Spontan', free: true, exercises: [
    ex('Latzug breit', 'KB', [10, 10, 10], 50, '40–60 kg'),
    ex('Überzüge am Kabel', 'KB', [12, 12], 20, '15–30 kg'),
    ex('Face Pulls', 'KB', [15, 15, 15], 25, '20–30 kg'),
    ex('Hammer Curls KH', 'KH', [10, 10, 10], 15, '10–18 kg'),
    ex('Crunch am Kabel', 'KB', [12, 12, 12], 20, '20–35 kg'),
  ] };
}
// Einmalige Anpassung für bestehende Pläne: spontanes Training ergänzen und Seitheben umstellen,
// falls es noch wie im Startplan steht. Liefert true, wenn etwas geändert wurde.
export function addExtra(plan) {
  if (plan.some(d => d.id === 'extra')) return false;
  const x = plan.flatMap(d => d.exercises).find(e => e.name === 'Seitheben KH' && e.equip === 'KH' && e.weight === 5 && e.startReps.every(r => r === 16));
  if (x) {
    x.startReps = x.startReps.map(() => 8);
    Object.assign(x, changeWeight(x, 7.5));
  }
  plan.push(extraDay(plan));
  return true;
}
// Einmalige Planänderungen für bestehende Daten und eingelesene Sicherungen. Was von Hand geändert wurde, bleibt.
export const PLAN_VERSION = 2;
const pullover = () => newExercise('Überzüge am Kabel', 'KB', [12, 12], 20, '15–30 kg');
export function updatePlan(meta) {
  if (meta.planVersion >= PLAN_VERSION) return false;
  const { plan } = meta;
  addExtra(plan);
  if (!meta.planVersion) reorder(plan);
  // Version 2: Überzüge statt Wadenheben im spontanen Training
  const extra = plan.find(d => d.id === 'extra').exercises, calf = extra.findIndex(x => x.name === 'Wadenheben KH' && same(x.startReps, [12, 12]));
  if (calf >= 0) extra[calf] = { ...pullover(), ss: extra[calf].ss };
  meta.planVersion = PLAN_VERSION;
  return true;
}
function reorder(plan) {
  const list = id => plan.find(d => d.id === id)?.exercises || [];
  const find = (id, name) => list(id).find(x => x.name === name);
  const upper = list('upper'), rdl = 'Rumänisches Kreuzheben KH';
  // 1. Freitag: Beinrückseite statt zweites Mal Flys. Dafür im spontanen Training Überzüge statt nochmals Beinrückseite.
  const fly = upper.findIndex(x => x.name === 'Kabel Flys');
  if (fly >= 0 && !find('upper', rdl)) {
    const old = find('extra', rdl);
    upper[fly] = newExercise(rdl, 'KH', [10, 10, 10], old ? old.weight : 20, '20–30 kg', { ss: upper[fly].ss });
    if (old && same(old.startReps, [10, 10])) list('extra').splice(list('extra').indexOf(old), 1, pullover());
  }
  // 2. Freitag: Kniebeugen zuerst
  const squat = upper.findIndex(x => x.name.startsWith('Kniebeugen'));
  if (squat > 0) {
    if (upper[squat + 1]?.ss) upper[squat + 1].ss = false;
    upper.unshift(...upper.splice(squat, 1));
    upper[0].ss = false;
  }
  // 3. Rudern: gleiches Ziel in allen Sätzen
  const row = find('pull', 'Langhantel Rudern');
  if (row && same(row.startReps, [7, 7, 7, 9])) Object.assign(row, editedExercise(row, { ...row, startReps: [8, 8, 8, 8] }));
  // 4. Bizeps am Mittwoch wie am Freitag, ausser der Unterschied ist zu gross
  const wed = find('pull', 'Bizeps Curls KH'), fri = find('upper', 'Bizeps Curls KH');
  if (wed && fri && wed.equip === fri.equip && wed.weight < fri.weight && fri.weight <= wed.weight * 1.35) Object.assign(wed, changeWeight(wed, fri.weight));
}
export const defaultSchedule = today => [{ from: today, days: { push: 1, pull: 3, upper: 5 } }];

// Ältere Daten kennen nur "target". Liefert true, wenn etwas ergänzt wurde.
export function upgradePlan(plan) {
  let changed = false;
  for (const x of plan.flatMap(d => d.exercises)) {
    if (x.startReps) continue;
    const { target, ...rest } = x;
    delete x.target;
    Object.assign(x, { startReps: target, targetReps: [...target], previousWeight: null, heavySets: 0, dismissedWeight: null }, rest);
    changed = true;
  }
  return changed;
}

// ---------- Verfügbare Gewichte ----------
// bar/barStep: Langhantel. kh: Kurzhanteln. cable: Schritt pro Seite, gilt vorläufig auch für Maschinen.
// cableTotal: Kabelgewicht wird als Total beider Seiten erfasst, der Schritt verdoppelt sich.
export const defaultWeights = () => ({ bar: 20, barStep: 2.5, kh: [5, 7.5, 10, 15, 20, 25, 30, 35, 40, 50], cable: 5, cableTotal: false });
const EPS = 1e-6;
const round = n => Math.round(n * 1000) / 1000;
const grid = (equip, w) => (equip === 'LH' ? [w.bar, w.barStep] : [w.cable * (w.cableTotal ? 2 : 1), w.cable * (w.cableTotal ? 2 : 1)]);
// Nächstes vorhandenes Gewicht darüber oder darunter, null wenn es keines gibt.
export function nextWeight(equip, weight, w) {
  if (equip === 'KH') return w.kh.find(x => x > weight + EPS) ?? null;
  const [min, step] = grid(equip, w);
  const n = weight < min - EPS ? min : round(min + (Math.floor((weight - min) / step + EPS) + 1) * step);
  return n > 999 ? null : n;
}
export function lowerWeight(equip, weight, w) {
  if (equip === 'KH') return w.kh.filter(x => x < weight - EPS).pop() ?? null;
  const [min, step] = grid(equip, w);
  return weight <= min + EPS ? null : round(min + (Math.ceil((weight - min) / step - EPS) - 1) * step);
}
export function isAvailable(equip, weight, w) {
  if (equip === 'BW') return true;
  if (equip === 'KH') return w.kh.some(x => Math.abs(x - weight) < EPS);
  const [min, step] = grid(equip, w), k = (weight - min) / step;
  return k > -EPS && Math.abs(k - Math.round(k)) < EPS;
}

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

// Was heute pro Satz geplant ist. Bei der satzweisen Steigerung sind die ersten Sätze schwerer.
export const heavyWeight = (x, w) => (x.heavySets ? nextWeight(x.equip, x.weight, w) : null);
export function plannedSets(x, w) {
  const heavy = heavyWeight(x, w);
  return x.startReps.map((r, i) => (heavy !== null && i < x.heavySets ? { target: r, weight: heavy }
    : { target: x.targetReps[i], weight: x.equip === 'BW' ? 0 : x.weight }));
}
export const newEntries = (day, w) => day.exercises.map(x => ({
  exId: x.id, name: x.name, equip: x.equip, ss: x.ss, optional: x.optional, range: x.range,
  weight: x.weight, heavySets: x.heavySets, heavyWeight: heavyWeight(x, w), note: '',
  sets: plannedSets(x, w).map(p => ({ ...p, reps: null, state: null })),
}));
// Laufendes Training an den geänderten Plan anpassen. Gespeicherte Sätze bleiben, wie sie sind.
export function replan(entry, x, w) {
  const plan = plannedSets(x, w), was = entry.heavyWeight;
  Object.assign(entry, { weight: x.weight, heavySets: x.heavySets, heavyWeight: heavyWeight(x, w) ?? (doneSets(entry).some(s => s.weight === was) ? was : null) });
  entry.sets.forEach((s, i) => { if (s.state !== 'done' && plan[i]) Object.assign(s, plan[i]); });
}
// Vorgabe fürs Gewichtsfeld: wie im letzten Satz mit demselben Plangewicht, sonst das Plangewicht.
export function presetWeight(entry, i) {
  const plan = k => (k < (entry.heavySets || 0) ? entry.heavyWeight : entry.weight);
  const before = entry.sets.slice(0, i).filter((s, k) => s.state === 'done' && plan(k) === plan(i)).pop();
  return before ? before.weight : plan(i);
}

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

// ---------- Steigerung ----------
// Die App schlägt nur vor. suggestion() liest, accept() liefert die neuen Werte, wenn der Nutzer zustimmt.
export const MAX_REPS = 12;
const required = x => Math.max(1, x.startReps.length - x.optional);
export const jump = (x, w) => { const n = nextWeight(x.equip, x.weight, w); return n === null || x.weight <= 0 ? Infinity : (n - x.weight) / x.weight; };
// Obergrenze pro Satz: je grösser der Sprung zum nächsten Gewicht, desto mehr Wiederholungen vorher.
export function topReps(x, w) {
  const j = jump(x, w), extra = [[.05, 0], [.10, 2], [.15, 4], [.20, 6], [.25, 8]].find(([max]) => j <= max + EPS)?.[1] ?? 12;
  return x.startReps.map(r => (r >= MAX_REPS ? r : Math.min(MAX_REPS, r + extra)));
}
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const lastEntries = (sessions, exId, n) => {
  const out = [];
  for (const s of trained(sessions).reverse()) {
    const entry = s.entries.find(e => e.exId === exId && doneSets(e).length);
    if (entry && out.push(entry) === n) break;
  }
  return out;
};

// Schwerster Satz, wenn er weder dem Plan noch einem geplanten schweren Satz entspricht. Sonst null.
// Wurde der Plan seither geändert, ist die Frage erledigt.
export function ownWeight(x, entry) {
  if (isBody(x) || isBody(entry) || x.weight !== entry.weight) return null;
  const top = topWeight(entry);
  return top > 0 && top !== entry.weight && top !== entry.heavyWeight ? top : null;
}

// kind: own | unavailable | back | reps | weight | heavy | alternative
export function suggestion(x, sessions, w) {
  const last = lastEntry(sessions, x.id), body = isBody(x);
  const sessionId = last ? last.session.id : null, fresh = last && x.dismissed !== sessionId;
  const own = fresh ? ownWeight(x, last.entry) : null;
  if (own !== null) return { kind: 'own', sessionId, weight: own };
  if (!isAvailable(x.equip, x.weight, w) && x.dismissedWeight !== x.weight) {
    return { kind: 'unavailable', sessionId, options: [lowerWeight(x.equip, x.weight, w), nextWeight(x.equip, x.weight, w)].filter(v => v !== null) };
  }
  if (!fresh) return null;
  const need = required(x), sets = last.entry.sets.slice(0, need);
  const reached = (n, goal, weight) => sets.length >= n && sets.slice(0, n).every((s, i) => s.state === 'done' && s.reps >= goal[i] && (body || s.weight >= weight - EPS));

  if (body) {
    if (!reached(need, x.targetReps, 0)) return null;
    if (x.targetReps.every(r => r >= MAX_REPS)) return { kind: 'alternative', sessionId, next: null };
    return { kind: 'reps', sessionId, targetReps: x.targetReps.map(r => (r >= MAX_REPS ? r : r + 1)) };
  }

  const next = nextWeight(x.equip, x.weight, w);
  if (x.heavySets) {
    if (next === null || !reached(Math.min(x.heavySets, need), x.startReps, next)) return null;
    return { kind: 'heavy', sessionId, weight: next, heavySets: x.heavySets + 1, all: x.heavySets + 1 >= need };
  }

  // Zurück nur nach zwei schwachen Trainings nacheinander mit dem neuen Gewicht.
  if (x.previousWeight !== null && same(x.targetReps, x.startReps)) {
    const two = lastEntries(sessions, x.id, 2);
    const weak = e => e.weight === x.weight && !e.heavySets && e.sets.slice(0, need).some((s, i) => s.state === 'done' && s.reps < x.startReps[i] / 2);
    if (two.length === 2 && two.every(weak)) return { kind: 'back', sessionId, weight: x.previousWeight, targetReps: topReps({ ...x, weight: x.previousWeight }, w) };
  }

  if (!reached(need, x.targetReps, x.weight)) return null;
  const top = topReps(x, w), open = sets.map((s, i) => i).filter(i => sets[i].reps < top[i]);
  if (open.length) {
    // Bei gleichem Ziel in allen Sätzen heisst das: schwächster Satz + 1, höchstens die Obergrenze.
    const more = Math.min(...open.map(i => sets[i].reps - x.startReps[i])) + 1;
    return { kind: 'reps', sessionId, targetReps: x.startReps.map((r, i) => Math.max(x.targetReps[i], Math.min(top[i], r + more))) };
  }
  const j = jump(x, w);
  if (j <= .25 + EPS) return { kind: 'weight', sessionId, weight: next, targetReps: [...x.startReps] };
  if (j <= .35 + EPS) return { kind: 'heavy', sessionId, weight: next, heavySets: 1, all: need === 1 };
  return { kind: 'alternative', sessionId, next };
}

// Neues Gewicht für alle Sätze. Nur eine Steigerung merkt sich das alte Gewicht.
export const changeWeight = (x, weight) => ({ weight, previousWeight: weight > x.weight ? x.weight : null, targetReps: [...x.startReps], heavySets: 0 });
// Neue Werte der Übung nach dem Annehmen. choice: gewähltes Gewicht, wenn es mehrere gibt.
export function accept(x, s, w, choice) {
  const done = { dismissed: s.sessionId };
  if (s.kind === 'unavailable') return { ...changeWeight(x, choice), previousWeight: null };
  if (s.kind === 'own' || s.kind === 'weight') return { ...changeWeight(x, s.weight), ...done };
  if (s.kind === 'reps') return { targetReps: s.targetReps, ...done };
  if (s.kind === 'back') return { weight: s.weight, targetReps: s.targetReps, previousWeight: null, ...done };
  if (s.kind === 'heavy') return s.all ? { ...changeWeight(x, s.weight), ...done } : { heavySets: s.heavySets, targetReps: topReps(x, w), ...done };
  return done;
}
export const ignore = (x, s) => (s.kind === 'unavailable' ? { dismissedWeight: x.weight } : { dismissed: s.sessionId });
export const stopHeavy = (x, w) => ({ heavySets: 0, targetReps: topReps(x, w) });
// Übung von Hand geändert: Ein neues Startziel, Gewicht oder Gerät beginnt wieder beim Startziel.
export function editedExercise(old, x) {
  if (old && old.equip === x.equip && old.weight === x.weight && old.optional === x.optional && same(old.startReps, x.startReps)) return x;
  const keep = old && old.equip === x.equip && old.weight === x.weight;
  return { ...x, targetReps: [...x.startReps], heavySets: 0, previousWeight: keep ? x.previousWeight : null };
}

// 1 = gesteigert, 0 = gehalten, -1 = weniger
export function compareEntries(now, prev) {
  // Mehr Gewicht bei weniger Wiederholungen ist normal und zählt als Steigerung.
  if (!isBody(now) && topWeight(now) > topWeight(prev)) return 1;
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
  const body = isBody(entry), mine = e => e.name === entry.name && isBody(e) === body;
  const past = trained(sessions).flatMap(s => s.entries.filter(mine)).flatMap(doneSets).filter(x => x.reps > 0);
  if (!past.length || reps <= 0) return null;
  const all = past.concat(entries.filter(mine).flatMap(doneSets).filter(x => x !== set && x.reps > 0));
  const best = f => Math.max(...all.map(f));
  if (body) return reps > best(x => x.reps) ? { kind: 'reps', value: reps } : null;
  if (weight > best(x => x.weight)) return { kind: 'weight', value: weight };
  const rm = epley(weight, reps);
  return rm > best(x => epley(x.weight, x.reps)) + 0.01 ? { kind: 'rm', value: rm } : null;
}

// ---------- Airbike ----------
// Gespeichert wird, was eingetippt wurde (dist und unit: mi oder km). Kilometer werden daraus berechnet.
export const MILE = 1.609344;
export const bikeKm = b => (b.unit === 'mi' ? b.dist * MILE : b.dist);
export const bikeSpeed = b => bikeKm(b) / (b.seconds / 3600);
// Vergleichswert für verschieden lange Fahrten: So viele km wären es etwa in 10 Minuten gewesen.
// Riegel-Formel: Wer länger fährt, wird etwas langsamer. Unter 3 Minuten ist die Schätzung zu ungenau.
export const bikeForm = b => (b.seconds < 180 ? null : bikeKm(b) * (600 / b.seconds) ** (1 / 1.06));
export function bikeTotals(list) {
  const seconds = list.reduce((a, b) => a + b.seconds, 0), km = list.reduce((a, b) => a + bikeKm(b), 0);
  return { count: list.length, seconds, km, speed: seconds ? km / (seconds / 3600) : 0 };
}
// Minuten pro Woche, ab der ersten Fahrt. Wochen ohne Fahrt zählen als 0.
export function bikeWeeks(list, from, today) {
  const own = list.filter(b => b.date >= monday(from) && b.date <= today), out = [];
  if (!own.length) return out;
  for (let w = monday(own.map(b => b.date).sort()[0]); w <= today; w = addDays(w, 7)) {
    out.push({ date: w, v: own.filter(b => monday(b.date) === w).reduce((a, b) => a + b.seconds, 0) / 60 });
  }
  return out;
}

// ---------- Garmin ----------
// Gespeichert wird pro Training oder Fahrt: { start, seconds, avg, max, kcal }. avg und max = Puls.
// Die Reihenfolge ist immer gleich: Kraft, Airbike, Boxsack. Hinten kann etwas fehlen.
// Gibt es mehr Runden, wurde im Krafttraining zusätzlich gedrückt: Dann endet die Kraft mit der letzten Runde, in der mindestens 2 Sätze liegen.
export function guessLaps(laps, session) {
  const times = session ? session.entries.flatMap(doneSets).map(s => s.at).filter(Boolean) : [];
  const many = laps.length > 3 ? laps.map(l => times.filter(t => t >= l.start && t <= l.end).length >= 2).lastIndexOf(true) : 0;
  const last = Math.max(0, many);
  return laps.map((l, i) => (i <= last ? 'gym' : ['bike', 'box'][i - last - 1] || ''));
}
export function mergeLaps(laps) {
  const own = laps.filter(l => l.avg), time = own.reduce((a, l) => a + l.seconds, 0), kcal = laps.reduce((a, l) => a + (l.kcal || 0), 0);
  return { start: Math.min(...laps.map(l => l.start)), seconds: laps.reduce((a, l) => a + l.seconds, 0), kcal: kcal || null,
    avg: time ? Math.round(own.reduce((a, l) => a + l.avg * l.seconds, 0) / time) : null, max: Math.max(0, ...laps.map(l => l.max || 0)) || null };
}
// Höchster Puls rund um das Speichern eines Satzes
export function pulseAt(hr, at) {
  const own = hr.filter(([t]) => t >= at - 75000 && t <= at + 10000).map(r => r[1]);
  return own.length ? Math.max(...own) : null;
}
export const addPulse = (session, garmin, hr) => ({ ...session, garmin, entries: session.entries.map(e => ({ ...e,
  sets: e.sets.map(s => { const { hr: old, ...rest } = s, p = s.state === 'done' && s.at ? pulseAt(hr, s.at) : null; return p ? { ...rest, hr: p } : rest; }) })) });
// Meter pro Herzschlag. Steigt der Wert, leistet das Herz mit gleich vielen Schlägen mehr.
export const bikePulse = b => (b.garmin?.avg ? bikeKm(b) * 1000 / (b.garmin.avg * b.seconds / 60) : null);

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

// Gewichte aus einer Sicherung, fehlende oder falsche Werte werden zum Standard.
export function cleanWeights(v) {
  const d = defaultWeights(), o = v || {};
  const kh = Array.isArray(o.kh) ? [...new Set(o.kh.filter(x => num(x, .1, 999, null) !== null))].sort((a, c) => a - c).slice(0, 60) : [];
  return { bar: num(o.bar, 0, 100, d.bar), barStep: num(o.barStep, .1, 100, d.barStep), kh: kh.length ? kh : d.kh, cable: num(o.cable, .1, 100, d.cable), cableTotal: o.cableTotal === true };
}
function cleanExercise(x) {
  const from = x && (x.startReps || x.target); // "target" steht in älteren Sicherungen
  need(Array.isArray(from) && from.length, 'Eine Übung ist beschädigt.');
  const startReps = from.slice(0, 10).map(t => num(t, 1, 999, 10)), equip = EQ.includes(x.equip) ? x.equip : 'KB', optional = x.optional && startReps.length > 1 ? 1 : 0;
  return newExercise(str(x.name) || 'Übung', equip, startReps, num(x.weight, 0, 999, 0), str(x.range), {
    id: str(x.id) || uid(), ss: !!x.ss, optional, dismissed: str(x.dismissed) || null,
    targetReps: startReps.map((r, i) => num(Array.isArray(x.targetReps) ? x.targetReps[i] : null, 1, 999, r)),
    previousWeight: num(x.previousWeight, 0, 999, null), dismissedWeight: num(x.dismissedWeight, 0, 999, null),
    heavySets: Math.floor(num(x.heavySets, 0, startReps.length - optional - 1, 0)) });
}

function cleanGarmin(g) {
  const start = num(g?.start, 0, 1e14, null), seconds = num(g?.seconds, 1, 86400, null);
  return start === null || seconds === null ? {} : { garmin: { start, seconds, avg: num(g.avg, 20, 250, null), max: num(g.max, 20, 250, null), kcal: num(g.kcal, 1, 20000, null) } };
}

export function cleanBackup(b, today) {
  need(b && b.app === 'fitness-tracker' && b.version === 1, 'Das ist keine Sicherung dieser App.');
  need(Array.isArray(b.plan) && b.plan.length && Array.isArray(b.sessions) && Array.isArray(b.schedule) && b.schedule.length, 'Die Sicherung ist unvollständig.');
  const plan = b.plan.map(d => {
    need(d && str(d.id) && Array.isArray(d.exercises), 'Der Trainingsplan ist beschädigt.');
    return { id: str(d.id), name: str(d.name) || 'Training', ...(d.free === true ? { free: true } : {}), exercises: d.exercises.map(cleanExercise) };
  });
  const ids = plan.filter(d => !d.free).map(d => d.id);
  const schedule = b.schedule.map(r => {
    need(r && isDate(r.from) && r.days, 'Die Trainingstage sind beschädigt.');
    return { from: r.from, days: Object.fromEntries(ids.map(id => [id, num(r.days[id], 1, 7, 1)])) };
  }).sort((a, c) => a.from.localeCompare(c.from));
  const sessions = b.sessions.map(s => {
    need(s && isDate(s.date) && ['done', 'missed'].includes(s.status) && Array.isArray(s.entries), 'Ein Training ist beschädigt.');
    return { id: str(s.id) || uid(), dayId: str(s.dayId), dayName: str(s.dayName), status: s.status, date: s.date,
      plannedDate: isDate(s.plannedDate) ? s.plannedDate : null,
      startedAt: num(s.startedAt, 0, 1e14, null), endedAt: num(s.endedAt, 0, 1e14, null), ...cleanGarmin(s.garmin),
      entries: s.entries.map(e => {
        need(e && Array.isArray(e.sets), 'Ein Training ist beschädigt.');
        return { exId: str(e.exId), name: str(e.name) || 'Übung', equip: EQ.includes(e.equip) ? e.equip : 'KB', ss: !!e.ss,
          optional: e.optional ? 1 : 0, range: str(e.range), weight: num(e.weight, 0, 999, 0), note: str(e.note, 1000),
          heavySets: num(e.heavySets, 0, 10, 0), heavyWeight: num(e.heavyWeight, 0, 999, null),
          sets: e.sets.map(x => {
            const reps = num(x && x.reps, 0, 999, null), hr = num(x && x.hr, 20, 250, null);
            return { target: num(x && x.target, 1, 999, 1), reps, weight: num(x && x.weight, 0, 999, 0),
              state: x && x.state === 'done' && reps !== null ? 'done' : 'skipped', ...(hr ? { hr } : {}) };
          }) };
      }) };
  });
  // Ältere Sicherungen haben noch keine Airbike-Fahrten.
  const airbike = (Array.isArray(b.airbike) ? b.airbike : [])
    .filter(x => x && isDate(x.date) && num(x.seconds, 1, 86400, null) !== null && num(x.dist, .01, 999, null) !== null)
    .map(x => ({ id: str(x.id) || uid(), date: x.date, seconds: x.seconds, dist: x.dist, unit: x.unit === 'km' ? 'km' : 'mi', ...cleanGarmin(x.garmin) }));
  const boxing = (Array.isArray(b.boxing) ? b.boxing : []).filter(x => x && isDate(x.date) && num(x.seconds, 1, 86400, null) !== null)
    .map(x => ({ id: str(x.id) || uid(), date: x.date, seconds: x.seconds, ...cleanGarmin(x.garmin) }));
  const st = b.settings || {};
  // Ältere Sicherungen haben noch kein Körpergewicht.
  const bw = new Map();
  for (const x of Array.isArray(b.bodyweights) ? b.bodyweights : []) {
    const v = num(x && x.kg, 20, 400, null);
    if (x && isDate(x.date) && v !== null) bw.set(x.date, v);
  }
  return { plan, planVersion: num(b.planVersion, 0, 999, 0), schedule, sessions, startDate: isDate(b.startDate) ? b.startDate : today, airbike, boxing,
    bodyweights: [...bw].map(([date, kg]) => ({ date, kg })).sort((a, c) => a.date.localeCompare(c.date)),
    settings: { rest: num(st.rest, 10, 600, 90), timer: st.timer !== false, sound: st.sound !== false, ...(st.garmin === true ? { garmin: true } : {}), weights: cleanWeights(st.weights) } };
}
