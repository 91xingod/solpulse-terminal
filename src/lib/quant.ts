export interface PoolItem {
  id: string;
  address: string;
  name: string;
  dex: string;
  baseSymbol: string;
  quoteSymbol: string;
  baseTokenAddress: string;
  priceUsd: number;
  reserveUsd: number;
  volume24hUsd: number;
  priceChange1h: number;
  priceChange24h: number;
  buys24h: number;
  sells24h: number;
  fdvUsd: number;
  createdAt: string | null;
}

export interface OhlcvCandle {
  ts: number; // unix seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface PoolHealthScore {
  score: number; // 0..100
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  feeAprEstimate: number;
  turnoverRatio: number;
  buyRatio: number;
  ageDays: number;
  riskFlags: string[];
}

export interface ClmmBacktestPoint {
  ts: number;
  price: number;
  lpTotalValue: number;
  lpNoFeeValue: number;
  hodlValue: number;
  cumFees: number;
  inRange: boolean;
}

export interface ClmmBacktestResult {
  points: ClmmBacktestPoint[];
  entryPrice: number;
  exitPrice: number;
  finalLpValue: number;
  finalHodlValue: number;
  feesEarnedUsd: number;
  impermanentLossUsd: number;
  impermanentLossPct: number;
  netPnlUsd: number;
  netPnlPct: number;
  vsHodlUsd: number;
  inRangePct: number;
  annualizedAprPct: number;
  concentrationFactor: number;
}

export interface PositionSizingResult {
  estimatedSlippagePct: number;
  effectiveExecutionPrice: number;
  riskBasedSizeUsd: number;
  liquiditySafeMaxUsd: number;
  recommendedSizeUsd: number;
  maxLossUsd: number;
  warning: string | null;
}

/**
 * Compute transparent 0-100 Liquidity Health & Rug-Risk Score for a Solana long-tail pool.
 */
export function scorePoolHealth(pool: PoolItem, feeTierPct = 0.25): PoolHealthScore {
  const riskFlags: string[] = [];

  // 1. Liquidity Depth (0..30)
  const reserve = Math.max(0, pool.reserveUsd);
  let depthScore = 0;
  if (reserve >= 5_000_000) depthScore = 30;
  else if (reserve >= 1_000_000) depthScore = 25;
  else if (reserve >= 250_000) depthScore = 20;
  else if (reserve >= 75_000) depthScore = 14;
  else if (reserve >= 25_000) depthScore = 8;
  else {
    depthScore = 3;
    riskFlags.push('Thin liquidity (<$25k TVL)');
  }

  // 2. Turnover Efficiency (Vol24h / TVL) (0..20)
  const turnoverRatio = reserve > 0 ? pool.volume24hUsd / reserve : 0;
  let turnoverScore = 0;
  if (turnoverRatio >= 0.4 && turnoverRatio <= 8) {
    turnoverScore = 20;
  } else if (turnoverRatio > 8 && turnoverRatio <= 25) {
    turnoverScore = 14;
  } else if (turnoverRatio > 25) {
    turnoverScore = 7;
    riskFlags.push('Extreme volume/TVL turnover (>25x)');
  } else if (turnoverRatio >= 0.1) {
    turnoverScore = 11;
  } else {
    turnoverScore = 4;
    riskFlags.push('Low volume velocity');
  }

  // 3. Orderflow Balance (0..20)
  const totalTx = pool.buys24h + pool.sells24h;
  const buyRatio = totalTx > 0 ? pool.buys24h / totalTx : 0.5;
  let flowScore = 10;
  if (totalTx < 20) {
    flowScore = 6;
    riskFlags.push('Low 24h trade count');
  } else if (buyRatio >= 0.38 && buyRatio <= 0.65) {
    flowScore = 20;
  } else if (buyRatio >= 0.28 && buyRatio <= 0.75) {
    flowScore = 14;
  } else {
    flowScore = 5;
    riskFlags.push(buyRatio > 0.75 ? 'One-sided buy skew (>75%)' : 'Heavy sell pressure (<28% buys)');
  }

  // 4. Pool Maturity (0..15)
  let ageDays = 30;
  if (pool.createdAt) {
    const createdMs = Date.parse(pool.createdAt);
    if (!Number.isNaN(createdMs)) {
      ageDays = Math.max(0, (Date.now() - createdMs) / 86_400_000);
    }
  }
  let ageScore = 15;
  if (ageDays < 1) {
    ageScore = 3;
    riskFlags.push('Brand new pool (<24h old)');
  } else if (ageDays < 7) {
    ageScore = 8;
    riskFlags.push('Young pool (<7d old)');
  } else if (ageDays < 30) {
    ageScore = 12;
  }

  // 5. Volatility Stability (0..15)
  const abs24h = Math.abs(pool.priceChange24h);
  let volScore = 15;
  if (abs24h > 100) {
    volScore = 3;
    riskFlags.push('Extreme 24h volatility (>100%)');
  } else if (abs24h > 45) {
    volScore = 8;
    riskFlags.push('High 24h volatility (>45%)');
  } else if (abs24h > 20) {
    volScore = 12;
  }

  const score = Math.max(0, Math.min(100, Math.round(depthScore + turnoverScore + flowScore + ageScore + volScore)));
  const grade: PoolHealthScore['grade'] =
    score >= 80 ? 'A' : score >= 65 ? 'B' : score >= 50 ? 'C' : score >= 35 ? 'D' : 'F';

  // Estimated un-concentrated annualized Fee APR from 24h volume
  const feeAprEstimate =
    reserve > 0 ? Math.min(9999, (pool.volume24hUsd * (feeTierPct / 100) * 365 * 100) / reserve) : 0;

  return {
    score,
    grade,
    feeAprEstimate,
    turnoverRatio,
    buyRatio,
    ageDays,
    riskFlags,
  };
}

