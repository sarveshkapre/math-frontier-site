"""Build the offline atlas text-neighbor index. Requires Python 3 and NumPy.

Run from any directory: python3 scripts/build_semantic.py
The output contains coordinates, catalog IDs, and shared terms only.
"""
from collections import Counter, defaultdict
import json
import math
from pathlib import Path
import re
import tempfile
import unicodedata

import numpy as np


ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'dist' / 'data'
KNOWN_IDS = {
    'p-vs-np': 'MPP-001', 'riemann-hypothesis': 'MPP-002', 'navier-stokes': 'MPP-004',
    'birch-swinnerton-dyer': 'MPP-005', 'hadwiger-conjecture': 'GT-001',
    'graceful-tree': 'GT-003', 'hadwiger-nelson': 'AMR-038-0003',
    'hedetniemi-conjecture': 'OPG-806', 'erdos-discrepancy': 'EP-67', 'erdos-szekeres': 'EP-107',
}
STOP = set('''a about above across after again against all allow allows almost along already also among an
and another any apart appear are around as ask asked asking asks assume assuming at available be because
become been before below between both but by can case cases certain characterize choose clarify classically
comes consider considered construct could defined definition definitions define depending described determine
determined determining did do does done due during each either else enough equal equals equivalent etc
even every exactly example examples exist existence existing exists explicitly fact false family families
find first following follows for form former found from general generally generalize generalization get give
given gives good had has have having here hence hold holds how however iff if implies in include including
indeed instead into introduce introduced is it its itself just know known last latter least left let lets
like list look made make many may means might more most much must namely natural necessarily necessary need
new next no non note now number obtain obtained of often on once one only open or other otherwise our out
over pair particular particularly per possibly possible precisely previous problem problems proof prove proved
proving provided put question questions rather recovered related remain remains require required respectively
result results right said same say says second see several shall should show shown similar simple simply since
so some special specify statement still study such sufficient suggest suppose supposed take takes than that
the their them themselves then theorem therefore there these they this those through thus to together too
true two under understand unknown up use used using usually various very via was way we well were what when
whenever where whether which while who whom whose why will with within without would write yes yet you your
conjecture conjectures conjectured conjecturing remark remarks section equation equations figure author paper
math mathbb mathcal mathrm mathbf mathfrak operatorname mathsf mathscr boldsymbol begin end array aligned
align left right big bigg bigl bigr quad qquad cdot cdots ldots dots frac dfrac tfrac equiv leq geq le ge
neq ne infty times lbrace rbrace langle rangle text textrm rm forall exists overline overrightarrow
rightarrow longrightarrow leftrightarrow mapsto subset subseteq supset cap cup colon backslash varepsilon
epsilon alpha beta gamma delta lambda omega theta sigma mu phi psi eta rho kappa varphi cdotp ldots
item frac underline upper lower bound bounds formula denotes denote finite every infinite specifically
kourovka notebook owr aim printed cited citedby source supplement exercise original item numbered numbering
recovered edited list pdf page pages summary statement unresolved status footnote extraction sketch details
respect respectivelly additionally known corresponding suitable analogous questioner'''.split())
BROAD = set('''set sets group groups graph graphs function functions space spaces algebra algebras manifold
manifolds theory map maps order integer integers sequence sequences element elements point points operator
operators time constant constants general fixed version condition conditions construction constructions
property properties bound bounds degree degrees size types type finite maximal minimal homogeneous maximum
minimum arbitrary system systems class classes polynomial polynomials dimension dimensions object objects
value values field fields zero number numbers homomorphism homomorphisms positive negative real complex
large small smallest largest bounded upper lower matrix matrices smooth connected compact natural unique
closed infinite continuous discrete related relation relations linear determine existence variational
topological algebraic geometric invariant invariants assume equation equations group subgroup subgroups
sufficient characteristic algebraic numeric local global nontrivial defined analogous length'''.split())
IGNORED_TAGS = {'research programme', 'finite search', 'millennium prize', 'other', 'unknown', 'open problem'}
SPELLING = {'colour': 'color', 'colours': 'colors', 'colouring': 'coloring', 'colourings': 'coloring',
            'colorings': 'coloring', 'colourable': 'colorable', 'colourability': 'colorability',
            'factorisation': 'factorization', 'factorisations': 'factorization',
            'factorizations': 'factorization', 'neighbour': 'neighbor', 'neighbours': 'neighbors',
            'generalised': 'generalized', 'normalised': 'normalized', 'optimisation': 'optimization'}
