import * as C from './count.js?v=5';
import { crowd, ghost, person, spots, tagText } from './crowd.js?v=5';
import { hero } from './hero.js?v=5';
import { HELIUS_KEY } from './config.js';

const $ = (id) => document.getElementById(id);
const RPC = 'https://mainnet.helius-rpc.com/?api-key=' + encodeURIComponent((HELIUS_KEY || '').trim());
const still = matchMedia('(prefers-reduced-motion: reduce)').matches, air = crowd($('crowd')), big = hero($('ghost'), still);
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
const NAMES = { 0.1: '10¢', 1: '$1', 10: '$10', 100: '$100', 1000: '$1K' }, has = () => NAMES[line];
function numbers(k = 1) { const x = now.people.at(line); $('share').textContent = C.percent(k === 1 ? x.share : Math.round(x.share * k * 100) / 100); }
function words() {
  const p = now.people, x = p.at(line), n = p.crowd(line), plus = now.cut ? '+' : '';
  $('what').textContent = `A ghost is a wallet with less than ${has()} of the coin in it. It still gets counted as a holder.`;
  $('line1').textContent = `of ${now.label} holders are ghosts` + (now.demo ? '. This coin is made up.' : '');
  $('all').textContent = C.whole(p.total) + plus; $('line2').textContent = `With ${has()} or more`; $('real').textContent = C.whole(x.real) + plus;
  $('each').textContent = `If ${now.label} had 100 holders, and what each bag is worth:`;
  $('crowd').setAttribute('aria-label', `A crowd of 100 holders. ${n} are ghosts and ${100 - n} have ${has()} or more.`);
  const rows = [['The middle holder has', C.money(p.middle)], ['Market cap per real holder', x.real ? C.money(now.cap / x.real) : 'Nobody left'], ['Top 10 wallets hold', now.checked === false ? 'Couldn’t check' : C.percent(p.top)], ['Same-size bags', p.twins ? C.whole(p.twins) + ' wallets' : 'None']];
  $('facts').replaceChildren(...rows.map(([a, b]) => { const d = document.createElement('div'), t = document.createElement('dt'), v = document.createElement('dd'); t.textContent = a; v.textContent = b; d.append(t, v); return d; }));
  document.querySelectorAll('#lines button').forEach((b) => b.setAttribute('aria-pressed', +b.value === line));
}
// Where your own bag would stand.
function mine() {
  const text = $('bag').value, bag = C.readBag(text), out = $('rank'); air.you(-1);
  if (!text.trim()) { out.textContent = ''; return; }
  if (!bag) { out.textContent = 'Type a dollar amount, like 50'; return; }
  const p = now.people, below = p.at(bag).ghosts / p.total, ghosts = p.crowd(line); let spot = Math.min(99, Math.floor(below * 100));
  spot = bag < line ? Math.min(spot, Math.max(0, ghosts - 1)) : Math.max(spot, Math.min(99, ghosts)); air.you(spot);
  out.textContent = (below === 0 ? 'The smallest bag there' : `Bigger than ${C.percent(below)} of holders`) + (bag < line ? ', and a ghost' : '');
}

