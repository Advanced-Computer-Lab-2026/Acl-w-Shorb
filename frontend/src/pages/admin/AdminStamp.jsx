import { useLayoutEffect, useRef, useState } from 'react';
import useAuth from '../../context/useAuth';
import { drawAdminStamp } from './drawAdminStamp';

const rest = { x: 0, y: 0, pitch: 74, twist: 0, roll: 0, depth: -340 };
const contact = { x: 0, y: 1, pitch: 0, twist: 0, roll: 0, depth: 0 };
// y is progress from the resting spot to the paper. Depth is toward the viewer.
const poses = [
  [0, rest],
  [0.18, { x: 5, y: 0.18, pitch: 106, twist: -26, roll: -9, depth: -240 }],
  [0.42, { x: 4, y: 0.84, pitch: 45, twist: -12, roll: -5, depth: -55 }],
  [0.54, { ...contact, y: 1.08, depth: 40 }],
  [0.62, contact],
  [0.71, contact],
  [0.81, { x: -3, y: 1.06, pitch: 26, twist: 6, roll: 4, depth: 25 }],
  [1, rest],
];

function poseAt(t) {
  if (t >= 1) return rest;
  const next = poses.findIndex(([at]) => at >= t);
  if (next <= 0) return rest;
  const [start, a] = poses[next - 1];
  const [end, b] = poses[next];
  const u = (t - start) / (end - start);
  const eased = u * u * (3 - 2 * u);
  return Object.fromEntries(Object.keys(a).map(key => [key, a[key] + (b[key] - a[key]) * eased]));
}

export default function AdminStamp({ title = 'Administrator', inline = false }) {
  const { user } = useAuth();
  const paper = useRef(null);
  const pivot = useRef(null);
  const canvas = useRef(null);
  const play = useRef(null);
  const [impression, setImpression] = useState(0);

  useLayoutEffect(() => {
    const art = canvas.current;
    const ctx = art.getContext('2d');
    const restingScale = inline ? 0.62 : 1;
    let frame = 0;
    let pose = rest;
    let startX, startY, travelX, travelY, width, height;
    function draw() {
      if (!ctx) return;
      ctx.clearRect(0, 0, art.clientWidth, art.clientHeight);
      ctx.save();
      ctx.translate(startX + travelX * pose.y + pose.x, startY + travelY * pose.y);
      const scale = restingScale + (1 - restingScale) * Math.min(pose.y, 1);
      ctx.scale(scale, scale);
      drawAdminStamp(ctx, width, height, pose);
      ctx.restore();
    }
    function fit() {
      const bounds = art.getBoundingClientRect();
      const sheet = paper.current.getBoundingClientRect();
      const stand = pivot.current.getBoundingClientRect();
      const ratio = window.devicePixelRatio || 1;
      art.width = Math.ceil(bounds.width * ratio);
      art.height = Math.ceil(bounds.height * ratio);
      ctx?.setTransform(ratio, 0, 0, ratio, 0, 0);
      startX = stand.left + stand.width / 2 - bounds.left;
      startY = stand.top + stand.height * (inline ? 0.92 : 0.63) - bounds.top;
      travelX = sheet.left + sheet.width / 2 - bounds.left - startX;
      travelY = sheet.top + sheet.height / 2 - bounds.top - startY;
      width = sheet.width;
      height = sheet.height;
      draw();
    }
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(art);
    observer.observe(paper.current);
    observer.observe(pivot.current);
    function print() {
      setImpression(previous => previous + 1);
    }
    play.current = () => {
      if (frame) return;
      if (!ctx || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        print();
        return;
      }
      const started = performance.now();
      let printed = false;
      function tick(now) {
        const t = Math.min(1, (now - started) / 1220);
        pose = poseAt(t);
        draw();
        if (!printed && t >= 0.62) {
          printed = true;
          print();
        }
        frame = t < 1 ? requestAnimationFrame(tick) : 0;
      }
      frame = requestAnimationFrame(tick);
    };
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      play.current = null;
    };
  }, [inline]);

  return (
    <section className={inline ? 'admin-stamp admin-stamp-inline' : 'admin-stamp'} aria-label="Staff identity">
      <div ref={paper} className="admin-stamp-paper" aria-live="polite">
        {/* A quiet call to action on the blank paper until the stamp prints the name (dashboards only). */}
        {!inline && impression === 0 && <p className="admin-stamp-hint">Press the stamp to sign</p>}
        <div key={impression} className="admin-stamp-ink" data-printed={impression > 0}>
          {inline ? <strong className="admin-stamp-role">{title}</strong> : <h2>{title}</h2>}
          <div className="admin-stamp-details">
            <p>{user.fullName}</p>
            <p>{user.email}</p>
          </div>
        </div>
      </div>
      <button type="button" className="admin-stamp-button" onClick={() => play.current?.()} aria-label="Stamp your name and email">
        <span className="admin-stamp-pivot" ref={pivot} aria-hidden="true" />
      </button>
      <canvas className="admin-stamp-art" ref={canvas} aria-hidden="true" />
    </section>
  );
}
