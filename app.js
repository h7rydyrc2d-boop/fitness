import * as L from './logic.js';
import * as db from './db.js';
import { newKey, readActivity, unseal } from './garmin.js';

// Steht unter «Mehr». Muss gleich sein wie in sw.js. Kleine Änderung: 16.1 → 16.2, grosse: 16.2 → 17.0
const APP_VERSION = '16.1';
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
  done: ['erledigt', 'good', 'check'], madeup: ['nachgeholt', 'good', 'check'], missed: ['verschlafen', 'bad', 'x'],
  open: ['offen', 'warn', 'ask'], upcoming: ['geplant', '', ''],
};
const ICONS = {
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', x: '<path d="M7 7l10 10M17 7L7 17"/>',
  ask: '<path d="M9 9.2a3 3 0 1 1 4.4 2.6c-1 .6-1.4 1.1-1.4 2.2M12 17.6h.01"/>', play: '<path d="M8 5.5v13l10-6.5z"/>',
  back: '<path d="M14.5 6l-6 6 6 6"/>', plus: '<path d="M12 5.5v13M5.5 12h13"/>', minus: '<path d="M5.5 12h13"/>', alert: '<circle cx="12" cy="12" r="8.700"/><path d="M12 7.800v4.700M12 16h.01"/>', up: '<path d="M12 18V6M7 11l5-5 5 5"/>', down: '<path d="M12 6v12M7 13l5 5 5-5"/>',
  cup: '<path d="M7 3.500h10v6a5 5 0 0 1-10 0zM12 14.500v4M8 20.500h8M7 5.500H3.800c0 3.200 1.200 5 3.600 5.300M17 5.500h3.200c0 3.200-1.200 5-3.600 5.300"/>',
  todo: '<path d="M4 6.6l1.7 1.7L8.800 5.200M4 16.600l1.700 1.700 3.100-3.100M12.500 7h7.500M12.500 17h7.500"/>',
  trend: '<path d="M3.500 17l5.500-6 4 3.500L20 7M14.500 6.500H20.500V12.500"/>',
  moon: '<path d="M19.500 14.500A8 8 0 0 1 9.500 4.500a8 8 0 1 0 10 10z"/>', swap: '<path d="M4 8h14M14.500 4.500L18 8l-3.500 3.500M20 16H6M9.500 12.500L6 16l3.500 3.500"/>',
  next: '<path d="M9.5 6l6 6-6 6"/>',
  home: '<path d="M3.200 10v4M7 6.800v10.400M17 6.800v10.400M20.800 10v4M7 12h10"/>',
  history: '<circle cx="12" cy="12" r="8.700"/><path d="M12 7.200V12l3.200 1.900"/>',
  report: '<path d="M5 20v-6.500M12 20V4.500M19 20V10"/>',
  plan: '<rect x="4.500" y="4" width="15" height="17" rx="3.500"/><path d="M9 2.800h6M8.800 10h6.400M8.800 14.800h4.200"/>',
  more: '<path d="M4 7.500h9M18.500 7.500H20M4 16.500h1.500M11 16.500h9"/><circle cx="15.800" cy="7.500" r="2.700"/><circle cx="8.200" cy="16.500" r="2.700"/>',
  body: '<rect x="3" y="3.500" width="18" height="17" rx="5"/><path d="M7.500 11a5 5 0 0 1 9 0M12 11.500l1.800-2.500"/>',
  bike: '<circle cx="6" cy="16" r="3.700"/><circle cx="18" cy="16" r="3.700"/><path d="M6 16l3.500-7h5.500l3 7M9.500 9l3 7H6M8 6.500h3M15 9l-.8-3h2.600"/>',
  box: '<path d="M12 2.500v4"/><rect x="7.500" y="6.500" width="9" height="14.500" rx="3.500"/><path d="M7.500 11h9"/>',
  heart: '<path d="M12 20C5.500 15.500 3.500 12 3.500 9a4.500 4.500 0 0 1 8.500-2 4.500 4.500 0 0 1 8.500 2c0 3-2 6.500-8.500 11z"/>',
  cal: '<rect x="3.500" y="5" width="17" height="15.500" rx="4"/><path d="M8 3v3.500M16 3v3.500M3.800 10.200h16.400"/>',
  timer: '<circle cx="12" cy="13.500" r="7.700"/><path d="M9.500 2.800h5M12 9.500v4"/>',
  save: '<path d="M12 3.500v11M7.500 10.500l4.500 4.500 4.500-4.500M4.500 16.500v2.500a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-2.500"/>',
};
const ic = name => (ICONS[name] ? `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>` : '');
// Bausteine: Kartentitel mit Symbol, Kennzahl, Schild
const head = (icon, text) => `<h2 class="head">${ic(icon)}<span>${text}</span></h2>`;
const stat = (value, label) => `<span class="stat"><b>${value}</b><span>${label}</span></span>`;
const equipText = x => EQUIP[x.equip].replace(/ /g, '\u00a0'); // bricht nicht mitten im Wort um
// Ring aus einzelnen Stücken: [[Klasse, Anteil], …], beginnt oben und läuft im Uhrzeigersinn
function ring(parts) {
  const R = 108, all = parts.reduce((n, [, v]) => n + v, 0), gap = 5; let at = 0;
  const p = a => `${(120 + R * Math.sin(a * Math.PI / 180)).toFixed(1)} ${(120 - R * Math.cos(a * Math.PI / 180)).toFixed(1)}`;
  return `<svg class="arcs" viewBox="0 0 240 240" aria-hidden="true"><circle class="disc" cx="120" cy="120" r="90"/>${parts.map(([cls, v]) => {
    const from = at / all * 360 + gap; at += v;
    const to = Math.max(from + .5, at / all * 360 - gap);
    return `<path d="M${p(from)}A${R} ${R} 0 ${to - from > 180 ? 1 : 0} 1 ${p(to)}" class="${cls}"/>`; }).join('')}</svg>`;
}
const roundBtn = (icon, text, data) => `<button ${data}><i>${ic(icon)}</i><span>${text}</span></button>`;
const upTag = text => `<span class="tag up">${ic('up')}${text}</span>`;

let meta, sessions, active;
const ui = { view: 'home', range: '4w', ex: null, metric: 'weight' };

const planDay = id => meta.plan.find(d => d.id === id);
const planEx = id => meta.plan.flatMap(d => d.exercises).find(x => x.id === id);
const title = s => planDay(s.dayId)?.name || s.dayName;
const weights = () => meta.settings.weights;
const rule = () => meta.schedule[meta.schedule.length - 1];

// ---------- Körpergewicht ----------
const bwOn = date => meta.bodyweights.find(b => b.date === date);
const bwLast = () => meta.bodyweights[meta.bodyweights.length - 1];
// Eingabe fürs heutige Körpergewicht. "where" unterscheidet die Stellen in der App.
function bwForm(where, label = 'Körpergewicht heute') {
  const now = bwOn(today()), last = bwLast();
  return `<div class="row bottom"><label class="field grow">${label} (kg)<input id="bw-${where}" inputmode="decimal" value="${now ? kg(now.kg) : ''}" placeholder="${last ? `zuletzt ${kg(last.kg)}` : 'z.B. 78.5'}"></label>
    <button class="btn slim ${where === 'report' ? 'main' : ''}" data-act="saveBw" data-w="${where}">${now ? 'Ändern' : 'Speichern'}</button></div>`;
}

// ---------- Kleine Helfer ----------
let toastTimer;
function toast(text, fail) {
  const t = $('#toast'); t.innerHTML = `${ic(fail ? 'alert' : 'check')}<span>${esc(text)}</span>`; t.className = fail ? 'on fail' : 'on';
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 3200);
}
let recordTimer;
function showRecord(name, r) {
  const text = r.kind === 'reps' ? `${r.value} Wiederholungen in einem Satz` : r.kind === 'weight' ? `${kg(r.value)} kg, so schwer wie noch nie` : `Geschätztes Maximum: ${kg(Math.round(r.value * 10) / 10)} kg`;
  const el = $('#record');
  el.innerHTML = `<span class="mark good">${ic('cup')}</span><div><b>Neuer Rekord!</b><span>${esc(name)}</span><span>${text}</span></div>`;
  el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
  clearTimeout(recordTimer); recordTimer = setTimeout(() => el.classList.remove('on'), 4000);
}
// Zeigt eine Auswahl von unten. Liefert den Wert der gedrückten Taste oder ''.
function sheet(head, text, buttons, no = 'Abbrechen') {
  return new Promise(done => {
    const d = $('#sheet');
    d.innerHTML = `<div class="choices"><h2>${esc(head)}</h2><p>${esc(text)}</p>${buttons.map(([v, label, cls = '']) =>
      `<button class="btn ${cls}" value="${esc(v)}">${esc(label)}</button>`).join('')}<button class="btn" value="">${esc(no)}</button></div>`;
    // Direkt beim Tippen auswerten, nicht erst beim verzögerten close-Ereignis.
    d.onclick = ev => { const b = ev.target.closest('button'); if (b) { d.close(); done(b.value); } };
    d.oncancel = () => done('');
    d.showModal();
  });
}
async function safe(promise) {
  try { await promise; return true; } catch (e) {
    console.error(e); toast('Speichern hat nicht geklappt. Bitte nochmals versuchen.', true); return false;
  }
}
const saveMeta = () => safe(db.saveMeta(meta));
async function putSession(s) {
  if (!await safe(db.saveSession(s))) return false;
  sessions = sessions.filter(x => x.id !== s.id).concat(s);
  return true;
}
function go(view, extra = {}) {
  Object.assign(ui, { view }, extra); render(); scrollTo(0, 0);
  const a = $('#app'); a.classList.remove('enter'); void a.offsetWidth; a.classList.add('enter');
}

// ---------- Startbildschirm ----------
const repsText = x => L.plannedSets(x, weights()).map(p => p.target).join('/');
const heavyText = x => (x.heavySets ? `${setCountText(x.heavySets)} mit ${kg(L.heavyWeight(x, weights()) ?? x.weight)} kg` : '');
const targetText = x => `${repsText(x)}${x.equip === 'BW' ? '' : ` · ${kg(x.weight)} kg`}${x.heavySets ? `, ${heavyText(x)}` : ''}`;
// Ein Ziel für alle Sätze als eine Zahl, sonst pro Satz
const goal = r => (r.every(v => v === r[0]) ? r[0] : r.join('/'));
const HINT_TAG = { reps: 'Steigerung möglich', weight: 'Steigerung möglich', heavy: 'Steigerung möglich', back: 'Weniger Gewicht?', own: 'Gewicht übernehmen?', unavailable: 'Gewicht wählen', alternative: 'Alternative' };
const isUp = s => ['reps', 'weight', 'heavy'].includes(s.kind);
function hintTag(x) {
  const s = L.suggestion(x, sessions, weights());
  return !s ? '' : isUp(s) ? upTag(HINT_TAG[s.kind]) : `<span class="tag">${HINT_TAG[s.kind]}</span>`;
}
// Vorschlag im Training: Titel, Erklärung, Knöpfe [Text, Gewicht zur Auswahl], Text zum Ablehnen
function hintText(x, s) {
  const start = goal(x.startReps), stay = `Bei ${kg(x.weight)} kg bleiben`;
  const ok = 'Letztes Mal hast du in allen Pflichtsätzen das Ziel geschafft.';
  switch (s.kind) {
    case 'reps': return ['Steigerung möglich', `${ok} ${L.isBody(x) ? 'Versuche eine Wiederholung mehr pro Satz.' : `Bleib bei ${kg(x.weight)} kg und mach mehr Wiederholungen.`}`, [[`Ziel ${goal(s.targetReps)}`]], 'Ignorieren'];
    case 'weight': return ['Steigerung möglich', `${ok} Weniger Wiederholungen sind mit dem neuen Gewicht normal.`, [[`${kg(s.weight)} kg, Ziel ${start}`]], 'Ignorieren'];
    case 'heavy': return ['Steigerung möglich', s.all ? `Die schweren Sätze sitzen. Jetzt alle Sätze mit ${kg(s.weight)} kg.`
      : s.heavySets === 1 ? `Der Sprung auf ${kg(s.weight)} kg ist gross. Mach zuerst nur den ersten Satz damit, Ziel ${x.startReps[0]}. Die übrigen bleiben bei ${kg(x.weight)} kg.`
      : `Die schweren Sätze sitzen. Mach jetzt ${s.heavySets} Sätze mit ${kg(s.weight)} kg.`,
      [[s.all ? `Alle Sätze ${kg(s.weight)} kg, Ziel ${start}` : s.heavySets === 1 ? `Erster Satz ${kg(s.weight)} kg` : `${s.heavySets} Sätze ${kg(s.weight)} kg`]], 'Ignorieren'];
    case 'back': return [`Zurück auf ${kg(s.weight)} kg?`, 'In zwei Trainings nacheinander lag mindestens ein Satz unter der Hälfte des Startziels.', [[`${kg(s.weight)} kg, Ziel ${goal(s.targetReps)}`]], stay];
    case 'own': return ['Gewicht übernehmen?', `Letztes Mal war dein schwerster Satz ${kg(s.weight)} kg, im Plan stehen ${kg(x.weight)} kg.`, [[`${kg(s.weight)} kg übernehmen`]], stay];
    case 'unavailable': return [`${kg(x.weight)} kg gibt es nicht`, 'Dieses Gewicht fehlt in deiner Liste unter «Mehr». Welches möchtest du nehmen?', s.options.map(v => [`${kg(v)} kg`, v]), 'So lassen'];
    default: return ['Zeit für eine Alternative', L.isBody(x) ? 'Du schaffst überall das Maximum. Probiere eine schwerere Variante oder Zusatzgewicht.'
      : `${s.next === null ? 'Es gibt kein schwereres Gewicht.' : `Der Sprung auf ${kg(s.next)} kg ist zu gross.`} Probiere ${x.equip === 'KB' ? '' : 'eine Kabelvariante, '}langsameres Absenken oder Magnetgewichte.`, [], 'Verstanden'];
  }
}
function hintBox(x, s) {
  const [head, text, buttons, no] = hintText(x, s), up = isUp(s);
  return `<div class="hint ${up ? '' : 'plain'}"><div><b class="${up ? 'good ' : ''}withic">${up ? ic('up') : ''}${head}</b><div class="small">${text}</div></div>
      <div class="row">${buttons.map(([label, v]) => `<button class="btn slim" data-act="acceptHint" data-v="${v ?? ''}">${label}</button>`).join('')}<button class="btn slim muted" data-act="ignoreHint">${no}</button></div></div>`;
}
const heavyBox = x => `<div class="row small"><span class="grow muted">Satzweise Steigerung: ${heavyText(x)}</span><button class="btn slim" data-act="stopHeavy" data-ex="${esc(x.id)}">Abbrechen</button></div>`;

