import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

const hello = {
  type: 'hello', protocol: 'agent-fun/bars-replay/v1', seed: '1',
  symbols: [{ symbol: 'SOL', mint: 'So11111111111111111111111111111111111111112', price_scale: 0, qty_scale: 0 }],
  capital: { quote: 'USDC', quote_scale: 6, quote_units: '10000000000' },
  bar_interval: '1h', first_close_ms: 3600000, warmup_bars: 26,
  caps: { max_open_positions: 3, max_orders_per_bar: 3, max_weight_bps: 2500, shorts: false, leverage: false },
  fees: { fee_bps: 10, slippage_bps: 5, min_notional_quote_units: '1000000' }, latency_bars: 1,
};
function batch(seq: number, held = false, equity = '10000000000') {
  const p = String(100 + seq);
  return {
    type: 'batch', seq, t: (seq + 1) * 3600000,
    bars: [{ symbol: 'SOL', t: (seq + 1) * 3600000, o: p, h: p, l: p, c: p, v: null,
      o_depth: ['10000000000000'], c_depth: ['10000000000000'] }],
    fills: [] as object[],
    account: { cash_quote_units: held ? '8000000000' : equity,
      equity_quote_units: equity,
      positions: held ? [{ symbol: 'SOL', qty: '10', cost_quote_units: '1260000000' }] : [] },
  };
}
function replay(batches: ReturnType<typeof batch>[]) {
  const done = { type: 'done', seq: batches.length, reason: 'end_of_data', account: batches.at(-1)!.account };
  const input = [hello, ...batches, done].map(x => JSON.stringify(x)).join('\n') + '\n';
  const run = () => spawnSync(process.execPath, ['main.ts'], { input, encoding: 'utf8', env: {}, timeout: 10000 });
  const a = run();
  const b = run();
  assert.equal(a.status, 0, a.stderr);
  assert.equal(b.status, 0, b.stderr);
  assert.equal(a.stdout, b.stdout);
  return a.stdout.trim().split('\n').map(line => JSON.parse(line));
}

test('warmup is silent; only confirmed bullish momentum enters; zero depth skips', () => {
  const batches = Array.from({ length: 28 }, (_, i) => batch(i));
  batches[27].bars[0].c_depth = ['0'];
  const replies = replay(batches);
  for (const reply of replies.slice(0, 26)) assert.deepEqual(reply.orders, []);
  assert.equal(replies[26].orders[0].side, 'buy');
  assert.deepEqual(replies[27].orders, []);
});

test('gap latches an exit, rejection cannot cancel it, and filled exit starts cooldown', () => {
  const batches = Array.from({ length: 32 }, (_, i) => batch(i, i >= 27 && i <= 29));
  batches[27].fills = [{ status: 'filled', side: 'buy', symbol: 'SOL', price: '126' }];
  batches[27].bars = [];
  batches[29].fills = [{ status: 'rejected', side: 'sell', symbol: 'SOL', reason: 'max_slippage' }];
  batches[30].fills = [{ status: 'filled', side: 'sell', symbol: 'SOL', price: '130' }];
  const replies = replay(batches);
  assert.deepEqual(replies[27].orders, []);
  assert.equal(replies[28].orders[0].side, 'sell');
  assert.equal(replies[29].orders[0].side, 'sell');
  assert.deepEqual(replies[30].orders, []);
  assert.deepEqual(replies[31].orders, []);
});

test('18% drawdown permanently blocks re-entry even after account recovery', () => {
  const batches = Array.from({ length: 30 }, (_, i) => batch(i));
  batches[27].account.equity_quote_units = '8200000000';
  const replies = replay(batches);
  assert.equal(replies[26].orders[0].side, 'buy');
  for (const reply of replies.slice(27)) assert.deepEqual(reply.orders, []);
});
