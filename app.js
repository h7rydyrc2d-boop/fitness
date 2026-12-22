import * as L from './logic.js';
import * as db from './db.js';

const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = () => L.iso(new Date());
const kg = n => String(Math.round(n * 100) / 100);
const big = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '’');
const setCountText = n => `${n} ${n === 1 ? 'Satz' : 'Sätze'}`;
const parse = v => { const n = Number(String(v).trim().replace(',', '.')); return String(v).trim() !== '' && isFinite(n) && n >= 0 && n <= 999 ? n : null; };
const DAYS = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
const dayName = d => DAYS[L.weekday(d) - 1];
const short = d => `${d.slice(8)}.${d.slice(5, 7)}.`;
const long = d => `${dayName(d)}, ${short(d)}${d.slice(0, 4)}`;
const EQUIP = { KH: 'Kurzhantel', LH: 'Langhantel', KB: 'Kabel / Maschine', BW: 'Körpergewicht' };
const STATUS = {
  done: ['✓ erledigt', 'good'], madeup: ['✓ nachgeholt', 'good'], missed: ['✕ verschlafen', 'warn'],
  open: ['? offen', 'warn'], upcoming: ['geplant', 'muted'],
};

let meta, sessions, active;
const ui = { view: 'home', range: '4w', ex: null, metric: 'weight' };

const planDay = id => meta.plan.find(d => d.id === id);
const planEx = id => meta.plan.flatMap(d => d.exercises).find(x => x.id === id);
const title = s => planDay(s.dayId)?.name || s.dayName;
const rule = () => meta.schedule[meta.schedule.length - 1];

// ---------- Körpergewicht ----------
const bwOn = date => meta.bodyweights.find(b => b.date === date);
const bwLast = () => meta.bodyweights[meta.bodyweights.length - 1];
// Eingabe fürs heutige Körpergewicht. "where" unterscheidet die Stellen in der App.
function bwForm(where, label = 'Körpergewicht heute') {
  const now = bwOn(today()), last = bwLast();
  return `<div class="row bottom"><label class="field grow">${label} (kg)<input id="bw-${where}" inputmode="decimal" value="${now ? kg(now.kg) : ''}" placeholder="${last ? `zuletzt ${kg(last.kg)}` : 'z.B. 78.5'}"></label>
    <button class="btn slim" data-act="saveBw" data-w="${where}">${now ? 'Ändern' : 'Speichern'}</button></div>`;
}

// ---------- Kleine Helfer ----------
let toastTimer;
function toast(text) {
  const t = $('#toast'); t.textContent = text; t.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 3200);
}
// Zeigt eine Auswahl von unten. Liefert den Wert der gedrückten Taste oder ''.
function sheet(head, text, buttons) {
  return new Promise(done => {
    const d = $('#sheet');
    d.innerHTML = `<div class="choices"><h2>${esc(head)}</h2><p>${esc(text)}</p>${buttons.map(([v, label, cls = '']) =>
      `<button class="btn ${cls}" value="${esc(v)}">${esc(label)}</button>`).join('')}<button class="btn" value="">Abbrechen</button></div>`;
    // Direkt beim Tippen auswerten, nicht erst beim verzögerten close-Ereignis.
    d.onclick = ev => { const b = ev.target.closest('button'); if (b) { d.close(); done(b.value); } };
    d.oncancel = () => done('');
    d.showModal();
  });
}
async function safe(promise) {
  try { await promise; return true; } catch (e) {
    console.error(e); toast('Speichern hat nicht geklappt. Bitte nochmals versuchen.'); return false;
  }
}
const saveMeta = () => safe(db.saveMeta(meta));
async function putSession(s) {
  if (!await safe(db.saveSession(s))) return false;
  sessions = sessions.filter(x => x.id !== s.id).concat(s);
  return true;
}
function go(view, extra = {}) { Object.assign(ui, { view }, extra); render(); scrollTo(0, 0); }

// ---------- Startbildschirm ----------
const targetText = x => `${x.target.join('/')}${x.equip === 'BW' ? '' : ` · ${kg(x.weight)} kg`}`;

function exerciseList(day) {
  return `<div class="list">${day.exercises.map((x, i) => `<div class="item"><div class="grow">${esc(x.name)}
    ${x.ss && i ? '<span class="tag">Superset</span>' : ''}${L.progression(x, sessions) ? '<div class="small good">↑ Steigerung möglich</div>' : ''}</div>
    <div class="end">${esc(targetText(x))}</div></div>`).join('')}</div>`;
}

function homeView() {
  const t = today();
  const all = L.slots(meta.schedule, L.addDays(t, -6), L.addDays(t, 13)).map(s => ({ ...s, st: L.slotStatus(s, sessions, t) }));
  const start = L.firstDay(meta.startDate, sessions);
  const missedToday = all.find(s => s.date === t && s.st === 'missed');
  const next = all.find(s => s.date >= t && s.st === 'upcoming');
  const old = all.filter(s => s.date < t && s.date >= start && (s.st === 'missed' || s.st === 'open')).reverse();
  const mon = L.monday(t);
  const week = L.slots(meta.schedule, mon, L.addDays(mon, 6));
  const lastSafe = meta.lastBackup || sessions.map(s => s.date).sort()[0];
  const isToday = next && next.date === t;

  return `<header><p class="muted">${long(t)}</p><h1>${active ? 'Du bist mitten im Training' : isToday ? 'Heute: ' + esc(planDay(next.dayId).name) : 'Heute kein Training geplant'}</h1></header>
  ${needsInstall() ? `<section class="card"><h3>Zuerst auf den Home-Bildschirm legen</h3><p class="small muted">Tippe in Safari auf «Teilen» und dann auf «Zum Home-Bildschirm». Trage deine Trainings erst dort ein, denn Safari und die App auf dem Home-Bildschirm speichern getrennt.</p></section>` : ''}
  <div class="week">${week.map(s => { const [label, cls] = s.date < start ? ['–', 'muted'] : STATUS[L.slotStatus(s, sessions, t)];
    return `<div><b>${dayName(s.date).slice(0, 2)} · ${esc(planDay(s.dayId).name)}</b><span class="${cls}">${label}</span></div>`; }).join('')}</div>
  ${active ? `<section class="card"><h2>${esc(active.dayName)}</h2><p class="muted">Begonnen am ${long(active.date)}. ${setCountText(L.sessionStats(active).sets)} gespeichert.</p>
    <button class="btn main" data-act="resume">Weiter trainieren</button><button class="btn" data-act="endWorkout">Training beenden</button></section>` : ''}
  ${(active || isToday) && !bwOn(t) ? `<section class="card">${bwForm('home')}<p class="small muted">Vor dem Training wägen, oder nach dem Training eintragen.</p></section>` : ''}
  ${!active ? old.map(s => `<section class="card"><h3>${esc(planDay(s.dayId).name)} von ${dayName(s.date)} ${s.st === 'missed' ? 'nachholen?' : 'ist noch offen'}</h3>
    <div class="row"><button class="btn slim grow" data-act="start" data-day="${s.dayId}" data-slot="${s.date}">Jetzt nachholen</button>
    ${s.st === 'open' ? `<button class="btn slim grow" data-act="miss" data-day="${s.dayId}" data-slot="${s.date}">Verschlafen</button>` : ''}
    <button class="btn slim grow" data-act="backfill" data-day="${s.dayId}" data-slot="${s.date}">Nachtragen</button></div></section>`).join('') : ''}
  ${missedToday && !active ? `<section class="card"><h3>Heute verschlafen: ${esc(planDay(missedToday.dayId).name)}</h3><p class="small muted">Ist eingetragen. Du kannst es heute noch machen oder an einem anderen Tag nachholen.</p>
    <div class="row"><button class="btn slim grow" data-act="start" data-day="${missedToday.dayId}" data-slot="${t}">Doch trainieren</button><button class="btn slim grow" data-act="unmiss" data-day="${missedToday.dayId}" data-slot="${t}">Rückgängig</button></div></section>` : ''}
  ${!active && next ? `<section class="card"><div><h2>${esc(planDay(next.dayId).name)}</h2><p class="muted">${isToday ? 'Heute geplant' : 'Als Nächstes am ' + long(next.date)}</p></div>
    <button class="btn main" data-act="start" data-day="${next.dayId}" ${isToday ? `data-slot="${next.date}"` : ''}>${isToday ? 'Training starten' : 'Jetzt schon trainieren'}</button>
    <div class="row">${isToday ? `<button class="btn grow" data-act="miss" data-day="${next.dayId}" data-slot="${t}">Verschlafen</button>` : ''}
    <button class="btn grow" data-act="choose">Anderes Training</button></div>${exerciseList(planDay(next.dayId))}</section>` : ''}
  ${sessions.length && L.daysBetween(lastSafe, t) > 14 ? `<section class="card"><h3>Zeit für eine Sicherung</h3><p class="small muted">Deine Daten liegen nur auf diesem Handy. ${meta.lastBackup ? `Letzte Sicherung: ${short(meta.lastBackup)}` : 'Du hast noch keine Sicherung.'}</p><button class="btn" data-act="export">Daten sichern</button></section>` : ''}`;
}
const isIOS = /iPhone|iPad/.test(navigator.userAgent);
const needsInstall = () => isIOS && !navigator.standalone && !matchMedia('(display-mode: standalone)').matches;

