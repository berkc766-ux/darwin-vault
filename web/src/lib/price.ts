import "server-only";
import type { PriceView } from "./types";

const toView = (price: number, source: string): PriceView => ({
  symbol: "ETH/USD",
  priceUsd: price,
  priceUsd8: BigInt(Math.round(price * 1e8)).toString(),
  source,
});

async function getJson(url: string) {
  const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(3000) });
  if (!r.ok) throw new Error(`${url} → ${r.status}`);
  return r.json();
}

/**
 * Real ETH/USD spot. Binance first; Binance's public market-data mirror next
 * (api.binance.com geo-blocks some cloud regions with HTTP 451); Coinbase last.
 */
export async function fetchEthPrice(): Promise<PriceView> {
  const sources: [string, () => Promise<number>][] = [
    ["binance", async () => Number((await getJson("https://api.binance.com/api/v3/ticker/price?symbol=ETHUSDT")).price)],
    ["binance", async () => Number((await getJson("https://data-api.binance.vision/api/v3/ticker/price?symbol=ETHUSDT")).price)],
    ["coinbase", async () => Number((await getJson("https://api.coinbase.com/v2/prices/ETH-USD/spot")).data.amount)],
  ];
  const errors: string[] = [];
  for (const [name, get] of sources) {
    try {
      const p = await get();
      if (Number.isFinite(p) && p > 0) return toView(p, name);
    } catch (e) {
      errors.push(String(e));
    }
  }
  throw new Error(`All price sources failed: ${errors.join("; ")}`);
}
