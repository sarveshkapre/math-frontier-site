export const categoryLabels={resolution:'Resolution',bound:'Tighter bound',case:'Proved case',proof:'Proof update',review:'Claim under review'};

function eventDate(event) {
  if (event.date) return new Date(event.date + 'T00:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
  return event.year ? String(event.year) : 'Date unknown';
}

export function indexFindings(events) {
  const index=new Map();
  for (const e of events) for (const record of e.records) {
    if (!index.has(record.id)) index.set(record.id,[]);
    index.get(record.id).push({event:e,record});
  }
  for (const group of index.values()) group.sort((a,b)=>(b.event.date||String(b.event.year||'')).localeCompare(a.event.date||String(a.event.year||'')));
  return index;
}

// Respect a newer upstream resolution or a changed statement. Only reviewed, matching records get an override.
export function applyFindingStatus(problem, findings, unchanged, incomingStatus) {
  if (!unchanged) return;
  const review = findings?.find(f=>f.record.status);
  if (!review) return;
  const status=review.record.status==='Proved'?'Solved':review.record.status;
  if (['Solved','Disproved'].includes(incomingStatus) && incomingStatus!==status) return;
  problem.status=status;
}

export function findingsMarkup(findings, byId, {h,sourceLink,problemURL}) {
  if (!findings?.length) return '';
  const cards=findings.map(({event,record})=>{
    const next=(event.next||[]).filter(n=>['Open','Partial'].includes(byId.get(n.id)?.status)).map(n=>
      '<p class="finding-next">'+(n.id===record.id?'':'<a href="'+h(problemURL(byId.get(n.id)))+'">'+h(byId.get(n.id).title)+'</a> · ')+h(n.reason)+'</p>').join('');
    return '<div class="known-result"><small>'+h(categoryLabels[event.category])+' · '+h(eventDate(event))+'</small><h4>'+h(event.title)+'</h4><p>'+h(record.note||event.summary)+'</p><div class="finding-sources">'+event.sources.map(s=>sourceLink(s.url,s.title)).join('')+'</div>'+(next?'<h5>What to try next</h5>'+next:'')+'</div>';
  });
  return '<section class="drawer-section"><h3>What’s known?</h3>'+cards.join('')+'</section>';
}