async function startWorkout(dayId, slotDate) {
  if (active) return toast('Beende zuerst das laufende Training.');
  const day = planDay(dayId), t = today();
  if (!day.exercises.length) return toast('Dieser Tag hat noch keine Übungen.');
  const a = { id: L.uid(), dayId, dayName: day.name, status: 'done', date: t, startedAt: Date.now(), endedAt: null,
    plannedDate: slotDate || L.linkSlot(meta.schedule, sessions, dayId, t), entries: L.newEntries(day), pos: 0, restEnd: null };
  if (!await safe(db.saveActive(a))) return;
  active = a;
  setPos(0); go('workout');
}

// ---------- Während dem Training ----------
let cur = { reps: 0, weight: 0 };
let lastSave = 0;
function setPos(p) {
  active.pos = p;
  const { e, s } = L.buildSteps(active.entries)[p];
  const entry = active.entries[e], set = entry.sets[s];
  const before = entry.sets.slice(0, s).filter(x => x.state === 'done').pop();
  cur = set.state === 'done' ? { reps: set.reps, weight: set.weight } : { reps: set.target, weight: before ? before.weight : entry.weight };
}
const clock = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

function workoutView() {
  const steps = L.buildSteps(active.entries), st = steps[active.pos];
  const entry = active.entries[st.e], set = entry.sets[st.s], ex = planEx(entry.exId);
  const nBlocks = steps[steps.length - 1].block + 1;
  const partners = L.blocks(active.entries)[st.block];
  const last = L.lastEntry(sessions, entry.exId, active);
  const prev = last && last.entry.sets[st.s]?.state === 'done' ? last.entry.sets[st.s] : null;
  const body = L.isBody(entry);
  const hint = ex && !L.doneSets(entry).length ? L.progression(ex, sessions) : null;
  const optional = st.s >= entry.sets.length - entry.optional;
  return `<div class="workout">
    <div class="row"><button class="icon" data-act="pause" aria-label="Zur Übersicht">‹</button>
      <div class="grow"><b>Übung ${st.block + 1}/${nBlocks} · Satz ${st.s + 1}/${entry.sets.length}</b><div class="small muted">${esc(active.dayName)}</div></div>
      <button class="btn slim" data-act="endWorkout">Beenden</button></div>
    <div class="bar"><i style="width:${active.pos / steps.length * 100}%"></i></div>
    <div><h1>${esc(entry.name)}</h1><p class="muted small">${partners.length > 1 ? `Superset mit ${esc(partners.filter(i => i !== st.e).map(i => active.entries[i].name).join(', '))} · ` : ''}${body ? 'Körpergewicht' : `Startgewicht ${esc(entry.range || '–')}`}${optional ? ' · freiwilliger Satz' : ''}</p></div>
    ${hint ? `<div class="hint"><div><b class="good">↑ Steigerung möglich</b><div class="small">Letztes Mal hast du in allen Sätzen das Ziel geschafft.</div></div>
      <div class="row">${hint.steps.map(n => `<button class="btn slim" data-act="raise" data-n="${n}">+${kg(n)} ${hint.body ? 'Wdh pro Satz' : 'kg'}</button>`).join('')}<button class="btn slim muted" data-act="ignore" data-s="${esc(hint.sessionId)}">Ignorieren</button></div></div>` : ''}
    <div class="dots">${entry.sets.map((x, i) => `<span class="${i === st.s ? 'now' : ''}">${x.state === 'done' ? x.reps : x.state === 'skipped' ? '–' : '·'}</span>`).join('')}</div>
    <div class="push ask"><h2>Wie viele Wiederholungen hast du gemacht?</h2><p class="muted">Ziel ${set.target} · ${prev ? `letztes Mal ${prev.reps}${body ? '' : ` × ${kg(prev.weight)} kg`}` : 'noch kein Vergleich'}</p></div>
    <div class="stepper"><button class="step" data-act="reps" data-n="-1" aria-label="Eine Wiederholung weniger">−</button>
      <input id="reps" data-in="reps" inputmode="numeric" value="${cur.reps}" aria-label="Wiederholungen"><button class="step" data-act="reps" data-n="1" aria-label="Eine Wiederholung mehr">+</button></div>
    ${body ? '' : `<div class="stepper kg"><button class="step" data-act="kg" data-n="-1" aria-label="Weniger Gewicht">−</button>
      <label><input id="kg" data-in="kg" inputmode="decimal" value="${kg(cur.weight)}" aria-label="Gewicht in kg"><span class="muted">kg</span></label><button class="step" data-act="kg" data-n="1" aria-label="Mehr Gewicht">+</button></div>`}
    <div class="timer row" id="timer" hidden><span class="muted small" id="restLabel">Pause</span><b class="grow" id="rest"></b><button class="btn slim" data-act="restMore">+30 s</button><button class="btn slim" data-act="restStop">Weg</button></div>
    <button class="btn main" data-act="saveSet">Satz speichern</button>
    <div class="three"><button class="btn" data-act="back" ${active.pos ? '' : 'disabled'}>Zurück</button><button class="btn" data-act="skipSet">Satz auslassen</button><button class="btn" data-act="skipEx">Übung auslassen</button></div>
    <details ${entry.note ? 'open' : ''}><summary>Notiz zur Übung</summary><textarea data-in="note" maxlength="1000" aria-label="Notiz">${esc(entry.note)}</textarea></details>
  </div>`;
}