function exerciseList(day) {
  const nr = []; L.blocks(day.exercises).forEach((b, i) => b.forEach(k => { nr[k] = i + 1; }));
  return `<div class="list">${day.exercises.map((x, i) => `<div class="item"><span class="nr">${nr[i]}</span><div class="grow">${esc(x.name)}
    <div class="small muted">${repsText(x)} Wdh · ${equipText(x)}${x.heavySets ? ` · ${heavyText(x)}` : ''}</div>${x.ss && i ? '<span class="tag">Superset</span> ' : ''}${hintTag(x)}</div>
    <div class="end">${x.equip === 'BW' ? '' : `<b>${kg(x.weight)}</b> kg`}</div></div>`).join('')}</div>`;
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
  const lastSafe = meta.lastBackup || [...sessions.map(s => s.date), ...bikeDays()].sort()[0];
  const isToday = next && next.date === t;

  const doneToday = sessions.some(s => s.status === 'done' && s.date === t);
  const heading = active ? 'Mitten im Training' : isToday ? 'Heute wird trainiert' : doneToday ? 'Heute erledigt' : missedToday ? 'Heute verschlafen' : 'Heute ist Pause';
  const day = next && planDay(next.dayId);

  return `<header><p class="muted">${long(t)}</p><h1>${heading}</h1></header>
  ${needsInstall() ? `<section class="card"><h3>Zuerst auf den Home-Bildschirm legen</h3><p class="small muted">Tippe in Safari auf «Teilen» und dann auf «Zum Home-Bildschirm». Trage deine Trainings erst dort ein, denn Safari und die App auf dem Home-Bildschirm speichern getrennt.</p></section>` : ''}
  <div class="week">${Array.from({ length: 7 }, (_, i) => L.addDays(mon, i)).map(d => {
    const own = d < start ? [] : week.filter(s => s.date === d).map(s => ({ ...s, st: L.slotStatus(s, sessions, t) }));
    const s = own.find(x => x.st !== 'done' && x.st !== 'madeup') || own[0] || (sessions.some(x => x.status === 'done' && x.date === d) ? { st: 'done' } : null);
    const [label, cls, icon] = s ? STATUS[s.st] : ['', 'none', ''], name = s?.dayId ? planDay(s.dayId).name : '';
    return `<div class="day ${d === t ? 'now' : ''} " role="img" aria-label="${dayName(d)}${name ? `, ${esc(name)}` : ''}${label ? `, ${label}` : ''}"><small>${dayName(d).slice(0, 2)}</small><span class="mark ${cls}">${ic(icon) || Number(d.slice(8))}</span><b>${esc(name.split(' ')[0])}</b></div>`; }).join('')}</div>
  ${active ? `<div class="stack"><section class="card hero"><div><p class="muted">Läuft gerade</p><h2>${esc(active.dayName)}</h2><p class="muted">${setCountText(L.sessionStats(active).sets)} gespeichert${active.date === t ? '' : ` · seit ${short(active.date)}`}</p></div>
    <div class="row"><button class="btn main grow" data-act="resume">${ic('play')}Weiter</button><button class="btn slim" data-act="endWorkout">Beenden</button></div></section></div>` : ''}
  ${!active && next ? `<div class="stack"><section class="card hero"><div><p class="muted">${isToday ? 'Heute geplant' : `Als Nächstes · ${dayName(next.date)}, ${short(next.date)}`}</p><h2>${esc(day.name)}</h2><p class="muted">${L.blocks(day.exercises).length} Übungen · ${setCountText(day.exercises.reduce((n, x) => n + x.startReps.length, 0))}</p></div>
    ${isToday ? `<button class="btn main" data-act="start" data-day="${next.dayId}" data-slot="${next.date}">${ic('play')}Training starten</button>`
    : `<button class="btn main" data-act="start" data-day="${next.dayId}">${ic('play')}Jetzt starten</button>`}</section></div>` : ''}
  <div class="rounds">${!active && next && isToday ? roundBtn('moon', 'Verschlafen', `data-act="miss" data-day="${next.dayId}" data-slot="${t}"`) : ''}${!active && next ? roundBtn('swap', isToday ? 'Anderes Training' : 'Anderes', 'data-act="choose"') : ''}${!active && planDay('extra') ? roundBtn('plus', 'Spontanes Training', 'data-act="startExtra"') : ''}${roundBtn('bike', 'Airbike eintragen', 'data-act="newBike"')}</div>
  ${(active || isToday) && !bwOn(t) ? `<section class="card">${head('body', 'Körpergewicht')}${bwForm('home', 'Heute')}</section>` : ''}
  ${active ? '' : waitingCards()}
  ${missedToday && !active ? `<section class="card"><h3>${esc(planDay(missedToday.dayId).name)} von heute</h3><p class="small muted">Als verschlafen eingetragen. Du kannst es heute noch machen oder an einem anderen Tag nachholen.</p>
    <div class="row"><button class="btn slim grow" data-act="start" data-day="${missedToday.dayId}" data-slot="${t}">Doch trainieren</button><button class="btn slim grow" data-act="unmiss" data-day="${missedToday.dayId}" data-slot="${t}">Rückgängig</button></div></section>` : ''}
  ${!active ? old.map(s => `<section class="card"><div class="row"><span class="mark ${s.st === 'missed' ? 'bad' : 'warn'}">${ic(s.st === 'missed' ? 'x' : 'ask')}</span><h3 class="grow">${esc(planDay(s.dayId).name)} von ${dayName(s.date)} ${s.st === 'missed' ? 'nachholen?' : 'ist noch offen'}</h3></div>
    <div class="row"><button class="btn slim grow" data-act="start" data-day="${s.dayId}" data-slot="${s.date}">Jetzt nachholen</button>
    ${s.st === 'open' ? `<button class="btn slim grow" data-act="miss" data-day="${s.dayId}" data-slot="${s.date}">Verschlafen</button>` : ''}
    <button class="btn slim grow" data-act="backfill" data-day="${s.dayId}" data-slot="${s.date}">Nachtragen</button></div></section>`).join('') : ''}
  ${lastSafe && (sessions.length || meta.airbike.length) && L.daysBetween(lastSafe, t) > 14 ? `<section class="card"><h3>Zeit für eine Sicherung</h3><p class="small muted">Deine Daten liegen nur auf diesem Handy. ${meta.lastBackup ? `Letzte Sicherung: ${short(meta.lastBackup)}` : 'Du hast noch keine Sicherung.'}</p><button class="btn tonal" data-act="export">Daten sichern</button></section>` : ''}
  ${!active && next ? `<section class="card">${head('todo', 'Das steht an')}${exerciseList(day)}</section>` : ''}`;
}
const isIOS = /iPhone|iPad/.test(navigator.userAgent);
const needsInstall = () => isIOS && !navigator.standalone && !matchMedia('(display-mode: standalone)').matches;