# Fold grammatical variants so "minor" and "minors" count as one piece of evidence.
INFLECTIONS = (
    "algorithms:algorithm vertices:vertex trees:tree graphs:graph primes:prime "
    "groups:group subgroups:subgroup manifolds:manifold surfaces:surface knots:knot "
    "zeros:zero zeroes:zero curves:curve fields:field integers:integer "
    "problems:problem powers:power subsets:subset sequences:sequence sums:sum "
    "equations:equation solutions:solution exponents:exponent minors:minor "
    "colors:color spaces:space numbers:number sets:set functions:function operators:operator "
    "polynomials:polynomial paths:path maps:map matrices:matrix permutations:permutation "
    "representations:representation dimensions:dimension processes:process "
    "varieties:variety classes:class categories:category intervals:interval polytopes:polytope "
    "types:type models:model spectra:spectrum rings:ring edges:edge cycles:cycle "
    "factors:factor forms:form objects:object lattices:lattice norms:norm "
    "invariants:invariant points:point fibers:fiber fibrations:fibration "
    "colours:color labels:labeling labeling:labeling labelling:labeling "
    "labelled:labeling labeled:labeling labelings:labeling labellings:labeling "
    "bijective:bijection bijectively:bijection bijections:bijection "
    "bounds:bound generators:generator").split()
SPELLING.update(item.split(':') for item in INFLECTIONS)
STOP.difference_update({'finite', 'infinite', 'family', 'upper', 'lower', 'bound', 'number',
                        'equation', 'form', 'case'})
STOP.update("formally lvert rvert vert lVert rVert biggl biggr sqrt stackrel mathrel fbox "
            "four five fifth third fourth sixth seven eighth first second six three ninth "
            "finitely footnote thispage emph textit textbf textsc displaystyle phantom "
            "zz qq bf hspace vspace footnotesize phantom noindent texorhtml etc".lower().split())
BROAD.update("free instance instances small case hypothesis formally generalization example "
             "empty sum positive solution exponent color loopless proof certificate graph "
             "historical holds lower bound problem Erdős normalized finite infinity argument "
             "λ parameter corresponding arbitrary obtained possible admits contains contain "
             "group member having explicitly illustrates classification property follows "
             "further complete degree single above formal question generality".lower().split())
AMBIGUOUS_NAMES = {'fermat', 'erdos', 'riemann', 'hadwiger', 'hilbert', 'ramsey', 'cauchy',
                   'weyl', 'serre', 'cartan', 'green', 'gauss', 'godel', 'grothendieck',
                   'navier', 'stokes', 'catalan', 'dirichlet', 'euler', 'schur', 'pontryagin'}
SUPERSCRIPT = re.compile(r'([a-zA-Z])([⁰¹²³⁴⁵⁶⁷⁸⁹ⁿ]+)')
POWER_SUM_EQUATION = re.compile(r'[a-z]\s*\^\s*\{?[a-z0-9]+\}?\s*\+\s*[a-z]\s*\^\s*\{?[a-z0-9]+\}?\s*=\s*[a-z]\s*\^\s*\{?[a-z0-9]+\}?')
MATH_NAMES = {'pi': 'π', 'ell': 'ℓ', 'zeta': 'zeta', 'sat': 'SAT', 'np': 'NP', 'pde': 'PDE', 'fermat': 'Fermat', 'catalan': 'Catalan',
              'riemann': 'Riemann', 'erdos': 'Erdős', 'ramsey': 'Ramsey', 'fourier': 'Fourier',
              'hilbert': 'Hilbert', 'banach': 'Banach', 'hadwiger': 'Hadwiger', 'galois': 'Galois',
              'dirichlet': 'Dirichlet', 'laplacian': 'Laplacian', 'sobolev': 'Sobolev',
              'schrodinger': 'Schrödinger', 'poincare': 'Poincaré', 'navier': 'Navier', 'stokes': 'Stokes'}
WORDS = re.compile(r"[a-z]+|[.,;:!?(){}\[\]0-9]", re.I)
GENERIC_TITLE = re.compile(r"^(?:kourovka notebook problem|kirby problem|erd[oőö]s problem\s*#)\s*\d|"
                           r".*[—–]\s*(?:problem|question|q|conjecture)\s*[#\d]", re.I)


