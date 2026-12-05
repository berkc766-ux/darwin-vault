# DarwinVault

**Self-evolving on-chain strategy arena on Monad Testnet.**

Four strategy agents, each defined by on-chain DNA, compete against the live ETH/USD price. Every epoch the contract:

1. scores each agent from its DNA,
2. **eliminates** the worst one,
3. **breeds** the top two survivors (crossover plus bounded mutation) into a Gen N+1 child, or, every 3rd round of a season, admits a **newcomer** with random DNA so the gene pool never inbreeds into one strategy,
4. **rebalances** vault weights toward the fittest strategies.

The owner can start a **new season**, which retires the pool and brings back the 4 founders while keeping all history on-chain. All of it runs inside one Monad smart contract.

The web app acts out every round as a short scene on a floating island (market weather → race for food → weakest leaves → best two have a baby / a newcomer flies in), with synthesized sound effects. The scene is a replay of the transaction: each creature's result is recomputed in the browser with the contract's exact integer formula.

Two more views are replayed from the same chain data:

- **Family tree:** every creature of the season as a life bar on its island spot, with curves from both parents into each child. Hover one to light up its ancestors.
- **Did evolution work?:** $1,000 split by the creatures' vault shares each round vs $1,000 that just held ETH, plus the pool's average Risk / Speed / Armor over time. The replay re-derives every historical vault share with the contract's integer maths and checks the result against the live on-chain shares and profits ("Replay matches the contract exactly").

Each season's baby genes come from a **Pyth Entropy** random seed, so neither the operator nor a block producer can steer mutations.

