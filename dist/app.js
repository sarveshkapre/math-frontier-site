import {loadSupplement,attachSupplement,applyLedger,supplementDetail,evidenceMarkup} from './left-to-solve.js';
import {icon,hydrateIcons} from './icons.js';
import {AtlasGraph,statusTotals,statusBreakdown,colors,statusColors,ageColors,indexAtlasConnections,problemKey} from './graph.js';
import {indexFindings,applyFindingStatus,findingsMarkup} from './findings.js';
import {rank,normalize,warmSearch} from './search.js';
import {researchIndex,researchLeads,comparisonStatement,applyLandmark,knownResults} from './research.js';
hydrateIcons();
const $=s=>document.querySelector(s), all=s=>[...document.querySelectorAll(s)], fmt=n=>n.toLocaleString('en-US');
const h=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const safeURL=s=>{try{const u=new URL(s);return ['https:','http:'].includes(u.protocol)?u.href:''}catch{return ''}};
const sourceLink=(url,label='Read source')=>safeURL(url)?'<a class="source-link" target="_blank" rel="noopener noreferrer" href="'+h(safeURL(url))+'">'+h(label)+icon('external')+'</a>':'';
const dot=c=>'<span class="dot" style="--dot:'+h(c||'#91a8ac')+'"></span>';
const chip=p=>'<span class="chip">'+dot(statusColors[p.status])+h(p.status==='Partial'?'Partial progress':p.status)+'</span>';
const micro=t=>'<div class="micro">'+h(t)+'</div>';
const clean=s=>String(s||'').replace(/\*\*([^*]+)\*\*/g,'$1').replace(/\[([^\]]+)\]\(https?:\/\/[^)]+\)/g,'$1');
const dateLabel=s=>/^\d{4}-\d{2}-\d{2}$/.test(s||'')?new Intl.DateTimeFormat('en-US',{year:'numeric',month:'short',day:'numeric',timeZone:'UTC'}).format(new Date(s+'T12:00:00Z')):(s||'');
const knownIds={'p-vs-np':'MPP-001','riemann-hypothesis':'MPP-002','navier-stokes':'MPP-004','birch-swinnerton-dyer':'MPP-005','hadwiger-conjecture':'GT-001','graceful-tree':'GT-003','hadwiger-nelson':'AMR-038-0003','hedetniemi-conjecture':'OPG-806','erdos-discrepancy':'EP-67','erdos-szekeres':'EP-107'};
const bundledLandmarkStatus=new Map();
let graph,problems=[],byId=new Map(),byKey=new Map(),metadata,landmarks=[],catalogPairs=[],bundled,worker,changes=[],syncStatus=null;
let selected=null,view='atlas',lens='field',field='',status='',menu='',discoverQuery='',discoverSort='relevance',listLimit=60,activityTab='milestones',activityYear=2026,playTimer,requestSerial=0,detailsToken=0;
const detailShards=new Map(),detailRequests=new Map();
const relationshipPanel=document.createElement('aside');
relationshipPanel.className='detail relationship-panel';
relationshipPanel.setAttribute('aria-label','Connection details');
relationshipPanel.hidden=true;
$('#detail').after(relationshipPanel);
let proofHistories=[];
let findings=new Map();
let connectionIndex=new Map(), semanticEdition, research;
const lensNames={field:'Field',status:'Status',age:'Age'};
const ensureJson=async url=>{const r=await fetch(url);if(!r.ok)throw Error(r.status+' '+url);return r.json()};
const miss=message=>{const a=$('#announcement');a.textContent=message};
const tourPanel=$('#change-tour'),trace=$('#change-trace');
const tracePaths=[...trace.querySelectorAll('path')],traceMarkers=[...trace.querySelectorAll('.trace-marker')];
let releaseFeed={},tourRows=[],tourIndex=-1,tourOrigin=null,tourPulse=null,tourReturnHash='#atlas';
let idleTimer,atlasTotals,fieldTotals;
let driftEnabled=true;
try{driftEnabled=localStorage.getItem('atlas-idle-motion')!=='off'}catch{}
document.body.toggleAttribute('data-still',!driftEnabled);
const activePointers=new Set();
function resumeDrift(){
 if(document.hidden||!document.hasFocus()||activePointers.size)return;
 document.body.setAttribute('data-idle','');
 graph?.setDrifting(true);
}
function pauseDrift(){
 graph?.setDrifting(false);
 document.body.removeAttribute('data-idle');
 clearTimeout(idleTimer);
 if(!document.hidden&&!activePointers.size)idleTimer=setTimeout(resumeDrift,850);
}
document.addEventListener('pointerdown',e=>{activePointers.add(e.pointerId);pauseDrift()},{passive:true,capture:true});
for(const event of ['pointerup','pointercancel'])document.addEventListener(event,e=>{activePointers.delete(e.pointerId);pauseDrift()},{passive:true,capture:true});
for(const event of ['pointermove','wheel','keydown','focusin','focusout'])document.addEventListener(event,pauseDrift,{passive:true,capture:true});
window.addEventListener('blur',()=>{activePointers.clear();pauseDrift();clearTimeout(idleTimer)});
window.addEventListener('focus',pauseDrift);
document.addEventListener('visibilitychange',()=>{activePointers.clear();pauseDrift()});
resumeDrift();

function indexTour(){
 tourRows=[];
 for(const [a,b] of releaseFeed.pairs||[]){
  const from=byId.get(a),to=byId.get(b);
  if(!from||!to)continue;
  const pair=connectionIndex.get(problemKey(from))?.get(problemKey(to));
  if(pair)tourRows.push({problems:[from,to],pair});
 }
 $('#changes-launch').hidden=$('#changes-menu').hidden=!tourRows.length;
 const count=tourRows.length;
 $('#changes-count').textContent='Explore '+fmt(count)+' new '+(count===1?'connection':'connections');
}
function traceTour(path){
 const d='M '+path.slice(0,2).join(' ')+' C '+path.slice(2).join(' ');
 for(const el of tracePaths)el.setAttribute('d',d);
 for(const [i,marker] of traceMarkers.entries()){
  const offset=i?6:0;
  marker.setAttribute('transform','translate('+path[offset]+' '+path[offset+1]+')');
  const text=marker.querySelector('text');
  const right=path[6]>=path[0]?i:1-i;
  text.setAttribute('x',right?12:-12);text.setAttribute('y',-8);
 }
}
function frameTour(animate){
 const row=tourRows[tourIndex];
 if(!row||tourPanel.hidden)return;
 const panel=tourPanel.getBoundingClientRect(),stage=$('#stage').getBoundingClientRect();
 const mobile=matchMedia('(max-width:650px)').matches;
 const right=mobile?stage.width-22:panel.left-stage.left-20;
 const bottom=mobile?panel.top-stage.top-18:stage.height-38;
 const left=22,top=Math.min(93,bottom*.36);
 graph.framePair(row,{x:(left+right)/2,y:(top+bottom)/2,
  width:Math.max(12,(right-left)*.73),height:Math.max(12,(bottom-top)*.70)},animate);
}
function tourStamp(){
 if(releaseFeed.publishedAt){
  const date=new Date(releaseFeed.publishedAt);
  if(!Number.isNaN(date.getTime())){
   const label=new Intl.DateTimeFormat(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'}).format(date);
   return '<time datetime="'+h(releaseFeed.publishedAt)+'">Published '+h(label)+'</time>';
  }
 }
 return '<span class="tour-meta">'+(releaseFeed.reviewedOn?'Reviewed '+h(dateLabel(releaseFeed.reviewedOn)):'Latest published connections')+'</span>';
}
function tourURL(index){
 const [a,b]=tourRows[index].problems;
 return '#changes?'+new URLSearchParams({a:a.id,b:b.id});
}
function displayStep(index,first=false){
 const row=tourRows[index];if(!row)return;
 tourIndex=index;
 const [from,to]=row.problems,link=row.pair.link;
 const prefix=from.title.split(' — ')[0];
 const common=from.title.startsWith(prefix+' — ')&&to.title.startsWith(prefix+' — ')?prefix:'';
 const endpoints=[from,to].map((p,i)=>'<a href="#p='+encodeURIComponent(problemKey(p))+'"><b>'+('AB'[i])+'</b><span>'+h(common?p.title.slice(common.length+3):p.title)+'</span></a>').join('');
 $('#tour-body').innerHTML=tourStamp()+'<h3>'+h(link.type)+'</h3>'+(common?'<p class="tour-field">'+h(common)+'</p>':'')+
  '<div class="tour-pair">'+endpoints+'</div><p class="tour-reason">'+h(link.detail)+'</p>';
 $('#tour-sources').innerHTML=[...row.pair.sources].map(([url,title])=>'<div>'+sourceLink(url,title)+'</div>').join('');
 renderMath($('#tour-body'));$('#tour-body').scrollTop=0;
 $('#tour-position').textContent=(index+1)+' of '+tourRows.length;
 const prev=$('#tour-prev'), next=$('#tour-next');
 if(index===0&&document.activeElement===prev)next.focus({preventScroll:true});
 prev.disabled=index===0;next.textContent=index===tourRows.length-1?'Done':'Next';
 tourPanel.hidden=false;trace.removeAttribute('hidden');frameTour(true);
 tourPulse?.cancel();
 if(!graph.motionPreference?.matches){
  const line=tracePaths[1];
  tourPulse=line.animate([{strokeDashoffset:1},{strokeDashoffset:0}],{delay:180,duration:920,easing:'ease-out',fill:'backwards'});
 }
 if(first)$('#tour-close').focus({preventScroll:true});
 miss('Connection '+(index+1)+' of '+tourRows.length+'. '+link.type+'. '+from.title+' and '+to.title);
}
function moveTour(step){
 const target=tourIndex+step;
 if(target<0||target>=tourRows.length)return;
 history.replaceState(history.state,'',tourURL(target));displayStep(target);
}
function beginTour(params){
 if(!tourRows.length){leaveTour();hideDetail();setView('atlas');miss('No published connections are available for this tour.');return}
 const first=tourPanel.hidden;
 if(first){
  tourOrigin={camera:graph.camera(),field,status};
  hideDetail();setView('atlas');closeDialog();
  field='';status='';graph.setFilter('','');showCounts();
  $('#stage').classList.add('touring','has-panel');
 }
 const match=tourRows.findIndex(({problems:[a,b]})=>a.id===params.get('a')&&b.id===params.get('b'));
 displayStep(Math.max(0,match),first);
}
function leaveTour(){
 if(tourPanel.hidden)return;
 tourPanel.hidden=true;trace.setAttribute('hidden','');tourIndex=-1;
 $('#stage').classList.remove('touring','has-panel');graph.tourEdge=null;graph.viewKey='';
 tourPulse?.cancel();tourPulse=null;
 if(tourOrigin){
  field=tourOrigin.field;status=tourOrigin.status;graph.setFilter(field,status);showCounts();
  graph.transition(tourOrigin.camera,300);tourOrigin=null;
 }
}
function closeTour(){
 if(history.state?.atlasTour)history.back();
 else {history.replaceState(null,'',tourReturnHash);route()}
}
function openTour(){
 if(!tourPanel.hidden)return;
 tourReturnHash=location.hash||'#atlas';
 history.pushState({atlasTour:true},'','#changes');
 route();
}
$('#changes-launch').onclick=openTour;$('#changes-menu').onclick=openTour;
$('#tour-close').onclick=closeTour;$('#tour-prev').onclick=()=>moveTour(-1);
$('#tour-next').onclick=()=>tourIndex===tourRows.length-1?closeTour():moveTour(1);
tourPanel.onkeydown=e=>{
 if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();moveTour(e.key==='ArrowLeft'?-1:1)}
};
let lastTourBox='';
new ResizeObserver(()=>{
 if(tourPanel.hidden){lastTourBox='';return}
 const box=tourPanel.getBoundingClientRect(),key=[innerWidth,innerHeight,box.width,box.height].join('/');
 if(key!==lastTourBox){lastTourBox=key;if(!graph?.motion)frameTour(false)}
}).observe(tourPanel);
matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change',e=>{
 if(e.matches)graph?.setDrifting(false);else pauseDrift();
 if(e.matches&&!tourPanel.hidden){tourPulse?.cancel();frameTour(false)}
});

