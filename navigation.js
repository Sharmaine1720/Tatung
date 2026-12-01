const heading = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
const distance = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const delta = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
export function sampleEdge(edge, fraction) {
  let remaining = Math.min(Math.max(fraction, 0), 1) * edge.length;
  for (let i = 1; i < edge.path.length; i++) {
    const a = edge.path[i - 1];
    const b = edge.path[i];
    const length = distance(a, b);
    if (remaining <= length || i === edge.path.length - 1) {
      const portion = Math.min(1, remaining / length);
      return {
        point: [a[0] + (b[0] - a[0]) * portion, a[1] + (b[1] - a[1]) * portion],
        facing: heading(a, b),
      };
    }
    remaining -= length;
  }
}

export function createNavigation({ mapSize, nodes, connections, initialHeading }) {
  const start = 'gate';
  const destination = 'restaurant';
  const outgoing = Object.fromEntries(Object.keys(nodes).map((node) => [node, []]));

  for (const [from, to, street, crossing = false, bends = []] of connections) {
    const points = [nodes[from], ...bends, nodes[to]];
    const length = points.slice(1).reduce((sum, point, index) => sum + distance(points[index], point), 0);
    for (const [source, target, path] of [[from, to, points], [to, from, [...points].reverse()]]) {
      outgoing[source].push({
        from: source, to: target, street, crossing, path, length,
        heading: heading(path[0], path[1]),
        arrival: heading(path.at(-2), path.at(-1)),
      });
    }
  }

  const turns = { straight: 0, left: -Math.PI / 2, right: Math.PI / 2 };
  function chooseEdge(node, facing, command, previous = null) {
    const options = outgoing[node];
    const turn = turns[command];
    if (turn === undefined) return undefined;
    const candidates = options.map((edge) => [edge, Math.abs(delta(facing + turn, edge.heading))])
      .filter(([edge, error]) => {
        if (command !== 'left' && command !== 'right') return error <= Math.PI / 4;
        const relative = delta(facing, edge.heading) * Math.sign(turn);
        return edge.to !== previous && relative >= Math.PI / 4 && error <= Math.PI / 3;
      })
      .sort((a, b) => a[1] - b[1]);
    return candidates[0]?.[0];
  }

  function drawGraph(canvas) {
    canvas.width = mapSize.width;
    canvas.height = mapSize.height;
    const ctx = canvas.getContext('2d');
    for (const [from, to] of connections) {
      const edge = outgoing[from].find((item) => item.to === to);
      ctx.strokeStyle = edge.crossing ? '#ffdb29' : '#27eaff';
      ctx.lineWidth = 4;
      ctx.beginPath();
      edge.path.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
      ctx.stroke();
      const { point: [x, y], facing } = sampleEdge(edge, .5);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(facing);
      ctx.beginPath();
      ctx.moveTo(-8, -7);
      ctx.lineTo(5, 0);
      ctx.lineTo(-8, 7);
      ctx.stroke();
      ctx.restore();
    }
    for (const [name, [x, y]] of Object.entries(nodes)) {
      ctx.fillStyle = '#fc497c';
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = 'bold 16px system-ui';
      ctx.strokeStyle = '#082131';
      ctx.strokeText(name, x + 9, y + 5);
      ctx.fillStyle = 'white';
      ctx.fillText(name, x + 9, y + 5);
    }
  }

  return { chooseEdge, drawGraph, start, destination };
}
