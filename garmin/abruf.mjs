// Läuft nur auf GitHub, nicht in der App. Holt neue Trainings von Garmin und legt sie verschlüsselt auf die Webseite.
// Das Protokoll auf GitHub ist öffentlich. Darum hier nie Werte, Zeiten oder Schlüssel ausgeben, nur Anzahlen.
import { readActivity, seal, unseal } from '../garmin.js';

const API = 'https://personal.connectapi.garmin.com/';
const DAYS = 21;
const TYPES = /hiit|strength|cardio|training|fitness|gym|indoor_cycling|other/;
const day = ms => new Date(ms).toISOString().slice(0, 10);

class HttpError extends Error { constructor(status) { super(`HTTP ${status}`); this.status = status; } }
async function get(url, options) {
  const r = await fetch(url, { ...options, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new HttpError(r.status);
  return r;
}

// Nur was die App braucht: Runden und der höchste Puls je 5 Sekunden
function compact(id, a) {
  const slots = new Map();
  for (const [t, bpm] of a.hr) { const k = Math.floor((t - a.start) / 5000) * 5; slots.set(k, Math.max(bpm, slots.get(k) || 0)); }
  return { id, start: a.start, laps: a.laps, hr: [...slots].flat() };
}

// old = bisherige Daten oder null. Liefert die neuen Daten und ob sich etwas geändert hat.
export async function update({ apiKey, old, now = Date.now() }) {
  const before = { activities: old?.activities || [], bad: old?.bad || [], error: old?.error ?? null };
  const next = { ...before, error: null };
  try {
    const token = (await (await get(`${API}personalapitoken-service/personal-api/personal-api-key/token`, { method: 'POST', headers: { Accept: '*/*', Authorization: `ApiKey ${apiKey}` } })).text()).trim();
    const headers = { Authorization: `Bearer ${token}` };
    const list = await (await get(`${API}activitylist-service/activities/search/activities?start=0&limit=30&startDate=${day(now - DAYS * 864e5)}`, { headers })).json();
    if (!Array.isArray(list)) throw new Error('Unerwartete Antwort');
    const ids = list.filter(a => a?.activityId && TYPES.test(a.activityType?.typeKey || 'other')).map(a => a.activityId);
    next.activities = before.activities.filter(a => ids.includes(a.id));
    next.bad = before.bad.filter(id => ids.includes(id));
    for (const id of ids) {
      if (next.activities.some(a => a.id === id) || next.bad.includes(id)) continue;
      const file = new Uint8Array(await (await get(`${API}download-service/files/activity/${id}`, { headers })).arrayBuffer());
      try { next.activities.push(compact(id, await readActivity(file))); } catch { next.bad.push(id); } // unlesbar: nicht jedes Mal neu versuchen
    }
    next.activities.sort((a, b) => b.start - a.start);
  } catch (e) { next.error = e.status || 'netz'; }
  const changed = JSON.stringify(next) !== JSON.stringify(before) || !old || now - old.checked > 6 * 36e5;
  return { data: { v: 1, checked: now, ...next }, changed };
}

async function main() {
  const { writeFile, appendFile, mkdir } = await import('node:fs/promises'), env = process.env;
  const force = env.GITHUB_EVENT_NAME !== 'schedule';
  const [owner, repo] = env.GITHUB_REPOSITORY.toLowerCase().split('/');
  const site = env.SEITE || (repo === `${owner}.github.io` ? `https://${repo}/` : `https://${owner}.github.io/${env.GITHUB_REPOSITORY.split('/')[1]}/`);
  const finish = async (changed, text) => { console.log(text); await appendFile(env.GITHUB_OUTPUT, `neu=${changed || force ? 'ja' : 'nein'}\n`); };
  const apiKey = (env.GARMIN_API_KEY || '').trim(), dataKey = (env.APP_DATA_KEY || '').trim();
  if (!apiKey || !dataKey) return finish(false, `::warning::Es fehlt noch: ${[!apiKey && 'GARMIN_API_KEY', !dataKey && 'APP_DATA_KEY'].filter(Boolean).join(', ')}. Die App wird ohne Garmin-Daten veröffentlicht.`);

  let old = null;
  const r = await fetch(`${site}daten/garmin.bin?t=${Date.now()}`, { cache: 'no-store', signal: AbortSignal.timeout(30000) }).catch(() => null);
  if (r?.ok) { try { old = await unseal(dataKey, new Uint8Array(await r.arrayBuffer())); } catch { console.log('Bisherige Daten passen nicht zum Schlüssel, ich beginne neu.'); } }
  const { data, changed } = await update({ apiKey, old });
  let sealed;
  try { sealed = await seal(dataKey, data); } catch { throw new Error('APP_DATA_KEY ist kein gültiger Daten-Schlüssel. Kopiere ihn nochmals aus der App.'); }
  await mkdir('_daten', { recursive: true });
  await writeFile('_daten/garmin.bin', sealed);
  await finish(changed, data.error ? `::warning::Garmin hat nicht geantwortet wie erwartet (${data.error === 401 ? 'Schlüssel ungültig oder abgelaufen' : data.error}).` : `Trainings: ${data.activities.length}, nicht lesbar: ${data.bad.length}, geändert: ${changed ? 'ja' : 'nein'}`);
}
if (typeof process !== 'undefined' && process.env.GITHUB_OUTPUT) await main();