async function startWorkout(dayId, slotDate) {
  if (active) return toast('Beende zuerst das laufende Training.', true);
  const day = planDay(dayId), t = today();
  if (!day.exercises.length) return toast('Dieser Tag hat noch keine Übungen.', true);
  const a = { id: L.uid(), dayId, dayName: day.name, status: 'done', date: t, startedAt: Date.now(), endedAt: null,
    plannedDate: slotDate || L.linkSlot(meta.schedule, sessions, dayId, t), entries: L.newEntries(day, weights()), pos: 0, restEnd: null };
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
  cur = set.state === 'done' ? { reps: set.reps, weight: set.weight } : { reps: set.target, weight: L.presetWeight(entry, s) };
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
  const hint = ex && !L.doneSets(entry).length ? L.suggestion(ex, sessions, weights()) : null;
  const optional = st.s >= entry.sets.length - entry.optional;
  return `<div class="workout ${hint ? 'compact' : ''}">
    <div class="row"><button class="icon" data-act="pause" aria-label="Zur Übersicht">${ic('back')}</button>
      <div class="grow"><b>Übung ${st.block + 1}/${nBlocks} · Satz ${st.s + 1}/${entry.sets.length}</b><div class="small muted">${esc(active.dayName)}</div></div>
      <button class="btn slim" data-act="endWorkout">Beenden</button></div>
    <div class="segs">${Array.from({ length: nBlocks }, (_, b) => { const own = steps.filter(x => x.block === b); return `<i style="--p:${own.filter(x => active.entries[x.e].sets[x.s].state).length / own.length * 100}%"></i>`; }).join('')}</div>
    <div class="title"><h1>${esc(entry.name)}</h1><p class="muted small">${partners.length > 1 ? `Superset mit ${esc(partners.filter(i => i !== st.e).map(i => active.entries[i].name).join(', '))} · ` : ''}${body ? 'Körpergewicht' : `Startgewicht ${esc(entry.range || '–')}`}${optional ? ' · freiwilliger Satz' : ''}</p></div>
    ${hint ? hintBox(ex, hint) : ''}${ex?.heavySets ? heavyBox(ex) : ''}
    <div class="dots">${entry.sets.map((x, i) => `<span class="${x.state === 'done' ? 'ok' : ''} ${i === st.s ? 'now' : ''}">${x.state === 'done' ? x.reps : x.state === 'skipped' ? '–' : '·'}</span>`).join('')}</div>
    <h2 class="ask">Wie viele Wiederholungen hast du gemacht?</h2>
    <div class="reps"><div class="dial">${ring(entry.sets.map((x, i) => [i === st.s ? 'a-now' : x.state === 'done' ? 'a-ok' : '', 1]))}<input id="reps" data-in="reps" inputmode="numeric" value="${cur.reps}" aria-label="Wiederholungen"></div>
      <button class="step less" data-act="reps" data-n="-1" aria-label="Eine Wiederholung weniger">${ic('minus')}</button>
      <p class="goal"><b>Ziel ${set.target}${entry.heavySets ? ` × ${kg(L.presetWeight(entry, st.s))} kg` : ''}</b> ${prev ? `letztes Mal ${prev.reps}${body ? '' : ` × ${kg(prev.weight)} kg`}` : 'noch kein Vergleich'}</p>
      <button class="step plus" data-act="reps" data-n="1" aria-label="Eine Wiederholung mehr">${ic('plus')}</button></div>
    <div class="under">${body ? '' : `<div class="kg"><button class="step" data-act="kg" data-n="-1" aria-label="Weniger Gewicht">${ic('minus')}</button>
      <label><input id="kg" data-in="kg" inputmode="decimal" value="${kg(cur.weight)}" aria-label="Gewicht in kg"><span class="muted">kg</span></label><button class="step" data-act="kg" data-n="1" aria-label="Mehr Gewicht">${ic('plus')}</button></div>`}
    <div class="timer" id="timer" hidden><span class="muted small" id="restLabel">Pause</span><b id="rest" style="flex:1"></b><button class="btn slim" data-act="restMore">+30 s</button><button class="btn slim" data-act="restStop">Weg</button></div>
    <details ${entry.note ? 'open' : ''}><summary>Notiz zur Übung</summary><textarea data-in="note" maxlength="1000" aria-label="Notiz">${esc(entry.note)}</textarea></details></div>
    <div class="dock"><button class="btn main" data-act="saveSet">Satz speichern</button>
      <div class="three"><button class="btn" data-act="back" ${active.pos ? '' : 'disabled'}>Zurück</button><button class="btn" data-act="skipSet">Satz auslassen</button><button class="btn" data-act="skipEx">Übung auslassen</button></div></div>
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
  box.style.setProperty('--p', `${Math.min(100, Math.max(0, left / (meta.settings.rest * 10)))}%`);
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
    active = null; go('home'); return toast('Kein Satz erfasst, das Training wurde nicht gespeichert.', true);
  }
  const { pos, restEnd, beeped, ...s } = a;
  s.endedAt = Math.max(a.startedAt, ...a.entries.flatMap(e => e.sets.map(x => x.at || 0)));
  if (!await safe(db.finish(s))) return;
  sessions = sessions.concat(s); active = null;
  go('summary', { id: s.id }); syncGarmin();
}

// ---------- Zusammenfassung ----------
function summaryView() {
  const s = sessions.find(x => x.id === ui.id), st = L.sessionStats(s), prev = L.previousSession(sessions, s);
  const pst = prev && L.sessionStats(prev);
  const diff = pst ? st.volume - pst.volume : 0;
  const moved = s.entries.filter(e => { const x = planEx(e.exId); return x && L.ownWeight(x, e) !== null; });
  return `<header class="finish"><p class="muted">${long(s.date)}</p><h1>${esc(s.dayName)} geschafft</h1><div class="gauge small-ring">${ring(s.entries.map(e => [L.doneSets(e).length ? 'a-ok' : '', 1]))}<div>${ic('check')}</div></div></header>
  <section class="sum"><div class="stats">${stat(st.minutes ?? '–', 'Minuten')}${stat(big(st.volume), 'kg Volumen')}${stat(`${st.hit}/${st.sets}`, 'Ziel erreicht')}</div>
    ${st.bodyReps ? `<p>${st.bodyReps} Wiederholungen mit Körpergewicht</p>` : ''}
    <p class="withic ${prev && diff > 0 ? 'good' : 'muted'}">${prev && diff ? ic(diff > 0 ? 'up' : 'down') : ''}${prev ? `${diff === 0 ? 'Gleich viel Volumen wie' : `${big(Math.abs(diff))} kg ${diff > 0 ? 'mehr' : 'weniger'} Volumen als`} am ${short(prev.date)}` : 'Das ist dein erstes Training dieser Art. Ab dem nächsten Mal siehst du hier den Vergleich.'}</p></section>
  ${s.date === today() ? `<section class="card">${bwOn(s.date) ? `<p class="withic">${ic('check')}<span>Körpergewicht heute: <b>${kg(bwOn(s.date).kg)} kg</b></span></p>` : bwForm('summary')}</section>` : ''}
  ${garminCard(s)}
  ${moved.length ? `<section class="card"><h3>Gewicht fürs nächste Mal übernehmen?</h3>${moved.map(e => `<div class="row"><div class="grow">${esc(e.name)}<div class="small muted">Plan ${kg(planEx(e.exId).weight)} kg · heute ${kg(L.topWeight(e))} kg</div></div><button class="btn slim" data-act="adopt" data-ex="${esc(e.exId)}" data-w="${L.topWeight(e)}">${kg(L.topWeight(e))} kg</button></div>`).join('')}</section>` : ''}
  <section class="card">${head('plan', 'Übungen')}<div class="list">${s.entries.map(e => {
    const old = L.lastEntry(sessions, e.exId, s), n = L.doneSets(e).length;
    const c = n && old && L.isBody(old.entry) === L.isBody(e) ? L.compareEntries(e, old.entry) : null;
    return `<div class="item"><div class="grow">${esc(e.name)}<div class="small muted">${setText(e)}</div>${pulses(e)}${old && n && !L.isBody(e) && L.topWeight(e) > L.topWeight(old.entry) && L.doneSets(e).some(s => s.reps < s.target) ? '<div class="small muted">Weniger Wiederholungen sind nach einer Steigerung normal.</div>' : ''}</div><div class="end ${c === 1 ? 'good' : ''}">${!n ? 'ausgelassen' : c === null ? 'neu' : [`${ic('down')}weniger`, 'gehalten', `${ic('up')}gesteigert`][c + 1]}</div></div>`; }).join('')}</div></section>
  <button class="btn main stick" data-act="tab" data-v="home">Fertig</button>`;
}
const pulses = e => { const p = L.doneSets(e).map(s => s.hr || '–'); return p.some(v => v !== '–') ? `<div class="small muted">Puls ${p.join('/')}</div>` : ''; };
function setText(e) {
  const d = L.doneSets(e);
  if (!d.length) return '–';
  const w = [...new Set(d.map(s => s.weight))];
  if (L.isBody(e)) return d.map(s => s.reps).join('/');
  return w.length === 1 ? `${d.map(s => s.reps).join('/')} · ${kg(w[0])} kg` : d.map(s => `${s.reps}×${kg(s.weight)}`).join(' · ') + ' kg';
}

// ---------- Verlauf ----------
const CAL = { done: 'trainiert', madeup: 'nachgeholt', missed: 'verschlafen', open: 'offen', planned: 'geplant' };
const monthName = m => L.toDate(m + '-01').toLocaleDateString('de-CH', { month: 'long', year: 'numeric' });
function calendar() {
  const t = today(), start = L.firstDay(meta.startDate, sessions), m = ui.month || t.slice(0, 7), bikes = bikeDays();
  const oldest = [start, ...bikes].sort()[0].slice(0, 7);
  const days = L.monthDays(meta.schedule, sessions, m, start, t);
  const n = sessions.filter(s => s.status === 'done' && s.date.startsWith(m)).length;
  return `<section class="card"><div class="row"><button class="icon" data-act="month" data-n="-1" aria-label="Vorheriger Monat" ${m > oldest ? '' : 'disabled'}>${ic('back')}</button>
    <div class="grow center"><h2>${monthName(m)}</h2><p class="small muted">${n} ${n === 1 ? 'Training' : 'Trainings'}</p></div>
    <button class="icon" data-act="month" data-n="1" aria-label="Nächster Monat" ${m < L.addMonths(t.slice(0, 7), 1) ? '' : 'disabled'}>${ic('next')}</button></div>
    <div class="cal">${DAYS.map(d => `<small>${d.slice(0, 2)}</small>`).join('')}${'<i></i>'.repeat(L.weekday(days[0].date) - 1)}${days.map(d => {
      const bike = bikes.includes(d.date), label = [CAL[d.status], bike ? 'Airbike' : ''].filter(Boolean).join(', ');
      return `<button class="${d.status || ''} ${d.date === t ? 'now' : ''} ${bike ? 'bike' : ''}" data-act="calDay" data-d="${d.date}" aria-label="${long(d.date)}${label ? ', ' + label : ''}" ${d.count || bike ? '' : 'disabled'}>${Number(d.date.slice(8))}</button>`; }).join('')}</div>
    <p class="legend">${Object.entries(CAL).filter(([k]) => days.some(d => d.status === k)).map(([k, label]) => `<span class="${k}">${label}</span>`).join('')}${bikes.some(d => d.startsWith(m)) ? '<span class="bike">Airbike</span>' : ''}</p></section>`;
}
const dateBox = d => `<span class="date"><b>${Number(d.slice(8))}</b>${L.toDate(d).toLocaleDateString('de-CH', { month: 'short' }).replace('.', '').slice(0, 3)}</span>`;
function historyView() {
  const t = today();
  const list = [...sessions, ...meta.airbike.map(b => ({ ...b, bike: true })), ...meta.boxing.map(b => ({ ...b, box: true }))].sort((a, b) => b.date.localeCompare(a.date) || (b.endedAt || 0) - (a.endedAt || 0));
  let month = '';
  return `<header class="row between"><h1>Verlauf</h1>${list.length ? `<button class="btn slim main" data-act="choosePast">${ic('plus')}Nachtragen</button>` : ''}</header>
  ${calendar()}
  ${list.map(s => {
    const m = L.toDate(s.date).toLocaleDateString('de-CH', { month: 'long', year: 'numeric' });
    const top = m === month ? '' : `<h2 class="month">${m}</h2>`; month = m;
    if (s.bike) return `${top}<button class="card log air" data-act="editBike" data-id="${esc(s.id)}"><span class="row">${dateBox(s.date)}<span class="grow"><b class="log-name withic">${ic('bike')}Airbike</b><span class="small muted">${dayName(s.date)}${s.garmin?.avg ? ` · Ø Puls ${s.garmin.avg}` : ''}</span></span><span class="muted">${ic('next')}</span></span>
      <span class="stats">${stat(duration(s.seconds), 'Minuten')}${stat(km2(s), 'km')}${stat(one(L.bikeSpeed(s)), 'km/h')}</span></button>`;
    if (s.box) return `${top}<button class="card log air" data-act="boxMenu" data-id="${esc(s.id)}"><span class="row">${dateBox(s.date)}<span class="grow"><b class="log-name withic">${ic('box')}Boxsack</b><span class="small muted">${dayName(s.date)}</span></span><span class="muted">${ic('next')}</span></span>
      <span class="stats">${stat(duration(s.seconds), 'Minuten')}${stat(s.garmin?.avg ?? '–', 'Ø Puls')}${stat(s.garmin?.kcal ?? '–', 'kcal')}</span></button>`;
    if (s.status === 'missed') {
      const st = L.slotStatus({ date: s.plannedDate, dayId: s.dayId }, sessions, t);
      const fixed = st === 'done' || st === 'madeup';
      return `${top}<button class="card log miss" data-act="missedMenu" data-id="${esc(s.id)}"><span class="row">${dateBox(s.date)}<span class="grow"><b class="log-name">${esc(title(s))}</b><span class="small muted">${dayName(s.date)}</span></span><span class="small ${fixed ? 'muted' : 'bad'}">${fixed ? 'nachgeholt' : 'verschlafen'}</span></span></button>`;
    }
    const st = L.sessionStats(s);
    return `${top}<button class="card log" data-act="edit" data-id="${esc(s.id)}"><span class="row">${dateBox(s.date)}<span class="grow"><b class="log-name">${esc(title(s))}</b><span class="small muted">${dayName(s.date)}${s.plannedDate && s.plannedDate < s.date ? ` · nachgeholt vom ${short(s.plannedDate)}` : ''}${s.garmin?.avg ? ` · Ø Puls ${s.garmin.avg}` : ''}</span></span><span class="muted">${ic('next')}</span></span>
      <span class="stats">${stat(st.minutes ?? '–', 'Minuten')}${st.volume ? stat(big(st.volume), 'kg Volumen') : stat(st.bodyReps, 'Wdh')}${stat(`${st.hit}/${st.sets}`, 'Ziel erreicht')}</span></button>`;
  }).join('') || `<section class="card empty"><span class="mark soft">${ic('history')}</span><h2>Noch keine Trainings</h2><p class="muted">Sobald du das erste gemacht hast, erscheint es hier.</p><button class="btn main" data-act="choosePast">${ic('plus')}Training nachtragen</button></section>`}`;
}

// ---------- Training bearbeiten / nachtragen ----------
function openEditor(session, isNew) { go('edit', { draft: structuredClone(session), isNew }); }
function newPast(dayId, slot) {
  const day = planDay(dayId), entries = L.newEntries(day, weights());
  entries.forEach(e => e.sets.forEach(s => { s.state = 'done'; s.reps = s.target; }));
  openEditor({ id: L.uid(), dayId, dayName: day.name, status: 'done', date: slot || today(), plannedDate: slot || null, startedAt: null, endedAt: null, entries }, true);
}
function editView() {
  const d = ui.draft;
  return `<header class="row"><button class="icon" data-act="tab" data-v="history" aria-label="Zurück">${ic('back')}</button><h2 class="grow">${esc(d.dayName)} ${ui.isNew ? 'nachtragen' : 'bearbeiten'}</h2></header>
  <section class="card"><label class="field">Wann hast du trainiert?<input type="date" data-in="date" max="${today()}" value="${d.date}"></label>
  <p class="small muted">${ui.isNew ? 'Deine Zielwerte sind schon eingetragen. Passe an, was anders war. ' : ''}Leeres Feld = Satz nicht gemacht.</p></section>
  ${ui.isNew ? '' : garminCard(d)}
  ${d.entries.map((e, i) => `<section class="card"><h3>${esc(e.name)}</h3>${pulses(e)}<div class="sets ${L.isBody(e) ? 'body' : ''}"><span></span><span class="small muted">Wdh</span>${L.isBody(e) ? '' : '<span class="small muted">kg</span>'}
    ${e.sets.map((s, j) => `<span class="muted small">Satz ${j + 1}</span><input class="cell" inputmode="numeric" data-in="eReps" data-e="${i}" data-s="${j}" aria-label="${esc(e.name)} Satz ${j + 1} Wiederholungen" value="${s.state === 'done' ? s.reps : ''}">${L.isBody(e) ? '' : `<input class="cell" inputmode="decimal" data-in="eKg" data-e="${i}" data-s="${j}" aria-label="${esc(e.name)} Satz ${j + 1} Gewicht" value="${kg(s.weight)}">`}`).join('')}</div>
    <label class="field">Notiz<input data-in="eNote" data-e="${i}" maxlength="1000" value="${esc(e.note)}"></label></section>`).join('')}
  <button class="btn main stick" data-act="saveEdit">Speichern</button>${ui.isNew ? '' : '<button class="btn danger" data-act="deleteSession">Training löschen</button>'}`;
}

// ---------- Airbike ----------
const duration = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const totalTime = s => { const m = Math.round(s / 60); return m < 60 ? `${m}<small> Min</small>` : `${Math.floor(m / 60)}<small> Std</small> ${m % 60}<small> Min</small>`; };
const one = n => String(Math.round(n * 10) / 10);
const km2 = b => kg(L.bikeKm(b));
const bikeDays = () => meta.airbike.map(b => b.date);
// Zahlen aus dem Formular, null solange etwas fehlt oder nicht stimmt
function bikeDraft() {
  const d = ui.draft, min = d.min.trim() ? parse(d.min) : 0, sec = d.sec.trim() ? parse(d.sec) : 0, dist = parse(d.dist);
  if (min === null || sec === null || sec >= 60 || !Number.isInteger(min) || !Number.isInteger(sec) || !(min * 60 + sec) || !dist) return null;
  return { id: d.id, date: d.date, seconds: min * 60 + sec, dist, unit: d.unit, ...(d.garmin ? { garmin: d.garmin } : {}) };
}
function bikeResult() {
  const b = bikeDraft();
  return b ? `<div class="stats">${stat(`${km2(b)} km`, 'Distanz')}${stat(`${one(L.bikeSpeed(b))} km/h`, 'Durchschnitt')}</div>` : '<p class="small muted">Trage Zeit und Distanz ein, dann siehst du hier Kilometer und Tempo.</p>';
}
function bikeView() {
  const d = ui.draft;
  return `<header class="row"><button class="icon" data-act="tab" data-v="${ui.from}" aria-label="Zurück">${ic('back')}</button><h2 class="grow">Airbike ${ui.isNew ? 'eintragen' : 'bearbeiten'}</h2></header>
  <section class="card"><label class="field">Wann bist du gefahren?<input type="date" data-in="date" max="${today()}" value="${d.date}"></label>
    <div class="row"><label class="field grow">Minuten<input data-in="bMin" inputmode="numeric" maxlength="3" placeholder="0" value="${esc(d.min)}"></label><label class="field grow">Sekunden<input data-in="bSec" inputmode="numeric" maxlength="2" placeholder="0" value="${esc(d.sec)}"></label></div>
    <label class="field">Distanz in ${d.unit === 'mi' ? 'Meilen' : 'Kilometern'}<input data-in="bDist" inputmode="decimal" maxlength="6" placeholder="z.B. 3.5" value="${esc(d.dist)}"></label>
    <div class="seg">${[['mi', 'Meilen'], ['km', 'Kilometer']].map(([v, label]) => `<button data-act="bikeUnit" data-v="${v}" aria-pressed="${v === d.unit}">${label}</button>`).join('')}</div></section>
  <section class="card" id="bike-result">${bikeResult()}</section>
  ${ui.isNew ? '' : garminCard(d)}
  <button class="btn main stick" data-act="saveBike">Speichern</button>${ui.isNew ? '' : '<button class="btn danger" data-act="deleteBike">Fahrt löschen</button>'}`;
}

// ---------- Garmin ----------
// GitHub holt die Trainings nach Zeitplan und legt sie verschlüsselt neben die App (garmin/abruf.mjs).
// Die App liest sie beim Öffnen und verbindet, was eindeutig ist. Den Rest fragt sie auf «Heute».
const timeOf = ms => { const d = new Date(ms); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
const pulseText = g => [g.avg && `Ø Puls ${g.avg}`, g.max && `höchster ${g.max}`, g.kcal && `${g.kcal} kcal`].filter(Boolean).join(' · ') || 'Kein Puls aufgezeichnet';
const pulseStats = g => `<div class="stats">${stat(g.avg ?? '–', 'Ø Puls')}${stat(g.max ?? '–', 'höchster Puls')}${stat(g.kcal ?? '–', 'kcal')}</div>`;
const garminOn = () => meta.settings.garmin && meta.garminKey;
// Karte bei einem Training oder einer Fahrt
const garminCard = x => (!x.garmin && !meta.settings.garmin ? '' : `<section class="card">${head('heart', 'Garmin')}${x.garmin ? pulseStats(x.garmin)
  : `<p class="small muted">${garminOn() ? 'Noch kein Puls von deiner Uhr. Er kommt von selbst, meistens 10 bis 30 Minuten nachdem die Uhr synchronisiert hat.' : 'Noch kein Puls von deiner Uhr.'}</p>`}</section>`);
const gymOn = d => sessions.filter(s => s.status === 'done' && s.date === d);
const bikesOn = d => meta.airbike.filter(b => b.date === d);
const dateOf = a => L.iso(new Date(a.start));
const startsIn = (g, laps) => g && laps.some(l => l.start === g.start);
// Das Training, dessen Sätze während dieser Aktivität gespeichert wurden
const sureGym = a => gymOn(dateOf(a)).find(s => startsIn(s.garmin, a.laps) || s.entries.some(e => L.doneSets(e).some(x => x.at && a.laps.some(l => x.at >= l.start && x.at <= l.end))));

let feed = [], feedText = '', feedAt = 0, feedBusy = false;
const finished = id => { meta.garminDone = [...(meta.garminDone || []).filter(x => x !== id), id].slice(-100); };
// Was noch eine Antwort braucht. Nur die letzte Woche, damit beim ersten Mal nicht alles auf einmal kommt.
const waiting = () => (!garminOn() ? [] : feed.filter(a => !(meta.garminDone || []).includes(a.id) && dateOf(a) >= L.addDays(today(), -6)));
// Der Boxsack braucht keine Eingabe, alle Werte kommen von der Uhr
function addBox(a, laps) {
  const garmin = L.mergeLaps(laps);
  meta.boxing = meta.boxing.filter(b => !startsIn(b.garmin, a.laps)).concat({ id: L.uid(), date: dateOf(a), seconds: garmin.seconds, garmin }).sort((x, y) => x.date.localeCompare(y.date));
}
async function connect(a) {
  const s = sureGym(a);
  if (!s) return false;
  const use = L.guessLaps(a.laps, s), part = k => a.laps.filter((l, i) => use[i] === k), gym = part('gym'), bike = part('bike'), before = [meta.airbike, meta.garminDone, meta.boxing];
  const next = gym.length && !s.garmin ? L.addPulse(s, L.mergeLaps(gym), a.hr) : null;
  let open = bike.length > 0, changed = !!next;
  if (part('box').length && !meta.boxing.some(b => startsIn(b.garmin, a.laps))) { addBox(a, part('box')); changed = true; }
  if (open) {
    const all = bikesOn(dateOf(a)), garmin = L.mergeLaps(bike);
    if (all.some(b => startsIn(b.garmin, a.laps))) open = false;
    else if (all.length === 1 && !all[0].garmin) { meta.airbike = meta.airbike.map(b => (b === all[0] ? { ...b, garmin } : b)); open = false; changed = true; }
  }
  if (!open) finished(a.id);
  if (open && !changed) return false;
  if (!await safe(db.saveBoth(meta, next))) { [meta.airbike, meta.garminDone, meta.boxing] = before; return false; }
  if (next) sessions = sessions.filter(x => x.id !== s.id).concat(next);
  return changed;
}
async function syncGarmin(ask) {
  if (!garminOn() || active || feedBusy || (!ask && Date.now() - feedAt < 60000)) return;
  feedBusy = true; feedAt = Date.now();
  const before = JSON.stringify([feedText, waiting().map(a => a.id)]); let n = 0;
  try {
    const r = await fetch(`daten/garmin.bin?t=${Date.now()}`, { cache: 'no-store' });
    if (r.status === 404) feedText = 'Auf GitHub liegen noch keine Garmin-Daten.';
    else if (!r.ok) feedText = 'GitHub antwortet gerade nicht. Versuche es später nochmals.';
    else {
      const bytes = new Uint8Array(await r.arrayBuffer());
      let d = null; try { d = await unseal(meta.garminKey, bytes); } catch { feedText = 'Der Daten-Schlüssel passt nicht. Kopiere ihn nochmals und ersetze APP_DATA_KEY auf GitHub.'; }
      if (d) {
        feed = d.activities.map(a => ({ ...a, hr: Array.from({ length: a.hr.length / 2 }, (_, i) => [a.start + a.hr[2 * i] * 1000, a.hr[2 * i + 1]]) }));
        const at = new Date(d.checked);
        feedText = d.error === 401 ? 'Dein Garmin-Schlüssel ist ungültig oder abgelaufen. Erstelle einen neuen und ersetze GARMIN_API_KEY auf GitHub.'
          : d.error ? `Garmin hat den letzten Abruf abgelehnt (${esc(d.error)}). GitHub versucht es weiter.` : `Verbunden. Daten vom ${short(L.iso(at))} um ${timeOf(d.checked)} Uhr, ${feed.length} ${feed.length === 1 ? 'Training' : 'Trainings'}.`;
        for (const a of feed) if (!active && !(meta.garminDone || []).includes(a.id) && await connect(a)) n++;
      }
    }
  } catch { feedText = 'Ohne Internet kann ich keine Garmin-Daten holen.'; }
  feedBusy = false;
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
  if (!typing && !$('#sheet').open && (['home', 'history', 'report', 'summary'].includes(ui.view) || (ui.view === 'garmin' && !ui.garmin)) && (n || ask || before !== JSON.stringify([feedText, waiting().map(a => a.id)]))) render();
  if (n) toast(n === 1 ? 'Puls von Garmin verbunden.' : `Puls von Garmin bei ${n} Trainings verbunden.`);
  else if (ask) toast(waiting().length ? 'Neues Garmin-Training gefunden.' : 'Nichts Neues.');
}
const draftOf = a => {
  const date = dateOf(a), gym = gymOn(date), bikes = bikesOn(date), near = sureGym(a) || gym.find(s => !s.garmin) || gym[0];
  return { ...a, date, use: L.guessLaps(a.laps, near), gym: near?.id || '', bike: (bikes.find(b => !b.garmin) || bikes[0])?.id || '', dist: '', unit: meta.airbike[meta.airbike.length - 1]?.unit || 'mi' };
};
async function loadGarmin(file) {
  try { ui.garmin = draftOf(await readActivity(new Uint8Array(await file.arrayBuffer()))); } catch (e) { return toast(e.message, true); }
  render(); scrollTo(0, 0);
}
const waitingCards = () => waiting().map(a => {
  const s = sureGym(a), missing = L.guessLaps(a.laps, s).includes('bike');
  return `<section class="card">${head('heart', 'Neu von Garmin')}<p class="small muted">${dayName(dateOf(a))}, ${timeOf(a.start)} Uhr · ${a.laps.length} ${a.laps.length === 1 ? 'Runde' : 'Runden'}. ${s && missing ? 'Der Puls vom Krafttraining ist verbunden. Es fehlt noch die Distanz vom Airbike.' : 'Wozu gehört dieses Training?'}</p>
    <div class="row"><button class="btn slim main grow" data-act="openWaiting" data-id="${esc(a.id)}">${s && missing ? 'Distanz eintragen' : 'Zuordnen'}</button><button class="btn slim" data-act="dropWaiting" data-id="${esc(a.id)}">Nicht nötig</button></div></section>`; }).join('');
function garminView() {
  const g = ui.garmin;
  const header = `<header class="row"><button class="icon" data-act="tab" data-v="${ui.from}" aria-label="Zurück">${ic('back')}</button><h2 class="grow">Garmin${g ? '-Daten' : ''}</h2></header>`;
  if (!g) return `${header}
    ${meta.garminKey ? `<section class="card">${head('heart', 'Automatik')}<p class="small">${feedText || 'Ich prüfe, ob Daten da sind …'}</p><button class="btn tonal" data-act="checkGarmin">Jetzt prüfen</button></section>
    <section class="card">${garminHelp()}</section>`
    : `<section class="card">${head('heart', 'Automatik')}<p class="small muted">GitHub holt deine Trainings etwa alle 10 Minuten bei Garmin und verschlüsselt sie. Nur diese App kann sie lesen. Dafür erstellt sie einen Daten-Schlüssel.</p><button class="btn main" data-act="makeKey">Automatik einrichten</button></section>`}
    <section class="card"><h3>Von Hand</h3><p class="small muted">Oder lies eine Datei ein, die du in Garmin Connect mit «Original exportieren» geladen hast.</p><button class="btn" data-act="pickGarmin">Datei wählen</button><input type="file" id="gfile" hidden></section>`;
  const gym = gymOn(g.date), bikes = bikesOn(g.date), has = k => g.use.includes(k);
  const pick = (name, list, val) => `<label class="field">Gehört zu<select data-in="${name}">${list.map(([v, label]) => `<option value="${v}" ${v === val ? 'selected' : ''}>${esc(label)}</option>`).join('')}</select></label>`;
  return `${header}
  <section class="card"><div><h3>${long(g.date)}</h3><p class="small muted">${timeOf(g.start)} Uhr · ${g.laps.length} ${g.laps.length === 1 ? 'Runde' : 'Runden'} gefunden</p></div>
    <div class="list">${g.laps.map((l, i) => `<div class="lap"><div><div class="row between"><b>Runde ${i + 1}</b><span class="muted">${duration(l.seconds)}</span></div><span class="small muted">${pulseText(l)}</span></div>
      <label class="field"><select data-in="gLap" data-i="${i}" aria-label="Runde ${i + 1} verwenden für">${[['gym', 'Krafttraining'], ['bike', 'Airbike'], ['box', 'Boxsack'], ['', 'Nicht verwenden']].map(([v, label]) => `<option value="${v}" ${v === g.use[i] ? 'selected' : ''}>${label}</option>`).join('')}</select></label></div>`).join('')}</div></section>
  ${has('gym') ? `<section class="card">${head('home', 'Krafttraining')}${gym.length ? pick('gGym', gym.map(s => [s.id, title(s)]), g.gym) : '<p class="small warn">An diesem Tag ist kein Training erfasst. Beende oder trage es zuerst nach. Oder stelle die Runde auf «Nicht verwenden».</p>'}</section>` : ''}
  ${has('bike') ? `<section class="card">${head('bike', 'Airbike')}${bikes.length ? pick('gBike', [...bikes.map(b => [b.id, `Fahrt mit ${km2(b)} km in ${duration(b.seconds)}`]), ['', 'Neue Fahrt']], g.bike) : ''}
    ${g.bike ? '' : `<p class="small muted">Die Zeit kommt von der Uhr. Die Distanz steht auf dem Airbike.</p><label class="field">Distanz in ${g.unit === 'mi' ? 'Meilen' : 'Kilometern'}<input data-in="gDist" inputmode="decimal" maxlength="6" placeholder="z.B. 3.5" value="${esc(g.dist)}"></label>
      <div class="seg">${[['mi', 'Meilen'], ['km', 'Kilometer']].map(([v, label]) => `<button data-act="gUnit" data-v="${v}" aria-pressed="${v === g.unit}">${label}</button>`).join('')}</div>`}</section>` : ''}
  <button class="btn main stick" data-act="saveGarmin">Übernehmen</button>`;
}
const SECRETS = { garmin: 'GARMIN_API_KEY', data: 'APP_DATA_KEY' };
const copyBtn = (k, label) => `<button class="btn slim" data-act="copy" data-k="${k}">${label}</button>`;
const garminHelp = () => `<details ${feed.length ? '' : 'open'}><summary>So richtest du es ein (einmalig)</summary><ol class="steps">
  <li>Erstelle auf <b>connect.garmin.com/app/settings/personalApiToken</b> mit <b>Create Key</b> einen Schlüssel und kopiere ihn. Er wird nur einmal angezeigt.</li>
  <li>Öffne in Safari dein Projekt auf GitHub: <b>Settings → Secrets and variables → Actions → New repository secret</b>.</li>
  <li>Erstes Secret: bei Name <b>${SECRETS.garmin}</b>, bei Secret der Garmin-Schlüssel.<span class="keys">${copyBtn('garmin', 'Name kopieren')}</span></li>
  <li>Zweites Secret: bei Name <b>${SECRETS.data}</b>, bei Secret der Daten-Schlüssel aus dieser App.<span class="keys">${copyBtn('data', 'Name kopieren')}${copyBtn('key', 'Daten-Schlüssel kopieren')}</span></li>
  <li><b>Settings → Pages</b>: bei Source <b>GitHub Actions</b> wählen.</li>
  <li><b>Actions → Garmin und Webseite → Run workflow</b>. Nach etwa 2 Minuten hier auf «Jetzt prüfen» tippen.</li></ol>
  <button class="btn danger" data-act="makeKey">Neuen Daten-Schlüssel erstellen</button></details>`;
function boxReport() {
  const from = ui.range === 'all' ? '0000-01-01' : rangeStart(), own = meta.boxing.filter(b => b.date >= from);
  charts.box = null;
  if (!own.length) return '';
  const pts = L.bikeWeeks(own, own[0].date, today()).map(w => ({ date: w.date, v: Math.round(w.v), label: `Woche vom ${short(w.date)}` }));
  const all = L.mergeLaps(own.map(b => b.garmin || { start: 0, seconds: b.seconds }));
  charts.box = { pts, unit: 'Min' };
  return `<section class="card">${head('box', 'Boxsack')}${figure(pts[pts.length - 1], 'Min', 'box')}${chart(pts, 'Boxsack Minuten pro Woche', 'box', true)}
    <p class="small muted">Wie viele Minuten du pro Woche geboxt hast.</p>
    <div class="tiles">${tile(own.length, own.length === 1 ? 'Einheit' : 'Einheiten')}${tile(totalTime(all.seconds), 'Zeit total')}${tile(all.avg ?? '–', 'Ø Puls')}${tile(all.kcal ? big(all.kcal) : '–', 'kcal total')}</div></section>`;
}
function pulseReport() {
  const own = L.trained(sessions).filter(s => s.garmin?.avg && s.date >= rangeStart());
  charts.hr = null;
  if (!own.length) return '';
  const pts = own.map(s => ({ date: s.date, v: s.garmin.avg })), kcal = own.reduce((a, s) => a + (s.garmin.kcal || 0), 0);
  charts.hr = { pts, unit: 'Schläge/Min' };
  return `<section class="card">${head('heart', 'Puls im Krafttraining')}${top(pts, 'Ø Puls', 'hr', true)}${chart(pts, 'Puls im Krafttraining', 'hr', false, 10)}
    <p class="small muted">Durchschnittlicher Puls pro Training, gemessen von deiner Uhr.</p>
    <div class="tiles three-up">${tile(Math.max(...own.map(s => s.garmin.max || 0)) || '–', 'höchster Puls')}${tile(kcal ? big(kcal) : '–', 'kcal total')}${tile(kcal ? big(kcal / own.length) : '–', 'kcal pro Training')}</div></section>`;
}

// ---------- Report ----------
const METRICS = {
  weight: ['Gewicht', 'kg', L.topWeight], volume: ['Volumen', 'kg', L.volume], rm: ['Max. (1RM)', 'kg', L.best1RM],
  total: ['Gesamt-Wdh', 'Wdh', L.totalReps], max: ['Max. pro Satz', 'Wdh', L.maxReps],
};
const RANGES = { '4w': 'In den letzten 4 Wochen', '3m': 'In den letzten 3 Monaten', all: 'Seit dem Start' };
function rangeStart() {
  const t = today();
  return ui.range === '4w' ? L.addDays(t, -27) : ui.range === '3m' ? L.addDays(t, -90) : L.firstDay(meta.startDate, sessions);
}
const charts = {};
const num = v => (v >= 1000 ? big(v) : kg(v));
const change = pts => (pts.length > 1 ? Math.round((pts[pts.length - 1].v - pts[0].v) * 100) / 100 : null);
// Grosse Zahl mit Datum. Beide ändern sich, wenn man das Diagramm berührt.
const figure = (p, unit, k) => `<div class="figure"><span id="${k}-big">${num(p.v)}</span><small>${unit}</small></div><p id="${k}-readout">${p.label || long(p.date)}</p>`;
// Veränderung im Zeitraum als kleine Pille neben der grossen Zahl. neutral = weder gut noch schlecht.
function delta(pts, unit, neutral) {
  const d = change(pts);
  if (d === null) return '';
  const cls = neutral || !d ? '' : d > 0 ? 'up' : 'low';
  return `<p class="delta ${cls}">${d ? ic(d > 0 ? 'up' : 'down') : ''}<span><b>${d ? `${d > 0 ? '+' : '−'}${num(Math.abs(d))} ${unit}` : 'gleich'}</b><br>seit ${short(pts[0].date)}</span></p>`;
}
const top = (pts, unit, k, neutral) => `<div class="row top"><div class="grow">${figure(pts[pts.length - 1], unit, k)}</div>${delta(pts, unit, neutral)}</div>`;
const tile = (value, label, cls = '') => `<div class="tile ${cls}"><b>${value}</b>${label}</div>`;
function bodyReport() {
  const all = meta.bodyweights, pts = all.filter(b => b.date >= rangeStart()).map(b => ({ date: b.date, v: b.kg }));
  charts.bw = pts.length ? { pts, unit: 'kg' } : null;
  return `<section class="card">${head('body', 'Körpergewicht')}
    ${pts.length ? `${top(pts, 'kg', 'bw', true)}${chart(pts, 'Körpergewicht', 'bw')}` : `<p class="muted">${all.length ? 'In diesem Zeitraum gibt es keine Einträge.' : 'Noch keine Einträge. Du wirst vor und nach jedem Training gefragt.'}</p>`}
    ${bwForm('report', 'Heute')}
    ${all.length ? `<details><summary>Alle Einträge</summary><table><tr><th>Datum</th><th>kg</th><th></th></tr>${[...all].reverse().map(b => `<tr><td>${short(b.date)}${b.date.slice(0, 4)}</td><td>${kg(b.kg)}</td><td><button class="icon" data-act="delBw" data-d="${b.date}" aria-label="Eintrag vom ${short(b.date)} löschen">${ic('x')}</button></td></tr>`).join('')}</table></details>` : ''}</section>`;
}
// Drei Blickwinkel: Vergleichswert über alle Längen, reines Tempo, Umfang pro Woche
const BIKE = { form: ['Form', 'km in 10 Min'], speed: ['Tempo', 'km/h'], weeks: ['Pro Woche', 'Min'], pulse: ['Puls', 'm pro Schlag'] };
function bikeReport(seg) {
  const all = meta.airbike, from = ui.range === 'all' ? '0000-01-01' : rangeStart(), own = all.filter(b => b.date >= from), withPulse = own.some(L.bikePulse), k = ui.bike === 'pulse' && !withPulse ? 'form' : ui.bike || 'form', [label, unit] = BIKE[k];
  const add = `<button class="btn tonal" data-act="newBike">${ic('plus')}Airbike eintragen</button>`;
  charts.bike = null;
  if (!own.length) return `<section class="card">${head('bike', 'Airbike')}<p class="muted">${all.length ? 'In diesem Zeitraum gibt es keine Fahrten.' : 'Noch keine Fahrten. Trage nach dem Airbike Zeit und Distanz ein.'}</p>${add}</section>`;
  const round = (v, n) => Math.round(v * n) / n;
  const pts = k === 'weeks' ? L.bikeWeeks(all, ui.range === 'all' ? own[0].date : from, today()).map(w => ({ date: w.date, v: Math.round(w.v), label: `Woche vom ${short(w.date)}` }))
    : k === 'form' ? own.filter(b => L.bikeForm(b) !== null).map(b => ({ date: b.date, v: round(L.bikeForm(b), 100) })) : k === 'pulse' ? own.filter(L.bikePulse).map(b => ({ date: b.date, v: round(L.bikePulse(b), 100) })) : own.map(b => ({ date: b.date, v: round(L.bikeSpeed(b), 10) }));
  charts.bike = pts.length ? { pts, unit } : null;
  const sum = L.bikeTotals(own), best = f => all.reduce((m, b) => (f(b) > (m ? f(m) : 0) ? b : m), null);
  const far = best(L.bikeKm), fast = best(L.bikeSpeed), top10 = best(L.bikeForm), when = b => `${short(b.date)}${b.date.slice(2, 4)}`;
  const why = { form: 'So weit kämst du etwa in 10 Minuten. Damit kannst du kurze und lange Fahrten vergleichen. Steigt der Wert, wirst du fitter. Es ist eine Schätzung, am genauesten bei gleichmässigem Tempo.',
    speed: 'Dein Durchschnittstempo. Auf langen Fahrten ist es normalerweise tiefer als auf kurzen.', weeks: 'Wie viele Minuten du pro Woche gefahren bist.',
    pulse: 'So viele Meter schaffst du pro Herzschlag. Steigt der Wert bei ähnlich langen Fahrten, wirst du fitter.' };
  return `<section class="card">${head('bike', 'Airbike')}${seg(Object.entries(BIKE).filter(([v]) => v !== 'pulse' || withPulse).map(([v, [name]]) => [v, name]), k, 'bikeMetric')}
    ${pts.length ? `${k === 'weeks' ? figure(pts[pts.length - 1], unit, 'bike') : top(pts, k === 'form' ? 'km' : k === 'pulse' ? 'm' : unit, 'bike', k === 'speed')}${chart(pts, `Airbike ${label}`, 'bike', k === 'weeks', k === 'form' ? .4 : k === 'pulse' ? 1 : 2)}` : '<p class="muted">Für diesen Wert braucht es eine Fahrt von mindestens 3 Minuten.</p>'}
    <p class="small muted">${why[k]}</p>
    <div class="tiles">${tile(sum.count, sum.count === 1 ? 'Fahrt' : 'Fahrten')}${tile(totalTime(sum.seconds), 'Zeit total')}${tile(`${one(sum.km)}<small> km</small>`, 'Distanz total')}${tile(`${one(sum.speed)}<small> km/h</small>`, 'Durchschnitt')}</div>
    <h3>Bestleistungen</h3><div class="tiles three-up">${tile(`${one(L.bikeKm(far))}<small> km</small>`, `Weiteste<br>${when(far)}`)}${tile(`${one(L.bikeSpeed(fast))}<small> km/h</small>`, `Schnellste<br>${when(fast)}`)}${top10 ? tile(`${kg(L.bikeForm(top10))}<small> km</small>`, `Form<br>${when(top10)}`) : ''}</div>
    <details><summary>Fahrten im Zeitraum</summary><table><tr><th>Datum</th><th>Zeit</th><th>km</th><th>km/h</th></tr>${[...own].reverse().map(b => `<tr><td>${when(b)}</td><td>${duration(b.seconds)}</td><td>${km2(b)}</td><td>${one(L.bikeSpeed(b))}</td></tr>`).join('')}</table></details>${add}</section>`;
}
function regularRing(r) {
  const groups = [['a-ok', r.done], ['a-made', r.madeup], ['a-bad', r.missed], ['a-warn', r.open]].filter(([, n]) => n), all = groups.reduce((n, [, v]) => n + v, 0);
  return ring(all <= 24 ? groups.flatMap(([cls, n]) => Array.from({ length: n }, () => [cls, 1])) : groups.map(([cls, n]) => [cls, Math.max(n, all / 24)]));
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
  <section class="regular">${r.planned ? `<div class="card"><div class="gauge">${regularRing(r)}<div><p class="muted">Regelmässigkeit</p><div class="figure">${r.rate}<small>%</small></div></div></div>
    <p class="center">${RANGES[ui.range]} hast du <b>${r.done + r.madeup} von ${r.planned}</b> geplanten Trainings gemacht.</p></div>
    <div class="tiles">${tile(r.done, 'am geplanten Tag', 'c-ok')}${tile(r.madeup, 'nachgeholt', 'c-made')}${tile(r.missed, 'verschlafen', 'c-bad')}${r.open ? tile(r.open, 'offen', 'c-warn') : ''}${tile(streak, `volle ${streak === 1 ? 'Woche' : 'Wochen'} in Folge`)}</div>` : '<p class="muted">Noch keine Trainings in diesem Zeitraum.</p>'}</section>
  ${ui.ex ? exerciseReport(seg) : ''}
  ${pulseReport()}
  ${bikeReport(seg)}
  ${boxReport()}
  ${bodyReport()}
  <section class="card">${head('history', 'Woche für Woche')}${weeks.length ? `<div class="list">${weeks.map(w => `<div class="week-row"><div class="row between"><b>Woche vom ${short(w.week)}</b>${w.up ? upTag(`${w.up} gesteigert`) : ''}</div>
    ${w.compared ? `<div class="meter"><i style="width:${w.kept / w.compared * 100}%"></i></div>` : ''}<span class="small muted">${w.compared ? `${w.kept} von ${w.compared} Übungen gesteigert oder gehalten` : 'Noch kein Vergleich möglich'}</span></div>`).join('')}</div>` : '<p class="muted">Nach deinem ersten Training steht hier, wie die Woche lief.</p>'}</section>`;

  function exerciseReport(seg) {
    const h = L.history(sessions, ui.ex);
    const keys = h.body ? ['total', 'max'] : ['weight', 'volume', 'rm'];
    if (!keys.includes(ui.metric)) ui.metric = keys[0];
    const [label, unit, f] = METRICS[ui.metric];
    const pts = h.points.filter(p => p.date >= rangeStart()).map(p => ({ date: p.date, v: Math.round(f(p.entry) * 10) / 10 }));
    charts.ex = pts.length ? { pts, unit } : null;
    const best = k => h.points.reduce((m, p) => (METRICS[k][2](p.entry) > m.v ? { v: METRICS[k][2](p.entry), date: p.date } : m), { v: 0, date: null });
    return `<section class="card">${head('trend', 'Fortschritt')}<label class="field"><select data-in="ex" aria-label="Übung">${names.map(n => `<option ${n === ui.ex ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
    ${pts.length ? `${seg(keys.map(k => [k, METRICS[k][0]]), ui.metric, 'metric')}
      ${top(pts, unit, 'ex')}
      ${chart(pts, `${label} ${ui.ex}`, 'ex', ['volume', 'total', 'max'].includes(ui.metric))}
      ${ui.metric === 'rm' ? '<p class="small muted">Geschätztes Gewicht, das du einmal schaffen würdest.</p>' : ''}
      <details><summary>Werte als Tabelle</summary><table><tr><th>Datum</th><th>${label} (${unit})</th></tr>${[...pts].reverse().map(p => `<tr><td>${short(p.date)}${p.date.slice(0, 4)}</td><td>${kg(p.v)}</td></tr>`).join('')}</table></details>` : `<p class="muted">${h.points.length ? 'In diesem Zeitraum gibt es keine Werte.' : 'Diese Übung hast du noch nicht erfasst.'}</p>`}
    ${h.points.length ? `<h3>Bestleistungen</h3><div class="tiles ${keys.length > 2 ? 'three-up' : ''}">${keys.map(k => { const b = best(k); return b.date ? tile(`${num(Math.round(b.v * 10) / 10)}<small> ${METRICS[k][1]}</small>`, `${METRICS[k][0]}<br>${short(b.date)}${b.date.slice(2, 4)}`) : ''; }).join('')}</div>` : ''}</section>`;
  }
}

// Mengen (Volumen, Wdh) als Balken ab 0, Gewichte als Linie mit engerer Skala.
const CH = { w: 340, h: 190, l: 8, r: 46, t: 12, b: 26 };
function chart(pts, label, k, bars = false, least = 2) {
  const vals = pts.map(p => p.v);
  let lo = bars ? 0 : Math.min(...vals), hi = Math.max(...vals);
  if (hi - lo < least) { lo = Math.max(0, lo - least / 2); hi += least / 2; }
  const raw = (hi - lo) / 3, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw);
  lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
  const first = pts[0].date, span = L.daysBetween(first, pts[pts.length - 1].date), right = CH.w - CH.r, base = CH.h - CH.b;
  const at = d => (span ? CH.l + 8 + d / span * (right - CH.l - 16) : (CH.l + right) / 2);
  const y = v => CH.t + (1 - (v - lo) / (hi - lo)) * (base - CH.t);
  pts.forEach(p => { p.x = at(L.daysBetween(first, p.date)); p.y = y(p.v); });
  const ticks = []; for (let v = lo; v <= hi + step / 2; v += step) ticks.push(v);
  const jump = Math.max(1, Math.ceil(span / 28)) * 7, days = [];
  for (let d = 0; d <= span; d += jump) days.push(d);
  const bw = Math.max(3, Math.min(11, (right - CH.l) / (span + 1) * 1.6)), end = pts[pts.length - 1];
  const line = pts.map((p, i) => { const q = pts[i - 1]; return i ? `C${(q.x + p.x) / 2} ${q.y} ${(q.x + p.x) / 2} ${p.y} ${p.x} ${p.y}` : `M${p.x} ${p.y}`; }).join('');
  return `<svg class="chart" data-k="${k}" viewBox="0 0 ${CH.w} ${CH.h}" role="img" aria-label="${esc(label)}">
    ${ticks.map(v => `<line class="grid" x1="${CH.l}" x2="${right}" y1="${y(v)}" y2="${y(v)}"/><text x="${right + 7}" y="${y(v) + 4}">${num(v)}</text>`).join('')}
    ${days.map(d => { const x = span ? at(d) - 8 : at(d); return x < right - 30 ? `<text x="${x + 4}" y="${CH.h - 8}">${short(L.addDays(first, d))}</text>` : ''; }).join('')}
    <line class="cross" id="${k}-cross" y1="${CH.t}" y2="${base}" x1="${end.x}" x2="${end.x}" visibility="hidden"/>
    ${bars ? pts.map(p => { const h = Math.max(0, base - p.y), r = Math.min(3, h, bw / 2); return `<path d="M${p.x - bw / 2} ${base}v${-(h - r)}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}v${h - r}z" class="bar"/>`; }).join('')
    : `${span ? `<defs><linearGradient id="${k}-fade" x1="0" y1="0" x2="0" y2="1"><stop class="from" offset="0"/><stop class="to" offset="1"/></linearGradient></defs><path d="${line}V${base}H${pts[0].x}z" fill="url(#${k}-fade)"/>` : ''}<path d="${line}" class="curve"/>
    ${(pts.length <= 14 ? pts : [end]).map(p => `<circle cx="${p.x}" cy="${p.y}" r="3.5"/>`).join('')}
    <circle id="${k}-dot" r="6.5" cx="${end.x}" cy="${end.y}"/>`}</svg>`;
}
function probe(ev) {
  const svg = ev.target.closest?.('.chart');
  const k = svg?.dataset.k, data = charts[k];
  if (!data) return;
  const box = svg.getBoundingClientRect(), px = (ev.clientX - box.left) / box.width * CH.w;
  const p = data.pts.reduce((a, b) => (Math.abs(b.x - px) < Math.abs(a.x - px) ? b : a));
  const c = $(`#${k}-cross`); c.setAttribute('x1', p.x); c.setAttribute('x2', p.x); c.setAttribute('visibility', 'visible');
  const dot = $(`#${k}-dot`); if (dot) { dot.setAttribute('cx', p.x); dot.setAttribute('cy', p.y); }
  $(`#${k}-big`).textContent = num(p.v); $(`#${k}-readout`).textContent = p.label || long(p.date);
}

// ---------- Plan ----------
function planView() {
  return `<header><h1>Trainingsplan</h1><p class="muted">Tippe auf eine Übung, um sie zu ändern. Erfasste Trainings bleiben, wie sie sind.</p></header>
  ${meta.plan.map(d => `<section class="card">${head('home', esc(d.name))}<div class="row"><label class="field grow">Name<input data-in="dayName" data-day="${d.id}" maxlength="40" value="${esc(d.name)}"></label>
    ${d.free ? '' : `<label class="field grow">Wochentag<select data-in="weekday" data-day="${d.id}">${DAYS.map((n, i) => `<option value="${i + 1}" ${rule().days[d.id] === i + 1 ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`}</div>${d.free ? '<p class="small muted">Ohne festen Tag. Startest du auf «Heute», wann immer du Zeit hast.</p>' : ''}
    <div class="list">${d.exercises.map((x, i) => `<div class="row"><button class="item grow" data-act="editEx" data-day="${d.id}" data-i="${i}"><span class="grow">${esc(x.name)} ${x.ss && i ? '<span class="tag">Superset</span>' : ''}<span class="small muted sub">${esc(targetText(x))} · ${equipText(x)}</span></span></button>
      <button class="icon" data-act="moveEx" data-day="${d.id}" data-i="${i}" data-n="-1" aria-label="${esc(x.name)} nach oben" ${i ? '' : 'disabled'}>${ic('up')}</button><button class="icon" data-act="moveEx" data-day="${d.id}" data-i="${i}" data-n="1" aria-label="${esc(x.name)} nach unten" ${i < d.exercises.length - 1 ? '' : 'disabled'}>${ic('down')}</button></div>`).join('')}</div>
    <button class="btn tonal" data-act="editEx" data-day="${d.id}" data-i="-1">${ic('plus')}Übung hinzufügen</button></section>`).join('')}`;
}
function exerciseView() {
  const x = ui.draft, was = planEx(x.id);
  return `<header class="row"><button class="icon" data-act="tab" data-v="plan" aria-label="Zurück">${ic('back')}</button><h2 class="grow">${ui.i < 0 ? 'Neue Übung' : 'Übung ändern'}</h2></header>
  <section class="card"><label class="field">Name<input data-in="xName" maxlength="80" value="${esc(x.name)}"></label>
    <label class="field">Art<select data-in="xEquip">${Object.entries(EQUIP).map(([k, v]) => `<option value="${k}" ${k === x.equip ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    ${x.equip === 'BW' ? '' : `<label class="field">Aktuelles Gewicht (kg)<input data-in="xWeight" inputmode="decimal" value="${kg(x.weight)}"></label><label class="field">Startgewicht (zur Orientierung)<input data-in="xRange" maxlength="80" value="${esc(x.range)}"></label>`}</section>
  <section class="card"><h3>Startziel pro Satz</h3>${was && (was.heavySets || was.targetReps.join() !== was.startReps.join()) ? `<p class="small muted">Aktuelles Ziel: ${esc(targetText(was))}. Änderst du Startziel, Gewicht oder Art, beginnt die Übung wieder beim Startziel.</p>` : ''}${was?.heavySets ? heavyBox(was) : ''}<div class="sets body">${x.startReps.map((n, i) => `<span class="muted small">Satz ${i + 1}</span><input class="cell" inputmode="numeric" data-in="xTarget" data-s="${i}" aria-label="Ziel Satz ${i + 1}" value="${n}">`).join('')}</div>
    <div class="row"><button class="btn slim grow" data-act="setCount" data-n="-1" ${x.startReps.length > 1 ? '' : 'disabled'}>Satz entfernen</button><button class="btn slim grow" data-act="setCount" data-n="1" ${x.startReps.length < 10 ? '' : 'disabled'}>Satz dazu</button></div>
    ${x.startReps.length > 1 ? `<label class="check">Letzter Satz ist freiwillig<input type="checkbox" data-in="xOptional" ${x.optional ? 'checked' : ''}></label>` : ''}
    ${ui.i === 0 || (ui.i < 0 && !planDay(ui.day).exercises.length) ? '' : `<label class="check">Superset mit der Übung davor<input type="checkbox" data-in="xSs" ${x.ss ? 'checked' : ''}></label>`}</section>
  <button class="btn main stick" data-act="saveEx">Speichern</button>${ui.i < 0 ? '' : '<button class="btn danger" data-act="removeEx">Übung entfernen</button>'}`;
}

// ---------- Mehr ----------
function moreView() {
  const s = meta.settings, w = s.weights;
  return `<header><h1>Mehr</h1></header>
  <section class="card">${head('timer', 'Pausentimer')}<label class="check">Nach jedem Satz starten<input type="checkbox" data-in="timerOn" ${s.timer ? 'checked' : ''}></label>
    <label class="field">Pause in Sekunden<input data-in="restLen" inputmode="numeric" value="${s.rest}"></label>
    <label class="check">Ton am Ende<input type="checkbox" data-in="soundOn" ${s.sound ? 'checked' : ''}></label><p class="small muted">Der Ton kommt nur, solange die App offen ist und das iPhone nicht auf lautlos steht.</p></section>
  <section class="card">${head('home', 'Verfügbare Gewichte')}<p class="small muted">Danach richten sich die Vorschläge und die Plus- und Minus-Knöpfe im Training.</p>
    <label class="field">Kurzhanteln in kg, mit Leerschlag getrennt<input data-in="wKh" value="${w.kh.map(kg).join(' ')}"></label>
    <div class="row"><label class="field grow">Langhantelstange (kg)<input data-in="wNum" data-k="bar" inputmode="decimal" value="${kg(w.bar)}"></label><label class="field grow">Schritt total (kg)<input data-in="wNum" data-k="barStep" inputmode="decimal" value="${kg(w.barStep)}"></label></div>
    <label class="field">Kabel und Maschine: Schritt pro Seite (kg)<input data-in="wNum" data-k="cable" inputmode="decimal" value="${kg(w.cable)}"></label>
    <label class="check">Kabel als Total beider Seiten erfassen<input type="checkbox" data-in="wTotal" ${w.cableTotal ? 'checked' : ''}></label></section>
  <section class="card">${head('heart', 'Garmin-Uhr')}<label class="check">Garmin-Daten verwenden<input type="checkbox" data-in="garminOn" ${s.garmin ? 'checked' : ''}></label>
    <p class="small muted">Verbindet Puls und Kalorien deiner Uhr mit Training und Airbike. </p>${s.garmin ? `<button class="btn tonal" data-act="openGarmin">${meta.garminKey ? 'Stand und Einstellungen' : 'Verbindung einrichten'}</button>` : ''}</section>
  <section class="card">${head('save', 'Deine Daten')}<p class="small muted">Alles liegt nur auf diesem Gerät. Sichere es ab und zu, zum Beispiel in iCloud Drive. ${meta.lastBackup ? `Letzte Sicherung: ${long(meta.lastBackup)}.` : 'Du hast noch keine Sicherung.'}</p>
    <button class="btn main" data-act="export">Daten sichern</button><button class="btn" data-act="import">Sicherung einlesen</button><input type="file" id="file" accept=".json,application/json" hidden></section>
  <section class="card"><div class="row between"><h2>Version</h2><b>${APP_VERSION}</b></div><p class="small muted" id="newest">${newestText}</p></section>`;
}
// Vergleicht die eigene Nummer mit der im Internet
let newestText = 'Ich prüfe, ob es eine neuere gibt …';
async function checkVersion() {
  let v = null;
  try { const r = await fetch('sw.js', { cache: 'no-store' }); v = r.ok ? (await r.text()).match(/fitness-tracker-([\d.]+)/)?.[1] : null; } catch { /* offline */ }
  newestText = !v ? 'Ohne Internet kann ich nicht prüfen, ob es eine neuere gibt.' : v === APP_VERSION ? 'Du hast die neueste Version.' : `Version ${v} ist da. Schliesse die App ganz und öffne sie wieder.`;
  const el = $('#newest'); if (el) el.textContent = newestText;
  if (v && v !== APP_VERSION) navigator.serviceWorker?.getRegistration().then(r => r?.update()).catch(() => {});
}

async function exportData() {
  const t = today();
  const data = JSON.stringify({ app: 'fitness-tracker', version: 1, exportedAt: new Date().toISOString(), startDate: meta.startDate, plan: meta.plan, planVersion: meta.planVersion, schedule: meta.schedule, settings: meta.settings, bodyweights: meta.bodyweights, airbike: meta.airbike, boxing: meta.boxing, sessions }, null, 1);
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
    return toast(e instanceof SyntaxError ? 'Diese Datei kann ich nicht lesen.' : e.message, true);
  }
  const n = b.sessions.length;
  if (await sheet('Sicherung einlesen?', `Die Datei enthält ${n} ${n === 1 ? 'Eintrag' : 'Einträge'}. Alles, was jetzt in der App steht (${sessions.length}${active ? ' und das laufende Training' : ''}), wird ersetzt.`, [['ok', 'Ersetzen', 'danger']]) !== 'ok') return;
  const { sessions: list, ...m } = b;
  m.lastBackup = null;
  Object.assign(m, { garminKey: meta.garminKey, garminDone: meta.garminDone }); // steht nicht in der Sicherung, gehört zu diesem Gerät
  L.updatePlan(m);
  if (!await safe(db.replaceAll(m, list))) return;
  meta = m; sessions = list; active = null; go('home'); toast('Sicherung eingelesen.');
}

// Geänderte Übung speichern und ein laufendes Training daran anpassen
async function applyPlan(x) {
  const ok = await saveMeta(), e = active?.entries.find(v => v.exId === x.id);
  if (e) {
    L.replan(e, x, weights());
    if (ui.view === 'workout') setPos(active.pos);
    await safe(db.saveActive(active));
  }
  render();
  return ok;
}

// ---------- Aktionen ----------
const acts = {
  tab: d => { go(d.v); if (d.v === 'more') checkVersion(); },
  range: d => { ui.range = d.v; render(); },
  metric: d => { ui.metric = d.v; render(); },
  bikeMetric: d => { ui.bike = d.v; render(); },
  start: d => startWorkout(d.day, d.slot),
  resume: () => { setPos(active.pos); go('workout'); },
  pause: () => go('home'),
  async choose() {
    const id = await sheet('Welches Training?', 'Wähle, was du heute machst.', meta.plan.map(d => [d.id, d.name]));
    if (id) startWorkout(id);
  },
  async startExtra() {
    const list = planDay('extra').exercises, n = list.reduce((a, x) => a + x.startReps.length, 0);
    if (list.length && await sheet('Spontanes Training', `${setCountText(n)}: ${list.map(x => x.name).join(', ')}.`, [['ok', 'Training starten', 'main']]) !== 'ok') return;
    startWorkout('extra');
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
    cur.weight = (d.n > 0 ? L.nextWeight : L.lowerWeight)(e.equip, cur.weight, weights()) ?? cur.weight; $('#kg').value = kg(cur.weight);
  },
  async saveSet() {
    if (Date.now() - lastSave < 500) return; // schützt vor Doppeltipp
    const step = L.buildSteps(active.entries)[active.pos], e = active.entries[step.e];
    const reps = parse($('#reps').value), weight = L.isBody(e) ? 0 : parse($('#kg').value);
    if (reps === null || !Number.isInteger(reps)) return toast('Bitte eine ganze Zahl bei den Wiederholungen eingeben.', true);
    if (weight === null) return toast('Bitte ein gültiges Gewicht eingeben.', true);
    lastSave = Date.now();
    const rec = L.record(sessions, active.entries, e, e.sets[step.s], reps, weight);
    unlockSound();
    Object.assign(e.sets[step.s], { reps, weight, state: 'done', at: Date.now() });
    active.restEnd = meta.settings.timer && step.rest ? Date.now() + meta.settings.rest * 1000 : null;
    active.beeped = false;
    await nextStep(active.pos + 1);
    if (rec) showRecord(e.name, rec);
  },
  async back() {
    if (!active.pos) return;
    setPos(active.pos - 1); await safe(db.saveActive(active)); render();
  },
  async skipSet() {
    const st = L.buildSteps(active.entries)[active.pos], e = active.entries[st.e], set = e.sets[st.s];
    const text = `${e.name}, Satz ${st.s + 1} von ${e.sets.length}. ${set.state === 'done' ? `Deine gespeicherten ${set.reps} Wiederholungen werden dabei gelöscht.` : 'Er zählt dann als nicht gemacht.'}`;
    if (await sheet('Satz wirklich auslassen?', text, [['ok', 'Ja, Satz auslassen', 'danger']], 'Nein, weitermachen') !== 'ok') return;
    Object.assign(set, { state: 'skipped', reps: null });
    return nextStep(active.pos + 1);
  },
  async skipEx() {
    const st = L.buildSteps(active.entries)[active.pos], e = active.entries[st.e], open = e.sets.filter(s => s.state !== 'done').length;
    if (await sheet('Übung wirklich auslassen?', `${e.name}: ${open === 1 ? '1 Satz zählt' : `${open} Sätze zählen`} dann als nicht gemacht. Gespeicherte Sätze bleiben.`, [['ok', 'Ja, Übung auslassen', 'danger']], 'Nein, weitermachen') !== 'ok') return;
    e.sets.forEach(s => { if (s.state !== 'done') s.state = 'skipped'; });
    return nextStep(active.pos + 1);
  },
  restMore() { active.restEnd = Math.max(active.restEnd, Date.now()) + 30000; active.beeped = false; tick(); safe(db.saveActive(active)); },
  restStop() { active.restEnd = null; tick(); safe(db.saveActive(active)); },
  // Vorschlag beantworten. Gilt sofort im Training und steht danach im Plan.
  async acceptHint(d) {
    const e = active.entries[L.buildSteps(active.entries)[active.pos].e], x = planEx(e.exId), s = L.suggestion(x, sessions, weights());
    if (!s) return;
    Object.assign(x, L.accept(x, s, weights(), Number(d.v)));
    if (await applyPlan(x)) toast('Übernommen.');
  },
  async ignoreHint() {
    const x = planEx(active.entries[L.buildSteps(active.entries)[active.pos].e].exId), s = L.suggestion(x, sessions, weights());
    if (s) Object.assign(x, L.ignore(x, s));
    await saveMeta(); render();
  },
  async stopHeavy(d) {
    const x = planEx(d.ex);
    if (await sheet('Satzweise Steigerung abbrechen?', `Alle Sätze von ${x.name} sind dann wieder mit ${kg(x.weight)} kg geplant.`, [['ok', 'Ja, abbrechen', 'danger']], 'Weiterführen') !== 'ok') return;
    const now = L.stopHeavy(x, weights());
    Object.assign(x, now);
    if (ui.view === 'exercise') Object.assign(ui.draft, structuredClone(now));
    if (await applyPlan(x)) toast('Abgebrochen.');
  },
  async endWorkout() {
    const n = L.sessionStats(active).sets, open = active.entries.flatMap(e => e.sets).filter(s => !s.state).length;
    const v = await sheet('Training wirklich beenden?', n ? `Gespeichert: ${setCountText(n)}.${open ? ` Noch offen: ${setCountText(open)}, sie zählen dann als ausgelassen.` : ''}` : 'Du hast noch keinen Satz gespeichert.',
      [...(n ? [['end', 'Ja, beenden und speichern', 'main']] : []), ['drop', 'Ohne Speichern verwerfen', 'danger']], 'Nein, weitermachen');
    if (v === 'end') return finishWorkout();
    if (v !== 'drop') return;
    if (n && await sheet('Training wirklich verwerfen?', `${setCountText(n)} von heute ${n === 1 ? 'wird' : 'werden'} endgültig gelöscht.`, [['ok', 'Ja, löschen', 'danger']], 'Nein, behalten') !== 'ok') return;
    if (await safe(db.saveActive(null))) { active = null; go('home'); }
  },
  async adopt(d) { const x = planEx(d.ex); Object.assign(x, L.changeWeight(x, Number(d.w))); await saveMeta(); render(); toast('Für nächstes Mal übernommen.'); },

  month: d => { ui.month = L.addMonths(ui.month || today().slice(0, 7), Number(d.n)); render(); },
  async calDay(d) {
    const bikes = meta.airbike.filter(b => b.date === d.d), list = [...sessions.filter(s => s.date === d.d), ...bikes];
    const id = list.length === 1 ? list[0].id : await sheet(long(d.d), 'Was möchtest du öffnen?', list.map(s => [s.id, s.seconds ? `Airbike, ${km2(s)} km` : `${title(s)}${s.status === 'missed' ? ' (verschlafen)' : ''}`]));
    if (bikes.some(b => b.id === id)) return acts.editBike({ id });
    const s = sessions.find(x => x.id === id);
    if (s) (s.status === 'missed' ? acts.missedMenu : acts.edit)({ id });
  },
  newBike: () => go('bike', { from: ui.view, isNew: true, draft: { id: L.uid(), date: today(), min: '', sec: '', dist: '', unit: meta.airbike[meta.airbike.length - 1]?.unit || 'mi' } }),
  editBike(d) {
    const b = meta.airbike.find(x => x.id === d.id);
    go('bike', { from: 'history', isNew: false, draft: { id: b.id, date: b.date, min: String(Math.floor(b.seconds / 60)), sec: String(b.seconds % 60), dist: kg(b.dist), unit: b.unit, garmin: b.garmin } });
  },
  bikeUnit: d => { ui.draft.unit = d.v; render(); },
  async saveBike() {
    const b = bikeDraft();
    if (!L.isDate(ui.draft.date) || ui.draft.date > today()) return toast('Bitte ein Datum bis heute wählen.', true);
    if (!b) return toast('Bitte Zeit und Distanz prüfen. Sekunden gehen bis 59.', true);
    if (L.bikeSpeed(b) > 150) return toast(`Das wären ${Math.round(L.bikeSpeed(b))} km/h. Bitte Zeit und Distanz prüfen.`, true);
    const before = meta.airbike;
    meta.airbike = before.filter(x => x.id !== b.id).concat(b).sort((x, y) => x.date.localeCompare(y.date));
    if (!await saveMeta()) { meta.airbike = before; return; }
    go(ui.from); toast(`${km2(b)} km eingetragen.`);
  },
  async boxMenu(d) {
    const b = meta.boxing.find(x => x.id === d.id);
    if (await sheet('Boxsack', `${long(b.date)}, ${duration(b.seconds)} Minuten.${b.garmin ? ` ${pulseText(b.garmin)}.` : ''}`, [['del', 'Eintrag löschen', 'danger']], 'Schliessen') !== 'del') return;
    meta.boxing = meta.boxing.filter(x => x !== b);
    if (await saveMeta()) { render(); toast('Gelöscht.'); }
  },
  async deleteBike() {
    if (await sheet('Fahrt löschen?', `Airbike vom ${long(ui.draft.date)} wird endgültig gelöscht.`, [['ok', 'Löschen', 'danger']]) !== 'ok') return;
    meta.airbike = meta.airbike.filter(b => b.id !== ui.draft.id);
    if (await saveMeta()) { go('history'); toast('Gelöscht.'); }
  },
  openGarmin: () => { go('garmin', { from: 'more', garmin: null }); syncGarmin(); },
  checkGarmin: () => syncGarmin(true),
  openWaiting(d) { const a = feed.find(x => String(x.id) === d.id); if (a) go('garmin', { from: 'home', garmin: draftOf(a) }); },
  async dropWaiting(d) { const a = feed.find(x => String(x.id) === d.id); if (a) finished(a.id); await saveMeta(); render(); },
  async makeKey() {
    if (meta.garminKey && await sheet('Neuen Daten-Schlüssel erstellen?', 'Der bisherige gilt dann nicht mehr. Du musst APP_DATA_KEY auf GitHub ersetzen.', [['ok', 'Ja, neuen erstellen', 'danger']]) !== 'ok') return;
    meta.garminKey = newKey(); feed = []; feedText = ''; feedAt = 0;
    if (await saveMeta()) { render(); toast('Daten-Schlüssel erstellt.'); }
  },
  async copy(d) { try { await navigator.clipboard.writeText(d.k === 'key' ? meta.garminKey : SECRETS[d.k]); toast('Kopiert.'); } catch { toast('Kopieren hat nicht geklappt.', true); } },
  pickGarmin: () => $('#gfile').click(),
  gUnit: d => { ui.garmin.unit = d.v; render(); },
  async saveGarmin() {
    const g = ui.garmin, laps = k => g.laps.filter((l, i) => g.use[i] === k), gymLaps = laps('gym'), bikeLaps = laps('bike'), boxLaps = laps('box');
    if (!gymLaps.length && !bikeLaps.length && !boxLaps.length) return toast('Wähle mindestens eine Runde aus.', true);
    const s = gymLaps.length && sessions.find(x => x.id === g.gym);
    if (gymLaps.length && !s) return toast('An diesem Tag ist kein Training erfasst.', true);
    const before = meta.airbike, doneBefore = meta.garminDone, boxBefore = meta.boxing;
    if (bikeLaps.length) {
      const garmin = L.mergeLaps(bikeLaps), dist = parse(g.dist);
      const b = g.bike ? { ...before.find(x => x.id === g.bike), garmin } : { id: L.uid(), date: g.date, seconds: garmin.seconds, dist, unit: g.unit, garmin };
      if (!b.dist) return toast('Bitte die Distanz vom Airbike eintragen.', true);
      if (L.bikeSpeed(b) > 150) return toast(`Das wären ${Math.round(L.bikeSpeed(b))} km/h. Bitte die Distanz prüfen.`, true);
      meta.airbike = before.filter(x => x.id !== b.id).concat(b).sort((x, y) => x.date.localeCompare(y.date));
    }
    if (boxLaps.length) addBox(g, boxLaps);
    if (g.id) finished(g.id);
    const next = s && L.addPulse(s, L.mergeLaps(gymLaps), g.hr);
    // Beides zusammen speichern, damit nie nur die Hälfte ankommt
    if (!await safe(db.saveBoth(meta, next))) { meta.airbike = before; meta.garminDone = doneBefore; meta.boxing = boxBefore; return; }
    if (next) sessions = sessions.filter(x => x.id !== next.id).concat(next);
    go('history', { garmin: null }); toast('Garmin-Daten übernommen.');
  },
  edit: d => openEditor(sessions.find(s => s.id === d.id), false),
  async saveEdit() {
    const d = ui.draft, old = sessions.find(s => s.id === d.id);
    if (!L.isDate(d.date) || d.date > today()) return toast('Bitte ein Datum bis heute wählen.', true);
    for (const el of document.querySelectorAll('[data-in=eReps],[data-in=eKg]')) {
      const v = parse(el.value), empty = !el.value.trim();
      const s = d.entries[el.dataset.e].sets[el.dataset.s];
      if (el.dataset.in === 'eReps') {
        if (!empty && (v === null || !Number.isInteger(v))) { el.focus(); return toast('Diese Wiederholungen stimmen nicht.', true); }
        Object.assign(s, empty ? { state: 'skipped', reps: null } : { state: 'done', reps: v });
      } else {
        if (v === null && s.state === 'done') { el.focus(); return toast('Dieses Gewicht stimmt nicht.', true); }
        s.weight = v ?? 0;
      }
    }
    if (!L.sessionStats(d).sets) return toast('Trage mindestens einen Satz ein.', true);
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
    const x = i < 0 ? L.newExercise('', 'KH', [10, 10, 10], 10) : planDay(d.day).exercises[i];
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
    if (d.n > 0) x.startReps.push(x.startReps[x.startReps.length - 1]); else x.startReps.pop();
    if (x.startReps.length < 2) x.optional = 0;
    render();
  },
  async saveEx() {
    let x = ui.draft; const list = planDay(ui.day).exercises;
    x.name = x.name.trim();
    if (!x.name) return toast('Bitte einen Namen eingeben.', true);
    if (x.startReps.some(n => !Number.isInteger(n) || n < 1)) return toast('Bitte bei jedem Satz eine Zahl ab 1 eingeben.', true);
    if (x.equip === 'BW') x.weight = 0;
    if (x.weight === null) return toast('Bitte ein gültiges Gewicht eingeben.', true);
    x = L.editedExercise(list[ui.i], x);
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
    if (v === null || v < 20 || v > 400) { el.focus(); return toast('Bitte dein Gewicht in kg eingeben, z.B. 78.5', true); }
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

async function saveWeights(change) {
  meta.settings.weights = L.cleanWeights({ ...weights(), ...change });
  if (await saveMeta()) { render(); toast('Gespeichert.'); }
}

// Eingabefelder. "live" bei jedem Zeichen, "commit" beim Verlassen des Felds.
const live = {
  reps: v => { const n = parse(v); if (n !== null) cur.reps = Math.round(n); },
  kg: v => { const n = parse(v); if (n !== null) cur.weight = n; },
  note: v => { active.entries[L.buildSteps(active.entries)[active.pos].e].note = v; safe(db.saveActive(active)); },
  date: v => { ui.draft.date = v; },
  bMin: v => { ui.draft.min = v; $('#bike-result').innerHTML = bikeResult(); },
  bSec: v => { ui.draft.sec = v; $('#bike-result').innerHTML = bikeResult(); },
  bDist: v => { ui.draft.dist = v; $('#bike-result').innerHTML = bikeResult(); },
  gDist: v => { ui.garmin.dist = v; },
  eNote: (v, d) => { ui.draft.entries[d.e].note = v; },
  xName: v => { ui.draft.name = v; },
  xWeight: v => { ui.draft.weight = parse(v); },
  xRange: v => { ui.draft.range = v; },
  xTarget: (v, d) => { ui.draft.startReps[d.s] = parse(v); },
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
  gLap: (v, d) => { ui.garmin.use[d.i] = v; render(); },
  gGym: v => { ui.garmin.gym = v; },
  gBike: v => { ui.garmin.bike = v; render(); },
  garminOn: async (v, d, el) => { meta.settings.garmin = el.checked; await saveMeta(); render(); syncGarmin(); },
  timerOn: (v, d, el) => { meta.settings.timer = el.checked; saveMeta(); },
  wKh(v, d, el) {
    const list = v.trim().split(/[\s;]+/).map(t => parse(t.replace(/,$/, '')));
    if (list.some(n => !n)) { el.value = weights().kh.map(kg).join(' '); return toast('Bitte nur Gewichte in kg eingeben, zum Beispiel 5 7.5 10.', true); }
    saveWeights({ kh: list });
  },
  wNum(v, d, el) {
    const n = parse(v);
    if (n === null || n > 100 || (d.k !== 'bar' && n < .1)) { el.value = kg(weights()[d.k]); return toast('Bitte ein gültiges Gewicht eingeben.', true); }
    saveWeights({ [d.k]: n });
  },
  wTotal: (v, d, el) => saveWeights({ cableTotal: el.checked }),
  soundOn: (v, d, el) => { meta.settings.sound = el.checked; saveMeta(); },
  restLen(v, d, el) {
    const n = parse(v);
    if (n === null || n < 10 || n > 600) { el.value = meta.settings.rest; return toast('Bitte 10 bis 600 Sekunden.', true); }
    meta.settings.rest = Math.round(n); saveMeta();
  },
};

// ---------- Rahmen ----------
const VIEWS = { home: homeView, workout: workoutView, summary: summaryView, history: historyView, edit: editView, bike: bikeView, garmin: garminView, report: reportView, plan: planView, exercise: exerciseView, more: moreView };
const TABS = [['home', 'Heute'], ['history', 'Verlauf'], ['report', 'Report'], ['plan', 'Plan'], ['more', 'Mehr']];
function render() {
  $('#app').classList.remove('enter'); // nur beim Seitenwechsel einblenden
  document.body.classList.toggle('full', ['workout', 'summary', 'edit', 'exercise', 'bike', 'garmin'].includes(ui.view));
  document.body.dataset.view = ui.view;
  $('#app').innerHTML = VIEWS[ui.view]();
  $('#tabs').innerHTML = TABS.map(([v, label]) => `<button data-act="tab" data-v="${v}" ${v === ui.view ? 'aria-current="page"' : ''}>${ic(v)}${label}</button>`).join('');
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
  if (el.id === 'gfile') { const f = el.files[0]; if (f) loadGarmin(f); el.value = ''; return; }
  commit[el.dataset.in]?.(el.value, el.dataset, el);
});
document.addEventListener('focusin', ev => { if (ev.target.matches?.('#reps, #kg, .cell')) ev.target.select(); });
document.addEventListener('pointerdown', probe);
document.addEventListener('pointermove', probe);
let shownDay = today();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (shownDay !== today()) { shownDay = today(); if (['home', 'history', 'report'].includes(ui.view)) render(); }
  tick(); keepAwake(); if (meta) syncGarmin();
});

async function init() {
  try {
    await db.open();
    const d = await db.load();
    sessions = d.sessions; active = d.active;
    const t = today();
    meta = d.meta || { plan: L.defaultPlan(), planVersion: L.PLAN_VERSION, schedule: L.defaultSchedule(t), settings: { rest: 90, timer: true, sound: true }, startDate: t, lastBackup: null };
    meta.bodyweights ||= [];
    meta.airbike ||= [];
    meta.boxing ||= [];
    // Ältere Daten um die Felder für die Steigerung ergänzen. Trainings bleiben unverändert.
    const upgraded = [L.upgradePlan(meta.plan), L.updatePlan(meta), !meta.settings.weights].some(Boolean);
    meta.settings.weights = L.cleanWeights(meta.settings.weights);
    if (!d.meta || upgraded) await db.saveMeta(meta);
  } catch (e) {
    console.error(e);
    $('#app').innerHTML = `<section class="card empty"><span class="mark bad">${ic('alert')}</span><h2>Der Speicher lässt sich nicht öffnen</h2><p class="muted">Schliesse die App ganz und öffne sie neu. Im privaten Modus von Safari kann die App nichts speichern.</p></section>`;
    return;
  }
  render(); syncGarmin();
  navigator.storage?.persist?.().catch(() => {});
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(e => console.error(e));
}
init();
