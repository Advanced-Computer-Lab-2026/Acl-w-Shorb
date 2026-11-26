const radians = (angle) => angle * Math.PI / 180;

// The pad lies in XY. The handle extends along Z. All dimensions stay
// fixed as the camera sees the tool turn from its side to its top.
export function drawAdminStamp(ctx, width, height, pose) {
  const pitch = radians(pose.pitch);
  const twist = radians(pose.twist);
  const roll = radians(pose.roll);
  const project = ([x, y, z]) => {
    const u = x * Math.cos(twist) - y * Math.sin(twist);
    const v = x * Math.sin(twist) + y * Math.cos(twist);
    const depth = v * Math.sin(pitch) + z * Math.cos(pitch);
    const vertical = v * Math.cos(pitch) - z * Math.sin(pitch);
    const perspective = 800 / (800 - depth - pose.depth);
    return {
      x: (u * Math.cos(roll) - vertical * Math.sin(roll)) * perspective,
      y: (u * Math.sin(roll) + vertical * Math.cos(roll)) * perspective,
      depth,
    };
  };

  function surface(points, fill, outline = fill) {
    ctx.beginPath();
    points.forEach((point, i) => {
      if (i === 0) ctx.moveTo(point.x, point.y);
      else ctx.lineTo(point.x, point.y);
    });
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = outline;
    ctx.lineWidth = outline === fill ? 0.6 : 1.2;
    ctx.stroke();
  }

  // Join successive cross sections, painting the far sides first.
  function join(lower, upper, color, outline) {
    const sides = lower.map((p, i) => {
      const j = (i + 1) % lower.length;
      const points = [p, lower[j], upper[j], upper[i]];
      return { points, i, depth: points.reduce((sum, q) => sum + q.depth, 0) / 4 };
    });
    sides.sort((a, b) => a.depth - b.depth);
    sides.forEach(({ points, i }) => surface(points, color(i), outline));
  }

  function base() {
    const rectangle = (inset, z) => {
      const w = width / 2 + 3 - inset;
      const h = height / 2 + 3 - inset;
      return [[-w, -h], [w, -h], [w, h], [-w, h]].map(([x, y]) => project([x, y, z]));
    };
    const sole = rectangle(0, 0);
    const rim = rectangle(-2, 4);
    const bevel = rectangle(-2, 13);
    const deck = rectangle(3, 16);
    const bands = [
      [sole, rim, ['#303b69', '#202746', '#303b69', '#505e88']],
      [rim, bevel, ['#e0e6f1', '#aab7d1', '#c6d1e5', '#e0e6f1']],
      [bevel, deck, ['#ffffff', '#d3ddef', '#e4ebf5', '#ffffff']],
    ];
    if (pose.pitch > 90) bands.reverse();
    for (const [a, b, colors] of bands) join(a, b, (i) => colors[i], '#303b69');
    if (pose.pitch > 90) surface(sole, '#303b69', '#121752');
    else surface(deck, '#edf1f8', '#303b69');
  }

  function handle() {
    // Lathe profile from the stepped collar through the narrow waist to the domed grip.
    const profile = [
      [16, 28], [17, 29], [20, 29], [21, 27], [22, 28], [24, 27], [25, 21],
      [27, 19], [33, 17], [41, 15.5], [48, 15], [53, 15.5], [56, 17],
      [58, 20], [61, 23], [66, 25.5], [68, 25.75], [69, 25], [70, 25.7],
      [74, 25], [78, 23], [82, 19.5], [85, 15], [87, 9], [88, 2],
    ];
    if (pose.pitch > 90) profile.reverse();
    const sides = 40;
    let previous;
    for (const [z, radius] of profile) {
      const ring = Array.from({ length: sides }, (_, i) => {
        const angle = 2 * Math.PI * i / sides;
        return project([radius * Math.cos(angle), radius * Math.sin(angle), z]);
      });
      if (previous) join(previous, ring, (i) => {
        const light = (1 - Math.cos(2 * Math.PI * (i + 0.5) / sides + twist + 0.7)) / 2;
        return `hsl(224 37% ${(z <= 24 ? 35 : 52) + light * 46}%)`;
      });
      previous = ring;
    }
    surface(previous, pose.pitch > 90 ? '#303b69' : '#f6f8fc');
  }

  if (pose.pitch > 90) { handle(); base(); }
  else { base(); handle(); }
}
