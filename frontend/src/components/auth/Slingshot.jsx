import { useEffect, useRef } from 'react';
import PaperPlaneArtwork from '../PaperPlaneArtwork';
import createBalloons from './balloons';

const home = { x: 105, y: 245 };
const restAngle = -25;
const artworkScale = 1.15;
const trailDashLength = 8;
const trailDashSpacing = 14;
// Start just inside the paper where its centerline meets the rear edge.
const tailAttachment = -14 * artworkScale;
// Outer vertices of the folded paper, before rotation and banking.
const wingOutline = [[-36, -23], [66, 0], [-24, 20], [-12, 4]];
const forkTransform = `translate(${home.x} ${home.y}) scale(${artworkScale}) translate(${-home.x} ${-home.y})`;
const rearAnchor = { x: home.x + (80 - home.x) * artworkScale, y: home.y + (233 - home.y) * artworkScale };
const frontAnchor = { x: home.x + (130 - home.x) * artworkScale, y: home.y + (257 - home.y) * artworkScale };

export default function Slingshot({ tapToSpawn }) {
  const scene = useRef(null);
  const spawnButton = useRef(null);
  useEffect(() => {
    const svg = scene.current;
    const pouch = svg.querySelector('.sling-pouch');
    const plane = svg.querySelector('.sling-plane');
    const bands = svg.querySelectorAll('.sling-band');
    const panel = svg.closest('.auth-scene');
    const button = spawnButton.current;
    const balloons = createBalloons(svg, panel, frontAnchor.x + 60);
    const masthead = svg.closest('.auth-shell').querySelector('.auth-masthead');
    const trail = svg.querySelector('.sling-trail');
    const impact = svg.querySelector('.sling-impact');
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let drag = null;
    let pressedSlingshot = false;
    let frame = 0;
    let offset = { x: 0, y: 0 };

    function placePouch(x, y) {
      pouch.setAttribute('transform', `translate(${x} ${y})`);
      for (const band of bands) {
        band.setAttribute('x2', x);
        band.setAttribute('y2', y);
      }
    }
    function placePlane(x, y, angle, bank = 1) {
      plane.setAttribute('transform', `translate(${x} ${y}) rotate(${angle}) scale(1 ${bank})`);
    }
    function reset({ keepTrail = false } = {}) {
      cancelAnimationFrame(frame);
      frame = 0;
      const pointer = drag?.pointer;
      drag = null;
      if (typeof pointer === 'number' && svg.hasPointerCapture(pointer)) svg.releasePointerCapture(pointer);
      offset = { x: 0, y: 0 };
      if (!keepTrail) trail.replaceChildren();
      impact.setAttribute('opacity', '0');
      plane.removeAttribute('pointer-events');
      placePouch(home.x, home.y);
      placePlane(home.x, home.y, restAngle);
    }
    function aim(dx, dy) {
      const distance = Math.hypot(dx, dy);
      const resistance = 1 / (1 + distance / 100);
      offset = { x: dx * resistance, y: dy * resistance };
      const x = home.x + offset.x;
      const y = home.y + offset.y;
      placePouch(x, y);
      placePlane(x, y, distance > 4 ? Math.atan2(-dy, -dx) * 180 / Math.PI : restAngle);
    }
    function release() {
      drag = null;
      const length = Math.hypot(offset.x, offset.y);
      if (length < 6 || reducedMotion.matches) return reset();
      plane.setAttribute('pointer-events', 'none');
      const speed = length * 12;
      const snapTime = 2 * length / speed;
      let vx = -offset.x / length * speed;
      let vy = -offset.y / length * speed;
      let x = home.x;
      let y = home.y;
      let impactTime = -Infinity;
      let liveDash;
      let lastMark;
      function leaveDash() {
        const dash = liveDash;
        dash.addEventListener('animationend', () => dash.remove(), { once: true });
        dash.classList.add('sling-trail-fading');
        liveDash = null;
      }
      function recordPosition(angle) {
        const dx = Math.cos(angle);
        const dy = Math.sin(angle);
        const tailX = x + tailAttachment * dx;
        const tailY = y + tailAttachment * dy;
        if (!liveDash) {
          liveDash = document.createElementNS(svg.namespaceURI, 'path');
          trail.appendChild(liveDash);
        }
        liveDash.setAttribute('d', `M${tailX} ${tailY} l${-trailDashLength * dx} ${-trailDashLength * dy}`);
        if (!lastMark || Math.hypot(tailX - lastMark.x, tailY - lastMark.y) >= trailDashSpacing) {
          lastMark = { x: tailX, y: tailY };
          leaveDash();
        }
      }
      const start = performance.now();
      let lastFlightTime = 0;
      function tick(now) {
        const age = (now - start) / 1000;
        if (age < snapTime) {
          const stretch = 1 - (age / snapTime) ** 2;
          const px = home.x + offset.x * stretch;
          const py = home.y + offset.y * stretch;
          placePouch(px, py);
          placePlane(px, py, Math.atan2(vy, vx) * 180 / Math.PI);
        } else {
          const t = age - snapTime;
          const dt = Math.min(t - lastFlightTime, 0.04);
          lastFlightTime = t;
          const recoil = -0.35 * Math.sin(t * 30) * Math.exp(-t * 9);
          placePouch(home.x + offset.x * recoil, home.y + offset.y * recoil);
          // Lift falls with forward speed, letting the glide tip into a descent.
          vx *= Math.exp(-0.45 * dt);
          vy += (160 - Math.min(70, Math.abs(vx) * 0.2) - 0.3 * vy) * dt;
          x += vx * dt;
          y += vy * dt;
          const bank = 1 - 0.13 * Math.sin(2 * t);
          if (vx > 0 || vy < 0) {
            // The divider is the edge of the panel, independent of the SVG's width.
            const bounds = panel.getBoundingClientRect();
            const toLocal = svg.getScreenCTM().inverse();
            const wall = new DOMPoint(bounds.right, bounds.top).matrixTransform(toLocal);
            const wallBottom = new DOMPoint(bounds.right, bounds.bottom).matrixTransform(toLocal).y;
            const header = masthead.getBoundingClientRect();
            const ceiling = new DOMPoint(header.left, header.bottom).matrixTransform(toLocal);
            const ceilingRight = new DOMPoint(header.right, header.bottom).matrixTransform(toLocal).x;
            const angle = Math.atan2(vy, vx);
            let leadingX = -Infinity;
            let contactY = y;
            let highestY = Infinity;
            let contactX = x;
            for (const [px, py] of wingOutline) {
              const dx = artworkScale * (px * Math.cos(angle) - py * bank * Math.sin(angle));
              const dy = artworkScale * (px * Math.sin(angle) + py * bank * Math.cos(angle));
              if (dy < highestY) {
                highestY = dy;
                contactX = x + dx;
              }
              if (dx <= leadingX) continue;
              leadingX = dx;
              contactY = y + dy;
            }
            if (vx > 0 && x + leadingX >= wall.x && contactY >= wall.y && contactY <= wallBottom) {
              x = wall.x - leadingX;
              vx *= -0.68;
              impactTime = t;
              impact.setAttribute('transform', `translate(${wall.x} ${contactY})`);
            }
            if (vy < 0 && y + highestY <= ceiling.y && contactX >= ceiling.x && contactX <= ceilingRight) {
              y = ceiling.y - highestY;
              vy *= -0.68;
              impactTime = t;
              impact.setAttribute('transform', `translate(${contactX} ${ceiling.y}) rotate(-90)`);
            }
          }
          if (Number.isFinite(impactTime)) {
            const progress = Math.min(1, (t - impactTime) / 0.22);
            impact.setAttribute('opacity', String(1 - progress));
            impact.firstElementChild.setAttribute('transform', `scale(${0.45 + progress})`);
            if (progress === 1) impactTime = -Infinity;
          }
          const heading = Math.atan2(vy, vx);
          balloons.hit(x, y, heading, bank, wingOutline, artworkScale);
          recordPosition(heading);
          placePlane(x, y, heading * 180 / Math.PI, bank);
          if (vy > 0 && plane.getBoundingClientRect().top >= window.innerHeight) {
            if (liveDash) leaveDash();
            return reset({ keepTrail: true });
          }
        }
        frame = requestAnimationFrame(tick);
      }
      frame = requestAnimationFrame(tick);
    }
    function point(e) {
      return new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse());
    }
    function rememberPress(e) {
      if (e.isPrimary) pressedSlingshot = Boolean(e.target.closest('.sling-grab'));
    }
    function spawnAtClick(e) {
      // A slingshot drag can deliver its click to the SVG because it captures the pointer.
      if (reducedMotion.matches || e.detail === 0 || pressedSlingshot || e.target.closest('.sling-grab')) return;
      balloons.spawnAt(point(e).x);
    }
    function down(e) {
      if (drag || !e.isPrimary || e.button !== 0 || !e.target.closest('.sling-grab')) return;
      e.preventDefault();
      if (frame) reset();
      drag = { pointer: e.pointerId, origin: point(e) };
      svg.setPointerCapture(e.pointerId);
    }
    function move(e) {
      if (drag?.pointer !== e.pointerId) return;
      const current = point(e);
      aim(current.x - drag.origin.x, current.y - drag.origin.y);
    }
    function up(e) {
      if (drag?.pointer !== e.pointerId) return;
      move(e);
      release();
    }
    function cancel(e) {
      if (drag?.pointer === e.pointerId) reset();
    }
    function keyDown(e) {
      if (e.key === 'Escape') return reset();
      if (e.code !== 'Space') return;
      e.preventDefault();
      if (drag || e.repeat) return;
      if (frame) reset();
      drag = { keyboard: true };
      aim(-94, 44);
    }
    function keyUp(e) {
      if (e.code === 'Space' && drag?.keyboard) {
        e.preventDefault();
        release();
      }
    }
    function blur() {
      if (drag) reset();
    }
    function blurPouch() {
      if (drag?.keyboard) reset();
    }
    const pointerEvents = { pointerdown: down, pointermove: move, pointerup: up, pointercancel: cancel, lostpointercapture: cancel };
    for (const [name, handler] of Object.entries(pointerEvents)) svg.addEventListener(name, handler);
    if (tapToSpawn) {
      panel.addEventListener('pointerdown', rememberPress, true);
      panel.addEventListener('click', spawnAtClick);
    }
    button?.addEventListener('click', balloons.spawnRandom);
    pouch.addEventListener('keydown', keyDown);
    pouch.addEventListener('keyup', keyUp);
    pouch.addEventListener('blur', blurPouch);
    reducedMotion.addEventListener('change', reset);
    reducedMotion.addEventListener('change', balloons.clear);
    window.addEventListener('blur', blur);
    reset();
    return () => {
      for (const [name, handler] of Object.entries(pointerEvents)) svg.removeEventListener(name, handler);
      if (tapToSpawn) {
        panel.removeEventListener('pointerdown', rememberPress, true);
        panel.removeEventListener('click', spawnAtClick);
      }
      button?.removeEventListener('click', balloons.spawnRandom);
      pouch.removeEventListener('keydown', keyDown);
      pouch.removeEventListener('keyup', keyUp);
      pouch.removeEventListener('blur', blurPouch);
      reducedMotion.removeEventListener('change', reset);
      reducedMotion.removeEventListener('change', balloons.clear);
      balloons.clear();
      window.removeEventListener('blur', blur);
      reset();
    };
  }, [tapToSpawn]);

  return (
    <figure className="sling-scene">
      <svg ref={scene} viewBox="0 0 620 355" role="group" aria-label="Paper plane slingshot">
        <defs>
          <clipPath id="sling-balloon-clip"><rect /></clipPath>
          <g id="sling-balloon-shape" stroke="#303b69" strokeWidth="1.7" strokeLinejoin="round">
            <line x1="0" y1="22" x2="0" y2="45" />
            <ellipse rx="17" ry="21" fill="#e0e7f3" />
            <path d="M0 20 l-2.7 5 h5.4 Z" fill="#c3cde3" />
            <path d="M-10 -5 Q-10 -12 -4 -15" fill="none" stroke="white" strokeLinecap="round" strokeWidth="2.5" />
          </g>
          <path id="sling-balloon-burst" d="M0 -15 v-8 M12 -10 l6 -5 M16 3 l8 2 M8 14 l4 7 M-8 14 l-4 7 M-16 3 l-8 2 M-12 -10 l-6 -5"
            fill="none" stroke="#303b69" strokeWidth="2" strokeLinecap="round" />
        </defs>
        <g className="sling-balloons" clipPath="url(#sling-balloon-clip)" aria-hidden="true" pointerEvents="none" />
        <g stroke="#121752" strokeLinecap="round" strokeLinejoin="round">
          <g className="sling-trail" fill="none" strokeWidth="2" opacity=".62" pointerEvents="none" aria-hidden="true" />
          <g className="sling-impact" opacity="0" pointerEvents="none" aria-hidden="true">
            <path d="M-4 -4 l-5 -6 M-7 0 h-8 M-4 4 l-5 6" fill="none" strokeWidth="2" />
          </g>
          <path className="sling-grab" pointerEvents="all"
            d="M74 234 Q74 225 81 226 Q87 227 87 234
               C87 251 94 265 105 268 C113 270 121 265 124 255
               Q126 248 132 251 Q138 253 136 260 C132 274 123 281 116 285
               Q112 287 112 294 L111 310 Q110 320 102 319 Q94 318 95 310
               L96 289 Q97 282 91 277 C79 267 73 249 74 234 Z"
            fill="none" strokeWidth="2.5" transform={forkTransform}
          />
          <line className="sling-band sling-grab" x1={rearAnchor.x} y1={rearAnchor.y} x2={home.x} y2={home.y} strokeWidth="2.5" />
          <g className="sling-plane sling-grab" transform={`translate(${home.x} ${home.y}) rotate(${restAngle})`} strokeWidth="1.8">
            <g transform={`scale(${artworkScale})`}>
              <rect x="-44" y="-31" width="118" height="59" rx="12" fill="transparent" stroke="none" />
              <PaperPlaneArtwork />
            </g>
          </g>
          <line className="sling-band sling-grab" x1={frontAnchor.x} y1={frontAnchor.y} x2={home.x} y2={home.y} strokeWidth="3" />
          <g className="sling-pouch sling-grab" transform={`translate(${home.x} ${home.y})`} role="button" tabIndex={0} aria-label="Pull back the slingshot" aria-describedby="sling-keys">
            <circle r="4" fill="#121752" />
            <circle className="sling-hit" r="33" fill="transparent" stroke="none" />
          </g>
        </g>
      </svg>
      <span id="sling-keys" className="sling-keys">Hold Space to draw, release to launch. Escape resets.</span>
      {!tapToSpawn && <button ref={spawnButton} type="button" className="sling-spawn">Spawn balloon</button>}
    </figure>
  );
}
