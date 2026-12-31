// Ghosted: the counting. No network and no page here. Tested in test/count.test.mjs.

export const TOKEN = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
export const TOKEN_2022 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
export const LINES = [0.1, 1, 10, 100, 1000];
// Bag sizes on the chart. Each column is ten times the one before it.
export const EDGES = [0.01, 0.1, 1, 10, 100, 1000, 10000];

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
    columns: [0, ...EDGES].map((from, i) => under(EDGES[i] ?? Infinity) - under(from)),
  };
}

// Shares the blocks out between columns. A column with anyone in it always gets at least one block.
export function blocks(columns, max = 420) {
  const total = columns.reduce((a, b) => a + b, 0); if (!total) return { counts: columns.map(() => 0), each: 0 };
  if (total <= max) return { counts: [...columns], each: 1 };
  const exact = columns.map((c) => (c / total) * max), counts = exact.map((x, i) => (columns[i] ? Math.max(1, Math.floor(x)) : 0));
  const order = exact.map((x, i) => [x - Math.floor(x), i]).filter(([, i]) => exact[i] >= 1).sort((a, b) => b[0] - a[0]);
  let left = max - counts.reduce((a, b) => a + b, 0);
  for (const [, i] of order) { if (left <= 0) break; counts[i]++; left--; }
  return { counts, each: total / max };
}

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
