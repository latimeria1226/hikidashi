const open = new Promise((ok, ng) => {
  const r = indexedDB.open('hikidashi', 1);
  r.onupgradeneeded = () => {
    r.result.createObjectStore('items', { keyPath: 'id' });
    r.result.createObjectStore('quiz', { keyPath: 'id' });
    r.result.createObjectStore('kv');
  };
  r.onsuccess = () => ok(r.result);
  r.onerror = () => ng(r.error);
});

async function run(store, mode, fn) {
  const db = await open;
  return new Promise((ok, ng) => {
    const tx = db.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => ok(req?.result);
    tx.onerror = tx.onabort = () => ng(tx.error);
  });
}

export const all = (s) => run(s, 'readonly', (o) => o.getAll());
export const get = (s, id) => run(s, 'readonly', (o) => o.get(id));
export const put = (s, v) => run(s, 'readwrite', (o) => o.put(v));
export const putAll = (s, vs) => run(s, 'readwrite', (o) => void vs.forEach((v) => o.put(v)));
export const del = (s, id) => run(s, 'readwrite', (o) => o.delete(id));
export const getKV = (k) => run('kv', 'readonly', (o) => o.get(k));
export const setKV = (k, v) => run('kv', 'readwrite', (o) => o.put(v, k));
