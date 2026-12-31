// The big ghost at the top. He watches the pointer, winks, and bursts into small ghosts when tapped.
import { ghost } from './crowd.js?v=6';
const INK = '#17193a', BAGS = ['0¢', '3¢', '1¢', '0¢', '12¢', '2¢', '0¢', '7¢', '1¢', '40¢'];
const rnd = (i) => { const x = Math.sin(i * 91.7 + 47.3) * 43758.5453; return x - Math.floor(x); };

export function hero(canvas, still) {
  const g = canvas.getContext('2d'); let W = 0, H = 0, wide = true, t = 0, up = still ? 1 : 0, speed = 0, squash = 0, winkAt = 2.6, seen = true;
  const eye = { x: 0, y: 0, tx: 0, ty: 0 }, bits = [];
  const spot = () => wide ? { x: W * 0.755, y: H * 0.6, s: Math.min(H * 0.92, W * 0.44) } : { x: W * 0.5, y: H - Math.min(W * 0.33, 150), s: Math.min(W * 0.84, 380) };
  function layout() {
    const d = Math.min(2, devicePixelRatio || 1), r = canvas.getBoundingClientRect(); if (!r.width) return; W = r.width; H = r.height; wide = W >= 860;
    const pw = Math.round(W * d), ph = Math.round(H * d); if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; } g.setTransform(d, 0, 0, d, 0, 0); draw(0);
  }
  function small(x, y, s, tag, alpha, i) {
    const w = Math.sin(t * (1.2 + rnd(i)) + i * 2.1); ghost(g, x + w * s * 0.2, y, s, { alpha, sway: t * 5 + i, look: w, tilt: w * 0.14 });
    g.globalAlpha = alpha; g.fillStyle = INK; g.font = `700 ${Math.max(13, s * 0.27)}px "Hanken Grotesk",system-ui,sans-serif`; g.textAlign = 'center'; g.fillText(tag, x + w * s * 0.2, y + s * 0.84); g.globalAlpha = 1;
  }
  function draw(dt) {
    if (!W) return; t += dt; g.clearRect(0, 0, W, H); const p = spot();
    // He springs up from the bottom edge.
    if (!still) { speed += ((1 - up) * 46 - speed * 6.4) * dt; up += speed * dt; squash *= Math.exp(-dt * 5); }
    eye.x += (eye.tx - eye.x) * Math.min(1, dt * 9); eye.y += (eye.ty - eye.y) * Math.min(1, dt * 9);
    // Small ones drift up behind him, each with what it's holding.
    const n = wide ? 8 : 4; for (let i = 0; i < n; i++) {
      const top = wide ? 40 : p.y - p.s * 0.34, run = H - top + 160, y = H + 60 - ((t * 26 + ((i + 0.6) / n) * run) % run), side = i % 2 ? 1 : -1, s = (wide ? 58 : 38) + rnd(i + 7) * (wide ? 34 : 14);
      const x = p.x + side * p.s * (wide ? 0.43 + rnd(i + 3) * 0.2 : 0.41 + rnd(i + 3) * 0.06), a = Math.min(1, (y - top) / 70) * Math.min(1, up);
      if (a > 0) small(Math.min(W - s * 0.6, Math.max(wide ? W * 0.5 : s * 0.6, x)), y, s, BAGS[i % BAGS.length], a, i);
    }
    // The burst flies out from behind him.
    for (let i = bits.length - 1; i >= 0; i--) { const b = bits[i]; b.age += dt; b.vy += 90 * dt; b.vy *= 1 - dt * 1.6; b.vx *= 1 - dt * 1.6; b.x += b.vx * dt; b.y += b.vy * dt - 60 * dt; const a = Math.min(1, (2.2 - b.age) * 1.4); if (a <= 0) bits.splice(i, 1); else small(b.x, b.y, b.s, b.tag, a, b.i); }
    if (t > winkAt + 0.9) winkAt = t + 2.4 + rnd(Math.floor(t)) * 2.6; const wink = still || t > winkAt;
    const bob = Math.sin(t * 1.5) * p.s * 0.014, s = p.s * (1 + squash * 0.1);
    g.save(); g.translate(p.x, p.y + (1 - up) * p.s * 1.15 + bob); g.scale(1 + squash * 0.12, 1 - squash * 0.16);
    ghost(g, 0, 0, s, { sway: t * 2.6, look: eye.x, lookY: eye.y, wink, tongue: wink ? 1 : 0.62 + Math.sin(t * 3) * 0.05, tilt: Math.sin(t * 0.9) * 0.03 + eye.x * 0.03 }); g.restore();
  }
  const over = (x, y) => { const p = spot(); return Math.abs(x - p.x) < p.s * 0.42 && Math.abs(y - p.y) < p.s * 0.5; };
  addEventListener('pointermove', (e) => { if (!seen || still) return; const r = canvas.getBoundingClientRect(), p = spot(); eye.tx = Math.max(-1, Math.min(1, (e.clientX - r.left - p.x) / (W * 0.4))); eye.ty = Math.max(-1, Math.min(1, (e.clientY - r.top - p.y) / (H * 0.5))); }, { passive: true });
  canvas.addEventListener('click', (e) => {
    const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, p = spot(); if (still || !over(x, y)) return;
    squash = 1; winkAt = t; for (let i = 0; i < 11 && bits.length < 44; i++) { const a = -Math.PI * (0.08 + 0.84 * (i / 10)), v = p.s * (1.5 + Math.random() * 0.7); bits.push({ x: p.x, y: p.y - p.s * 0.1, vx: Math.cos(a) * v, vy: Math.sin(a) * v, s: 36 + Math.random() * 30, tag: BAGS[(i * 3) % BAGS.length], age: 0, i: i + bits.length }); }
  });
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; }).observe(canvas);
  return { layout, draw: (dt) => { if (seen) draw(dt); } };
}
