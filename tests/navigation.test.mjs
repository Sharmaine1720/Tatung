import assert from 'node:assert/strict';
import test from 'node:test';
import { maps } from '../maps.js';
import { createNavigation, sampleEdge } from '../navigation.js';
import { parseMovement } from '../speech.js';

for (const map of maps) {
  test(map.title + ' has a reachable destination with reversible decisions', () => {
    const graph = createNavigation(map);
    const pending = [{ node: graph.start, facing: map.initialHeading, previous: null }];
    const visited = new Set();
    let reachesDestination = false;
    for (const { node, facing, previous } of pending) {
      if (node === graph.destination) {
        reachesDestination = true;
        continue;
      }
      const key = node + '|' + previous;
      if (visited.has(key)) continue;
      visited.add(key);
      for (const command of ['straight', 'left', 'right']) {
        const edge = graph.chooseEdge(node, facing, command, previous);
        if (!edge) continue;
        assert.notEqual(edge.to, previous);
        assert.deepEqual(sampleEdge(edge, 0).point, map.nodes[node]);
        assert.deepEqual(sampleEdge(edge, 1).point, map.nodes[edge.to]);
        pending.push({ node: edge.to, facing: edge.arrival, previous: node });
      }
    }
    assert.ok(reachesDestination);
    assert.ok(visited.size > 5);
  });
}

test('recognizes the three directions and rejects ambiguous instructions', () => {
  assert.equal(parseMovement('Please go straight ahead!'), 'straight');
  assert.equal(parseMovement('Turn right at the intersection.'), 'right');
  assert.equal(parseMovement('Turn left at Minzu Road.'), 'left');
  for (const words of ['Turn around', 'Turn left then turn right', 'Do not turn left', 'Cross the road', 'Hello']) {
    assert.equal(parseMovement(words), null, words);
  }
});