/**
 * Exact Concentrated Liquidity (CLMM) LP Backtester on real historical OHLCV candles.
 * Computes exact virtual liquidity L, in-range fee accrual, and Impermanent Loss vs HODL.
 */
export function simulateClmmBacktest(params: {
  candles: OhlcvCandle[];
  capitalUsd: number;
  minPrice: number;
  maxPrice: number;
  feeTierPct: number;
  poolReserveUsd: number;
}): ClmmBacktestResult {
  const { candles, capitalUsd, minPrice, maxPrice, feeTierPct, poolReserveUsd } = params;
  const safeMin = Math.max(1e-12, Math.min(minPrice, maxPrice * 0.99));
  const safeMax = Math.max(safeMin * 1.01, maxPrice);

  if (candles.length === 0) {
    return {
      points: [],
      entryPrice: 0,
      exitPrice: 0,
      finalLpValue: capitalUsd,
      finalHodlValue: capitalUsd,
      feesEarnedUsd: 0,
      impermanentLossUsd: 0,
      impermanentLossPct: 0,
      netPnlUsd: 0,
      netPnlPct: 0,
      vsHodlUsd: 0,
      inRangePct: 0,
      annualizedAprPct: 0,
      concentrationFactor: 1,
    };
  }

  const entryPrice = candles[0]!.close;
  const sqrtPa = Math.sqrt(safeMin);
  const sqrtPb = Math.sqrt(safeMax);
  const sqrtP0 = Math.sqrt(Math.min(safeMax, Math.max(safeMin, entryPrice)));

  // Value per unit liquidity L at entryPrice:
  // x0 = L * (1/sqrtP0 - 1/sqrtPb), y0 = L * (sqrtP0 - sqrtPa)
  // V0 = x0 * entryPrice + y0
  const xPerL = 1 / sqrtP0 - 1 / sqrtPb;
  const yPerL = sqrtP0 - sqrtPa;
  const valuePerL = xPerL * entryPrice + yPerL;
  const L = valuePerL > 0 ? capitalUsd / valuePerL : 0;

  // Initial HODL token balances matching initial LP deposit
  const initBase = L * xPerL;
  const initQuote = L * yPerL;

  // Concentration multiplier relative to full-range AMM (capped at 12x for realistic active pool depth)
  const rawConc = 1 / Math.max(0.05, 1 - Math.sqrt(safeMin / safeMax));
  const concentrationFactor = Math.min(12, Math.max(1, rawConc));

  const effectivePoolDepth = Math.max(poolReserveUsd, capitalUsd * 5, 10_000);
  const shareOfPool = (capitalUsd / effectivePoolDepth) * concentrationFactor;

  let cumFees = 0;
  let inRangeCount = 0;
  const points: ClmmBacktestPoint[] = [];

  for (const c of candles) {
    const p = c.close;
    const sqrtP = Math.sqrt(Math.min(safeMax, Math.max(safeMin, p)));

    // Exact CLMM inventory at price p
    const baseAmt = L * (1 / sqrtP - 1 / sqrtPb);
    const quoteAmt = L * (sqrtP - sqrtPa);
    const lpNoFeeValue = baseAmt * p + quoteAmt;
    const hodlValue = initBase * p + initQuote;

    // Overlap check between candle range and LP range
    const inRange = c.high >= safeMin && c.low <= safeMax;
    if (inRange) {
      inRangeCount++;
      const candleSpan = Math.max(1e-12, c.high - c.low);
      const overlap = Math.max(0, Math.min(c.high, safeMax) - Math.max(c.low, safeMin));
      const overlapRatio = c.high === c.low ? 1 : Math.min(1, overlap / candleSpan);
      const candleFees = c.volume * (feeTierPct / 100) * Math.min(0.95, shareOfPool) * overlapRatio;
      cumFees += candleFees;
    }

    points.push({
      ts: c.ts,
      price: p,
      lpTotalValue: lpNoFeeValue + cumFees,
      lpNoFeeValue,
      hodlValue,
      cumFees,
      inRange,
    });
  }

  const last = points[points.length - 1]!;
  const impermanentLossUsd = last.lpNoFeeValue - last.hodlValue;
  const impermanentLossPct = last.hodlValue > 0 ? (impermanentLossUsd / last.hodlValue) * 100 : 0;
  const netPnlUsd = last.lpTotalValue - capitalUsd;
  const netPnlPct = capitalUsd > 0 ? (netPnlUsd / capitalUsd) * 100 : 0;
  const vsHodlUsd = last.lpTotalValue - last.hodlValue;
  const inRangePct = (inRangeCount / candles.length) * 100;

  const spanSeconds = Math.max(3600, candles[candles.length - 1]!.ts - candles[0]!.ts);
  const spanYears = spanSeconds / (365 * 86400);
  const annualizedAprPct =
    capitalUsd > 0 && spanYears > 0 ? Math.min(9999, (cumFees / capitalUsd / spanYears) * 100) : 0;

  return {
    points,
    entryPrice,
    exitPrice: last.price,
    finalLpValue: last.lpTotalValue,
    finalHodlValue: last.hodlValue,
    feesEarnedUsd: cumFees,
    impermanentLossUsd,
    impermanentLossPct,
    netPnlUsd,
    netPnlPct,
    vsHodlUsd,
    inRangePct,
    annualizedAprPct,
    concentrationFactor,
  };
}