let audio, wake;
function unlockSound() {
  if (!meta.settings.sound) return;
  try { audio ||= new AudioContext(); if (audio.state !== 'running') audio.resume(); } catch { /* ohne Ton weiter */ }
}
function beep() {
  if (!audio || audio.state !== 'running') return;
  [0, .25].forEach(at => {
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + at;
    o.frequency.value = 880; g.gain.setValueAtTime(.25, t); g.gain.exponentialRampToValueAtTime(.001, t + .2);
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + .2);
  });
}
async function keepAwake() {
  try {
    if (ui.view === 'workout' && document.visibilityState === 'visible') { if (!wake || wake.released) wake = await navigator.wakeLock.request('screen'); }
    else if (wake) { const w = wake; wake = null; await w.release(); }
  } catch { /* nicht überall verfügbar */ }
}
function tick() {
  const box = $('#timer');
  if (!box || !active) return;
  box.hidden = !active.restEnd;
  if (!active.restEnd) return;
  const left = active.restEnd - Date.now();
  $('#rest').textContent = left > 0 ? clock(left) : 'Weiter geht’s!';
  $('#restLabel').hidden = left <= 0;
  if (left <= 0 && !active.beeped) { active.beeped = true; if (left > -2000 && meta.settings.sound) beep(); }
}
setInterval(tick, 250);

async function nextStep(from) {
  const steps = L.buildSteps(active.entries);
  let p = from;
  while (p < steps.length && active.entries[steps[p].e].sets[steps[p].s].state) p++;
  if (p >= steps.length) p = steps.findIndex(x => !active.entries[x.e].sets[x.s].state);
  if (p < 0) return finishWorkout();
  setPos(p);
  await safe(db.saveActive(active));
  render(); scrollTo(0, 0);
}
async function finishWorkout() {
  const a = active;
  a.entries.forEach(e => e.sets.forEach(s => { if (!s.state) s.state = 'skipped'; }));
  if (!L.sessionStats(a).sets) {
    if (!await safe(db.saveActive(null))) return;
    active = null; go('home'); return toast('Kein Satz erfasst, das Training wurde nicht gespeichert.');
  }
  const { pos, restEnd, beeped, ...s } = a;
  s.endedAt = Math.max(a.startedAt, ...a.entries.flatMap(e => e.sets.map(x => x.at || 0)));
  if (!await safe(db.finish(s))) return;
  sessions = sessions.concat(s); active = null;
  go('summary', { id: s.id });
}

// ---------- Zusammenfassung ----------
function summaryView() {
  const s = sessions.find(x => x.id === ui.id), st = L.sessionStats(s), prev = L.previousSession(sessions, s);
  const pst = prev && L.sessionStats(prev);
  const diff = pst ? st.volume - pst.volume : 0;
  const moved = s.entries.filter(e => { const x = planEx(e.exId); return x && !L.isBody(e) && L.doneSets(e).length && L.topWeight(e) > 0 && L.topWeight(e) !== x.weight; });
  return `<header><p class="muted">${long(s.date)}</p><h1>${esc(s.dayName)} geschafft</h1></header>
  <section class="card"><div class="tiles"><div><b>${st.minutes ?? '–'}</b>Minuten</div><div><b>${big(st.volume)}</b>kg Volumen</div><div><b>${st.hit}/${st.sets}</b>Sätze im Ziel</div></div>
    ${st.bodyReps ? `<p>${st.bodyReps} Wiederholungen mit Körpergewicht</p>` : ''}
    <p class="${prev && diff > 0 ? 'good' : 'muted'}">${prev ? `${diff > 0 ? '↑ ' : diff < 0 ? '↓ ' : ''}${diff === 0 ? 'Gleich viel Volumen wie' : `${big(Math.abs(diff))} kg ${diff > 0 ? 'mehr' : 'weniger'} Volumen als`} am ${short(prev.date)}` : 'Das ist dein erstes Training dieser Art. Ab dem nächsten Mal siehst du hier den Vergleich.'}</p></section>
  ${s.date === today() ? `<section class="card">${bwOn(s.date) ? `<p>✓ Körpergewicht heute: <b>${kg(bwOn(s.date).kg)} kg</b></p>` : bwForm('summary')}</section>` : ''}
  ${moved.length ? `<section class="card"><h3>Gewicht fürs nächste Mal übernehmen?</h3>${moved.map(e => `<div class="row"><div class="grow">${esc(e.name)}<div class="small muted">Plan ${kg(planEx(e.exId).weight)} kg · heute ${kg(L.topWeight(e))} kg</div></div><button class="btn slim" data-act="adopt" data-ex="${esc(e.exId)}" data-w="${L.topWeight(e)}">${kg(L.topWeight(e))} kg</button></div>`).join('')}</section>` : ''}
  <section class="card"><h3>Übungen</h3><div class="list">${s.entries.map(e => {
    const old = L.lastEntry(sessions, e.exId, s), n = L.doneSets(e).length;
    const c = n && old && L.isBody(old.entry) === L.isBody(e) ? L.compareEntries(e, old.entry) : null;
    return `<div class="item"><div class="grow">${esc(e.name)}<div class="small muted">${setText(e)}</div></div><div class="end ${c === 1 ? 'good' : ''}">${!n ? 'ausgelassen' : c === null ? 'neu' : ['↓ weniger', '= gehalten', '↑ gesteigert'][c + 1]}</div></div>`; }).join('')}</div></section>
  <button class="btn main" data-act="tab" data-v="home">Fertig</button>`;
}
function setText(e) {
  const d = L.doneSets(e);
  if (!d.length) return '–';
  const w = [...new Set(d.map(s => s.weight))];
  if (L.isBody(e)) return d.map(s => s.reps).join('/');
  return w.length === 1 ? `${d.map(s => s.reps).join('/')} · ${kg(w[0])} kg` : d.map(s => `${s.reps}×${kg(s.weight)}`).join(' · ') + ' kg';
}

// ---------- Verlauf ----------
function historyView() {
  const t = today();
  const list = [...sessions].sort((a, b) => b.date.localeCompare(a.date) || (b.endedAt || 0) - (a.endedAt || 0));
  return `<header class="row between"><h1>Verlauf</h1><button class="btn slim" data-act="choosePast">+ Nachtragen</button></header>
  ${list.length ? `<section class="card"><div class="list">${list.map(s => {
    if (s.status === 'missed') {
      const st = L.slotStatus({ date: s.plannedDate, dayId: s.dayId }, sessions, t);
      const fixed = st === 'done' || st === 'madeup';
      return `<button class="item" data-act="missedMenu" data-id="${esc(s.id)}"><span class="grow">${esc(title(s))}<span class="small muted" style="display:block">${long(s.date)}</span></span><span class="end ${fixed ? '' : 'warn'}">${fixed ? 'verschlafen,<br>nachgeholt' : '✕ verschlafen'}</span></button>`;
    }
    const st = L.sessionStats(s);
    return `<button class="item" data-act="edit" data-id="${esc(s.id)}"><span class="grow">${esc(title(s))}<span class="small muted" style="display:block">${long(s.date)}${s.plannedDate && s.plannedDate < s.date ? ` · nachgeholt vom ${short(s.plannedDate)}` : ''}</span></span><span class="end">${st.volume ? big(st.volume) + ' kg' : st.bodyReps + ' Wdh'}<br>${setCountText(st.sets)}</span></button>`;
  }).join('')}</div></section>` : '<section class="card"><p class="muted">Hier erscheinen deine Trainings, sobald du das erste gemacht hast.</p></section>'}`;
}

