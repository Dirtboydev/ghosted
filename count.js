// Ghosted: the counting. No network and no page here. Tested in test/count.test.mjs.

export const TOKEN = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
export const TOKEN_2022 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
export const LINES = [0.1, 1, 10, 100, 1000];

const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
export function decode58(s) {
  let n = 0n;
  for (const c of s) { const i = ALPHABET.indexOf(c); if (i < 0) throw new Error('not base58'); n = n * 58n + BigInt(i); }
  const out = [];
  while (n) { out.unshift(Number(n & 255n)); n >>= 8n; }
  for (const c of s) { if (c !== '1') break; out.unshift(0); }
  return Uint8Array.from(out);
}
export function findAddress(text) {
  for (const m of String(text).match(/[1-9A-HJ-NP-Za-km-z]{32,44}/g) || []) if (decode58(m).length === 32) return m;
  return null;
}

// A wallet a person can sign for sits on this curve. Pools and lockers are run by programs and don't.
const P = 2n ** 255n - 19n, mod = (a) => ((a % P) + P) % P;
const pow = (b, e) => { let r = 1n; b = mod(b); while (e) { if (e & 1n) r = (r * b) % P; b = (b * b) % P; e >>= 1n; } return r; };
const D = mod(-121665n * pow(121666n, P - 2n));
export function isPerson(address) {
  const b = decode58(address); let y = 0n;
  for (let i = 31; i >= 0; i--) y = (y << 8n) | BigInt(i === 31 ? b[i] & 127 : b[i]);
  if (y >= P) return false;
  const y2 = (y * y) % P, x2 = mod((y2 - 1n) * pow(D * y2 + 1n, P - 2n));
  return x2 === 0n || pow(x2, (P - 1n) / 2n) === 1n;
}

export function readMint(account) {
  const d = account?.data?.parsed;
  if (!d || d.type !== 'mint' || ![TOKEN, TOKEN_2022].includes(account.owner)) return null;
  return { program: account.owner, decimals: d.info.decimals, supply: Number(d.info.supply) };
}
// One page of wallets. Only the balance is asked for: 8 bytes each, so big coins stay quick on a phone.
export function readPage(result) {
  const page = result?.value?.accounts ? result.value : result;
  if (!Array.isArray(page?.accounts)) throw new Error('unexpected answer');
  const amounts = new Float64Array(page.accounts.length), view = new DataView(new ArrayBuffer(8));
  page.accounts.forEach((a, i) => {
    const s = atob(a.account.data[0]); if (s.length !== 8) throw new Error('unexpected answer');
    for (let k = 0; k < 8; k++) view.setUint8(k, s.charCodeAt(k));
    amounts[i] = Number(view.getBigUint64(0, true));
  });
  return { amounts, next: page.paginationKey || null };
}

// pages: every balance found. pools: balances held by programs, taken out one by one.
export function census(pages, { decimals, price, supply, pools = [], top = null }) {
  let n = 0; for (const p of pages) n += p.length;
  const raw = new Float64Array(n); let at = 0; for (const p of pages) { raw.set(p, at); at += p.length; }
  raw.sort();
  const drop = new Map(); for (const a of pools) if (a > 0) drop.set(a, (drop.get(a) || 0) + 1);
  const kept = raw.filter((a) => { if (!(a > 0)) return false; const left = drop.get(a); if (left) { drop.set(a, left - 1); return false; } return true; });
  const worth = kept.map((a) => (a / 10 ** decimals) * price), total = worth.length;
  const under = (dollars) => { let lo = 0, hi = total; while (lo < hi) { const m = (lo + hi) >> 1; if (worth[m] < dollars) lo = m + 1; else hi = m; } return lo; };
  let twins = 0; for (let i = 0; i < total;) { let j = i; while (j < total && kept[j] === kept[i]) j++; if (j - i >= 10) twins += j - i; i = j; }
  const ten = kept.slice(-10).reduce((s, a) => s + a, 0);
  return {
    total, worth, empty: raw.findIndex((a) => a > 0) < 0 ? n : raw.findIndex((a) => a > 0), twins,
    middle: total ? worth[total >> 1] : 0, top: top ?? (supply ? ten / supply : 0),
    at: (line) => { const ghosts = under(line); return { ghosts, real: total - ghosts, share: total ? ghosts / total : 0 }; },
    // 100 holders picked evenly from the smallest bag to the biggest, and how many of them are ghosts.
    hundred: total ? Array.from({ length: 100 }, (_, i) => worth[Math.min(total - 1, Math.floor(((i + 0.5) / 100) * total))]) : [],
    crowd: (line) => { const g = under(line); return g === 0 ? 0 : g === total ? 100 : Math.min(99, Math.max(1, Math.round((g / total) * 100))); },
  };
}

// Reads "$50", "1,200" or "2.5k". Anything else is null.
export function readBag(text) {
  const m = String(text).trim().toLowerCase().match(/^\$?\s*(\d[\d,]*\.?\d*|\.\d+)\s*([km]?)$/); if (!m) return null;
  const n = parseFloat(m[1].replace(/,/g, '')) * ({ k: 1e3, m: 1e6 }[m[2]] || 1); return n > 0 ? n : null;
}
// Anyone can open a pool against a worthless coin and make up a price, so only pools holding real SOL or
// dollars are trusted, and the one with the most of it wins. The coin's own side of the pool counts for nothing.
const HARD = new Set(['So11111111111111111111111111111111111111112', 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', 'USD1ttGY1N17NEEHLmELoaybftRBUSErhqYiQzvEmuB']);
export function pickPair(pairs, mint) {
  const mine = (Array.isArray(pairs) ? pairs : []).filter((p) => p?.baseToken?.address === mint && +p.priceUsd > 0), hard = mine.filter((p) => HARD.has(p.quoteToken?.address));
  const behind = (p) => (p.liquidity?.quote || 0) * (+p.priceUsd / +p.priceNative) || 0;
  if (hard.length) return hard.sort((a, b) => behind(b) - behind(a) || (b.volume?.h24 || 0) - (a.volume?.h24 || 0))[0];
  // No such pool: take the middle price, so one made-up pool can't set it.
  return mine.sort((a, b) => a.priceUsd - b.priceUsd)[(mine.length - 1) >> 1] || null;
}

// The line people repeat. Same cut-offs for every coin.
export const verdict = (share) => share >= 0.75 ? 'is a ghost town' : share >= 0.5 ? 'is haunted' : share >= 0.25 ? 'has a few ghosts' : 'is mostly real';
export const whole = (n) => Math.round(n).toLocaleString('en-US');
export function money(n) {
  if (!(n > 0)) return '$0';
  if (n < 0.01) return 'under 1¢';
  if (n < 1) return Math.round(n * 100) + '¢';
  if (n < 999.5) return '$' + (n < 100 ? n.toFixed(2).replace(/\.00$/, '') : Math.round(n));
  for (const [size, tail] of [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']]) if (n >= size * 0.9995) { const x = n / size; return '$' + (x >= 100 ? x.toFixed(0) : +x.toFixed(1)) + tail; }
}
export function price(n) {
  if (n >= 0.01) return '$' + n.toFixed(n >= 1 ? 2 : 4);
  return '$' + n.toFixed(Math.min(12, 2 - Math.floor(Math.log10(n)))).replace(/0+$/, '');
}
export function percent(x) {
  const p = x * 100;
  return p === 0 ? '0%' : p < 0.1 ? 'under 0.1%' : p > 99.9 && p < 100 ? 'over 99.9%' : p >= 10 && p < 99 ? Math.round(p) + '%' : +p.toFixed(1) + '%';
}
