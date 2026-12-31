import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../count.js';
const page = (list, key = null) => ({ accounts: list.map((a) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(a)); return { pubkey: 'x', account: { data: [b.toString('base64'), 'base64'] } }; }), paginationKey: key });
const M = 1e6;
test('reads a page of balances, in both shapes the server can send', () => {
  const r = C.readPage(page([5, 0, 964137669904171n], 'abc'));
  assert.deepEqual([...r.amounts], [5, 0, 964137669904171]); assert.equal(r.next, 'abc');
  assert.equal(C.readPage({ context: {}, value: page([1]) }).amounts[0], 1);
  assert.throws(() => C.readPage({ nope: 1 })); assert.throws(() => C.readPage({ accounts: [{ account: { data: ['AAAA', 'base64'] } }] }));
});
test('counts ghosts, leaves out empty wallets and pools', () => {
  // $0.50 a coin. Bags of 50c, $1, $2 and $500, a pool, and two empty wallets.
  const c = C.census([Float64Array.of(1 * M, 0, 4 * M), Float64Array.of(2 * M, 1000 * M, 900000 * M, 0)], { decimals: 6, price: 0.5, supply: 901007 * M, pools: [900000 * M] });
  assert.equal(c.total, 4); assert.equal(c.empty, 2);
  assert.deepEqual(c.at(1), { ghosts: 1, real: 3, share: 0.25 });
  assert.equal(c.at(0.5).ghosts, 0); assert.equal(c.at(1000).real, 0); assert.equal(c.middle, 2);
});
test('a pool is taken out once, even if a person holds the same amount', () => assert.equal(C.census([Float64Array.of(7, 7)], { decimals: 0, price: 1, supply: 14, pools: [7] }).total, 1));
test('the crowd of 100 runs smallest to biggest and splits where the count does', () => {
  const c = C.census([Float64Array.from({ length: 1000 }, (_, i) => i + 1)], { decimals: 0, price: 0.01, supply: 1 }), h = c.hundred;
  assert.equal(h.length, 100); assert.deepEqual([...h].sort((a, b) => a - b), h); assert.equal(c.crowd(1), 10); assert.equal(h.filter((x) => x < 1).length, 10);
});
test('the crowd never hides the last real holder or the only ghost', () => {
  const c = C.census([new Float64Array(5000).fill(1), Float64Array.of(1e6)], { decimals: 0, price: 0.01, supply: 1 });
  assert.equal(c.crowd(1), 99); assert.equal(c.crowd(0.001), 0); assert.equal(C.census([Float64Array.of(1)], { decimals: 0, price: 0.01, supply: 1 }).crowd(1), 100);
});
test('identical bags are counted from ten up', () => {
  assert.equal(C.census([new Float64Array(10).fill(3)], { decimals: 0, price: 1, supply: 30 }).twins, 10);
  assert.equal(C.census([new Float64Array(9).fill(3)], { decimals: 0, price: 1, supply: 27 }).twins, 0);
});
test('top ten share', () => assert.equal(C.census([Float64Array.from({ length: 20 }, () => 5)], { decimals: 0, price: 1, supply: 100 }).top, 0.5));
test('nobody home', () => { const c = C.census([Float64Array.of(0, 0)], { decimals: 0, price: 1, supply: 1 }); assert.equal(c.total, 0); assert.equal(c.empty, 2); assert.deepEqual(c.hundred, []); });
test('tells people from pools', () => {
  assert.equal(C.isPerson('4ivNGr4Bzm2W4f3u7Ci8dsGvk1mH5JvyrJ9DPmR7tBcj'), true);
  assert.equal(C.isPerson('5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1'), false); // Raydium's pool authority
});
test('addresses', () => { const a = 'Ai66LHZG9MCzg1WKdawwqduVAXpNDUuV8M3uyq5ppump'; assert.equal(C.findAddress('https://pump.fun/coin/' + a), a); assert.equal(C.findAddress('nope'), null); });
test('numbers read naturally', () => {
  assert.equal(C.money(15.9e6), '$15.9M'); assert.equal(C.money(13200), '$13.2K'); assert.equal(C.money(3.41), '$3.41'); assert.equal(C.money(0.42), '42¢'); assert.equal(C.money(0.001), 'under 1¢'); assert.equal(C.money(999.7), '$1K'); 
  assert.equal(C.price(0.01653), '$0.0165'); assert.equal(C.price(0.000001659), '$0.00000166'); assert.equal(C.percent(0.884), '88%'); assert.equal(C.percent(0.9996), 'over 99.9%');
});
test('bag tags round down', async () => {
  const { tagText } = await import('../crowd.js');
  assert.deepEqual([0.004, 0.29, 0.999, 1, 9.99, 340.7, 1250, 12500, 2.55e6].map(tagText), ['0¢', '29¢', '99¢', '$1', '$9', '$340', '$1.2K', '$12K', '$2.5M']);
});
test('reads your bag', () => assert.deepEqual(['50', '$1,200', '2.5k', '.5', '1m', '', 'abc', '-5', '0', '5 sol'].map(C.readBag), [50, 1200, 2500, 0.5, 1e6, null, null, null, null, null]));
test('verdicts', () => assert.deepEqual([0, 0.249, 0.25, 0.5, 0.75, 1].map(C.verdict), ['is mostly real', 'is mostly real', 'has a few ghosts', 'is haunted', 'is a ghost town', 'is a ghost town']));
test('a made-up pool cannot set the price', () => {
  // Real numbers from $CATE on Dec 31, 2026: a pool against a worthless coin claimed $335 and $20.7M of liquidity.
  const m = 'cate', SOL = 'So11111111111111111111111111111111111111112', pool = (q, priceUsd, priceNative, quote, usd) => ({ baseToken: { address: m }, quoteToken: { address: q }, priceUsd, priceNative, liquidity: { quote, usd } });
  const real = pool(SOL, '0.01669', '0.0002772', 9817.8, 1184766), fake = pool('milk', '335.035', '15.7705', 262184, 20698314), dead = pool(SOL, '0.00001745', '0.000000285', 17.2, 1053);
  assert.equal(C.pickPair([fake, dead, real], m), real);
  assert.equal(C.pickPair([fake, pool('a', '0.0164', '1', 1, 1), pool('b', '0.0165', '1', 1, 1)], m).priceUsd, '0.0165');
  assert.equal(C.pickPair([{ ...real, liquidity: undefined }], m).priceUsd, '0.01669'); assert.equal(C.pickPair([], m), null); assert.equal(C.pickPair(null, m), null);
});
