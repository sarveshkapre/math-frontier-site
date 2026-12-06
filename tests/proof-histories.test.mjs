import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

function readEdition(path) {
  return JSON.parse(readFileSync(new URL('../dist/' + path, import.meta.url), 'utf8'));
}

const histories = readEdition('data/proof-histories.json');
const kinds = ['Theorem used', 'Technique adapted'];

function requireText(value, context) {
  assert.equal(typeof value, 'string', context);
  assert.ok(value.trim(), context);
}

test('proof histories have distinct case links and describe what passed between proofs', () => {
  assert.ok(Array.isArray(histories) && histories.length, 'expected published proof histories');
  const seen = new Set();
  for (const story of histories) {
    for (const key of ['id', 'field', 'title', 'summary', 'idea']) {
      requireText(story[key], `${story.id} ${key}`);
    }
    assert.ok(!seen.has(story.id), `duplicate case link: ${story.id}`);
    seen.add(story.id);
    assert.ok(kinds.includes(story.kind), `${story.id} has unknown proof-transfer kind: ${story.kind}`);
  }
});

test('each stage gives its own account and usable citations, including a locator for the later proof', () => {
  for (const story of histories) {
    for (const key of ['from', 'result', 'next']) {
      const context = `${story.id} ${key}`;
      const stage = story[key];
      assert.ok(stage, context);
      requireText(stage.title, `${context} title`);
      requireText(stage.text, `${context} text`);
      assert.ok(Array.isArray(stage.sources) && stage.sources.length, `${context} sources`);
      const seen = new Set();
      for (const source of stage.sources) {
        assert.ok(Array.isArray(source) && source.length === 2, `${context} source tuple`);
        const [href, label] = source;
        requireText(label, `${context} citation label`);
        const url = new URL(href);
        assert.ok(['http:', 'https:'].includes(url.protocol) && !url.username && !url.password, `${context} public URL`);
        assert.ok(!seen.has(url.href), `${context} duplicate citation: ${href}`);
        seen.add(url.href);
      }
    }
    const locator = /#page=\d+|§\s*\d|\b(?:theorem|lemma|corollary|section|pages?|p{1,2}\.)\s*\(?\d/i;
    assert.ok(story.result.sources.some(([url, label]) => locator.test(url) || locator.test(label)),
      `${story.id} needs a section, theorem or page for the historical transfer`);
  }
});

test('each stage links to a canonical atlas record and each next question is still unresolved in this edition', () => {
  const ids = new Set(readEdition('data/semantic.json').ids);
  const landmarks = new Map(readEdition('landmarks.json').map(landmark => [landmark.key, landmark]));
  const status = new Map(readEdition('data/catalog.json').problems.map(p => [p.id, p.status]));
  for (const landmark of landmarks.values()) status.set('landmark-' + landmark.key, landmark.status);
  // These two histories link to general catalog problems with reviewed landmark status overrides.
  status.set('GT-001', landmarks.get('hadwiger-conjecture').status);
  status.set('EP-107', landmarks.get('erdos-szekeres').status);
  for (const story of histories) {
    for (const stage of [story.from, story.result, story.next]) {
      assert.ok(ids.has(stage.record) && status.has(stage.record), `${story.id} missing atlas record: ${stage.record}`);
    }
    assert.ok(['Open', 'Partial'].includes(status.get(story.next.record)),
      `${story.id} next record ${story.next.record} has status ${status.get(story.next.record)}`);
  }
});

// Pin the reviewed theorem or method to its actual later paper. A general atlas record
// can legitimately contain both a proved special case and a remaining open case.
const reviewed = [
  ['four-colors-to-five', 'Theorem used', 'landmark-four-color-theorem', 'GT-001', 'GT-001',
    'https://thomas.math.gatech.edu/PAP/hadwiger.pdf'],
  ['progressions-in-the-primes', 'Theorem used', 'EP-139', 'EP-219', 'EP-141',
    'https://arxiv.org/pdf/math/0404188'],
  ['eight-dimensions-to-twenty-four', 'Technique adapted', 'GEO-002', 'AIM-GEOMETRY-0280', 'OWR-10252928-006',
    'https://arxiv.org/html/1603.06518v4'],
  ['from-convex-to-empty-hexagons', 'Technique adapted', 'EP-107', 'landmark-empty-hexagon', 'EP-107',
    'https://arxiv.org/pdf/2403.00737'],
  ['fermat-to-sums-of-cubes', 'Technique adapted', 'landmark-fermat-last-theorem', 'OWR-4076-001', 'OWR-4076-001',
    'https://doi.org/10.1016/j.jalgebra.2009.03.010'],
];

for (const [id, kind, from, result, next, paper] of reviewed) {
  test(`${id} retains its reviewed proof, transfer type and open question`, () => {
    const story = histories.find(item => item.id === id);
    assert.ok(story, `missing reviewed proof history: ${id}`);
    assert.equal(story.kind, kind);
    assert.deepEqual([story.from.record, story.result.record, story.next.record], [from, result, next]);
    assert.ok(story.result.sources.some(([href]) => href.split('#')[0] === paper), `missing cited historical proof: ${paper}`);
  });
}