/**
 * Estimate swap slippage / price impact and risk-adjusted position sizing.
 */
export function estimateExecutionAndSizing(params: {
  accountEquityUsd: number;
  riskPerTradePct: number;
  stopLossPct: number;
  orderSizeUsd: number;
  poolReserveUsd: number;
  priceUsd: number;
}): PositionSizingResult {
  const { accountEquityUsd, riskPerTradePct, stopLossPct, orderSizeUsd, poolReserveUsd, priceUsd } =
    params;

  const halfReserve = Math.max(1, poolReserveUsd / 2);
  const estimatedSlippagePct = (orderSizeUsd / (halfReserve + orderSizeUsd)) * 100;
  const effectiveExecutionPrice = priceUsd * (1 + estimatedSlippagePct / 100);

  const maxLossUsd = accountEquityUsd * (riskPerTradePct / 100);
  const riskBasedSizeUsd = stopLossPct > 0 ? maxLossUsd / (stopLossPct / 100) : 0;
  // Institutional rule: never exceed 2% of total pool TVL in a single long-tail order
  const liquiditySafeMaxUsd = poolReserveUsd * 0.02;
  const recommendedSizeUsd = Math.min(riskBasedSizeUsd, liquiditySafeMaxUsd);

  let warning: string | null = null;
  if (estimatedSlippagePct > 3) {
    warning = `High slippage (${estimatedSlippagePct.toFixed(2)}%) — split order via Jupiter DCA/TWAP.`;
  } else if (orderSizeUsd > liquiditySafeMaxUsd) {
    warning = `Order exceeds 2% pool depth cap ($${Math.round(liquiditySafeMaxUsd).toLocaleString()}).`;
  }

  return {
    estimatedSlippagePct,
    effectiveExecutionPrice,
    riskBasedSizeUsd,
    liquiditySafeMaxUsd,
    recommendedSizeUsd,
    maxLossUsd,
    warning,
  };
}
