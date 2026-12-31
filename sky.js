// The chart and the ghosts. Each block is a group of holders. When its bag falls under
// the line it turns into a ghost, leaves the chart and drifts across the page.
import { blocks, whole, EDGES } from './count.js?v=2';
const INK = '#17193a', LINE = '#ff4a26', NAMES = ['1¢', '10¢', '$1', '$10', '$100', '$1K', '$10K'];
const rnd = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const mix = (a, b, t) => a + (b - a) * t, smooth = (x) => x * x * (3 - 2 * x);

export function ghost(g, x, y, s, { alpha = 1, sway = 0, look = 0, fill = '#fff', eyes = INK, tilt = 0 } = {}) {
  g.save(); g.globalAlpha *= alpha; g.translate(x, y); g.rotate(tilt); const w = s * 0.42, h = s * 0.5;
  g.beginPath(); g.moveTo(-w, h * 0.86); g.lineTo(-w, -h + w); g.arc(0, -h + w, w, Math.PI, 0); g.lineTo(w, h * 0.86);
  // The hem ripples as it flies.
  for (let k = 0; k < 3; k++) { const x0 = w - (k * 2 * w) / 3, x1 = x0 - (2 * w) / 3; g.quadraticCurveTo((x0 + x1) / 2, h * (0.52 + 0.2 * Math.sin(sway + k * 1.7)) , x1, h * (0.86 + 0.1 * Math.sin(sway + k * 2.1))); }
  g.closePath(); g.fillStyle = fill; g.fill();
  if (s > 9) { g.fillStyle = eyes; const f = look * w * 0.16, face = s > 20;
    for (const e of face ? [-1] : [-1, 1]) { g.beginPath(); g.ellipse(e * w * 0.36 + f, -h * 0.24, w * 0.15, w * 0.22, 0, 0, 7); g.fill(); }
    // Bigger ghosts wink and stick their tongue out.
    if (face) {
      g.lineCap = 'round'; g.strokeStyle = eyes; g.lineWidth = w * 0.1;
      g.beginPath(); g.moveTo(w * 0.2 + f, -h * 0.2); g.quadraticCurveTo(w * 0.38 + f, -h * 0.36, w * 0.56 + f, -h * 0.2); g.stroke();
      g.fillStyle = LINE; g.beginPath(); g.roundRect(w * 0.0 + f, h * 0.09, w * 0.27, w * 0.42, [0, 0, w * 0.135, w * 0.135]); g.fill();
      g.beginPath(); g.moveTo(-w * 0.24 + f, h * 0.05); g.quadraticCurveTo(w * 0.06 + f, h * 0.15, w * 0.36 + f, h * 0.03); g.stroke();
    }
  }
  g.restore();
}

