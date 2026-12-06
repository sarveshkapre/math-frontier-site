"""Prepare the public tour using the previous successful Sites deployment."""
import argparse
from datetime import datetime
import json
import re
import subprocess

from review_connections import DATA, ROOT, pair_key, read, write


def latest_pairs(current, previous):
    existing = {pair_key(row) for row in previous}
    return [[p['a'], p['b']] for p in current if pair_key(p) not in existing]


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('previous', help='Full source SHA of the last deployed connection catalog')
    cli.add_argument('--published-at', help='Confirmed timestamp when backfilling an already published batch')
    args = cli.parse_args()
    if not re.fullmatch(r'[0-9a-f]{40}', args.previous):
        cli.error('Supply the source SHA from the successful Sites version.')
    timestamp = args.published_at
    if timestamp and datetime.fromisoformat(timestamp).tzinfo is None:
        cli.error('Publication time requires an explicit timezone.')
    output = DATA / 'connection-release.json'
    current = read(DATA / 'connections.json')
    previous = json.loads(subprocess.check_output(
        ['git', 'show', args.previous + ':dist/data/connections.json'], cwd=ROOT))
    added = latest_pairs(current, previous)
    if added:
        wanted = {tuple(sorted(pair)) for pair in added}
        dated = []
        for path in (ROOT / 'review/batches').glob('*.json'):
            batch = read(path)
            if any(pair_key(p) in wanted for p in batch['connections']):
                dated.append(batch['date'])
        feed = {'pairs': added, 'reviewedOn': max(dated, default=None), 'publishedAt': timestamp}
    else:
        # A release that only changes the interface keeps the last published tour.
        deployed = subprocess.run(['git', 'show', args.previous + ':dist/data/connection-release.json'],
                                  cwd=ROOT, capture_output=True, text=True)
        if deployed.returncode == 0:
            feed = json.loads(deployed.stdout)
        else:
            # Older editions predate the feed, so preserve a locally backfilled tour.
            feed = read(output) if output.exists() else {'pairs': [], 'reviewedOn': None, 'publishedAt': None}
        active = {pair_key(p) for p in current}
        feed['pairs'] = [pair for pair in feed['pairs'] if tuple(sorted(pair)) in active]
    feed['catalogCount'] = len(current)
    write(output, feed)
    print(f"{len(added)} new pairs; {len(feed['pairs'])} in the tour.")


if __name__ == '__main__':
    main()
