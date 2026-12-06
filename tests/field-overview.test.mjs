import assert from 'node:assert/strict';
import test from 'node:test';
import { AtlasGraph, indexPoints, statusTotals, statusBreakdown } from '../dist/graph.js';

test('status summaries partition the records and keep partial and under review visible', () => {
  const records=['Open','Partial','Solved','Disproved','Under review','Unknown'].map(status=>({status}));
  const totals=statusTotals(records);
  assert.deepEqual(totals,{total:6,open:1,partial:1,closed:2,review:1,other:1});
  assert.equal(statusBreakdown(totals).reduce((n,[,count])=>n+count,0),totals.total);
  assert.deepEqual(statusBreakdown(statusTotals([])),[['Open',0],['Partial progress',0],['Closed',0]]);
});

test('point picking matches screen distances while moving, filtering and zooming on either viewport', () => {
  const items=Array.from({length:150},(_,i)=>({gx:(i*351%173)-90,gy:(i*17%97)-48,
    field:i%2?'Geometry':'Graph Theory',status:i%3?'Open':'Solved'}));
  const graph=Object.assign(Object.create(AtlasGraph.prototype),{pointIndex:indexPoints(items),
    w:850,h:650,base:.91,focusOffset:0});
  for(const narrow of [false,true])for(const z of [.48,1.45,6,32])for(const field of ['','Geometry']){
    Object.assign(graph,{narrow,z,field,state:field?'Open':'',ax:narrow?.58:1,ay:narrow?1.28:1,cx:21,cy:-16});
    for(const p of items.filter((_,i)=>i%6===0)){
      const [px,py]=graph.project(p.gx,p.gy),x=px+1.1,y=py-2.3;
      const candidates=items.filter(item=>graph.passes(item)).map(item=>{
        const [a,b]=graph.project(item.gx,item.gy);return [Math.hypot(a-x,b-y),item];
      }).sort((a,b)=>a[0]-b[0]);
      const [distance,expected]=candidates[0];
      assert.equal(graph.pick(x,y),distance<(narrow?15:10)?expected:null);
    }
  }
});

test('each clickable count selects exactly the summarized records for its field and the whole atlas', () => {
  const records=['Graph Theory','Geometry'].flatMap(field=>
    ['Open','Partial','Solved','Disproved','Under review','Unknown','Open'].map(status=>({field,status})));
  const graph=Object.create(AtlasGraph.prototype);
  for(const field of ['','Graph Theory','Geometry']){
    const group=records.filter(p=>!field||p.field===field);
    graph.field=field;
    for(const [label,count] of statusBreakdown(statusTotals(group))){
      graph.state=label==='Partial progress'?'Partial':label;
      const shown=records.filter(p=>graph.passes(p));
      assert.equal(shown.length,count);
      if(label==='Closed')assert.deepEqual([...new Set(shown.map(p=>p.status))],['Solved','Disproved']);
      if(field)assert.ok(shown.every(p=>p.field===field));
    }
    for(const state of ['Solved','Disproved','']){
      graph.state=state;
      assert.deepEqual(records.filter(p=>graph.passes(p)),group.filter(p=>!state||p.status===state));
    }
  }
});

test('fitting a selection keeps its points in reach below the controls on desktop and phone', () => {
  const records=[{gx:-131,gy:-92},{gx:111,gy:84},{gx:34,gy:9}];
  for(const [w,h] of [[1050,720],[390,844]]){
    const narrow=w<650;
    const graph=Object.assign(Object.create(AtlasGraph.prototype),{w,h,narrow,base:1,ax:narrow?.58:1,ay:narrow?1.28:1,
      cx:400,cy:-300,z:9,focusOffset:190,motionPreference:{matches:true},invalidate(){}});
    graph.frameProblems(records);
    for(const p of records){
      const [x,y]=graph.project(p.gx,p.gy);
      assert.ok(x>=Math.min(48,w*.08)-1 && x<=w-Math.min(48,w*.08)+1);
      assert.ok(y>=Math.min(150,h*.25)-1 && y<=h-Math.min(70,h*.14)+1);
    }
    graph.frameProblems([records[0]]);
    assert.ok(Number.isFinite(graph.z)&&graph.z<=4.5);
  }
});
