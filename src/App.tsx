import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Flame,
  RefreshCw,
  Search,
  ShieldCheck,
  Sliders,
  Sparkles,
  Wallet,
} from 'lucide-react';
import {
  fetchPoolOhlcv,
  fetchSolanaBenchmarks,
  fetchSolanaPools,
  type BenchmarkPrices,
} from './lib/api';
import {
  estimateExecutionAndSizing,
  scorePoolHealth,
  simulateClmmBacktest,
  type OhlcvCandle,
  type PoolItem,
} from './lib/quant';
import { BacktestCharts } from './components/BacktestCharts';
import { WalletInspector } from './components/WalletInspector';

type RadarMode = 'trending' | 'new' | 'search';
type DeskTab = 'backtest' | 'sizing' | 'wallet';

function fmtCompact(n: number): string {
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  return `$${n.toFixed(0)}`;
}

function fmtPrice(v: number): string {
  if (v === 0) return '$0';
  if (v < 0.0001) return `$${v.toExponential(2)}`;
  if (v < 0.01) return `$${v.toFixed(6)}`;
  if (v < 1) return `$${v.toFixed(4)}`;
  return `$${v.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
}

const GRADE_STYLE: Record<string, string> = {
  A: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
  B: 'bg-sky-500/15 text-sky-300 border-sky-500/40',
  C: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
  D: 'bg-orange-500/15 text-orange-300 border-orange-500/40',
  F: 'bg-rose-500/15 text-rose-300 border-rose-500/40',
};

export default function App() {
  const [benchmarks, setBenchmarks] = useState<BenchmarkPrices | null>(null);
  const [radarMode, setRadarMode] = useState<RadarMode>('trending');
  const [searchQuery, setSearchQuery] = useState('');
  const [pools, setPools] = useState<PoolItem[]>([]);
  const [loadingPools, setLoadingPools] = useState(true);
  const [poolError, setPoolError] = useState<string | null>(null);

  const [selectedPool, setSelectedPool] = useState<PoolItem | null>(null);
  const [deskTab, setDeskTab] = useState<DeskTab>('backtest');

  // OHLCV & CLMM Backtester parameters
  const [timeframe, setTimeframe] = useState<'hour' | 'day'>('hour');
  const [candles, setCandles] = useState<OhlcvCandle[]>([]);
  const [loadingCandles, setLoadingCandles] = useState(false);
  const [capitalUsd, setCapitalUsd] = useState(10000);
  const [rangePct, setRangePct] = useState(20); // ±20% around entry price
  const [feeTierPct, setFeeTierPct] = useState(0.25);

  // Position Sizer parameters
  const [accountEquityUsd, setAccountEquityUsd] = useState(25000);
  const [riskPerTradePct, setRiskPerTradePct] = useState(2);
  const [stopLossPct, setStopLossPct] = useState(12);
  const [orderSizeUsd, setOrderSizeUsd] = useState(2500);

  const loadPools = useCallback(async (mode: RadarMode, q = '') => {
    setLoadingPools(true);
    setPoolError(null);
    try {
      const list = await fetchSolanaPools(mode, q);
      setPools(list);
      if (list.length > 0) {
        setSelectedPool((prev) => prev ?? list[0]!);
      }
    } catch (err) {
      setPoolError(err instanceof Error ? err.message : 'Failed to load Solana pools');
    } finally {
      setLoadingPools(false);
    }
  }, []);

  useEffect(() => {
    void fetchSolanaBenchmarks()
      .then(setBenchmarks)
      .catch(() => {});
    void loadPools('trending');
  }, [loadPools]);

  useEffect(() => {
    if (!selectedPool) return;
    let active = true;
    setLoadingCandles(true);
    fetchPoolOhlcv(selectedPool.address, timeframe, timeframe === 'hour' ? 72 : 30)
      .then((data) => {
        if (active) setCandles(data);
      })
      .catch(() => {
        if (active) setCandles([]);
      })
      .finally(() => {
        if (active) setLoadingCandles(false);
      });
    return () => {
      active = false;
    };
  }, [selectedPool, timeframe]);

  const selectedHealth = useMemo(
    () => (selectedPool ? scorePoolHealth(selectedPool, feeTierPct) : null),
    [selectedPool, feeTierPct]
  );

  const entryPrice = candles.length > 0 ? candles[0]!.close : selectedPool?.priceUsd ?? 1;
  const minPrice = entryPrice * (1 - rangePct / 100);
  const maxPrice = entryPrice * (1 + rangePct / 100);

  const backtest = useMemo(
    () =>
      simulateClmmBacktest({
        candles,
        capitalUsd,
        minPrice,
        maxPrice,
        feeTierPct,
        poolReserveUsd: selectedPool?.reserveUsd ?? 250000,
      }),
    [candles, capitalUsd, minPrice, maxPrice, feeTierPct, selectedPool?.reserveUsd]
  );

  const sizing = useMemo(
    () =>
      estimateExecutionAndSizing({
        accountEquityUsd,
        riskPerTradePct,
        stopLossPct,
        orderSizeUsd,
        poolReserveUsd: selectedPool?.reserveUsd ?? 100000,
        priceUsd: selectedPool?.priceUsd ?? 1,
      }),
    [accountEquityUsd, riskPerTradePct, stopLossPct, orderSizeUsd, selectedPool]
  );

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setRadarMode('search');
    void loadPools('search', searchQuery);
  };

  return (
    <div className="min-h-screen bg-[#060911] text-slate-100">
      {/* Top Institutional Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-[#080c17]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1520px] flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-[#14f195] to-[#9945ff] text-slate-950 font-black text-sm shadow-lg shadow-emerald-500/20">
              SP
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm font-black tracking-tight text-white">SOLPULSE</h1>
                <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                  SOLANA LONG-TAIL DESK
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                LP Backtester · Liquidity Risk Radar · Execution Sizer
              </p>
            </div>
          </div>

          {/* Live Solana Ecosystem Tickers */}
          <div className="hidden lg:flex items-center gap-4 text-xs font-mono tabular-nums">
            {benchmarks &&
              (
                [
                  ['SOL', benchmarks.sol],
                  ['JUP', benchmarks.jup],
                  ['RAY', benchmarks.ray],
                  ['JTO', benchmarks.jto],
                ] as const
              ).map(([sym, d]) => (
                <div key={sym} className="flex items-center gap-1.5 rounded-lg border border-slate-800/80 bg-[#0b101d] px-2.5 py-1">
                  <span className="font-sans font-bold text-slate-300">{sym}</span>
                  <span className="text-white">${d.usd.toFixed(2)}</span>
                  <span className={d.change24h >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                    {d.change24h >= 0 ? '+' : ''}
                    {d.change24h.toFixed(1)}%
                  </span>
                </div>
              ))}
          </div>

          {/* Mandatory CoinGecko Attribution */}
          <div className="flex items-center gap-2">
            <a
              href="https://www.coingecko.com/en/api"
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/20 transition"
            >
              <Activity className="h-3.5 w-3.5" />
              Data by CoinGecko API
            </a>
          </div>
        </div>
      </header>

      {/* Main Workspace Grid */}
      <main className="mx-auto grid max-w-[1520px] grid-cols-1 gap-4 p-4 lg:grid-cols-12">
        {/* LEFT COLUMN: Live Solana Long-Tail Pool Radar */}
        <section className="flex flex-col gap-3 lg:col-span-4 xl:col-span-4">
          <div className="rounded-xl border border-slate-800/80 bg-[#0b101d] p-3">
            <div className="mb-2.5 flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setRadarMode('trending');
                    void loadPools('trending');
                  }}
                  className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                    radarMode === 'trending'
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/40'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Flame className="h-3.5 w-3.5" /> Trending
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRadarMode('new');
                    void loadPools('new');
                  }}
                  className={`flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                    radarMode === 'new'
                      ? 'bg-violet-500/15 text-violet-300 border border-violet-500/40'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" /> New Pools
                </button>
              </div>
              <button
                type="button"
                onClick={() => void loadPools(radarMode, searchQuery)}
                title="Refresh live pools"
                className="rounded-lg border border-slate-800 bg-slate-900 p-1.5 text-slate-400 hover:text-white cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingPools ? 'animate-spin' : ''}`} />
              </button>
            </div>

            <form onSubmit={handleSearchSubmit} className="flex gap-1.5">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-500" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search Solana token or pool (e.g. JUP, BONK, WIF)..."
                  className="w-full rounded-lg border border-slate-800 bg-[#060911] py-1.5 pl-8 pr-3 text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-400 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg border border-slate-700 bg-slate-800 px-3 text-xs font-semibold text-white hover:bg-slate-700 cursor-pointer"
              >
                Go
              </button>
            </form>
          </div>

          {/* Pool List */}
          <div className="flex max-h-[calc(100vh-215px)] flex-col gap-1.5 overflow-y-auto pr-1">
            {poolError && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
                {poolError}
              </div>
            )}

            {loadingPools && pools.length === 0 ? (
              <div className="rounded-xl border border-slate-800/80 bg-[#0b101d] p-8 text-center text-xs text-slate-400">
                Scanning live Solana DEX liquidity via CoinGecko API...
              </div>
            ) : (
              pools.map((pool) => {
                const health = scorePoolHealth(pool);
                const isSelected = selectedPool?.address === pool.address;
                return (
                  <button
                    key={pool.id}
                    type="button"
                    onClick={() => setSelectedPool(pool)}
                    className={`w-full rounded-xl border p-3 text-left transition cursor-pointer ${
                      isSelected
                        ? 'border-emerald-400/70 bg-emerald-500/10 shadow-[0_0_20px_rgba(20,241,149,0.08)]'
                        : 'border-slate-800/80 bg-[#0b101d] hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-white">{pool.name}</span>
                          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] uppercase text-slate-400">
                            {pool.dex}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center gap-2 font-mono text-[11px] tabular-nums">
                          <span className="text-slate-200">{fmtPrice(pool.priceUsd)}</span>
                          <span
                            className={
                              pool.priceChange24h >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }
                          >
                            {pool.priceChange24h >= 0 ? '+' : ''}
                            {pool.priceChange24h.toFixed(1)}%
                          </span>
                        </div>
                      </div>

                      <span
                        className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-bold ${GRADE_STYLE[health.grade]}`}
                      >
                        {health.grade} · {health.score}
                      </span>
                    </div>

                    <div className="mt-2 grid grid-cols-3 gap-2 border-t border-slate-800/70 pt-2 font-mono text-[10px] text-slate-400 tabular-nums">
                      <div>
                        TVL <span className="text-slate-200">{fmtCompact(pool.reserveUsd)}</span>
                      </div>
                      <div>
                        Vol24h <span className="text-slate-200">{fmtCompact(pool.volume24hUsd)}</span>
                      </div>
                      <div className="text-right">
                        APR{' '}
                        <span className="text-emerald-300">
                          {health.feeAprEstimate > 999 ? '>999%' : `${health.feeAprEstimate.toFixed(0)}%`}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* RIGHT COLUMN: Quantitative Workbench */}
        <section className="flex flex-col gap-3 lg:col-span-8 xl:col-span-8">
          {/* Selected Pool Header + Desk Mode Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800/80 bg-[#0b101d] p-3.5">
            {selectedPool && selectedHealth ? (
              <div className="flex flex-wrap items-center gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-black text-white">{selectedPool.name}</h2>
                    <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] uppercase text-slate-300">
                      {selectedPool.dex}
                    </span>
                    <span
                      className={`rounded border px-2 py-0.5 font-mono text-[11px] font-bold ${GRADE_STYLE[selectedHealth.grade]}`}
                    >
                      Health {selectedHealth.score}/100 ({selectedHealth.grade})
                    </span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-3 font-mono text-xs text-slate-400 tabular-nums">
                    <span className="text-white font-semibold">{fmtPrice(selectedPool.priceUsd)}</span>
                    <span>TVL {fmtCompact(selectedPool.reserveUsd)}</span>
                    <span>24h Vol {fmtCompact(selectedPool.volume24hUsd)}</span>
                    <span>Buys {(selectedHealth.buyRatio * 100).toFixed(0)}%</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-xs text-slate-400">Select a Solana pool on the left to begin analysis.</div>
            )}

            <div className="flex items-center gap-1 rounded-lg border border-slate-800 bg-[#060911] p-1">
              {(
                [
                  ['backtest', 'CLMM Backtest', BarChart3],
                  ['sizing', 'Risk & Sizing', Sliders],
                  ['wallet', 'Wallet Risk', Wallet],
                ] as const
              ).map(([id, label, Icon]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setDeskTab(id)}
                  className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    deskTab === id
                      ? 'bg-slate-800 text-white shadow'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* TAB 1: CLMM LP BACKTESTER */}
          {deskTab === 'backtest' && selectedPool && (
            <div className="flex flex-col gap-3">
              {/* Parameter Controls */}
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-800/80 bg-[#0b101d] p-3.5 sm:grid-cols-4">
                <div>
                  <label className="text-[10px] uppercase tracking-wider text-slate-400">
                    LP Capital (USD)
                  </label>
                  <input
                    type="number"
                    min={100}
                    step={500}
                    value={capitalUsd}
                    onChange={(e) => setCapitalUsd(Math.max(100, Number(e.target.value) || 1000))}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-[#060911] px-2.5 py-1.5 font-mono text-xs text-white focus:border-emerald-400 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="flex justify-between text-[10px] uppercase tracking-wider text-slate-400">
                    <span>Range Width</span>
                    <span className="text-emerald-400 font-mono">±{rangePct}%</span>
                  </label>
                  <input
                    type="range"
                    min={5}
                    max={60}
                    step={5}
                    value={rangePct}
                    onChange={(e) => setRangePct(Number(e.target.value))}
                    className="mt-2.5 w-full accent-emerald-400 cursor-pointer"
                  />
                </div>

                <div>
                  <label className="text-[10px] uppercase tracking-wider text-slate-400">
                    DEX Fee Tier
                  </label>
                  <select
                    value={feeTierPct}
                    onChange={(e) => setFeeTierPct(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-[#060911] px-2.5 py-1.5 font-mono text-xs text-white focus:border-emerald-400 focus:outline-none"
                  >
                    <option value={0.05}>0.05% (Stable/Majors)</option>
                    <option value={0.25}>0.25% (Raydium Std)</option>
                    <option value={0.3}>0.30% (Orca CLMM)</option>
                    <option value={1.0}>1.00% (Long-Tail)</option>
                  </select>
                </div>

                <div>
                  <label className="text-[10px] uppercase tracking-wider text-slate-400">
                    Backtest Window
                  </label>
                  <div className="mt-1 grid grid-cols-2 gap-1">
                    {(['hour', 'day'] as const).map((tf) => (
                      <button
                        key={tf}
                        type="button"
                        onClick={() => setTimeframe(tf)}
                        className={`rounded-lg border py-1.5 text-xs font-semibold cursor-pointer ${
                          timeframe === tf
                            ? 'border-emerald-400 bg-emerald-500/15 text-emerald-300'
                            : 'border-slate-700 bg-[#060911] text-slate-400'
                        }`}
                      >
                        {tf === 'hour' ? '72h (1H)' : '30d (1D)'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* KPI Strip */}
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5 font-mono tabular-nums">
                <div className="rounded-xl border border-slate-800/80 bg-[#0b101d] p-3">
                  <div className="font-sans text-[10px] uppercase text-slate-400">Net LP PnL</div>
                  <div
                    className={`mt-1 text-base font-bold ${
                      backtest.netPnlUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {backtest.netPnlUsd >= 0 ? '+' : ''}${backtest.netPnlUsd.toFixed(0)}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {backtest.netPnlPct >= 0 ? '+' : ''}
                    {backtest.netPnlPct.toFixed(2)}%
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800/80 bg-[#0b101d] p-3">
                  <div className="font-sans text-[10px] uppercase text-slate-400">Est. Fees Earned</div>
                  <div className="mt-1 text-base font-bold text-emerald-300">
                    +${backtest.feesEarnedUsd.toFixed(2)}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {backtest.concentrationFactor.toFixed(1)}x capital eff.
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800/80 bg-[#0b101d] p-3">
                  <div className="font-sans text-[10px] uppercase text-slate-400">Impermanent Loss</div>
                  <div className="mt-1 text-base font-bold text-amber-300">
                    ${backtest.impermanentLossUsd.toFixed(2)}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {backtest.impermanentLossPct.toFixed(2)}% vs HODL
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800/80 bg-[#0b101d] p-3">
                  <div className="font-sans text-[10px] uppercase text-slate-400">vs 50/50 HODL</div>
                  <div
                    className={`mt-1 text-base font-bold ${
                      backtest.vsHodlUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {backtest.vsHodlUsd >= 0 ? '+' : ''}${backtest.vsHodlUsd.toFixed(0)}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {backtest.vsHodlUsd >= 0 ? 'LP Outperformed' : 'HODL Won'}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800/80 bg-[#0b101d] p-3">
                  <div className="font-sans text-[10px] uppercase text-slate-400">Realized Fee APR</div>
                  <div className="mt-1 text-base font-bold text-sky-300">
                    {backtest.annualizedAprPct > 999
                      ? '>999%'
                      : `${backtest.annualizedAprPct.toFixed(1)}%`}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    In-range {backtest.inRangePct.toFixed(0)}%
                  </div>
                </div>
              </div>

              {loadingCandles ? (
                <div className="flex h-52 items-center justify-center rounded-xl border border-slate-800/80 bg-[#0b101d] text-xs text-slate-400">
                  Fetching live OHLCV candles from CoinGecko Onchain API...
                </div>
              ) : (
                <BacktestCharts
                  result={backtest}
                  minPrice={minPrice}
                  maxPrice={maxPrice}
                  symbol={selectedPool.baseSymbol}
                />
              )}
            </div>
          )}

          {/* TAB 2: EXECUTION & POSITION SIZER + HEALTH AUDIT */}
          {deskTab === 'sizing' && selectedPool && selectedHealth && (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="rounded-xl border border-slate-800/80 bg-[#0b101d] p-4">
                <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-white">
                  <Sliders className="h-4 w-4 text-sky-400" />
                  Slippage & Position Sizing Desk
                </h3>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-[10px] uppercase text-slate-400">Account Equity ($)</label>
                    <input
                      type="number"
                      value={accountEquityUsd}
                      onChange={(e) => setAccountEquityUsd(Math.max(100, Number(e.target.value) || 0))}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-[#060911] px-2.5 py-1.5 font-mono text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] uppercase text-slate-400">Max Risk / Trade (%)</label>
                    <input
                      type="number"
                      step={0.5}
                      value={riskPerTradePct}
                      onChange={(e) => setRiskPerTradePct(Math.max(0.1, Number(e.target.value) || 1))}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-[#060911] px-2.5 py-1.5 font-mono text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] uppercase text-slate-400">Stop-Loss Distance (%)</label>
                    <input
                      type="number"
                      value={stopLossPct}
                      onChange={(e) => setStopLossPct(Math.max(1, Number(e.target.value) || 5))}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-[#060911] px-2.5 py-1.5 font-mono text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] uppercase text-slate-400">Test Order Size ($)</label>
                    <input
                      type="number"
                      step={250}
                      value={orderSizeUsd}
                      onChange={(e) => setOrderSizeUsd(Math.max(10, Number(e.target.value) || 100))}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-[#060911] px-2.5 py-1.5 font-mono text-xs text-white"
                    />
                  </div>
                </div>

                <div className="mt-4 space-y-2 border-t border-slate-800 pt-3 font-mono text-xs tabular-nums">
                  <div className="flex justify-between">
                    <span className="font-sans text-slate-400">Est. Constant-Product Slippage</span>
                    <span
                      className={
                        sizing.estimatedSlippagePct > 2 ? 'text-rose-400 font-bold' : 'text-emerald-400'
                      }
                    >
                      {sizing.estimatedSlippagePct.toFixed(2)}%
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-sans text-slate-400">Risk-Adjusted Size (Stop-Loss)</span>
                    <span className="text-white">${Math.round(sizing.riskBasedSizeUsd).toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-sans text-slate-400">Liquidity Cap (2% of Pool TVL)</span>
                    <span className="text-sky-300">
                      ${Math.round(sizing.liquiditySafeMaxUsd).toLocaleString()}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-slate-800 pt-2 text-sm">
                    <span className="font-sans font-bold text-slate-200">Recommended Order Size</span>
                    <span className="font-bold text-emerald-400">
                      ${Math.round(sizing.recommendedSizeUsd).toLocaleString()}
                    </span>
                  </div>
                </div>

                {sizing.warning && (
                  <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-200">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
                    <span>{sizing.warning}</span>
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-slate-800/80 bg-[#0b101d] p-4">
                <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-white">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" />
                  Pool Microstructure & Risk Audit
                </h3>

                <div className="mb-3 flex items-center justify-between rounded-lg border border-slate-800 bg-[#060911] p-3">
                  <div>
                    <div className="text-[11px] text-slate-400">Liquidity Health Score</div>
                    <div className="font-mono text-2xl font-black text-white">
                      {selectedHealth.score} <span className="text-sm font-normal text-slate-500">/ 100</span>
                    </div>
                  </div>
                  <span
                    className={`rounded-xl border px-3.5 py-1.5 font-mono text-xl font-black ${GRADE_STYLE[selectedHealth.grade]}`}
                  >
                    {selectedHealth.grade}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 font-mono text-xs tabular-nums">
                  <div className="rounded-lg bg-slate-900/70 p-2.5">
                    <div className="font-sans text-[10px] text-slate-400">24h Turnover (Vol/TVL)</div>
                    <div className="mt-0.5 text-white font-bold">{selectedHealth.turnoverRatio.toFixed(2)}x</div>
                  </div>
                  <div className="rounded-lg bg-slate-900/70 p-2.5">
                    <div className="font-sans text-[10px] text-slate-400">Pool Age</div>
                    <div className="mt-0.5 text-white font-bold">
                      {selectedHealth.ageDays < 1
                        ? `${Math.round(selectedHealth.ageDays * 24)}h`
                        : `${Math.round(selectedHealth.ageDays)}d`}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-900/70 p-2.5">
                    <div className="font-sans text-[10px] text-slate-400">24h Buys / Sells</div>
                    <div className="mt-0.5 text-white font-bold">
                      {selectedPool.buys24h} / {selectedPool.sells24h}
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-900/70 p-2.5">
                    <div className="font-sans text-[10px] text-slate-400">FDV</div>
                    <div className="mt-0.5 text-white font-bold">{fmtCompact(selectedPool.fdvUsd)}</div>
                  </div>
                </div>

                <div className="mt-3">
                  <div className="mb-1.5 text-[11px] font-semibold text-slate-300">Automated Risk Flags</div>
                  {selectedHealth.riskFlags.length === 0 ? (
                    <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-xs text-emerald-300">
                      No critical microstructure flags detected for this pool.
                    </div>
                  ) : (
                    <ul className="space-y-1.5">
                      {selectedHealth.riskFlags.map((flag) => (
                        <li
                          key={flag}
                          className="flex items-center gap-2 rounded-lg border border-rose-500/25 bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-200"
                        >
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                          {flag}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: WALLET TREASURY SCANNER */}
          {deskTab === 'wallet' && (
            <WalletInspector solPriceUsd={benchmarks?.sol.usd ?? 72} />
          )}
        </section>
      </main>
    </div>
  );
}
