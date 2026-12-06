"""Queue existing catalog sources and record evidence checked by a reviewer.

Run without credentials. This tool only reads the catalog and writes local files.
Publication is a separate Sites operation.
"""
import argparse
from collections import Counter, defaultdict
from datetime import date
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import tempfile
from urllib.parse import urldefrag, urlsplit

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'dist/data'
BATCHES = ROOT / 'review/batches'
CONNECTIONS = DATA / 'connections.json'


def read(path):
    return json.loads(path.read_text())


def write(path, value):
    with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir=path.parent, delete=False) as f:
        json.dump(value, f, ensure_ascii=False, indent=2)
        f.write('\n')
        f.flush()
        os.fsync(f.fileno())
    os.replace(f.name, path)


def require(test, explanation):
    if not test:
        raise ValueError(explanation)


def public_url(value):
    url = urlsplit(value)
    return url.scheme in ('http', 'https') and bool(url.hostname) and not (url.username or url.password)


def fingerprint(problem, detail):
    content = [problem['id'], problem['title'], detail['statement'], detail['summary']]
    return hashlib.sha256(json.dumps(content, ensure_ascii=False).encode()).hexdigest()


def inventory():
    problems = {p['id']: p for p in read(DATA / 'catalog.json')['problems']}
    docs = defaultdict(dict)
    details = {}
    for shard in sorted((DATA / 'details').glob('*.json')):
        for pid, detail in read(shard).items():
            if pid not in problems:
                continue
            p = problems[pid]
            details[pid] = detail
            urls = [p.get('source'), *(r.get('url') for r in detail['references'])]
            stamp = fingerprint(p, detail)
            for url in dict.fromkeys(u for u in urls if u and public_url(u)):
                docs[url][pid] = stamp
    return problems, docs, details


def history():
    states = {}
    for file in sorted(BATCHES.glob('*.json')):
        batch = read(file)
        for row in batch['reviews']:
            key = (batch['source'], row['id'], row['fingerprint'])
            previous = states.get(key)
            # A later failed attempt may never erase a completed review.
            if previous is None or previous['status'] != 'checked':
                states[key] = row
    return states


def queue(problems, docs, states, source=None):
    grouped = []
    for url, records in docs.items():
        if source and url != source:
            continue
        pending = []
        for pid, stamp in records.items():
            past = states.get((url, pid, stamp), {})
            if past.get('status') == 'checked' or past.get('retry_after', '') > date.today().isoformat():
                continue
            pending.append(pid)
        if pending:
            primary = any(problems[pid].get('source') == url for pid in pending)
            mirror = urlsplit(url).hostname in ('www.unsolvedmath.com', 'unsolvedmath.com')
            grouped.append(((mirror, not primary, -len(pending), url), url, sorted(pending)))
    return sorted(grouped)


NUMBER = re.compile(r'\b(problem|conjecture|question)\s+(?:no\.\s*)?#?([0-9]+(?:\.[0-9]+)*[a-z]?)\b', re.I)
CATALOG_ID = re.compile(r'\b[A-Za-z][A-Za-z0-9_]*(?:-[A-Za-z0-9_.]+)+\b')


def candidate_indexes(problems, details):
    numbered = defaultdict(lambda: defaultdict(list))
    names = defaultdict(list)
    urls = defaultdict(set)
    for pid, p in problems.items():
        match = NUMBER.search(p['title'])
        if match:
            numbered[p.get('source')][(match[1].lower(), match[2].lower())].append(pid)
        title = p['title'].casefold()
        if 14 <= len(title) <= 100 and not match:
            names[title].append(pid)
        if p.get('source'):
            urls[p['source']].add(pid)
        for ref in details[pid]['references']:
            if ref.get('label') == 'UnsolvedMath record':
                urls[ref['url']].add(pid)
    by_word = defaultdict(list)
    for title, targets in names.items():
        words = re.findall(r'\w{4,}', title)
        if len(targets) == 1 and words:
            by_word[max(words,key=len)].append((title,targets[0]))
    return numbered, by_word, {url: next(iter(ids)) for url,ids in urls.items() if len(ids) == 1}


def leads(pid, problems, details, indexes):
    numbered, names, urls = indexes
    entry = details[pid]
    original = entry['statement'] + ' ' + entry['summary']
    body = original.casefold()
    hits = {key: 'catalog ID in record text' for token in CATALOG_ID.finditer(original)
            if (key := token[0].rstrip('.')) in problems}
    namespace = numbered.get(problems[pid].get('source'), {})
    for match in NUMBER.finditer(body):
        targets = namespace.get((match[1], match[2]), [])
        if len(targets) == 1:
            hits.setdefault(targets[0], 'numbered reference in the same primary source')
    for word in set(re.findall(r'\w{4,}', body)):
        for title, target in names.get(word, ()):
            if title in body:
                hits.setdefault(target, 'catalog title in record text')
    for ref in entry['references']:
        target = urls.get(ref['url'])
        if target:
            hits.setdefault(target, 'reference points to a specific catalog record or its primary source')
    hits.pop(pid, None)
    return hits


