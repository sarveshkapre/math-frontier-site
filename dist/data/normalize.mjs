const topics = {
  "Graph coloring": "colou?r(?:ing|ability|able|ings)|chromatic",
  "Extremal graphs": "extremal graph|turán|turan",
  "Graph minors": "graph minor|minor.free",
  "Ramsey theory": "ramsey",
  "Graph cycles": "hamiltonian|cycles? in|girth",
  "Random graphs": "random graphs?|erd[oő]s.r[ée]nyi",
  "Finite search": "exhaustive search|brute.force search|computer search|finite search",
  "Computational complexity": "complexity class|np.complete|np.hard|polynomial time|polynomial.time",
  "Algorithms": "algorithm",
  "Circuits": "circuits?",
  "Prime numbers": "prime numbers?|primes|prime gaps?",
  "Additive combinatorics": "sumsets?|arithmetic progressions?|additive combinatorics",
  "Diophantine equations": "diophantine|integer solutions?",
  "Elliptic curves": "elliptic curves?",
  "Zeta functions": "zeta|riemann hypothesis",
  "Modular forms": "modular forms?|automorphic",
  "Finite groups": "finite group",
  "Subgroups": "subgroups?",
  "Group actions": "group action|acts freely|action of a group",
  "Representations": "representation",
  "Knots": "knots?|unknot",
  "Manifolds": "manifolds?",
  "Homology": "homolog(?:y|ical)|cohomolog",
  "Homotopy": "homotop",
  "Curvature": "curvature|curved space",
  "Convexity": "convex",
  "Metric spaces": "metric spaces?|hausdorff distance",
  "Polytopes": "polytop|polyhedr",
  "Tiling": "tilings?|tessellat",
  "Spectral theory": "spectr(?:al|um)|eigenvalues?",
  "Harmonic analysis": "fourier|harmonic analysis",
  "Banach spaces": "banach",
  "Random processes": "stochastic|brownian|random walks?|martingale",
  "Differential equations": "differential equations?|navier.stokes",
  "Ergodic theory": "ergodic|entropy",
  "Algebraic varieties": "variet(?:y|ies)|schemes?",
  "Forcing": "forcing|large cardinal"
};
const patterns = Object.entries(topics).map(([topic,pattern]) => [topic,new RegExp(pattern,'i')]);
const statuses={open:'Open',partially_solved:'Partial',solved:'Solved',disproved:'Disproved',under_review:'Under review'};
const boilerplateTags=new Set(['owr','aim','oberwolfach-reports','erdos-problems','lean','open','solved']);
const clean=value=>typeof value==='string' ? value.replaceAll('&amp;','&').replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&quot;','"').replaceAll('&#39;',"'").replaceAll('\u0000','').replace(/\s+/g,' ').trim() : '';
function excerpt(value,size) {
  if(value.length<=size) return value;
  const slice=value.slice(0,size);
  const boundary=slice.lastIndexOf(' ');
  return (boundary>0?slice.slice(0,boundary):slice).replace(/[.,;:]+$/,'')+'…';
}
function sourceLinks(record,background) {
  const result=[],seen=new Set();
  function add(input,label) {
    if(typeof input!=='string' || !/^https?:\/\//i.test(input)) return;
    try {
      const url=input.trim(), parsed=new URL(url);
      if(parsed.username || parsed.password || seen.has(url)) return;
      result.push({url,label:clean(label)||parsed.hostname});
      seen.add(url);
    } catch {}
  }
  add(record.source_url,record.source||'Original source');
  for(const item of record.literature_sources||[]) add(item?.url,item?.label);
  for(let url of background.match(/https?:\/\/[^\s<>\]\[\\]+/gi)||[]) {
    url=url.replace(/[.,;:]+$/,'');
    while(url.endsWith(')') && url.split(')').length>url.split('(').length) url=url.slice(0,-1);
    add(url);
  }
  add('https://www.unsolvedmath.com/problems/'+encodeURIComponent(record.id),'UnsolvedMath record');
  return result;
}
function topicLabels(record,statement) {
  const text=record.title+' '+statement;
  const labels=patterns.filter(([,pattern])=>pattern.test(text)).map(([label])=>label);
  const seen=new Set(labels.map(label=>label.toLowerCase()));
  for(const tag of record.tags||[]) {
    if(typeof tag!=='string' || boilerplateTags.has(tag.toLowerCase()) || /[:\d]/.test(tag)) continue;
    const value=tag.replaceAll('-',' ').trim();
    if(value && !seen.has(value.toLowerCase())) {
      labels.push(value.charAt(0).toUpperCase()+value.slice(1));
      seen.add(value.toLowerCase());
    }
  }
  return labels.slice(0,6);
}
const encoder = new TextEncoder();
export function semanticSignature(title, field, topics, statement) {
  // An edition compatibility check over the full model inputs. A status update
  // leaves the geometry valid, including when a recorded open problem is solved.
  const bytes = encoder.encode(JSON.stringify([title, field, topics, statement]));
  let hash = 2166136261;
  for (const byte of bytes) hash = Math.imul(hash ^ byte, 16777619);
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function normalizeCatalog(raw,metadata) {
  if(!Array.isArray(raw)||!raw.length) throw new Error('Empty upstream collection');
  const records=[],buckets=[],seen=new Set(),fields=new Set(),statusCounts={};
  for(const record of raw) {
    if(record.published!==true) continue;
    const id=record.problem_number,field=clean(record.category?.display_name),title=clean(record.title);
    const statement=clean(record.statement), background=record.background||'';
    const summary=clean(record.literature_assessment)||clean(background.split('<!--')[0]);
    const references=sourceLinks(record,background),review=record.status_review||{};
    let status=statuses[record.status];
    if(status==='Solved' && /^disproved\b/i.test(review.maintainer_status||'')) status='Disproved';
    if(typeof id!=='string'||!id||seen.has(id)||!title||!statement||!field||!status)
      throw new Error('Unrecognized or duplicate upstream record');
    const reviewed=record.literature_checked_at||review.checked_at||background.match(/Literature review \(checked (\d{4}-\d{2}-\d{2})\)/)?.[1];
    const bucket=Math.floor(records.length/180);
    const topics = topicLabels(record,statement);
    records.push({id,title,field,status,statement:excerpt(statement,235),summary:excerpt(summary,180),
      year:Number.isInteger(record.proposed_year)?record.proposed_year:null,author:clean(record.proposed_by)||null,
      source:references[0].url,topics,semanticSignature:semanticSignature(title,field,topics,statement),collection:record.set?.display_name||null,
      updated:record.updated_at?.slice(0,10)||null,reviewed:reviewed?.slice(0,10)||null,bucket});
    const detail={statement,summary,references};
    if(review.maintainer_status) detail.maintainerStatus=clean(review.maintainer_status);
    if(review.evidence) detail.reviewEvidence=clean(review.evidence).replaceAll('_',' ');
    if(record.solution_reference) detail.solutionReference=clean(record.solution_reference);
    if(!buckets[bucket]) buckets[bucket]=Object.create(null);
    buckets[bucket][id]=detail;
    seen.add(id); fields.add(field);statusCounts[status]=(statusCounts[status]||0)+1;
  }
  if(!records.length) throw new Error('No published records in upstream release');
  return {catalog:{metadata:{...metadata,count:records.length,statusCounts},fields:[...fields].sort(),problems:records},buckets};
}
export const source='https://huggingface.co/datasets/ulamai/UnsolvedMath';
export function metadataFor({version,releaseDate,revision,sha256}) {
  return {source:'UnsolvedMath by ulam.ai',version,releaseDate,license:'CC BY 4.0',
    licenseUrl:'https://creativecommons.org/licenses/by/4.0/',url:source,revision,sha256,
    attribution:'Adapted from UnsolvedMath by ulam.ai under CC BY 4.0. Math Frontier filters published records, indexes topics, and condenses descriptions for browsing.'};
}
export function changesBetween(before,after) {
  const old=new Map(before.problems.map(p=>[p.id,p])), changed=[], added=[], removed=[];
  for(const p of after.problems) {
    const prior=old.get(p.id);
    if(!prior) added.push(p.id);
    else if(prior.status!==p.status) changed.push({id:p.id,from:prior.status,to:p.status});
    old.delete(p.id);
  }
  removed.push(...old.keys());
  return {from:before.metadata.revision,to:after.metadata.revision,date:after.metadata.releaseDate,added,removed,changed};
}
