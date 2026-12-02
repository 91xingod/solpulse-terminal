import React from 'react';
import type { ClmmBacktestResult } from '../lib/quant';

interface BacktestChartsProps {
  result: ClmmBacktestResult;
  minPrice: number;
  maxPrice: number;
  symbol: string;
}

function fmtPrice(v: number): string {
  if (v === 0) return '$0';
  if (v < 0.0001) return `$${v.toExponential(2)}`;
  if (v < 0.01) return `$${v.toFixed(6)}`;
  if (v < 1) return `$${v.toFixed(4)}`;
  return `$${v.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
}

export const BacktestCharts: React.FC<BacktestChartsProps> = ({
  result,
  minPrice,
  maxPrice,
  symbol,
}) => {
  const { points } = result;
  if (points.length < 2) {
    return (
      <div className="flex h-52 items-center justify-center rounded-xl border border-slate-800/80 bg-[#0b101d] text-xs text-slate-500">
        Insufficient OHLCV candles for this pool to run a backtest.
      </div>
    );
  }

  const W = 640;
  const H = 210;
  const padL = 70;
  const padR = 20;
  const padT = 18;
  const padB = 28;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const xIdx = (i: number) => padL + (i / (points.length - 1)) * plotW;

  // Chart 1: Price + CLMM Range Corridor
  const prices = points.map((p) => p.price);
  const pMinRaw = Math.min(...prices, minPrice) * 0.985;
  const pMaxRaw = Math.max(...prices, maxPrice) * 1.015;
  const pSpan = Math.max(1e-12, pMaxRaw - pMinRaw);
  const yP = (v: number) => padT + plotH - ((v - pMinRaw) / pSpan) * plotH;

  const priceLine = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xIdx(i).toFixed(1)} ${yP(p.price).toFixed(1)}`)
    .join(' ');
  const priceArea = `${priceLine} L ${xIdx(points.length - 1).toFixed(1)} ${(padT + plotH).toFixed(1)} L ${padL} ${(padT + plotH).toFixed(1)} Z`;

  const bandTop = Math.max(padT, Math.min(padT + plotH, yP(maxPrice)));
  const bandBot = Math.max(padT, Math.min(padT + plotH, yP(minPrice)));
  const pMid = (pMinRaw + pMaxRaw) / 2;

  // Chart 2: LP Total Value vs HODL Value
  const eqValues = points.flatMap((p) => [p.lpTotalValue, p.hodlValue]);
  const eMin = Math.min(...eqValues) * 0.99;
  const eMax = Math.max(...eqValues) * 1.01;
  const eSpan = Math.max(1, eMax - eMin);
  const yE = (v: number) => padT + plotH - ((v - eMin) / eSpan) * plotH;
  const eMid = (eMin + eMax) / 2;

  const lpLine = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xIdx(i).toFixed(1)} ${yE(p.lpTotalValue).toFixed(1)}`)
    .join(' ');
  const lpArea = `${lpLine} L ${xIdx(points.length - 1).toFixed(1)} ${(padT + plotH).toFixed(1)} L ${padL} ${(padT + plotH).toFixed(1)} Z`;
  const hodlLine = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xIdx(i).toFixed(1)} ${yE(p.hodlValue).toFixed(1)}`)
    .join(' ');

  const fmtDate = (ts: number) =>
    new Date(ts * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const firstDate = fmtDate(points[0]!.ts);
  const midDate = fmtDate(points[Math.floor(points.length / 2)]!.ts);
  const lastDate = fmtDate(points[points.length - 1]!.ts);

  const lastPt = points[points.length - 1]!;

  return (
    <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
      {/* Chart 1: Price vs Active CLMM Range */}
      <div className="rounded-xl border border-slate-800/80 bg-[#0b101d] p-3.5">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-bold text-slate-100">
            {symbol} Price vs Active CLMM Range
          </span>
          <span className="rounded bg-emerald-500/10 px-2 py-0.5 text-[11px] text-emerald-300 font-mono font-semibold">
            In-Range: {result.inRangePct.toFixed(1)}%
          </span>
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto">
          <defs>
            <linearGradient id="sp-price-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.24" />
              <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {/* Subtle horizontal gridlines */}
          {[padT, padT + plotH / 2, padT + plotH].map((gy, idx) => (
            <line
              key={idx}
              x1={padL}
              y1={gy}
              x2={W - padR}
              y2={gy}
              stroke="#1e293b"
              strokeWidth="1"
              strokeDasharray="3 4"
            />
          ))}

          {/* Active LP Range Band */}
          <rect
            x={padL}
            y={bandTop}
            width={plotW}
            height={Math.max(2, bandBot - bandTop)}
            fill="rgba(20, 241, 149, 0.13)"
          />
          <line
            x1={padL}
            y1={bandTop}
            x2={W - padR}
            y2={bandTop}
            stroke="#14f195"
            strokeWidth="1.2"
            strokeDasharray="5 4"
            opacity="0.85"
          />
          <line
            x1={padL}
            y1={bandBot}
            x2={W - padR}
            y2={bandBot}
            stroke="#14f195"
            strokeWidth="1.2"
            strokeDasharray="5 4"
            opacity="0.85"
          />

          {/* Price area + line */}
          <path d={priceArea} fill="url(#sp-price-grad)" />
          <path d={priceLine} fill="none" stroke="#38bdf8" strokeWidth="2.5" strokeLinejoin="round" />

          {/* Latest point glow marker */}
          <circle cx={xIdx(points.length - 1)} cy={yP(lastPt.price)} r="6" fill="#38bdf8" opacity="0.28" />
          <circle cx={xIdx(points.length - 1)} cy={yP(lastPt.price)} r="3.2" fill="#e0f2fe" />

          {/* Crisp Y Axis Labels */}
          <text x={padL - 8} y={padT + 4} textAnchor="end" fill="#94a3b8" fontSize="11" fontFamily="monospace">
            {fmtPrice(pMaxRaw)}
          </text>
          <text x={padL - 8} y={padT + plotH / 2 + 4} textAnchor="end" fill="#64748b" fontSize="11" fontFamily="monospace">
            {fmtPrice(pMid)}
          </text>
          <text x={padL - 8} y={padT + plotH + 3} textAnchor="end" fill="#94a3b8" fontSize="11" fontFamily="monospace">
            {fmtPrice(pMinRaw)}
          </text>

          {/* X Axis Labels */}
          <text x={padL} y={H - 6} fill="#94a3b8" fontSize="11">
            {firstDate}
          </text>
          <text x={padL + plotW / 2} y={H - 6} textAnchor="middle" fill="#64748b" fontSize="11">
            {midDate}
          </text>
          <text x={W - padR} y={H - 6} textAnchor="end" fill="#94a3b8" fontSize="11">
            {lastDate}
          </text>
        </svg>
        <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
          <span>Green band = fee-earning CLMM range</span>
          <span className="text-slate-500">Data by CoinGecko API</span>
        </div>
      </div>

      {/* Chart 2: LP Equity vs HODL */}
      <div className="rounded-xl border border-slate-800/80 bg-[#0b101d] p-3.5">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-bold text-slate-100">
            LP Value (incl. Fees) vs 50/50 HODL
          </span>
          <div className="flex items-center gap-3 text-[11px] font-semibold">
            <span className="flex items-center gap-1 text-emerald-400">
              <span className="h-2 w-2 rounded-full bg-[#14f195]" /> CLMM LP
            </span>
            <span className="flex items-center gap-1 text-violet-400">
              <span className="h-2 w-2 rounded-full bg-[#9945ff]" /> HODL
            </span>
          </div>
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto">
          <defs>
            <linearGradient id="sp-lp-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#14f195" stopOpacity="0.22" />
              <stop offset="100%" stopColor="#14f195" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {[padT, padT + plotH / 2, padT + plotH].map((gy, idx) => (
            <line
              key={idx}
              x1={padL}
              y1={gy}
              x2={W - padR}
              y2={gy}
              stroke="#1e293b"
              strokeWidth="1"
              strokeDasharray="3 4"
            />
          ))}

          <path d={lpArea} fill="url(#sp-lp-grad)" />
          <path d={hodlLine} fill="none" stroke="#a855f7" strokeWidth="2" strokeDasharray="6 4" />
          <path d={lpLine} fill="none" stroke="#14f195" strokeWidth="2.6" strokeLinejoin="round" />

          <circle cx={xIdx(points.length - 1)} cy={yE(lastPt.lpTotalValue)} r="6" fill="#14f195" opacity="0.28" />
          <circle cx={xIdx(points.length - 1)} cy={yE(lastPt.lpTotalValue)} r="3.2" fill="#d1fae5" />

          <text x={padL - 8} y={padT + 4} textAnchor="end" fill="#94a3b8" fontSize="11" fontFamily="monospace">
            ${Math.round(eMax).toLocaleString('en-US')}
          </text>
          <text x={padL - 8} y={padT + plotH / 2 + 4} textAnchor="end" fill="#64748b" fontSize="11" fontFamily="monospace">
            ${Math.round(eMid).toLocaleString('en-US')}
          </text>
          <text x={padL - 8} y={padT + plotH + 3} textAnchor="end" fill="#94a3b8" fontSize="11" fontFamily="monospace">
            ${Math.round(eMin).toLocaleString('en-US')}
          </text>

          <text x={padL} y={H - 6} fill="#94a3b8" fontSize="11">
            {firstDate}
          </text>
          <text x={padL + plotW / 2} y={H - 6} textAnchor="middle" fill="#64748b" fontSize="11">
            {midDate}
          </text>
          <text x={W - padR} y={H - 6} textAnchor="end" fill="#94a3b8" fontSize="11">
            {lastDate}
          </text>
        </svg>
        <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
          <span>
            Net vs HODL:{' '}
            <strong className={result.vsHodlUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
              {result.vsHodlUsd >= 0 ? '+' : ''}${result.vsHodlUsd.toFixed(2)}
            </strong>
          </span>
          <span className="text-slate-500">Data by CoinGecko API</span>
        </div>
      </div>
    </div>
  );
};