| | |
|---|---|
| Contract (v3) | [`0x7d96BcD574eEE1B429D326d65095E8B21DDbE599`](https://testnet.monadscan.com/address/0x7d96BcD574eEE1B429D326d65095E8B21DDbE599) (verified on MonadScan) |
| Deploy tx | [`0xadd29cef…cd60e`](https://testnet.monadscan.com/tx/0xadd29cefee4d080ef5c2f7cfee6e010e857436b531d6ec4cc41224adb7ecd60e) · block 85520893 |
| Network | Monad Testnet · chainId `10143` · RPC `https://testnet-rpc.monad.xyz` |
| Seed price | ETH/USD $1,359.80 (Binance spot at deploy time) |
| Randomness | Pyth Entropy v2 [`0x825c…3c07`](https://testnet.monadscan.com/address/0x825c0390f379C631f3Cf11A82a37D20BddF93c07) · season 1 seed = request #4715 ([request tx](https://testnet.monadscan.com/tx/0x57553598199703baf843c5fca23fafb2d69112f1efd50e8e11bf4c0983657dd6)), revealed in the next block |
| v2 (retired) | [`0xD13E5f2bDc19a5A1b21910E2f756C539156F6b14`](https://testnet.monadscan.com/address/0xD13E5f2bDc19a5A1b21910E2f756C539156F6b14): 72 rounds over 4 seasons; randomness came from block data |
| v1 (retired) | [`0xECCB06D4f6A17976E270cB202A87D00EbB7d0445`](https://testnet.monadscan.com/address/0xECCB06D4f6A17976E270cB202A87D00EbB7d0445): 85 rounds; its pool converged to one strategy, which motivated v2 |

## Why Monad

Static vaults and bots fail when the market regime shifts. DarwinVault reacts to a shift by running natural selection on its strategies inside the chain itself. That only works if an evolution step is cheap and final almost immediately.

The operator signs `runEpoch` and submits it with **`eth_sendRawTransactionSync`** (EIP-7966), which returns the receipt in the same RPC round-trip. Measured end to end from our API route against the public testnet RPC: **~200–700 ms** per epoch, including selection, breeding and rebalancing. On a 12-second L1 the same flash-crash response would take more than an order of magnitude longer.

## Architecture

```
/contracts   Hardhat · Solidity 0.8.28 (viaIR, cancun)
  src/DarwinVault.sol        agents, DNA, epochs, selection, crossover, mutation, newcomers, seasons, Pyth seed, vault
  src/mocks/MockEntropy.sol  test double for Pyth Entropy (records requests, delivers the callback)
  test/DarwinVault.test.ts   elimination, crossover bounds, newcomers, armor fee, seasons, Pyth seed, weights, deposit/withdraw
  scripts/deploy.ts          seeds with live Binance price (Coinbase fallback), requests season 1's Pyth seed,
                             writes deployments/*.json

/web         Next.js 15 (App Router) · TypeScript · Tailwind v4 · viem · wagmi · lucide-react
  src/app/api/price          GET  live ETH/USD: Binance → Binance data mirror → Coinbase
  src/app/api/epoch          POST {mode: live|crash|rally}: signs runEpoch with the operator key,
                             eth_sendRawTransactionSync first, sendRawTransaction + receipt poll fallback,
                             returns {txHash, blockNumber, latencyMs, usedSyncRpc, newPriceUsd, explorerUrl}
  src/app/api/season         POST signs startNewSeason() with the operator key and pays the Pyth fee in the same tx
  src/app/api/state          GET  getSummary + getAllAgents + getEpochs + season + randomness from chain
                             (+ tx hash per epoch, operator balance and the measured cost of the last round)
  src/lib/tx.server.ts       shared sign → balance check → sync send → fallback path, readable errors
  src/lib/admin.server.ts    admin password check (x-admin-key) and the visitor cooldown, timed from the
                             last round's on-chain timestamp so every server instance agrees
  src/app/api/admin          POST checks an admin password without spending anything
  src/lib/rounds.ts          exact replay of any round of the current season from chain data
  src/lib/evolution.ts       forward replay of a season: historical vault shares, $1,000 vs HODL, DNA averages,
                             family lines, and a check against the live on-chain shares
  src/lib/sfx.ts             Web Audio sound effects (synthesized, no audio files), scheduled per round
  src/components/Island.tsx  the island scene that acts out each round
  src/components/FamilyTree.tsx, Evolution.tsx   the family tree and the "Did evolution work?" charts
  src/app/page.tsx           server-renders real chain state, so the page is populated on first paint
```

### Evolution engine (`runEpoch(newPriceUsd8, triggerType)`)

- **Price move:** `Δbps = (new − last) × 10000 / last`
- **Agent PnL:** `(Δbps × momentumBias / 100) × riskBps / 1000 − armorFee`, floored at `−stopLossBps`
- **Armor fee:** `(2500 − stopLossBps) / 40` bps per round. A tight stop-loss is insurance, and insurance costs: without this, a tight stop was free and every lineage converged to the minimum stop.
- **Selection:** the lowest last-epoch PnL is eliminated. Ties go against the lower cumulative PnL.
- **Parents:** the top 2 survivors by the same ranking.
- **Child:**
  - Generation is `max(parent gens) + 1`.
  - Uniform crossover: each DNA value is copied from one parent (not averaged, which collapses diversity), plus a mutation of ±700 bps risk, ±35 momentum, ±450 bps stop-loss.
  - Randomness: `keccak256(seasonSeed, nextAgentId, salt)` once the season's Pyth Entropy seed has been revealed; until then (≈1 block) block data is used. Each `EpochRecord.randomSource` says which (0 block, 1 Pyth), and the History list shows it as a 🎲.
  - Values are clamped to valid ranges, and the child is named `EVO-G{gen}-{id}`.
- **Newcomer:** every `NEWCOMER_EVERY = 3`rd round of a season, the eliminated agent is replaced by `WILD-{id}` with uniformly random DNA and neutral fitness instead of a child (`EpochRecord.newcomer = true`, `Agent.origin = 2`).
- **Seasons:** `startNewSeason()` (owner-only, payable) retires the 4 alive agents, re-seeds the founders with equal weights and emits `SeasonStarted`. Sent with the Entropy fee, it also requests the new season's seed. Agents and epochs keep their `season`; round numbers restart per season in the UI.
- **Pyth Entropy:** `requestSeed()` pays `entropy.getFeeV2()` (excess refunded) and calls `requestV2()`; the provider answers through `_entropyCallback`, which only the Entropy contract may call and which ignores stale requests from an earlier season. Events: `SeedRequested`, `SeedRevealed`. One seed per season keeps the cost at one fee per season instead of one per round.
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
npm test                          # 13 passing
npm run deploy                    # prints the contract address; set NEXT_PUBLIC_CONTRACT_ADDRESS

cd ../web && npm i
npm run dev                       # http://localhost:3000
```

| Env var | Purpose |
|---|---|
| `NEXT_PUBLIC_MONAD_RPC_URL` | Monad Testnet RPC (default `https://testnet-rpc.monad.xyz`) |
| `NEXT_PUBLIC_MONAD_CHAIN_ID` | `10143` |
| `NEXT_PUBLIC_MONAD_EXPLORER_URL` | `https://testnet.monadscan.com` |
| `NEXT_PUBLIC_CONTRACT_ADDRESS` | Deployed DarwinVault (defaults to the live v3 address above; leave it unset on Vercel) |
| `PYTH_ENTROPY_ADDRESS` | Deploy script only: Pyth Entropy contract (defaults to Monad Testnet's `0x825c…3c07`) |
| `OPERATOR_PRIVATE_KEY` | Server-only key that signs `runEpoch`. Never exposed to the browser, never committed. |
| `ADMIN_SECRET` | Server-only admin password. With it (🔒 Admin button) there is no round cooldown, and fast-forward and new seasons unlock. Without it visitors get one round per 30 s and no seasons. |

### Deploy to Vercel

1. Import the repo and set **Root Directory = `web`**.
2. Add `OPERATOR_PRIVATE_KEY` and `ADMIN_SECRET` as environment variables. The public vars default to the live deployment.
3. Deploy.

## 90-second demo

1. (Optional) Click **New season** so the 4 founders start fresh. The page then shows the island and the 4 creature cards.
2. Click **Crash it**. A storm hits the island, high-leverage trend followers drop food and the worst one faints; the contrarian thrives. The panel shows the confirm time in ms and a link to the transaction.
3. Click **Pump it**. The sun comes out, the contrarian is punished, and the two best have a baby.
4. Click **Fast-forward 5 rounds**. Five real transactions in a couple of seconds; round 3 brings a newcomer by balloon.
5. Open **Did evolution work?** to compare the creatures with just holding ETH, and **Family tree** to see who descends from whom.
6. Click any tx hash in History to see it on MonadScan. Optionally connect a wallet and **Deposit 0.05 MON** into the vault.

## Honest scope

- **Real:** live price feed, the Monad Testnet contract, every epoch transaction, on-chain DNA, PnL scoring, elimination, crossover, mutation and vault weighting, and MON deposits and withdrawals. No mocked transactions or hashes.
- **Simulated by design:** agent PnL is a deterministic function of DNA and the observed price move. Agents do not yet trade the deposited MON.
- **Stress buttons:** they move the *last on-chain price* by −10% / +12%. They are labeled as scenarios (`triggerType = crash | rally`) in both the contract record and the UI.
- **Mutation randomness:** Pyth Entropy, one seed per season. The seed is public once revealed, so a season's future mutations are knowable in advance; they still cannot be chosen by anyone. A per-round request would hide them too, at one Entropy fee per round.
- **Price input:** the operator's server writes the price (live spot or a labeled ±shock). A Pyth price feed read inside the contract would remove that trust.
- **Next milestone:** automated PuddleSwap liquidity routing, so vault weights drive real swaps.
