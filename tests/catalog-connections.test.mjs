import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {indexAtlasConnections, problemKey} from '../dist/graph.js';

function safeURL(value) {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) ? url.href : '';
  } catch {
    return '';
  }
}

const firstSource = {title: 'Original paper', url: 'https://example.org/paper'};
const secondSource = {title: 'Proof of the special case', url: 'https://example.org/proof'};

function makePair(a, b) {
  return {a, b, type: 'Special case', detail: 'Taking k = 2 gives the second statement.', sources: [firstSource, secondSource]};
}

function checkEvidence(edge, pair, context) {
  assert.ok(edge, context);
  assert.equal(edge.link.type, pair.type, context);
  assert.equal(edge.link.detail, pair.detail, context);
  for (const source of pair.sources) {
    assert.equal(edge.sources.get(source.url), source.title, context + ' ' + source.url);
  }
}

test('a landmark retains its legacy slug when new evidence refers to its catalog ID', () => {
  const legacy = {key: 'landmark-b', type: 'Earlier result', detail: 'B establishes a necessary condition for A.', url: 'https://example.org/legacy'};
  const landmark = {id: 'CAT-1', landmark: {key: 'landmark-a', links: [legacy]}};
  const otherLandmark = {id: 'CAT-2', landmark: {key: 'landmark-b', links: []}};
  const ordinary = {id: 'CAT-3'};
  const pair = makePair(landmark.id, ordinary.id);
  const index = indexAtlasConnections([landmark, otherLandmark, ordinary], [pair], safeURL);

  assert.equal(problemKey(landmark), 'landmark-a');
  assert.equal(problemKey(ordinary), 'CAT-3');
  const neighbors = index.get('landmark-a');
  assert.deepEqual([...neighbors.keys()].sort(), ['CAT-3', 'landmark-b']);
  assert.equal(neighbors.get('landmark-b').link.detail, legacy.detail);
  assert.ok(index.get('landmark-b').get('landmark-a').sources.has(legacy.url));
  checkEvidence(neighbors.get('CAT-3'), pair, 'landmark to regular record');
  checkEvidence(index.get('CAT-3').get('landmark-a'), pair, 'regular record to landmark');
});

test('an archived endpoint missing from the active release contributes no partial edge', () => {
  const active = [{id: 'A'}, {id: 'B'}];
  const valid = makePair('A', 'B');
  const index = indexAtlasConnections(active, [makePair('archived', 'A'), valid, makePair('B', 'archived')], safeURL);

  assert.deepEqual([...index.keys()].sort(), ['A', 'B']);
  assert.deepEqual([...index.get('A').keys()], ['B']);
  assert.deepEqual([...index.get('B').keys()], ['A']);
  checkEvidence(index.get('A').get('B'), valid, 'remaining live pair');
});

test('reversed duplicate inputs yield one neighbor and one copy of each source', () => {
  const pair = makePair('A', 'B');
  const reversed = {...pair, a: pair.b, b: pair.a};
  const index = indexAtlasConnections([{id: 'A'}, {id: 'B'}], [pair, reversed], safeURL);

  for (const [a, b] of [['A', 'B'], ['B', 'A']]) {
    assert.deepEqual([...index.get(a).keys()], [b]);
    const edge = index.get(a).get(b);
    checkEvidence(edge, pair, a + ' to ' + b);
    assert.equal(edge.sources.size, pair.sources.length);
  }
});

test('each shipped catalog pair has two live endpoints and the same evidence in both directions', () => {
  const readData = name => JSON.parse(readFileSync(new URL('../dist/data/' + name, import.meta.url), 'utf8'));
  const problems = readData('catalog.json').problems;
  const pairs = readData('connections.json');
  assert.ok(pairs.length > 0, 'expected documented catalog pairs');
  const ids = new Set(problems.map(p => p.id));
  const index = indexAtlasConnections(problems, pairs, safeURL);
  const seen = new Set();

  for (const pair of pairs) {
    const {a, b} = pair;
    const key = JSON.stringify([a, b].sort());
    assert.ok(ids.has(a) && ids.has(b), 'missing endpoint ' + key);
    assert.notEqual(a, b, 'self connection ' + key);
    assert.ok(!seen.has(key), 'duplicate unordered pair ' + key);
    seen.add(key);
    assert.ok(pair.type.trim() && pair.detail.trim(), 'missing explanation or relationship type ' + key);
    assert.ok(pair.sources.length > 0, 'missing source ' + key);
    for (const source of pair.sources) {
      assert.ok(safeURL(source.url) && source.title.trim(), 'invalid citation ' + key);
    }
    checkEvidence(index.get(a)?.get(b), pair, key + ' forward');
    checkEvidence(index.get(b)?.get(a), pair, key + ' reverse');
  }

  const directedEntries = [...index.values()].reduce((sum, neighbors) => sum + neighbors.size, 0);
  assert.equal(directedEntries, seen.size * 2);
});
