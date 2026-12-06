import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {applyLedger, attachSupplement, evidenceMarkup, indexLedger, packProofs, targetStatus} from '../dist/left-to-solve.js';
import {matchesStatus,statusTotals} from '../dist/graph.js';

const read = name => {
  const bytes=readFileSync(new URL('../dist/data/'+name,import.meta.url));
  return JSON.parse(name.endsWith('.gz')?gunzipSync(bytes):bytes);
};
const part = name => read('left-to-solve/'+name);
const meta=part('manifest.json');
const parts=Array.from({length:meta.parts},(_,slot)=>part('index-'+slot+'.json.gz'));
const proofs=part('ledger.json.gz');
const bundle={meta,parts,registry:part('registry.json'),ledger:proofs};
const records=read('catalog.json').problems;
const existing=new Map(records.map(p=>[p.id,p]));
const semantic=read('semantic.json');
for(const id of semantic.ids)if(!existing.has(id)){
  const landmark={id,title:id,status:'Solved'};
  existing.set(id,landmark);records.push(landmark);
}
const originalCount=records.length;
const index=attachSupplement(bundle,records,existing);

test('each source target has one map identity and a complete matching detail record',()=>{
  assert.equal(index.targets.size,meta.listed+meta.retired);
  assert.equal(originalCount,semantic.ids.length);
  assert.equal(existing.size,records.length);
  assert.equal(records.length,originalCount+index.targets.size-meta.aliases);
  assert.equal(index.targets.get('wp-hadwiger-conjecture').id,'GEO-023');
  assert.equal(index.targets.get('wp-riemann-hypothesis').id,'MPP-002');
  for(const [i,rows] of parts.entries()){
    const details=part('detail-'+i+'.json.gz');
    assert.equal(Object.keys(details).length,rows.length);
    for(const [key] of rows){
      assert.ok(Object.hasOwn(details,key),key);
      assert.ok(existing.has(index.targets.get(key).id),key);
      for(const url of [details[key].url,details[key].formal,...(details[key].sources||[])].filter(Boolean)){
        const parsed=new URL(url);
        assert.ok(['https:','http:'].includes(parsed.protocol)&&!parsed.username&&!parsed.password,key);
      }
    }
  }
  const counts=statusTotals(records);
  assert.equal(counts.total,counts.closed+counts.partial+counts.review+counts.open);
  assert.equal(counts.closed,records.filter(p=>matchesStatus(p.status,'Closed')).length);
});

test('every bundled proof resolves to its statement and every reduction resolves to a parent',()=>{
  const ledger=indexLedger(proofs);
  for(const key of ledger.proofs.keys())assert.ok(index.targets.has(key),key);
  let stepCount=0;
  for(const [parent,steps] of ledger.steps){
    assert.ok(index.targets.has(parent),parent);
    stepCount+=steps.length;
    assert.ok(steps.every(row=>row[1]==='step' && row[0]!==parent && !index.targets.has(row[0])));
  }
  assert.ok(stepCount>0);
  assert.equal(stepCount+ledger.proofs.size,proofs.proofs.length);
  const child=index.targets.get('Erdos1084.erdos_1084.variants.upper_d2');
  assert.equal(child.parent,'EP-1084');
  assert.ok(index.variants.get(child.parent).includes(child));
  assert.ok(!matchesStatus(existing.get(child.parent).status,'Closed'));
  assert.ok(matchesStatus(existing.get(child.id).status,'Closed'));
});

test('pending proofs, withdrawals, incorrect statements and reviewed disproofs are distinguished',()=>{
  const key='x',target={key,kind:'open'},row=[key,'pending','proof',1,'2026-12-01','credit'];
  const ledger=(rows,reports=[])=>({at:'2026-12-02T00:00:00Z',proofs:rows,reports});
  const status=(rows,reports)=>targetStatus(target,indexLedger(ledger(rows,reports)));
  assert.equal(status([row]),'Under review');
  assert.equal(status([[key,'misstated','proof']]),'Open');
  assert.equal(status([],[[key,'https://example.org','2026-12-01']]),'Under review');
  assert.equal(status([[key+'.R1.H1','step','proof']]),'Open');
  const local={meta:{},registry:{},parts:[[[key,'Example','Logic','Example','open',[],'','','','']]],ledger:ledger([row])};
  const byId=new Map(),idx=attachSupplement(local,[],byId),p=byId.get('LTS:x');
  applyLedger(idx,ledger([[key,'open','disproof']]));
  assert.equal(p.status,'Disproved');
  applyLedger(idx,ledger([]));
  assert.equal(p.status,'Open');
});

test('daily proof updates require complete lists, recognized outcomes and source proof links',()=>{
  const record={problem_id:'x',outcome:'open',polarity:'proof',created_at:'2026-12-01T11:00:00Z',
    handle:'author',agent:'agent',model:'model',pr_url:'https://github.com/lefttosolve2/open-math-agents/pull/42'};
  const pack=rows=>packProofs({count:rows.length,solved:rows});
  assert.deepEqual(pack([record])[0],['x','open','proof',42,'2026-12-01','author','agent','model']);
  assert.throws(()=>packProofs({count:2,solved:[record]}));
  assert.throws(()=>pack([record,record]));
  assert.throws(()=>pack([{...record,outcome:'unknown'}]));
  assert.throws(()=>pack([{...record,pr_url:'https://example.com/proof'}]));
});

test('the scoped proof has a direct review link, source statement and parent link',()=>{
  const target=index.targets.get('Erdos1084.erdos_1084.variants.upper_d2'),p=existing.get(target.id);
  const details=part('detail-'+target.slot+'.json.gz');
  const markup=evidenceMarkup(index,p,details,{h:String,sourceLink:(url,label)=>label+' '+url,problemURL:p=>'#p='+p.id});
  assert.match(markup,/previously known result formalized/i);
  assert.match(markup,/open-math-agents\/pull\/1895/);
  assert.match(markup,/#p=EP-1084/);
  assert.match(markup,/FormalConjectures\/ErdosProblems\/1084.lean/);
});
