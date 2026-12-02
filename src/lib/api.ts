import type { OhlcvCandle, PoolItem } from './quant';

const GECKO_ONCHAIN = 'https://api.geckoterminal.com/api/v2';
const COINGECKO_API = 'https://api.coingecko.com/api/v3';
const DEFAULT_RPC = 'https://solana-rpc.publicnode.com';

function getCgHeaders(): HeadersInit {
  const apiKey = import.meta.env.VITE_COINGECKO_API_KEY as string | undefined;
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (apiKey && apiKey.trim().length > 0) {
    headers['x-cg-demo-api-key'] = apiKey.trim();
  }
  return headers;
}

interface RawGtPool {
  id: string;
  attributes: {
    address: string;
    name: string;
    base_token_price_usd: string | null;
    reserve_in_usd: string | null;
    fdv_usd: string | null;
    pool_created_at: string | null;
    volume_usd?: { h24?: string | null };
    price_change_percentage?: { h1?: string | null; h24?: string | null };
    transactions?: {
      h24?: { buys?: number; sells?: number };
    };
  };
  relationships?: {
    dex?: { data?: { id?: string } };
    base_token?: { data?: { id?: string } };
  };
}

function parseGtPools(data: RawGtPool[]): PoolItem[] {
  return data.map((item) => {
    const a = item.attributes;
    const parts = (a.name || 'TOKEN / SOL').split('/').map((s) => s.trim());
    const rawBaseId = item.relationships?.base_token?.data?.id ?? '';
    const baseTokenAddress = rawBaseId.replace(/^solana_/, '');
    const dexRaw = item.relationships?.dex?.data?.id ?? 'solana-dex';

    return {
      id: item.id,
      address: a.address,
      name: a.name || 'Unknown Pool',
      dex: dexRaw.replace(/_/g, ' '),
      baseSymbol: parts[0] || 'TOKEN',
      quoteSymbol: parts[1] || 'SOL',
      baseTokenAddress,
      priceUsd: parseFloat(a.base_token_price_usd ?? '0') || 0,
      reserveUsd: parseFloat(a.reserve_in_usd ?? '0') || 0,
      volume24hUsd: parseFloat(a.volume_usd?.h24 ?? '0') || 0,
      priceChange1h: parseFloat(a.price_change_percentage?.h1 ?? '0') || 0,
      priceChange24h: parseFloat(a.price_change_percentage?.h24 ?? '0') || 0,
      buys24h: a.transactions?.h24?.buys ?? 0,
      sells24h: a.transactions?.h24?.sells ?? 0,
      fdvUsd: parseFloat(a.fdv_usd ?? '0') || 0,
      createdAt: a.pool_created_at ?? null,
    };
  });
}

export interface BenchmarkPrices {
  sol: { usd: number; change24h: number };
  jup: { usd: number; change24h: number };
  ray: { usd: number; change24h: number };
  jto: { usd: number; change24h: number };
}

export async function fetchSolanaBenchmarks(): Promise<BenchmarkPrices> {
  const url = `${COINGECKO_API}/simple/price?ids=solana,jupiter-exchange-solana,raydium,jito-governance-token&vs_currencies=usd&include_24hr_change=true`;
  const res = await fetch(url, { headers: getCgHeaders() });
  if (!res.ok) throw new Error(`CoinGecko benchmark error (${res.status})`);
  const json = (await res.json()) as Record<string, { usd?: number; usd_24h_change?: number }>;
  return {
    sol: { usd: json['solana']?.usd ?? 0, change24h: json['solana']?.usd_24h_change ?? 0 },
    jup: {
      usd: json['jupiter-exchange-solana']?.usd ?? 0,
      change24h: json['jupiter-exchange-solana']?.usd_24h_change ?? 0,
    },
    ray: { usd: json['raydium']?.usd ?? 0, change24h: json['raydium']?.usd_24h_change ?? 0 },
    jto: {
      usd: json['jito-governance-token']?.usd ?? 0,
      change24h: json['jito-governance-token']?.usd_24h_change ?? 0,
    },
  };
}

