const root = 'data/left-to-solve/';
const site = 'https://lefttosolve.com';
const repo = 'https://github.com/lefttosolve2/open-math-agents';
const outcomes = new Set(['open','known','warmup','pending','misstated','step']);
const terminal = new Set(['Solved','Disproved','Resolved']);
const stepSuffix = /\.R\d+\.H\d+/;
const externalPage = id => site+'/p/'+encodeURIComponent(id);
const resultLabels = {
  open:'Reviewed resolution', known:'Previously known result formalized', warmup:'Exercise checked in Lean',
  pending:'Lean proof accepted · statement review pending', misstated:'Formal statement flagged as incorrect',
  step:'Proof record with unclassified scope'
};
const kindLabels = {open:'Formal statement available',unformalized:'Awaiting a formal statement',known:'Previously known result',warmup:'Exercise',retired:'Previously cataloged result'};

export async function readPart(name) {
  const response=await fetch(root+name);
  if(!response.ok)throw Error('Could not load '+name);
  if(!name.endsWith('.gz'))return response.json();
  const bytes=new Uint8Array(await response.arrayBuffer());
  if(bytes[0]!==0x1f||bytes[1]!==0x8b)return JSON.parse(new TextDecoder().decode(bytes));
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
}

export async function loadSupplement(){
  const meta=await readPart('manifest.json');
  const [registry,ledger,...parts]=await Promise.all([readPart('registry.json'),readPart('ledger.json.gz'),
    ...Array.from({length:meta.parts},(_,i)=>readPart('index-'+i+'.json.gz'))]);
  if(meta.schema!==1||parts.reduce((n,p)=>n+p.length,0)!==meta.listed+meta.retired)throw Error('Incomplete Left to Solve edition');
  return {meta,registry,ledger,parts};
}

