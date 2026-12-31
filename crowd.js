// The crowd: 100 holders standing in for all of them, each with what its bag is worth.
// Anyone under the line turns into a ghost.
const INK = '#17193a', LINE = '#ff4a26';
const rnd = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

export function ghost(g, x, y, s, { alpha = 1, sway = 0, look = 0, fill = '#fff', eyes = INK, tilt = 0, lookY = 0, wink = true, tongue = 1 } = {}) {
  g.save(); g.globalAlpha *= alpha; g.translate(x, y); g.rotate(tilt); const w = s * 0.42, h = s * 0.5;
  g.beginPath(); g.moveTo(-w, h * 0.86); g.lineTo(-w, -h + w); g.arc(0, -h + w, w, Math.PI, 0); g.lineTo(w, h * 0.86);
  // The hem ripples as it flies.
  for (let k = 0; k < 3; k++) { const x0 = w - (k * 2 * w) / 3, x1 = x0 - (2 * w) / 3; g.quadraticCurveTo((x0 + x1) / 2, h * (0.52 + 0.2 * Math.sin(sway + k * 1.7)) , x1, h * (0.86 + 0.1 * Math.sin(sway + k * 2.1))); }
  g.closePath(); g.fillStyle = fill; g.fill();
  if (s > 9) { g.fillStyle = eyes; const f = look * w * 0.16, face = s > 20;
    if (lookY) g.translate(0, lookY * h * 0.09);
    for (const e of face && wink ? [-1] : [-1, 1]) { g.beginPath(); g.ellipse(e * w * 0.36 + f, -h * 0.24, w * 0.15, w * 0.22, 0, 0, 7); g.fill(); }
    // Bigger ghosts wink and stick their tongue out.
    if (face) {
      g.lineCap = 'round'; g.strokeStyle = eyes; g.lineWidth = w * 0.1;
      if (wink) { g.beginPath(); g.moveTo(w * 0.2 + f, -h * 0.2); g.quadraticCurveTo(w * 0.38 + f, -h * 0.36, w * 0.56 + f, -h * 0.2); g.stroke(); }
      g.fillStyle = LINE; g.beginPath(); g.roundRect(w * 0.0 + f, h * 0.09, w * 0.27, w * 0.42 * tongue, [0, 0, w * 0.135, w * 0.135]); g.fill();
      g.beginPath(); g.moveTo(-w * 0.24 + f, h * 0.05); g.quadraticCurveTo(w * 0.06 + f, h * 0.15, w * 0.36 + f, h * 0.03); g.stroke();
    }
  }
  g.restore();
}

export function person(g, x, y, s, alpha = 1) {
  g.save(); g.globalAlpha *= alpha; g.translate(x, y); g.fillStyle = INK;
  g.beginPath(); g.arc(0, -s * 0.27, s * 0.19, 0, 7); g.fill();
  g.beginPath(); g.roundRect(-s * 0.3, -s * 0.03, s * 0.6, s * 0.46, [s * 0.27, s * 0.27, s * 0.07, s * 0.07]); g.fill(); g.restore();
}

// Where everyone stands. The biggest bags are at the bottom, so the ghosts rise off the top.
export function spots(w, h, cols) {
  const rows = 100 / cols, cw = w / cols, top = 7, rh = (h - top) / rows, tag = Math.max(10.5, Math.min(14, cw * 0.27)), size = Math.min(cw * 0.86, rh - tag * 1.75);
  return { size, tag, at: (i) => ({ x: cw * ((i % cols) + 0.5), y: top + rh * Math.floor(i / cols) + size * 0.52, tagY: top + rh * Math.floor(i / cols) + size * 1.02 + tag }) };
}
// Always rounded down, so a bag just under the line never reads as if it made it.
export function tagText(n) { const x = n * (1 + 1e-9); return x < 1 ? Math.floor(x * 100) + '¢' : x < 1000 ? '$' + Math.floor(x) : x < 1e4 ? '$' + Math.floor(x / 100) / 10 + 'K' : x < 1e6 ? '$' + Math.floor(x / 1000) + 'K' : '$' + Math.floor(x / 1e5) / 10 + 'M'; }
const font = (px) => `700 ${px}px "Hanken Grotesk",system-ui,sans-serif`;

export function crowd(canvas) {
  const g = canvas.getContext('2d'); let W = 0, H = 0, bags = [], go = new Float64Array(100), ghosts = 0, front = 0, hold = 0, you = -1;
  function layout() {
    const d = Math.min(2, devicePixelRatio || 1), r = canvas.getBoundingClientRect(); if (!r.width) return; W = r.width; H = r.height;
    const pw = Math.round(W * d), ph = Math.round(H * d); if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; } g.setTransform(d, 0, 0, d, 0, 0);
  }
  // Moves the count along, drawn or not.
  function skip(dt, still) { hold = Math.max(0, hold - dt); if (still) front = ghosts; else if (!hold) front += Math.sign(ghosts - front) * Math.min(Math.abs(ghosts - front), dt * 34); }
  function draw(now, dt, still) {
    if (!W || !bags.length) return; g.clearRect(0, 0, W, H); const s = spots(W, H, W < 700 ? 10 : 20), t = still ? 0 : now / 1000;
    skip(dt, still); g.font = font(s.tag); g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    for (let i = 0; i < 100; i++) {
      const want = i < front ? 1 : 0;
      go[i] = still ? want : want ? Math.min(1, go[i] + dt * 3.2) : Math.max(0, go[i] - dt * 4);
      const p = s.at(i), k = go[i], sway = Math.sin(t * (1.1 + rnd(i) * 0.7) + i * 2.4), pop = 1 + Math.sin(k * Math.PI) * 0.28;
      if (k < 0.5) person(g, p.x, p.y, s.size * pop);
      else ghost(g, p.x + sway * s.size * 0.07, p.y - Math.sin(k * Math.PI) * s.size * 0.4 + Math.cos(t * 1.7 + i) * s.size * 0.05, s.size * pop, { sway: t * 5 + i, look: sway, tilt: sway * 0.1 });
      if (i === you) { const w = g.measureText('You').width + s.tag * 0.9; g.fillStyle = LINE; g.beginPath(); g.roundRect(p.x - w / 2, p.tagY - s.tag * 1.02, w, s.tag * 1.36, s.tag * 0.68); g.fill(); g.fillStyle = '#210600'; g.fillText('You', p.x, p.tagY); }
      else { g.fillStyle = INK; g.fillText(tagText(bags[i]), p.x, p.tagY); }
    }
  }
  return { layout, draw, skip, set(list) { bags = list; go = new Float64Array(100); front = 0; hold = 0.8; }, line(n) { ghosts = n; }, you(i) { you = i; }, get done() { return ghosts ? front / ghosts : 1; } };
}
