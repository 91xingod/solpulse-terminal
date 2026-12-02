import React, { useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, Search, ShieldAlert, Wallet, XCircle } from 'lucide-react';
import { inspectSolanaWallet, type WalletReport } from '../lib/api';

interface WalletInspectorProps {
  solPriceUsd: number;
}

const SAMPLE_WALLETS = [
  { label: 'toly.sol (Solana Co-Founder)', addr: '86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY' },
  { label: 'Jupiter Fee Vault', addr: '45ruCyfdRkWpRNGEqWzjCiXRHkZs8WXCLQ67Pnpye7Hp' },
  { label: 'Binance Hot 2', addr: '5tzFkiKscXHK5ZXCGbXZxdw7gTjjD1mBwuoFbhUvuAi9' },
];

export const WalletInspector: React.FC<WalletInspectorProps> = ({ solPriceUsd }) => {
  const [address, setAddress] = useState(SAMPLE_WALLETS[0]!.addr);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<WalletReport | null>(null);

  const handleScan = async (targetAddr?: string) => {
    const addr = (targetAddr ?? address).trim();
    if (!addr) return;
    setAddress(addr);
    setLoading(true);
    setError(null);
    try {
      const res = await inspectSolanaWallet(addr, solPriceUsd || 72);
      setReport(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to inspect wallet via Solana RPC');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void handleScan(SAMPLE_WALLETS[0]!.addr);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fmtAgo = (blockTime: number | null) => {
    if (!blockTime) return 'Confirmed';
    const diffSec = Math.max(0, Math.floor(Date.now() / 1000 - blockTime));
    if (diffSec < 60) return `${diffSec}s ago`;
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
    return `${Math.floor(diffSec / 86400)}d ago`;
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="rounded-xl border border-slate-800/80 bg-[#0b101d] p-4">
        <div className="mb-2 flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <Wallet className="h-4 w-4 text-emerald-400" />
            Solana Treasury & On-Chain Activity Scanner
          </div>
          <span className="text-[11px] text-slate-400">
            Solana Mainnet RPC + Data by CoinGecko API
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Paste any Solana wallet address..."
            className="flex-1 min-w-[220px] rounded-lg border border-slate-700 bg-[#060911] px-3 py-2 font-mono text-xs text-slate-100 focus:border-emerald-400 focus:outline-none"
          />
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleScan()}
            className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50 cursor-pointer"
          >
            <Search className="h-3.5 w-3.5" />
            {loading ? 'Scanning...' : 'Scan Wallet'}
          </button>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px]">
          <span className="text-slate-500">Live Mainnet Presets:</span>
          {SAMPLE_WALLETS.map((w) => (
            <button
              key={w.addr}
              type="button"
              onClick={() => void handleScan(w.addr)}
              className={`rounded-md border px-2.5 py-0.5 transition cursor-pointer ${
                address === w.addr
                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                  : 'border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-600'
              }`}
            >
              {w.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {report && (
        <div className="flex flex-col gap-3">
          {/* Live On-Chain KPI Strip */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-800/80 bg-[#0b101d] p-3.5">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">
                Native SOL Balance
              </div>
              <div className="mt-1 font-mono text-2xl font-black text-sky-300 tabular-nums">
                {report.solBalance.toLocaleString('en-US', { maximumFractionDigits: 2 })} SOL
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">RPC: {report.rpcEndpoint}</div>
            </div>

            <div className="rounded-xl border border-slate-800/80 bg-[#0b101d] p-3.5">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">
                Treasury Equity (CoinGecko)
              </div>
              <div className="mt-1 font-mono text-2xl font-black text-emerald-400 tabular-nums">
                ${report.solValueUsd.toLocaleString('en-US', { maximumFractionDigits: 0 })}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                SOL Spot ${(solPriceUsd || 72).toFixed(2)} · Data by CoinGecko API
              </div>
            </div>

            <div className="rounded-xl border border-slate-800/80 bg-[#0b101d] p-3.5">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">
                Recommended Max LP Risk (15%)
              </div>
              <div className="mt-1 font-mono text-2xl font-black text-violet-300 tabular-nums">
                ${Math.round(report.solValueUsd * 0.15).toLocaleString('en-US')}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                Tx Success Rate: {report.txSuccessRatePct.toFixed(0)}% ({report.recentTxCount} recent)
              </div>
            </div>
          </div>

          {/* Live Confirmed Mainnet Transaction Tape */}
          <div className="overflow-hidden rounded-xl border border-slate-800/80 bg-[#0b101d]">
            <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900/50 px-3.5 py-2">
              <span className="text-xs font-bold text-slate-200">
                Recent Confirmed Mainnet Transactions
              </span>
              <span className="font-mono text-[10px] text-emerald-400">LIVE SOLANA MAINNET</span>
            </div>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800/80 text-[10px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-3.5 py-2">Signature</th>
                  <th className="px-3.5 py-2 text-right">Slot</th>
                  <th className="px-3.5 py-2 text-right">Time</th>
                  <th className="px-3.5 py-2 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
                {report.recentTxs.slice(0, 6).map((tx) => (
                  <tr key={tx.signature} className="hover:bg-slate-800/30">
                    <td className="px-3.5 py-2">
                      <a
                        href={`https://solscan.io/tx/${tx.signature}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 text-sky-300 hover:underline"
                      >
                        {tx.signature.slice(0, 14)}…{tx.signature.slice(-8)}
                        <ExternalLink className="h-3 w-3 opacity-60" />
                      </a>
                    </td>
                    <td className="px-3.5 py-2 text-right text-slate-300">
                      {tx.slot.toLocaleString('en-US')}
                    </td>
                    <td className="px-3.5 py-2 text-right font-sans text-slate-400">
                      {fmtAgo(tx.blockTime)}
                    </td>
                    <td className="px-3.5 py-2 text-right font-sans">
                      {tx.ok ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                          <CheckCircle2 className="h-3 w-3" /> Finalized
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[10px] font-semibold text-rose-300">
                          <XCircle className="h-3 w-3" /> Failed
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