def status(problems, docs, states):
    counts = Counter()
    touched = Counter()
    total = Counter()
    for url, records in docs.items():
        for pid, stamp in records.items():
            state = states.get((url, pid, stamp), {}).get('status', 'pending')
            counts[state] += 1
            total[pid] += 1
            if state == 'checked':
                touched[pid] += 1
    return {'catalog_records': len(problems), 'source_urls': len(docs), 'record_source_assignments': sum(total.values()),
            'checked_assignments': counts['checked'], 'deferred_assignments': counts['deferred'],
            'pending_assignments': counts['pending'], 'records_with_a_checked_source': len(touched),
            'records_with_all_listed_sources_checked': sum(touched[pid] == n for pid,n in total.items()),
            'records_without_a_source': sorted(problems.keys() - total.keys())}


def pair_key(pair):
    return tuple(sorted((pair['a'], pair['b'])))


def apply(path, problems, docs):
    require(re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}-[a-z0-9-]+\.json', path.name), 'Use a dated, unique batch filename')
    batch = read(path)
    source = batch['source']
    require(source in docs, 'Source does not occur in this catalog')
    checked_day = date.fromisoformat(batch['date'])
    require(checked_day <= date.today(), 'Future review date')
    reviewed = set()
    finished = set()
    for row in batch['reviews']:
        pid = row['id']
        require(pid not in reviewed and docs[source].get(pid) == row['fingerprint'], 'Duplicate, stale or mismatched review: ' + pid)
        reviewed.add(pid)
        require(row['status'] in ('checked','deferred') and row['note'].strip(), 'Review needs a status and a finding')
        if row['status'] == 'checked':
            require(row['locator'].strip(), 'Give the section, page, or entry read')
            finished.add(pid)
        else:
            require(date.fromisoformat(row['retry_after']) > checked_day, 'Deferred items need a future retry date')
    require(reviewed, 'Empty batch')
    edition = batch.get('edition', source)
    require(public_url(edition), 'Invalid source edition')
    pairs = read(CONNECTIONS)
    existing = {pair_key(pair): pair for pair in pairs}
    seen = set()
    for pair in batch['connections']:
        require(set(pair) == {'a','b','type','detail','sources'}, 'Unexpected connection fields')
        key = pair_key(pair)
        require(key[0] != key[1] and set(key) <= problems.keys() and finished.intersection(key), 'Pair lacks two live endpoints and a checked source entry')
        require(key not in seen and pair['type'].strip() and pair['detail'].strip(), 'Duplicate or unexplained pair')
        seen.add(key)
        require(pair['sources'] and all(set(s) == {'url','title'} and public_url(s['url']) and s['title'].strip() for s in pair['sources']), 'Missing citation')
        require(any(urldefrag(s['url']).url in (urldefrag(edition).url, urldefrag(source).url) for s in pair['sources']), 'Cite the inspected source or its verified edition')
        if key in existing:
            require(existing[key] == pair, 'Conflicting existing pair ' + str(key))
        else:
            pairs.append(pair)
    target = BATCHES / path.name
    if target.exists():
        require(read(target) == batch, 'This batch ID already holds a different review')
    else:
        write(target, batch)
    # Persist the batch first. Replaying it can recover an interrupted projection.
    if len(pairs) != len(existing):
        write(CONNECTIONS, pairs)
    return {'reviewed_entries': len(finished), 'deferred_entries': len(reviewed - finished), 'new_connections': len(pairs) - len(existing)}


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    commands = cli.add_subparsers(dest='command', required=True)
    commands.add_parser('status')
    commands.add_parser('scan')
    nxt = commands.add_parser('next')
    nxt.add_argument('--source')
    nxt.add_argument('--limit', type=int, default=40)
    lookup = commands.add_parser('lookup')
    lookup.add_argument('text')
    apply_cmd = commands.add_parser('apply')
    apply_cmd.add_argument('batch', type=Path)
    args = cli.parse_args()
    problems, docs, details = inventory()
    if args.command == 'apply':
        # All writers in one checkout lock the same directory across atomic replaces.
        directory = os.open(BATCHES, os.O_RDONLY)
        try:
            fcntl.flock(directory, fcntl.LOCK_EX)
            result = apply(args.batch, problems, docs)
        finally:
            os.close(directory)
    elif args.command == 'scan':
        indexes = candidate_indexes(problems, details)
        hits = {pid: leads(pid, problems, details, indexes) for pid in problems}
        unique = {tuple(sorted([pid, other])) for pid, targets in hits.items() for other in targets}
        known = {pair_key(pair) for pair in read(CONNECTIONS)}
        result = {'records_scanned': len(hits), 'records_with_outgoing_leads': sum(bool(row) for row in hits.values()),
                  'distinct_candidate_pairs': len(unique), 'outside_catalog_pair_file': len(unique - known)}
    elif args.command == 'lookup':
        words = args.text.casefold()
        result = [{'id': p['id'], 'title': p['title'], 'source': p['source']} for p in problems.values()
                  if words in (p['id']+' '+p['title']+' '+p['statement']).casefold()][:60]
    elif args.command == 'status':
        result = status(problems, docs, history())
    else:
        require(args.limit > 0, 'Positive limit required')
        groups = queue(problems, docs, history(), args.source)
        if groups:
            _, url, ids = groups[0]
            indexes = candidate_indexes(problems, details)
            result = {'source': url, 'remaining_at_source': len(ids), 'records': [
                {'id': pid, 'fingerprint': docs[url][pid], 'title': problems[pid]['title'], 'statement': problems[pid]['statement'], 'candidate_ids': leads(pid, problems, details, indexes)}
                for pid in ids[:args.limit]]}
        else:
            result = {'records': []}
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
