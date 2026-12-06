import assert from 'node:assert/strict';
import test from 'node:test';
import { AtlasGraph } from '../dist/graph.js';
import { rank, indexSearch } from '../dist/search.js';

function camera(){
  return Object.assign(Object.create(AtlasGraph.prototype),{
    w:1200,h:800,z:1,base:.9,ax:1,ay:1,cx:13,cy:-9,focusOffset:20,
    canvas:{getBoundingClientRect:()=>({left:14,top:17})},invalidate(){},
  });
}
function wheel(g,deltaY,options={}){
  let consumed=false;
  g.wheelZoom({clientX:300,clientY:500,deltaY,deltaMode:0,...options,preventDefault(){consumed=true}});
  assert.ok(consumed);assert.equal(g.motion,null);
}
test('fractional trackpad input interrupts a flight, tracks a moving anchor, and reverses immediately',()=>{
  const g=camera();g.motion={to:{z:11},anchor:[0,0,0,0]};
  try{
    for(const delta of [-.4,-.4,1.6,-.8]){
      const x=300+delta*13,y=500+delta*5;
      const before=g.world(x-14,y-17),zoom=g.z;
      wheel(g,delta,{clientX:x,clientY:y});
      assert.ok(delta<0?g.z>zoom:g.z<zoom);
      const after=g.world(x-14,y-17);
      assert.ok(before.every((n,i)=>Math.abs(after[i]-n)<1e-9));
    }
    assert.ok(Math.abs(g.z-1)<1e-12);
    wheel(g,-100*Math.log(1.25),{ctrlKey:true});
    assert.ok(Math.abs(g.z-1.25)<1e-12);
    wheel(g,-1,{deltaMode:1});const line=g.z;
    wheel(g,16);assert.ok(line>g.z&&Math.abs(g.z-1.25)<1e-12);
    for(let i=0;i<12;i++)wheel(g,-1,{deltaMode:2});
    assert.equal(g.z,32);
    for(let i=0;i<15;i++)wheel(g,1,{deltaMode:2});
    assert.equal(g.z,.48);
  }finally{clearTimeout(g.wheelTimer)}
});

test('labels share the map wheel handler, and replacing the graph releases that handler',()=>{
  const g=camera(),surface=new EventTarget();
  Object.assign(g,{inputListeners:new AbortController(),pointers:new Map(),observer:{disconnect(){}}});
  g.canvas=Object.assign(new EventTarget(),g.canvas,{parentElement:surface});
  g.bind();
  const send=()=>surface.dispatchEvent(Object.assign(new Event('wheel',{cancelable:true}),{clientX:40,clientY:50,deltaY:-2,deltaMode:0}));
  try{
    assert.equal(send(),false);const changed=g.z;assert.ok(changed>1);
    g.inputListeners.abort();assert.equal(send(),true);assert.equal(g.z,changed);
  }finally{clearTimeout(g.wheelTimer)}
});

test('search returns the same ordered results before, during, and after the idle index pass',()=>{
  const records=['Riemann hypothesis','Circle problem','Riemann surfaces'].map((title,i)=>({
    id:'A-'+i,title,topics:['Analysis'],status:'Open',field:'Analysis',statement:'',summary:''
  }));
  const expected=structuredClone(records);expected.forEach(indexSearch);
  indexSearch(records[1]);
  assert.deepEqual(rank(records,'riemann').map(p=>p.id),rank(expected,'riemann').map(p=>p.id));
});

test('zoom keeps a complete image visible while detail builds and drops stale work on a filter change',t=>{
  const g=camera(),drawn=[];
  let clock=0;
  t.mock.method(performance,'now',()=>++clock);
  Object.assign(g,{ctx:{fillRect(){},drawImage(image){assert.ok(image.complete);drawn.push(image.key)}},
    surface:{},pointers:new Map(),lens:'field',field:'',state:'',wheelBounds:{},
    canvas:{ownerDocument:{createElement:()=>({})}}});
  g.rasterScene=(image,key,s,tx,ty)=>{
    image.complete=false;image.key=key;
    return {image,key,s,tx,ty,w:g.w,h:g.h,steps:(function*(){
      yield;yield;yield;image.complete=true;
    })()};
  };
  const draw=scale=>g.drawScenery(scale,scale,600,416,scale);
  draw(g.base);draw(g.base*3);
  assert.ok(g.refining);assert.equal(g.scene,null);
  const pending=g.refining;
  g.field='Graph Theory';g.state='Open';drawn.length=0;draw(g.base*3);
  assert.notEqual(g.refining,pending);
  for(let i=0;i<6;i++)draw(g.base*3);
  assert.ok(g.scene.image.complete);assert.equal(g.refining,null);
  assert.ok(drawn.length>0&&drawn.every(key=>key==='field/Graph Theory/Open'));
});
