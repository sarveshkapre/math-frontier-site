// Worker messages: start({metadata}) checks the public upstream at most daily.
// A catalog event replaces the active index. detail({id,bucket,revision,requestId})
// reads its matching shard. Unavailable private storage or network leaves the
// bundled release usable. No credentials or user data go to the upstream.
import {source,metadataFor,normalizeCatalog,changesBetween,semanticSignature} from './normalize.mjs';

const api='https://huggingface.co/api/datasets/ulamai/UnsolvedMath';
const day=86400000;
const dbName='math-frontier-releases-v1';
const dbPromise=new Promise((resolve,reject)=>{
  const request=indexedDB.open(dbName,1);
  request.onupgradeneeded=()=>{
    const db=request.result;
    for(const name of ['state','catalogs','shards']) db.createObjectStore(name);
  };
  request.onsuccess=()=>{ const db=request.result; db.onversionchange=()=>db.close(); resolve(db); };
  request.onerror=()=>reject(request.error);
  request.onblocked=()=>reject(new Error('Catalog storage is busy'));
});
dbPromise.catch(()=>{});
function ready(request) {
  return new Promise((resolve,reject)=>{
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
}
function done(tx) {
  return new Promise((resolve,reject)=>{
    tx.oncomplete=resolve;
    tx.onerror=tx.onabort=()=>reject(tx.error||new Error('Could not save updated catalog'));
  });
}
async function read(store,key) {
  const db=await dbPromise;
  return ready(db.transaction(store).objectStore(store).get(key));
}
async function reserveCheck() {
  const db=await dbPromise, tx=db.transaction('state','readwrite'), finish=done(tx), state=tx.objectStore('state');
  const previous=await ready(state.get('check'))||{};
  const due=Date.now()-(previous.attemptedAt||0)>=day;
  if(due) state.put({...previous,attemptedAt:Date.now()},'check');
  await finish;
  return {due,previous};
}
async function recordCheck(result) {
  const db=await dbPromise, tx=db.transaction('state','readwrite'), finish=done(tx);
  tx.objectStore('state').put({...result,attemptedAt:Date.now()},'check');
  await finish;
}
async function fetchPublic(url,timeout=18000) {
  const response=await fetch(url,{credentials:'omit',cache:'no-cache',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(timeout)});
  if(!response.ok) throw Error('Upstream returned HTTP '+response.status);
  return response;
}
function emitStatus(state,metadata,checkedAt,reason) {
  self.postMessage({type:'status',state,revision:metadata.revision,checkedAt:checkedAt||null,reason:reason||null});
}
async function fetchRelease(revision,baseMetadata) {
  const [tree,statistics,card]=await Promise.all([
    fetchPublic(api+'/tree/'+revision+'?expand=true').then(r=>r.json()),
    fetchPublic(source+'/resolve/'+revision+'/statistics.json').then(r=>r.json()),
    fetchPublic(source+'/resolve/'+revision+'/README.md').then(r=>r.text())
  ]);
  if(!/^license:\s*cc-by-4\.0\s*$/im.test(card)) throw Error('Upstream license requires review');
  const file=tree.find(f=>f.path==='problems.json');
  const sha256=file?.lfs?.oid;
  if(!/^[a-f\d]{64}$/.test(sha256||'')) throw Error('Upstream release checksum is unavailable');
  if(sha256===baseMetadata.sha256) return null;
  const releaseDate=card.match(/Generated:\s*(\d{4}-\d{2}-\d{2})/i)?.[1]||statistics.status_updates?.checked_at;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(releaseDate||'')||!/^\d+\.\d+(?:\.\d+)?$/.test(statistics.version||''))
    throw Error('Upstream release metadata requires review');
  if(releaseDate<baseMetadata.releaseDate) throw Error('Earlier upstream release kept out of the current map');
  const buffer=await (await fetchPublic(source+'/resolve/'+revision+'/problems.json',180000)).arrayBuffer();
  if(file.size!==buffer.byteLength) throw Error('Incomplete release download');
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer)),b=>b.toString(16).padStart(2,'0')).join('');
  if(hash!==sha256) throw Error('Release checksum mismatch');
  const raw=JSON.parse(new TextDecoder().decode(buffer));
  if(statistics.total_records_including_archived!==raw.length) throw Error('Release record count mismatch');
  const metadata=metadataFor({revision,sha256,releaseDate,version:statistics.version});
  const normalized=normalizeCatalog(raw,metadata);
  const n=normalized.catalog.problems.length;
  if(n!==statistics.total_problems || raw.length-n!==statistics.archived_records) throw Error('Published or archived count mismatch');
  return normalized;
}
async function storeRelease(release,changes,previousRevision,checkedAt) {
  const db=await dbPromise, tx=db.transaction(['state','catalogs','shards'],'readwrite'), finish=done(tx);
  const state=tx.objectStore('state'), catalogs=tx.objectStore('catalogs'), shards=tx.objectStore('shards');
  const revision=release.catalog.metadata.revision;
  // Keep the preceding release so other open tabs can finish reading its shards.
  const keys=await ready(catalogs.getAllKeys());
  for(const key of keys) if(key!==previousRevision && key!==revision) {
    catalogs.delete(key);
    shards.delete(IDBKeyRange.bound([key,0],[key,Number.MAX_SAFE_INTEGER]));
  }
  for(const [i,shard] of release.buckets.entries()) shards.put(shard,[revision,i]);
  catalogs.put({catalog:release.catalog,changes},revision);
  state.put(release.catalog.metadata,'active');
  state.put({attemptedAt:Date.now(),checkedAt},'check');
  await finish;
}
async function restoreSemanticSignatures(catalog) {
  // Older releases in IndexedDB predate signatures. Recover them from the
  // original immutable shards before the UI applies its landmark annotations.
  const groups = new Map();
  for (const record of catalog.problems) {
    if (record.semanticSignature) continue;
    if (!groups.has(record.bucket)) groups.set(record.bucket, []);
    groups.get(record.bucket).push(record);
  }
  await Promise.all([...groups].map(async ([bucket, records]) => {
    const details = await read('shards', [catalog.metadata.revision, bucket]).catch(() => null);
    for (const record of records) {
      const statement = details?.[record.id]?.statement;
      if (typeof statement === 'string' && statement) {
        record.semanticSignature = semanticSignature(record.title, record.field, record.topics, statement);
      }
    }
  }));
}

