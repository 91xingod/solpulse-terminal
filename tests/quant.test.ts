import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  estimateExecutionAndSizing,
  scorePoolHealth,
  simulateClmmBacktest,
  type OhlcvCandle,
  type PoolItem,
} from '../src/lib/quant.ts';

describe('SOLPULSE Quant Engine', () => {
  it('scores healthy established pools higher than thin high-volatility pools', () => {
    const healthy: PoolItem = {
      id: '1',
      address: 'addr1',
      name: 'JUP / SOL',
      dex: 'orca',
      baseSymbol: 'JUP',
      quoteSymbol: 'SOL',
      baseTokenAddress: 'mint1',
      priceUsd: 0.85,
      reserveUsd: 2_400_000,
      volume24hUsd: 4_800_000,
      priceChange1h: 0.8,
      priceChange24h: 4.5,
      buys24h: 1200,
      sells24h: 1100,
      fdvUsd: 8_500_000_000,
      createdAt: '2024-03-01T00:00:00Z',
    };

    const risky: PoolItem = {
      ...healthy,
      id: '2',
      reserveUsd: 12_000,
      volume24hUsd: 600_000,
      priceChange24h: 185,
      buys24h: 95,
      sells24h: 5,
      createdAt: new Date().toISOString(),
    };

    const s1 = scorePoolHealth(healthy);
    const s2 = scorePoolHealth(risky);

    assert.ok(s1.score >= 85, `Expected healthy pool >=85, got ${s1.score}`);
    assert.equal(s1.grade, 'A');
    assert.ok(s2.score <= 35, `Expected risky pool <=35, got ${s2.score}`);
    assert.ok(s2.riskFlags.length >= 3);
  });

  it('backtests CLMM LP position with accurate IL and fee accrual', () => {
    const candles: OhlcvCandle[] = [];
    const baseTs = 1764000000;
    for (let i = 0; i < 48; i++) {
      const p = 10 + Math.sin(i / 4) * 1.2;
      candles.push({
        ts: baseTs + i * 3600,
        open: p - 0.1,
        high: p + 0.3,
        low: p - 0.3,
        close: p,
        volume: 150_000,
      });
    }

    const res = simulateClmmBacktest({
      candles,
      capitalUsd: 10_000,
      minPrice: 8.5,
      maxPrice: 11.5,
      feeTierPct: 0.3,
      poolReserveUsd: 500_000,
    });

    assert.equal(res.points.length, 48);
    assert.equal(res.inRangePct, 100);
    assert.ok(res.feesEarnedUsd > 0, 'LP should accrue positive fees when in range');
    assert.ok(res.concentrationFactor > 1, 'Tight range should amplify capital efficiency');
    assert.ok(res.finalLpValue > res.finalHodlValue, 'Range-bound oscillating market should beat HODL');
  });

  it('computes slippage and 2% depth cap for long-tail execution sizing', () => {
    const sizing = estimateExecutionAndSizing({
      accountEquityUsd: 100_000,
      riskPerTradePct: 2,
      stopLossPct: 10,
      orderSizeUsd: 20_000,
      poolReserveUsd: 200_000,
      priceUsd: 0.5,
    });

    assert.ok(sizing.estimatedSlippagePct > 15);
    assert.equal(sizing.liquiditySafeMaxUsd, 4_000);
    assert.equal(sizing.recommendedSizeUsd, 4_000);
    assert.ok(sizing.warning !== null);
  });
});
