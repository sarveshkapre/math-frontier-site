export const knownResults = new Map([
  ['EP-1084', {
    summary: 'Arrange identical coins on a table so their interiors do not overlap. What is the greatest number of pairs that can touch? The same question makes sense for balls in higher dimensions.',
    sections: [
      {
        heading: 'Proved in 2D',
        text: 'In 1974, Heiko Harborth found the exact maximum for any number of coins $n\\ge 2$. Round $3n-\\sqrt{12n-3}$ down to the nearest integer. For seven coins the answer is 12. Place six around a seventh and count six contacts with the center and six around the ring.',
        url: 'https://www.e-periodica.ch/view/edm-001/1974/29/20',
        label: 'Read Harborth’s proof (pp. 14–15)'
      },
      {
        heading: 'Still open in 3D',
        text: 'Stack equal balls so that as many pairs as possible touch. Upper and lower bounds are known. Finding the exact maximum for every number of balls remains open even in three dimensions.',
        url: 'https://www.erdosproblems.com/1084',
        label: 'See the open problem'
      },
      {
        heading: 'Checked in Lean',
        text: 'Genbox formalized an earlier result of Erdős. In the plane, the number of contacts falls short of $3n$ by at least a constant times $\\sqrt n$. This proof establishes an upper bound. Harborth’s proof above also shows how many contacts can actually be attained.',
        url: 'https://github.com/GuillaumeBAUD-coder/open-math-agents/blob/900b7f828bd8ad59ed0292a45d6674bb07131508/proofs/Erdos1084.erdos_1084.variants.upper_d2.lean#L332',
        label: 'Read the Lean proof of the upper bound'
      }
    ]
  }]
]);

export function researchIndex(model, revision, records) {
  if (!model || !revision || !model.revision || model.schema !== 1) return null;
  const {ids, positions, neighbors, concepts, signatures} = model;
  const sameEdition = model.revision === revision;
  if (![ids, positions, neighbors, concepts].every(Array.isArray) ||
      positions.length !== ids.length || neighbors.length !== ids.length) return null;
  if (sameEdition && ids.length !== records.size) return null;
  if (!sameEdition && (!Array.isArray(signatures) || signatures.length !== ids.length)) return null;
  if (new Set(ids).size !== ids.length) return null;
  const rows = new Map(), coordinates = new Map();
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i], point = positions[i], problem = records.get(id);
    if (!problem) {
      if (sameEdition) return null;
      continue;
    }
    if (!sameEdition) {
      const signature = signatures[i];
      const curated = signature === null && problem.bucket == null && problem.landmark?.key && id === 'landmark-' + problem.landmark.key;
      const unchanged = typeof signature === 'string' && /^[0-9a-f]{8}$/.test(signature) && signature === problem.semanticSignature;
      if (!curated && !unchanged) continue;
    }
    rows.set(id, i);
    if (Array.isArray(point) && point.length === 2 && point.every(value => Number.isFinite(value) && Math.abs(value) <= 1)) coordinates.set(id, point);
  }
  return rows.size ? {ids, rows, coordinates, neighbors, concepts} : null;
}

export async function comparisonStatement(problem, getDetail) {
  if (problem.bucket != null) {
    const detail = await getDetail(problem).catch(() => null);
    if (detail?.statement) return {label:'Full catalog statement', text:detail.statement, complete:true};
  }
  if (problem.landmark?.statement && !problem.newCatalogStatus) return {label:'Landmark statement', text:problem.landmark.statement, complete:problem.bucket == null};
  return {label:'Indexed excerpt', text:problem.statement || problem.summary || '', complete:false};
}

export function applyLandmark(problem, landmark, sameEdition, originalStatus) {
  problem.newCatalogStatus = problem.bucket != null && !sameEdition && problem.status !== originalStatus;
  problem.landmark = problem.newCatalogStatus ? {...landmark, opportunity:null} : landmark;
  if (!problem.newCatalogStatus) problem.status = landmark.status;
  problem.title = landmark.title;
  problem.year = landmark.year ?? problem.year;
  problem.topics = [...new Set([...problem.topics, ...landmark.topics])];
}

export function researchLeads(origin, connections, index, records) {
  const unresolved = target => target && (target.status === 'Open' || target.status === 'Partial');
  const documented = connections.filter(link => unresolved(link.target));
  const seen = new Set([origin.id, ...connections.map(link => link.target.id)]);
  const inferred = [];
  const row = index?.neighbors[index.rows.get(origin.id)];
  for (const candidate of Array.isArray(row) ? row : []) {
    if (!Array.isArray(candidate)) continue;
    const [targetRow, score, terms] = candidate;
    const target = records.get(index.ids[targetRow]);
    if (!unresolved(target) || !index.rows.has(target.id) || seen.has(target.id) || !Number.isFinite(score) || score <= 0 || !Array.isArray(terms)) continue;
    const shared = [...new Set(terms.map(i => index.concepts[i]).filter(term => typeof term === 'string' && term.length))];
    if (!shared.length) continue;
    seen.add(target.id);
    inferred.push({target, score, shared});
  }
  inferred.sort((a, b) => b.score - a.score);
  return {documented, inferred};
}
