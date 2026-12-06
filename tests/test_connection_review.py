import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import review_connections as review


class ReviewTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.batches = self.root / 'batches'
        self.batches.mkdir()
        self.edges = self.root / 'connections.json'
        self.edges.write_text('[]')
        self.patch = patch.multiple(review, BATCHES=self.batches, CONNECTIONS=self.edges)
        self.patch.start()
        self.addCleanup(self.patch.stop)
        self.url = 'https://example.org/paper'
        self.ps = {k: {'id': k, 'title': title, 'source': url} for k, title, url in [
            ('K-1','Question 1.1',self.url), ('K-2','Problem 2.1',self.url), ('X-1','Problem 2.1','https://example.org/other')]}
        self.docs = {self.url: {'K-1':'abc','K-2':'def'}, 'https://example.org/other': {'X-1':'ghi'}}
        self.source = {'url':self.url+'#page=2', 'title':'Problem 1.1 on page 2'}
        self.edge = {'a':'K-1','b':'K-2','type':'Special case','detail':'The paper sets the parameter to one.', 'sources':[self.source]}
        self.batch = {'date':'2026-01-01','source':self.url,'reviews':[{'id':'K-1','fingerprint':'abc','locator':'page 2','note':'Read the remark.', 'status':'checked'}],'connections':[self.edge]}
        self.path = self.root / '2026-01-01-test.json'

    def apply(self):
        self.path.write_text(json.dumps(self.batch))
        return review.apply(self.path, self.ps, self.docs)

    def test_scope_and_idempotent_recovery(self):
        self.assertEqual(self.apply()['new_connections'],1)
        self.assertEqual(self.apply()['new_connections'],0)
        self.edges.write_text('[]')  # interrupted after batch persistence
        self.assertEqual(self.apply()['new_connections'],1)
        states = review.history()
        self.assertEqual(review.queue(self.ps,self.docs,states,self.url)[0][2], ['K-2'])
        self.docs[self.url]['K-1'] = 'changed'
        self.assertIn('K-1',review.queue(self.ps,self.docs,states,self.url)[0][2])

    def test_rejects_stale_or_unrelated_sources_before_writing(self):
        self.batch['reviews'][0]['fingerprint'] = 'old'
        with self.assertRaises(ValueError):
            self.apply()
        self.batch['reviews'][0]['fingerprint'] = 'abc'
        self.source['url'] = 'https://example.org/different#page=2'
        with self.assertRaises(ValueError):
            self.apply()
        self.assertFalse(list(self.batches.iterdir()))
        self.assertEqual(review.read(self.edges), [])

    def test_deferred_is_never_credited_as_checked(self):
        self.batch['connections'] = []
        self.batch['reviews'][0].update(status='deferred',retry_after='2099-01-01')
        self.apply()
        states = review.history()
        self.assertEqual(review.queue(self.ps,self.docs,states,self.url)[0][2],['K-2'])
        counts=review.status(self.ps,self.docs,states)
        self.assertEqual((counts['checked_assignments'], counts['deferred_assignments']), (0,1))

    def test_leads_resolve_numbers_within_the_primary_paper(self):
        details={pid:{'statement':'See Problem 2.1.','summary':'','references':[]} for pid in self.ps}
        indexes=review.candidate_indexes(self.ps,details)
        self.assertEqual(set(review.leads('K-1',self.ps,details,indexes)), {'K-2'})
        self.assertEqual(review.leads('X-1',self.ps,details,indexes), {})


if __name__ == '__main__':
    unittest.main()
