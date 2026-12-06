import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { AtlasGraph } from '../dist/graph.js';

function graphFixture(items, positions, events = {}) {
  const canvas = Object.assign(new EventTarget(), {
    clientWidth: 1200, clientHeight: 800, getContext() { return {}; }
  });
  const labels = { append() {} };
  return new AtlasGraph(canvas, labels, items, events, positions);
}

const problem = (id, field, topics) => ({id, title:id, field, topics, status:'Open'});
const xy = p => [p.gx, p.gy];

function stubMapElements(t) {
  const stubs = {
    document: {createElement: () => Object.assign(new EventTarget(), {style:{setProperty() {}}})},
    ResizeObserver: class {observe() {} disconnect() {}},
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {}
  };
  for (const [key, value] of Object.entries(stubs)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis,key,{value,configurable:true});
    t.after(() => previous ? Object.defineProperty(globalThis,key,previous) : delete globalThis[key]);
  }
}

test('semantic coordinates drive picking and both evidence and topic curves while retaining field anchors', t => {
  stubMapElements(t);
  const a = problem('a', 'Graph Theory', ['Graph coloring']);
  const b = problem('b', 'Graph Theory', ['Graph coloring']);
  const c = problem('c', 'Graph Theory', ['Graph minors']);
  const d = problem('d', 'Topology', ['Graph coloring']);
  const e = problem('e', 'Geometry', ['Graph Theory']);
  const rows = [a,b,c,d,e];
  const positions = new Map([['d',[0,0]],['a',[0,0]],['c',[0,-0.9]],['b',[0.1,0]],['e',[0,0]]]);
  const graph = graphFixture(rows,positions,{
    connections: p => p === a ? [{target:c,type:'Documented connection',url:'https://example.org/proof'}] : []
  });
  const field = graph.groups.find(g => g.name === 'Graph Theory');
  assert.deepEqual(xy(a),[field.x,field.y]);
  assert.equal(graph.groups.every(g => g.strands.length === 0),true);
  assert.ok(Math.abs((a.gy-c.gy)/(b.gx-a.gx) - 9)<1e-10);
  assert.equal(graph.pick(...graph.project(b.gx,b.gy)),b);
  assert.ok(graph.bridges.length);
  for (const bridge of graph.bridges) {
    assert.equal(bridge.edge.topic,'graph coloring');
    assert.deepEqual(bridge.path.slice(0,2),xy(bridge.ap));
    assert.deepEqual(bridge.path.slice(-2),xy(bridge.bp));
  }
  graph.select(a);
  const [link] = graph.documented, curve = graph.documentedPath(link);
  assert.equal(link.url,'https://example.org/proof');
  assert.deepEqual(curve.slice(0,2),graph.project(a.gx,a.gy));
  assert.deepEqual(curve.slice(-2),graph.project(c.gx,c.gy));

  const missing = problem('missing','Graph Theory',['Graph coloring']);
  const invalid = problem('invalid','Graph Theory',['Graph coloring']);
  const mixed = graphFixture([a,missing,invalid],new Map([['a',[0,0]],['invalid',[NaN,0]]]));
  const fallback = graphFixture([structuredClone(missing),structuredClone(invalid)]);
  assert.deepEqual(mixed.groups[0].nodes.slice(1).map(xy),fallback.items.map(xy));
  assert.deepEqual(xy(a),[field.x,field.y]);
  assert.equal(mixed.groups[0].sub.get('topic/graph coloring').count,2);
  for (const instance of [graph,mixed,fallback]) instance.destroy();
});

test('the shipped layout brings independently documented peers closer within their fields', t => {
  stubMapElements(t);
  const read = file => JSON.parse(readFileSync(new URL('../dist/data/'+file,import.meta.url),'utf8'));
  const {problems} = read('catalog.json');
  const pairs = read('connections.json');
  const model = read('semantic.json');
  const positions = new Map(model.ids.map((id,index) => [id,model.positions[index]]));
  const byId = new Map(problems.map(p => [p.id,p]));
  const withinField = pairs.map(({a,b}) => [byId.get(a),byId.get(b)])
    .filter(([a,b]) => a && b && a.field === b.field && positions.has(a.id) && positions.has(b.id));
  assert.ok(withinField.length,'the edition contains within-field evidence pairs');

  // A percentile measures how many other problems in the field are closer than the cited peer.
  // Evaluate in both directions because local density around each endpoint can differ.
  function medianPercentile(coords) {
    const graph = graphFixture(problems,coords);
    const fields = new Map(graph.groups.map(g => [g.name,g.nodes]));
    const percentiles = [];
    for (const [a,b] of withinField) {
      const radius = Math.hypot(a.gx-b.gx,a.gy-b.gy);
      const nodes = fields.get(a.field);
      for (const pivot of [a,b]) {
        let closer = 0;
        for (const other of nodes) {
          if (other !== pivot && Math.hypot(other.gx-pivot.gx,other.gy-pivot.gy) < radius) closer++;
        }
        percentiles.push(closer/(nodes.length-1));
      }
    }
    graph.destroy();
    return percentiles.sort((x,y) => x-y)[Math.floor(percentiles.length/2)];
  }
  const legacy = medianPercentile(), semantic = medianPercentile(positions);
  assert.ok(semantic < legacy/2,'the field-relative median improves substantially over branch placement');
  t.diagnostic(withinField.length+' sourced pairs. Median within-field distance percentile: '+
    (legacy*100).toFixed(2)+'% on branches, '+(semantic*100).toFixed(2)+'% on the semantic map.');
});
