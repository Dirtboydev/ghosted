import * as C from './count.js?v=7';
import { crowd, ghost, tagText } from './crowd.js?v=7';
import { hero } from './hero.js?v=7';
import { HELIUS_KEY } from './config.js';

const $ = (id) => document.getElementById(id);
const RPC = 'https://mainnet.helius-rpc.com/?api-key=' + encodeURIComponent((HELIUS_KEY || '').trim());
const still = matchMedia('(prefers-reduced-motion: reduce)').matches, air = crowd($('crowd')), big = hero($('ghost'), still);
const MOST = 1000000, PAGE = 10000;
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
  const pair = C.pickPair(pairs, mint);
  if (!pair) throw new Problem('That coin has no live price, so there’s no way to tell what a bag is worth.');
  const symbol = (pair.baseToken.symbol || '').replace(/^\$/, '').slice(0, 14), price = +pair.priceUsd;
  const pages = []; let key = null, found = 0, seen = 0, cut = false;
  // Older coins always use 165-byte accounts, and saying so lets the server jump straight to them.
  const ask = { encoding: 'base64', commitment: 'confirmed', dataSlice: { offset: 64, length: 8 }, filters: [...(info.program === C.TOKEN ? [{ dataSize: 165 }] : []), { memcmp: { offset: 0, bytes: mint } }] };
  const keep = (p) => { pages.push(p.amounts); seen += p.amounts.length; for (const a of p.amounts) if (a > 0) found++; say(found); };
  for (let i = 0; ; i++) {
    if (seen >= MOST) { cut = true; break; }
    // Nearly empty pages mean it's crawling. Start over and ask for everyone at once.
    if (i === 4 && seen < 2000) {
      pages.length = 0; found = seen = 0;
      try { keep(C.readPage({ accounts: await rpc('getProgramAccounts', [info.program, ask]) })); } catch { throw new Problem('Couldn’t read every holder of that coin, so there’s no count to show. Try again in a minute.'); }
      break;
    }
    if (i >= 200) throw new Problem('Couldn’t read every holder of that coin, so there’s no count to show. Try again in a minute.');
    const p = C.readPage(await rpc('getProgramAccountsV2', [info.program, { ...ask, limit: PAGE, ...(key ? { paginationKey: key } : {}) }]));
    keep(p); if (!p.next) break; key = p.next;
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
  return { mint, label: symbol ? '$' + symbol : mint.slice(0, 4) + '…' + mint.slice(-4), symbol, price, cap: pair.marketCap || pair.fdv || price * info.supply / 10 ** info.decimals, people, cut, seen, checked, at: new Date() };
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
// The verdict only ever means under $1. Any other line just states the number.
const says = () => { const x = now.people.at(line); return line === 1 ? C.verdict(x.share) : `has ${C.percent(x.share)} under ${has()}`; };
function numbers(k = 1) { const x = now.people.at(line); $('share').textContent = C.percent(k === 1 ? x.share : Math.round(x.share * k * 100) / 100); }
function words() {
  const p = now.people, x = p.at(line), n = p.crowd(line), plus = now.cut ? '+' : '';
  $('what').textContent = `A ghost is a wallet with less than ${has()} of the coin in it. It still gets counted as a holder.`;
  $('line1').textContent = `of ${now.label} holders are ghosts` + (now.demo ? '. This coin is made up.' : '');
  $('verdict').textContent = `${now.label} ${says()}`;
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
  const cv = $('card'), g = cv.getContext('2d'), p = now.people, x = p.at(line), INK = '#17193a', plus = now.cut ? '+' : '', share = C.percent(x.share);
  const big = (s) => { g.font = `800 ${s}px "Bricolage Grotesque",system-ui,sans-serif`; g.letterSpacing = -s * 0.035 + 'px'; }, small = (s) => { g.font = `700 ${s}px "Hanken Grotesk",system-ui,sans-serif`; g.letterSpacing = '0px'; };
  const fit = (text, s, room) => { do big(s); while (g.measureText(text).width > room && --s > 30); return s; };
  g.fillStyle = '#ff4a26'; g.fillRect(0, 0, 1200, 675); g.textBaseline = 'alphabetic'; g.textAlign = 'left';
  // The more ghosts the coin has, the bigger he gets.
  const s = 190 + 430 * x.share; ghost(g, 925, Math.max(662 - s * 0.36, 70 + s * 0.5), s, { sway: 1.2, look: -0.35, tilt: -0.05 });
  const spots5 = [[640, 520, 3], [1140, 120, 1], [690, 110, 2], [600, 330, 8]]; spots5.slice(0, Math.round(x.share * 4)).forEach(([a, b, k]) => { ghost(g, a, b, 66, { sway: k, look: Math.sin(k), tilt: Math.sin(k * 2) * 0.15 }); g.fillStyle = INK; small(19); g.textAlign = 'center'; g.fillText(tagText(p.hundred[Math.min(p.crowd(line) - 1, k * 9)] || 0), a, b + 56); g.textAlign = 'left'; });
  g.fillStyle = INK; const line1 = says(), one = line === 1 ? line1.lastIndexOf(' ') : line1.indexOf(' under'), rows = [now.label, line1.slice(0, one), line1.slice(one + 1)]; if (rows[1].length < 3) rows.splice(1, 2, line1);
  let y = 60; rows.forEach((t, i) => { const h = fit(t, rows.length === 3 ? 112 : 128, 540); y += h * (i ? 0.92 : 0.7); g.fillText(t, 50, y); });
  big(76); g.fillText(share, 50, 512); const w = g.measureText(share).width; small(27); g.fillText('of holders have', 66 + w, 478); g.fillText(`less than ${has()} in it`, 66 + w, 510);
  small(24); g.fillText(`${C.whole(x.real)}${plus} of ${C.whole(p.total)}${plus} have ${has()} or more`, 54, 560);
  small(19); g.fillText('dirtboydev.github.io/ghosted', 54, 632); const url = g.measureText('dirtboydev.github.io/ghosted').width; g.font = '500 19px "Hanken Grotesk",system-ui,sans-serif'; g.fillText(now.at.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }), 74 + url, 632);
  cv.setAttribute('aria-label', `${now.label} ${line1}. ${share} of holders have less than ${has()} in it. ${C.whole(x.real)} of ${C.whole(p.total)} have more.`);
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
$('post').addEventListener('click', () => { const p = now.people, x = p.at(line); open('https://x.com/intent/post?' + new URLSearchParams({ text: `${now.label} ${says()}\n\n${C.percent(x.share)} of holders have less than ${has()} in it. it shows ${C.whole(p.total)}. ${C.whole(x.real)} have ${has()} or more in it`, url: address() }), '_blank', 'noopener'); });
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
