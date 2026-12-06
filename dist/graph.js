export function indexConnections(records,safeURL){
 const keys=new Set(records.map(record=>record.key));
 const index=new Map();
 for(const record of records){
  for(const link of record.links||[]){
   if(!keys.has(link.key)||link.key===record.key||!link.detail||!link.type||!safeURL(link.url))continue;
   for(const [from,to] of [[record.key,link.key],[link.key,record.key]]){
    if(!index.has(from))index.set(from,new Map());
    const neighbors=index.get(from);
    if(!neighbors.has(to))neighbors.set(to,{link,sources:new Map()});
    const pair=neighbors.get(to);
    if(from===record.key)pair.link=link;
    for(const source of [{url:link.url,title:link.sourceTitle},...(link.references||[])]){
     if(safeURL(source.url))pair.sources.set(source.url,source.title||new URL(source.url).hostname);
    }
   }
  }
 }
 return index;
}

export function problemKey(problem){
 return problem.landmark?.key||problem.id;
}

export function indexAtlasConnections(problems,pairs,safeURL){
 const records=new Map();
 for(const p of problems){
  const key=problemKey(p);
  records.set(p.id,{key,links:[...(p.landmark?.links||[])]});
 }
 for(const pair of pairs){
  const from=records.get(pair.a),to=records.get(pair.b);
  if(!from||!to)continue;
  const sources=(pair.sources||[]).filter(source=>safeURL(source.url));
  if(!sources.length)continue;
  const [first,...references]=sources;
  from.links.push({key:to.key,type:pair.type,detail:pair.detail,url:first.url,sourceTitle:first.title,references});
 }
 return indexConnections([...records.values()],safeURL);
}

const fields={
 'Group Theory':[-379,-5,-1,.03,1.05,'#ec6bac',-22,-61],
 'Topology':[-76,-193,.23,-1,.85,'#46b6ef',15,-46],
 'Geometry':[369,64,1,.2,1.03,'#8cde66',31,-56],
 'Number Theory':[228,-138,.88,-.4,.99,'#f1c855',34,-47],
 'Analysis':[28,130,.28,.95,.87,'#a699ef',16,50],
 'Graph Theory':[-182,10,-.66,-.46,.95,'#45d4de',-45,-52],
 'Algebraic Geometry':[272,0,.91,-.25,.71,'#c7d86a',4,-36],
 'Combinatorics':[-67,44,-.85,.38,.87,'#ff9769',-19,48],
 'Algebra':[-300,-61,-.75,-.45,.73,'#cf84da',-45,-46],
 'Dynamical Systems':[110,143,.65,.7,.72,'#828ee8',21,49],
 'Probability':[213,151,.8,.56,.66,'#6caddf',26,39],
 'Computer Science':[-225,140,-.8,.6,.75,'#e48b95',-10,42],
 'Partial Differential Equations':[72,212,.25,.9,.6,'#9480cd',24,32],
 'Logic':[-181,197,-.35,.9,.62,'#cf83b3',-12,39],
 'Mathematical Physics':[398,136,.9,.25,.59,'#5ec4a7',4,38],
 'Set Theory':[-150,-197,-.55,-.75,.58,'#68a0cc',-24,-33],
 'Miscellaneous':[38,-205,-.1,-1,.56,'#9eaeb2',33,-34]
};
export const colors=Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,v[5]]));
export const statusColors={Open:'#edb55d',Partial:'#85ade4',Solved:'#70caa4',Resolved:'#82bbaa',Disproved:'#ee8293','Under review':'#bb9ee6'};
export function matchesStatus(actual, filter) {
 if (!filter) return true;
 if (filter==='Closed') return actual==='Solved'||actual==='Disproved'||actual==='Resolved';
 if (filter==='Unclassified') return !Object.hasOwn(statusColors,actual);
 return actual===filter;
}

export function statusTotals(records) {
  const totals = { total: 0, open: 0, partial: 0, closed: 0, review: 0, other: 0 };
  for (const record of records) {
    totals.total++;
    switch (record.status) {
      case 'Open': totals.open++; break;
      case 'Partial': totals.partial++; break;
      case 'Resolved':
      case 'Solved':
      case 'Disproved': totals.closed++; break;
      case 'Under review': totals.review++; break;
      default: totals.other++;
    }
  }
  return totals;
}

export function statusBreakdown(totals) {
  const rows = [['Open', totals.open], ['Partial progress', totals.partial], ['Closed', totals.closed]];
  if (totals.review) rows.push(['Under review', totals.review]);
  if (totals.other) rows.push(['Unclassified', totals.other]);
  return rows;
}

