# DarwinVault

**Self-evolving on-chain strategy arena on Monad Testnet.**

Four strategy agents, each defined by on-chain DNA, compete against the live ETH/USD price. Every epoch the contract:

1. scores each agent from its DNA,
2. **eliminates** the worst one,
3. **breeds** the top two survivors (crossover plus bounded mutation) into a Gen N+1 child,
4. **rebalances** vault weights toward the fittest strategies.

All of it runs inside one Monad smart contract.

| | |
|---|---|
| Contract | [`0xECCB06D4f6A17976E270cB202A87D00EbB7d0445`](https://testnet.monadscan.com/address/0xECCB06D4f6A17976E270cB202A87D00EbB7d0445) (verified on MonadScan) |
| Deploy tx | [`0x38760e80…9b75c`](https://testnet.monadscan.com/tx/0x38760e80f9f35ef5fbab5434206534cab3edeec19bbf8539dabebf884bd9b75c) · block 85491458 |
| Network | Monad Testnet · chainId `10143` · RPC `https://testnet-rpc.monad.xyz` |
| Seed price | ETH/USD $1,393.42 (Binance spot at deploy time) |

## Why Monad

Static vaults and bots fail when the market regime shifts. DarwinVault reacts to a shift by running natural selection on its strategies inside the chain itself. That only works if an evolution step is cheap and final almost immediately.

The operator signs `runEpoch` and submits it with **`eth_sendRawTransactionSync`** (EIP-7966), which returns the receipt in the same RPC round-trip. Measured end to end from our API route against the public testnet RPC: **~200–700 ms** per epoch, including selection, breeding and rebalancing. On a 12-second L1 the same flash-crash response would take more than an order of magnitude longer.

## Architecture

```
/contracts   Hardhat · Solidity 0.8.28 (viaIR, cancun)
  src/DarwinVault.sol        agents, DNA, epochs, selection, crossover, mutation, vault
  test/DarwinVault.test.ts   elimination, crossover bounds, mutation ranges, weights, deposit/withdraw
  scripts/deploy.ts          seeds with live Binance price (Coinbase fallback), writes deployments/*.json

/web         Next.js 15 (App Router) · TypeScript · Tailwind v4 · viem · wagmi · lucide-react
  src/app/api/price          GET  live ETH/USD: Binance → Binance data mirror → Coinbase
  src/app/api/epoch          POST {mode: live|crash|rally}: signs runEpoch with the operator key,
                             eth_sendRawTransactionSync first, sendRawTransaction + receipt poll fallback,
                             returns {txHash, blockNumber, latencyMs, usedSyncRpc, newPriceUsd, explorerUrl}
  src/app/api/state          GET  getSummary + getAllAgents + getEpochs from chain (+ tx hash per epoch)
  src/app/page.tsx           server-renders real chain state, so the terminal is populated on first paint
```

### Evolution engine (`runEpoch(newPriceUsd8, triggerType)`)

- **Price move:** `Δbps = (new − last) × 10000 / last`
- **Agent PnL:** `(Δbps × momentumBias / 100) × riskBps / 1000`, floored at `−stopLossBps`
- **Selection:** the lowest last-epoch PnL is eliminated. Ties go against the lower cumulative PnL.
- **Parents:** the top 2 survivors by the same ranking.
- **Child:**
  - Generation is `max(parent gens) + 1`.
  - Each DNA value is the parents' average plus a mutation drawn from `keccak256(timestamp, prevrandao, nextAgentId, price)`: ±400 bps risk, ±20 momentum, ±300 bps stop-loss.
  - Values are clamped to valid ranges, and the child is named `EVO-G{gen}-{id}`.
- **Weights:**
  - Each survivor's fitness is `4000 + cumulative + last`, floored at 250.
  - The child inherits its parents' mean fitness.
  - Weights are normalized so the 4 alive agents always sum to exactly 10000 bps.
- **Record:** each epoch is stored as an `EpochRecord`, including `blockNumber` so the UI can find each epoch's tx with a one-block `getLogs` call. The contract emits `AgentEliminated`, `AgentSpawned` and `EpochCompleted`.
- **Access:** `runEpoch` is operator-only (the deployer), so nobody else can feed the arena fake prices. `deposit()` and `withdraw()` are open to everyone, and `withdraw` is reentrancy-guarded.

Gen 1 pool: `APEX-TREND` (38% risk, +85 momentum, 18% stop) · `IRON-SHIELD` (12%, +25, 4%) · `HYPER-LEVER` (48%, +95, 24%) · `CONTRA-PULSE` (24%, −70, 9%).

## Run locally

```bash
cp .env.example .env              # fill OPERATOR_PRIVATE_KEY with a funded burner wallet
cp .env web/.env.local

cd contracts && npm i
npm test                          # 6 passing
npm run deploy                    # prints the contract address; set NEXT_PUBLIC_CONTRACT_ADDRESS

cd ../web && npm i
npm run dev                       # http://localhost:3000
```

| Env var | Purpose |
|---|---|
| `NEXT_PUBLIC_MONAD_RPC_URL` | Monad Testnet RPC (default `https://testnet-rpc.monad.xyz`) |
| `NEXT_PUBLIC_MONAD_CHAIN_ID` | `10143` |
| `NEXT_PUBLIC_MONAD_EXPLORER_URL` | `https://testnet.monadscan.com` |
| `NEXT_PUBLIC_CONTRACT_ADDRESS` | Deployed DarwinVault (defaults to the live address above) |
| `OPERATOR_PRIVATE_KEY` | Server-only key that signs `runEpoch`. Never exposed to the browser, never committed. |

### Deploy to Vercel

1. Import the repo and set **Root Directory = `web`**.
2. Add `OPERATOR_PRIVATE_KEY` as an environment variable. The public vars default to the live deployment.
3. Deploy.

## 90-second demo

1. The page loads with real on-chain state: 4 alive agents, lineage and audit log.
2. Click **RUN LIVE EPOCH**. It scores against the real Binance spot. The `ms` finality and `eth_sendRawTransactionSync ✓` appear, along with the eliminated agent and the new offspring (emerald flash).
3. Click **FLASH CRASH −10%**. High-leverage trend followers hit their stop-loss and die, the contrarian wins, and capital rotates to it.
4. Click **BULL RALLY +12%**. The contrarian is punished and trend DNA breeds.
5. Click any tx hash to see it on MonadScan. Optionally connect a wallet and **Deposit 0.05 MON** into the vault.

## Honest scope

- **Real:** live price feed, the Monad Testnet contract, every epoch transaction, on-chain DNA, PnL scoring, elimination, crossover, mutation and vault weighting, and MON deposits and withdrawals. No mocked transactions or hashes.
- **Simulated by design:** agent PnL is a deterministic function of DNA and the observed price move. Agents do not yet trade the deposited MON.
- **Stress buttons:** they move the *last on-chain price* by −10% / +12%. They are labeled as scenarios (`triggerType = crash | rally`) in both the contract record and the UI.
- **Mutation randomness:** it uses `prevrandao` and other block data. That is fine for a demo but not manipulation-proof. Production would use a VRF.
- **Next milestone:** automated PuddleSwap liquidity routing, so vault weights drive real swaps.
