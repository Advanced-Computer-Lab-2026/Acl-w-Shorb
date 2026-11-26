const radiusX = 17;
const radiusY = 21;

// In balloon-local coordinates the ellipse is a unit circle.
function touchesPaper({ x: cx, y: cy, size }, vertices) {
  const rx = radiusX * size;
  const ry = radiusY * size;
  let inside = false;
  for (let i = 0; i < vertices.length; i++) {
    const a = vertices[i];
    const b = vertices[(i + 1) % vertices.length];
    const ax = (a.x - cx) / rx;
    const ay = (a.y - cy) / ry;
    const dx = (b.x - a.x) / rx;
    const dy = (b.y - a.y) / ry;
    const nearest = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy)));
    if (Math.hypot(ax + nearest * dx, ay + nearest * dy) <= 1) return true;
    if ((ay > 0) !== (ay + dy > 0) && ax - ay * dx / dy > 0) inside = !inside;
  }
  return inside;
}

export default function createBalloons(svg, panel, button, spawnLeft) {
  const layer = svg.querySelector('.sling-balloons');
  const clip = svg.querySelector('#sling-balloon-clip rect');
  const active = new Set();
  let frame = 0;
  function bounds() {
    const rect = panel.getBoundingClientRect();
    const inverse = svg.getScreenCTM().inverse();
    const start = new DOMPoint(rect.left, rect.top).matrixTransform(inverse);
    const end = new DOMPoint(rect.right, rect.bottom).matrixTransform(inverse);
    return { start, end };
  }
  function rise(now) {
    const { start, end } = bounds();
    clip.setAttribute('x', start.x);
    clip.setAttribute('y', start.y);
    clip.setAttribute('width', end.x - start.x);
    clip.setAttribute('height', end.y - start.y);
    for (const balloon of active) {
      const elapsedSeconds = (now - balloon.born) / 1000;
      balloon.y = balloon.originY - elapsedSeconds * balloon.riseSpeed;
      if (balloon.y + 50 * balloon.size < start.y) {
        balloon.node.remove();
        active.delete(balloon);
      } else {
        balloon.node.setAttribute('transform', `translate(${balloon.x} ${balloon.y}) scale(${balloon.size})`);
      }
    }
    frame = active.size ? requestAnimationFrame(rise) : 0;
  }
  function spawn() {
    const { start, end } = bounds();
    const size = 1.35 + Math.random() * 0.55;
    const margin = (radiusX + 1) * size;
    const left = Math.max(start.x, spawnLeft) + margin;
    const right = end.x - margin;
    if (right < left) return;
    const x = left + Math.random() * (right - left);
    const y = end.y + (radiusY + 1) * size;
    const riseSpeed = 32 + Math.random() * 68;
    const node = document.createElementNS(svg.namespaceURI, 'g');
    const shape = document.createElementNS(svg.namespaceURI, 'use');
    shape.setAttribute('href', '#sling-balloon-shape');
    node.appendChild(shape);
    node.setAttribute('transform', `translate(${x} ${y}) scale(${size})`);
    layer.appendChild(node);
    active.add({ x, y, size, riseSpeed, originY: y, born: performance.now(), node, shape });
    if (!frame) frame = requestAnimationFrame(rise);
  }
  button.addEventListener('click', spawn);
  return {
    hit(x, y, angle, bank, outline, scale) {
      if (!active.size) return;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const vertices = outline.map(([px, py]) => ({
        x: x + scale * (px * cos - py * bank * sin),
        y: y + scale * (px * sin + py * bank * cos),
      }));
      for (const balloon of active) {
        if (!touchesPaper(balloon, vertices)) continue;
        active.delete(balloon);
        balloon.shape.setAttribute('href', '#sling-balloon-burst');
        balloon.shape.classList.add('sling-balloon-pop');
        balloon.shape.addEventListener('animationend', () => balloon.node.remove(), { once: true });
      }
    },
    clear() {
      active.clear();
      cancelAnimationFrame(frame);
      frame = 0;
      layer.replaceChildren();
    },
    dispose() {
      button.removeEventListener('click', spawn);
      this.clear();
    },
  };
}