export const ageColors=['#e8b76d','#ac9cdb','#799edd','#70cdb2','#697681'];
export function era(p){return !p.year?4:p.year<1900?0:p.year<1950?1:p.year<2000?2:3}
export function hash(s){let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return h>>>0}
function rng(seed){let x=seed||1;return ()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return (x>>>0)/4294967296}}
function normal(r){return (r()+r()+r()+r()-2)*1.73}
function bez(p,t){const s=1-t;return [s*s*s*p[0]+3*s*s*t*p[2]+3*s*t*t*p[4]+t*t*t*p[6],s*s*s*p[1]+3*s*s*t*p[3]+3*s*t*t*p[5]+t*t*t*p[7]]}
function placeOnBranch(p,g,random){
 // Unindexed records retain the original topic or collection placement.
 const explicit=p.topics?.find(t=>t.trim().toLowerCase()!==p.field.toLowerCase());
 const label=explicit||p.collection||p.field,tag=label.toLowerCase();
 const basis=explicit?'topic':p.collection?'collection':'field',branchKey=basis+'/'+tag;
 if(!g.sub.has(branchKey)){
  const r=rng(hash(g.name+'/'+tag)),heading=Math.atan2(g.dy,g.dx);
  const theta=heading+(r()-.5)*3.7,length=(55+138*Math.pow(r(),.57))*g.size;
  const curl=(r()-.5)*1.9,rootTurn=heading+curl*.55;
  const sx=g.x+normal(r)*8,sy=g.y+normal(r)*6;
  const ex=g.x+Math.cos(theta)*length,ey=g.y+Math.sin(theta)*length*.75;
  const path=[sx,sy,sx+Math.cos(rootTurn)*length*.52,sy+Math.sin(rootTurn)*length*.43,
   ex-Math.cos(theta+curl)*length*.40,ey-Math.sin(theta+curl)*length*.28,ex,ey];
  g.sub.set(branchKey,{path,tag,label,basis,examples:[],phase:r()*Math.PI*2,count:0});
 }
 const branch=g.sub.get(branchKey);
 if(branch.examples.length<4)branch.examples.push(p);
 const t=Math.pow(random(),.75),[x,y]=bez(branch.path,t);
 const ripple=Math.sin(t*6+branch.phase),width=(2.8+14*t*t+4.8*ripple*ripple)*g.size;
 p.gx=x+normal(random)*width+normal(random)*3;p.gy=y+normal(random)*width*.74;
 branch.count++;
}
function makeGroups(problems,semanticPositions){
 const grouped=new Map();
 for(const p of problems){
  if(!grouped.has(p.field)){
   const [x,y,dx,dy,size,color,lx,ly]=fields[p.field]||fields.Miscellaneous;
   grouped.set(p.field,{name:p.field,x,y,dx,dy,size,color,lx,ly,sub:new Map(),nodes:[],byStatus:new Set()});
  }
  const g=grouped.get(p.field);
  const point=semanticPositions?.get(p.id),r=rng(hash(p.id));
  if(Array.isArray(point)&&point.length===2&&point.every(v=>Number.isFinite(v)&&Math.abs(v)<=1)){
   // A field's fixed anchor and uniform scale preserve the local projection's geometry.
   const scale=124*g.size;
   p.gx=g.x+point[0]*scale;
   p.gy=g.y+point[1]*scale;
  }else placeOnBranch(p,g,r);
  p.r=p.landmark?2.25:(r()<.029?1.18+r()*1.15:.31+r()*.73);
  p.level=r();g.nodes.push(p);g.byStatus.add(p.status);
 }
 return [...grouped.values()].sort((a,b)=>b.nodes.length-a.nodes.length);
}
function getBridges(groups){
 // Connect fields only through a topic explicitly shared by records on both sides.
 const tags=new Map(),edges=[];
 const generic=new Set(['other','research programme','unknown','open problem',...Object.keys(fields).map(name=>name.toLowerCase())]);
 for(const g of groups)for(const p of g.nodes)for(const tag of new Set(p.topics||[])){
  const k=tag.toLowerCase();if(k.length<3||generic.has(k))continue;
  if(!tags.has(k))tags.set(k,new Map());const m=tags.get(k);if(!m.has(g))m.set(g,[]);
  const samples=m.get(g);if(samples.length<32)samples.push(p)
 }
 for(const [tag,map] of tags){
  if(map.size<2||map.size>10)continue;const arr=[...map];
  for(let i=0;i<arr.length;i++)for(let j=i+1;j<arr.length;j++){
   const [a,as]=arr[i],[b,bs]=arr[j],r=rng(hash(tag+a.name+b.name));
   const combinations=new Set(),count=Math.min(24,as.length*bs.length);
   const bundle=rng(hash([a.name,b.name].sort().join('/')));const bend=(bundle()>.5?1:-1)*(38+bundle()*92);
   for(let k=0;k<count*3&&combinations.size<count;k++){
    const ai=Math.floor(r()*as.length),bi=Math.floor(r()*bs.length),key=ai*32+bi;
    if(combinations.has(key))continue;combinations.add(key);
    edges.push({a,b,ap:as[ai],bp:bs[bi],tag,order:r(),curve:bend+(r()-.5)*15})
   }
  }
 }
 return edges.sort((a,b)=>a.order-b.order).slice(0,2400)
}
const visibleLabels=new Set(['Group Theory','Topology','Geometry','Number Theory','Graph Theory','Analysis','Combinatorics','Computer Science']);
const sky='#05080c';
const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
const mix=(a,b,t)=>a+(b-a)*t;

function buildScenery(groups,bridges){
 for(const g of groups){
  const count=g.nodes.length;
  g.lightRadius=clamp(49+Math.sqrt(count)*1.9,60,152)*g.size;
  g.strands=[];
  for(const branch of g.sub.values()){
   const tag=branch.tag;
   if(branch.count<3)continue;
   const r=rng(hash(g.name+'/'+tag+'/strand'));
   const edge={id:JSON.stringify(['branch',g.name,branch.basis,tag]),kind:'branch',basis:branch.basis,
    topic:branch.label,fields:[g.name],problems:branch.examples,count:branch.count,paths:[]};
   // These ribbons trace membership in a branch. Cross-field curves below represent shared tags.
   for(let i=0;i<Math.min(3,1+Math.floor(Math.log10(branch.count)));i++){
    const off=(r()-.5)*10,k=branch.path;
    const points=[k[0]+off,k[1]+off,k[2]-off,k[3]+off*1.8,k[4]+off*1.7,k[5]-off,k[6]+off,k[7]+off*.65];
    edge.paths.push(points);g.strands.push({points,edge,alpha:.045+Math.log1p(branch.count)*.009});
   }
  }
 }
 for(const e of bridges){
  const {a,b,ap,bp,curve}=e,dx=b.x-a.x,dy=b.y-a.y,len=Math.max(1,Math.hypot(dx,dy));
  const mx=(a.x+b.x)*.5-dy/len*curve+(ap.gx-a.x+bp.gx-b.x)*.047;
  const my=(a.y+b.y)*.5+dx/len*curve+(ap.gy-a.y+bp.gy-b.y)*.047;
  const pts=[ap.gx,ap.gy,a.x+dx*.12,a.y+dy*.12,mx-dx*.16,my-dy*.16,mx,my,
   mx+dx*.16,my+dy*.16,b.x-dx*.12,b.y-dy*.12,bp.gx,bp.gy];
  e.path=pts;
  e.edge={id:JSON.stringify(['shared-topic',ap.id,bp.id,e.tag]),kind:'shared-topic',topic:e.tag,
   fields:[a.name,b.name],problems:[ap,bp],count:2,paths:[pts]};
  const xs=[pts[0],pts[2],pts[4],pts[6],pts[8],pts[10],pts[12]],ys=[pts[1],pts[3],pts[5],pts[7],pts[9],pts[11],pts[13]];
  e.bounds=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
 }
}

