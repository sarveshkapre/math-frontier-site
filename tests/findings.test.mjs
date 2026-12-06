import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {categoryLabels,findingsMarkup,indexFindings,applyFindingStatus} from '../dist/findings.js';

const read=name=>JSON.parse(readFileSync(new URL('../dist/data/'+name+'.json',import.meta.url)));
const edition=read('findings');
const available=new Set(read('semantic').ids);

test('every published milestone has distinct identity, atlas endpoints, a sourced date and public references',()=>{
  const seen=new Set();
  for(const e of edition.events){
    assert.ok(e.id && !seen.has(e.id),e.id); seen.add(e.id);
    assert.ok(e.title && e.summary && e.dateLabel && Object.hasOwn(categoryLabels,e.category),e.id);
    assert.ok(e.date || Number.isInteger(e.year),e.id);
    if(e.date) {
      assert.equal(new Date(e.date+'T00:00:00Z').toISOString().slice(0,10),e.date);
      assert.ok(e.date<=edition.through);
      if(e.year) assert.equal(Number(e.date.slice(0,4)),e.year);
    }
    assert.ok(e.sources.length>0 && e.records.length>0,e.id);
    for(const s of e.sources) assert.ok(s.title && new URL(s.url).protocol==='https:',e.id);
    for(const r of [...e.records,...(e.next||[])]) assert.ok(available.has(r.id),e.id+' '+r.id);
  }
});

test('each atlas alias keeps its evidence and the drawer links directly to the proof',()=>{
  const event={title:'One result',year:2026,category:'resolution',summary:'Proof summary',
    records:[{id:'a'},{id:'b'}],sources:[{title:'Proof',url:'https://example.org/proof'}]};
  const byRecord=indexFindings([event]);
  for(const id of ['a','b']){
    const markup=findingsMarkup(byRecord.get(id),new Map(),{h:String,sourceLink:(url,label)=>'<a href="'+url+'">'+label+'</a>'});
    assert.match(markup,/What’s known/);
    assert.ok(markup.includes(event.sources[0].url));
    assert.ok(!markup.includes('#growth'));
  }
});

test('reviewed status reaches countable records and preserves later conflicting terminal decisions',()=>{
  const finding=[{record:{status:'Proved'}}];
  const p={status:'Open'};
  applyFindingStatus(p,finding,false,'Open');
  assert.equal(p.status,'Open');
  applyFindingStatus(p,finding,true,'Open');
  assert.equal(p.status,'Solved');
  p.status='Disproved';
  applyFindingStatus(p,finding,true,'Disproved');
  assert.equal(p.status,'Disproved');
});
