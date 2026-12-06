"""Snapshot integrity tests plus builder checks when NumPy is available."""
import importlib.util
import json
from pathlib import Path
import re
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
if importlib.util.find_spec('numpy'):
    import build_semantic as builder
else:
    builder = None


class ReleasedSemanticData(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = json.loads((ROOT / 'dist/data/semantic.json').read_text())
        cls.catalog = json.loads((ROOT / 'dist/data/catalog.json').read_text())

    def test_catalog_and_landmarks_are_covered_once(self):
        d = self.data
        landmarks = json.loads((ROOT / 'dist/landmarks.json').read_text())
        source = (ROOT / 'dist/app.js').read_text()
        matches = re.search(r'const knownIds\s*=\s*\{([^}]*)}', source)
        shared = dict(re.findall(r"'([^']+)'\s*:\s*'([^']+)'", matches[1]))
        expected = {p['id'] for p in self.catalog['problems']}
        expected.update(shared.get(l['key'], 'landmark-' + l['key']) for l in landmarks)
        self.assertEqual(d['schema'], 1)
        self.assertEqual(d['revision'], self.catalog['metadata']['revision'])
        self.assertEqual(d['ids'], sorted(expected))
        self.assertEqual(len(d['neighbors']), len(expected))
        self.assertEqual(len(d['positions']), len(expected))

    def test_signatures_precede_landmark_overrides(self):
        d = self.data
        self.assertEqual(len(d['ids']), len(d['signatures']))
        sig = dict(zip(d['ids'], d['signatures']))
        self.assertIsNone(sig['landmark-fermat-last-theorem'])
        self.assertEqual(sig['MPP-001'], '6217296b')

    def test_valid_distinct_positions_or_explicit_fallback(self):
        points = [tuple(p) for p in self.data['positions'] if p is not None]
        self.assertGreater(len(points), .99 * len(self.data['ids']))
        self.assertTrue(all(len(p) == 2 and all(abs(x) <= 1 for x in p) for p in points))
        self.assertEqual(len(set(points)), len(points))

    def test_neighbor_ids_and_evidence(self):
        d = self.data
        for i, row in enumerate(d['neighbors']):
            self.assertEqual(len({j for j, _, _ in row}), len(row))
            self.assertNotIn(i, {j for j, _, _ in row})
            self.assertEqual([s for _, s, _ in row], sorted((s for _, s, _ in row), reverse=True))
            for j, score, labels in row:
                self.assertTrue(0 <= j < len(d['ids']) and 140 <= score <= 1000)
                self.assertTrue(1 <= len(set(labels)) == len(labels) <= 2)
                self.assertTrue(all(0 <= idx < len(d['concepts']) and d['concepts'][idx].strip() for idx in labels))

    def test_power_sum_equation_against_fermat_name_only(self):
        d = self.data
        row = d['neighbors'][d['ids'].index('landmark-fermat-last-theorem')]
        candidates = {d['ids'][j]: [d['concepts'][k] for k in terms] for j, _, terms in row}
        self.assertIn('sum of powers equation', candidates['NT-081'])
        self.assertNotIn('OPG-55812', candidates)  # Fermat primes share the surname.


@unittest.skipUnless(builder, 'The offline geometry builder requires NumPy')
class SemanticBuilder(unittest.TestCase):
    def test_source_titles_and_edition_fields_are_not_semantic_features(self):
        r = {'title':'Kourovka Notebook Problem 10.11', 'statement':'', 'topics':['Group theory', 'Research programme']}
        self.assertFalse(builder.feature_counts(r, {'group theory'}))

    def test_plural_spelling_and_math_input(self):
        self.assertIn('planar graph', builder.word_features('colouring of planar graphs'))
        for formula in ('aⁿ + bⁿ = cⁿ', r'$a^{x}+b^y=c^z$'):
            self.assertIn('sum of powers equation', builder.word_features(formula))
        self.assertNotIn('sum of powers equation', builder.word_features('Fermat primes'))

    def test_no_manufactured_connections_from_nonmathematical_terms(self):
        for label in ('Fermat', 'tree', 'formally', 'fifth', 'receive'):
            tokens = [label.lower()]
            self.assertFalse(builder.reasons(tokens, {0: .5}, {0: .5}, set(tokens)))
        self.assertFalse(builder.reasons(['ramsey theory'], {0: .5}, {0: .5}, set()))

    def test_stable_projection(self):
        import numpy as np
        field = np.arange(20)
        local = [[((i + 1) % 20, .8), ((i - 1) % 20, .8)] for i in field]
        a = builder.project_field(field, local)
        np.testing.assert_array_equal(a, builder.project_field(field, local))


if __name__ == '__main__':
    unittest.main()