let cancelSearchWarmup, supplement, sourceIndex, proofFeedState;
function updateTotals(){
 atlasTotals=statusTotals(problems);
 fieldTotals=new Map(graph.groups.map(g=>[g.name,statusTotals(g.nodes)]));
 for(const [g,node] of graph.mapLabels)node.setAttribute('aria-description',fieldDescription(g.name));
}
function observeProofs(){
 if(!supplement||!window.Worker)return;
 const proofWorker=new Worker('./data/lts-updater.mjs',{type:'module'});
 proofWorker.onmessage=({data})=>{
  proofFeedState=data.state;
  if(data.proofs && data.at>supplement.ledger.at){
   const selectedEvidence=()=>selected&&JSON.stringify([selected.status,...(sourceIndex.exact.get(selected.id)||[]).map(t=>[sourceIndex.ledger.proofs.get(t.key),sourceIndex.ledger.steps.get(t.key)])]);
   const previous=selectedEvidence();
   const dirty=applyLedger(sourceIndex,{proofs:data.proofs,reports:supplement.ledger.reports,at:data.at});
   if(dirty){
    for(const group of graph.groups)group.byStatus=new Set(group.nodes.map(p=>p.status));
    graph.overview=null;graph.scene=null;graph.refining=null;graph.viewKey='';graph.invalidate();
    updateTotals();hideFieldCard();showCounts();
   }
   if(selected && previous!==selectedEvidence())showDetail(selected,true);
  }
 };
 proofWorker.onerror=()=>{proofFeedState='offline'};
 const check=()=>proofWorker.postMessage({edition:supplement.meta.at});
 check();setInterval(check,86400000);
}
function install(data){
 metadata=data.metadata;problems=data.problems.slice();byId=new Map(problems.map(p=>[p.id,p]));byKey=new Map();
 for(const l of landmarks){let p=byId.get(knownIds[l.key]);if(!p){p={id:'landmark-'+l.key,field:l.field,topics:l.topics,source:l.source,year:l.year,collection:'Landmarks',statement:l.statement,summary:l.summary,status:l.status};problems.push(p);byId.set(p.id,p)}
  if(p.bucket!=null && metadata.revision===bundled.revision && !bundledLandmarkStatus.has(p.id))bundledLandmarkStatus.set(p.id,p.status);
  applyLandmark(p,l,metadata.revision===bundled.revision,bundledLandmarkStatus.get(p.id));byKey.set(l.key,p)}
 research=researchIndex(semanticEdition,metadata.revision,byId);
 for(const [id,entries] of findings){
  const p=byId.get(id);
  if(!p)continue;
  p.findingsCurrent=metadata.revision===bundled.revision||research?.rows.has(id);
  if(!p.findingsCurrent)continue;
  applyFindingStatus(p,entries,true,p.status);
  if(p.landmark?.opportunity && ['Solved','Disproved'].includes(p.status))p.landmark={...p.landmark,opportunity:null};
 }
 sourceIndex=supplement?attachSupplement(supplement,problems,byId):null;
 connectionIndex=indexAtlasConnections(problems,catalogPairs,safeURL);indexTour();
 cancelSearchWarmup?.();cancelSearchWarmup=warmSearch(problems);
 graph=new AtlasGraph($('#graph'),$('#map-labels'),problems,{allowDrift:()=>getComputedStyle($('#map-surface')).getPropertyValue('--allow-cluster-drift').trim()==='1',field:focusField,select:openProblem,hover:hoverPoint,hoverField,hoverEdge,selectEdge:showRelationship,zoom:n=>{$('#zoom-value').textContent=n+'%';$('#stage').classList.toggle('ambient-view',n<=200);hideFieldCard()},traceTour,resizeTour:()=>frameTour(false),connections, dismiss:closeMenus},research?.coordinates);
 updateTotals();
 $('#source-text').textContent=sourceIndex?'UnsolvedMath · Left to Solve':metadata.source.split(' by ')[0]+' v'+metadata.version;
 showCounts();route()
}
function connectionProblem(key){return byKey.get(key)||byId.get(key)}
function connections(p){
 return [...(connectionIndex.get(problemKey(p))||[])].map(([key,pair])=>({
  ...pair.link,target:connectionProblem(key),sources:pair.sources
 }));
}
function connectionURL(problem,peer){
 const query=new URLSearchParams();
 if(problem)query.set('problem',problem);
 if(peer)query.set('with',peer);
 return '#connections'+(query.size?'?'+query:'');
}
function currentFields(){return graph.groups.map(g=>g.name)}
function fieldDescription(name){
 const counts=fieldTotals.get(name);
 return fmt(counts.total)+' problems. '+statusBreakdown(counts).map(([label,n])=>fmt(n)+' '+label.toLowerCase()).join(', ')+'. Closed includes solved and disproved problems.';
}
const fieldCard=document.createElement('div');
fieldCard.id='field-counts';fieldCard.className='pop-tip';fieldCard.hidden=true;
fieldCard.setAttribute('role','group');
let cardAnchor=null,cardTimer;
function hideFieldCard(){
 clearTimeout(cardTimer);fieldCard.hidden=true;cardAnchor=null;
}
function leaveFieldCard(){
 clearTimeout(cardTimer);
 cardTimer=setTimeout(()=>{
  if(!fieldCard.matches(':hover,:focus-within')&&!cardAnchor?.matches(':hover,:focus-visible'))hideFieldCard();
 },180);
}
fieldCard.onpointerenter=fieldCard.onfocusin=()=>clearTimeout(cardTimer);
fieldCard.onpointerleave=fieldCard.onfocusout=leaveFieldCard;
function countButtons(totals,name,inCard){
 return statusBreakdown(totals).map(([label,n])=>{
  const key=label==='Partial progress'?'Partial':label;
  const active=status===key&&field===name;
  const scope=name?' in '+name:' across the atlas';
  const action=active?'Show all statuses'+scope:'Show '+fmt(n)+' '+label.toLowerCase()+' problems'+scope;
  const display=inCard?h(label)+'<b>'+fmt(n)+'</b>':fmt(n)+' '+key.toLowerCase();
  return '<button type="button" data-count="'+h(key)+'" aria-pressed="'+active+'" aria-label="'+h(action)+'"'+(!n?' disabled':'')+'>'+display+'</button>';
 }).join('');
}
function hoverField(group,node){
 if(!group){leaveFieldCard();return}
 if(menu||view!=='atlas'||!tourPanel.hidden||selected||!relationshipPanel.hidden)return;
 clearTimeout(cardTimer);
 if(cardAnchor===node&&!fieldCard.hidden)return;
 cardAnchor=node;node.after(fieldCard);
 const counts=fieldTotals.get(group.name);
 fieldCard.dataset.field=group.name;
 fieldCard.setAttribute('aria-label',group.name+' status filters');
 fieldCard.innerHTML='<strong>'+h(group.name)+'</strong><small>'+fmt(counts.total)+' problems in this field</small><div class="count-rows">'+
  countButtons(counts,group.name,true)+'</div><small>Closed includes proofs, disproofs and previously settled results.</small>';
 fieldCard.hidden=false;$('#map-tip').hidden=true;
 const label=node.getBoundingClientRect(),parent=node.parentElement.getBoundingClientRect();
 const center=label.left+label.width/2-parent.left,bottom=label.bottom-parent.top;
 fieldCard.style.left=Math.max(5,Math.min(center-fieldCard.offsetWidth/2,parent.width-fieldCard.offsetWidth-5))+'px';
 fieldCard.style.top=(bottom+fieldCard.offsetHeight<=parent.height?bottom-1:Math.max(0,label.top-parent.top-fieldCard.offsetHeight+1))+'px';
}
function applyCount(event){
 const button=event.target.closest('[data-count]');if(!button||button.disabled)return;
 const name=event.currentTarget===fieldCard?fieldCard.dataset.field:field;
 const nextStatus=name===field&&status===button.dataset.count?'':button.dataset.count;
 clearSelection();clearRelationship();closeMenus();field=name;status=nextStatus;
 graph.setFilter(field,status);
 const group=graph.groups.find(g=>g.name===name);
 if(group)graph.frameProblems(group.nodes.filter(p=>graph.passes(p)));
 else graph.reset();
 showCounts();
 $('#graph').focus({preventScroll:true});
 miss($('#coverage').textContent+'. Select a point or choose Pick a problem.');
}
document.addEventListener('pointerdown',e=>{
 if(!fieldCard.hidden&&!fieldCard.contains(e.target)&&!cardAnchor?.contains(e.target))hideFieldCard();
},true);
fieldCard.onclick=applyCount;
$('#status-counts').onclick=applyCount;
$('#pick-match').onclick=()=>search('filtered');
$('#clear-match').onclick=()=>{clearSelection();resetFilters();$('#graph').focus({preventScroll:true})};
function showCounts(){
 $('#stage').classList.toggle('filtered',!!field||!!status);
 const totals=fieldTotals.get(field)||atlasTotals;
 const visible=status?problems.filter(p=>graph.passes(p)):null;
 const n=visible?visible.length:totals.total;
 const nf=visible&&!field?new Set(visible.map(p=>p.field)).size:graph.groups.length;
 $('#coverage').textContent=fmt(n)+' '+(status?(status==='Partial'?'partially solved':status.toLowerCase())+' ':'')+(n===1?'problem':'problems')+(field?' in '+field:' across '+nf+(nf===1?' field':' fields'));
 const counts=$('#status-counts');
 counts.hidden=false;
 counts.innerHTML=countButtons(totals,field,false);
 $('#match-actions').hidden=!(field||status);
 $('#pick-match').disabled=n===0;
 $('#filter-count').textContent=[field,status].filter(Boolean).length?' · '+[field,status].filter(Boolean).length:'';
 $('#empty-map').hidden=n!==0;$('#filters').classList.toggle('on',!!(field||status))
}
function focusField(name){clearRelationship();field=name;graph.setFilter(field,status);const g=graph.groups.find(g=>g.name===name);closeMenus();if(g)graph.go(g.x+g.dx*28,g.y+g.dy*18,1.9);showCounts();miss(name+' selected')}
function mapTooltip(kind,recordKey,title,caption,x,y){
 const el=$('#map-tip');
 if(!recordKey||menu||view!=='atlas'||!fieldCard.hidden){
  if(el.dataset.kind===kind)el.hidden=true;
  return;
 }
 if(el.dataset.kind!==kind||el.dataset.record!==recordKey){
  el.dataset.kind=kind;el.dataset.record=recordKey;
  el.innerHTML='<strong>'+h(title)+'</strong><small>'+h(caption)+'</small>';
 }
 el.hidden=false;
 const offset=graph.canvas.getBoundingClientRect();
 el.style.left=Math.max(7,Math.min(x+offset.left+14,graph.w-el.offsetWidth-8))+'px';
 el.style.top=Math.max(6,Math.min(y+offset.top+16,graph.h-el.offsetHeight-8))+'px';
}
function hoverPoint(p,x,y){
 mapTooltip('point',p?.id,p?.title,p?p.field+' · '+p.status:'',x,y);
}
function edgeLabel(edge){
 if(edge.kind==='documented')return 'Documented connection';
 if(edge.kind==='shared-topic')return 'Shared topic';
 return edge.basis==='collection'?'Collection branch':edge.basis==='field'?'Field branch':'Topic branch';
}
function edgeTopic(edge){
 if(edge.kind==='documented')return edge.type;
 const topic=edge.topic;
 for(const p of edge.problems){
  for(const candidate of [p.field,p.collection,...p.topics]){
   if(candidate&&candidate.toLowerCase()===topic.toLowerCase())return candidate;
  }
 }
 return topic;
}
function hoverEdge(edge,x,y){
 if(!edge){mapTooltip('edge',null);return}
 const hint=edge.kind==='branch'?fmt(edge.count)+' problems':edge.kind==='documented'?'Source available':edge.fields.join(' · ');
 mapTooltip('edge',edge.id,edgeTopic(edge),edgeLabel(edge)+' · '+hint,x,y);
}
function clearRelationship(){
 if(relationshipPanel.hidden)return;
 relationshipPanel.hidden=true;
 graph?.clearEdge();
 $('#map-tip').hidden=true;
 $('#stage').classList.remove('has-edge');
 $('#stage').classList.toggle('has-panel',!!selected);
}
function showRelationship(edge){
 if(!edge)return;
 closeMenus();
 graph.highlightEdge(edge);
 relationshipPanel.hidden=false;
 $('#stage').classList.add('has-panel','has-edge');
 const label=edgeLabel(edge),topic=edgeTopic(edge),branch=edge.kind==='branch';
 let description=edge.detail;
 if(branch){
  const basis=edge.basis==='collection'?'source collection':edge.basis==='field'?'field':'topic';
  description=fmt(edge.count)+' '+(edge.count===1?'problem belongs':'problems belong')+' to this '+basis+' in the '+edge.fields[0]+' cluster.';
 }else if(edge.kind==='shared-topic'){
  description='These two records share the classification “'+topic+'” across '+edge.fields.join(' and ')+'.';
 }
 const memberTitle=branch&&edge.count>edge.problems.length?'Examples on this branch':'Problems';
 const rows=edge.problems.map(p=>{
  const url=p.landmark?.source||p.source;
  return '<div class="edge-record"><button class="related" data-edge-problem="'+h(p.id)+'">'+h(p.title)+'<small>'+h(p.field)+' · '+h(p.status==='Partial'?'Partial progress':p.status)+'</small></button>'+sourceLink(url,'Problem source')+'</div>';
 }).join('');
 relationshipPanel.innerHTML='<div class="drawer-head"><span class="chip">'+icon('link')+h(label)+'</span><button class="icon-button" data-close-edge aria-label="Close connection">'+icon('x')+'</button></div>'+
  '<div class="drawer-body"><h2>'+h(topic)+'</h2><p class="lead">'+h(description)+'</p>'+
  (edge.kind==='documented'?[...(edge.sources||[[edge.url,'Read the connection source']])].map(([url,title])=>'<div>'+sourceLink(url,title)+'</div>').join('')+
   '<div><a class="source-link" href="'+h(connectionURL(problemKey(edge.problems[0]),problemKey(edge.problems[1])))+'">Explore documented connections</a></div>':'')+
  '<section class="drawer-section"><h3>'+memberTitle+'</h3>'+rows+'</section></div>';
 const close=relationshipPanel.querySelector('[data-close-edge]');
 close.onclick=()=>{clearRelationship();$('#graph').focus({preventScroll:true})};
 relationshipPanel.querySelectorAll('[data-edge-problem]').forEach(b=>b.onclick=()=>openProblem(byId.get(b.dataset.edgeProblem)));
 renderMath(relationshipPanel);
 close.focus({preventScroll:true});miss(label+' selected');
}
function closeMenus(){hideFieldCard();menu='';$('#map-menu').hidden=true;$('#legend').hidden=true;for(const id of ['lens','filters','key-btn'])$('#'+id).setAttribute('aria-expanded','false');$('#map-tip').hidden=true}
function menuOpen(name){
 if(menu===name){closeMenus();return}closeMenus();menu=name;const isKey=name==='key-btn';const el=$(isKey?'#legend':'#map-menu');el.hidden=false;$('#'+name).setAttribute('aria-expanded','true');
 if(name==='lens'){
  el.innerHTML='<div class="menu-title">Color by</div>'+Object.entries(lensNames).map(([k,v])=>'<button class="menu-option '+(lens===k?'selected':'')+'" data-lens="'+k+'">'+h(v)+(k===lens?icon('check'):'')+'</button>').join('');
  el.querySelectorAll('[data-lens]').forEach(b=>b.onclick=()=>{lens=b.dataset.lens;graph.lens=lens;graph.invalidate();$('#lens span').textContent='Color by '+lens;closeMenus()})
 }else if(name==='filters'){
  const options=(items,sel)=>items.map(s=>'<option '+(s===sel?'selected':'')+' value="'+h(s)+'">'+h(s)+'</option>').join('');
  el.innerHTML='<label for="field-filter">Mathematical field</label><select id="field-filter"><option value="">All fields</option>'+options(currentFields().sort(),field)+'</select><label for="status-filter">Problem status</label><select id="status-filter"><option value="">All statuses</option>'+options([...Object.keys(statusColors).filter(s=>problems.some(p=>p.status===s)),...(atlasTotals.closed?['Closed']:[]),...(atlasTotals.other?['Unclassified']:[])],status)+'</select><div class="menu-row"><button class="quiet" id="reset-filter">Reset filters</button><button class="control" id="apply-filter">Done</button></div>';
  const update=()=>{clearRelationship();field=$('#field-filter').value;status=$('#status-filter').value;graph.setFilter(field,status);if(selected&&!graph.passes(selected))clearSelection();showCounts()};$('#field-filter').onchange=update;$('#status-filter').onchange=update;$('#reset-filter').onclick=()=>{resetFilters();closeMenus()};$('#apply-filter').onclick=closeMenus
 }else{
  let entries=lens==='field'?graph.groups.map(g=>[g.name,g.color,fmt(g.nodes.length)]):lens==='status'?Object.entries(statusColors).filter(([k])=>problems.some(p=>p.status===k)).map(([k,c])=>[k,c,fmt(problems.filter(p=>p.status===k).length)]):['Before 1900','1900–1949','1950–1999','2000 onward','Year unknown'].map((k,i)=>[k,ageColors[i],'']);
  el.innerHTML='<div class="menu-title">'+h(lens==='field'?'Mathematical fields':lens==='status'?'Problem status':'Year introduced')+'</div>'+entries.map(([k,c,n])=>'<div class="menu-option">'+dot(c)+h(k)+'<small>'+h(n)+'</small></div>').join('')+'<p>'+mapDistanceCopy()+' Select a curve for its explanation or open a problem to explore related open questions.</p><button class="quiet" data-link-example>View documented connections</button>';
  el.insertAdjacentHTML('beforeend','<label class="motion-setting"><input type="checkbox" id="idle-motion">Idle map motion</label>');
  const motionToggle=el.querySelector('#idle-motion');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  motionToggle.checked=driftEnabled&&!reduced;motionToggle.disabled=reduced;
  if(reduced)motionToggle.parentElement.append(' (reduced motion)');
  motionToggle.onchange=()=>{driftEnabled=motionToggle.checked;if(!driftEnabled)graph?.setDrifting(false);document.body.toggleAttribute('data-still',!driftEnabled);pauseDrift();try{localStorage.setItem('atlas-idle-motion',driftEnabled?'on':'off')}catch{}};
  el.querySelector('[data-link-example]').onclick=()=>{location.hash=connectionURL(selected?.landmark?.key||selected?.id)}
 }
}
function resetFilters(){clearRelationship();field='';status='';graph.setFilter('','');graph.reset();showCounts()}
for(const id of ['lens','filters','key-btn'])$('#'+id).onclick=()=>{if(graph)menuOpen(id)};
document.addEventListener('pointerdown',e=>{if(menu&&!e.target.closest('.map-heading,.legend-wrap'))closeMenus()});
$('#clear-filters').onclick=resetFilters;$('#zoom-in').onclick=()=>graph?.zoom(1.45);$('#zoom-out').onclick=()=>graph?.zoom(1/1.45);
$('#fit').onclick=()=>{clearSelection();resetFilters()};
function closeViews(){const panel=$('#views-menu');if(panel?.matches(':popover-open'))panel.hidePopover()}
function setView(name){if(!['atlas','activity','discover','connections','next','proofs'].includes(name))name='atlas';view=name;document.body.dataset.view=name;closeViews();clearInterval(playTimer);closeMenus();const w=$('#workspace');w.hidden=name==='atlas';
 const navView=name==='next'?'discover':name;
 all('button[data-view]').forEach(b=>{b.classList.toggle('current',b.dataset.view===navView);b.setAttribute('aria-current',b.dataset.view===navView?'page':'false')});
 $('.foot-hint').style.visibility=name==='atlas'?'visible':'hidden';
 if(name!=='atlas'){hideDetail();if(name!=='connections'||!w.querySelector('.connections-view'))w.scrollTop=0;if(name==='discover')showDiscover();else if(name==='connections')showConnections();else if(name==='next')showResearch();else if(name==='proofs')showProofHistories();else showActivity()}
}
all('button[data-view]').forEach(b=>b.onclick=()=>{closeViews();location.hash=b.dataset.view==='connections'?connectionURL(selected?.landmark?.key||selected?.id):b.dataset.view});
$('.brand').onclick=e=>{e.preventDefault();if(graph){resetFilters();clearSelection()}location.hash='atlas'};
function route(){if(!graph)return;if(location.hash.split('?')[0]==='#growth')history.replaceState(history.state,'','#atlas');
 const fragment=location.hash.slice(1);
 if(fragment.split('?')[0]==='changes'){beginTour(new URLSearchParams(fragment.split('?')[1]));return}
 const wasTour=!tourPanel.hidden;leaveTour();
 if(wasTour&&(fragment===''||fragment==='atlas'))$('#changes-launch').focus({preventScroll:true});
 if(fragment.startsWith('p=')){let id;try{id=decodeURIComponent(fragment.slice(2))}catch{id=''}const p=byId.get(id)||byKey.get(id)||byId.get(sourceIndex?.targets.get(id.replace(/^LTS:/,''))?.id),fromResearch=view==='next'||view==='proofs';setView('atlas');if(p){showDetail(p);if(fromResearch)$('#detail [data-close]').focus({preventScroll:true})}else{hideDetail();miss('This record is unavailable.')}return}
 hideDetail();setView(fragment.split('?')[0]||'atlas')
}
window.addEventListener('hashchange',route);
function openProblem(p){clearRelationship();closeMenus();closeDialog();const fragment='p='+encodeURIComponent(p.landmark?.key||p.id);if(location.hash==='#'+fragment){setView('atlas');showDetail(p)}else location.hash=fragment}
function hideDetail(){clearRelationship();detailsToken++;if(selected)graph?.select(null);selected=null;$('#detail').hidden=true;$('#stage').classList.remove('has-panel')}
function clearSelection(){clearRelationship();if(!selected)return;hideDetail();history.replaceState(null,'','#atlas')}
async function fullDetail(p){if(p.bucket==null)return null;if(metadata.revision!==bundled.revision&&worker){
 return new Promise(resolve=>{const requestId=++requestSerial;const t=setTimeout(()=>{detailRequests.delete(requestId);resolve(null)},3000);detailRequests.set(requestId,d=>{clearTimeout(t);resolve(d)});worker.postMessage({type:'detail',requestId,id:p.id,bucket:p.bucket,revision:metadata.revision})})}
 if(!detailShards.has(p.bucket))detailShards.set(p.bucket,ensureJson('data/details/'+p.bucket+'.json').catch(e=>{detailShards.delete(p.bucket);throw e}));return (await detailShards.get(p.bucket))[p.id]}
