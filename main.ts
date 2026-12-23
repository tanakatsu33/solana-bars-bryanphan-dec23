import { runBars, type BarsState, type OrderInput } from './vendor/makefun-bars.ts';

// No wall clock, environment, network, or randomness enters a decision.
interface Tracker {
  lastTime: number; observations: number; ema12: number; ema26: number;
  closes: number[]; confirmed: number; strength: number;
  entry: number; peak: number; opened: number; exiting: boolean; cooldown: number;
}
const book = new Map<string, Tracker>();
let executed = 0;
let highWater = 0n;
let riskHalted = false;
const smaller = (a: bigint, b: bigint) => a < b ? a : b;

function affordableImpact(state: BarsState, symbol: string, wanted: bigint): bigint {
  const depths = state.depthAt(symbol);
  if (!depths?.length || depths.some(value => value === 0n)) return 0n;
  // Bound total reciprocal-depth impact to 40 bps across all hops.
  const product = depths.reduce((a, b) => a * b, 1n);
  const reciprocal = depths.reduce((total, depth) => total + product / depth, 0n);
  const ceiling = product * 40n * 10n ** BigInt(state.hello.capital.quote_scale)
    / (reciprocal * 10000n * 1000000n);
  return smaller(wanted, ceiling);
}

await runBars({
  onHello(state) {
    highWater = state.equity;
    for (const { symbol } of state.hello.symbols) book.set(symbol, {
      lastTime: -1, observations: 0, ema12: 0, ema26: 0, closes: [],
      confirmed: 0, strength: 0, entry: 0, peak: 0, opened: -1,
      exiting: false, cooldown: -1,
    });
  },
  onBatch(state, batch) {
    const step = batch.seq - state.warmupBars;
    for (const fill of batch.fills) {
      if (fill.status !== 'filled') continue;
      executed++;
      const item = book.get(fill.symbol);
      if (!item) continue;
      if (fill.side === 'buy') {
        item.entry = Number(fill.price);
        item.peak = item.entry;
        item.opened = batch.seq;
        item.exiting = false;
      } else if (!state.positions.has(fill.symbol)) {
        item.exiting = false;
        item.cooldown = batch.seq + 2;
        item.confirmed = 0;
      }
    }
    const catchingUp = step >= 48 && executed < 8;
    const current = new Map<string, number>();
    for (const [symbol, item] of book) {
      const matches = batch.bars.filter(bar => bar.symbol === symbol);
      const bar = matches.length === 1 ? matches[0] : undefined;
      const price = bar ? Number(bar.c) : NaN;
      const valid = bar && bar.t === batch.t && /^\d+$/.test(bar.c)
        && Number.isFinite(price) && price > 0;
      const spacing = { '1h': 3600000, '1d': 86400000, '1m': 60000 }[state.hello.bar_interval];
      if (!valid || batch.t - item.lastTime !== spacing) {
        item.observations = 0;
        item.closes = [];
        item.confirmed = 0;
        // Unreliable observations cannot cancel an existing risk decision.
        if (state.positions.has(symbol)) item.exiting = true;
      }
      if (!valid) { item.lastTime = -1; continue; }
      item.lastTime = batch.t;
      if (item.observations === 0) item.ema12 = item.ema26 = price;
      else {
        item.ema12 = (11 * item.ema12 + 2 * price) / 13;
        item.ema26 = (25 * item.ema26 + 2 * price) / 27;
      }
      item.observations++;
      item.closes.push(price);
      if (item.closes.length > 7) item.closes.shift();
      item.strength = item.closes.length === 7 ? price / item.closes[0] - 1 : 0;
      const signal = item.observations >= 26 && price > item.ema12
        && item.ema12 > item.ema26 && item.strength > (catchingUp ? 0.0005 : 0.003);
      item.confirmed = signal ? item.confirmed + 1 : 0;
      current.set(symbol, price);
      if (state.positions.has(symbol)) item.peak = Math.max(item.peak, price);
    }
    if (state.warmingUp) return [];
    highWater = state.equity > highWater ? state.equity : highWater;
    riskHalted ||= state.equity * 100n <= highWater * 82n;
    const defensive = riskHalted;
    const output: OrderInput[] = [];
    const { caps, fees } = state.hello;
    for (const [symbol, position] of state.positions) {
      const item = book.get(symbol)!;
      const price = current.get(symbol);
      const stop = price !== undefined && (price < item.peak * 0.93
        || price < item.entry * 0.94 || price < item.ema12);
      if (defensive || stop || (catchingUp && batch.seq - item.opened >= 6)) item.exiting = true;
      if (item.exiting && price !== undefined && output.length < caps.max_orders_per_bar) {
        output.push({ side: 'sell', symbol, qty: position.qty, max_slippage_bps: 300 });
      }
    }
    if (defensive || step >= 70) return output;
    const candidates = [...book].filter(([symbol, item]) => current.has(symbol)
      && !state.positions.has(symbol) && batch.seq > item.cooldown
      && item.confirmed >= (catchingUp ? 1 : 2));
    candidates.sort(([a, x], [b, y]) => y.strength - x.strength || (a < b ? -1 : a > b ? 1 : 0));
    let available = state.cash;
    let remaining = Math.min(3, caps.max_open_positions) - state.positions.size;
    for (const [symbol] of candidates) {
      if (remaining <= 0 || output.length >= caps.max_orders_per_bar) break;
      const weight = BigInt(Math.min(2200, Math.floor(caps.max_weight_bps * 0.88)));
      let spend = smaller(available, state.equity * weight / 10000n);
      spend = smaller(spend, state.weightRoom(symbol) * 88n / 100n);
      spend = affordableImpact(state, symbol, spend);
      if (spend <= 0n || spend < BigInt(fees.min_notional_quote_units)) continue;
      output.push({ side: 'buy', symbol, notional_quote_units: spend, max_slippage_bps: 300 });
      available -= spend;
      remaining--;
    }
    return output;
  },
});
