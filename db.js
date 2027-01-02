// Speicher auf dem Gerät (IndexedDB). "kv" = Plan, Einstellungen, laufendes Training. "sessions" = Trainings.
let db;

export function open() {
  return new Promise((ok, fail) => {
    const r = indexedDB.open('fitness-tracker', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('kv');
      r.result.createObjectStore('sessions', { keyPath: 'id' });
    };
    r.onsuccess = () => { db = r.result; ok(); };
    r.onerror = () => fail(r.error);
  });
}

// Alles in einem Aufruf wird ganz oder gar nicht gespeichert.
function write(fn) {
  return new Promise((ok, fail) => {
    const t = db.transaction(['kv', 'sessions'], 'readwrite');
    t.oncomplete = () => ok();
    t.onerror = t.onabort = () => fail(t.error);
    fn(t.objectStore('kv'), t.objectStore('sessions'));
  });
}

export function load() {
  return new Promise((ok, fail) => {
    const t = db.transaction(['kv', 'sessions']);
    const meta = t.objectStore('kv').get('meta');
    const active = t.objectStore('kv').get('active');
    const sessions = t.objectStore('sessions').getAll();
    t.oncomplete = () => ok({ meta: meta.result, active: active.result || null, sessions: sessions.result });
    t.onerror = () => fail(t.error);
  });
}

export const saveMeta = meta => write(kv => kv.put(meta, 'meta'));
export const saveActive = a => write(kv => (a ? kv.put(a, 'active') : kv.delete('active')));
export const saveSession = s => write((kv, se) => se.put(s));
export const saveBoth = (meta, s) => write((kv, se) => { kv.put(meta, 'meta'); if (s) se.put(s); });
export const deleteSession = id => write((kv, se) => se.delete(id));
export const finish = s => write((kv, se) => { se.put(s); kv.delete('active'); });
export const replaceAll = (meta, sessions) => write((kv, se) => {
  kv.put(meta, 'meta'); kv.delete('active'); se.clear(); sessions.forEach(s => se.put(s));
});