async function start(bundled) {
  let current=bundled,cached=null;
  try {
    const saved=await read('state','active');
    if(saved && saved.revision!==bundled.revision && saved.releaseDate>=bundled.releaseDate) {
      cached=await read('catalogs',saved.revision);
      if(cached) {
        current=cached.catalog.metadata;
        await restoreSemanticSignatures(cached.catalog);
        self.postMessage({type:'catalog',...cached,origin:'cache'});
      }
    }
    const {due,previous}=await reserveCheck();
    if(!due) {
      emitStatus(previous.failed?'offline':previous.checkedAt?'current':'cached',current,previous.checkedAt);
      return;
    }
    try {
      const info=await (await fetchPublic(api)).json(),revision=info.sha;
      if(!/^[a-f\d]{40}$/.test(revision||'')) throw Error('Upstream revision unavailable');
      const checkedAt=new Date().toISOString();
      if(revision!==current.revision) {
        const release=await fetchRelease(revision,current);
        if(release) {
          const base=cached?.catalog || await fetch(new URL('./catalog.json',import.meta.url)).then(r=>r.json());
          const changes=changesBetween(base,release.catalog);
          await storeRelease(release,changes,current.revision,checkedAt);
          self.postMessage({type:'catalog',catalog:release.catalog,changes,origin:'upstream'});
          emitStatus('updated',release.catalog.metadata,checkedAt);
          return;
        }
      }
      await recordCheck({checkedAt});
      emitStatus('current',current,checkedAt);
    } catch(error) {
      await recordCheck({checkedAt:previous.checkedAt||null,failed:true});
      emitStatus('offline',current,previous.checkedAt,error.message);
    }
  } catch(error) {
    emitStatus('offline',current,null,error.message);
  }
}
let started=false;
self.addEventListener('message',async ({data})=>{
  if(data?.type==='start' && !started && data.metadata?.revision) {
    started=true;await start(data.metadata);
  } else if(data?.type==='detail') {
    let detail=null;
    try {
      const shard=await read('shards',[data.revision,data.bucket]);
      if(shard && Object.hasOwn(shard,data.id)) detail=shard[data.id];
    } catch {}
    self.postMessage({type:'detail',detail,requestId:data.requestId});
  }
});
