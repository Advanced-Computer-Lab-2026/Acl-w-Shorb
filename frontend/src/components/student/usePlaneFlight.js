import { useLayoutEffect, useRef } from 'react';

function takeRandom(values) {
  return values.splice(Math.floor(Math.random() * values.length), 1)[0];
}

function createGlide() {
  const weights = [0.65, 0.82, 1, 1.17, 1.36];
  const directions = [-1, -1, 1, 1, Math.random() < 0.5 ? -1 : 1];
  let end = 0;
  return Array.from({ length: 5 }, () => {
    const start = end;
    end += takeRandom(weights) / 5;
    const direction = takeRandom(directions);
    return { start, end, direction, height: 2 + Math.random() * 3 };
  });
}

// Start at the bar and gently rise or dip as the plane travels.
function glideHeight(distance, width, glide) {
  const phase = ((distance / width) % 1 + 1) % 1;
  const segment = glide.find(part => phase < part.end) ?? glide.at(-1);
  const angle = 2 * Math.PI * (phase - segment.start) / (segment.end - segment.start);
  return segment.direction * segment.height * (1 - Math.cos(angle)) / 2;
}

export default function usePlaneFlight(rail, progress, liveProgress, dragging) {
  const plane = useRef(null);
  const motion = useRef(null);
  const pendingFrame = useRef(null);
  useLayoutEffect(() => () => {
    cancelAnimationFrame(pendingFrame.current);
    pendingFrame.current = null;
  }, []);

  useLayoutEffect(() => {
    const element = plane.current;
    if (!element) return;
    const width = rail.current.clientWidth;
    if (!width) return;
    const target = progress * width / 100;
    let flight = motion.current;
    if (!flight || flight.width !== width) {
      cancelAnimationFrame(pendingFrame.current);
      pendingFrame.current = null;
      flight = { width, base: target, x: target, y: 0, velocity: 0, glide: createGlide() };
      motion.current = flight;
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      cancelAnimationFrame(pendingFrame.current);
      pendingFrame.current = null;
      if (target !== flight.x) element.style.setProperty('--heading', target < flight.x ? '180deg' : '0deg');
      Object.assign(flight, { base: target, x: target, y: 0, velocity: 0 });
      element.style.setProperty('--flight-x', '0px');
      element.style.setProperty('--flight-y', '0px');
      element.style.setProperty('--flight-base', target + 'px');
      return;
    }

    // Keep the rendered position continuous when the pointer retargets a flight.
    element.style.setProperty('--flight-x', (flight.x - target) + 'px');
    flight.target = target;
    flight.home = liveProgress * width / 100;
    if (dragging && !flight.dragging && flight.base === flight.home) flight.glide = createGlide();
    flight.dragging = dragging;
    if (pendingFrame.current !== null) return;
    function advance(time) {
      const target = flight.target;
      const dt = Math.min(0.034, Math.max(0.001, (time - (flight.time ?? time - 16)) / 1000));
      flight.time = time;
      const error = flight.base - target;
      // A critically damped spring preserves forward momentum through reversals.
      const rate = 36;
      const decay = Math.exp(-rate * dt);
      const impulse = flight.velocity + rate * error;
      const next = target + (error + impulse * dt) * decay;
      flight.velocity = (flight.velocity - rate * impulse * dt) * decay;
      // Limit the distance per frame during fast flicks and the return flight.
      const maxStep = width * 1.25 * dt;
      const step = Math.max(-maxStep, Math.min(maxStep, next - flight.base));
      if (Math.abs(step) === maxStep) flight.velocity = step / dt;
      flight.base += step;
      const settled = Math.abs(flight.base - target) < 0.02 && Math.abs(flight.velocity) < 0.5;
      if (settled) flight.base = target;
      const x = flight.base;
      const y = glideHeight(x - flight.home, width, flight.glide);
      const dx = x - flight.x;
      const dy = y - flight.y;
      if (Math.hypot(dx, dy) > 0.025) {
        element.style.setProperty('--heading', Math.atan2(dy, dx) + 'rad');
      }
      flight.x = x;
      flight.y = y;
      element.style.setProperty('--flight-base', flight.base + 'px');
      element.style.setProperty('--flight-x', (flight.x - target) + 'px');
      element.style.setProperty('--flight-y', flight.y + 'px');
      pendingFrame.current = settled ? null : requestAnimationFrame(advance);
    }
    pendingFrame.current = requestAnimationFrame(advance);
  }, [progress, liveProgress, rail, dragging]);

  return plane;
}
