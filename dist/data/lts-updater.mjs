import {packProofs} from '../left-to-solve.js';

const day = 86400000;
const request = indexedDB.open('math-frontier-proof-ledger', 1);
request.onupgradeneeded = () => request.result.createObjectStore('editions');
const db = new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
  request.onblocked = () => reject(new Error('Storage unavailable'));
});
db.catch(() => {});

async function reserve(edition) {
  const storeDb = await db;
  return new Promise((resolve, reject) => {
    const tx = storeDb.transaction('editions', 'readwrite');
    const store = tx.objectStore('editions');
    const reading = store.get(edition);
    let cached, due;
    reading.onsuccess = () => {
      cached = reading.result || {};
      due = Date.now() - (cached.attempt || 0) >= day;
      if (due) store.put({...cached, attempt: Date.now()}, edition);
    };
    tx.oncomplete = () => resolve({cached, due});
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

async function save(edition, result) {
  const storeDb = await db;
  return new Promise((resolve, reject) => {
    const tx = storeDb.transaction('editions', 'readwrite');
    tx.objectStore('editions').put({...result, attempt: Date.now()}, edition);
    tx.oncomplete = resolve;
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

let busy = false;
self.onmessage = async ({data}) => {
  if (busy) return;
  busy = true;
  try {
    const {edition} = data;
    const {cached, due} = await reserve(edition).catch(() => ({cached: {}, due: true}));
    if (cached.at > edition && cached.proofs) self.postMessage({...cached, state: 'cached'});
    if (!due) return;
    const response = await fetch('https://lefttosolve.com/api/solved', {
      credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-cache', signal: AbortSignal.timeout(60000)
    });
    if (!response.ok) throw new Error('Proof list unavailable');
    const proofs = packProofs(await response.json());
    const at = new Date().toISOString();
    const result = {proofs, at};
    await save(edition, result).catch(() => {});
    self.postMessage({...result, state: 'current'});
  } catch {
    self.postMessage({state: 'offline'});
  } finally {
    busy = false;
  }
};
