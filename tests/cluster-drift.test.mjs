import test from 'node:test';
import assert from 'node:assert/strict';
import {AtlasGlide, AtlasGraph} from '../dist/graph.js';

function travelFor(width,seconds,hz){
 const glide=new AtlasGlide();
 for(let i=0;i<seconds*hz;i++)glide.step(1/hz,width);
 return glide.travel;
}

for(const width of [390,1280]){
 test('idle travel moves one way, reaches a bounded resting point and is frame-rate independent at '+width+'px',()=>{
  const glide=new AtlasGlide();
  const early=travelFor(width,2,60);
  assert.ok(early>2 && early<7);
  assert.ok(Math.abs(early-travelFor(width,2,120))<1e-9);
  assert.ok(Math.abs(early-travelFor(width,2,30))<1e-9);
  for(let i=0;i<180*60;i++){
   const before=glide.travel;
   glide.step(1/60,width);
   assert.ok(glide.travel>=before && glide.travel<=glide.limit(width));
  }
  assert.ok(glide.finished(width));
  const final=glide.travel;
  glide.step(60,width);assert.equal(glide.travel,final);
  glide.reset();assert.equal(glide.travel,0);
 });
}

test('all nodes share the camera glide, pause in place, and retain the exact pointer-to-world mapping',()=>{
 const originals=[globalThis.requestAnimationFrame,globalThis.cancelAnimationFrame,globalThis.document];
 const frames=new Map();
 let next=0,permitted=true,now=performance.now();
 globalThis.requestAnimationFrame=cb=>{frames.set(++next,cb);return next};
 globalThis.cancelAnimationFrame=id=>frames.delete(id);
 globalThis.document={hidden:false};
 try{
  const g=Object.assign(Object.create(AtlasGraph.prototype),{w:1200,h:700,base:1.13,z:1.2,ax:.94,ay:1.1,cx:4,cy:-8,
   focusOffset:0,pointers:new Map(),ev:{allowDrift:()=>permitted},glide:new AtlasGlide(),draw(){},motionPreference:{matches:false}});
  const a=[-50,10],b=[80,92],start=g.project(...a),peer=g.project(...b);
  const tick=()=>{const callbacks=[...frames.values()];frames.clear();now+=1000/60;callbacks.forEach(cb=>cb(now))};
  g.setDrifting(true);
  for(let i=0;i<120;i++)tick();
  const point=g.project(...a),other=g.project(...b);
  assert.ok(point[0]<start[0]-2 && point[1]>start[1]);
  assert.ok(Math.abs((point[0]-start[0])-(other[0]-peer[0]))<1e-9);
  assert.ok(Math.abs((point[1]-start[1])-(other[1]-peer[1]))<1e-9);
  const world=g.world(...point);assert.ok(Math.hypot(world[0]-a[0],world[1]-a[1])<1e-9);
  permitted=false;tick();
  assert.equal(frames.size,0);assert.deepEqual(g.project(...a),point);
  permitted=true;g.setDrifting(true);tick();assert.ok(g.project(...a)[0]<point[0]);
  g.setDrifting(false);const frozen=g.camera();
  g.motionPreference.matches=true;g.setDrifting(true);tick();assert.deepEqual(g.camera(),frozen);
  assert.equal(frames.size,0);
 }finally{
  for(const [i,key] of ['requestAnimationFrame','cancelAnimationFrame','document'].entries()){
   if(originals[i]===undefined)delete globalThis[key];else globalThis[key]=originals[i];
  }
 }
});
