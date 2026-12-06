import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
from connection_release import latest_pairs


class ConnectionReleaseTests(unittest.TestCase):
    def test_only_new_unordered_pairs_appear_in_release_order(self):
        old = [{'a': 'B', 'b': 'A'}]
        new = [{'a': 'A', 'b': 'B'}, {'a': 'D', 'b': 'C'}, {'a': 'B', 'b': 'C'}]
        self.assertEqual(latest_pairs(new, old), [['D','C'], ['B','C']])
        self.assertEqual(latest_pairs(old, new), [])

    def test_public_tour_matches_bundled_catalog(self):
        data = ROOT / 'dist/data'
        rows = json.loads((data / 'connections.json').read_text())
        feed = json.loads((data / 'connection-release.json').read_text())
        self.assertEqual(feed['catalogCount'], len(rows), 'Prepare the connection release against the last deployed source')
        released = {tuple(sorted(pair)) for pair in feed['pairs']}
        self.assertEqual(len(released), len(feed['pairs']))
        catalog = {tuple(sorted([p['a'],p['b']])) for p in rows}
        self.assertLessEqual(released, catalog)
