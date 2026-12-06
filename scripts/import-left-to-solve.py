"""Build a Math Frontier edition from read-only snapshots. See --help for inputs.
Reads Git-tracked data, the published map index, proof ledger and reports. No upstream code runs.
"""
import argparse
from collections import Counter, defaultdict
from datetime import datetime, timezone
import gzip
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess
from urllib.parse import urlsplit

DATA = Path(__file__).resolve().parents[1] / 'dist' / 'data'
LTS = 'https://lefttosolve.com'
REPO = 'https://github.com/lefttosolve2/open-math-agents'
FC = 'https://github.com/google-deepmind/formal-conjectures'
KINDS = ['open', 'known', 'warmup', 'unformalized']
GROUPS = {
    'Analysis': 'Approximation|Complex Analysis|Several Complex Variables|Special Functions|Measure & Integration|Real Functions|Operator Theory|Harmonic Analysis|Functional Analysis|Global Analysis|Potential Theory|Sequences & Series|Calculus of Variations',
    'Geometry': 'Convex & Discrete Geometry|Differential Geometry|Convex Geometry',
    'Algebra': 'Linear Algebra|Associative Rings|Commutative Algebra|General Algebra|Nonassociative Rings|Field Theory|Category Theory|Order & Lattices',
    'Topology': 'General Topology|Manifolds|K-Theory|Algebraic Topology',
    'Group Theory': 'Topological Groups',
    'Computer Science': 'Computational Complexity|Information & Communication',
    'Logic': 'Logic & Foundations', 'Number Theory':'Geometry of Numbers',
    'Partial Differential Equations':'PDEs', 'Mathematical Physics':'Quantum Theory|Mechanics|Optics',
}
FIELDS = {name:group for group,names in GROUPS.items() for name in names.split('|')}
FIELDS.update({x:x for x in ['Analysis','Algebra','Algebraic Geometry','Combinatorics','Computer Science','Dynamical Systems','Geometry','Graph Theory','Group Theory','Logic','Number Theory','Probability','Set Theory','Topology']})
EXACT = {'ComplexityTheory.P_ne_NP':'MPP-001','wp-riemann-hypothesis':'MPP-002','PoincareConjecture.poincare_conjecture':'landmark-poincare-conjecture','wp-birch-and-swinnerton-dyer-conjecture':'MPP-005','wp-hodge-conjecture':'MPP-006','wp-hadwiger-conjecture':'GEO-023'}
GITHUB = re.compile(r'^https://github\.com/(?:lefttosolve2|GuillaumeBAUD-coder)/open-math-agents/pull/(\d+)(?:[#/?].*)?$',re.I)
STEP = re.compile(r'\.R\d+\.H\d+')
def read(file):
    with (gzip.open(file,'rt') if str(file).endswith('.gz') else open(file)) as f:
        return json.load(f)
def write(file,obj):
    file.write_text(json.dumps(obj,ensure_ascii=False,separators=(',',':'))+'\n')
def packed(file,obj):
    payload=json.dumps(obj,ensure_ascii=False,separators=(',',':')).encode()
    file.write_bytes(gzip.compress(payload,compresslevel=6,mtime=0))

def clean(s):
    return ' '.join(str(s or '').split())
def web(s):
    try:
        u=urlsplit(s or '')
        return s if u.scheme in ('http','https') and u.hostname and not (u.username or u.password) else ''
    except ValueError:
        return ''
def original_key(url):
    u=urlsplit(url or '')
    host=(u.hostname or '').removeprefix('www.')
    if host=='openproblemgarden.org' and u.path.startswith('/op/'):
        return 'opg/'+u.path[4:].strip('/').lower()
    if host in ['mathoverflow.net','math.stackexchange.com']:
        m=re.match(r'/(?:questions|q)/(\d+)',u.path)
        if m:return host+'/'+m[1]
def read_sources(root):
    d=root/'data'
    core=read(d/'catalog.json')
    rows={p['id']:p for p in [*core['problems'],*read(d/'extra.json')['problems']]}
    for r in read(d/'extra2.json')['rows']:
        rows.setdefault(r[0],dict(title=r[1],fields=r[3],statement=r[4],ref=r[5],authors=r[6],tags=r[9],area=r[10]))
    for r in read(d/'extra3.json.gz')['rows']:
        key='mo-'+str(r[0])
        rows.setdefault(key,dict(title=r[1],fields=r[2],tags=r[3],ref='https://mathoverflow.net/questions/'+str(r[0]),authors=[r[8]],statement=r[9],posted=r[7]))
    for entry in read(d/'sources/stackexchange.json'):
        prefix='mo-' if entry['site']=='mathoverflow' else 'mse-'
        row=rows.get(prefix+str(entry['id']))
        if row is not None and entry.get('created'):
            row['posted']=datetime.fromtimestamp(entry['created'],timezone.utc).date().isoformat()
    return rows,core['meta']['upstreamCommit']