function renderMath(el){if(!window.renderMathInElement)return;window.renderMathInElement(el,{delimiters:[{left:'$$',right:'$$',display:true},{left:'\\[',right:'\\]',display:true},{left:'$',right:'$',display:false},{left:'\\(',right:'\\)',display:false}],throwOnError:false,trust:false,strict:'ignore'})}
function showDetail(p,refresh=false){
 if(!refresh)clearRelationship();
 if(!graph.passes(p)){field='';status='';graph.setFilter('','');showCounts()}selected=p;if(!refresh)graph.select(p);$('#map-tip').hidden=true;const token=++detailsToken;
 const el=$('#detail');el.hidden=false;$('#stage').classList.add('has-panel');const l=p.landmark;
 let contributed={};
 const render=(d,failed=false)=>{
 if(token!==detailsToken)return;
 const reviewed=p.findingsCurrent?findings.get(p.id):null;
 const known=(p.status==='Partial'||p.status==='Open')&&knownResults.get(p.id);
 const summary=known?.summary||(reviewed?.length?clean(l?.statement||p.statement):null)||clean(p.newCatalogStatus?(d?.summary||p.summary||d?.statement||p.statement):(l?.summary||d?.summary||p.summary||p.statement));
 const statement=clean(p.newCatalogStatus?(d?.statement||p.statement||l?.statement):(l?.statement||d?.statement||p.statement));
 const relations=connections(p),ref=(d?.references||[]).filter(r=>safeURL(r.url)),seen=new Set();
 const primary=p.newCatalogStatus?[{label:'Current catalog source',url:p.source},{label:'Landmark source',url:l?.source}]:[{label:l?'Problem source':'Catalog source',url:l?.source||p.source}];
 const references=[...primary,...ref].filter(r=>safeURL(r.url)&&!seen.has(r.url)&&seen.add(r.url));
 const tags=p.topics.slice(0,5).map(t=>'<span class="tag">'+h(t)+'</span>').join('');
 const detailsSection=(head,content)=>'<section class="drawer-section"><h3>'+h(head)+'</h3>'+content+'</section>';
 const knownSection=known?detailsSection('What’s known?',known.sections.map(s=>
   '<div class="known-result"><h4>'+h(s.heading)+'</h4><p>'+h(s.text)+'</p>'+sourceLink(s.url,s.label)+'</div>'
 ).join('')):'';
 const button=(q,a,b)=>'<button class="related" data-problem="'+h(q.id)+'">'+h(a)+'<small>'+h(b)+'</small></button>';
 const active=el.contains(document.activeElement)?document.activeElement:null;
 const pos=el.querySelector('.drawer-body')?.scrollTop||0;
 const opened=new Set([...el.querySelectorAll('details[open] > summary')].map(node=>node.textContent));
 el.innerHTML='<div class="drawer-head"><span class="chip">'+dot(colors[p.field])+h(p.field)+'</span><button class="icon-button" data-close aria-label="Close problem detail">'+icon('x')+'</button></div><div class="drawer-body"><h2>'+h(p.title)+'</h2><div class="meta-line">'+chip(p)+(p.year?'<span>Posed '+h(p.year)+'</span>':'')+'</div>'+(summary?'<p class="lead">'+h(summary)+'</p>':'')+
 knownSection+findingsMarkup(reviewed,byId,{h,sourceLink,problemURL})+evidenceMarkup(sourceIndex,p,contributed,{h,sourceLink,problemURL})+'<a class="follow-peer drawer-trail" href="'+h(researchURL(p))+'">'+icon('discover')+'Explore related open problems</a>'+
 proofLinksFor(p)+
 (l?.opportunity?detailsSection('A computational starting point','<p>'+h(l.opportunity.task)+'</p><p>'+h(l.opportunity.evidence)+'</p>'+sourceLink(l.opportunity.url,'Method and evidence')):'')+
 (statement&&statement!==summary?'<details'+(!l&&!known?' open':'')+'><summary>Mathematical statement</summary><p class="formula">'+h(statement)+'</p></details>':'')+
 (failed?'<p class="activity-note">Showing the indexed excerpt. The linked source contains the full record.</p>':'')+
 (l?.events?.length?detailsSection('Research history',l.events.map(e=>'<div class="eventline"><time>'+h(dateLabel(e.date))+'</time><strong>'+h(e.title)+'</strong><p>'+h(e.detail)+'</p>'+sourceLink(e.url,'Evidence')+'</div>').join('')):'')+
 (relations.length?detailsSection('Documented connections',relations.map(r=>'<div class="documented-record">'+button(r.target,r.target.title,r.type+' · '+r.detail)+'<div class="related-actions">'+sourceLink(r.url,'Connection source')+(graph.passes(r.target)?'<button class="quiet" data-inspect="'+h(r.target.id)+'">Inspect line</button>':'')+'</div></div>').join('')):'')+
 (relations.length?'<a class="source-link" href="'+h(connectionURL(problemKey(p)))+'">Explore documented connections</a>':'')+

 detailsSection('Sources',(d?.solutionReference?'<p>Solution reference · '+(safeURL(d.solutionReference)?sourceLink(d.solutionReference,'Read reference'):h(d.solutionReference))+'</p>':'')+(d?.maintainerStatus?'<p>Catalog assessment · '+h(d.maintainerStatus)+'</p>':'')+references.map(r=>sourceLink(r.url,r.label)).join('<br>')+'<div class="taglist">'+tags+'</div><p class="activity-note">'+h(p.collection||'Research landmark')+(p.reviewed?' · Catalog reviewed '+h(dateLabel(p.reviewed)):'')+'</p>')+
 '</div>';el.querySelector('[data-close]').onclick=()=>{clearSelection();$('#graph').focus({preventScroll:true})};el.querySelectorAll('[data-problem]').forEach(b=>b.onclick=()=>openProblem(byId.get(b.dataset.problem)));el.querySelectorAll('[data-inspect]').forEach(b=>b.onclick=()=>showRelationship(graph.documentedEdge(p,byId.get(b.dataset.inspect))));for(const summary of el.querySelectorAll('details > summary'))if(opened.has(summary.textContent))summary.parentElement.open=true;
 renderMath(el);el.querySelector('.drawer-body').scrollTop=pos;
 if(active){
  const sameControl=[...el.querySelectorAll('button,a,summary')].find(item=>item.outerHTML===active.outerHTML);
  sameControl?.focus({preventScroll:true});
 }
 };
 if(!refresh)el.innerHTML='';render(null);
 const assigned=sourceIndex?.exact.get(p.id)||[];
 if(assigned.length||p.bucket!=null){
  const sourceDetails=Promise.all(assigned.map(async target=>[target.key,await supplementDetail(sourceIndex,target).catch(()=>null)]));
  Promise.all([fullDetail(p).catch(()=>null),sourceDetails]).then(([native,results])=>{
   contributed=Object.fromEntries(results);render(native,p.bucket!=null&&!native);
  });
 }
 if(!refresh)miss(p.title+' selected')
}
const dialog=$('#dialog'),dc=$('#dialog-content');
function closeDialog(){if(dialog.open)dialog.close()}
function showDialog(){closeViews();closeMenus();if(!dialog.open)dialog.showModal()}
function search(scope='all'){
 const choosingSeed=scope==='results',scoped=scope!=='all';
 if(!graph)return;showDialog();dc.innerHTML='<div class="dialog-bar">'+icon('search')+'<input id="query" type="search" aria-label="Search problems, topics, and fields" placeholder="Search problems, topics, and fields" autocomplete="off"><button class="icon-button" aria-label="Close search">'+icon('x')+'</button></div><div class="search-body"></div>';
 const q=$('#query'),body=dc.querySelector('.search-body');
 const closed=p=>['Solved','Disproved','Resolved'].includes(p.status);
 const pool=choosingSeed?[...[...byKey.values()].filter(closed),...problems.filter(p=>!p.landmark&&closed(p))]:scoped?problems.filter(p=>graph.passes(p)):problems;
 const scopeText=choosingSeed?'Solved and disproved problems':scoped?$('#coverage').textContent:'';
 const choose=p=>{if(choosingSeed){closeDialog();location.hash=researchURL(p)}else openProblem(p)};
 if(scoped){q.placeholder=choosingSeed?'Find a solved or disproved problem':'Search these problems';q.setAttribute('aria-label','Search '+scopeText)}
 q.focus();dc.querySelector('.icon-button').onclick=closeDialog;
 let timer,limit=24,searchActive=0,searchMatches=[];
 dialog.addEventListener('close',()=>clearTimeout(timer),{once:true});
 const matches=()=>{
  const query=q.value.trim();
  if(!query)return scoped?pool:[...byKey.values()];
  const exact=byId.get(sourceIndex?.targets.get(query.replace(/^LTS:/i,''))?.id);
  if(exact&&(!scoped||pool.includes(exact)))return [exact];
  return rank(pool,query);
 };
 function results(append=false){
  const allMatches=matches(),previous=append?searchMatches.length:0;
  searchMatches=allMatches.slice(0,scoped?limit:12);
  if(!append){searchActive=0;body.innerHTML=micro(scoped?scopeText:q.value.trim()?'Matching problems':'Landmark problems')}
  body.querySelector('[data-more]')?.remove();
  body.insertAdjacentHTML('beforeend',searchMatches.slice(previous).map((p,j)=>'<button class="result" data-i="'+(j+previous)+'">'+dot(colors[p.field])+'<span class="result-name">'+h(p.title)+'</span><small>'+h(scoped?p.status:p.field)+'</small></button>').join(''));
  if(!searchMatches.length)body.insertAdjacentHTML('beforeend','<p>No matching problems. Try a different name or catalog ID.</p>');
  if(scoped&&allMatches.length>limit)body.insertAdjacentHTML('beforeend','<button class="quiet" data-more>Show more problems</button>');
  if(append)body.querySelector('[data-i="'+previous+'"]')?.focus();
 }
 body.onclick=e=>{
  if(e.target.closest('[data-more]')){limit+=24;results(true);return}
  const b=e.target.closest('[data-i]');if(b)choose(searchMatches[+b.dataset.i]);
 };
 results();q.oninput=()=>{clearTimeout(timer);limit=24;searchActive=0;timer=setTimeout(()=>results(),55)};
 q.onkeydown=e=>{
  if(['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();searchActive=Math.max(0,Math.min(searchMatches.length-1,searchActive+(e.key==='ArrowDown'?1:-1)));const bs=[...body.querySelectorAll('.result')];bs.forEach((b,i)=>b.classList.toggle('active',i===searchActive));bs[searchActive]?.scrollIntoView({block:'nearest'})}
  if(e.key==='Enter'){clearTimeout(timer);const p=matches()[searchActive];if(p)choose(p)}
 };
}
function mapDistanceCopy(){
 const count=research?.coordinates.size||0;
 if(!count)return 'The map groups problems by field and topic. Statement-based distances are unavailable for this catalog edition.';
 const coverage=count<byId.size?' '+fmt(count)+' of '+fmt(byId.size)+' problems have statement-based positions. The others are grouped by topic or source collection.':'';
 return 'Fields anchor the main clusters. Within a field, indexed problems with similar statements and topics tend to sit closer together. Distances between fields reflect the layout.'+coverage;
}
function supplementGuide(){
 if(!supplement)return '<p>The additional Left to Solve catalog is unavailable on this visit.</p>';
 const m=supplement.meta;
 return '<h3>Left to Solve</h3><p>'+fmt(m.listed)+' listed targets and '+fmt(m.retired)+' previously listed targets are included in this edition. These include named conjectures, variants, known results and exercises. '+fmt(m.aliases)+' source records match existing atlas entries. Other formulations can still overlap.</p>'+
 '<p>Counts describe individual statements. A checked reduction step belongs to its parent. A proof awaiting statement review is shown as under review. A known result with unspecified proof direction is shown as resolved.</p>'+
 '<p>Catalog edition '+h(dateLabel(m.at.slice(0,10)))+' UTC. Proof records as of '+h(dateLabel(supplement.ledger.at.slice(0,10)))+' UTC.'+(proofFeedState==='current'?' The latest proof check succeeded.':proofFeedState==='cached'?' Using the most recent saved proof check.':'')+' The atlas checks the public proof list on visits, up to once per day.'+(proofFeedState==='offline'?' The last check was unavailable.':'')+'</p>'+
 sourceLink('https://lefttosolve.com/problems','Browse the source catalog')+' · '+sourceLink('https://lefttosolve.com/solved','Proofs and credits')+' · <a class="source-link" href="data/left-to-solve/NOTICE.txt" target="_blank" rel="noopener">Source notices</a>';
}
function about(){if(!metadata)return;showDialog();const m=metadata;dc.innerHTML='<div class="dialog-bar"><h2 class="dialog-title">About Math Frontier</h2><button class="icon-button" aria-label="Close">'+icon('x')+'</button></div><div class="about-body"><h3>Reading the map</h3><p>Each point is one cataloged problem or statement. '+mapDistanceCopy()+' Cross-field topic curves join examples with a shared catalog topic. Click a curve for its label. Open a problem and choose <em>Explore related open problems</em> to see sourced relationships and ranked text matches. A match suggests a comparison. The map does not estimate the probability of a solution or a proof transferring.</p><h3>Data and attribution</h3><p>'+h(m.attribution)+'</p><p>'+fmt(m.count)+' published catalog records · v'+h(m.version)+' · '+h(dateLabel(m.releaseDate))+'. The atlas adds research notes on '+landmarks.length+' landmarks. Historical entries link to the underlying paper or institution.</p>'+sourceLink(m.url,'UnsolvedMath dataset')+' &nbsp; '+sourceLink(m.licenseUrl,m.license)+supplementGuide()+'<h3>Visual inspiration</h3><p>Simon Kurgan’s map inspired this atlas.</p>'+sourceLink('https://open-problems-map.pages.dev/','The Growing Map of Open Problems')+'<h3>Problem status</h3><p>Problem colors and counts include sourced atlas findings alongside the catalog. Open the problem to see the evidence for a reviewed status. Disproved identifies a documented refutation. A proposed proof can appear in the research history while the problem remains open.</p><h3>Updates</h3><p>'+h(syncMessage())+'</p></div>';dc.querySelector('.icon-button').onclick=closeDialog}
function syncMessage(){if(syncStatus?.state==='offline')return 'The upstream check is unavailable. You are viewing the last available snapshot.';if(syncStatus?.checkedAt)return 'Last upstream check '+dateLabel(String(syncStatus.checkedAt).slice(0,10))+'. The atlas checks for a new dataset revision on visits, at most once per day.';return 'The atlas checks the upstream dataset on visits, at most once per day, and keeps the last available snapshot.'}
$('#search-launch').onclick=()=>search();$('#source-info').onclick=about;
dialog.addEventListener('click',e=>{if(e.target!==dialog)return;const b=dialog.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)closeDialog()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(dialog.open||$('#views-menu')?.matches(':popover-open'))return;if(!tourPanel.hidden)closeTour();else if(menu)closeMenus();else if(!relationshipPanel.hidden){clearRelationship();$('#graph').focus({preventScroll:true})}else if(!fieldCard.hidden){const anchor=cardAnchor;anchor?.focus({preventScroll:true});hideFieldCard()}else if(!$('#map-tip').hidden)$('#map-tip').hidden=true;else clearSelection()}if(e.key==='/'&&!e.metaKey&&!e.ctrlKey&&!['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName)){e.preventDefault();search()}});

function showConnections(){
 const params=new URLSearchParams(location.hash.split('?')[1]);
 const keys=[...connectionIndex.keys()].sort((a,b)=>connectionProblem(a).title.localeCompare(connectionProblem(b).title,undefined,{numeric:true}));
 const el=$('#workspace');
 if(!keys.length){el.innerHTML='<div class="workspace-head"><h1>Documented connections</h1><p>No sourced relationships in this edition.</p></div>';return}
 const normalizeKey=key=>{const p=connectionProblem(key);return p?problemKey(p):key};
 const requested=normalizeKey(params.get('problem'));
 if(requested&&!connectionIndex.has(requested)){
  const problem=connectionProblem(requested);
  const message=problem?'No sourced relationship has been recorded for '+problem.title+'.':'This problem is unavailable in this edition.';
  el.innerHTML='<div class="workspace-head"><h1>Documented connections</h1><p>'+h(message)+'</p><a class="source-link" href="#connections">Browse linked problems</a></div>';
  return;
 }
 const root=connectionIndex.has(requested)?requested:(connectionIndex.has('OPG-412')?'OPG-412':keys[0]);
 const neighbors=connectionIndex.get(root);
 const requestedPeer=normalizeKey(params.get('with'));
 const peer=neighbors.has(requestedPeer)?requestedPeer:neighbors.keys().next().value;
 const pair=neighbors.get(peer), from=connectionProblem(root), to=connectionProblem(peer);
 const count=[...connectionIndex.values()].reduce((total,rows)=>total+rows.size,0)/2;
 const previousFocus=document.activeElement?.closest('[data-peer],#connection-root,[data-follow-peer]');
 const choices=keys.map(key=>'<option value="'+h(key)+'"'+(root===key?' selected':'')+'>'+h(connectionProblem(key).title)+'</option>').join('');
 const paths=[...neighbors].map(([key,entry])=>{
  const target=connectionProblem(key),active=key===peer;
  return '<a class="connection-path" data-peer="'+h(key)+'" href="'+h(connectionURL(root,key))+'"'+
   (active?' aria-current="true"':'')+'><span class="path-label">'+h(entry.link.type)+'</span><span class="path-target">'+
   dot(colors[target.field])+h(target.title)+'</span></a>';
 }).join('');
 const papers=[...pair.sources].map(([url,title])=>sourceLink(url,title)).join('');
 const endpoints=[from,to].map(p=>'<a class="quiet" href="#p='+encodeURIComponent(problemKey(p))+'">'+h(p.title)+'</a>').join('');
 el.innerHTML='<div class="connections-view"><div class="connections-heading"><div class="workspace-head"><h1>Documented connections</h1>'+
  '<p>'+fmt(count)+' sourced relationships across '+keys.length+' problems.</p></div><a class="atlas-return" href="#atlas">'+icon('atlas')+'Full atlas</a></div>'+
  '<details class="connection-search"><summary>Find a linked problem</summary><input id="find-connected" type="search" aria-label="Search documented connections" placeholder="Search by name, catalog ID, or relationship"><div id="connected-results" aria-live="polite"></div></details>'+
  '<section class="connection-map" aria-label="Documented problem neighborhood"><div class="connection-origin"><label for="connection-root">Focused problem</label>'+
  '<select id="connection-root" class="sort">'+choices+'</select><span class="origin-field">'+dot(colors[from.field])+h(from.field)+'</span></div>'+
  '<div class="connection-paths" aria-label="Connected problems">'+paths+'</div></section>'+
  '<section class="connection-evidence" aria-label="Connection evidence"><div class="connection-reason"><h2>'+h(pair.link.type)+'</h2>'+
  '<p>'+h(pair.link.detail)+'</p><a class="follow-peer" data-follow-peer href="'+h(connectionURL(peer,root))+'">'+icon('branch')+'Explore from '+h(to.title)+'</a></div>'+
  '<div class="connection-references"><h3>Evidence</h3>'+papers+'<h3>Problem records</h3>'+endpoints+'</div></section></div>';
 const finder=$('#find-connected'),results=$('#connected-results');
 const searchable=keys.map(key=>{
  const p=connectionProblem(key);
  return {key,p,name:normalize([p.title,p.id,p.field].join(' ')),pairs:[...connectionIndex.get(key)].map(([peer,entry])=>({peer,text:normalize(entry.link.type+' '+entry.link.detail)}))};
 });
 finder.oninput=()=>{
  const query=normalize(finder.value.trim());
  if(!query){results.replaceChildren();return}
  const direct=[],related=[];
  for(const item of searchable){
   if(item.name.includes(query)){direct.push({...item,peer:null});continue}
   const match=item.pairs.find(pair=>pair.text.includes(query));
   if(match)related.push({...item,peer:match.peer});
  }
  const matches=direct.concat(related);
  results.innerHTML=matches.length?matches.slice(0,12).map(({key,p,peer})=>'<a href="'+h(connectionURL(key,peer))+'">'+h(p.title)+'<small>'+h(p.id)+' · '+h(p.field)+'</small></a>').join(''):'<p>No linked problems match this search.</p>';
 };
 finder.onkeydown=e=>{if(e.key==='Enter')results.querySelector('a')?.click()};
 $('#connection-root').onchange=e=>{location.hash=connectionURL(e.target.value)};
 if(previousFocus?.id==='connection-root'||previousFocus?.hasAttribute('data-follow-peer'))$('#connection-root').focus({preventScroll:true});
 else if(previousFocus?.hasAttribute('data-peer'))el.querySelector('.connection-path[aria-current]').focus({preventScroll:true});
 renderMath(el);
}
function researchURL(p){
 return '#next?'+new URLSearchParams({problem:problemKey(p)});
}
function problemURL(p){
 return '#p='+encodeURIComponent(problemKey(p));
}
function proofURL(story) {
 return '#proofs?'+new URLSearchParams({case:story.id});
}
function proofLinksFor(problem) {
 const stories=proofHistories.filter(story=>[story.from.record,story.result.record,story.next.record].includes(problem.id));
 if(!stories.length)return '';
 return '<section class="proof-references"><h3>Proof histories</h3>'+stories.map(story=>
  '<a href="'+h(proofURL(story))+'">'+h(story.title)+'</a>').join('')+'</section>';
}
function showProofHistories() {
 const el=$('#workspace'), key=new URLSearchParams(location.hash.split('?')[1]).get('case');
 const story=proofHistories.find(item=>item.id===key);
 const catalogLink=record=>{
  const p=byId.get(record);
  return p?'<a class="proof-record" href="'+h(problemURL(p))+'">Atlas record · '+h(p.title)+'</a>':'';
 };
 const citations=sources=>sources.map(([url,label])=>sourceLink(url,label)).join('');
 const caseList=()=>proofHistories.map(story=>'<li><a href="'+h(proofURL(story))+'"><span class="proof-field">'+
  h(story.field)+'</span><strong>'+h(story.title)+'</strong><span class="proof-blurb">'+h(story.summary)+'</span></a></li>').join('');
 const stage=(label,step)=>'<section class="proof-step"><p class="proof-step-label">'+label+'</p><h2>'+h(step.title)+
  '</h2><p>'+h(step.text)+'</p><div class="proof-cites">'+citations(step.sources)+catalogLink(step.record)+'</div></section>';
 if(story) {
  el.innerHTML='<article class="proof-page"><a class="trail-back" href="#proofs">← All proof histories</a>'+
   '<header class="workspace-head"><p class="proof-field">'+h(story.field)+'</p><h1 tabindex="-1">'+h(story.title)+
   '</h1><p>'+h(story.summary)+'</p></header>'+stage('Earlier result',story.from)+
   '<section class="proof-step proof-idea"><p class="proof-step-label">'+h(story.kind)+'</p><h2>What carried over</h2><p>'+
   h(story.idea)+'</p></section>'+stage('Proved next',story.result)+stage('Question to investigate · reviewed '+h(dateLabel(story.reviewedOn)),story.next)+'</article>';
 } else {
  el.innerHTML='<article class="proof-page"><header class="workspace-head"><h1 tabindex="-1">Proof histories</h1>'+
   '<p>Follow an idea from an earlier proof into a later result, then see where the argument still falls short.</p></header>'+
   (key?'<p>This case is unavailable in this edition.</p>':'')+(proofHistories.length?'<ul class="proof-index">'+caseList()+'</ul>':
    '<p>The proof histories could not be loaded. Reload the page to try again.</p>')+'</article>';
 }
 renderMath(el);el.querySelector('h1').focus({preventScroll:true});
}
function showResearch(){
 const el=$('#workspace'),requested=new URLSearchParams(location.hash.split('?')[1]).get('problem');
 const seed=connectionProblem(requested||'four-color-theorem');
 if(!seed){
  el.innerHTML='<div class="workspace-head"><h1>Explore related open problems</h1><p>This starting problem is unavailable in this edition.</p></div><a href="#discover">Back to Discover</a>';
  return;
 }
 const {documented,inferred}=researchLeads(seed,connections(seed),research,byId);
 const titleLink=target=>'<a class="lead-title" href="'+h(problemURL(target))+'">'+h(target.title)+'</a>';
 const candidateHead=target=>'<div class="lead-meta">'+chip(target)+'<span>'+h(target.field)+'</span></div>'+titleLink(target);
 const documentedRow=link=>'<li>'+candidateHead(link.target)+'<p class="lead-evidence"><strong>'+h(link.type)+'</strong> '+h(link.detail)+'</p>'+
  '<a class="source-link" href="'+h(connectionURL(problemKey(seed),problemKey(link.target)))+'">Inspect connection</a><span class="lead-divider">·</span>'+sourceLink(link.url,'Read source')+'</li>';
 const excerpt=p=>'<div data-statement-id="'+h(p.id)+'"><h3>'+h(p.title)+'</h3><small class="statement-label"></small><p class="comparison-text"></p>'+
  (sourceLink((p.newCatalogStatus?p.source:p.landmark?.source)||p.source,'Problem source')||'<a class="source-link" href="'+h(problemURL(p))+'">Full problem record</a>')+'</div>';
 const inferredRow=entry=>'<li>'+candidateHead(entry.target)+'<p class="lead-terms"><span>Shared language</span> '+h(entry.shared.slice(0,3).join(' · '))+'</p>'+
  '<details class="compare-statements"><summary>Compare statements</summary>'+excerpt(seed)+excerpt(entry.target)+'</details></li>';
 const section=(heading,description,rows,empty)=>'<section class="lead-column"><h2>'+heading+'</h2><p class="lead-method">'+description+'</p>'+
  (rows.length?'<ul>'+rows.join('')+'</ul>':'<p class="lead-empty">'+empty+'</p>')+'</section>';
 el.innerHTML='<article class="research-trail"><a class="trail-back" href="#discover">← Discover</a>'+
  '<header class="workspace-head"><h1 tabindex="-1">Where to look next</h1></header>'+
  '<div class="trail-origin"><div><p class="origin-label">Starting problem</p>'+titleLink(seed)+'<div class="lead-meta">'+chip(seed)+'<span>'+h(seed.field)+'</span></div></div>'+
  '<button type="button" id="change-result" class="control">'+icon('search')+'Choose another result</button></div>'+
  proofLinksFor(seed)+'<div class="lead-columns">'+section('Documented connections','Open questions and partial results with a published link to this problem.',documented.map(documentedRow),'No sourced connection to an open or partially solved problem is recorded here.')+
  section('Similar open problems','Ranked by shared language in indexed titles, statements and topics across fields. Even closely worded questions can require different proofs.',inferred.map(inferredRow),research?.rows.has(seed.id)?'No indexed open or partially solved candidate has enough distinctive language in common.':'Statement matching is unavailable for the current version of this problem.')+'</div></article>';
 $('#change-result').onclick=()=>search('results');
 for(const disclosure of el.querySelectorAll('.compare-statements')){
  disclosure.ontoggle=()=>{
   if(!disclosure.open)return;
   for(const block of disclosure.querySelectorAll('[data-statement-id]'))loadComparison(block);
  };
 }
 renderMath(el);
 el.querySelector('h1').focus({preventScroll:true});
}
async function loadComparison(block){
 if(block.dataset.ready||block.getAttribute('aria-busy')==='true')return;
 const problem=byId.get(block.dataset.statementId),revision=metadata.revision;
 if(!problem)return;
 const label=block.querySelector('.statement-label'),paragraph=block.querySelector('.comparison-text');
 label.textContent='Loading statement…';
 block.setAttribute('aria-busy','true');
 const statement=await comparisonStatement(problem,fullDetail);
 if(!block.isConnected||view!=='next'||metadata.revision!==revision)return;
 label.textContent=statement.label;
 paragraph.textContent=clean(statement.text);renderMath(paragraph);
 block.removeAttribute('aria-busy');
 if(statement.complete)block.dataset.ready='1';
}
function showDiscover(){
 const el=$('#workspace');el.innerHTML='<div class="workspace-head"><h1>Discover</h1><p>Find a problem by its topic, its status, or the experiment you want to try.</p></div><div class="discover-search">'+icon('search')+'<input type="search" id="discovery-query" aria-label="Find research problems" placeholder="Find open graph coloring problems" value="'+h(discoverQuery)+'"></div><div class="preset-list">'+['Computational experiments','Open graph coloring','Millennium Prize','Counterexamples'].map(t=>'<button class="pill" data-preset="'+h(t)+'">'+h(t)+'</button>').join('')+'</div><div id="discover-results"></div>';
 const start=byKey.get('four-color-theorem');
 if(start){
  el.querySelector('#discover-results').insertAdjacentHTML('beforebegin','<section class="discover-trail"><div><h2>Start from a solved problem</h2><p>See which open questions the result already connects to and which share its mathematical language.</p></div><div><a href="'+h(researchURL(start))+'">Try the four color theorem →</a><button type="button" id="choose-result" class="quiet">Choose a result</button></div></section>');
  $('#choose-result').onclick=()=>search('results');
  if(proofHistories.length)el.querySelector('.discover-trail>div:last-child').insertAdjacentHTML('beforeend','<a href="#proofs">Read proof histories</a>');
 }
 const q=$('#discovery-query');let t;q.oninput=()=>{discoverQuery=q.value;listLimit=60;clearTimeout(t);t=setTimeout(updateDiscover,80)};el.querySelectorAll('[data-preset]').forEach(b=>b.onclick=()=>{discoverQuery=discoverQuery===b.dataset.preset?'':b.dataset.preset;q.value=discoverQuery;listLimit=60;updateDiscover()});updateDiscover()
}
function updateDiscover(){if(view!=='discover')return;const el=$('#discover-results');let rs=discoverQuery.trim()?rank(problems,discoverQuery):[...byKey.values(),...problems.filter(p=>!p.landmark)];if(discoverSort==='alpha')rs.sort((a,b)=>a.title.localeCompare(b.title));else if(discoverSort==='year')rs.sort((a,b)=>(b.year||0)-(a.year||0));
 all('[data-preset]').forEach(b=>b.classList.toggle('selected',b.dataset.preset===discoverQuery));
 el.innerHTML='<div class="list-head"><span>'+fmt(rs.length)+' '+(rs.length===1?'problem':'problems')+'</span><select aria-label="Sort problems" class="sort" id="problem-sort"><option value="relevance">Relevance</option><option value="year">Newest first</option><option value="alpha">Title A–Z</option></select></div>'+
 (rs.length?rs.slice(0,listLimit).map(p=>'<button class="catalog-row" data-id="'+h(p.id)+'"><span><span class="result-name">'+h(p.title)+'</span>'+(discoverQuery&&p.landmark?.opportunity?'<span class="result-info">'+h(p.landmark.opportunity.task)+'</span>':'')+'</span><small>'+h(p.field)+'</small>'+chip(p)+'</button>').join(''):'<p class="no-results">No matching records. Try a broader topic or remove a status or year condition.</p>')+
 (rs.length>listLimit?'<button class="control load-more">Show more problems</button>':'');
 $('#problem-sort').value=discoverSort;$('#problem-sort').onchange=e=>{discoverSort=e.target.value;updateDiscover()};el.querySelectorAll('[data-id]').forEach(b=>b.onclick=()=>openProblem(byId.get(b.dataset.id)));if(el.querySelector('.load-more'))el.querySelector('.load-more').onclick=()=>{listLimit+=60;updateDiscover()}
}
let releaseCache=null,releaseTask;
function loadReleases(){
 if(releaseTask)return releaseTask;
 releaseTask=fetch('https://huggingface.co/api/datasets/ulamai/UnsolvedMath/commits/main',{signal:AbortSignal.timeout(9000)}).then(r=>{if(!r.ok)throw Error();return r.json()}).then(arr=>{
 if(!Array.isArray(arr))throw Error();releaseCache=arr.filter(row=>row.title&&row.date&&/^[0-9a-f]{40}$/.test(row.id)).slice(0,30).map(row=>({title:row.title,date:row.date.slice(0,10),url:metadata.url+'/commit/'+row.id}));return releaseCache
 }).catch(()=>null);return releaseTask
}
function showActivity(){
 const el=$('#workspace');el.innerHTML='<div class="workspace-head"><h1>Activity</h1><p>Trace a result to its paper, or see what changed in the catalog.</p></div><div class="tabline"><button class="pill" data-feed="milestones">Research milestones</button><button class="pill" data-feed="releases">Dataset revisions</button></div><div id="feed"></div>';
 el.querySelectorAll('[data-feed]').forEach(b=>{b.classList.toggle('selected',activityTab===b.dataset.feed);b.onclick=()=>{activityTab=b.dataset.feed;clearInterval(playTimer);showActivity()}});if(activityTab==='releases'){drawReleases();loadReleases().then(()=>{if(view==='activity'&&activityTab==='releases')drawReleases()})}else drawHistory()
}
function drawReleases(){
 const rows=releaseCache?.length?releaseCache:[{title:metadata.source+' · v'+metadata.version,date:metadata.releaseDate,url:metadata.url+'/commit/'+metadata.revision}];const delta=Array.isArray(changes)?changes:changes?.to?[changes]:[];
 $('#feed').innerHTML='<p class="activity-note">'+h(syncMessage())+'</p>'+delta.map(c=>'<div class="activity-row"><time>'+h(c.date)+'</time><div><h3>Atlas records updated</h3><p>'+fmt(c.added?.length||0)+' added · '+fmt(c.removed?.length||0)+' removed · '+fmt(c.changed?.length||0)+' status changes</p>'+((c.changed||[]).slice(0,12).filter(r=>byId.has(r.id)).map(r=>'<button class="related" data-change="'+h(r.id)+'">'+h(byId.get(r.id).title)+'<small>'+h(r.from)+' → '+h(r.to)+'</small></button>').join(''))+'</div></div>').join('')+
 rows.map(e=>'<article class="activity-row"><time>'+h(e.date)+'</time><div><h3>'+h(e.title)+'</h3>'+sourceLink(e.url,'View dataset revision')+'</div></article>').join('');
 all('[data-change]').forEach(b=>b.onclick=()=>openProblem(byId.get(b.dataset.change)))
}
function drawHistory(){
 const evs=landmarks.flatMap(l=>l.events.map(e=>({...e,p:byKey.get(l.key)}))).sort((a,b)=>b.date.localeCompare(a.date));const years=[...new Set(evs.map(e=>e.year))].sort((a,b)=>a-b);let idx=years.findLastIndex(y=>y<=activityYear);if(idx<0)idx=0;
 $('#feed').innerHTML='<div class="year-scale"><label for="time-range">History through</label><output id="time-year">'+years[idx]+'</output><input id="time-range" type="range" min="0" max="'+(years.length-1)+'" value="'+idx+'" aria-label="Last milestone year"><button class="control" id="play-history">Play history</button></div><div id="event-list"></div>';
 const update=()=>{idx=+$('#time-range').value;activityYear=years[idx];$('#time-year').textContent=activityYear;$('#event-list').innerHTML=evs.filter(e=>e.year<=activityYear).map(e=>'<article class="activity-row"><time>'+h(e.date)+'</time><div><h3>'+h(e.title)+'</h3><p>'+h(e.detail)+'</p><button class="text-link" data-event-id="'+h(e.p.id)+'">'+h(e.p.title)+'</button></div><a target="_blank" rel="noopener noreferrer" href="'+h(safeURL(e.url))+'" aria-label="Open milestone source">'+icon('external')+'</a></article>').join('');all('[data-event-id]').forEach(b=>b.onclick=()=>openProblem(byId.get(b.dataset.eventId)))};
 $('#time-range').oninput=update;const play=$('#play-history');play.onclick=()=>{if(play.dataset.playing){clearInterval(playTimer);delete play.dataset.playing;play.textContent='Play history';return}if(idx===years.length-1){$('#time-range').value=0;update()}play.dataset.playing='1';play.textContent='Pause';playTimer=setInterval(()=>{if(idx>=years.length-1){play.click();return}$('#time-range').value=idx+1;update()},900)};update()
}
function watchConnectionReleases(){
 if(!/^https?:$/.test(location.protocol))return;
 let lastCheck=Date.now(),checking=false;
 const canUpdate=()=>!document.hidden&&tourPanel.hidden&&!selected&&relationshipPanel.hidden;
 const fresh=async name=>{
  const response=await fetch('data/'+name+'.json',{cache:'no-cache',signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw Error(response.status);
  return response.json();
 };
 const check=async()=>{
  if(!canUpdate()||checking||Date.now()-lastCheck<60000)return;
  checking=true;lastCheck=Date.now();
  try {
   const feed=await fresh('connection-release');
   if(!Array.isArray(feed.pairs)||JSON.stringify(feed)===JSON.stringify(releaseFeed))return;
   const pairs=await fresh('connections');
   if(!canUpdate()||pairs.length!==feed.catalogCount)return;
   const index=indexAtlasConnections(problems,pairs,safeURL);
   if(!feed.pairs.every(([a,b])=>byId.has(a)&&byId.has(b)&&index.get(problemKey(byId.get(a)))?.has(problemKey(byId.get(b)))))return;
   releaseFeed=feed;catalogPairs=pairs;connectionIndex=index;indexTour();
   if(view==='connections')showConnections();
   if(view==='next')showResearch();
   miss('The atlas has a new connection update.');
  }catch{/* Keep the last complete edition if the network is unavailable. */}
  finally{checking=false}
 };
 document.addEventListener('visibilitychange',check);
 window.addEventListener('focus',check);
 setInterval(check,300000);
}
function upstream(){
 if(!('Worker' in window))return;
 try{worker=new Worker('./data/updater.mjs',{type:'module'});worker.onmessage=e=>{const m=e.data;
 if(m.type==='catalog'&&m.catalog?.metadata?.revision&&m.catalog.metadata.revision!==metadata?.revision){changes=m.changes||[];replaceCatalog(m.catalog)}
 if(m.type==='detail'){const fn=detailRequests.get(m.requestId);if(fn){detailRequests.delete(m.requestId);fn(m.detail)}}
 if(m.type==='status'){syncStatus=m;if(view==='activity'&&activityTab==='releases')drawReleases()}
 };worker.onerror=()=>{syncStatus={state:'offline'}};const check=()=>worker.postMessage({type:'start',metadata:bundled});check();setInterval(check,24*60*60*1000)
 }catch{syncStatus={state:'offline'}}
}
function replaceCatalog(data){
 clearRelationship();const old=graph,camera={cx:old.cx,cy:old.cy,z:old.z},oldnode=$('#graph'),newCanvas=oldnode.cloneNode(false);oldnode.replaceWith(newCanvas);$('#map-labels').replaceChildren();old.destroy?.();graph=null;selected=null;install(data);
 if(field&&!currentFields().includes(field))field='';graph.setFilter(field,status);graph.lens=lens;if(!selected&&tourPanel.hidden)graph.go(camera.cx,camera.cy,camera.z);showCounts();miss('A new catalog revision is available in the atlas.')
}
async function boot(){try{const [data,curated,pairs,feed,model,histories,reviewed,extra]=await Promise.all([ensureJson('data/catalog.json'),ensureJson('landmarks.json'),ensureJson('data/connections.json'),ensureJson('data/connection-release.json').catch(()=>({pairs:[]})),ensureJson('data/semantic.json').catch(()=>null),ensureJson('data/proof-histories.json').catch(()=>[]),ensureJson('data/findings.json'),loadSupplement().catch(()=>null)]);supplement=extra;findings=indexFindings(reviewed.events);proofHistories=histories;semanticEdition=model;releaseFeed=feed;bundled=data.metadata;landmarks=curated;catalogPairs=pairs;install(data);upstream();observeProofs();watchConnectionReleases()}catch(e){console.error('Atlas load failed',e);$('#coverage').textContent='The catalog could not be loaded.';$('#empty-map').hidden=false;$('#empty-map').innerHTML='<h2>Atlas unavailable</h2><button class="control" id="retry-load">Retry</button>';$('#retry-load').onclick=()=>location.reload()}}
boot();
