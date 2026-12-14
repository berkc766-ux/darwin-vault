# DarwinVault

![DarwinVault — Self-Evolving On-Chain Strategy Vault](./darwinvault-cover.jpg)

**A self-evolving on-chain strategy vault powered by natural selection, Pyth Entropy, and sub-second execution on Monad.**

> Built from scratch at **Monad Blitz Antalya v4** · Live on **Monad Testnet (`chainId: 10143`)** · Verified Smart Contract · Zero Mocks

| Resource | Details |
|---|---|
| **Live Web App** | **[https://darwin-vault.vercel.app](https://darwin-vault.vercel.app)** *(SSR chain state, zero local dependencies)* |
| **Public Repository** | **[https://github.com/berkc766-ux/darwin-vault](https://github.com/berkc766-ux/darwin-vault)** |
| **Live Contract (v3, Verified)** | [`0x7d96BcD574eEE1B429D326d65095E8B21DDbE599`](https://testnet.monadscan.com/address/0x7d96BcD574eEE1B429D326d65095E8B21DDbE599#code) on MonadScan |
| **v3 Deployment Tx** | [`0xadd29cef…7ecd60e`](https://testnet.monadscan.com/tx/0xadd29cefee4d080ef5c2f7cfee6e010e857436b531d6ec4cc41224adb7ecd60e) · Block `85,520,893` · Seed ETH/USD `$1,359.80` (Binance) |
| **Verifiable Randomness** | **Pyth Entropy v2** [`0x825c0390…F93c07`](https://testnet.monadscan.com/address/0x825c0390f379C631f3Cf11A82a37D20BddF93c07) · Season 1 Seed Request `#4715` ([`0x575535…657dd6`](https://testnet.monadscan.com/tx/0x57553598199703baf843c5fca23fafb2d69112f1efd50e8e11bf4c0983657dd6)) |
| **Earlier Blitz Iterations** | **v2:** [`0xD13E5f…F6b14`](https://testnet.monadscan.com/address/0xD13E5f2bDc19a5A1b21910E2f756C539156F6b14) (Block `85,514,535`) · **v1:** [`0xECCB06…d0445`](https://testnet.monadscan.com/address/0xECCB06D4f6A17976E270cB202A87D00EbB7d0445) (Block `85,491,458`) |
| **Tech Stack** | Solidity `0.8.28` (`viaIR`, `cancun`) · Hardhat · Pyth Entropy v2 · Next.js 15 · React 19 · TypeScript · `viem` · `wagmi` · Tailwind CSS v4 · Web Audio API |

---

## What Is DarwinVault?

Four trading strategies live on a floating island as creatures. Each creature's strategy is encoded as **on-chain DNA** (`riskBps`, `momentumBias`, `stopLossBps`) inside `DarwinVault.sol`. Every round (`runEpoch`), **a single Monad transaction** executes an entire generation of a genetic algorithm:

1. **Scores** all 4 living creatures against the ETH/USD price move using deterministic on-chain integer math.
2. **Eliminates** the weakest performer (`AgentEliminated`), retiring it permanently into on-chain history.
3. **Evolves** a replacement in the freed slot:
   - Normally, the **top two survivors breed** via **uniform gene crossover** + **bounded random mutation** (`EVO-G{gen}-{id}`).
   - Every **3rd round of a season**, a **wild newcomer** (`WILD-{id}`) parachutes in with uniformly random DNA across the full parameter space so the gene pool never collapses into inbreeding.
4. **Rebalances** the vault's capital allocation weights (`10,000 bps` total) across the 4 living strategies strictly in proportion to fitness.

Mutations and newcomers are drawn from a **Pyth Entropy v2** verifiable random seed, ensuring neither the operator nor block producers can rig evolution. Because rounds are broadcast via Monad's synchronous **`eth_sendRawTransactionSync` (EIP-7966)** RPC method, the entire generation executes, finalizes, and returns its receipt in **~200–700 ms** — turning an on-chain smart contract into an interactive, real-time evolutionary simulation.

---

<details open>
<summary><strong>🇹🇷 Türkçe Kapsamlı Özet (Jüri ve Katılımcılar İçin)</strong></summary>

### DarwinVault Nedir ve Neyi Çözer?
Geleneksel DeFi kasaları (vault) sabit bir strateji çalıştırır veya bir yöneticinin manuel müdahalesine güvenir; piyasa rejimi değiştiğinde (trend → yatay piyasa veya ani çöküş) sabit stratejiler zarar yazar, zincir dışı (off-chain) "adaptif" botlar ise şeffaf olmayan kara kutulardır.

**DarwinVault**, yatırım stratejilerini yaşayan bir popülasyon olarak ele alır ve doğal seçilimi doğrudan **Monad akıllı sözleşmesi içinde** çalıştırır:
- **Zincir Üstü DNA:** Adada yaşayan 4 yaratığın her biri 3 genden oluşan bir yatırım stratejisidir: **Risk** (`riskBps`: pozisyon büyüklüğü), **Hız / Yön** (`momentumBias`: trend takipçisi `+` veya ters-akım / contrarian `-`) ve **Zırh** (`stopLossBps`: maksimum zarar kes sınırı; sıkı zırh her tur küçük bir sigorta primi öder).
- **Tek İşlemde Tam Evrim (`runEpoch`):** Her turda tek bir Monad işlemi; 4 stratejiyi fiyat hareketine göre puanlar, en kötü olanı eler, en başarılı iki stratejiyi **Pyth Entropy v2** doğrulanabilir rastgeleliğiyle çaprazlayıp mutasyona uğratarak yeni nesil (`Gen N+1`) bir yavru üretir (her 3. turda genetik çeşitliliği korumak için dışarıdan rastgele `WILD` bir strateji katılır) ve kasa ağırlıklarını (`10.000 bps`) en güçlü stratejilere kaydırır.
- **Neden Monad?** `eth_sendRawTransactionSync` (EIP-7966) sayesinde işlem gönderildiği aynı HTTP çağrısında makbuzuyla (`TransactionReceipt`) birlikte **~200–700 ms** içinde kesinleşir. Monad'ın `gas limit` bazlı ücretlendirme modeline özel düz `25.000` gas tamponu ve `Multicall3` okuma birleştirmesi uygulanmıştır.
- **Birebir Zincir Tekrar Oynatımı (Zero Mock & Proof):** Arayüzdeki **Ada (Island)** animasyonu, **Soy Ağacı (Family Tree)** ve **"Evrim İşe Yaradı mı?" ($1,000 Kasa vs. ETH HODL)** grafikleri hiçbir sunucu veritabanı kullanmaz; tamamı sözleşmedeki tamsayı matematiğinin tarayıcıda yeniden hesaplanmasıyla üretilir ve canlı sözleşme ağırlıklarıyla kuruşu kuruşuna karşılaştırılarak **Proof (`matchesChain = true`)** rozetiyle doğrulanır.
- **Etkinlik Boyunca Evrim (v1 → v2 → v3):** Proje sıfırdan Monad Blitz Antalya v4 sırasında geliştirilmiş ve aynı gün Monad Testnet'e 3 sürüm olarak deploy edilmiştir: **v1** (ortalama alma çaprazlaması yüzünden tek stratejiye yakınsama dersi) → **v2** (tekdüze çaprazlama, zırh maliyeti, her 3 turda yabancı katılımı ve sezonlar) → **v3** (Pyth Entropy v2 kriptografik rastgelelik ve ziyaretçi/admin korumaları).

</details>

---

## Table of Contents

1. [Monad Blitz Antalya v4 — Judge Evaluation Guide (Gates, Eligibility & Rubric)](#1-monad-blitz-antalya-v4--judge-evaluation-guide)
2. [Problem Statement, Target Users & Long-Term Viability](#2-problem-statement-target-users--long-term-viability)
3. [How DarwinVault Works (Plain-English Walkthrough)](#3-how-darwinvault-works-plain-english-walkthrough)
4. [90-Second Live Demo Script](#4-90-second-live-demo-script)
5. [System Architecture & Monad-Native Optimizations](#5-system-architecture--monad-native-optimizations)
6. [Smart Contract Deep Dive (`DarwinVault.sol`)](#6-smart-contract-deep-dive-darwinvaultsol)
7. [Frontend, Deterministic Replay Engine & Custom UI/Audio](#7-frontend-deterministic-replay-engine--custom-uiaudio)
8. [Why On-Chain Necessity & Why Monad](#8-why-on-chain-necessity--why-monad)
9. [Iterative Engineering at the Blitz: v1 → v2 → v3](#9-iterative-engineering-at-the-blitz-v1--v2--v3)
10. [Verification, Automated Tests & On-Chain Evidence](#10-verification-automated-tests--on-chain-evidence)
11. [Local Setup, Testing & Deployment Guide](#11-local-setup-testing--deployment-guide)
12. [Honest Scope: What Is Real, What Is Simulated & Known Limits](#12-honest-scope-what-is-real-what-is-simulated--known-limits)
13. [Post-Blitz Roadmap](#13-post-blitz-roadmap)
14. [Prior Work Disclosure & Ecosystem Credits](#14-prior-work-disclosure--ecosystem-credits)

---

## 1. Monad Blitz Antalya v4 — Judge Evaluation Guide

This section maps DarwinVault directly against every **Gate**, **Eligibility rule**, and **Weighted Scoring Criterion** defined in the official **Monad Blitz Antalya v4** brief.

### Step 1 · Gates (All Three Passed)

| Gate | Status | Verifiable Evidence |
|---|---|---|
| **1. Built at the event.** *Repo shows the work. Disclose prior work.* | ✅ **PASS** | **Zero prior code.** All smart contracts, tests, frontend components, Web Audio synth, and documentation were written from scratch today during Monad Blitz Antalya v4. The public Git commit history shows the exact step-by-step build progression from initial scaffold (`e04f3ce`) → v1 arena → creature DNA cards → floating island → v2 diversity engine → v3 Pyth Entropy + lineage charts → public visitor rate-limiting (`6746a3b`). Full disclosure in [§14](#14-prior-work-disclosure--ecosystem-credits). |
| **2. Deployed on Monad.** *Contract address with code on testnet.* | ✅ **PASS** | Live **v3** contract deployed on Monad Testnet (`chainId: 10143`) at [`0x7d96BcD574eEE1B429D326d65095E8B21DDbE599`](https://testnet.monadscan.com/address/0x7d96BcD574eEE1B429D326d65095E8B21DDbE599#code) with **verified Solidity source code** on MonadScan & MonadVision. Earlier Blitz iterations **v1** and **v2** are also live and inspectable on Monad Testnet ([§9](#9-iterative-engineering-at-the-blitz-v1--v2--v3)). |
| **3. Honest pitch.** *The headline claim actually works.* | ✅ **PASS** | Every claim in the pitch — on-chain DNA storage, PnL evaluation, worst-agent elimination, top-two uniform crossover + Pyth Entropy mutation, 3rd-round newcomer injection, 10,000 bps fitness rebalancing, MON deposit/withdrawal, and exact client-side chain replay — executes live in [`DarwinVault.sol`](contracts/src/DarwinVault.sol). What is simulated vs. live is explicitly separated upfront in [§12](#12-honest-scope-what-is-real-what-is-simulated--known-limits). |

### Eligibility Checklist

| # | Blitz Requirement | Status & Proof |
|---|---|---|
| `01` | **Ship a proper README** *(Clear setup, what it does, how to run it)* | Covered thoroughly in [§3 (What it does)](#3-how-darwinvault-works-plain-english-walkthrough), [§5–§7 (Code architecture)](#5-system-architecture--monad-native-optimizations), and [§11 (Setup & Run)](#11-local-setup-testing--deployment-guide). |
| `02` | **Deploy on Monad** *(Live on Monad Testnet or Mainnet)* | Live on Monad Testnet (`10143`) at [`0x7d96BcD574eEE1B429D326d65095E8B21DDbE599`](https://testnet.monadscan.com/address/0x7d96BcD574eEE1B429D326d65095E8B21DDbE599). |
| `03` | **Deploy during the Blitz** *(Within event timeline)* | All 3 versions deployed during the Blitz timeline: **v1** at block `85,491,458` (`09:53 UTC`), **v2** at block `85,514,535` (`11:49 UTC`), **v3** at block `85,520,893` (`12:21 UTC`) — recorded in [`contracts/deployments/`](contracts/deployments). |
| `04` | **Live on the web** *(Working deployed app, public repo)* | Live at **[https://darwin-vault.vercel.app](https://darwin-vault.vercel.app)** · Public repo at **[https://github.com/berkc766-ux/darwin-vault](https://github.com/berkc766-ux/darwin-vault)**. |

### Step 2 · Weighted Criteria Breakdown

| Weight | Criterion | How DarwinVault Delivers |
|---|---|---|
| **24%** *(Tie-breaker #1)* | **Execution** — *How much works live. More real, less mocked.* | **Zero mocked data or fake tx hashes.** Every round button (`Real price`, `Crash it`, `Pump it`, `Fast-forward 5x`) broadcasts a real Monad Testnet transaction via `eth_sendRawTransactionSync` (~200–700 ms). Pyth Entropy v2 callback is live on-chain. Wallet connect + `deposit()` / `withdraw()` work with real testnet MON. 13/13 Hardhat unit tests pass; `next build` and `eslint` pass cleanly. A live **Proof** badge mathematically verifies client-side historical replay against live contract state on every render. |
| **20%** *(Tie-breaker #2)* | **On-chain necessity · Monad fit** — *Needs the chain to be correct — not just a payment rail.* | **The blockchain is the impartial evolutionary referee, not just a ledger for deposits.** Selection, crossover, mutation bounds, newcomer timing, and vault weights are enforced by immutable contract code + Pyth Entropy randomness, so neither the operator nor miners can hand-pick winning strategies or falsify track records. Running a full evolutionary generation per transaction (and 5-tx fast-forwards in ~2s) requires Monad's 0.3s blocks, 0.6s finality, `eth_sendRawTransactionSync`, and low gas ([§8](#8-why-on-chain-necessity--why-monad)). |
| **20%** | **Community vote** — *The room's pick, scaled to the most-voted project.* | Designed for the whole room to play and understand in 10 seconds: anyone can open `darwin-vault.vercel.app` on their phone or laptop and trigger a real on-chain round (protected by a fair 30s on-chain timestamp cooldown so operator gas lasts all day). |
| **16%** | **Problem & promise** — *A clear user, and a reason it lives past today.* | Static DeFi vaults fail when market regimes flip; off-chain adaptive AI/quant vaults are unverifiable black boxes. DarwinVault establishes a transparent, auditable, Darwinian allocation layer with a direct 2-step path to production via **Pyth Price Feeds** + **PuddleSwap / Monad DEX** execution ([§2](#2-problem-statement-target-users--long-term-viability), [§13](#13-post-blitz-roadmap)). |
| **12%** | **Originality** — *Fresh ideas over familiar templates.* | A complete **on-chain genetic algorithm** (population, environment shock, fitness with insurance cost, uniform bit-lane crossover, bounded mutation, periodic immigration, seasonal extinctions) rendered as a deterministic creature-island simulation and interactive genealogical tree — built from scratch without templates. |
| **8%** | **Presentation** — *A clear demo, upfront about what's unfinished.* | Pre-staged, zero-typing 90-second live flow ([§4](#4-90-second-live-demo-script)), custom brand kit & accessible CVD-safe palette (no default Tailwind blob), and radical honesty in [§12](#12-honest-scope-what-is-real-what-is-simulated--known-limits) — including documenting seasons where evolution *underperformed* simple ETH HODLing under whipsaw stress tests. |

---

## 2. Problem Statement, Target Users & Long-Term Viability

### The Problem: Static Vaults Break, Adaptive Bots Hide
DeFi yield and strategy vaults today force depositors into a bad trade-off:
1. **Static On-Chain Vaults:** Run hardcoded rules (e.g., fixed leverage momentum or fixed range LP). When the market regime flips from a steady trend into violent chop or a flash crash, the strategy bleeds until governance or a human manager manually intervenes.
2. **Off-Chain "Adaptive" / AI Bots:** Claim to adapt dynamically, but execute strategy selection off-chain. Depositors cannot verify *why* weights changed, whether historical backtests were cherry-picked, or whether the operator overrode the model.

### The DarwinVault Thesis
Instead of trusting a single strategy or an opaque off-chain manager, **maintain a competing population of parameterized strategies on-chain and let market moves run natural selection every epoch**:
- Strategies maladapted to the current market move lose PnL, shrink in vault weight, and get eliminated.
- Surviving winners pass their genes (`riskBps`, `momentumBias`, `stopLossBps`) to offspring with verifiable Pyth Entropy mutations.
- Periodic random newcomers (`WILD-*` every 3rd round) prevent genetic monoculture so contrarian genes remain available when the market reverses.

### Who It Is Built For
- **DeFi Vault Depositors:** Seek regime-adaptive exposure governed by transparent smart contract rules rather than discretionary fund managers.
- **Quant / Strategy Researchers & DAOs:** Gain an immutable, block-by-block evolutionary ledger where every parameter, parent-child lineage, and fitness score is publicly reproducible.
- **Ecosystem Spectators & Builders:** Experience evolutionary game theory and Monad's sub-second execution visually rather than staring at raw hex logs.

### Why It Lives Past Today
The hardest parts of an evolutionary vault — **the on-chain genetic state machine, monoculture-resistant breeding math, Pyth Entropy integration, gas-optimized Monad transaction pipeline, and bit-exact historical replay verifier** — are already live today. Turning the Blitz prototype into a capital-routing mainnet protocol requires only two modular upgrades ([§13](#13-post-blitz-roadmap)): reading ETH/USD directly from Pyth's on-chain oracle inside `runEpoch()`, and routing vault MON/USDC balances across **PuddleSwap** (testnet) / Monad DEX pools according to `aliveIds` weights.

---

## 3. How DarwinVault Works (Plain-English Walkthrough)

### 3.1 Creature DNA = Trading Strategy Parameters
At any moment, exactly **4 creatures** (`POOL_SIZE = 4`) inhabit the island. Each creature's body, stats, and trading behavior are derived directly from three on-chain genes:

| On-Chain Gene | Valid Range | UI Stat & Visual | Financial Meaning in `DarwinVault.sol` |
|---|---|---|---|
| `riskBps` | `500` – `5000` *(5%–50%)* | **Risk** *(Body size · `#e76624` Orange)* | Capital exposure multiplier applied to the price move each round. |
| `momentumBias` | `-100` … `+100` | **Speed** *(Stride/aura · `#338ced` Blue)* | Directional thesis: `+` follows trends (long momentum); `-` fades moves (contrarian). |
| `stopLossBps` | `200` – `2500` *(2%–25%)* | **Armor** *(Shell · `#00a888` Teal)* | Maximum loss cap per epoch (`-stopLossBps`). Tighter armor charges an **insurance fee** every round (`(2500 - stopLossBps) / 40` bps), preventing "free invincibility." |

### 3.2 The 4 Genesis Founders (Seeded at Season Start)
Every season begins with four distinct archetypes holding equal `2,500 bps` (`25%`) vault shares:
1. **`APEX-TREND`** — `riskBps: 3800`, `momentumBias: +85`, `stopLossBps: 1800` *(Aggressive trend follower)*
2. **`IRON-SHIELD`** — `riskBps: 1200`, `momentumBias: +25`, `stopLossBps: 400` *(Conservative low-risk, tight stop-loss)*
3. **`HYPER-LEVER`** — `riskBps: 4800`, `momentumBias: +95`, `stopLossBps: 2400` *(Max-beta momentum glass cannon)*
4. **`CONTRA-PULSE`** — `riskBps: 2400`, `momentumBias: -70`, `stopLossBps: 900` *(Mean-reversion / crash-profiting contrarian)*

### 3.3 One Epoch, Step-by-Step (≈12.1s Island Replay of a ~350ms Monad Tx)
When a user clicks **Real price**, **Crash it (-10%)**, or **Pump it (+12%)**, the transaction finalizes on Monad first, and the Island stage acts out the exact confirmed result across five synchronized phases:

| Phase | Duration | Visual & Web Audio Scene | Exact On-Chain Operation (`runEpoch`) |
|---|---|---|---|
| **1. Weather** | `1.5s` | Storm clouds + thunder (`crash`), bright sun (`rally`), or breeze (`live`) | `priceDeltaBps = ((newPrice - lastPrice) * 10_000) / lastPrice` |
| **2. Race for Food** | `3.2s` | Creatures sprint toward food pellets; winners munch, losers drop food | `_epochPnl(agent, priceDeltaBps)` updates `lastEpochPnlBps` & `cumulativePnlBps` |
| **3. Weakest Leaves** | `2.1s` | Lowest-scoring creature faints and drifts off the island | `AgentEliminated` emitted; `alive = false`, `weight = 0`, `eliminatedEpoch = epoch` |
| **4. Birth or Newcomer** | `3.8s` | Top 2 survivors meet with hearts & hatch an egg **OR** a hot-air balloon drops a `WILD` creature | `_breed(parentA, parentB, seed)` **or** `_newcomer(seed)` every 3rd round (`AgentSpawned`) |
| **5. Settle** | `1.5s` | New pool of 4 resumes wandering; allocation bars update | `_rebalance` normalizes fitness scores so living weights sum to `10,000 bps` |

### 3.4 Three Synchronized Analytical Views
- **🏝️ Island Tab:** Live SVG/DOM island stage, 4 FIFA-style creature DNA cards, one-click market regime buttons, operator gas gauge, wallet deposit/withdraw bar, and round-by-round transaction log with `🎲` Pyth Entropy badges and MonadScan links.
- **🌳 Family Tree Tab:** Horizontal multi-generational timeline across the 4 island slots. Bézier curves trace `parentA` and `parentB` into every child (`EVO-G*`). Hovering any creature highlights its entire ancestral lineage (parents, grandparents, founders) with origin badges (`👑` Founder, `🥚` Bred Child, `🎈` Wild Newcomer, `✕` Eliminated).
- **📈 Did Evolution Work? Tab:** Compares **$1,000 allocated dynamically according to the creatures' on-chain vault weights** vs. **$1,000 passively holding ETH (HODL)** alongside a second chart tracking pool-average **Risk / Speed / Armor** over time — verified live against contract storage via the **Proof** badge.

---

## 4. 90-Second Live Demo Script

Designed around the Blitz presentation rules (*"Fewer slides. More demo. Pre-fill your forms. Stage your demo."*). Unlock **🔒 Admin** in the top-right corner before going on stage to bypass the 30-second public visitor cooldown.

| Timestamp | Live Action | What to Point Out to Judges & Room |
|---|---|---|
| **0:00 – 0:10** | Open `darwin-vault.vercel.app` (already server-rendered with live chain state) | *"Four trading strategies live on Monad as creatures. Their body size, speed, and armor are literal smart-contract storage variables — their DNA."* |
| **0:10 – 0:30** | Click **Crash it (-10%)** *(1 click, zero form typing)* | *"We hit the market with a 10% flash crash. Look at the confirm badge: ~300 ms via `eth_sendRawTransactionSync`. `HYPER-LEVER` gets wiped out, `CONTRA-PULSE` feasts, and the top two survivors breed a Gen N+1 baby."* |
| **0:30 – 0:45** | Click **Pump it (+12%)** | *"Now the market rips +12%. Selection immediately flips against pure bears and rebalances the vault weights toward trend-followers."* |
| **0:45 – 1:00** | Click **Fast-forward 5 rounds** | *"Five real Monad Testnet transactions back-to-back in ~2 seconds. Notice every 3rd round brings a `WILD` newcomer by balloon so the gene pool never stagnates."* |
| **1:00 – 1:15** | Switch to **Family tree** → hover newest `EVO-G*` creature | *"Nothing is ever deleted on-chain. Hovering any creature lights up its exact parents and grandparents back to Season 1 founders."* |
| **1:15 – 1:30** | Switch to **Did evolution work?** → point to **Proof** badge & click any Tx hash | *"Here is $1,000 following the evolving vault vs. ETH HODL, replayed in integer math and verified 1:1 against live contract storage (`Proof` badge). Mutations use Pyth Entropy (`🎲`). Anyone in the room can open the URL right now and run a round."* |

---

## 5. System Architecture & Monad-Native Optimizations

### 5.1 High-Level Component Diagram

```mermaid
flowchart LR
  subgraph Client["Browser (React 19 · Next.js 15)"]
    UI["Island Stage · Family Tree · Evolution Charts"]
    RE["Deterministic Integer Replay Engine<br/>(rounds.ts · evolution.ts)"]
    SFX["Web Audio Synthesizer<br/>(sfx.ts — zero audio assets)"]
    WAGMI["wagmi v3 Wallet<br/>deposit() / withdraw()"]
  end

  subgraph Server["Vercel Serverless API (server-only)"]
    EP["POST /api/epoch<br/>Admin or 30s Chain Cooldown"]
    SE["POST /api/season<br/>Admin + Pyth Fee Calc"]
    ST["GET /api/state<br/>1.5s Cache + In-Flight Dedupe"]
    PR["GET /api/price<br/>Binance → Mirror → Coinbase"]
    TX["tx.server.ts<br/>Local Sign · Flat +25k Gas ·<br/>eth_sendRawTransactionSync"]
  end

  subgraph Monad["Monad Testnet (chainId 10143)"]
    MC["Multicall3<br/>0xcA11…CA11"]
    DV["DarwinVault.sol<br/>0x7d96…E599"]
    PY["Pyth Entropy v2<br/>0x825c…3c07"]
  end

  UI -- "Trigger round" --> EP --> PR
  EP --> TX
  UI -- "Start new season (x-admin-key)" --> SE --> TX
  TX -- "eth_sendRawTransactionSync" --> DV
  DV -- "requestV2{value: fee}()" --> PY
  PY -- "_entropyCallback(seq, provider, seed)" --> DV
  UI -- "Poll / SSR" --> ST -- "12 reads folded into 1 eth_call" --> MC --> DV
  ST -- "Bounded <=100-block getLogs" --> DV
  ST --> RE --> UI
  UI --> SFX
  WAGMI -- "Direct user tx (MON)" --> DV
```

### 5.2 End-to-End Epoch Sequence (`eth_sendRawTransactionSync` + Pyth Seed)

```mermaid
sequenceDiagram
  autonumber
  participant V as Visitor / Judge
  participant API as /api/epoch (tx.server.ts)
  participant RPC as Monad Testnet RPC
  participant C as DarwinVault.sol
  participant P as Pyth Entropy v2

  Note over C,P: Season Initialization: requestSeed{value: fee}() -> requestV2() -> _entropyCallback() stores seasonSeed (~1 block)
  V->>API: POST { mode: "crash" | "rally" | "live" }
  API->>API: Verify x-admin-key OR check 30s cooldown from last on-chain timestamp
  API->>RPC: Parallel prepareTransactionRequest + getBalance(operator)
  API->>API: Add flat +25,000 gas headroom (Monad gas-limit billing) & sign locally
  API->>RPC: eth_sendRawTransactionSync(signedTx) [EIP-7966]
  RPC->>C: Execute runEpoch(newPriceUsd8, triggerType)
  C->>C: 1. Score 4 agents (_epochPnl with armor fee & stop-loss floor)
  C->>C: 2. Eliminate worst agent (AgentEliminated)
  C->>C: 3. Draw keccak256(seasonSeed, nextAgentId, salt) -> Breed top 2 OR spawn WILD newcomer
  C->>C: 4. Rebalance weights to exactly 10,000 bps & push EpochRecord
  RPC-->>API: Full TransactionReceipt in the SAME HTTP call (~200-700 ms)
  API-->>V: { txHash, latencyMs, blockNumber, eliminatedId, spawnedId, priceDeltaBps }
  V->>V: Recompute round math & play 5-phase Island animation + synthesized audio
```

### 5.3 Repository Structure

```text
darwin-vault/
├── contracts/                        # Hardhat · Solidity 0.8.28 (viaIR: true, evmVersion: "cancun", runs: 200)
│   ├── src/
│   │   ├── DarwinVault.sol           # Complete protocol: DNA, PnL, selection, crossover, mutation,
│   │   │                             # newcomers, seasons, Pyth Entropy v2 callback, MON vault (504 lines)
│   │   └── mocks/
│   │       └── MockEntropy.sol       # Deterministic Pyth Entropy v2 test double for unit tests
│   ├── test/
│   │   └── DarwinVault.test.ts       # 13 comprehensive Mocha/Chai tests covering math, edge cases & Pyth
│   ├── scripts/
│   │   └── deploy.ts                 # Fetches live ETH spot, deploys contract, funds & awaits Pyth seed reveal
│   ├── deployments/
│   │   ├── monadTestnet.json         # Live v3 deployment metadata (address, tx, block, Pyth seed tx)
│   │   ├── monadTestnet.v2.json      # Retired v2 deployment artifact (seasons + diversity upgrade)
│   │   └── monadTestnet.v1.json      # Retired v1 deployment artifact (initial Blitz prototype)
│   └── hardhat.config.ts             # Monad Testnet network & compiler configuration
│
├── web/                              # Next.js 15.5 (App Router) · React 19 · TypeScript 5 · Tailwind v4
│   └── src/
│       ├── app/
│       │   ├── page.tsx              # Async Server Component: SSRs live Monad state on first paint
│       │   └── api/
│       │       ├── epoch/route.ts    # POST {mode} -> validates cooldown/admin, resolves price, runs epoch
│       │       ├── season/route.ts   # POST (admin) -> reads Pyth fee & executes startNewSeason{value: fee}()
│       │       ├── state/route.ts    # GET -> full chain snapshot, resolved tx hashes, operator gas metrics
│       │       ├── price/route.ts    # GET -> multi-source ETH/USD spot feed (Binance -> Mirror -> Coinbase)
│       │       └── admin/route.ts    # POST -> constant-time admin secret check (zero gas spent)
│       ├── lib/
│       │   ├── chain.server.ts       # viem publicClient with canonical Monad Multicall3 auto-batching
│       │   ├── tx.server.ts          # Idempotent local signing, Monad gas-limit headroom, sync RPC + fallback
│       │   ├── state.server.ts       # 1.5s TTL cache, in-flight dedupe, <=100-block windowed getLogs cache
│       │   ├── admin.server.ts       # SHA-256 timingSafeEqual auth + on-chain block.timestamp cooldown
│       │   ├── rounds.ts             # Exact integer mirror of _epochPnl & single-round event reconstruction
│       │   ├── evolution.ts          # Full-season forward state replay, $1,000 Vault vs HODL & matchesChain proof
│       │   ├── sfx.ts                # Web Audio API procedural sound engine (thunder, munch, hatch, balloon…)
│       │   ├── abi.ts                # Typed DarwinVault & IEntropyV2 ABIs
│       │   └── config.ts             # Chain config (10143), Multicall3 address, default live v3 contract
│       └── components/
│           ├── Terminal.tsx          # Single-screen command deck, FIFA DNA cards, controls, history, gas pill
│           ├── Island.tsx            # 5-phase SVG/DOM floating island animation driven by a single clock
│           ├── FamilyTree.tsx        # Slot-based lifespan bars, Bézier parent curves & ancestor highlighting
│           ├── Evolution.tsx         # Dual crosshair SVG charts ($1k Vault vs ETH & DNA drift) + Proof badge
│           └── WalletBar.tsx         # wagmi MetaMask/injected wallet connect, 0.05 MON deposit & withdraw
│
└── .env.example                      # Documented environment template
```

---

## 6. Smart Contract Deep Dive (`DarwinVault.sol`)

[`contracts/src/DarwinVault.sol`](contracts/src/DarwinVault.sol) is a self-contained **504-line** Solidity contract with zero external library bloat — its only external interface is Pyth's 2-function `IEntropyV2`.

### 6.1 Core Storage Structures
```solidity
struct Agent {
    uint256 id;
    string name;
    uint256 generation;
    uint256 parentA;          // 0 for founders (origin=0) and wild newcomers (origin=2)
    uint256 parentB;
    uint16 riskBps;           // [500 .. 5000]  -> 5% to 50% exposure
    int16 momentumBias;       // [-100 .. +100] -> + trend-follower, - contrarian
    uint16 stopLossBps;       // [200 .. 2500]  -> max loss cap per round (2% to 25%)
    uint256 weight;           // Vault share in basis points; living 4 always sum to 10,000
    int256 cumulativePnlBps;
    int256 lastEpochPnlBps;
    bool alive;
    uint256 bornEpoch;
    uint256 eliminatedEpoch;  // Set on elimination OR season retirement
    uint8 origin;             // 0 = Founder, 1 = Bred Child, 2 = Wild Newcomer
    uint256 season;
}

struct EpochRecord {
    uint256 epochId;
    int256 priceUsd8;         // ETH/USD scaled by 1e8
    int256 priceDeltaBps;     // Relative move in basis points
    uint256 eliminatedAgentId;
    uint256 spawnedAgentId;
    uint256 timestamp;
    uint256 blockNumber;      // Stored so indexers/UI can fetch the tx hash via a 1-block getLogs!
    string triggerType;       // "live" | "crash" | "rally"
    uint256 season;
    bool newcomer;
    uint8 randomSource;       // 0 = Block fallback, 1 = Pyth Entropy v2 season seed
}
```
> **Permanent Append-Only Lineage:** Dead agents and past seasons are never deleted from `agents[]` or `epochs[]`. Storing `blockNumber` directly inside `EpochRecord` lets the backend resolve transaction hashes via targeted `getLogs` calls without scanning the blockchain or requiring an external indexer.

### 6.2 Exact PnL & Insurance Cost Math (`_epochPnl`)
Given a relative price move `priceDeltaBps = trunc(((newPrice - lastPrice) * 10_000) / lastPrice)`, each living creature is scored with exact truncating integer arithmetic:

```text
aligned  = trunc((priceDeltaBps × momentumBias) / 100)
armorFee = trunc((2500 − stopLossBps) / 40)              // tight stop-loss = insurance premium
rawPnl   = trunc((aligned × riskBps) / 1000) − armorFee
pnl      = max(rawPnl, −stopLossBps)                     // stop-loss floor caps downside
```

**Why the Armor Fee (`ARMOR_FEE_DIV = 40`) matters:** In **v1**, tight stop-losses were free, making `stopLossBps = 200` a strictly dominant gene in crashes with zero downside in calm markets. Charging `(2500 - stopLossBps) / 40` bps per round (up to `57 bps` for max armor vs. `2 bps` for minimal armor) creates a realistic **option-premium trade-off**: heavily armored creatures survive crashes, but bleed slowly in calm sideways markets!

#### Worked On-Chain Example (Founders in a `-10%` Flash Crash, `priceDeltaBps = -1000`)
| Slot | Founder | DNA `(Risk, Mom, Stop)` | `aligned` | Raw Exposure | Armor Fee | Final `pnl` | Epoch Outcome |
|---|---|---|---|---|---|---|---|
| `0` | `APEX-TREND` | `(3800, +85, 1800)` | `-850` | `-3230` | `-17` | **`-1800 bps`** *(capped by stop)* | Survives |
| `1` | `IRON-SHIELD` | `(1200, +25, 400)` | `-250` | `-300` | `-52` | **`-352 bps`** | 🏆 **Parent B (#2)** |
| `2` | `HYPER-LEVER` | `(4800, +95, 2400)` | `-950` | `-4560` | `-2` | **`-2400 bps`** *(capped by stop)* | ✕ **Eliminated** |
| `3` | `CONTRA-PULSE` | `(2400, -70, 900)` | `+700` | `+1680` | `-40` | **`+1640 bps`** | 🏆 **Parent A (#1)** |

### 6.3 Selection, Uniform Bit-Lane Crossover, Mutation & Newcomers
1. **Worst-Agent Elimination (`_worse`):** Lowest `lastEpochPnlBps` is eliminated; exact ties break against lower `cumulativePnlBps`.
2. **Anti-Inbreeding Newcomer Rule (`NEWCOMER_EVERY = 3`):** Whenever `(epoch - seasonStartEpoch) % 3 == 0`, instead of breeding, `_newcomer(seed)` spawns `WILD-{id}` with uniformly random genes across `[RISK_MIN..RISK_MAX]`, `[MOM_MIN..MOM_MAX]`, and `[SL_MIN..SL_MAX]` and neutral base fitness `4000`.
3. **Top-Two Breeding (`_breed`):** On all other rounds, `_topTwo` selects the two best survivors (`pA`, `pB`):
   - **Uniform Crossover (Seed Bits `96..98`):** Each of the 3 genes is copied intact from either `pA` or `pB` (`(seed >> (96 + lane)) & 1`). Unlike v1's arithmetic averaging — which collapsed all creatures toward median values — discrete inheritance preserves extreme archetypes.
   - **Independent 16-Bit Mutation Lanes (Seed Bits `0..47`):** Each gene adds a uniform integer offset in `[-amp, +amp]` extracted from its own 16-bit slice `(seed >> (lane * 16)) & 0xFFFF`, then clamps to valid bounds:
     - `riskBps`: `±700 bps`, clamped to `[500, 5000]`
     - `momentumBias`: `±35`, clamped to `[-100, +100]`
     - `stopLossBps`: `±450 bps`, clamped to `[200, 2500]`
   - **Generation & Naming:** `gen = max(pA.generation, pB.generation) + 1`, named `EVO-G{gen}-{id}`, starting with `childFitness = (_fitness(pA) + _fitness(pB)) / 2`.

### 6.4 Exact `10,000 bps` Fitness Rebalancing (`_rebalance`)
Each survivor's fitness score is `max(250, 4000 + cumulativePnlBps + lastEpochPnlBps)`. Slots `0..2` receive `(scores[i] * 10_000) / total`, and slot `3` receives `10_000 - assigned` so the 4 active vault weights **always sum to `10,000 bps` (`100.00%`) without rounding dust**.

### 6.5 Pyth Entropy v2 Integration & Security Guards
- **`requestSeed()`:** Reads `entropy.getFeeV2()`, forwards exact fee to `entropy.requestV2{value: fee}()`, refunds any excess MON to `msg.sender`, and records `seedSequence`.
- **`_entropyCallback(sequenceNumber, provider, randomNumber)`:** Strictly checks `msg.sender == address(entropy)` (`NotEntropy`) and ignores stale callbacks (`if (sequenceNumber != seedSequence) return;`) so an old season's late reveal can never overwrite a new season's seed.
- **Per-Spawn Sub-Seed Derivation (`_draw`):** Computes `keccak256(abi.encodePacked(seasonSeed, nextAgentId, salt))` (`RANDOM_PYTH = 1`). Because `nextAgentId` increments monotonically on every spawn, every child and newcomer derives an independent 256-bit random word from a single Pyth fee per season. Before reveal (~1 block), `_draw` gracefully falls back to `block.timestamp` + `block.prevrandao` (`RANDOM_BLOCK = 0`) and records `randomSource` transparently on-chain.
- **Vault Custody Safety:** `deposit()` and `withdraw(uint256)` follow strict **Checks-Effects-Interactions (CEI)** with a custom `nonReentrant` lock and typed custom errors (`ZeroAmount`, `InsufficientBalance`, `TransferFailed`, `Reentrancy`).

---

## 7. Frontend, Deterministic Replay Engine & Custom UI/Audio

### 7.1 Bit-Exact Client-Side Chain Replay & The `Proof` Badge
`DarwinVault.sol` only stores *current* vault weights on `Agent.weight` to keep on-chain storage lean. To render historical vault performance without an off-chain database, [`web/src/lib/evolution.ts`](web/src/lib/evolution.ts) and [`web/src/lib/rounds.ts`](web/src/lib/rounds.ts) re-execute the entire season forward from the 4 founders in TypeScript using `Math.trunc` to mirror Solidity's signed integer division toward zero:
1. Reconstructs every creature's round-by-round PnL, survival window (`born` → `died`), slot occupancy, and post-round vault share.
2. Simulates a `$1,000` portfolio rebalanced every round to the creatures' weights vs. `$1,000` in passive ETH (`HODL`).
3. **Live Cryptographic/State Verification (`matchesChain`):** After replaying `N` epochs, `replaySeason()` checks every living slot against live RPC storage:
   ```ts
   a.id === pool[i] && a.weight === weights[i] && a.cumulativePnlBps === cum.get(id)
   ```
   Even a **1 bps** discrepancy flips `matchesChain` to `false`. Across 72 rounds over 4 seasons in v2 and all live rounds in v3, `matchesChain` evaluates to **`true` (100% exact match)**.

### 7.2 Custom Visual Design & Procedural Web Audio (No Vibe-Coded Blob)
- **Single-Clock 5-Phase Island Stage ([`Island.tsx`](web/src/components/Island.tsx)):** Pure SVG/DOM vector creatures rendered at native display refresh rate — Risk scales body size, Speed drives movement cadence, Armor renders protective shells, and PnL determines food pellets eaten or dropped.
- **Zero-Asset Web Audio Synthesizer ([`sfx.ts`](web/src/lib/sfx.ts)):** Thunderclaps, warm sun chords, breezes, munching, fainting slides, breeding chimes, egg hatching, and hot-air balloon whooshes are synthesized procedurally via oscillators and noise buffers on the browser `AudioContext` timeline, with persistent mute state in `localStorage`.
- **Accessible Palette & Single-Screen Ergonomics:** Risk (`#e76624`), Speed (`#338ced`), and Armor (`#00a888`) were validated for color-vision deficiency (CVD) contrast against the dark slate surface, fitting cleanly onto a `1440×900` laptop screen without vertical scroll clutter.

### 7.3 Production Hardening for Live Hackathon Traffic
- **Monad Gas-Limit Billing Optimization ([`tx.server.ts`](web/src/lib/tx.server.ts)):** Because Monad bills transactions on **`gasLimit`** rather than `gasUsed`, standard percentage gas buffers waste MON. `sendOperatorTx()` adds a tight flat `+25,000` gas headroom (`GAS_HEADROOM = 25_000n`), pre-checks operator balance before broadcast (turning opaque `-32000` node rejections into actionable faucet prompts), and retries `429` / transient network blips idempotently using the **exact same signed raw transaction**.
- **Live Operator Gas Gauge:** Header pill (`Gas X.XX MON · ~N rounds`) measures real Monad cost (`tx.gas * receipt.effectiveGasPrice`, ~`0.05 MON`/round) and warns at `<15` (amber) and `<5` (red) rounds remaining.
- **Serverless-Safe Cooldown & Constant-Time Admin Auth ([`admin.server.ts`](web/src/lib/admin.server.ts)):** Public visitors can trigger 1 round every `30s`, computed from the **on-chain `EpochRecord.timestamp`** so stateless Vercel serverless instances share a single source of truth. Admin unlock compares SHA-256 digests with Node's `crypto.timingSafeEqual` (zero timing or password-length leakage).
- **Multicall3 + Deduplicated Caching ([`chain.server.ts`](web/src/lib/chain.server.ts), [`state.server.ts`](web/src/lib/state.server.ts)):** 12 contract reads fold into **1 `eth_call`** via Monad Testnet's canonical `Multicall3` (`0xcA11bde05977b3631167028862bE2a173976CA11`), backed by a `1.5s` shared cache and in-flight promise deduplication so 50 audience members watching simultaneously generate only 1 RPC request batch.

---

## 8. Why On-Chain Necessity & Why Monad

### Why Does This *Need* a Blockchain?
1. **Credible Neutrality of Selection:** An off-chain server running a genetic algorithm can silently tweak weights, reset bad runs, or cherry-pick survivors. In `DarwinVault.sol`, scoring, elimination, breeding, and weight calculation are deterministic state transitions — not even `owner` can edit an agent's DNA, resurrect a favorite strategy, or manually override weights.
2. **Unbiasable Genetic Drift:** With **Pyth Entropy v2**, neither the operator nor validators can grind mutation bits to force a predetermined child strategy.
3. **Auditable Lineage as a Public Good:** Every ancestor, gene mutation, market shock, and weight shift is permanently stored on-chain and independently verifiable in the browser (`matchesChain`).
4. **Atomic Coupling with Custody:** Vault deposits (`userDeposits`, `totalVaultMon`) live inside the exact same contract state machine whose weights evolution updates.

### Why Monad Specifically?
Genetic algorithms require **rapid, repeated generations** over rich state. On legacy EVM L1s, running stateful sorting, bit-lane crossover, storage array appends, and 4-way rebalancing every round is sluggish and expensive:

| Dimension | Monad Testnet (Measured Live) | Typical 12s EVM L1 | Impact on DarwinVault |
|---|---|---|---|
| **End-to-End Confirm (`eth_sendRawTransactionSync`)** | **~200–700 ms** *(1 HTTP round-trip)* | `12,000+ ms` block time, minutes to finality | Users click *Crash it* and immediately watch the confirmed on-chain outcome — no pending spinner! |
| **5-Generation Fast-Forward** | **~2–3 seconds** *(5 sequential real txs)* | `> 60 seconds` | Judges can watch multi-generational adaptation + 3rd-round newcomer arrival live on stage in 90s. |
| **Consensus & Execution** | **MonadBFT** (0.3s blocks / 0.6s finality) + **MonadDB** + **JIT EVM** | Sequential execution & slow state I/O | Full `Agent[]` + `EpochRecord[]` history remains cheap to write and fast to batch-read via `Multicall3`. |
| **Cost per Generation** | **~0.05 testnet MON** | Prohibitive L1 gas fees | Makes per-epoch on-chain evolution economically practical. |

---

## 9. Iterative Engineering at the Blitz: v1 → v2 → v3

Monad Blitz celebrates rapid experimentation, failure, and learning on live rails. Rather than coding offline all day and deploying once at the deadline, we deployed **three successive contracts** on Monad Testnet today — each driven by empirical behavior observed on-chain:

| Version | Monad Testnet Address & Deploy Block | On-Chain Activity | What Happened & What We Engineered Next |
|---|---|---|---|
| **v1** *(Retired)* | [`0xECCB06D4f6A17976E270cB202A87D00EbB7d0445`](https://testnet.monadscan.com/address/0xECCB06D4f6A17976E270cB202A87D00EbB7d0445)<br/>Block `85,491,458` · `09:53 UTC` | **94 rounds** · 98 creatures · Max Gen 32 | **Discovery:** After ~30 rounds, all 4 creatures converged into near-identical clones! Why? (1) Arithmetic gene averaging (`(pA + pB) / 2`) destroys variance, and (2) tight `stopLossBps` had zero cost, making max armor strictly dominant. |
| **v2** *(Retired)* | [`0xD13E5f2bDc19a5A1b21910E2f756C539156F6b14`](https://testnet.monadscan.com/address/0xD13E5f2bDc19a5A1b21910E2f756C539156F6b14)<br/>Block `85,514,535` · `11:49 UTC` | **72 rounds** · 88 creatures · 4 seasons | **Fixes:** Replaced averaging with **uniform bit-lane crossover**, added the **armor insurance fee** (`(2500 - stopLoss) / 40`), injected a **wild newcomer every 3rd round**, and added **Seasons**. Genetic diversity held across 4 full seasons! **Remaining gap:** Mutations still used `block.prevrandao`. |
| **v3** *(Live Production)* | [`0x7d96BcD574eEE1B429D326d65095E8B21DDbE599`](https://testnet.monadscan.com/address/0x7d96BcD574eEE1B429D326d65095E8B21DDbE599)<br/>Block `85,520,893` · `12:21 UTC` | **21+ rounds** · 25+ creatures · Gen 8+ *(live)* | **Upgrade:** Integrated **Pyth Entropy v2** (`requestV2` + `_entropyCallback`) for verifiable season seeds with explicit per-round `randomSource` tracking, verified source on MonadScan, added **Family Tree** + **Did Evolution Work?** proof charts, Web Audio SFX, and 30s public cooldown + `ADMIN_SECRET` protection. |

Across all three Blitz deployments today: **187+ on-chain evolutionary epochs** and **211+ autonomous creatures** spawned on Monad Testnet.

---

## 10. Verification, Automated Tests & On-Chain Evidence

### 10.1 Automated Contract Test Suite (`13/13 Passing`)
Run `cd contracts && npm test` ([`contracts/test/DarwinVault.test.ts`](contracts/test/DarwinVault.test.ts)):
1. Seeds 4 Genesis (`Gen 1`) founders with equal `2,500 bps` weights (`10,000 bps` total).
2. `-10%` Flash Crash: verifies exact integer PnL for all 4 founders, `HYPER-LEVER` elimination, and `CONTRA-PULSE × IRON-SHIELD` offspring generation & events.
3. `+12%` Bull Rally: verifies contrarian elimination under sustained upward momentum.
4. Multi-epoch invariant check: 4 alive agents, DNA strictly clamped within `[min, max]`, and weights summing to **exact `10,000 bps`** across many epochs.
5. Every 3rd round (`NEWCOMER_EVERY = 3`) spawns a `WILD-*` newcomer (`origin = 2`) instead of a bred child.
6. Armor fee economics: verifies tight stop-loss costs insurance bps during flat/calm price rounds.
7. `startNewSeason()` retires active pool, increments `season`, re-seeds founders, preserves history, and resets the newcomer modulo cycle.
8. Access control & input validation: rejects non-owner `runEpoch` (`NotOwner`) and non-positive prices (`InvalidPrice`).
9. Vault accounting & security: tests `deposit()`, `withdraw()`, `ZeroAmount`, `InsufficientBalance`, and event emissions.
10. Fallback randomness: records `RANDOM_BLOCK` (`0`) when Pyth seed is not yet revealed.
11. Pyth Entropy v2 lifecycle: pays `getFeeV2()`, refunds excess MON, rejects unauthorized `_entropyCallback` callers (`NotEntropy`), and switches spawns to `RANDOM_PYTH` (`1`).
12. Seed determinism: identical Pyth `seasonSeed` produces identical child DNA regardless of block timestamp/prevrandao.
13. Cross-season callback safety: `startNewSeason` requests a fresh seed and safely ignores late callbacks carrying a stale `sequenceNumber` from the prior season.

### 10.2 Live On-Chain Transaction Samples (Monad Testnet)
- **Verified v3 Contract Code:** [`0x7d96BcD574eEE1B429D326d65095E8B21DDbE599#code`](https://testnet.monadscan.com/address/0x7d96BcD574eEE1B429D326d65095E8B21DDbE599#code)
- **v3 Contract Deployment Tx:** [`0xadd29cef…7ecd60e`](https://testnet.monadscan.com/tx/0xadd29cefee4d080ef5c2f7cfee6e010e857436b531d6ec4cc41224adb7ecd60e)
- **Pyth Entropy v2 Seed Request (#4715):** [`0x57553598…83657dd6`](https://testnet.monadscan.com/tx/0x57553598199703baf843c5fca23fafb2d69112f1efd50e8e11bf4c0983657dd6) *(revealed in the very next block; `seasonSeed()` live on-chain)*
- **Sample Pyth-Seeded (`randomSource = 1`) Epoch Txs:**
  - Crash Round (`#19`): [`0xa461e1c8…87dc030`](https://testnet.monadscan.com/tx/0xa461e1c86809d9d69f59487b376bdca2ba94f9d3770a97cb1994ae8d187dc030)
  - Rally Round (`#20`): [`0x13aff912…ce86a87`](https://testnet.monadscan.com/tx/0x13aff9129917046ef68888eadcc27251a92d1a7bcd3d7f4d88b7887ddce86a87)
  - Live Spot Round (`#21`): [`0x4569ac5c…883bbd`](https://testnet.monadscan.com/tx/0x4569ac5cc6b83d5ebaacc4ffa4f2b2f206edf0ea9d9838609b308d035c883bbd)

---

## 11. Local Setup, Testing & Deployment Guide

### 11.1 Prerequisites
- **Node.js `20+`** and `npm`
- **Burner Wallet** funded with Monad Testnet `MON` (via [faucet.monad.xyz](https://faucet.monad.xyz) or `POST https://agents.devnads.com/v1/faucet`).
  - *Note:* Only needed if deploying your own contract or signing new epochs (`~0.05 MON`/epoch, `~0.1–0.2 MON`/Pyth season seed). Viewing the live v3 deployment requires **zero keys and zero MON**.

### 11.2 Quickstart (Read-Only Against Live Monad Testnet v3 in 30 Seconds)
Because [`web/src/lib/config.ts`](web/src/lib/config.ts) defaults to the live v3 contract (`0x7d96BcD574eEE1B429D326d65095E8B21DDbE599`) and Monad Testnet RPC, you can launch the UI immediately without any `.env` file:
```bash
git clone https://github.com/berkc766-ux/darwin-vault.git
cd darwin-vault/web
npm install
npm run dev
# Open http://localhost:3000
```

### 11.3 Full Stack Setup (Run Contract Tests, Deploy Your Own Vault & Sign Epochs)
```bash
git clone https://github.com/berkc766-ux/darwin-vault.git
cd darwin-vault

# 1. Configure environment variables
cp .env.example .env
# Edit .env: set OPERATOR_PRIVATE_KEY (funded Monad Testnet burner wallet!) and ADMIN_SECRET
cp .env web/.env.local

# 2. Compile, test, and deploy smart contract to Monad Testnet
cd contracts
npm install
npx hardhat compile
npm test                  # Runs all 13 unit tests (MockEntropy + DarwinVault)
npm run deploy            # Fetches live ETH/USD, deploys DarwinVault, requests Season 1 Pyth seed,
                          # waits for callback reveal, and writes deployments/monadTestnet.json

# 3. Copy the newly printed contract address into web/.env.local as NEXT_PUBLIC_CONTRACT_ADDRESS
cd ../web
npm install
npm run build             # Verify clean production TypeScript + Next.js build
npm run dev               # Start at http://localhost:3000
```

### 11.4 Environment Variables Reference
| Variable | Scope | Default | Description |
|---|---|---|---|
| `NEXT_PUBLIC_MONAD_RPC_URL` | `contracts`, `web` | `https://testnet-rpc.monad.xyz` | Monad Testnet JSON-RPC endpoint |
| `NEXT_PUBLIC_MONAD_CHAIN_ID` | `contracts`, `web` | `10143` | Monad Testnet chain ID |
| `NEXT_PUBLIC_MONAD_EXPLORER_URL` | `web` | `https://testnet.monadscan.com` | Block explorer base URL for tx/address links |
| `NEXT_PUBLIC_CONTRACT_ADDRESS` | `web` | `0x7d96BcD574eEE1B429D326d65095E8B21DDbE599` | Target `DarwinVault` contract (defaults to live v3) |
| `PYTH_ENTROPY_ADDRESS` | `contracts` | `0x825c0390f379C631f3Cf11A82a37D20BddF93c07` | Official Pyth Entropy v2 contract on Monad Testnet |
| `OPERATOR_PRIVATE_KEY` | **Server / Deploy only** | *(Required to write txs)* | Signs `runEpoch` & `startNewSeason`. **Never exposed to browser.** |
| `ADMIN_SECRET` | **Server only** | *(Optional)* | Password for `🔒 Admin` mode (bypasses 30s visitor cooldown, unlocks Fast-forward & New Season). |

### 11.5 Deploying to Vercel
1. Import `berkc766-ux/darwin-vault` in Vercel and set **Root Directory** to `web`.
2. Add `OPERATOR_PRIVATE_KEY` and `ADMIN_SECRET` as encrypted Server Environment Variables (public variables automatically target the live v3 contract).
3. Click **Deploy**.

---

## 12. Honest Scope: What Is Real, What Is Simulated & Known Limits

In accordance with Monad Blitz's **Honest Pitch** gate and **Presentation** criterion (*"upfront about what's unfinished"*):

### 100% Real & Live Today (Nothing Mocked)
- **Smart Contract Execution:** Every epoch, elimination, crossover, mutation, wild newcomer, season reset, and weight rebalance executes on Monad Testnet (`0x7d96…E599`). Every round in the UI links to its real transaction on MonadScan.
- **Pyth Entropy v2 Randomness:** Real on-chain fee payment, `requestV2()` transaction, and asynchronous provider `_entropyCallback` reveal on Monad Testnet.
- **Synchronous Monad RPC:** Real `eth_sendRawTransactionSync` (EIP-7966) confirmation latencies measured live (~200–700 ms).
- **Live Spot Price Feed:** "Real price" rounds pull live ETH/USD spot from Binance (with automatic fallback to Binance data mirror and Coinbase).
- **MON Vault Custody:** Users connect a real Web3 wallet (`wagmi` / MetaMask) to `deposit()` and `withdraw()` real Monad Testnet `MON` (tested on-chain).
- **Zero-Database Verified Replays:** Island scenes, Family Tree curves, and `$1,000 Vault vs. HODL` charts are computed deterministically from raw contract state and checked live (`matchesChain === true`).

### Simulated by Design in This Blitz Prototype
- **Strategy PnL Is Deterministic Accounting, Not Live DEX Swaps Yet:** `_epochPnl` computes each creature's return mathematically from its on-chain DNA against the ETH price move. Deposited MON sits safely in `DarwinVault.sol` custody and is not yet swapped on a DEX.
- **Stress Scenario Buttons (`Crash it` / `Pump it`):** Apply a `-10%` or `+12%` shock to `lastPriceUsd8` so judges and visitors can observe regime shifts during a 90-second demo without waiting hours for macro volatility. Every such round is permanently labeled `triggerType = "crash"` or `"rally"` on-chain and in the UI.

### Known Trust Assumptions & Empirical Findings
- **Operator-Pushed Price:** Today `runEpoch` is `onlyOwner` and receives `newPriceUsd8` from the server to prevent public price-spoofing griefing. Reading a signed **Pyth Price Feed** directly inside `runEpoch` removes this operator trust assumption ([§13](#13-post-blitz-roadmap)).
- **One Pyth Seed Per Season (Cost Optimization):** Requesting Pyth Entropy once per season (~`0.15 MON`) instead of every round saves ~3× per-round gas. Once `seasonSeed` is revealed on-chain, future mutations in that season are deterministic (still **unchoosable** by anyone, though inspectable in advance). Moving to per-epoch Entropy hides future draws completely.
- **Evolution Does Not Magically Beat HODL in Every Regime:** During v2 Season 4, rapid alternating `-10%` / `+12%` stress clicks caused the vault to finish at **`-40.4%` vs. `-17.1%` for ETH HODL**, because adversarial whipsaws punish trend-followers right after breeding them. We intentionally surface both wins and losses transparently in the **Did evolution work?** tab.
- **Unaudited Hackathon Code:** Built in a single day for Monad Testnet; do not deploy with mainnet funds without a security audit.

---

## 13. Post-Blitz Roadmap

1. **Trustless On-Chain Oracle (`Pyth Price Feeds`):** Pass Pyth price update data directly into `runEpoch(bytes[] priceUpdateData)` so `DarwinVault.sol` verifies ETH/USD on-chain without trusting the operator server.
2. **Real Capital Routing via PuddleSwap / Monad DEXs:** Route vault MON / test-USDC balances across spot/perp pools according to the 4 living creatures' basis-point weights so fitness reflects realized swap PnL.
3. **Permissionless Keeper Rounds:** Once prices come from on-chain Pyth feeds, remove `onlyOwner` from `runEpoch` after a minimum epoch interval and reward callers with a micro-keeper rebate.
4. **Richer Multi-Gene DNA & Multi-Asset Islands:** Expand creature genomes with volatility filters, mean-reversion lookbacks, and funding-rate sensitivity across dedicated BTC, SOL, and MON islands.
5. **Spectator Survival Markets:** Let spectators stake micro-positions on which creature lineage survives the next 10 generations, leveraging Monad's high throughput.

---

## 14. Prior Work Disclosure & Ecosystem Credits

- **Prior Work Disclosure:** **None.** Every line of code in `contracts/` and `web/`, the genetic algorithm mechanics, the SVG creature renderer, the Web Audio synthesizer, and this documentation were created from scratch today during **Monad Blitz Antalya v4**. Standard open-source packages (`hardhat`, `next`, `react`, `viem`, `wagmi`, `tailwindcss`, `lucide-react`) were used as dependencies; no boilerplate starter kits or pre-existing repositories were used.
- **Vibe-Coding & AI Disclosure:** Built iteratively using AI coding assistants in the official Monad Blitz vibe-coding spirit, guided by real on-chain experiments across v1, v2, and v3.
- **Monad Ecosystem & Infrastructure Credits:**
  - **Monad Testnet** (`eth_sendRawTransactionSync`, `Multicall3`, 0.3s blocks / 0.6s finality)
  - **Monad Devnads / Agents API** (`agents.devnads.com` — `/v1/faucet` & `/v1/verify` parallel MonadScan/MonadVision verification)
  - **Pyth Network** (Pyth Entropy v2 on Monad Testnet)
  - **Binance & Coinbase** (Public ETH/USD spot APIs)
  - **Vercel** (Serverless Next.js deployment)

---

<p align="center">
  <em><strong>DarwinVault</strong> — Strategies shouldn't be trusted forever. On Monad, they earn their survival every block.</em>
</p>
