#!/usr/bin/env node
// Run node scripts/import-catalog.mjs [--input problems.json]. New releases
// accept --commit, --sha256, --version and --date (the release's UTC date).
import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {parseArgs} from 'node:util';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {normalizeCatalog,metadataFor,source} from '../dist/data/normalize.mjs';
const {values:o}=parseArgs({options:{
  input:{type:'string'}, out:{type:'string',default:fileURLToPath(new URL('../dist/data/',import.meta.url))},
  commit:{type:'string',default:'d371ee917ac9647fbb06cd6fc529deec6f3dda82'},
  sha256:{type:'string',default:'7fcc68b82cb84e39561511a839a7de9893a6c1267cef35602151a73d3bb1e6c9'},
  version:{type:'string',default:'1.8.0'},date:{type:'string',default:'2026-10-16'}
}});
if(!/^[a-f\d]{40}$/.test(o.commit)||!/^[a-f\d]{64}$/.test(o.sha256)) throw Error('Invalid release revision or checksum');
async function download(url) {
  const response=await fetch(url);
  if(!response.ok) throw Error('Upstream download failed: '+response.status);
  return Buffer.from(await response.arrayBuffer());
}
const bytes=o.input?await readFile(o.input):await download(source+'/resolve/'+o.commit+'/problems.json');
if(createHash('sha256').update(bytes).digest('hex')!==o.sha256) throw Error('Upstream checksum mismatch');
const {catalog,buckets}=normalizeCatalog(JSON.parse(bytes),metadataFor({revision:o.commit,version:o.version,releaseDate:o.date,sha256:o.sha256}));
await mkdir(path.join(o.out,'details'),{recursive:true});
async function write(name,value) {
  const target=path.join(o.out,name),tmp=target+'.'+randomUUID()+'.tmp';
  await writeFile(tmp,JSON.stringify(value));await rename(tmp,target);
}
for(const [i,bucket] of buckets.entries()) await write('details/'+i+'.json',bucket);
await write('catalog.json',catalog);
console.log(JSON.stringify(catalog.metadata));
