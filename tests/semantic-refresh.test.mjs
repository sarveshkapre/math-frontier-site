import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {normalizeCatalog, semanticSignature} from '../dist/data/normalize.mjs';

test('the release and the updater fingerprint identical full text for every imported record', () => {
  const read = file => JSON.parse(readFileSync(new URL('../dist/data/' + file, import.meta.url)));
  const model = read('semantic.json');
  const {problems} = read('catalog.json');
  const signatures = new Map(model.ids.map((id, i) => [id, model.signatures[i]]));
  const shards = new Map();
  for (const p of problems) {
    if (!shards.has(p.bucket)) shards.set(p.bucket, read('details/' + p.bucket + '.json'));
    const detail = shards.get(p.bucket)[p.id];
    assert.equal(signatures.get(p.id), semanticSignature(p.title, p.field, p.topics, detail.statement), p.id);
  }
});

test('closing a problem preserves matching inputs and editing beyond the excerpt invalidates them', () => {
  const text = 'Consider the planar graph with the given family of vertex lists. '.repeat(6);
  const raw = {id:'p', problem_number:'test', title:'Coloring planar graphs', published:true,
    category:{display_name:'Graph Theory'}, tags:['graph-coloring'], status:'open', statement:text+'Case A.'};
  const normalize = record => normalizeCatalog([record], {}).catalog.problems[0];
  const open = normalize(raw);
  const solved = normalize({...raw, status:'solved'});
  const edited = normalize({...raw, statement:text+'Case B.'});
  assert.equal(solved.status, 'Solved');
  assert.equal(open.semanticSignature, solved.semanticSignature);
  assert.equal(open.statement, edited.statement);
  assert.notEqual(open.semanticSignature, edited.semanticSignature);
});
