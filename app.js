import * as C from './count.js?v=1';
import { sky, ghost } from './sky.js?v=1';
import { HELIUS_KEY } from './config.js';

const $ = (id) => document.getElementById(id);
const RPC = 'https://mainnet.helius-rpc.com/?api-key=' + encodeURIComponent((HELIUS_KEY || '').trim());
const still = matchMedia('(prefers-reduced-motion: reduce)').matches, air = sky($('sky'), $('chart'));
const MOST = 400000, PAGE = 10000;
let now = null, line = 1, turn = 0;
class Problem extends Error {}

/* ---------- reading the chain ---------- */
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url, options, tries = 3) {
  for (let i = 1; ; i++) {
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 25000);
    try {
      const r = await fetch(url, { ...options, signal: stop.signal });
      if (r.ok) return await r.json();
      if (r.status === 429 || r.status >= 500) { if (i < tries) { await nap(700 * i); continue; } throw new Problem('Too many people are counting right now. Wait a minute and try again.'); }
      throw new Error('HTTP ' + r.status);
    } catch (e) { if (e instanceof Problem || i >= tries || /HTTP 4/.test(e.message)) throw e; await nap(500 * i); }
    finally { clearTimeout(timer); }
  }
}
async function rpc(method, params) {
  const j = await get(RPC, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
  if (j.error) throw new Error(j.error.message); return j.result;
}
async function count(text, say) {
  const mint = C.findAddress(text);
  if (!mint) throw new Problem(text.trim() ? 'That doesn’t look like a coin address. Copy the full contract address and paste it again.' : 'Paste a coin address first.');
  const [account, pairs] = await Promise.all([rpc('getAccountInfo', [mint, { encoding: 'jsonParsed' }]), get('https://api.dexscreener.com/token-pairs/v1/solana/' + mint)]);
  const info = C.readMint(account?.value);
  if (!info) throw new Problem('That address isn’t a Solana coin. It might be a wallet or a trading pair.');
  const mine = (Array.isArray(pairs) ? pairs : []).filter((p) => p.baseToken?.address === mint && +p.priceUsd > 0).sort((a, b) => (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0));
  if (!mine.length) throw new Problem('That coin has no live price, so there’s no way to tell what a bag is worth.');
  const symbol = (mine[0].baseToken.symbol || '').replace(/^\$/, '').slice(0, 14), price = +mine[0].priceUsd;
  const pages = []; let key = null, found = 0, seen = 0, cut = false;
  for (let i = 0; ; i++) {
    if (seen >= MOST || i >= 150) { cut = true; break; }
    const p = C.readPage(await rpc('getProgramAccountsV2', [info.program, { encoding: 'base64', commitment: 'confirmed', limit: PAGE, dataSlice: { offset: 64, length: 8 }, filters: [{ memcmp: { offset: 0, bytes: mint } }], ...(key ? { paginationKey: key } : {}) }]));
    pages.push(p.amounts); seen += p.amounts.length; for (const a of p.amounts) if (a > 0) found++;
    say(found); if (!p.next) break; key = p.next;
  }
  // The biggest balances usually belong to pools and lockers. Take out the ones no person can sign for.
  let pools = [], top = null, checked = false;
  try {
    const big = (await rpc('getTokenLargestAccounts', [mint])).value, who = (await rpc('getMultipleAccounts', [big.map((b) => b.address), { encoding: 'jsonParsed' }])).value;
    const people = big.map((b, i) => ({ amount: Number(b.amount), person: who[i] ? C.isPerson(who[i].data.parsed.info.owner) : true }));
    checked = true; pools = people.filter((b) => !b.person).map((b) => b.amount); if (people.length - pools.length >= 10) top = people.filter((b) => b.person).slice(0, 10).reduce((s, b) => s + b.amount, 0) / info.supply;
  } catch { /* still a good count, with pools left in */ }
  const people = C.census(pages, { decimals: info.decimals, price, supply: info.supply, pools, top });
  if (!people.total) throw new Problem('Nobody’s holding that one. Not even a ghost.');
  return { mint, label: symbol ? '$' + symbol : mint.slice(0, 4) + '…' + mint.slice(-4), symbol, price, cap: mine[0].marketCap || mine[0].fdv || price * info.supply / 10 ** info.decimals, people, cut, seen, checked, at: new Date() };
}

/* ---------- a made-up coin, so the page is never empty ---------- */
function sample() {
  const list = [], add = (n, from, to) => { for (let i = 0; i < n; i++) list.push(Math.round(from * (to / from) ** ((i + 0.5) / n) * 1e6)); };
  add(2210, 0.0004, 0.01); add(3480, 0.01, 0.1); add(2655, 0.1, 1); add(842, 1, 10); add(531, 10, 100); add(214, 100, 1000); add(61, 1000, 10000); add(7, 10000, 60000);
  for (let i = 0; i < 1400; i++) list[2300 + i] = list[2300];
  return { label: '$SAMPLE', demo: true, price: 0.00118, cap: 1.18e6, people: C.census([Float64Array.from(list), new Float64Array(5120)], { decimals: 6, price: 1, supply: 1, top: 0.214 }) };
}

/* ---------- the words ---------- */
const has = () => air.label(line);
function numbers(k = 1) {
  const p = now.people, x = p.at(line), shown = Math.round(p.total - x.ghosts * k);
  $('real').textContent = C.whole(shown); $('ghosts').textContent = C.whole(Math.round(x.ghosts * k)); $('ghosts').nextElementSibling.textContent = Math.round(x.ghosts * k) === 1 ? 'ghost' : 'ghosts';
}
function words() {
  const p = now.people, x = p.at(line);
  $('line1').textContent = `of ${C.whole(p.total)}${now.cut ? '+' : ''} ${now.label} holders have ${has()} or more in it` + (now.demo ? '. This coin is made up. Paste a real one.' : '.');
  $('each').textContent = air.each > 1 ? `Each block is about ${C.whole(air.each)} holders.` : 'Each block is one holder.';
  $('chart').setAttribute('aria-label', `Holders by bag size: ${p.columns.map((c, i) => `${C.whole(c)} ${i ? 'from ' + ['1¢', '10¢', '$1', '$10', '$100', '$1,000', '$10,000'][i - 1] : 'under 1¢'}`).join(', ')}.`);
  const rows = [['Ghosts', C.percent(x.share)], ['Market cap per real holder', x.real ? C.money(now.cap / x.real) : 'Nobody left'], ['The middle holder has', C.money(p.middle)],
    ['Top 10 wallets hold', now.checked === false ? 'Couldn’t check' : C.percent(p.top)], ['Same-size bags', p.twins ? C.whole(p.twins) + ' wallets' : 'None'], ['Empty wallets', C.whole(p.empty)]];
  $('facts').replaceChildren(...rows.map(([a, b]) => { const d = document.createElement('div'), t = document.createElement('dt'), v = document.createElement('dd'); t.textContent = a; v.textContent = b; d.append(t, v); return d; }));
  document.querySelectorAll('#lines button').forEach((b) => b.setAttribute('aria-pressed', +b.value === line));
}
function card() {
  if (now.demo) return;
  const cv = $('card'), g = cv.getContext('2d'), p = now.people, x = p.at(line), big = (s) => { g.font = `800 ${s}px "Bricolage Grotesque",system-ui,sans-serif`; }, small = (s, w = 700) => { g.font = `${w} ${s}px "Hanken Grotesk",system-ui,sans-serif`; };
  g.fillStyle = '#ccd2ef'; g.fillRect(0, 0, 1200, 675); g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.fillStyle = '#17193a';
  ghost(g, 72, 62, 42); g.fillStyle = '#17193a'; big(30); g.fillText('Ghosted', 104, 72); g.textAlign = 'right'; small(22); g.fillText(now.label + '  ' + C.money(now.cap) + ' market cap', 1146, 71); g.textAlign = 'left';
  let s = 178; const n = C.whole(x.real); do big(s); while (g.measureText(n).width > 720 && --s > 60); g.fillText(n, 48, 252); small(29); g.fillText(`of ${C.whole(p.total)}${now.cut ? '+' : ''} holders have ${has()} or more in it`, 54, 303);
  g.textAlign = 'right'; big(64); g.fillText(C.percent(x.share), 1146, 252); small(29); g.fillText('ghosts', 1146, 303); g.textAlign = 'left';
  const X = 54, W = 1092, base = 590, h = 196, slot = W / 8, b = C.blocks(p.columns, 300), most = Math.max(...b.counts); let q = 24; while (Math.ceil(most / Math.floor(slot * 0.84 / q)) * q > h) q -= 0.25; const per = Math.floor(slot * 0.84 / q), cut = C.EDGES.indexOf(line);
  b.counts.forEach((c, i) => { const wide = Math.min(per, c), left = X + slot * i + (slot - wide * q) / 2; for (let k = 0; k < c; k++) { const cx = left + ((k % per) + 0.5) * q, cy = base - (Math.floor(k / per) + 0.5) * q, r = q * 0.78; if (i <= cut) { const fly = Math.floor(k / per) >= Math.ceil(c / per) - 3 && c > per * 3; if (fly) { const z = Math.abs(Math.sin(k * 12.9 + i * 7.1)); ghost(g, cx + Math.sin(k * 5.3) * 26, Math.max(338, cy - 6 - z * 62), q * (1.1 + z * 0.6), { sway: k, look: Math.sin(k), tilt: Math.sin(k * 3) * 0.2 }); } else ghost(g, cx, cy, q * 0.98, { sway: k }); } else { g.fillStyle = '#17193a'; g.beginPath(); g.roundRect(cx - r / 2, cy - r / 2, r, r, [r / 2, r / 2, r * 0.14, r * 0.14]); g.fill(); } } });
  g.fillStyle = '#17193a'; g.fillRect(X, base, W, 2); small(19); g.textAlign = 'center'; ['1¢', '10¢', '$1', '$10', '$100', '$1K', '$10K'].forEach((t, i) => g.fillText(t, X + slot * (i + 1), base + 27));
  g.fillStyle = '#ff4a26'; g.fillRect(X + slot * (cut + 1) - 2, base - h - 8, 4, h + 8);
  g.fillStyle = '#17193a'; small(18, 500); g.textAlign = 'left'; g.fillText(now.at.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }) + ' UTC', X, 652); g.textAlign = 'right'; g.fillText('dirtboydev.github.io/ghosted', X + W, 652);
  cv.setAttribute('aria-label', `${now.label}: ${n} of ${C.whole(p.total)} holders have ${has()} or more. ${C.percent(x.share)} are ghosts.`);
}
const address = () => { const u = new URL(location.href.split(/[?#]/)[0]); u.searchParams.set('coin', now.mint); if (line !== 1) u.searchParams.set('line', line); return u.href; };
function setLine(v) { if (v === line && $('lines').querySelector('[aria-pressed=true]')) return; line = v; air.line(v); words(); card(); if (!now.demo) history.replaceState(null, '', address()); }
function show(r) { now = r; air.set({ columns: r.people.columns }); air.line(line); words(); $('share').hidden = !!r.demo; card(); }

/* ---------- running it ---------- */
async function run(text) {
  const mine = ++turn, s = $('status'); s.className = ''; s.textContent = 'Finding the coin…'; $('try').hidden = true; $('go').disabled = true;
  try {
    const r = await count(text, (n) => { if (mine === turn) s.textContent = C.whole(n) + ' holders found so far…'; });
    if (mine !== turn) return; s.textContent = r.cut ? 'This coin is huge, so Ghosted stopped after ' + C.whole(r.seen) + ' wallets.' : ''; show(r); history.replaceState(null, '', address());
    if (innerWidth < 760) document.querySelector('.tally').scrollIntoView({ behavior: still ? 'auto' : 'smooth' });
  } catch (e) { if (mine === turn) { s.className = 'bad'; s.textContent = e instanceof Problem ? e.message : 'Couldn’t read the chain. Check your connection and try again.'; } }
  finally { if (mine === turn) { $('go').disabled = false; $('try').hidden = false; } }
}
C.LINES.forEach((v) => { const b = document.createElement('button'); b.type = 'button'; b.value = v; b.textContent = air.label(v); b.addEventListener('click', () => setLine(v)); $('lines').append(b); });
let held = false; const chart = $('chart'), at = (e) => e.clientX - chart.getBoundingClientRect().left;
chart.addEventListener('pointerdown', (e) => { if (air.near(at(e))) { held = true; chart.setPointerCapture(e.pointerId); } });
chart.addEventListener('pointermove', (e) => { chart.classList.toggle('drag', held || air.near(at(e))); if (held) setLine(air.at(at(e))); });
for (const n of ['pointerup', 'pointercancel']) chart.addEventListener(n, () => { held = false; });
chart.addEventListener('touchmove', (e) => { if (held) e.preventDefault(); }, { passive: false });
$('form').addEventListener('submit', (e) => { e.preventDefault(); $('coin').blur(); run($('coin').value); });
document.querySelectorAll('[data-coin]').forEach((b) => b.addEventListener('click', () => { $('coin').value = b.dataset.coin; run(b.dataset.coin); }));
$('post').addEventListener('click', () => { const p = now.people, x = p.at(line); open('https://x.com/intent/post?' + new URLSearchParams({ text: `${now.label} has ${C.whole(p.total)} holders. ${C.whole(x.real)} of them have ${has()} or more in it.\n\n${C.percent(x.share)} ghosts`, url: address() }), '_blank', 'noopener'); });
$('save').addEventListener('click', () => $('card').toBlob(async (blob) => {
  const file = new File([blob], 'ghosted-' + (now.symbol || 'coin').toLowerCase().replace(/[^a-z0-9]/g, '') + '.png', { type: 'image/png' });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}));
$('copy').addEventListener('click', async () => { try { await navigator.clipboard.writeText(address()); $('copy').textContent = 'Copied'; } catch { $('copy').textContent = 'Couldn’t copy'; } setTimeout(() => { $('copy').textContent = 'Copy link'; }, 1800); });
const q = new URLSearchParams(location.search), first = +q.get('line'); if (C.LINES.includes(first)) line = first;
air.layout(); show(sample()); new ResizeObserver(() => { air.layout(); air.draw(performance.now(), 0, still); words(); }).observe($('hero')); document.fonts?.ready.then(() => { air.layout(); card(); });
let last = performance.now(); function frame(t) { const dt = Math.min(0.05, Math.max(0, (t - last) / 1000)); last = t; if (!document.hidden) { air.draw(t, dt, still); numbers(still ? 1 : air.gone()); } requestAnimationFrame(frame); } requestAnimationFrame(frame);
if (q.get('coin')) { $('coin').value = q.get('coin'); run(q.get('coin')); }