/* ---------- coins you've counted ---------- */
let list = []; try { const old = JSON.parse(localStorage.getItem('ghosted') || '[]'); if (Array.isArray(old)) list = old.filter((c) => c && C.findAddress(c.mint) === c.mint && [c.total, c.real, c.cap].every(Number.isFinite) && typeof c.label === 'string'); } catch { /* starts empty */ }
function saveList() { try { localStorage.setItem('ghosted', JSON.stringify(list)); } catch { /* lasts until the page closes */ } }
function remember(r) { const x = r.people.at(1); list = [{ mint: r.mint, label: r.label, total: r.people.total, real: x.real, share: x.share, cap: r.cap, cut: r.cut }, ...list.filter((c) => c.mint !== r.mint)].slice(0, 12); saveList(); drawList(); }
function drawList() {
  $('list').hidden = !list.length;
  $('rows').replaceChildren(...[...list].sort((a, b) => b.real - a.real).map((c) => {
    const tr = document.createElement('tr'), plus = c.cut ? '+' : '', cell = (v, wide) => { const td = document.createElement('td'); if (wide) td.className = 'wide'; td.append(v); return td; }, b = document.createElement('button');
    b.type = 'button'; b.textContent = c.label; b.title = 'Count it again'; b.addEventListener('click', () => { $('coin').value = c.mint; scrollTo({ top: 0, behavior: still ? 'auto' : 'smooth' }); run(c.mint); });
    tr.append(cell(b), cell(C.whole(c.real) + plus), cell(C.percent(1 - c.real / c.total)), cell(C.whole(c.total) + plus, true), cell(C.money(c.cap), true)); return tr;
  }));
}
function card() {
  if (now.demo) return;
  const cv = $('card'), g = cv.getContext('2d'), p = now.people, x = p.at(line), n = p.crowd(line), INK = '#17193a', big = (s) => { g.font = `800 ${s}px "Bricolage Grotesque",system-ui,sans-serif`; }, small = (s, w = 700) => { g.font = `${w} ${s}px "Hanken Grotesk",system-ui,sans-serif`; };
  g.fillStyle = '#ccd2ef'; g.fillRect(0, 0, 1200, 675); g.textBaseline = 'alphabetic'; g.fillStyle = INK;
  const share = C.percent(x.share); let s = 190; g.textAlign = 'left'; do big(s); while (g.measureText(share).width > 640 && --s > 60); g.fillText(share, 44, 190); small(34); g.fillText(`of ${now.label} holders are ghosts`, 52, 242);
  g.textAlign = 'right'; small(24); g.fillText('Holders it shows', 1148, 72); g.fillText(`With ${has()} or more`, 1148, 172); big(52); g.fillText(C.whole(p.total) + (now.cut ? '+' : ''), 1148, 124); g.fillText(C.whole(x.real) + (now.cut ? '+' : ''), 1148, 224);
  const place = spots(1108, 320, 20); g.save(); g.translate(46, 278); g.textAlign = 'center'; small(14);
  p.hundred.forEach((bag, i) => { const q = place.at(i), w = Math.sin(i * 5.3); if (i < n) ghost(g, q.x + w * 3, q.y, place.size, { sway: i, look: w, tilt: w * 0.12 }); else person(g, q.x, q.y, place.size); g.fillStyle = INK; g.fillText(tagText(bag), q.x, q.tagY); }); g.restore();
  g.fillStyle = INK; small(20); g.textAlign = 'left'; g.fillText(now.at.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }) + ' UTC, ' + C.money(now.cap) + ' market cap', 52, 648); g.textAlign = 'right'; g.fillText('dirtboydev.github.io/ghosted', 1148, 648);
  cv.setAttribute('aria-label', `${share} of ${now.label} holders are ghosts. ${C.whole(x.real)} of ${C.whole(p.total)} have ${has()} or more.`);
}
const address = () => { const u = new URL(location.href.split(/[?#]/)[0]); u.searchParams.set('coin', now.mint); if (line !== 1) u.searchParams.set('line', line); return u.href; };
function setLine(v) { if (v === line && $('lines').querySelector('[aria-pressed=true]')) return; line = v; air.line(now.people.crowd(v)); words(); mine(); card(); if (!now.demo) history.replaceState(null, '', address()); }
function show(r) { now = r; air.set(r.people.hundred); air.line(r.people.crowd(line)); words(); mine(); if (!r.demo) remember(r); $('keep').hidden = !!r.demo; card(); }

/* ---------- running it ---------- */
async function run(text) {
  const mine = ++turn, s = $('status'); s.className = ''; s.textContent = 'Finding the coin…'; $('try').hidden = true; $('go').disabled = true;
  try {
    const r = await count(text, (n) => { if (mine === turn) s.textContent = C.whole(n) + ' holders found so far…'; });
    if (mine !== turn) return; s.textContent = r.cut ? 'This coin is huge, so Ghosted stopped after ' + C.whole(r.seen) + ' wallets.' : ''; show(r); history.replaceState(null, '', address());
    document.querySelector('.tally').scrollIntoView({ behavior: still ? 'auto' : 'smooth' });
  } catch (e) { if (mine === turn) { s.className = 'bad'; s.textContent = e instanceof Problem ? e.message : 'Couldn’t read the chain. Check your connection and try again.'; } }
  finally { if (mine === turn) { $('go').disabled = false; $('try').hidden = false; } }
}
C.LINES.forEach((v) => { const b = document.createElement('button'); b.type = 'button'; b.value = v; b.textContent = NAMES[v]; b.addEventListener('click', () => setLine(v)); $('lines').append(b); });
$('bag').addEventListener('input', mine);
$('clear').addEventListener('click', () => { list = []; saveList(); drawList(); });
$('coin').addEventListener('paste', () => setTimeout(() => { if (C.findAddress($('coin').value)) { $('coin').blur(); run($('coin').value); } }));
$('form').addEventListener('submit', (e) => { e.preventDefault(); $('coin').blur(); run($('coin').value); });
document.querySelectorAll('[data-coin]').forEach((b) => b.addEventListener('click', () => { $('coin').value = b.dataset.coin; run(b.dataset.coin); }));
$('post').addEventListener('click', () => { const p = now.people, x = p.at(line); open('https://x.com/intent/post?' + new URLSearchParams({ text: `${C.percent(x.share)} of ${now.label} holders are ghosts\n\nit shows ${C.whole(p.total)}. ${C.whole(x.real)} have ${has()} or more in it`, url: address() }), '_blank', 'noopener'); });
$('save').addEventListener('click', () => $('card').toBlob(async (blob) => {
  const file = new File([blob], 'ghosted-' + (now.symbol || 'coin').toLowerCase().replace(/[^a-z0-9]/g, '') + '.png', { type: 'image/png' });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}));
$('copy').addEventListener('click', async () => { try { await navigator.clipboard.writeText(address()); $('copy').textContent = 'Copied'; } catch { $('copy').textContent = 'Couldn’t copy'; } setTimeout(() => { $('copy').textContent = 'Copy link'; }, 1800); });
const q = new URLSearchParams(location.search), first = +q.get('line'); if (C.LINES.includes(first)) line = first;
drawList(); air.layout(); show(sample()); new ResizeObserver(() => { air.layout(); air.draw(performance.now(), 0, still); words(); }).observe($('crowd')); document.fonts?.ready.then(() => { air.layout(); card(); });
new ResizeObserver(() => big.layout()).observe($('ghost')); document.fonts?.ready.then(() => big.layout());
// The sample waits until someone scrolls to it.
let started = still; new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) started = true; }, { threshold: 0.1 }).observe(document.querySelector('.tally'));
let inView = true; new IntersectionObserver(([e]) => { inView = e.isIntersecting; }, { rootMargin: '80px' }).observe($('crowd'));
let last = performance.now(); function frame(t) { const dt = Math.min(0.05, Math.max(0, (t - last) / 1000)); last = t; if (!document.hidden) { big.draw(still ? 0 : dt); if (inView) air.draw(t, started ? dt : 0, still); else if (started) air.skip(dt); numbers(still ? 1 : air.done); } requestAnimationFrame(frame); } requestAnimationFrame(frame);
if (q.get('coin')) { $('coin').value = q.get('coin'); run(q.get('coin')); }