// ---------- Training bearbeiten / nachtragen ----------
function openEditor(session, isNew) { go('edit', { draft: structuredClone(session), isNew }); }
function newPast(dayId, slot) {
  const day = planDay(dayId), entries = L.newEntries(day);
  entries.forEach(e => e.sets.forEach(s => { s.state = 'done'; s.reps = s.target; }));
  openEditor({ id: L.uid(), dayId, dayName: day.name, status: 'done', date: slot || today(), plannedDate: slot || null, startedAt: null, endedAt: null, entries }, true);
}
function editView() {
  const d = ui.draft;
  return `<header class="row"><button class="icon" data-act="tab" data-v="history" aria-label="Zurück">‹</button><h2 class="grow">${esc(d.dayName)} ${ui.isNew ? 'nachtragen' : 'bearbeiten'}</h2></header>
  <section class="card"><label class="field">Wann hast du trainiert?<input type="date" data-in="date" max="${today()}" value="${d.date}"></label>
  <p class="small muted">${ui.isNew ? 'Deine Zielwerte sind schon eingetragen. Passe an, was anders war. ' : ''}Leeres Feld = Satz nicht gemacht.</p></section>
  ${d.entries.map((e, i) => `<section class="card"><h3>${esc(e.name)}</h3><div class="sets ${L.isBody(e) ? 'body' : ''}"><span></span><span class="small muted">Wdh</span>${L.isBody(e) ? '' : '<span class="small muted">kg</span>'}
    ${e.sets.map((s, j) => `<span class="muted small">Satz ${j + 1}</span><input class="cell" inputmode="numeric" data-in="eReps" data-e="${i}" data-s="${j}" aria-label="${esc(e.name)} Satz ${j + 1} Wiederholungen" value="${s.state === 'done' ? s.reps : ''}">${L.isBody(e) ? '' : `<input class="cell" inputmode="decimal" data-in="eKg" data-e="${i}" data-s="${j}" aria-label="${esc(e.name)} Satz ${j + 1} Gewicht" value="${kg(s.weight)}">`}`).join('')}</div>
    <label class="field">Notiz<input data-in="eNote" data-e="${i}" maxlength="1000" value="${esc(e.note)}"></label></section>`).join('')}
  <button class="btn main" data-act="saveEdit">Speichern</button>${ui.isNew ? '' : '<button class="btn danger" data-act="deleteSession">Training löschen</button>'}`;
}

