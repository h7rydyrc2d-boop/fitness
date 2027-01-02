// Liest eine Trainingsdatei von Garmin (FIT, auch als ZIP) und ver- und entschlüsselt die Daten von GitHub.
// Ergebnis: { start, laps: [{ start, end, seconds, avg, max, kcal }], hr: [[Zeit, Puls], …] }, Zeiten in Millisekunden.

const EPOCH = 631065600; // Garmin zählt Sekunden ab dem 31.12.1989
const MAX = 30e6;
const fail = text => { throw new Error(text); };
const UNREADABLE = 'Diese Garmin-Datei kann ich nicht lesen.';

// ---------- Verschlüsselung ----------
// AES-256-GCM. Der Daten-Schlüssel entsteht in der App und liegt sonst nur als Secret auf GitHub.
// Aufbau der Datei: 12 Byte Zufall, dann die gepackten und verschlüsselten Daten.
export const newKey = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))));
const aes = (key, use) => crypto.subtle.importKey('raw', Uint8Array.from(atob(key.trim()), c => c.charCodeAt(0)), 'AES-GCM', false, [use]);
const pipe = async (data, stream) => new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(stream)).arrayBuffer());
export async function seal(key, obj) {
  const k = await aes(key, 'encrypt'); // ein falsch kopierter Schlüssel fällt hier auf
  if (k.algorithm.length !== 256) fail('Der Daten-Schlüssel ist zu kurz.');
  const iv = crypto.getRandomValues(new Uint8Array(12)), plain = await pipe(new TextEncoder().encode(JSON.stringify(obj)), new CompressionStream('gzip'));
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, plain)), out = new Uint8Array(12 + body.length);
  out.set(iv); out.set(body, 12);
  return out;
}
export async function unseal(key, bytes) {
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, 12) }, await aes(key, 'decrypt'), bytes.subarray(12));
  return JSON.parse(new TextDecoder().decode(await pipe(plain, new DecompressionStream('gzip'))));
}

export async function readActivity(bytes) {
  if (bytes.length > MAX) fail('Diese Datei ist zu gross.');
  const zip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  let data;
  try { data = parseFit(zip ? await unzip(bytes) : bytes); } catch (e) { fail(e instanceof RangeError || e instanceof TypeError ? UNREADABLE : e.message); }
  return summarize(data);
}

const view = b => new DataView(b.buffer, b.byteOffset, b.byteLength);

// Holt die erste FIT-Datei aus dem ZIP
async function unzip(b) {
  const v = view(b); let end = b.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) fail(UNREADABLE);
  let p = v.getUint32(end + 16, true);
  for (let n = v.getUint16(end + 10, true); n > 0; n--) {
    if (v.getUint32(p, true) !== 0x02014b50) fail(UNREADABLE);
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nameLen = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true);
    const name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nameLen));
    if (/\.fit$/i.test(name)) {
      const from = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), part = b.subarray(from, from + size);
      if (method === 0) return part;
      if (method !== 8) fail(UNREADABLE);
      try { return new Uint8Array(await new Response(new Blob([part]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()); } catch { fail(UNREADABLE); }
    }
    p += 46 + nameLen + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  fail('In dieser Datei ist kein Garmin-Training. Wähle in Garmin Connect «Original exportieren».');
}

// Nur diese Nachrichten werden gebraucht: [Nummer der Nachricht]: { Name: Feldnummer }
const WANT = {
  18: { start: 2, elapsed: 7, timer: 8, kcal: 11, avg: 16, max: 17 },
  19: { end: 253, start: 2, elapsed: 7, timer: 8, kcal: 11, avg: 15, max: 16 },
  20: { time: 253, hr: 3 },
  312: { end: 27, start: 9, elapsed: 1, timer: 2, kcal: 28, avg: 15, max: 16 },
};
function value(v, p, size, little) {
  const n = size === 1 ? v.getUint8(p) : size === 2 ? v.getUint16(p, little) : size === 4 ? v.getUint32(p, little) : null;
  return n === null || n === 2 ** (8 * size) - 1 ? null : n; // höchster Wert heisst bei Garmin «leer»
}
function parseFit(b) {
  const v = view(b), out = { 18: [], 19: [], 20: [], 312: [] };
  if (b.length < 14 || v.getUint32(8, false) !== 0x2e464954) fail('Das ist keine Garmin-Trainingsdatei. Wähle in Garmin Connect «Original exportieren».');
  const end = Math.min(b.length, v.getUint8(0) + v.getUint32(4, true)), defs = {};
  let p = v.getUint8(0), clock = 0;
  while (p < end) {
    const h = v.getUint8(p++), packed = h & 0x80;
    if (!packed && h & 0x40) {
      const little = v.getUint8(p + 1) === 0, d = { little, id: v.getUint16(p + 2, little), fields: [], extra: 0 };
      const n = v.getUint8(p + 4); p += 5;
      for (let i = 0; i < n; i++, p += 3) d.fields.push([v.getUint8(p), v.getUint8(p + 1)]);
      if (h & 0x20) { const k = v.getUint8(p++); for (let i = 0; i < k; i++, p += 3) d.extra += v.getUint8(p + 1); }
      defs[h & 15] = d;
      continue;
    }
    const d = defs[packed ? (h >> 5) & 3 : h & 15], raw = {};
    if (!d) fail(UNREADABLE);
    for (const [num, size] of d.fields) { raw[num] = value(v, p, size, d.little); p += size; }
    p += d.extra;
    if (packed) { clock += ((h & 31) - (clock & 31) + 32) % 32; raw[253] = clock; } else if (raw[253]) clock = raw[253];
    const want = WANT[d.id];
    if (want) out[d.id].push(Object.fromEntries(Object.entries(want).map(([k, num]) => [k, raw[num] ?? null])));
  }
  return out;
}

const ms = t => (t + EPOCH) * 1000;
function summarize(d) {
  const hr = d[20].filter(r => r.time && r.hr).map(r => [ms(r.time), r.hr]);
  const lap = x => {
    const seconds = Math.round((x.timer ?? x.elapsed ?? 0) / 1000), start = ms(x.start), end = start + (x.elapsed ?? x.timer ?? 0);
    const own = hr.filter(([t]) => t >= start && t <= end).map(r => r[1]);
    return { start, end, seconds, kcal: x.kcal || null,
      avg: x.avg || (own.length ? Math.round(own.reduce((a, n) => a + n, 0) / own.length) : null), max: x.max || (own.length ? Math.max(...own) : null) };
  };
  const read = list => list.filter(x => x.start && (x.timer || x.elapsed)).map(lap).sort((a, b) => a.start - b.start);
  // HIIT kann die Abschnitte statt als Runden auch als «Splits» ablegen
  let laps = read(d[19]);
  if (laps.length < 2) { const splits = read(d[312]); if (splits.length > 1) laps = splits; }
  if (!laps.length) laps = read(d[18]);
  // Beim Stoppen entsteht manchmal eine winzige letzte Runde
  const real = laps.filter(l => l.seconds >= 5);
  if (real.length) laps = real;
  if (!laps.length) fail('In dieser Datei finde ich kein Training.');
  return { start: laps[0].start, laps, hr };
}