export async function fetchSolanaPools(mode: 'trending' | 'new' | 'search', query = ''): Promise<PoolItem[]> {
  let url = `${GECKO_ONCHAIN}/networks/solana/trending_pools?page=1`;
  if (mode === 'new') {
    url = `${GECKO_ONCHAIN}/networks/solana/new_pools?page=1`;
  } else if (mode === 'search' && query.trim().length > 0) {
    url = `${GECKO_ONCHAIN}/search/pools?query=${encodeURIComponent(query.trim())}&network=solana&page=1`;
  }

  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`CoinGecko Onchain API error (${res.status})`);
  const json = (await res.json()) as { data?: RawGtPool[] };
  let parsed = parseGtPools(json.data ?? []);

  // Filter out empty dust launches in New Pools so real liquid new launches appear first
  if (mode === 'new') {
    const liquid = parsed.filter((p) => p.reserveUsd >= 1500 && p.volume24hUsd >= 200);
    parsed = (liquid.length >= 4 ? liquid : parsed).sort((a, b) => b.reserveUsd - a.reserveUsd);
  }
  return parsed;
}

export async function fetchPoolOhlcv(
  poolAddress: string,
  timeframe: 'hour' | 'day' = 'hour',
  limit = 72
): Promise<OhlcvCandle[]> {
  const url = `${GECKO_ONCHAIN}/networks/solana/pools/${encodeURIComponent(poolAddress)}/ohlcv/${timeframe}?aggregate=1&limit=${limit}&currency=usd`;
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`OHLCV fetch error (${res.status})`);
  const json = (await res.json()) as {
    data?: { attributes?: { ohlcv_list?: [number, number, number, number, number, number][] } };
  };
  const list = json.data?.attributes?.ohlcv_list ?? [];
  return list
    .map(([ts, open, high, low, close, volume]) => ({
      ts,
      open: Number(open),
      high: Number(high),
      low: Number(low),
      close: Number(close),
      volume: Number(volume),
    }))
    .sort((a, b) => a.ts - b.ts);
}

export interface WalletTxSummary {
  signature: string;
  slot: number;
  blockTime: number | null;
  ok: boolean;
}

export interface WalletReport {
  address: string;
  rpcEndpoint: string;
  solBalance: number;
  solValueUsd: number;
  recentTxCount: number;
  txSuccessRatePct: number;
  recentTxs: WalletTxSummary[];
}

/**
 * Inspect any Solana wallet live via CORS-safe Mainnet JSON-RPC (single batch call)
 * + live SOL valuation from CoinGecko API.
 */
export async function inspectSolanaWallet(address: string, solPriceUsd: number): Promise<WalletReport> {
  const rpcUrl = (import.meta.env.VITE_SOLANA_RPC_URL as string | undefined)?.trim() || DEFAULT_RPC;
  const cleanAddr = address.trim();

  const res = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify([
      { jsonrpc: '2.0', id: 1, method: 'getBalance', params: [cleanAddr] },
      { jsonrpc: '2.0', id: 2, method: 'getSignaturesForAddress', params: [cleanAddr, { limit: 8 }] },
    ]),
  });

  if (!res.ok) {
    throw new Error(`Solana RPC HTTP ${res.status}`);
  }

  const batch = (await res.json()) as {
    id: number;
    result?: unknown;
    error?: { message?: string };
  }[];

  const balResp = batch.find((x) => x.id === 1);
  if (balResp?.error) {
    throw new Error(balResp.error.message || 'Invalid Solana wallet address');
  }

  const lamports = (balResp?.result as { value?: number } | undefined)?.value ?? 0;
  const solBalance = lamports / 1e9;
  const solValueUsd = solBalance * solPriceUsd;

  const sigResp = batch.find((x) => x.id === 2);
  const rawSigs =
    (sigResp?.result as
      | { signature: string; slot: number; blockTime: number | null; err: unknown }[]
      | undefined) ?? [];

  const recentTxs: WalletTxSummary[] = rawSigs.map((s) => ({
    signature: s.signature,
    slot: s.slot,
    blockTime: s.blockTime ?? null,
    ok: s.err === null,
  }));

  const okCount = recentTxs.filter((t) => t.ok).length;
  const txSuccessRatePct = recentTxs.length > 0 ? (okCount / recentTxs.length) * 100 : 100;

  return {
    address: cleanAddr,
    rpcEndpoint: new URL(rpcUrl).hostname,
    solBalance,
    solValueUsd,
    recentTxCount: recentTxs.length,
    txSuccessRatePct,
    recentTxs,
  };
}