// ---------- Report ----------
const METRICS = {
  weight: ['Gewicht', 'kg', L.topWeight], volume: ['Volumen', 'kg', L.volume], rm: ['Max. (1RM)', 'kg', L.best1RM],
  total: ['Gesamt-Wdh', 'Wdh', L.totalReps], max: ['Max. pro Satz', 'Wdh', L.maxReps],
};
function rangeStart() {
  const t = today();
  return ui.range === '4w' ? L.addDays(t, -27) : ui.range === '3m' ? L.addDays(t, -90) : L.firstDay(meta.startDate, sessions);
}
const charts = {};
function bodyReport() {
  const all = meta.bodyweights, pts = all.filter(b => b.date >= rangeStart()).map(b => ({ date: b.date, v: b.kg }));
  charts.bw = pts.length ? { pts, unit: 'kg' } : null;
  const d = pts.length > 1 ? Math.round((pts[pts.length - 1].v - pts[0].v) * 10) / 10 : null;
  return `<section class="card"><h2>Körpergewicht</h2>
    ${pts.length ? `<p class="muted">${d === null ? 'Ab dem zweiten Eintrag siehst du hier die Entwicklung.' : d === 0 ? `Gleich wie am ${short(pts[0].date)}` : `${d > 0 ? '+' : '−'}${kg(Math.abs(d))} kg seit ${short(pts[0].date)}`}</p>
      <p class="small muted" id="bw-readout">${readout(pts[pts.length - 1], 'kg')}</p>${chart(pts, 'Körpergewicht', 'bw')}` : `<p class="muted">${all.length ? 'In diesem Zeitraum gibt es keine Einträge.' : 'Noch keine Einträge. Du wirst vor und nach jedem Training gefragt.'}</p>`}
    ${bwForm('report')}
    ${all.length ? `<details><summary>Alle Einträge</summary><table><tr><th>Datum</th><th>kg</th><th></th></tr>${[...all].reverse().map(b => `<tr><td>${short(b.date)}${b.date.slice(0, 4)}</td><td>${kg(b.kg)}</td><td><button class="btn slim" data-act="delBw" data-d="${b.date}" aria-label="Eintrag vom ${short(b.date)} löschen">✕</button></td></tr>`).join('')}</table></details>` : ''}</section>`;
}
function reportView() {
  const t = today(), start = L.firstDay(meta.startDate, sessions);
  const from = [rangeStart(), start].sort().pop();
  const r = L.regularity(meta.schedule, sessions, from, t);
  const streak = L.weekStreak(meta.schedule, sessions, start, t);
  const names = [...new Set([...meta.plan.flatMap(d => d.exercises.map(x => x.name)), ...L.trained(sessions).flatMap(s => s.entries.map(e => e.name))])];
  if (!names.includes(ui.ex)) ui.ex = names.find(n => L.history(sessions, n).points.length) || names[0];
  const weeks = L.weekSummaries(sessions, rangeStart(), t);
  const seg = (list, val, act) => `<div class="seg">${list.map(([v, label]) => `<button data-act="${act}" data-v="${v}" aria-pressed="${v === val}">${label}</button>`).join('')}</div>`;
  return `<header><h1>Report</h1></header>
  ${seg([['4w', '4 Wochen'], ['3m', '3 Monate'], ['all', 'Alles']], ui.range, 'range')}
  <section class="card"><h2>Regelmässigkeit</h2>${r.planned ? `<div><div class="hero">${r.rate} %</div><p class="muted">${r.done + r.madeup} von ${r.planned} geplanten Trainings gemacht</p></div>
    <div class="tiles"><div><b>${r.done}</b>am geplanten Tag</div><div><b>${r.madeup}</b>nachgeholt</div><div><b>${r.missed}</b>verschlafen</div>${r.open ? `<div><b>${r.open}</b>offen</div>` : ''}<div><b>${streak}</b>volle ${streak === 1 ? 'Woche' : 'Wochen'} in Folge</div></div>` : '<p class="muted">Noch keine Trainings in diesem Zeitraum.</p>'}</section>
  ${ui.ex ? exerciseReport(seg) : ''}
  ${bodyReport()}
  <section class="card"><h2>Woche für Woche</h2>${weeks.length ? `<div class="list">${weeks.map(w => `<div class="item"><div class="grow">Woche vom ${short(w.week)}<div class="small muted">${w.compared ? `${w.kept} von ${w.compared} Übungen gesteigert oder gehalten` : 'Noch kein Vergleich möglich'}</div></div><div class="end ${w.up ? 'good' : ''}">${w.up ? `↑ ${w.up}` : ''}</div></div>`).join('')}</div>` : '<p class="muted">Nach deinem ersten Training steht hier, wie die Woche lief.</p>'}</section>`;

  function exerciseReport(seg) {
    const h = L.history(sessions, ui.ex);
    const keys = h.body ? ['total', 'max'] : ['weight', 'volume', 'rm'];
    if (!keys.includes(ui.metric)) ui.metric = keys[0];
    const [label, unit, f] = METRICS[ui.metric];
    const pts = h.points.filter(p => p.date >= rangeStart()).map(p => ({ date: p.date, v: Math.round(f(p.entry) * 10) / 10 }));
    charts.ex = pts.length ? { pts, unit } : null;
    const d = pts.length > 1 ? Math.round((pts[pts.length - 1].v - pts[0].v) * 10) / 10 : null;
    const best = k => h.points.reduce((m, p) => (METRICS[k][2](p.entry) > m.v ? { v: METRICS[k][2](p.entry), date: p.date } : m), { v: 0, date: null });
    return `<section class="card"><h2>Fortschritt pro Übung</h2><label class="field">Übung<select data-in="ex">${names.map(n => `<option ${n === ui.ex ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
    ${pts.length ? `${seg(keys.map(k => [k, METRICS[k][0]]), ui.metric, 'metric')}
      <p class="${d > 0 ? 'good' : 'muted'}">${d === null ? 'Ab dem zweiten Training siehst du hier die Entwicklung.' : d === 0 ? `Gleich geblieben seit ${short(pts[0].date)}` : `${d > 0 ? '↑ +' : '↓ −'}${kg(Math.abs(d))} ${unit} seit ${short(pts[0].date)}`}</p>
      <p class="small muted" id="ex-readout">${readout(pts[pts.length - 1], unit)}</p>${chart(pts, `${label} ${ui.ex}`, 'ex')}
      ${ui.metric === 'rm' ? '<p class="small muted">Geschätztes Gewicht, das du einmal schaffen würdest.</p>' : ''}
      <details><summary>Werte als Tabelle</summary><table><tr><th>Datum</th><th>${label} (${unit})</th></tr>${[...pts].reverse().map(p => `<tr><td>${short(p.date)}${p.date.slice(0, 4)}</td><td>${kg(p.v)}</td></tr>`).join('')}</table></details>` : `<p class="muted">${h.points.length ? 'In diesem Zeitraum gibt es keine Werte.' : 'Diese Übung hast du noch nicht erfasst.'}</p>`}
    ${h.points.length ? `<h3>Bestleistungen</h3><table>${keys.map(k => { const b = best(k); return b.date ? `<tr><td>${METRICS[k][0]}</td><td>${kg(Math.round(b.v * 10) / 10)} ${METRICS[k][1]}</td><td class="muted">${short(b.date)}${b.date.slice(2, 4)}</td></tr>` : ''; }).join('')}</table>` : ''}</section>`;
  }
}
const readout = (p, unit) => `${long(p.date)}: ${kg(p.v)} ${unit}`;

const CH = { w: 340, h: 200, l: 40, r: 44, t: 16, b: 26 };
function chart(pts, label, k) {
  const vals = pts.map(p => p.v);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (hi - lo < 2) { lo = Math.max(0, lo - 1); hi += 1; }
  const raw = (hi - lo) / 3, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw);
  lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
  const span = L.daysBetween(pts[0].date, pts[pts.length - 1].date);
  const x = p => CH.l + (span ? L.daysBetween(pts[0].date, p.date) / span : .5) * (CH.w - CH.l - CH.r);
  const y = v => CH.t + (1 - (v - lo) / (hi - lo)) * (CH.h - CH.t - CH.b);
  pts.forEach(p => { p.x = x(p); p.y = y(p.v); });
  const ticks = []; for (let v = lo; v <= hi + step / 2; v += step) ticks.push(v);
  const end = pts[pts.length - 1];
  return `<svg class="chart" data-k="${k}" viewBox="0 0 ${CH.w} ${CH.h}" role="img" aria-label="${esc(label)}">
    ${ticks.map(v => `<line x1="${CH.l}" x2="${CH.w - CH.r}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${CH.l - 7}" y="${y(v) + 4}" text-anchor="end">${v >= 1000 ? big(v) : kg(v)}</text>`).join('')}
    <text x="${span ? CH.l : end.x}" y="${CH.h - 6}" text-anchor="${span ? 'start' : 'middle'}">${short(pts[0].date)}</text>${span ? `<text x="${CH.w - CH.r}" y="${CH.h - 6}" text-anchor="end">${short(end.date)}</text>` : ''}
    <line id="${k}-cross" y1="${CH.t}" y2="${CH.h - CH.b}" x1="${end.x}" x2="${end.x}" stroke="var(--muted)" visibility="hidden"/>
    <polyline points="${pts.map(p => `${p.x},${p.y}`).join(' ')}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
    ${(pts.length <= 14 ? pts : [end]).map(p => `<circle cx="${p.x}" cy="${p.y}" r="4" fill="var(--accent)" stroke="var(--card)" stroke-width="2"/>`).join('')}
    <circle id="${k}-dot" r="6" cx="${end.x}" cy="${end.y}" fill="var(--accent)" stroke="var(--card)" stroke-width="2"/>
    <text class="end" x="${end.x + 9}" y="${end.y + 4}">${end.v >= 1000 ? big(end.v) : kg(end.v)}</text></svg>`;
}
function probe(ev) {
  const svg = ev.target.closest?.('.chart');
  const k = svg?.dataset.k, data = charts[k];
  if (!data) return;
  const box = svg.getBoundingClientRect(), px = (ev.clientX - box.left) / box.width * CH.w;
  const p = data.pts.reduce((a, b) => (Math.abs(b.x - px) < Math.abs(a.x - px) ? b : a));
  const c = $(`#${k}-cross`); c.setAttribute('x1', p.x); c.setAttribute('x2', p.x); c.setAttribute('visibility', 'visible');
  $(`#${k}-dot`).setAttribute('cx', p.x); $(`#${k}-dot`).setAttribute('cy', p.y);
  $(`#${k}-readout`).textContent = readout(p, data.unit);
}

// ---------- Plan ----------
function planView() {
  return `<header><h1>Trainingsplan</h1><p class="muted">Tippe auf eine Übung, um sie zu ändern. Erfasste Trainings bleiben, wie sie sind.</p></header>
  ${meta.plan.map(d => `<section class="card"><h2>${esc(d.name)}</h2><div class="row"><label class="field grow">Name<input data-in="dayName" data-day="${d.id}" maxlength="40" value="${esc(d.name)}"></label>
    <label class="field grow">Wochentag<select data-in="weekday" data-day="${d.id}">${DAYS.map((n, i) => `<option value="${i + 1}" ${rule().days[d.id] === i + 1 ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div>
    <div class="list">${d.exercises.map((x, i) => `<div class="row"><button class="item grow" data-act="editEx" data-day="${d.id}" data-i="${i}"><span class="grow">${esc(x.name)} ${x.ss && i ? '<span class="tag">Superset</span>' : ''}<span class="small muted" style="display:block">${esc(targetText(x))}</span></span></button>
      <button class="icon" data-act="moveEx" data-day="${d.id}" data-i="${i}" data-n="-1" aria-label="${esc(x.name)} nach oben" ${i ? '' : 'disabled'}>↑</button><button class="icon" data-act="moveEx" data-day="${d.id}" data-i="${i}" data-n="1" aria-label="${esc(x.name)} nach unten" ${i < d.exercises.length - 1 ? '' : 'disabled'}>↓</button></div>`).join('')}</div>
    <button class="btn" data-act="editEx" data-day="${d.id}" data-i="-1">+ Übung hinzufügen</button></section>`).join('')}`;
}
function exerciseView() {
  const x = ui.draft;
  return `<header class="row"><button class="icon" data-act="tab" data-v="plan" aria-label="Zurück">‹</button><h2 class="grow">${ui.i < 0 ? 'Neue Übung' : 'Übung ändern'}</h2></header>
  <section class="card"><label class="field">Name<input data-in="xName" maxlength="80" value="${esc(x.name)}"></label>
    <label class="field">Art<select data-in="xEquip">${Object.entries(EQUIP).map(([k, v]) => `<option value="${k}" ${k === x.equip ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    ${x.equip === 'BW' ? '' : `<label class="field">Aktuelles Gewicht (kg)<input data-in="xWeight" inputmode="decimal" value="${kg(x.weight)}"></label><label class="field">Startgewicht (zur Orientierung)<input data-in="xRange" maxlength="80" value="${esc(x.range)}"></label>`}</section>
  <section class="card"><h3>Ziel-Wiederholungen</h3><div class="sets body">${x.target.map((n, i) => `<span class="muted small">Satz ${i + 1}</span><input class="cell" inputmode="numeric" data-in="xTarget" data-s="${i}" aria-label="Ziel Satz ${i + 1}" value="${n}">`).join('')}</div>
    <div class="row"><button class="btn slim grow" data-act="setCount" data-n="-1" ${x.target.length > 1 ? '' : 'disabled'}>Satz entfernen</button><button class="btn slim grow" data-act="setCount" data-n="1" ${x.target.length < 10 ? '' : 'disabled'}>Satz dazu</button></div>
    ${x.target.length > 1 ? `<label class="check">Letzter Satz ist freiwillig<input type="checkbox" data-in="xOptional" ${x.optional ? 'checked' : ''}></label>` : ''}
    ${ui.i === 0 || (ui.i < 0 && !planDay(ui.day).exercises.length) ? '' : `<label class="check">Superset mit der Übung davor<input type="checkbox" data-in="xSs" ${x.ss ? 'checked' : ''}></label>`}</section>
  <button class="btn main" data-act="saveEx">Speichern</button>${ui.i < 0 ? '' : '<button class="btn danger" data-act="removeEx">Übung entfernen</button>'}`;
}

// ---------- Mehr ----------
function moreView() {
  const s = meta.settings;
  return `<header><h1>Mehr</h1></header>
  <section class="card"><h2>Pausentimer</h2><label class="check">Nach jedem Satz starten<input type="checkbox" data-in="timerOn" ${s.timer ? 'checked' : ''}></label>
    <label class="field">Pause in Sekunden<input data-in="restLen" inputmode="numeric" value="${s.rest}"></label>
    <label class="check">Ton am Ende<input type="checkbox" data-in="soundOn" ${s.sound ? 'checked' : ''}></label><p class="small muted">Der Ton kommt nur, solange die App offen ist und das iPhone nicht auf lautlos steht.</p></section>
  <section class="card"><h2>Deine Daten</h2><p class="small muted">Alles liegt nur auf diesem Gerät. Sichere es ab und zu, zum Beispiel in iCloud Drive. ${meta.lastBackup ? `Letzte Sicherung: ${long(meta.lastBackup)}.` : 'Du hast noch keine Sicherung.'}</p>
    <button class="btn" data-act="export">Daten sichern</button><button class="btn" data-act="import">Sicherung einlesen</button><input type="file" id="file" accept=".json,application/json" hidden></section>`;
}

async function exportData() {
  const t = today();
  const data = JSON.stringify({ app: 'fitness-tracker', version: 1, exportedAt: new Date().toISOString(), startDate: meta.startDate, plan: meta.plan, schedule: meta.schedule, settings: meta.settings, bodyweights: meta.bodyweights, sessions }, null, 1);
  const file = new File([data], `fitness-sicherung-${t}.json`, { type: 'application/json' });
  let shared = false;
  if (isIOS && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); shared = true; } catch (e) { if (e.name === 'AbortError') return; }
  }
  if (!shared) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  meta.lastBackup = t; await saveMeta(); render(); toast('Sicherung erstellt.');
}
async function importData(file) {
  let b;
  try { b = L.cleanBackup(JSON.parse(await file.text()), today()); } catch (e) {
    return toast(e instanceof SyntaxError ? 'Diese Datei kann ich nicht lesen.' : e.message);
  }
  const n = b.sessions.length;
  if (await sheet('Sicherung einlesen?', `Die Datei enthält ${n} ${n === 1 ? 'Eintrag' : 'Einträge'}. Alles, was jetzt in der App steht (${sessions.length}${active ? ' und das laufende Training' : ''}), wird ersetzt.`, [['ok', 'Ersetzen', 'danger']]) !== 'ok') return;
  const { sessions: list, ...m } = b;
  m.lastBackup = null;
  if (!await safe(db.replaceAll(m, list))) return;
  meta = m; sessions = list; active = null; go('home'); toast('Sicherung eingelesen.');
}

// ---------- Aktionen ----------
const acts = {
  tab: d => go(d.v),
  range: d => { ui.range = d.v; render(); },
  metric: d => { ui.metric = d.v; render(); },
  start: d => startWorkout(d.day, d.slot),
  resume: () => { setPos(active.pos); go('workout'); },
  pause: () => go('home'),
  async choose() {
    const id = await sheet('Welches Training?', 'Wähle, was du heute machst.', meta.plan.map(d => [d.id, d.name]));
    if (id) startWorkout(id);
  },
  async choosePast() {
    const id = await sheet('Training nachtragen', 'Welches Training hast du gemacht?', meta.plan.map(d => [d.id, d.name]));
    if (id) newPast(id);
  },
  backfill: d => newPast(d.day, d.slot),
  async miss(d) {
    if (sessions.some(s => s.status === 'missed' && s.dayId === d.day && s.plannedDate === d.slot)) return;
    if (await putSession({ id: L.uid(), dayId: d.day, dayName: planDay(d.day).name, status: 'missed', date: d.slot, plannedDate: d.slot, startedAt: null, endedAt: null, entries: [] })) {
      render(); toast('Als verschlafen eingetragen.');
    }
  },
  async unmiss(d) {
    const s = sessions.find(x => x.status === 'missed' && x.dayId === d.day && x.plannedDate === d.slot);
    if (s && await safe(db.deleteSession(s.id))) { sessions = sessions.filter(x => x !== s); render(); }
  },
  async missedMenu(d) {
    const s = sessions.find(x => x.id === d.id), st = L.slotStatus({ date: s.plannedDate, dayId: s.dayId }, sessions, today());
    const free = st === 'missed' && planDay(s.dayId);
    const v = await sheet(`${title(s)} verschlafen`, long(s.date), [...(free ? [['start', 'Jetzt nachholen'], ['past', 'Schon nachgeholt, nachtragen']] : []), ['del', 'Eintrag löschen', 'danger']]);
    if (v === 'start') startWorkout(s.dayId, s.plannedDate);
    if (v === 'past') newPast(s.dayId, s.plannedDate);
    if (v === 'del' && await safe(db.deleteSession(s.id))) { sessions = sessions.filter(x => x.id !== s.id); render(); }
  },

  reps(d) { cur.reps = Math.min(999, Math.max(0, cur.reps + Number(d.n))); $('#reps').value = cur.reps; },
  kg(d) {
    const e = active.entries[L.buildSteps(active.entries)[active.pos].e];
    cur.weight = Math.min(999, Math.max(0, cur.weight + Number(d.n) * L.stepFor(e.equip))); $('#kg').value = kg(cur.weight);
  },
  async saveSet() {
    if (Date.now() - lastSave < 500) return; // schützt vor Doppeltipp
    const step = L.buildSteps(active.entries)[active.pos], e = active.entries[step.e];
    const reps = parse($('#reps').value), weight = L.isBody(e) ? 0 : parse($('#kg').value);
    if (reps === null || !Number.isInteger(reps)) return toast('Bitte eine ganze Zahl bei den Wiederholungen eingeben.');
    if (weight === null) return toast('Bitte ein gültiges Gewicht eingeben.');
    lastSave = Date.now();
    unlockSound();
    Object.assign(e.sets[step.s], { reps, weight, state: 'done', at: Date.now() });
    active.restEnd = meta.settings.timer && step.rest ? Date.now() + meta.settings.rest * 1000 : null;
    active.beeped = false;
    await nextStep(active.pos + 1);
  },
  async back() {
    if (!active.pos) return;
    setPos(active.pos - 1); await safe(db.saveActive(active)); render();
  },
  skipSet() {
    const st = L.buildSteps(active.entries)[active.pos];
    Object.assign(active.entries[st.e].sets[st.s], { state: 'skipped', reps: null });
    return nextStep(active.pos + 1);
  },
  skipEx() {
    const st = L.buildSteps(active.entries)[active.pos];
    active.entries[st.e].sets.forEach(s => { if (s.state !== 'done') s.state = 'skipped'; });
    return nextStep(active.pos + 1);
  },
  restMore() { active.restEnd = Math.max(active.restEnd, Date.now()) + 30000; active.beeped = false; tick(); safe(db.saveActive(active)); },
  restStop() { active.restEnd = null; tick(); safe(db.saveActive(active)); },
  async raise(d) {
    const e = active.entries[L.buildSteps(active.entries)[active.pos].e], x = planEx(e.exId), n = Number(d.n);
    if (x.equip === 'BW') { x.target = x.target.map(v => v + n); e.sets.forEach((s, i) => { s.target = x.target[i] ?? s.target + n; }); }
    else { x.weight += n; e.weight = x.weight; e.sets.forEach(s => { s.weight = x.weight; }); }
    await saveMeta(); setPos(active.pos); await safe(db.saveActive(active)); render(); toast('Übernommen.');
  },
  async ignore(d) {
    planEx(active.entries[L.buildSteps(active.entries)[active.pos].e].exId).dismissed = d.s;
    await saveMeta(); render();
  },
  async endWorkout() {
    const n = L.sessionStats(active).sets;
    const v = await sheet('Training beenden?', n ? `Bisher gespeichert: ${setCountText(n)}. Der Rest gilt als ausgelassen.` : 'Du hast noch keinen Satz gespeichert.',
      [...(n ? [['end', 'Beenden und speichern', 'main']] : []), ['drop', 'Training verwerfen', 'danger']]);
    if (v === 'end') finishWorkout();
    if (v === 'drop' && await safe(db.saveActive(null))) { active = null; go('home'); }
  },
  async adopt(d) { planEx(d.ex).weight = Number(d.w); await saveMeta(); render(); toast('Für nächstes Mal übernommen.'); },

  edit: d => openEditor(sessions.find(s => s.id === d.id), false),
  async saveEdit() {
    const d = ui.draft, old = sessions.find(s => s.id === d.id);
    if (!L.isDate(d.date) || d.date > today()) return toast('Bitte ein Datum bis heute wählen.');
    for (const el of document.querySelectorAll('[data-in=eReps],[data-in=eKg]')) {
      const v = parse(el.value), empty = !el.value.trim();
      const s = d.entries[el.dataset.e].sets[el.dataset.s];
      if (el.dataset.in === 'eReps') {
        if (!empty && (v === null || !Number.isInteger(v))) { el.focus(); return toast('Diese Wiederholungen stimmen nicht.'); }
        Object.assign(s, empty ? { state: 'skipped', reps: null } : { state: 'done', reps: v });
      } else {
        if (v === null && s.state === 'done') { el.focus(); return toast('Dieses Gewicht stimmt nicht.'); }
        s.weight = v ?? 0;
      }
    }
    if (!L.sessionStats(d).sets) return toast('Trage mindestens einen Satz ein.');
    // Fester Termin bleibt, solange das Datum nicht davor liegt. Sonst neu zuordnen.
    if (!d.plannedDate || (d.date < d.plannedDate && d.date !== old?.date) || (old && d.date !== old.date && old.date === old.plannedDate)) d.plannedDate = L.linkSlot(meta.schedule, sessions, d.dayId, d.date, d.id);
    if (await putSession(d)) { go('history'); toast('Gespeichert.'); }
  },
  async deleteSession() {
    const d = ui.draft;
    if (await sheet('Training löschen?', `${d.dayName} vom ${long(d.date)} wird endgültig gelöscht.`, [['ok', 'Löschen', 'danger']]) !== 'ok') return;
    if (await safe(db.deleteSession(d.id))) { sessions = sessions.filter(s => s.id !== d.id); go('history'); toast('Gelöscht.'); }
  },

  editEx(d) {
    const i = Number(d.i);
    const x = i < 0 ? { id: L.uid(), name: '', equip: 'KH', target: [10, 10, 10], weight: 10, range: '', ss: false, optional: 0, dismissed: null } : planDay(d.day).exercises[i];
    go('exercise', { draft: structuredClone(x), day: d.day, i });
  },
  async moveEx(d) {
    const list = planDay(d.day).exercises, i = Number(d.i), j = i + Number(d.n);
    [list[i], list[j]] = [list[j], list[i]];
    list[0].ss = false;
    await saveMeta(); render();
  },
  setCount(d) {
    const x = ui.draft;
    if (d.n > 0) x.target.push(x.target[x.target.length - 1]); else x.target.pop();
    if (x.target.length < 2) x.optional = 0;
    render();
  },
  async saveEx() {
    const x = ui.draft, list = planDay(ui.day).exercises;
    x.name = x.name.trim();
    if (!x.name) return toast('Bitte einen Namen eingeben.');
    if (x.target.some(n => !Number.isInteger(n) || n < 1)) return toast('Bitte bei jedem Satz eine Zahl ab 1 eingeben.');
    if (x.equip === 'BW') x.weight = 0;
    if (x.weight === null) return toast('Bitte ein gültiges Gewicht eingeben.');
    if (ui.i < 0) list.push(x); else list[ui.i] = x;
    list[0].ss = false;
    if (await saveMeta()) { go('plan'); toast('Gespeichert.'); }
  },
  async removeEx() {
    if (await sheet('Übung entfernen?', `${ui.draft.name} verschwindet aus dem Plan. Bereits erfasste Werte bleiben im Verlauf.`, [['ok', 'Entfernen', 'danger']]) !== 'ok') return;
    const list = planDay(ui.day).exercises; list.splice(ui.i, 1);
    if (list[0]) list[0].ss = false;
    await saveMeta(); go('plan');
  },
  async saveBw(d) {
    const el = $(`#bw-${d.w}`), v = parse(el.value);
    if (v === null || v < 20 || v > 400) { el.focus(); return toast('Bitte dein Gewicht in kg eingeben, z.B. 78.5'); }
    const t = today(), entry = { date: t, kg: Math.round(v * 10) / 10 };
    meta.bodyweights = meta.bodyweights.filter(b => b.date !== t).concat(entry).sort((a, b) => a.date.localeCompare(b.date));
    if (await saveMeta()) { render(); toast(`${kg(entry.kg)} kg eingetragen.`); }
  },
  async delBw(d) {
    if (await sheet('Eintrag löschen?', `Körpergewicht vom ${long(d.d)}`, [['ok', 'Löschen', 'danger']]) !== 'ok') return;
    meta.bodyweights = meta.bodyweights.filter(b => b.date !== d.d);
    if (await saveMeta()) render();
  },
  export: exportData,
  import: () => $('#file').click(),
};

// Eingabefelder. "live" bei jedem Zeichen, "commit" beim Verlassen des Felds.
const live = {
  reps: v => { const n = parse(v); if (n !== null) cur.reps = Math.round(n); },
  kg: v => { const n = parse(v); if (n !== null) cur.weight = n; },
  note: v => { active.entries[L.buildSteps(active.entries)[active.pos].e].note = v; safe(db.saveActive(active)); },
  date: v => { ui.draft.date = v; },
  eNote: (v, d) => { ui.draft.entries[d.e].note = v; },
  xName: v => { ui.draft.name = v; },
  xWeight: v => { ui.draft.weight = parse(v); },
  xRange: v => { ui.draft.range = v; },
  xTarget: (v, d) => { ui.draft.target[d.s] = parse(v); },
};
const commit = {
  ex: v => { ui.ex = v; render(); },
  xEquip: v => { const x = ui.draft; if (x.equip === 'BW' && v !== 'BW' && !x.weight) x.weight = 10; x.equip = v; render(); },
  xOptional: (v, d, el) => { ui.draft.optional = el.checked ? 1 : 0; },
  xSs: (v, d, el) => { ui.draft.ss = el.checked; },
  async dayName(v, d) { planDay(d.day).name = v.trim() || planDay(d.day).name; await saveMeta(); render(); },
  async weekday(v, d) {
    const days = { ...rule().days, [d.day]: Number(v) }, t = today();
    if (rule().from === t) rule().days = days; else meta.schedule.push({ from: t, days });
    await saveMeta(); render();
  },
  timerOn: (v, d, el) => { meta.settings.timer = el.checked; saveMeta(); },
  soundOn: (v, d, el) => { meta.settings.sound = el.checked; saveMeta(); },
  restLen(v, d, el) {
    const n = parse(v);
    if (n === null || n < 10 || n > 600) { el.value = meta.settings.rest; return toast('Bitte 10 bis 600 Sekunden.'); }
    meta.settings.rest = Math.round(n); saveMeta();
  },
};

// ---------- Rahmen ----------
const VIEWS = { home: homeView, workout: workoutView, summary: summaryView, history: historyView, edit: editView, report: reportView, plan: planView, exercise: exerciseView, more: moreView };
const TABS = [
  ['home', 'Heute', '<path d="M4 9v6M7 6v12M17 6v12M20 9v6M7 12h10"/>'],
  ['history', 'Verlauf', '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'],
  ['report', 'Report', '<path d="M4 18l5-6 4 3 7-9"/>'],
  ['plan', 'Plan', '<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>'],
  ['more', 'Mehr', '<path d="M4 8h9M19 8h1M4 16h1M11 16h9"/><circle cx="16" cy="8" r="2.5"/><circle cx="8" cy="16" r="2.5"/>'],
];
function render() {
  document.body.classList.toggle('full', ['workout', 'summary', 'edit', 'exercise'].includes(ui.view));
  $('#app').innerHTML = VIEWS[ui.view]();
  $('#tabs').innerHTML = TABS.map(([v, label, path]) => `<button data-act="tab" data-v="${v}" ${v === ui.view ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg>${label}</button>`).join('');
  tick(); keepAwake();
}

document.addEventListener('click', ev => {
  const el = ev.target.closest('[data-act]');
  if (el && !el.disabled) acts[el.dataset.act](el.dataset);
});
document.addEventListener('input', ev => { const el = ev.target; live[el.dataset.in]?.(el.value, el.dataset, el); });
document.addEventListener('change', ev => {
  const el = ev.target;
  if (el.id === 'file') { if (el.files[0]) importData(el.files[0]); el.value = ''; return; }
  commit[el.dataset.in]?.(el.value, el.dataset, el);
});
document.addEventListener('focusin', ev => { if (ev.target.matches?.('.stepper input, .cell')) ev.target.select(); });
document.addEventListener('pointerdown', probe);
document.addEventListener('pointermove', probe);
let shownDay = today();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (shownDay !== today()) { shownDay = today(); if (['home', 'history', 'report'].includes(ui.view)) render(); }
  tick(); keepAwake();
});

async function init() {
  try {
    await db.open();
    const d = await db.load();
    sessions = d.sessions; active = d.active;
    const t = today();
    meta = d.meta || { plan: L.defaultPlan(), schedule: L.defaultSchedule(t), settings: { rest: 90, timer: true, sound: true }, startDate: t, lastBackup: null };
    meta.bodyweights ||= [];
    if (!d.meta) await db.saveMeta(meta);
  } catch (e) {
    console.error(e);
    $('#app').innerHTML = '<h1>Der Speicher lässt sich nicht öffnen</h1><p class="muted">Schliesse die App ganz und öffne sie neu. Im privaten Modus von Safari kann die App nichts speichern.</p>';
    return;
  }
  render();
  navigator.storage?.persist?.().catch(() => {});
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(e => console.error(e));
}
init();