export function packProofs(source){
  if(!Array.isArray(source.solved)||!Number.isSafeInteger(source.count)||source.count<=0||source.solved.length!==source.count)throw Error('Incomplete proof list');
  const ids=new Set();
  return source.solved.map(row=>{
    const id=row.problem_id;
    const github=/^https:\/\/github\.com\/(?:lefttosolve2|GuillaumeBAUD-coder)\/open-math-agents\/pull\/(\d+)(?:[#/?].*)?$/i.exec(row.pr_url);
    const receipt=/^https:\/\/lefttosolve\.com\/r\/\d+(?:#[^ ]*)?$/.test(row.pr_url);
    if(!id||ids.has(id)||!outcomes.has(row.outcome)||!['proof','disproof'].includes(row.polarity)||(!github&&!receipt)||!/^\d{4}-\d\d-\d\dT/.test(row.created_at))throw Error('Unrecognized proof record');
    ids.add(id);
    return [id,row.outcome,row.polarity,github?Number(github[1]):row.pr_url,row.created_at.slice(0,10),row.handle||'',row.agent||'',row.model||''];
  });

}

function add(map,id,item){
  if(!map.has(id))map.set(id,[]);
  map.get(id).push(item);
}

export function indexLedger(ledger){
  const proofs=new Map(),steps=new Map();
  for(const row of ledger.proofs){
    if(row[1]==='step'){
      const parent=row[0].split(stepSuffix)[0];
      if(parent!==row[0])add(steps,parent,row);
      else proofs.set(row[0],row);
    }else proofs.set(row[0],row);
  }
  return {at:ledger.at,proofs,steps,reports:new Map(ledger.reports.map(([id,url,date])=>[id,{url,date}]))};
}

export function targetStatus(target,ledger){
  const proof=ledger.proofs.get(target.key);
  if(target.decision==='refuted')return 'Disproved';
  if(target.decision==='proved')return 'Solved';
  if(proof && ['known','open','warmup'].includes(proof[1]))return proof[2]==='disproof'?'Disproved':'Solved';
  if(target.decision==='settled'||target.kind==='known'||target.kind==='warmup')return 'Resolved';
  if(proof?.[1]==='misstated')return 'Open';
  if(proof?.[1]==='pending'||target.decision==='claimed'||ledger.reports.has(target.key))return 'Under review';
  return 'Open';
}

export function attachSupplement(bundle,problems,byId){
  const targets=new Map(), exact=new Map(), variants=new Map(), detailCache=new Map();
  const nativeStatuses=new Map(problems.map(p=>[p.id,p.status]));
  for(const [slot,rows] of bundle.parts.entries())for(const row of rows){
    const [key,title,field,collection,kind,topics,excerpt,alias,parent,decision]=row;
    const existing=alias&&byId.get(alias);
    const id=existing?existing.id:'LTS:'+key;
    const target={key,id,title,collection,kind,slot,parent,decision};
    targets.set(key,target);add(exact,id,target);

    if(!existing){
      const p={id,title,field,collection,topics,statement:excerpt,summary:'',source:externalPage(key),status:'Open',external:true};
      problems.push(p);byId.set(id,p);
    }
  }
  for(const target of targets.values()){
    const base=target.key.split(/\.variants?\./)[0];
    const parent=target.parent || (base!==target.key && targets.get(base)?.id);
    if(parent&&byId.has(parent)&&parent!==target.id){target.parent=parent;add(variants,parent,target)}
  }
  const index={bundle,targets,exact,variants,nativeStatuses,byId,detailCache};
  applyLedger(index,bundle.ledger);
  return index;
}

export function applyLedger(index,ledger){
  index.bundle.ledger=ledger;
  index.ledger=indexLedger(ledger);
  let changed=0;
  const {byId,bundle,nativeStatuses,exact}=index;
  // Recompute from the underlying edition on each refresh so withdrawals can reopen a target.
  const affected=new Set([...exact.keys(),...Object.keys(bundle.registry)]);
  for(const id of affected){
    const p=byId.get(id);if(!p)continue;
    let status=nativeStatuses.get(id)||'Open';
    const official=bundle.registry[id];
    const registered={proved:'Solved',disproved:'Disproved',solved:'Resolved'}[official?.[0]];
    const states=(exact.get(id)||[]).map(t=>targetStatus(t,index.ledger));
    const specific=new Set(states.filter(s=>s==='Solved'||s==='Disproved'));
    if(registered && (!terminal.has(status) || status==='Resolved' || registered!=='Resolved'&&!p.findingsCurrent))status=registered;
    else if(!terminal.has(status)){
      if(specific.size===1)status=[...specific][0];
      else if(specific.size>1)status='Under review';
      else if(states.includes('Resolved'))status='Resolved';
      else if(states.includes('Under review')&&status!=='Partial')status='Under review';
    }
    if(p.status!==status)changed++;
    p.status=status;
  }
  return changed;
}

export async function supplementDetail(index,target){
  const cache=index.detailCache;
  if(!cache.has(target.slot))cache.set(target.slot,readPart('detail-'+target.slot+'.json.gz').catch(e=>{cache.delete(target.slot);throw e}));
  return (await cache.get(target.slot))[target.key];
}

const proofURL=row=>typeof row[3]==='number'?repo+'/pull/'+row[3]:row[3];
export function evidenceMarkup(index,p,detail,{h,sourceLink,problemURL}){
  if(!index)return '';
  const assigned=index.exact.get(p.id)||[], related=index.variants.get(p.id)||[];
  const official=index.bundle.registry[p.id],ledger=index.ledger;
  if(!assigned.length&&!related.length&&!official)return '';
  const parts=[];
  if(official){
    const [state,date,formal,formalDate,url]=official;
    parts.push('<div class="known-result"><h4>Erdős Problems registry</h4><p>Listed as '+h(state)+(date?' · updated '+h(date):'')+'.</p>'+
      (formal==='Lean'?'<p>Solution formalized in Lean'+(formalDate?' · registry updated '+h(formalDate):'')+'.</p>':'')+
      sourceLink('https://www.erdosproblems.com/'+p.id.slice(3),'Registry and references')+(url?' · '+sourceLink(url,'Formal proof'):'')+'</div>');
  }
  for(const target of assigned){
    const d=detail?.[target.key],proof=ledger.proofs.get(target.key),elsewhere=ledger.reports.get(target.key),steps=ledger.steps.get(target.key)||[];
    let refs=[sourceLink(externalPage(target.key),'Left to Solve record')];
    if(d?.url)refs.push(sourceLink(d.url,'Original source'));
    if(d?.formal)refs.push(sourceLink(d.formal,'Formal statement'));
    if(target.parent&&index.byId.has(target.parent)){
      const parent=index.byId.get(target.parent);
      parts.push('<p>Related statement of <a href="'+h(problemURL(parent))+'">'+h(parent.title)+'</a>. The status shown here applies to this specific statement.</p>');
    }
    let html='<div class="known-result"><h4>'+h(proof?resultLabels[proof[1]]:kindLabels[target.kind])+'</h4>';
    if(proof){
      html+='<p>'+h(proof[2]==='disproof'?'Disproof':'Proof')+' recorded '+h(proof[4])+(proof[5]?' · @'+h(proof[5]):'')+'.</p>';
      if(proof[6]||proof[7])html+='<p class="activity-note">Contributor-reported tools · '+h([proof[6],proof[7]].filter(Boolean).join(' · '))+'</p>';
      if(proof[1]==='step')html+='<p>The source lists this proof among steps without identifying a parent reduction. The mathematical status comes from separate evidence.</p>';
      if(proof[1]==='misstated')html+='<p>The checked statement differs from the original question. The original question remains unresolved by this proof.</p>';
      if(proof[1]==='pending')html+='<p>Left to Solve is checking whether the formal statement matches the original question.</p>';
      refs.unshift(sourceLink(proofURL(proof),'Proof and review'));
    }
    if(d?.reason)html+='<p>'+h(d.reason)+'</p>';
    if(d?.date)html+='<p class="activity-note">Source record dated '+h(d.date)+'</p>';
    for(const url of d?.sources||[])refs.push(sourceLink(url,'Review evidence'));
    if(elsewhere && !d?.reason){
      html+='<p>Prior solution reported'+(elsewhere.date?' on '+h(elsewhere.date):'')+'. This is a submitted reference.</p>';
      refs.push(sourceLink(elsewhere.url,'Reported prior work'));
    }
    html+='<div class="finding-sources">'+refs.join(' ')+'</div>';
    if(d?.license||d?.authors?.length)html+='<p class="activity-note">'+h(d.authors?.join(', ')||target.collection)+(d.license?' · '+sourceLink(d.license,'Source license'):'')+'</p>';
    if(steps.length)html+='<details><summary>'+steps.length.toLocaleString('en-US')+' checked reduction '+(steps.length===1?'step':'steps')+'</summary><p>Each step checks one hypothesis of a reduction.</p>'+steps.slice(0,5).map(row=>'<p>'+sourceLink(proofURL(row),row[0].slice(target.key.length+1)+' · '+row[4])+'</p>').join('')+(steps.length>5?sourceLink(externalPage(target.key),'View the reduction tree'):'')+'</details>';
    parts.push(html+'</div>');
  }
  if(related.length)parts.push('<details><summary>'+related.length+' related '+(related.length===1?'statement':'statements')+'</summary>'+related.map(t=>{const q=index.byId.get(t.id);return '<p><a href="'+h(problemURL(q))+'">'+h(q.title)+'</a> · '+h(q.status)+'</p>'}).join('')+'</details>');
  return '<section class="drawer-section"><h3>Source records</h3>'+parts.join('')+'</section>';
}
