import assert from 'node:assert/strict';
import test from 'node:test';
import {applyLandmark,comparisonStatement,researchIndex,researchLeads} from '../dist/research.js';

const revision='edition-1';
const records=new Map([
  ['seed',{id:'seed',status:'Solved'}],
  ['documented',{id:'documented',status:'Partial'}],
  ['open',{id:'open',status:'Open'}],
  ['partial',{id:'partial',status:'Partial'}],
  ['closed',{id:'closed',status:'Disproved'}],
  ['unexplained',{id:'unexplained',status:'Open'}],
]);
const ids=[...records.keys()];
const model={
  schema:1, revision, ids, positions:ids.map(()=>[.1,.3]), concepts:['coloring','minor'],
  neighbors:[[[0,950,[0]],[1,840,[0]],[2,550,[0,1]],[3,650,[1]],[4,720,[1]],[2,520,[0]],[5,300,[50]]],[],[],[],[],[]]
};
const link={target:records.get('documented'),type:'Special case',detail:'A verified special case.',url:'https://example.org/proof'};

test('research leads keep cited relationships separate, explain and rank unresolved matches, and omit self and repeated records',()=>{
  const index=researchIndex(model,revision,records);
  assert.equal(index.coordinates.size,records.size);
  const leads=researchLeads(records.get('seed'),[link,{target:records.get('closed')}],index,records);
  assert.deepEqual(leads.documented,[link]);
  assert.deepEqual(leads.inferred.map(entry=>[entry.target.id,entry.shared]),[['partial',['minor']],['open',['coloring','minor']]]);
});

test('new resolutions change eligible targets and a catalog mismatch preserves sourced leads',()=>{
  const changed=new Map(records);
  changed.set('open',{id:'open',status:'Solved'});
  const seed=changed.get('seed');
  const index=researchIndex(model,revision,changed);
  assert.deepEqual(researchLeads(seed,[link],index,changed).inferred.map(entry=>entry.target.id),['partial']);
  for(const invalid of [null,{...model,revision:'older-edition'},{...model,ids:ids.map(()=>ids[0])}]){
    const index=researchIndex(invalid,revision,records);
    assert.equal(index,null);
    assert.deepEqual(researchLeads(seed,[link],index,records),{documented:[link],inferred:[]});
  }
});

test('the coordinate index admits exactly the renderer range including both bounds',()=>{
  const positions=[[-1,1],[1.01,0],[0,-2],[-.4,.5],[NaN,0],[null,0]];
  assert.deepEqual([...researchIndex({...model,positions},revision,records).coordinates.keys()],['seed','partial']);
});

test('a comparison opens the full statement and labels its fallback when a detail shard is unavailable',async()=>{
  const p={bucket:0,statement:'There exist…'},full='There exist infinitely many such integers.';
  assert.deepEqual(await comparisonStatement(p,async()=>({statement:full})),{label:'Full catalog statement',text:full,complete:true});
  assert.deepEqual(await comparisonStatement(p,async()=>{throw Error('offline')}),{label:'Indexed excerpt',text:p.statement,complete:false});
  assert.deepEqual(await comparisonStatement({landmark:{statement:full}},null),{label:'Landmark statement',text:full,complete:true});
});

test('a later revision keeps unchanged inputs and curated additions, excludes changed/unknown endpoints, and uses new statuses',()=>{
  const signatures=ids.map((_,i)=>String(i+10).padStart(8,'0'));
  const synthetic='landmark-example';
  const nextModel={...model,ids:[...ids,synthetic],positions:[...model.positions,[0,0]],neighbors:[...model.neighbors,[]],signatures:[...signatures,null]};
  const current=new Map(ids.map((id,i)=>[id,{...records.get(id),semanticSignature:signatures[i]}]));
  current.get('seed').status='Open';
  current.get('open').semanticSignature='bad0cafe';
  delete current.get('closed').semanticSignature;
  current.delete('unexplained');
  current.set(synthetic,{id:synthetic,landmark:{key:'example'},status:'Solved'});
  current.set('new',{id:'new',status:'Open'});
  const index=researchIndex(nextModel,'updated',current);
  assert.deepEqual([...index.rows.keys()],['seed','documented','partial',synthetic]);
  assert.deepEqual([...index.coordinates.keys()],[...index.rows.keys()]);
  const partial=current.get('partial'),seed=current.get('seed');
  assert.deepEqual(researchLeads(seed,[link],index,current).inferred.map(x=>x.target),[partial]);
  assert.deepEqual(researchLeads(current.get('open'),[],index,current).inferred,[]);
  partial.status='Solved';
  assert.deepEqual(researchLeads(seed,[link],index,current).inferred,[]);
  assert.equal(researchIndex({...nextModel,signatures:undefined},'updated',current),null);
});

test('reviewed landmark correction survives an unchanged status; a later upstream resolution takes precedence',()=>{
  const landmark={status:'Partial',title:'Example',topics:['coloring'],opportunity:{task:'search'}};
  const make=status=>({bucket:0,status,topics:[]});
  for(const sameEdition of [true,false]){
    const example=make('Open');applyLandmark(example,landmark,sameEdition,'Open');
    assert.equal(example.status,'Partial');assert.equal(example.newCatalogStatus,false);
  }
  const resolved=make('Solved');applyLandmark(resolved,landmark,false,'Open');
  assert.equal(resolved.status,'Solved');assert.equal(resolved.newCatalogStatus,true);
  assert.equal(resolved.landmark.opportunity,null);
});
