export const normalize=t=>String(t||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const stop=new Set('a an the on to of in with for me my any what which show find give that are is has have can could i we this some about suitable research mathematical problems problem conjectures theorem all recently closed open unsolved resolved established solved partial partially proven proved disproved counterexamples counterexample computational computation experiments experiment experimentation enumerable finite search test computationally tractable weekend based under after before since introduced from as using whose this related and at or'.split(' '));
const groups=[['color','colour','coloring','colouring','chromatic'],['prime','primes','primality'],['graph','graphs','graphical'],['tree','trees'],['sat','satisfiability'],['complexity','complexities'],['algorithm','algorithms','algorithmic'],['geometry','geometric','geometrical'],['topological','topology'],['cubical','cubic'],['number','numbers'],['algebra','algebraic'],['logic','logical'],['integer','integers','diophantine'],['curve','curves'],['erdos','erdős']];
const synonyms=new Map();for(const g of groups)for(const w of g)synonyms.set(w,g);
export function indexSearch(p){p._id=normalize(p.id);p._title=normalize(p.title+' '+(p.landmark?.aliases||[]).join(' '));p._titleTokens=' '+p._title+' ';p._topics=normalize([p.field,...p.topics,p.collection||''].join(' '));p._body=normalize(p.statement+' '+p.summary+' '+(p.landmark?.opportunity?.task||'')+' '+(p.author||'')+' '+p.id)}
// Let the map render first. A query can index any records the idle pass has not reached.
export function warmSearch(records){
 let cursor=0,cancelled=false;
 const schedule=globalThis.requestIdleCallback?.bind(globalThis)||((fn)=>setTimeout(fn,16));
 function step(deadline){
  if(cancelled)return;
  const end=performance.now()+3;
  while(cursor<records.length&&performance.now()<end&&(!deadline||deadline.timeRemaining()>1)){
   const p=records[cursor++];if(p._title===undefined)indexSearch(p);
  }
  if(cursor<records.length)schedule(step);
 }
 schedule(step);return ()=>{cancelled=true};
}
export function rank(problems,query){
 const q=normalize(query),year=q.match(/\b(before|after|since) (\d{4})\b/);
 const status=/\b(disproved|counterexamples?|refuted)\b/.test(q)?['Disproved']:/\b(partial|partially)\b/.test(q)?['Partial']:/\b(closed|resolved)\b/.test(q)?['Solved','Disproved','Resolved']:/\b(solved|proved|proven)\b/.test(q)?['Solved']:/\b(open|unsolved)\b/.test(q)?['Open','Partial']:null;
 const compute=/computational experiment|computationally tractable|enumerat|finite search|test this weekend|using a computer/.test(q);
 let words=[...new Set(q.split(' ').filter(w=>w&&!stop.has(w)&&(!year||w!==year[2])))];if(compute)words=words.filter(w=>!['space','computer','computerized'].includes(w));const results=[];
 for(const p of problems){if(status&&!status.includes(p.status))continue;if(year&&(!p.year||(year[1]==='before'?p.year>=+year[2]:year[1]==='since'?p.year<+year[2]:p.year<=+year[2])))continue;if(compute&&!p.landmark?.opportunity)continue;
  if(p._title===undefined)indexSearch(p);
  const exact=q&&(p._title.includes(q)||p._id===q);let found=0,score=exact?54:0;
  for(const word of words){const forms=synonyms.get(word)||[word];let a=0;for(const w of forms){const term=w===word?1:.84;if(p._titleTokens.includes(' '+w+' '))a=Math.max(a,14*term);else if(p._title.includes(w))a=Math.max(a,8*term);if(p._topics.includes(w))a=Math.max(a,7*term);if(p._body.includes(w))a=Math.max(a,2.8*term)}if(a){found++;score+=a}}
  if(words.length&&!exact&&found<Math.max(1,Math.ceil(words.length*.62)))continue;
  score+=found*5+(p.landmark?3:0)+(p.id.startsWith('MPP-')?1:0);results.push({p,score})
 }
 return results.sort((a,b)=>b.score-a.score||Number(!!b.p.landmark)-Number(!!a.p.landmark)).map(x=>x.p)
}
