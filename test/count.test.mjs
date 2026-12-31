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
test('every holder lands in exactly one column', () => {
  const v = [0.001, 0.01, 0.05, 0.1, 0.99, 1, 9, 10, 99, 100, 5000, 10000, 1e6].map((x) => Math.round(x * 1000));
  const c = C.census([Float64Array.from(v)], { decimals: 3, price: 1, supply: 1 });
  assert.deepEqual(c.columns, [1, 2, 2, 2, 2, 1, 1, 2]); assert.equal(c.columns.reduce((a, b) => a + b), v.length);
});
test('identical bags are counted from ten up', () => {
  assert.equal(C.census([new Float64Array(10).fill(3)], { decimals: 0, price: 1, supply: 30 }).twins, 10);
  assert.equal(C.census([new Float64Array(9).fill(3)], { decimals: 0, price: 1, supply: 27 }).twins, 0);
});
test('top ten share', () => assert.equal(C.census([Float64Array.from({ length: 20 }, () => 5)], { decimals: 0, price: 1, supply: 100 }).top, 0.5));
test('nobody home', () => { const c = C.census([Float64Array.of(0, 0)], { decimals: 0, price: 1, supply: 1 }); assert.equal(c.total, 0); assert.equal(c.empty, 2); assert.equal(C.blocks(c.columns).each, 0); });
test('blocks add up and never hide a small column', () => {
  const b = C.blocks([90000, 30000, 10000, 5000, 3000, 1500, 440, 14]);
  assert.equal(b.counts[7], 1); assert.ok(Math.abs(b.counts.reduce((x, y) => x + y) - 420) <= 2);
  assert.deepEqual(C.blocks([3, 0, 2]), { counts: [3, 0, 2], each: 1 });
});
test('tells people from pools', () => {
  assert.equal(C.isPerson('4ivNGr4Bzm2W4f3u7Ci8dsGvk1mH5JvyrJ9DPmR7tBcj'), true);
  assert.equal(C.isPerson('5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1'), false); // Raydium's pool authority
});
test('addresses', () => { const a = 'Ai66LHZG9MCzg1WKdawwqduVAXpNDUuV8M3uyq5ppump'; assert.equal(C.findAddress('https://pump.fun/coin/' + a), a); assert.equal(C.findAddress('nope'), null); });
test('numbers read naturally', () => {
  assert.equal(C.money(15.9e6), '$15.9M'); assert.equal(C.money(13200), '$13.2K'); assert.equal(C.money(3.41), '$3.41'); assert.equal(C.money(0.42), '42¢'); assert.equal(C.money(0.001), 'under 1¢'); assert.equal(C.money(999.7), '$1K'); 
  assert.equal(C.price(0.01653), '$0.0165'); assert.equal(C.price(0.000001659), '$0.00000166'); assert.equal(C.percent(0.884), '88%'); assert.equal(C.percent(0.9996), 'over 99.9%');
});
