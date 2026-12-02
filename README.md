# ⚡ SOLPULSE — Solana Long-Tail Liquidity & LP Risk Terminal

- **Live App (HTTPS)**: https://91xingod.github.io/solpulse-terminal/
- **1080p Demo Video**: https://github.com/91xingod/solpulse-terminal/releases/tag/v1.0.0

Built for **Long Tail: A Solana Hackathon** (CoinGecko API × Superteam) — **Track 3: Trading & Financial Markets**.

**SOLPULSE** is a real-time institutional trading desk and liquidity provider (LP) risk workbench for Solana's long-tail DEX ecosystem. Powered by **CoinGecko API** and **Solana Mainnet RPC**, it helps traders, LPs, and treasuries discover live pools, audit microstructure risk, backtest concentrated liquidity (CLMM) ranges on real historical OHLCV data, and size orders safely against pool depth.

> **Data Attribution**: All token prices, DEX pool reserves, volume, transaction flow, and historical OHLCV candles are powered by **Data by CoinGecko API** (CoinGecko v3 + CoinGecko Onchain DEX API).

---

## ✨ Key Capabilities

1. **Live Solana Long-Tail Pool Radar**:
   - Scans live **Trending Pools**, **New Pool Launches**, and custom token/pool searches across Raydium, Orca, Meteora, and PumpSwap.
   - Automatically computes a transparent **0–100 Liquidity Health & Microstructure Risk Grade (A–F)** using 5 quantitative factors: TVL Depth, Volume/TVL Turnover Velocity, 24h Buy/Sell Orderflow Balance, Pool Age, and 24h Volatility.
2. **Exact Concentrated Liquidity (CLMM) LP Backtester**:
   - Pulls live historical **72h (1H)** or **30d (1D)** OHLCV candles for any selected Solana pool.
   - Computes exact virtual liquidity $L$, in-range overlap ratio, concentration capital efficiency multiplier, cumulative LP fee yield, and **Impermanent Loss vs 50/50 HODL**.
   - Visualizes **Price vs Active CLMM Range Band** and **LP Total Value (incl. Fees) vs HODL Equity Curve**.
3. **Slippage & Liquidity-Capped Position Sizer**:
   - Estimates constant-product swap price impact against live pool reserves and enforces a **2% pool depth cap** alongside stop-loss risk sizing.
   - Surfaces automated microstructure warnings (thin TVL, wash/bot turnover spikes, one-sided orderflow skew, extreme volatility).
4. **Solana Treasury & Long-Tail Exposure Scanner**:
   - Inspects any Solana wallet via Mainnet JSON-RPC (`getBalance` + `getParsedTokenAccountsByOwner`) and enriches every SPL token with live USD valuations from CoinGecko Onchain API to quantify **Core vs Long-Tail** treasury exposure.

---

## 🚀 Quick Start

```bash
npm install
cp .env.example .env   # Optional: add VITE_COINGECKO_API_KEY for Pro/Analyst limits
npm run test:unit      # Run quant math & CLMM backtester unit tests
npm run dev            # Start local dev server
npm run build          # Production build (zero leaked keys)
```

---

## 🔒 Security & Compliance

- Zero hardcoded API keys: optional `VITE_COINGECKO_API_KEY` and `VITE_SOLANA_RPC_URL` are read strictly from environment variables (`.env` is gitignored).
- Explicit **`Data by CoinGecko API`** attribution displayed on the top bar, charts, and wallet scanner.