// Index small Bézier pieces in world coordinates once. The control-point hull encloses
// the entire curve, so panning, anisotropic mobile scale and zoom cannot hide candidates.
const edgeCellSize=24;
const edgeCellKey=(col,row)=>col+row*65536;
function makeEdgeIndex(groups,bridges){
 const cells=new Map();
 function add(edge,k,depth=0){
  const left=Math.min(k[0],k[2],k[4],k[6]),right=Math.max(k[0],k[2],k[4],k[6]);
  const top=Math.min(k[1],k[3],k[5],k[7]),bottom=Math.max(k[1],k[3],k[5],k[7]);
  if(depth<8&&Math.max(right-left,bottom-top)>36){
   const ax=(k[0]+k[2])/2,ay=(k[1]+k[3])/2,bx=(k[2]+k[4])/2,by=(k[3]+k[5])/2;
   const cx=(k[4]+k[6])/2,cy=(k[5]+k[7])/2,dx=(ax+bx)/2,dy=(ay+by)/2,ex=(bx+cx)/2,ey=(by+cy)/2;
   const mx=(dx+ex)/2,my=(dy+ey)/2;
   add(edge,[k[0],k[1],ax,ay,dx,dy,mx,my],depth+1);
   add(edge,[mx,my,ex,ey,cx,cy,k[6],k[7]],depth+1);
   return;
  }
  const piece={edge,k,left,right,top,bottom,seen:0};
  for(let row=Math.floor(top/edgeCellSize);row<=Math.floor(bottom/edgeCellSize);row++){
   for(let col=Math.floor(left/edgeCellSize);col<=Math.floor(right/edgeCellSize);col++){
    const key=edgeCellKey(col,row);
    let list=cells.get(key);if(!list){list=[];cells.set(key,list)}
    list.push(piece);
   }
  }
 }
 for(const g of groups)for(const strand of g.strands)add(strand.edge,strand.points);
 for(const b of bridges){add(b.edge,b.path.slice(0,8));add(b.edge,b.path.slice(6))}
 return cells;
}
// Per-axis interpolation error of a cubic is bounded by 3/4 of its largest
// second control-point difference / n². Subdivide to subpixel screen accuracy.
function curveDistance(k,wx,wy,sx,sy){
 const ddx=Math.max(Math.abs(k[0]-2*k[2]+k[4]),Math.abs(k[2]-2*k[4]+k[6]))*sx;
 const ddy=Math.max(Math.abs(k[1]-2*k[3]+k[5]),Math.abs(k[3]-2*k[5]+k[7]))*sy;
 const steps=Math.max(1,Math.ceil(Math.sqrt(3*Math.hypot(ddx,ddy))));
 let x0=(k[0]-wx)*sx,y0=(k[1]-wy)*sy,best=Infinity;
 for(let i=1;i<=steps;i++){
  const t=i/steps,u=1-t,u2=u*u,t2=t*t;
  const x=(u2*u*k[0]+3*u2*t*k[2]+3*u*t2*k[4]+t2*t*k[6]-wx)*sx;
  const y=(u2*u*k[1]+3*u2*t*k[3]+3*u*t2*k[5]+t2*t*k[7]-wy)*sy;
  const dx=x-x0,dy=y-y0,projection=clamp(-(x0*dx+y0*dy)/(dx*dx+dy*dy||1),0,1);
  const ix=x0+projection*dx,iy=y0+projection*dy;best=Math.min(best,ix*ix+iy*iy);
  x0=x;y0=y;
 }
 return best;
}
function newSurface(canvas){
 if(typeof OffscreenCanvas==='function')return new OffscreenCanvas(1,1);
 return canvas.ownerDocument?.createElement('canvas')||null;
}

// Problem positions never change with the camera. Index them once in map units.
const pointCellSize=16;
const pointCell=(x,y)=>x+y*65536;
export function indexPoints(items){
 const cells=new Map();
 for(const p of items){
  const key=pointCell(Math.floor(p.gx/pointCellSize),Math.floor(p.gy/pointCellSize));
  if(!cells.has(key))cells.set(key,[]);
  cells.get(key).push(p);
 }
 return cells;
}

// Measure idle travel in screen pixels. Real input always starts from the visible camera.
export class AtlasGlide {
 constructor(){this.reset()}
 reset(){this.travel=0;this.pause()}
 pause(){this.runningTime=0}
 limit(width){return Math.min(40,width*.043)}
 finished(width){return this.limit(width)-this.travel<.08}
 step(seconds,width){
  const limit=this.limit(width),remaining=limit-this.travel;
  if(!limit||this.finished(width)||seconds<=0)return 0;
  // Integrate the short acceleration ramp so frame rate doesn't affect the path.
  const ramp=.4,start=this.runningTime,end=start+seconds;
  const effective=seconds+ramp*(Math.exp(-end/ramp)-Math.exp(-start/ramp));
  this.runningTime=end;
  const speed=Math.min(3.5,limit*.16);
  const distance=remaining*-Math.expm1(-speed*effective/limit);
  this.travel+=distance;
  return distance;
 }
}