def content_signature(record):
    payload = [record['title'], record['field'], record['topics'], record['statement']]
    raw = json.dumps(payload, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
    value = 2166136261
    for byte in raw:
        value = ((value ^ byte) * 16777619) & 0xffffffff
    return f'{value:08x}'


def load_records():
    catalog = json.loads((DATA / 'catalog.json').read_text())
    records = {p['id']: dict(p) for p in catalog['problems']}
    seen = set()
    for file in sorted((DATA / 'details').glob('*.json')):
        for key, detail in json.loads(file.read_text()).items():
            if key in seen or not detail.get('statement', '').strip():
                raise ValueError(f'Missing or duplicate full statement for {key}')
            seen.add(key)
            records[key]['statement'] = detail['statement']
    if seen != records.keys():
        raise ValueError('Detail shards do not cover the complete bundled catalog')
    for record in records.values():
        record['signature'] = content_signature(record)
    for landmark in json.loads((ROOT / 'dist' / 'landmarks.json').read_text()):
        key = KNOWN_IDS.get(landmark['key'], 'landmark-' + landmark['key'])
        p = records.setdefault(key, dict(landmark, id=key, statement='', topics=[]))
        p['title'] = landmark['title']
        p['status'] = landmark['status']
        p['statement'] = (p['statement'] + ' ' + landmark['statement']).strip()
        p['topics'] = sorted(set(p['topics']) | set(landmark['topics']))
    return catalog['metadata']['revision'], [records[k] for k in sorted(records)]


def ascii_text(text):
    text = unicodedata.normalize('NFKC', text).lower().replace('ζ', ' zeta ').replace('π', ' pi ')
    return ''.join(c for c in unicodedata.normalize('NFKD', text) if not unicodedata.combining(c))


def word_features(text):
    text = re.sub(r'https?://\S+|\[\d+(?:,\s*\d+)*\]', ' ', text)
    text = SUPERSCRIPT.sub(lambda m: m[1] + '^' + unicodedata.normalize('NFKC', m[2]), text)
    text = ascii_text(text)
    text = re.sub(r'\\(?:mathrm|mathbf|operatorname|mathcal|mathbb|text)\{([a-z]+)\}', r' \1 ', text)
    text = re.sub(r'\bp\s*(?:=|vs\.?|versus|equal(?:s)?)\s*np\b', ' pversusnp ', text)
    prev = ''
    out = Counter()
    if POWER_SUM_EQUATION.search(text):
        out['sum of powers equation'] = 4
    for word in WORDS.findall(text):
        word = SPELLING.get(word, word)
        if word in STOP or (len(word) <= 2 and word not in {'np','pi','lp'}) or len(word) > 30:
            prev = ''
            continue
        out[word] += 1
        if prev and prev != word:
            out[prev + ' ' + word] += 1
        prev = word
    return out


def feature_counts(record, field_names):
    title = record['title'] if not GENERIC_TITLE.match(record['title']) else ''
    counts = word_features(record['statement'])
    for term, n in word_features(title).items():
        counts[term] += n * 2.4
    for tag in sorted(set(record.get('topics', []))):
        term = ascii_text(tag.strip())
        if term in field_names or term in IGNORED_TAGS:
            continue
        # Topic metadata shares a vocabulary with the same phrase in prose.
        if term and len(term) < 65:
            canonical = ' '.join(SPELLING.get(w, w) for w in term.split())
            counts[canonical] += 2.1
    return counts


def texts_to_vectors(records):
    fields = {ascii_text(r['field']) for r in records}
    counts = [feature_counts(r, fields) for r in records]
    freq = Counter()
    for row in counts:
        freq.update(row.keys())
    n = len(records)
    vocab = sorted(term for term, df in freq.items() if df >= 2 and df <= max(3, .22 * n))
    index = {term: i for i, term in enumerate(vocab)}
    idf = {t: math.log((n + 1) / (freq[t] + 1)) + 1 for t in vocab}
    vectors, postings = [], defaultdict(list)
    for i, row in enumerate(counts):
        weighted = {index[t]: math.log1p(count) * idf[t] * (.45 if t in BROAD else 1)
                    for t, count in row.items() if t in index}
        norm = math.sqrt(sum(v * v for v in weighted.values())) or 1
        weighted = {k: v / norm for k, v in weighted.items()}
        vectors.append(weighted)
        for k, v in weighted.items():
            postings[k].append((i, v))
    inverse = {}
    for k, values in postings.items():
        ids, weights = zip(*values)
        inverse[k] = (np.array(ids, dtype=np.int32), np.array(weights, dtype=np.float32))
    return vocab, vectors, inverse


def best(ids, scores, limit):
    if len(ids) > limit:
        # Keep all ties at cutoff, then use catalog ID order to settle the tie.
        cutoff = np.partition(scores[ids], -limit)[-limit]
        ids = ids[scores[ids] >= cutoff]
    return ids[np.lexsort((ids, -scores[ids]))][:limit]


def readable(term):
    return ' '.join(MATH_NAMES.get(t, 'P versus NP' if t == 'pversusnp' else t) for t in term.split())


def explanation_root(word):
    if word in {'color', 'coloring', 'colorable', 'colorability', 'chromatic'}:
        return 'color'
    return word


MATH_PHRASES = {'sum free', 'polynomial time', 'polynomial space', 'complete graph', 'prime power',
                'number field', 'positive integer', 'complex plane', 'complex dimension', 'prime number',
                'polynomial degree', 'finite field', 'fixed point', 'zero sum'}
DISPLAY = {'sum free': 'sum-free', 'torsion free': 'torsion-free', 'triangle free': 'triangle-free'}
# Words that may disambiguate a statement during indexing but cannot explain
# why someone should investigate a particular pair.
EXPLANATION_GLUE = set('''not receive receives receiving does generate generated estimate estimates
estimated sufficiently large small sufficiently describe describes described determine determines
determined infinitely many finite distinct formulate admits requested suppose holds structure first
second higher dimensional includes include inclusion follows show shows necessary sufficient obtain
obtained suitable conclusion apply given related using since analogous includes moreover construct
exact exactness called corresponds form true valid hypothesis consequently statement upper lower
different difference considered comparing remainder respectively admits found method aim approach
previously previously published see contain contains having example directly answering answer
investigate maximum max min lim limit logarithm log pi ell var mid int rfloor lfloor floor rceil
lceil ceil left right binom prod sum leqslant geqslant leq geq gcd lcm chi tau epsilon theta
mod bmod pmod dot dots aut exp bar eq align inf sup dim dimker end matrix mathscr mathbb mathfrak
mathcal cases qquad mathrm prod rangle langle simeq cong forall bmatrix textstyle textsf
bf textnormal txt ldots cap cup tilde hat coeff circa approximately opposite bound bounded
unknown general arbitrary'''.split())


def reasons(vocab, a, b, statement_overlap):
    labels, used = [], set()
    has_compound = False
    text_support = False
    # Rank contributions to the dot product. Prefer an evidenced phrase to a
    # component word when their weights are comparable, e.g. "planar graph".
    shared = [(a[t] * b[t] * (1.5 if ' ' in vocab[t] else 1) * (1.5 if vocab[t] in statement_overlap else 1), vocab[t])
              for t in a.keys() & b.keys()]
    for _, term in sorted(shared, key=lambda item: (-item[0], item[1])):
        words = set(term.split())
        roots = {explanation_root(word) for word in words if word not in BROAD and word not in EXPLANATION_GLUE}
        if not roots and term in MATH_PHRASES:
            roots = {term}
        if not roots or roots & used or any(len(w) > 22 for w in words):
            continue
        text_support |= term in statement_overlap
        labels.append(DISPLAY.get(term, readable(term)))
        used.update(roots)
        has_compound |= len(words) > 1
        if len(labels) == 2:
            break
    # An isolated surname, ordinal or shared word does not support a lead.
    if not text_support or (not has_compound and (len(labels) < 2 or used <= AMBIGUOUS_NAMES)):
        return []
    return labels


def find_neighbors(records, vocab, vectors, inverse):
    n = len(records)
    fields = defaultdict(list)
    for i, r in enumerate(records):
        fields[r['field']].append(i)
    fields = {key: np.array(ids, dtype=np.int32) for key, ids in fields.items()}
    all_ids = np.arange(n, dtype=np.int32)
    unresolved = np.array([r['status'] in {'Open', 'Partial'} for r in records])
    open_only = np.array([r['status'] == 'Open' for r in records])
    # Don't recommend another record containing the identical question, even if its ID differs.
    statements = [re.sub(r'\W+', '', ascii_text(r['statement'])) for r in records]
    titles = [re.sub(r'\W+', '', ascii_text(r['title'])) for r in records]
    texts = []
    for record in records:
        title = '' if GENERIC_TITLE.match(record['title']) else record['title']
        texts.append(set(word_features(record['statement'])) | set(word_features(title)))
    local, neighbors, concepts, concept_index = [], [], [], {}
    for i, r in enumerate(records):
        scores = np.zeros(n, dtype=np.float32)
        for term, a in vectors[i].items():
            ids, weights = inverse[term]
            scores[ids] += weights * a
        scores[i] = -1
        own = fields[r['field']]
        near = best(own[scores[own] > .001], scores, 14)
        local.append([(int(j), float(scores[j])) for j in near])
        candidates = all_ids[scores >= .14]
        general = best(candidates, scores, 22)
        pending = best(candidates[unresolved[candidates]], scores, 30)
        opened = best(candidates[open_only[candidates]], scores, 28)
        selected = {}
        for bucket, target_count in ((general, 4), (pending, 4), (opened, 3)):
            kept = 0
            for idx in bucket:
                j = int(idx)
                if statements[i] == statements[j] or titles[i] == titles[j]:
                    continue
                if j in selected:
                    kept += 1
                else:
                    labels = reasons(vocab, vectors[i], vectors[j], texts[i] & texts[j])
                    if not labels:
                        continue
                    label_ids = []
                    for label in labels:
                        if label not in concept_index:
                            concept_index[label] = len(concepts)
                            concepts.append(label)
                        label_ids.append(concept_index[label])
                    selected[j] = [j, round(1000 * float(scores[j])), label_ids]
                    kept += 1
                if kept == target_count:
                    break
        neighbors.append(sorted(selected.values(), key=lambda v: (-v[1], v[0])))
    return fields, local, neighbors, concepts


def project_field(field_ids, local):
    """Seed a graph diffusion, then refine neighbors against sampled repulsive pairs."""
    n = len(field_ids)
    if n < 2:
        return np.zeros((n, 2))
    rng = np.random.default_rng(138705)
    own = {int(j):i for i, j in enumerate(field_ids)}
    indices = np.tile(np.arange(n)[:, None], (1, 14))
    weights = np.zeros((n, 14))
    for i, doc in enumerate(field_ids):
        for k, (j, strength) in enumerate(local[doc]):
            indices[i, k] = own[j]
            weights[i, k] = strength ** 1.6
        if weights[i].sum() == 0:
            weights[i, 0] = 1
    weights /= weights.sum(axis=1)[:, None]
    xy = rng.normal(size=(n, 2))
    for _ in range(16):
        xy = .4 * xy + .6 * (xy[indices] * weights[:, :, None]).sum(axis=1)
        xy -= xy.mean(axis=0)
        xy /= np.maximum(xy.std(axis=0), 1e-6)
    xy = np.clip(xy, -4, 4)
    # Optimize short-range structure within field anchors; global lengths have no unit.
    row = np.arange(n)
    cdf = np.cumsum(weights, axis=1)
    for epoch in range(350):
        step = .48 * (1 - .85 * epoch / 350)
        pos = indices[row, (cdf < rng.random((n, 1))).sum(axis=1).clip(0, 13)]
        neg = rng.integers(0, n, size=(n, 4))
        delta = xy[pos] - xy
        attract = delta / (1 + (delta * delta).sum(axis=1)[:, None])
        delta = xy[:, None, :] - xy[neg]
        dsq = (delta * delta).sum(axis=2)
        repel = np.clip(delta / ((.12 + dsq) * (1 + dsq))[:, :, None], -2, 2)
        change = attract + repel.sum(axis=1)
        for dim in range(2):
            change[:, dim] -= np.bincount(pos, weights=attract[:, dim], minlength=n)
            change[:, dim] -= np.bincount(neg.ravel(), weights=repel[:, :, dim].ravel(), minlength=n)
        xy += step * np.clip(change, -3, 3)
    xy -= np.median(xy, axis=0)
    radius = np.linalg.norm(xy, axis=1)
    scale = max(1., np.percentile(radius, 95))
    # Smooth radial compression retains variation even at the outskirts.
    relative = radius / scale
    target = np.arcsinh(relative)
    xy *= (target / np.maximum(radius, 1e-12) / max(1., target.max()))[:, None]
    return xy


def build():
    revision, records = load_records()
    vocab, vectors, inverse = texts_to_vectors(records)
    print(f'Indexing {len(records):,} statements with {len(vocab):,} terms', flush=True)
    fields, local, neighbors, concepts = find_neighbors(records, vocab, vectors, inverse)
    xy = np.empty((len(records), 2))
    for field, ids in fields.items():
        xy[ids] = project_field(ids, local)
    result = {'schema': 1, 'revision': revision, 'ids': [r['id'] for r in records],
              'signatures': [r.get('signature') for r in records],
              'positions': [p if local[i] else None for i, p in enumerate(xy.round(5).tolist())], 'neighbors': neighbors, 'concepts': concepts}
    target = DATA / 'semantic.json'
    # Readers may be previewing the site during an offline rebuild.
    with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir=target.parent, delete=False) as out:
        json.dump(result, out, ensure_ascii=False, separators=(',', ':'))
        out.write('\n')
    tmp = Path(out.name)
    tmp.chmod(0o644)
    tmp.replace(target)
    print(f'{target.name}: {target.stat().st_size:,} bytes; {sum(map(len,neighbors)):,} shortlist entries')


if __name__ == '__main__':
    build()