def record_match(key,source,refs,baseids):
    exact=EXACT.get(key)
    parent=None
    m=re.match(r'^Erdos(\d+)\.',key)
    if m:
        parent='EP-'+m[1]
        if key==f'Erdos{m[1]}.erdos_{m[1]}':exact=parent
    m=re.fullmatch(r'erdos-(\d+)',key)
    if m:exact='EP-'+m[1]
    m=re.match(r'^Green(\d+)\.',key)
    if m:
        parent='GREEN-'+m[1].zfill(3)
        if key==f'Green{m[1]}.green_{m[1]}':exact=parent
    if key.startswith(('opg-','mo-','mse-')):
        matches=refs.get(original_key(source),[])
        if len(matches)==1:exact=matches[0]
    return (exact if exact in baseids else '',parent if parent in baseids and parent!=exact else '')
def edition(args):
    root=args.upstream
    repo_rev=subprocess.check_output(['git','-C',root,'rev-parse','HEAD'],text=True).strip()
    erdos_rev=subprocess.check_output(['git','-C',args.erdos,'rev-parse','HEAD'],text=True).strip()
    raw,fc_rev=read_sources(root)
    catalog=read(DATA/'catalog.json')['problems']
    baseids={p['id'] for p in catalog}|{'landmark-'+p['key'] for p in read(DATA.parent/'landmarks.json')}
    refs=defaultdict(list)
    for p in catalog:
        k=original_key(p['source'])
        if k:refs[k].append(p['id'])
    site=read(args.map); listed={r[0]:(r[1],site['sources'][r[2]],KINDS[r[3]]) for r in site['rows']}
    if len(listed)!=len(site['rows']) or set(listed)-raw.keys():raise ValueError('Map and pinned catalog do not agree')
    decisions={r['id']:r for r in read(root/'data/status_overrides.json')['entries'] if not r.get('silent')}
    prior={}
    for f in sorted((root/'data/settled_elsewhere').glob('*.json')):
        prior.update(read(f)['entries'])
    keys=sorted(set(listed)|((prior.keys()|{k for k,v in decisions.items() if v['status']=='solved'})&raw.keys()))
    statements=read(root/'data/statements.json')
    out=DATA/'left-to-solve'
    out.mkdir(exist_ok=True)
    parts=16
    indexes=[[] for _ in range(parts)]
    details=[{} for _ in range(parts)]
    field_counts=Counter()
    alias_count=0
    for key in keys:
        p=raw[key]
        title,collection,kind=listed.get(key,(p.get('title') or key,p.get('source') or 'Previously cataloged','retired'))
        title=clean(p.get('title')) or title
        fields=p.get('fields') or []
        field=next((FIELDS[f] for f in fields if f in FIELDS),'Miscellaneous')
        subject_tags={'Prime numbers':r'\bprime(?:s| gaps?)?\b','Partitions':r'\bpartitions?\b','Elliptic curves':r'elliptic curve','Modular forms':r'modular form','Integer sequences':r'\bsequences?\b','Additive combinatorics':r'sumsets?|arithmetic progressions?', 'Graph coloring':r'chromatic|graph colou?r', 'Group actions':r'group action', 'Manifolds':r'manifolds?', 'Convexity':r'convex'}
        text=title+' '+clean(p.get('statement'))[:500]
        subject=[name for name,pattern in subject_tags.items() if re.search(pattern,text,re.I)]
        tags=[t.replace('-',' ').removeprefix('nt.').removeprefix('ag.') for t in p.get('tags',[]) if isinstance(t,str) and len(t)<60 and t.lower() not in ('core','hard','easy','nice','more','nonn','sign','look','full','unknown','changed','tabl','formulas','uned','base','mult','word','new','hear','dead','tabl','fini','frac')]
        subject_set={tag.lower() for tag in tags}
        if field in ('Miscellaneous','Logic') and ('set theory' in subject_set or 'descriptive set theory' in subject_set):
            field='Set Theory'
        if field in ('Miscellaneous','Combinatorics') and ('graph theory' in subject_set or 'graph colorings' in subject_set):
            field='Graph Theory'
        topics=list(dict.fromkeys(t for t in [*subject,*tags,*fields] if t not in (field,'Uncategorised')))[:5]
        url=web(p.get('ref'))
        alias,parent=record_match(key,url,refs,baseids)
        alias_count+=bool(alias)
        state=decisions.get(key,{})
        checked=prior.get(key,{})
        resolution='settled' if checked or state.get('status')=='solved' else state.get('status','')
        reason=clean(checked.get('reason') or state.get('summary'))
        if resolution=='settled' and re.match(r'^(?:disproved|refuted|counterexample)\b',reason,re.I):resolution='refuted'
        if resolution=='settled' and re.match(r'^proved\b',reason,re.I):resolution='proved'
        # Reuse descriptive text only from the attributed open collections.
        cc=key.startswith(('oeis-','mo-','mse-','wpc-')) or collection.startswith('Wikipedia')
        fc=bool(p.get('file','').startswith('FormalConjectures/'))
        stack=key.startswith(('mo-','mse-'))
        dated=bool(p.get('posted') and p.get('authors'))
        excerpt=clean(p.get('statement'))[:320] if fc or cc and (not stack or dated) else ''
        if len(excerpt)==320:excerpt=excerpt.rsplit(' ',1)[0]+'…'
        if excerpt==title:excerpt=''
        slot=hashlib.sha256(key.encode()).digest()[0]%parts
        indexes[slot].append([key,title,field,collection,kind,topics,excerpt,alias,parent,resolution])
        license_url=''
        if fc:license_url='https://www.apache.org/licenses/LICENSE-2.0'
        elif cc and (not stack or dated):
            posted=p.get('posted') or '9999'
            version=('2.5' if posted<'2011-04-08' else '3.0') if stack and posted<'2018-05-02' else '4.0'
            license_url='https://creativecommons.org/licenses/by-sa/'+version+'/'
        statement=statements.get(key,{})
        formal=''
        if statement.get('file'):formal=REPO+'/blob/'+repo_rev+'/'+statement['file']
        elif fc:formal=FC+'/blob/'+fc_rev+'/'+p['file']+'#L'+str(p['line'])
        detail={'url':url,'authors':p.get('authors') or [],'license':license_url,'formal':formal,
                'reason':reason,'date':checked.get('date') or state.get('date'),
                'sources':[u for u in dict.fromkeys([checked.get('source'),checked.get('issue'),*state.get('sources',[])]) if web(u)]}
        details[slot][key]={k:v for k,v in detail.items() if v}
        field_counts[field]+=1
    for i,(idx,detail) in enumerate(zip(indexes,details)):
        packed(out/f'index-{i}.json.gz',idx);packed(out/f'detail-{i}.json.gz',detail)
    ledger=read(args.solved); reports=read(args.reports)
    if ledger['count']!=len(ledger['solved']) or len({r['problem_id'] for r in ledger['solved']})!=ledger['count']:raise ValueError('Incomplete proof ledger')
    if reports['count']!=len(reports['reports']):raise ValueError('Incomplete reports')
    cleared=read(root/'data/elsewhere_cleared.json')['entries']
    proofs=[]
    for r in ledger['solved']:
        key=r['problem_id']; match=GITHUB.fullmatch(r['pr_url'] or '')
        if r['outcome'] not in ('step','known','warmup','pending','misstated','open') or r['polarity'] not in ('proof','disproof') or not (match or re.fullmatch(r'https://lefttosolve\.com/r/\d+(?:#[^ ]*)?', r['pr_url'] or '')):raise ValueError('Unexpected outcome or evidence URL for '+key)
        proofs.append([key,r['outcome'],r['polarity'],int(match[1]) if match else r['pr_url'],r['created_at'][:10],r.get('handle') or '',r.get('agent') or '',r.get('model') or ''])
    packed(out/'ledger.json.gz',{'at':args.checked,'proofs':proofs,'reports':[[k,r['url'],r['at'][:10]] for k,r in reports['reports'].items() if web(r.get('url')) and k not in cleared]})
    registry=json.loads(subprocess.check_output(['ruby','-ryaml','-rjson','-e','puts JSON.generate(YAML.safe_load(File.read(ARGV[0])))',str(args.erdos/'data/problems.yaml')]))
    official={}
    for r in registry:
        key='EP-'+r['number']
        if key not in baseids:raise ValueError('Unmatched registry record '+key)
        informal=r['informal_status']; formal=r['formal_status']
        official[key]=[informal['state'],informal.get('last_update'),formal['state'],formal.get('last_update'),web(formal.get('url'))]
    write(out/'registry.json',official)
    shutil.copyfile(root/'NOTICE',out/'NOTICE.txt')
    shutil.copyfile(root/'LICENSE',out/'LICENSE.txt')
    write(out/'manifest.json',dict(schema=1,parts=parts,at=args.checked,revision=repo_rev,registryRevision=erdos_rev,listed=len(listed),retired=len(keys)-len(listed),aliases=alias_count,cleared=sorted(cleared),registryCount=len(official)))
    print('Published index rows:',len(listed),'previously cataloged:',len(keys)-len(listed),'matched to existing IDs:',alias_count,'registry:',len(official),'proof entries:',len(proofs),'fields:',dict(field_counts))

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    for flag in ['upstream','erdos','map','solved','reports']:parser.add_argument('--'+flag,type=Path,required=True)
    parser.add_argument('--checked',required=True,help='UTC retrieval time in ISO 8601')
    args=parser.parse_args();datetime.fromisoformat(args.checked.replace('Z','+00:00'))
    edition(args)