export class AtlasGraph{
 constructor(canvas,labelBox,items,events,semanticPositions){
  this.canvas=canvas;this.labels=labelBox;this.items=items;this.ev=events;
  this.ctx=canvas.getContext('2d',{alpha:false});
  this.groups=makeGroups(items,semanticPositions);this.bridges=getBridges(this.groups);buildScenery(this.groups,this.bridges);
  this.edgeCells=makeEdgeIndex(this.groups,this.bridges);this.edgeQuery=0;this.documented=[];this.hoveredEdge=null;this.pinnedEdge=null;
  this.z=1;this.cx=0;this.cy=0;this.lens='field';this.field='';this.state='';this.focusOffset=0;
  this.pointers=new Map();this.selected=null;this.selectionReturn=null;this.hover=null;this.raf=0;this.drag=false;this.motion=null;
  this.motionPreference=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  this.mapLabels=new Map();this.pointLabels=[];this.pointIndex=indexPoints(items);
  this.labelCandidates=items.filter(p=>p.landmark||p.level>.90)
   .sort((a,b)=>Number(!!b.landmark)-Number(!!a.landmark)||b.level-a.level);
  this.span=items.reduce((span,p)=>[Math.max(span[0],Math.abs(p.gx)),Math.max(span[1],Math.abs(p.gy))],[1,1]);
  this.surface=newSurface(canvas);this.viewKey='';this.lastPercent=null;
  this.glide=new AtlasGlide();this.driftFrame=0;
  this.inputListeners=new AbortController();this.wheelBounds=null;
  for(const g of this.groups){
   const node=document.createElement('button');node.className='field-label';node.textContent=g.name;
   node.style.setProperty('--color',g.color);
   const preview=()=>{
    this.ev.hoverField?.(g,node);
   };
   node.addEventListener('pointerenter',e=>{if(e.pointerType!=='touch')preview()});
   node.addEventListener('pointerleave',()=>this.ev.hoverField?.(null));
   node.addEventListener('focus',preview);
   node.addEventListener('blur',()=>this.ev.hoverField?.(null));
   node.addEventListener('click',()=>this.ev.field(g.name));this.labels.append(node);this.mapLabels.set(g,node);
  }
  this.bind();this.observer=new ResizeObserver(()=>this.resize());this.observer.observe(canvas);this.resize();
 }
 destroy(){
  this.setDrifting(false);this.observer.disconnect();this.inputListeners.abort();clearTimeout(this.wheelTimer);cancelAnimationFrame(this.raf);this.motion=null;
  for(const image of [this.surface,this.scene?.image,this.refining?.image,this.spare])if(image){image.width=1;image.height=1}
 }
 setDrifting(run){
  if(!run){
   cancelAnimationFrame(this.driftFrame);this.driftFrame=0;this.glide?.pause();return;
  }
  if(this.driftFrame||!this.glide||!this.w||this.glide.finished(this.w))return;
  const permitted=()=>!document.hidden&&!this.motion&&!this.wheelBounds&&!this.nativePinch&&
   !this.pointers.size&&!this.motionPreference?.matches&&this.ev.allowDrift?.();
  if(!permitted())return;
  let last=performance.now();
  const tick=now=>{
   if(!permitted()){this.setDrifting(false);return}
   // Drop time spent in suspended or stalled frames. Resuming must never catch up in a jump.
   const travel=this.glide.step(clamp((now-last)/1000,0,.064),this.w);
   last=now;
   if(travel){
    const scale=this.scale();
    this.cx+=travel/(scale*this.ax);
    this.cy-=travel*.21/(scale*this.ay);
    this.draw();
   }
   if(this.glide.finished(this.w)){this.setDrifting(false);return}
   this.driftFrame=requestAnimationFrame(tick);
  };
  this.driftFrame=requestAnimationFrame(tick);
 }
 resize(){
  this.w=this.canvas.clientWidth;this.h=this.canvas.clientHeight;if(!this.w||!this.h)return;
  this.dpr=Math.min(globalThis.devicePixelRatio||1,2);
  this.canvas.width=Math.round(this.w*this.dpr);this.canvas.height=Math.round(this.h*this.dpr);
  this.narrow=this.w<650;this.ax=this.narrow?.58:1;this.ay=this.narrow?1.28:1;
  this.base=Math.max(.1,Math.min((this.w-(this.narrow?18:44))/(2*this.span[0]*this.ax),
   (this.h*.96-32)/(2*this.span[1]*this.ay)));
  this.overview=null;this.scene=null;this.refining=null;this.wheelBounds=null;this.viewKey='';this.invalidate();
  if(this.tourEdge)this.ev.resizeTour?.();
 }
 scale(){return this.base*this.z}
 origin(){return [this.w*.5-this.focusOffset,this.h*(this.narrow?.515:.52)]}
 project(x,y){const s=this.scale(),[ox,oy]=this.origin();return [ox+(x-this.cx)*s*this.ax,oy+(y-this.cy)*s*this.ay]}
 world(x,y){const s=this.scale(),[ox,oy]=this.origin();return [this.cx+(x-ox)/s/this.ax,this.cy+(y-oy)/s/this.ay]}
 passes(p){return (!this.field||p.field===this.field)&&matchesStatus(p.status,this.state)}
 tint(p){return this.lens==='status'?(statusColors[p.status]||'#a2afb5'):this.lens==='age'?ageColors[era(p)]:colors[p.field]||'#91a6ad'}
 setFilter(field,state){this.field=field;this.state=state;this.clearEdge();this.invalidate()}
 camera(){return {cx:this.cx,cy:this.cy,z:this.z,focusOffset:this.focusOffset}}
 transition(to,duration,anchor=null){
  this.glide?.reset();
  const from=this.camera();
  if(this.motionPreference?.matches||duration===0){Object.assign(this,to);this.motion=null}
  else this.motion={from,to,anchor,start:performance.now(),duration};
  this.invalidate();
 }
 advance(now){
  const m=this.motion;if(!m)return;
  const progress=clamp((now-m.start)/m.duration,0,1),t=1-(1-progress)**3;
  this.z=m.from.z*Math.pow(m.to.z/m.from.z,t);
  this.focusOffset=mix(m.from.focusOffset,m.to.focusOffset,t);
  if(m.anchor){
   const [x,y,worldX,worldY]=m.anchor,[ox,oy]=this.origin(),s=this.scale();
   this.cx=worldX-(x-ox)/(s*this.ax);this.cy=worldY-(y-oy)/(s*this.ay);
  }else{this.cx=mix(m.from.cx,m.to.cx,t);this.cy=mix(m.from.cy,m.to.cy,t)}
  if(progress===1){Object.assign(this,m.to);this.motion=null}
 }
 reset(){this.selectionReturn=null;this.transition({cx:0,cy:0,z:1,focusOffset:0},230)}
 go(x,y,z){this.selectionReturn=null;this.transition({cx:x,cy:y,z:clamp(z,.48,32),focusOffset:this.focusOffset},240)}
 select(p){
  if(p&&!this.selected)this.selectionReturn=this.camera();
  this.selected=p;this.hover=null;this.clearEdge();
  this.documented=p?(this.ev.connections?.(p)||[]).filter(r=>r.target).map(r=>({
   id:JSON.stringify(['documented',p.id,r.target.id,r.type]),kind:'documented',topic:r.type||'Connection',fields:[...new Set([p.field,r.target.field])],
   problems:[p,r.target],count:2,type:r.type,detail:r.detail,url:r.url,sources:r.sources
  })):[];
  if(!p){
   const destination=this.selectionReturn||{...this.camera(),focusOffset:0};
   this.selectionReturn=null;this.transition(destination,340);return;
  }
  const z=Math.max(this.z,2.35);
  const cy=this.narrow?p.gy+this.h*.21/(this.base*z*this.ay):p.gy;
  this.transition({cx:p.gx,cy,z,focusOffset:this.narrow?0:Math.min(410,this.w*.34)/2},440);
 }
 frameProblems(records){
  if(!records.length)return;
  let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
  for(const p of records){left=Math.min(left,p.gx);right=Math.max(right,p.gx);top=Math.min(top,p.gy);bottom=Math.max(bottom,p.gy)}
  const pad=Math.min(48,this.w*.08),header=Math.min(150,this.h*.25),footer=Math.min(70,this.h*.14);
  const z=clamp(Math.min((this.w-2*pad)/(this.base*this.ax*Math.max(1,right-left)),
   (this.h-header-footer)/(this.base*this.ay*Math.max(1,bottom-top))),.48,4.5);
  const centerY=(header+this.h-footer)/2;
  this.selectionReturn=null;
  this.transition({cx:(left+right)/2,cy:(top+bottom)/2+(this.h*(this.narrow?.515:.52)-centerY)/(this.base*z*this.ay),z,focusOffset:0},240);
 }
 framePair(edge,box,animate=true){
  this.tourEdge=edge;
  const [a,b]=edge.problems;
  const rangeX=Math.max(Math.abs(a.gx-b.gx)*this.base*this.ax,1);
  const rangeY=Math.max(Math.abs(a.gy-b.gy)*this.base*this.ay,1);
  const z=clamp(Math.min(box.width/rangeX,box.height/rangeY),.48,24);
  const [ox,oy]=[this.w*.5,this.h*(this.narrow?.515:.52)];
  this.transition({cx:(a.gx+b.gx)/2+(ox-box.x)/(this.base*z*this.ax),
   cy:(a.gy+b.gy)/2+(oy-box.y)/(this.base*z*this.ay),z,focusOffset:0},animate?420:0);
 }
 zoom(f,x=this.w/2,y=this.h/2,immediate=false){
  this.selectionReturn=null;
  const [worldX,worldY]=this.world(x,y),[ox,oy]=this.origin();
  const previous=this.motion?.anchor&&!immediate?this.motion.to.z:this.z;
  const z=clamp(previous*f,.48,32),s=this.base*z;
  this.transition({cx:worldX-(x-ox)/(s*this.ax),cy:worldY-(y-oy)/(s*this.ay),z,focusOffset:this.focusOffset},
   immediate?0:96,[x,y,worldX,worldY]);
 }
 wheelZoom(e){
  e.preventDefault();
  if(!e.deltaY||this.nativePinch)return;
  // Read the map's actual origin after idle drift pauses. The bounds stay fixed through the gesture.
  if(!this.wheelBounds)this.wheelBounds=this.canvas.getBoundingClientRect();
  const units=e.deltaMode===1?16:e.deltaMode===2?this.h:1;
  const sensitivity=e.ctrlKey ? .01 : .0028;
  const logScale=clamp(-e.deltaY*units*sensitivity,-.7,.7);
  const x=e.clientX-this.wheelBounds.left,y=e.clientY-this.wheelBounds.top;
  this.zoom(Math.exp(logScale),x,y,true);
  if(this.hover||this.hoveredEdge)this.hideHover();
  clearTimeout(this.wheelTimer);
  // Only image refinement waits for a quiet interval. Camera position is already final.
  this.wheelTimer=setTimeout(()=>{this.wheelBounds=null;this.invalidate()},100);
 }
 invalidate(){
  if(this.raf)return;
  this.raf=requestAnimationFrame(now=>{this.raf=0;this.advance(now);this.draw();if(this.motion)this.invalidate()});
 }
 bind(){
  const c=this.canvas;
  const pos=e=>{const b=c.getBoundingClientRect();return [e.clientX-b.left,e.clientY-b.top]};
  const pinch=()=>{const [a,b]=[...this.pointers.values()];return [(a[0]+b[0])/2,(a[1]+b[1])/2,Math.hypot(a[0]-b[0],a[1]-b[1])]};
  const surface=c.parentElement||c,options={passive:false,signal:this.inputListeners.signal};
  surface.addEventListener('wheel',e=>this.wheelZoom(e),options);
  if('ongesturestart' in surface&&globalThis.matchMedia?.('(pointer:fine)').matches){
   surface.addEventListener('gesturestart',e=>{
    e.preventDefault();this.nativePinch=e.scale||1;this.motion=null;this.hideHover();this.ev.dismiss();
   },options);
   surface.addEventListener('gesturechange',e=>{
    if(!this.nativePinch||!(e.scale>0))return;
    e.preventDefault();const [x,y]=pos(e);
    this.zoom(e.scale/this.nativePinch,x,y,true);this.nativePinch=e.scale;
   },options);
   surface.addEventListener('gestureend',e=>{e.preventDefault();this.nativePinch=0;this.invalidate()},options);
  }
  c.addEventListener('pointerdown',e=>{
   if(e.button!==0)return;const a=pos(e);this.motion=null;this.pointers.set(e.pointerId,a);c.setPointerCapture(e.pointerId);
   if(this.pointers.size===1){this.start=a;this.drag=false;this.ev.dismiss()}else this.drag=true;
   this.hideHover();
  });
  c.addEventListener('pointermove',e=>{
   const a=pos(e),old=this.pointers.get(e.pointerId);
   if(!old){
    if(this.wheelBounds||this.nativePinch)return;
    const {problem,edge}=this.pickTarget(...a);
    if(problem!==this.hover||edge!==this.hoveredEdge){this.hover=problem;this.hoveredEdge=edge;this.invalidate()}
    if(edge){this.ev.hover(null);this.ev.hoverEdge?.(edge,...a)}
    else{this.ev.hoverEdge?.(null);this.ev.hover(problem,...a)}
    c.style.cursor=problem||edge?'pointer':'grab';return;
   }
   const previous=this.pointers.size===2?pinch():null;
   this.pointers.set(e.pointerId,a);
   if(previous){
    const next=pinch();this.zoom(next[2]/Math.max(1,previous[2]),previous[0],previous[1],true);
    this.cx-=(next[0]-previous[0])/(this.scale()*this.ax);this.cy-=(next[1]-previous[1])/(this.scale()*this.ay);
   }else{
    if(!this.drag&&Math.hypot(a[0]-this.start[0],a[1]-this.start[1])<3)return;
    this.glide?.reset();this.drag=true;this.selectionReturn=null;this.cx-=(a[0]-old[0])/(this.scale()*this.ax);this.cy-=(a[1]-old[1])/(this.scale()*this.ay);
   }
   this.invalidate();
  });
  const release=e=>{
   const a=pos(e),active=this.pointers.delete(e.pointerId);
   if(active&&!this.drag&&e.type==='pointerup'){
    const {problem,edge}=this.pickTarget(a[0],a[1],e.pointerType==='touch');
    if(problem)this.ev.select(problem);else if(edge){this.highlightEdge(edge);this.ev.selectEdge?.(edge)}
   }
   this.invalidate();
  };
  c.addEventListener('pointerup',release);c.addEventListener('pointercancel',release);
  c.addEventListener('pointerleave',()=>{this.hideHover();this.invalidate()});
  c.addEventListener('dblclick',e=>{if(!this.selected&&!this.pinnedEdge)this.zoom(1.7,...pos(e))});
  c.addEventListener('keydown',e=>{
   const destination=this.motion?.to||this.camera(),sx=65/(this.base*destination.z*this.ax),sy=65/(this.base*destination.z*this.ay);
   const offsets={ArrowLeft:[-sx,0],ArrowRight:[sx,0],ArrowUp:[0,-sy],ArrowDown:[0,sy]};
   if(offsets[e.key]){e.preventDefault();this.selectionReturn=null;const [dx,dy]=offsets[e.key];this.transition({...destination,cx:destination.cx+dx,cy:destination.cy+dy},150)}
   else if(['+','=','-','Home'].includes(e.key)){e.preventDefault();if(e.key==='Home')this.reset();else this.zoom(e.key==='-'?1/1.5:1.5)}
  });
 }
 pick(x,y){
  const radius=this.narrow?15:10,[wx,wy]=this.world(x,y);
  const sx=this.scale()*this.ax,sy=this.scale()*this.ay,rx=radius/sx,ry=radius/sy;
  let nearest=null,best=radius**2;
  for(let row=Math.floor((wy-ry)/pointCellSize);row<=Math.floor((wy+ry)/pointCellSize);row++){
   for(let col=Math.floor((wx-rx)/pointCellSize);col<=Math.floor((wx+rx)/pointCellSize);col++){
    for(const p of this.pointIndex.get(pointCell(col,row))||[]){
     if(!this.passes(p))continue;
     const dist=((p.gx-wx)*sx)**2+((p.gy-wy)*sy)**2;
     if(dist<best){nearest=p;best=dist}
    }
   }
  }
  return nearest;
 }
 hideHover(){
  this.hover=null;this.hoveredEdge=null;this.ev.hover(null);this.ev.hoverEdge?.(null);this.invalidate();
 }
 clearEdge(){this.hoveredEdge=null;this.pinnedEdge=null;this.ev.hoverEdge?.(null);this.invalidate()}
 highlightEdge(edge){this.pinnedEdge=edge&&this.edgeVisible(edge)?edge:null;this.invalidate()}
 edgeVisible(edge){
  if(edge.kind==='branch')return !this.state&&(!this.field||edge.fields[0]===this.field);
  if(edge.kind==='documented'&&edge.problems[0]!==this.selected)return false;
  return edge.problems.every(p=>this.passes(p));
 }
 documentedEdge(source,target){return this.documented.find(e=>e.problems[0]===source&&e.problems[1]===target&&this.edgeVisible(e))||null}
 documentedPath(edge){
  const [a,b]=edge.problems,[x,y]=this.project(a.gx,a.gy),[x2,y2]=this.project(b.gx,b.gy);
  const mx=(x+x2)/2,my=(y+y2)/2-24;
  return [x,y,mix(x,mx,2/3),mix(y,my,2/3),mix(x2,mx,2/3),mix(y2,my,2/3),x2,y2];
 }
 pickEdge(x,y,radius=5){
  let best=radius*radius,edge=null;
  // Selected evidence lines are drawn on top and get first choice inside their hit radius.
  for(const link of this.documented){
   if(!this.edgeVisible(link))continue;
   const d=curveDistance(this.documentedPath(link),x,y,1,1);
   if(d<=best){best=d;edge=link}
  }
  if(edge)return edge;
  const [wx,wy]=this.world(x,y),s=this.scale(),sx=s*this.ax,sy=s*this.ay;
  const rx=(radius+.25)/sx,ry=(radius+.25)/sy,stamp=++this.edgeQuery;
  for(let row=Math.floor((wy-ry)/edgeCellSize);row<=Math.floor((wy+ry)/edgeCellSize);row++){
   for(let col=Math.floor((wx-rx)/edgeCellSize);col<=Math.floor((wx+rx)/edgeCellSize);col++){
    const pieces=this.edgeCells.get(edgeCellKey(col,row));if(!pieces)continue;
    for(const piece of pieces){
     if(piece.seen===stamp)continue;piece.seen=stamp;
     if(piece.right<wx-rx||piece.left>wx+rx||piece.bottom<wy-ry||piece.top>wy+ry||!this.edgeVisible(piece.edge))continue;
     const d=curveDistance(piece.k,wx,wy,sx,sy);
     if(d<best){edge=piece.edge;best=d}
    }
   }
  }
  return edge;
 }
 pickTarget(x,y,touch=false){
  if(this.tourEdge)return {problem:null,edge:null};
  const problem=this.pick(x,y);
  if(problem){
   const [px,py]=this.project(problem.gx,problem.gy),distance=Math.hypot(px-x,py-y);
   const core=Math.max(touch?6:2.8,problem.r*Math.min(2.8,Math.sqrt(this.scale()))+1);
   if(distance<=core)return {problem,edge:null};
  }
  const edge=this.pickEdge(x,y,touch?9:4);
  return edge?{problem:null,edge}:{problem,edge:null};
 }
 traceEdge(c,edge){
  c.beginPath();
  const s=this.scale(),sx=s*this.ax,sy=s*this.ay,[tx,ty]=this.project(0,0);
  const trace=(k,xScale,yScale,offsetX,offsetY)=>{
   c.moveTo(offsetX+k[0]*xScale,offsetY+k[1]*yScale);
   for(let i=2;i<k.length;i+=6)c.bezierCurveTo(offsetX+k[i]*xScale,offsetY+k[i+1]*yScale,
    offsetX+k[i+2]*xScale,offsetY+k[i+3]*yScale,offsetX+k[i+4]*xScale,offsetY+k[i+5]*yScale);
  };
  if(edge.kind==='documented')trace(this.documentedPath(edge),1,1,0,0);
  else for(const k of edge.paths)trace(k,sx,sy,tx,ty);
  c.stroke();
 }
 drawEdgeHighlight(c,edge){
  if(!this.edgeVisible(edge))return;
  c.save();c.lineCap='round';c.strokeStyle='#c6f6ed';c.lineWidth=5;c.globalAlpha=.13;this.traceEdge(c,edge);
  c.strokeStyle='#d8fbf2';c.lineWidth=1.35;c.globalAlpha=.9;this.traceEdge(c,edge);
  if(edge.kind!=='branch')for(const p of edge.problems){
   const [x,y]=this.project(p.gx,p.gy);c.beginPath();c.arc(x,y,4.5,0,Math.PI*2);c.stroke();
  }
  c.restore();
 }
 *paintSteps(c,w,h,sx,sy,tx,ty,s){
  const px=x=>tx+x*sx,py=y=>ty+y*sy;
  c.fillStyle=sky;c.globalAlpha=1;c.fillRect(0,0,w,h);
  for(const g of this.groups){
   if((this.field&&g.name!==this.field)||(this.state&&![...g.byStatus].some(actual=>matchesStatus(actual,this.state))))continue;
   const x=px(g.x),y=py(g.y),rad=clamp(g.lightRadius*s,12,490);
   const grad=c.createRadialGradient(x,y,0,x,y,rad);
   const color=this.lens==='field'?g.color:'#9eb7be';
   grad.addColorStop(0,color+'18');grad.addColorStop(.29,color+'0c');grad.addColorStop(.72,color+'04');grad.addColorStop(1,color+'00');
   c.fillStyle=grad;c.fillRect(x-rad,y-rad,rad*2,rad*2);
  }
  c.lineCap='round';c.lineWidth=clamp(.32+s*.17,.36,1.05);c.globalAlpha=.073;
  const left=-tx/sx,top=-ty/sy,right=(w-tx)/sx,bottom=(h-ty)/sy;
  let work=0;
  for(const b of this.bridges){
   if(!this.passes(b.ap)||!this.passes(b.bp))continue;
   const [x1,y1,x2,y2]=b.bounds;if(x2<left||x1>right||y2<top||y1>bottom)continue;
   const k=b.path;c.strokeStyle=this.lens==='field'?b.a.color:'#78929d';
   c.beginPath();c.moveTo(px(k[0]),py(k[1]));
   c.bezierCurveTo(px(k[2]),py(k[3]),px(k[4]),py(k[5]),px(k[6]),py(k[7]));
   c.bezierCurveTo(px(k[8]),py(k[9]),px(k[10]),py(k[11]),px(k[12]),py(k[13]));c.stroke();
   if(++work%40===0)yield;
  }
  for(const g of this.groups){
   if(this.field&&g.name!==this.field)continue;
   if(!this.state){
    c.strokeStyle=this.lens==='field'?g.color:'#8c9fa3';c.lineWidth=clamp(.39+s*.12,.4,1.2);
    for(const strand of g.strands){
     const k=strand.points;c.globalAlpha=strand.alpha;
     c.beginPath();c.moveTo(px(k[0]),py(k[1]));c.bezierCurveTo(px(k[2]),py(k[3]),px(k[4]),py(k[5]),px(k[6]),py(k[7]));c.stroke();
     if(++work%40===0)yield;
    }
   }
   let lastColor='';
   for(const p of g.nodes){
    if(!this.passes(p))continue;const x=px(p.gx),y=py(p.gy);
    if(x< -9||x>w+9||y< -9||y>h+9)continue;
    const color=this.tint(p);if(color!==lastColor){c.fillStyle=color;lastColor=color}
    const rr=Math.max(.40,p.r*Math.min(2.8,Math.sqrt(s))*(this.narrow?.93:1));
    if(p.r>1.15){
     c.globalAlpha=.04+p.level*.025;c.beginPath();c.arc(x,y,rr*2.65,0,Math.PI*2);c.fill();
     c.globalAlpha=.09;c.beginPath();c.arc(x,y,rr*1.48,0,Math.PI*2);c.fill();
    }
    c.globalAlpha=.43+p.level*.55;
    if(rr<.93)c.fillRect(x-rr*.83,y-rr*.83,rr*1.66,rr*1.66);
    else{c.beginPath();c.arc(x,y,rr,0,Math.PI*2);c.fill()}
    if(++work%160===0)yield;
   }
  }
  c.globalAlpha=1;
 }
 rasterScene(image,key,s,tx,ty){
  const padX=Math.min(132,this.w*.16),padY=Math.min(112,this.h*.16);
  const w=Math.ceil(this.w+2*padX),h=Math.ceil(this.h+2*padY);
  const d=Math.max(1,Math.min(this.dpr,1.65,3600/Math.max(w,h)));
  const bw=Math.ceil(w*d),bh=Math.ceil(h*d);
  if(image.width!==bw||image.height!==bh){image.width=bw;image.height=bh}
  const c=image.getContext('2d',{alpha:false});
  c.setTransform(d,0,0,d,0,0);tx+=padX;ty+=padY;
  return {image,key,w,h,s,tx,ty,steps:this.paintSteps(c,w,h,s*this.ax,s*this.ay,tx,ty,s)};
 }
 drawScenery(sx,sy,tx,ty,s){
  const c=this.ctx,w=this.w,h=this.h,key=[this.lens,this.field,this.state].join('/');
  if(!this.surface){
   const steps=this.paintSteps(c,w,h,sx,sy,tx,ty,s);while(!steps.next().done){}return;
  }
  // Keep a complete atlas beneath the detail image so zooming out or crossing a cached edge
  // never has to wait for the newly exposed problems to be painted.
  if(this.overview?.key!==key){
   this.spare=this.refining?.image||this.scene?.image||this.spare;this.refining=null;this.scene=null;
   this.overview=this.rasterScene(this.surface,key,this.base,w*.5,h*(this.narrow?.515:.52));
   while(!this.overview.steps.next().done){}
  }
  const rect=image=>{
   const scale=s/image.s;
   return {x:tx-image.tx*scale,y:ty-image.ty*scale,w:image.w*scale,h:image.h*scale};
  };
  const covers=(r,margin=.5)=>r.x<=margin&&r.y<=margin&&r.x+r.w>=w-margin&&r.y+r.h>=h-margin;
  const moving=this.wheelBounds||this.nativePinch||this.motion||this.pointers.size;
  const sharp=image=>{
   const scale=s/image.s;
   return scale>(moving?.67:.994)&&scale<(moving?1.5:1.006);
  };
  const overview=this.overview;
  const overviewFits=sharp(overview);
  // The complete overview fills the narrow margin exposed by an idle glide.
  // A new sharp raster is only needed once the camera travels beyond that margin.
  const margin=this.driftFrame&&this.glide?this.glide.limit(w)+1:.5;
  if(!overviewFits&&!(this.scene&&sharp(this.scene)&&covers(rect(this.scene),margin))){
   if(!this.refining){
    this.refining=this.rasterScene(this.spare||newSurface(this.canvas),key,s,tx,ty);this.spare=null;
   }
   // Render the next sharp image in small slices. Continue showing a complete image
   // while it builds, even if the fingers reverse direction halfway through.
   const deadline=performance.now()+2;
   do{
    if(this.refining.steps.next().done){
     this.spare=this.scene?.image;this.scene=this.refining;this.refining=null;break;
    }
   }while(performance.now()<deadline);
   this.invalidate();
  }else if(this.refining){this.spare=this.refining.image;this.refining=null}
  const detail=this.scene,detailRect=detail&&rect(detail);
  const showDetail=detail&&!overviewFits&&Math.abs(Math.log(s/detail.s))<=Math.abs(Math.log(s/overview.s))&&
   detailRect.x<w&&detailRect.y<h&&detailRect.x+detailRect.w>0&&detailRect.y+detailRect.h>0;
  if(!showDetail||!covers(detailRect)){
   const r=rect(overview);c.fillStyle=sky;c.fillRect(0,0,w,h);
   c.drawImage(overview.image,r.x,r.y,r.w,r.h);
  }
  if(showDetail)c.drawImage(detail.image,detailRect.x,detailRect.y,detailRect.w,detailRect.h);
 }
 draw(){
  if(!this.w||!this.h)return;
  const c=this.ctx,s=this.scale(),[ox,oy]=this.origin(),sx=s*this.ax,sy=s*this.ay;
  const tx=ox-this.cx*sx,ty=oy-this.cy*sy,px=x=>tx+x*sx,py=y=>ty+y*sy;
  c.setTransform(this.dpr,0,0,this.dpr,0,0);this.drawScenery(sx,sy,tx,ty,s);
  const key=[sx,sy,tx,ty,this.w,this.h,this.field,this.state].join('/');
  const changed=this.viewKey!==key;this.viewKey=key;
  for(const edge of this.documented){
   if(!this.edgeVisible(edge))continue;const target=edge.problems[1];
   c.strokeStyle='#b5ead27d';c.lineWidth=1;this.traceEdge(c,edge);c.strokeRect(px(target.gx)-2.6,py(target.gy)-2.6,5.2,5.2);
  }
  if(this.pinnedEdge)this.drawEdgeHighlight(c,this.pinnedEdge);
  if(this.hoveredEdge&&this.hoveredEdge!==this.pinnedEdge)this.drawEdgeHighlight(c,this.hoveredEdge);
  for(const p of new Set([this.selected,this.hover])){
   if(!p||!this.passes(p))continue;const x=px(p.gx),y=py(p.gy);
   c.strokeStyle='#e3f6eac4';c.lineWidth=1;c.beginPath();c.arc(x,y,7.2,0,Math.PI*2);c.stroke();
   c.fillStyle='#e4f4ec';c.beginPath();c.arc(x,y,2.25,0,Math.PI*2);c.fill();
  }
  if(this.tourEdge){
   const path=this.documentedPath(this.tourEdge);
   this.ev.traceTour?.(path);
  }
  if(changed&&!this.tourEdge)this.drawLabels(px,py);
  const percent=Math.round(this.z*100);if(this.lastPercent!==percent){this.lastPercent=percent;this.ev.zoom(percent)}
  this.setDrifting(true);
 }
 drawLabels(px,py){
  const boxes=[],n=this.narrow;
  const allow=(x,y,len)=>x-len/2>8&&x+len/2<this.w-8&&y>19&&y<this.h-46
   &&!(y<(n?79:70)&&x<(n?195:265))
   &&!boxes.some(b=>Math.abs(x-b[0])<(len+b[2])/2+14&&Math.abs(y-b[1])<(n?32:26));
  const fieldLimit=n?4:7;
  for(const g of this.groups){
   const b=this.mapLabels.get(g),x=px(g.x+g.lx),y=py(g.y+g.ly),l=g.name.length*7+18;
   const show=boxes.length<(this.z>1.55?fieldLimit+4:fieldLimit)&&(!this.field||this.field===g.name)&&(!this.state||[...g.byStatus].some(actual=>matchesStatus(actual,this.state)))
    &&this.z<3.15&&(this.field===g.name||visibleLabels.has(g.name)||this.z>1.42)&&allow(x,y,l);
   if(b.hidden===show)b.hidden=!show;
   if(show){b.style.left=x+'px';b.style.top=y+'px';boxes.push([x,y,l])}
  }
  const limit=n?4:9;
  let i=0;
  for(const p of this.z>2.8||(this.field&&this.state)?this.labelCandidates:[]){
   if(i>=limit)break;
   if(!this.passes(p))continue;
   const x=px(p.gx),y=py(p.gy);
   const label=p.title.length>36?p.title.slice(0,34)+'…':p.title,len=Math.min(230,label.length*6.5+18);
   if(!allow(x,y-14,len))continue;
   boxes.push([x,y-14,len]);let b=this.pointLabels[i];
   if(!b){b=document.createElement('button');b.className='point-label';this.labels.append(b);this.pointLabels.push(b)}
   if(b.hidden)b.hidden=false;
   if(b.textContent!==label)b.textContent=label;
   if(b.atlasProblem!==p){b.atlasProblem=p;b.onclick=()=>this.ev.select(p)}
   b.style.left=x+'px';b.style.top=y-14+'px';i++;
  }
  for(;i<this.pointLabels.length;i++)if(!this.pointLabels[i].hidden)this.pointLabels[i].hidden=true;
 }
}