export function sky(canvas, chart) {
  const g = canvas.getContext('2d'); let W = 0, H = 0, box = {}, cols = [], units = [], data = null, line = 1, size = 10, step = 0;
  const DROP = 34, HEAD = 34;
  function layout() {
    const d = Math.min(2, devicePixelRatio || 1), r = canvas.getBoundingClientRect(), c = chart.getBoundingClientRect(); if (!r.width) return;
    W = r.width; H = r.height; const pw = Math.round(W * d), ph = Math.round(H * d); if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; } g.setTransform(d, 0, 0, d, 0, 0);
    box = { x: c.left - r.left, y: c.top - r.top + HEAD, w: c.width, h: c.height - DROP - HEAD, bottom: c.bottom - r.top - DROP }; place(true);
  }
  function place(keep) {
    if (!data || !W) return;
    const { counts, each } = blocks(data.columns, W < 760 ? 300 : 420), n = counts.length, slot = box.w / n, room = slot * (W < 760 ? 0.86 : 0.8), most = Math.max(...counts);
    size = Math.min(26, room); while (size > 3 && Math.ceil(most / Math.max(1, Math.floor(room / size))) * size > box.h) size -= 0.25;
    const per = Math.max(1, Math.floor(room / size)), old = keep ? units : []; units = []; cols = [];
    counts.forEach((c, i) => {
      const wide = Math.min(per, Math.max(1, c)), left = box.x + slot * i + (slot - wide * size) / 2; cols.push({ x: box.x + slot * (i + 0.5), top: box.bottom - Math.ceil(c / per) * size, count: data.columns[i] });
      for (let k = 0; k < c; k++) { const id = units.length, was = old[id]; units.push({ col: i, x: left + ((k % per) + 0.5) * size, y: box.bottom - (Math.floor(k / per) + 0.5) * size, go: was ? was.go : 0, wait: rnd(id) * 1.5, seed: rnd(id + 900) * 6.283, side: rnd(id + 300) - 0.5, stays: false }); }
    });
    data.each = each; pick();
  }
  const under = (col) => col <= NAMES.indexOf(label(line));
  // A couple dozen ghosts keep drifting around; the rest fade away.
  function pick() { const out = units.filter((u) => under(u.col)); units.forEach((u) => { u.stays = false; }); const n = Math.min(W < 760 ? 13 : 24, out.length); for (let i = 0; i < n; i++) out[Math.floor((i + 0.5) * out.length / n)].stays = true; }
  const label = (v) => NAMES[EDGES.indexOf(v)];
  const gone = () => units.length ? units.reduce((n, u) => n + (under(u.col) ? Math.min(1, u.go * 3.2) : 0), 0) / Math.max(1, units.filter((u) => under(u.col)).length) : 1;
  function draw(now, dt, still) {
    if (!W) return; g.clearRect(0, 0, W, H); if (!data) return; step = still ? 0 : now / 1000;
    const slot = box.w / 8; g.globalAlpha = 1;
    g.font = `700 ${W < 760 ? 12 : 14}px "Hanken Grotesk",system-ui,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.fillStyle = INK; g.fillRect(box.x, box.bottom, box.w, 2);
    NAMES.forEach((t, i) => { const x = box.x + slot * (i + 1); g.fillStyle = INK; g.fillRect(x - 0.5, box.bottom, 1, 7); g.fillText(t, x, box.bottom + 23); });
    // Chalk outlines where the ghosts used to be.
    g.lineWidth = 1; g.strokeStyle = 'rgba(23,25,58,.2)'; const p = size * 0.11;
    g.beginPath(); for (const u of units) if (u.go > 0.02) g.roundRect(u.x - size / 2 + p, u.y - size / 2 + p, size - 2 * p, size - 2 * p, size * 0.28); g.stroke();
    g.fillStyle = INK; g.beginPath(); for (const u of units) if (u.go <= 0.02) { const s = size - 2 * p; g.roundRect(u.x - size / 2 + p, u.y - size / 2 + p, s, s, [s * 0.5, s * 0.5, s * 0.14, s * 0.14]); } g.fill();
    cols.forEach((c, i) => { if (!c.count) return; g.fillStyle = INK; g.globalAlpha = under(i) ? 0.62 : 1; g.fillText(W < 760 && c.count >= 1e4 ? Math.round(c.count / 1000) + 'K' : whole(c.count), c.x, c.top - 10); }); g.globalAlpha = 1;
    for (const u of units) {
      const want = under(u.col) ? 1 : 0;
      if (still) u.go = want; else if (want) { if (u.wait > 0) u.wait -= dt; else u.go = Math.min(1, u.go + dt / 3.4); } else { u.go = Math.max(0, u.go - dt / 0.9); u.wait = rnd(u.seed * 100) * 1.1; }
      if (u.go <= 0.02) continue;
      const t = u.go, big = u.stays ? mix(size, W < 760 ? 25 : 34, smooth(t)) : mix(size, size * 1.35 + 4, smooth(Math.min(1, t * 2)));
      const lift = smooth(t), drift = Math.sin(step * (0.7 + Math.abs(u.side)) + u.seed);
      let x, y, a;
      if (u.stays) {
        // Slow loops across the whole page.
        const s = step * 0.055 * (0.7 + rnd(u.seed * 31)) + u.seed, tx = W * (0.5 + 0.54 * Math.sin(s * 1.3 + u.seed)), ty = H * (0.46 + 0.43 * Math.sin(s + u.seed * 3.1));
        x = mix(u.x, tx, lift) + drift * 7; y = mix(u.y, ty, lift) + Math.cos(step * 1.3 + u.seed) * 5; a = mix(1, 0.82, t);
      } else { x = u.x + (u.side * W * 0.42 + drift * 26) * lift; y = u.y - (box.h * 0.75 + H * 0.4 * rnd(u.seed * 57)) * lift; a = t < 0.35 ? 1 : 1 - (t - 0.35) / 0.65; }
      if (a > 0.01) ghost(g, x, y, big, { alpha: a, sway: step * 5 + u.seed, look: drift, tilt: drift * 0.12 });
    }
    // The line.
    const lx = box.x + slot * (NAMES.indexOf(label(line)) + 1), pill = W < 760 ? 50 : 58; g.fillStyle = LINE; g.fillRect(lx - 1.5, box.y - HEAD + 14, 3, box.bottom - box.y + HEAD - 14);
    g.beginPath(); g.roundRect(lx - pill / 2, box.y - HEAD, pill, 28, 14); g.fill(); g.fillStyle = '#210600'; g.textBaseline = 'middle'; g.fillText('‹ ' + label(line) + ' ›', lx, box.y - HEAD + 15);
  }
  return { layout, draw, gone, set(d) { data = d; place(false); }, line(v) { line = v; pick(); }, at(x) { const i = Math.round(x / (box.w / 8)) - 1; return EDGES[Math.max(1, Math.min(5, i))]; }, near(x) { return Math.abs(x - (box.w / 8) * (NAMES.indexOf(label(line)) + 1)) < 34; }, get each() { return data?.each || 0; }, label };
}
