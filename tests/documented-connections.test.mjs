import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {indexConnections} from '../dist/graph.js';

const isSource=url=>/^https?:\/\//.test(url||'');
const record=(key,links=[])=>({key,links});
const link=(key,type,url,extra={})=>({key,type,detail:'Supporting explanation',url,...extra});

test('a sourced link is traversable from either endpoint, including an incoming-only endpoint',()=>{
  const forward=link('b','Special case','https://example.org/result');
  const index=indexConnections([record('a',[forward]),record('b')],isSource);
  assert.equal(index.get('b').get('a').link,forward);
  assert.equal(index.get('a').size,1);
  assert.deepEqual([...index.get('b').keys()],['a']);
});

test('reciprocal accounts retain their wording and combine their distinct sources',()=>{
  const first='https://example.org/first',second='https://example.org/second';
  const forward=link('b','Stronger condition',first,{sourceTitle:'First paper'});
  const reverse=link('a','Weaker condition',second,{sourceTitle:'Second paper',references:[{url:first,title:'First paper'}]});
  const index=indexConnections([record('a',[forward]),record('b',[reverse])],isSource);
  assert.equal(index.get('a').get('b').link,forward);
  assert.equal(index.get('b').get('a').link,reverse);
  for(const neighbors of index.values()){
    const pair=[...neighbors.values()][0];
    assert.deepEqual([...pair.sources].sort(),[[first,'First paper'],[second,'Second paper']].sort());
  }
});

test('uncited, unexplained, self-referential and missing-target links stay out of the view',()=>{
  const bad=[link('b','Topic',''),link('none','Missing','https://example.org/a'),
    link('a','Self','https://example.org/b'),link('b','Incomplete','https://example.org/c',{detail:''})];
  assert.equal(indexConnections([record('a',bad),record('b')],isSource).size,0);
});

test('a one-way link in the shipped catalog can be explored from the Four color theorem',()=>{
  const landmarks=JSON.parse(readFileSync(new URL('../dist/landmarks.json',import.meta.url)));
  const index=indexConnections(landmarks,isSource);
  const pair=index.get('four-color-theorem').get('hadwiger-nelson');
  assert.equal(pair.link.type,'Different graph classes');
  assert.ok(pair.sources.has('https://arxiv.org/abs/1804.02385'));
});
