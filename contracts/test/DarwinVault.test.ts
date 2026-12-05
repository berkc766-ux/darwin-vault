import { expect } from "chai";
import { ethers } from "hardhat";

const P0 = 3_000n * 10n ** 8n; // $3000.00000000

async function deploy() {
  const [owner, alice, mallory] = await ethers.getSigners();
  const vault = await ethers.deployContract("DarwinVault", [P0, ethers.ZeroAddress]);
  return { vault, owner, alice, mallory };
}

async function deployWithEntropy() {
  const [owner, alice, mallory] = await ethers.getSigners();
  const entropy = await ethers.deployContract("MockEntropy");
  const vault = await ethers.deployContract("DarwinVault", [P0, await entropy.getAddress()]);
  return { vault, entropy, owner, alice, mallory };
}
const FEE = ethers.parseEther("0.01");
const SEED = ethers.keccak256(ethers.toUtf8Bytes("pyth says hi"));

const alive = (agents: any[]) => agents.filter((a) => a.alive);
const sumWeights = (agents: any[]) => alive(agents).reduce((s, a) => s + a.weight, 0n);

describe("DarwinVault", () => {
  it("seeds 4 Gen-1 agents with equal weight", async () => {
    const { vault } = await deploy();
    const agents = await vault.getAllAgents();
    expect(agents.map((a: any) => a.name)).to.deep.equal(["APEX-TREND", "IRON-SHIELD", "HYPER-LEVER", "CONTRA-PULSE"]);
    expect(agents.every((a: any) => a.weight === 2500n && a.generation === 1n && a.alive)).to.equal(true);
    const s = await vault.getSummary();
    expect(s.epoch).to.equal(0n);
    expect(s.maxGen).to.equal(1n);
    expect(s.lastPrice).to.equal(P0);
    expect(s.aliveCount).to.equal(4n);
    expect(s.deadCount).to.equal(0n);
  });

  it("flash crash -10%: eliminates HYPER-LEVER, breeds CONTRA-PULSE x IRON-SHIELD", async () => {
    const { vault } = await deploy();
    const crash = (P0 * 90n) / 100n;
    await expect(vault.runEpoch(crash, "crash"))
      .to.emit(vault, "AgentEliminated")
      .withArgs(3n, 1n, -2400n) // HYPER-LEVER clamped at its stop-loss
      .and.to.emit(vault, "AgentSpawned")
      .and.to.emit(vault, "EpochCompleted");

    const agents = await vault.getAllAgents();
    // PnL (incl. armor fee = (2500 - stopLoss) / 40):
    // APEX clamped -1800, IRON -300-52, HYPER clamped -2400, CONTRA +1680-40
    expect(agents.slice(0, 4).map((a: any) => a.lastEpochPnlBps)).to.deep.equal([-1800n, -352n, -2400n, 1640n]);

    const hyper = agents[2];
    expect(hyper.alive).to.equal(false);
    expect(hyper.eliminatedEpoch).to.equal(1n);
    expect(hyper.weight).to.equal(0n);

    const child = agents[4];
    expect(child.id).to.equal(5n);
    expect(child.name).to.equal("EVO-G2-5");
    expect(child.generation).to.equal(2n);
    expect([child.parentA, child.parentB]).to.deep.equal([4n, 2n]); // best, second best
    expect(child.bornEpoch).to.equal(1n);
    expect(child.origin).to.equal(1n);
    expect(child.season).to.equal(1n);
    // uniform crossover (each gene copied from one parent) ± bounded mutation
    const near = (v: bigint, opts: number[], amp: number) => opts.some((o) => Math.abs(Number(v) - o) <= amp);
    expect(near(child.riskBps, [2400, 1200], 700) || [500, 5000].includes(Number(child.riskBps))).to.equal(true);
    expect(near(child.momentumBias, [-70, 25], 35)).to.equal(true);
    expect(near(child.stopLossBps, [900, 400], 450) || child.stopLossBps === 200n).to.equal(true);

    expect(alive(agents).length).to.equal(4);
    expect(sumWeights(agents)).to.equal(10_000n);
    // capital rotates toward the winner and away from the bleeding trend-follower
    expect(agents[3].weight).to.be.greaterThan(2500n);
    expect(agents[0].weight).to.be.lessThan(2500n);

    const epochs = await vault.getEpochs();
    expect(epochs.length).to.equal(1);
    expect(epochs[0].priceDeltaBps).to.equal(-1000n);
    expect(epochs[0].eliminatedAgentId).to.equal(3n);
    expect(epochs[0].spawnedAgentId).to.equal(5n);
    expect(epochs[0].triggerType).to.equal("crash");
    expect(epochs[0].blockNumber).to.be.greaterThan(0n);
    expect(epochs[0].season).to.equal(1n);
    expect(epochs[0].newcomer).to.equal(false);
    expect(await vault.lastPriceUsd8()).to.equal(crash);
  });

  it("bull rally +12%: eliminates the contrarian", async () => {
    const { vault } = await deploy();
    await vault.runEpoch((P0 * 112n) / 100n, "rally");
    const agents = await vault.getAllAgents();
    expect(agents[3].alive).to.equal(false); // CONTRA-PULSE
    expect(agents[3].lastEpochPnlBps).to.equal(-900n);
    expect([agents[4].parentA, agents[4].parentB]).to.deep.equal([3n, 1n]); // HYPER x APEX
  });

  it("keeps 4 alive, DNA in range and weights summing to 10000 over many epochs", async () => {
    const { vault } = await deploy();
    let price = P0;
    const moves = [90n, 112n, 101n, 97n, 105n, 88n, 110n, 100n, 99n, 115n];
    for (const m of moves) {
      price = (price * m) / 100n;
      await vault.runEpoch(price, "live");
      const agents = await vault.getAllAgents();
      expect(alive(agents).length).to.equal(4);
      expect(sumWeights(agents)).to.equal(10_000n);
      for (const a of agents) {
        expect(a.riskBps).to.be.within(500, 5000);
        expect(a.momentumBias).to.be.within(-100, 100);
        expect(a.stopLossBps).to.be.within(200, 2500);
      }
    }
    const s = await vault.getSummary();
    expect(s.epoch).to.equal(10n);
    expect(s.deadCount).to.equal(10n);
    // rounds 3, 6, 9 brought newcomers instead of children
    const epochs = await vault.getEpochs();
    expect(epochs.map((e: any) => e.newcomer)).to.deep.equal([false, false, true, false, false, true, false, false, true, false]);
    expect(s.maxGen).to.be.greaterThan(2n);
    const ids = await vault.getAliveIds();
    const agents = await vault.getAllAgents();
    for (const id of ids) expect(agents[Number(id) - 1].alive).to.equal(true);
  });

  it("every 3rd round a random newcomer replaces the worst instead of a child", async () => {
    const { vault } = await deploy();
    await vault.runEpoch((P0 * 90n) / 100n, "crash");
    await vault.runEpoch((P0 * 100n) / 100n, "rally");
    await expect(vault.runEpoch((P0 * 95n) / 100n, "live")).to.emit(vault, "AgentSpawned");
    const agents = await vault.getAllAgents();
    const n = agents[agents.length - 1];
    expect(n.origin).to.equal(2n);
    expect(n.name).to.equal(`WILD-${n.id}`);
    expect([n.parentA, n.parentB, n.generation]).to.deep.equal([0n, 0n, 1n]);
    expect(n.riskBps).to.be.within(500, 5000);
    expect(n.momentumBias).to.be.within(-100, 100);
    expect(n.stopLossBps).to.be.within(200, 2500);
    expect(alive(agents).length).to.equal(4);
    expect(sumWeights(agents)).to.equal(10_000n);
    const e = (await vault.getEpochs())[2];
    expect(e.newcomer).to.equal(true);
    expect(e.spawnedAgentId).to.equal(n.id);
  });

  it("armor fee: in a calm round a tight stop-loss costs more than it earns", async () => {
    const { vault } = await deploy();
    await vault.runEpoch(P0 + P0 / 1000n, "live"); // +0.1%
    const agents = await vault.getAllAgents();
    // IRON-SHIELD: aligned 10*25/100=2 → 2*1200/1000=2 → 2 - 52 = -50 (its tight 4% stop is not free)
    expect(agents[1].lastEpochPnlBps).to.equal(-50n);
    // HYPER-LEVER: 10*95/100=9 → 9*4800/1000=43 → 43 - 2 = 41
    expect(agents[2].lastEpochPnlBps).to.equal(41n);
  });

  it("startNewSeason retires the pool, re-seeds the founders and restarts the newcomer cycle", async () => {
    const { vault, mallory } = await deploy();
    await vault.runEpoch((P0 * 90n) / 100n, "crash");
    await vault.runEpoch((P0 * 110n) / 100n, "rally");
    await expect(vault.connect(mallory).startNewSeason()).to.be.revertedWithCustomError(vault, "NotOwner");
    const oldIds = await vault.getAliveIds();

    await expect(vault.startNewSeason()).to.emit(vault, "SeasonStarted").withArgs(2n, 2n);
    expect(await vault.season()).to.equal(2n);
    expect(await vault.seasonStartEpoch()).to.equal(2n);

    let agents = await vault.getAllAgents();
    for (const id of oldIds) {
      const a = agents[Number(id) - 1];
      expect([a.alive, a.weight, a.eliminatedEpoch]).to.deep.equal([false, 0n, 2n]);
    }
    const ids = (await vault.getAliveIds()).map(Number);
    expect(ids).to.deep.equal([7, 8, 9, 10]);
    const founders = ids.map((id) => agents[id - 1]);
    expect(founders.map((a: any) => a.name)).to.deep.equal(["APEX-TREND", "IRON-SHIELD", "HYPER-LEVER", "CONTRA-PULSE"]);
    expect(founders.every((a: any) => a.alive && a.weight === 2500n && a.origin === 0n && a.season === 2n && a.bornEpoch === 2n)).to.equal(true);
    expect((await vault.getSummary()).maxGen).to.equal(1n);
    expect(sumWeights(agents)).to.equal(10_000n);

    // season round 1 and 2 breed, round 3 (epoch 5) brings a newcomer
    await vault.runEpoch((P0 * 90n) / 100n, "crash");
    await vault.runEpoch((P0 * 95n) / 100n, "live");
    await vault.runEpoch((P0 * 99n) / 100n, "live");
    const epochs = await vault.getEpochs();
    expect(epochs.slice(2).map((e: any) => [e.season, e.newcomer])).to.deep.equal([
      [2n, false],
      [2n, false],
      [2n, true],
    ]);
    agents = await vault.getAllAgents();
    expect(alive(agents).length).to.equal(4);
    expect(sumWeights(agents)).to.equal(10_000n);
  });

  it("restricts runEpoch to the operator and rejects bad prices", async () => {
    const { vault, mallory } = await deploy();
    await expect(vault.connect(mallory).runEpoch(P0, "live")).to.be.revertedWithCustomError(vault, "NotOwner");
    await expect(vault.runEpoch(0, "live")).to.be.revertedWithCustomError(vault, "InvalidPrice");
  });

  it("accepts deposits and safe withdrawals", async () => {
    const { vault, alice, mallory } = await deploy();
    const amt = ethers.parseEther("0.05");
    await expect(vault.connect(alice).deposit({ value: amt })).to.emit(vault, "Deposited").withArgs(alice.address, amt);
    expect(await vault.userDeposits(alice.address)).to.equal(amt);
    expect((await vault.getSummary()).totalMon).to.equal(amt);

    await expect(vault.connect(mallory).withdraw(1n)).to.be.revertedWithCustomError(vault, "InsufficientBalance");
    await expect(vault.connect(alice).deposit({ value: 0 })).to.be.revertedWithCustomError(vault, "ZeroAmount");

    await expect(vault.connect(alice).withdraw(amt)).to.changeEtherBalances([alice, vault], [amt, -amt]);
    expect(await vault.userDeposits(alice.address)).to.equal(0n);
    expect(await vault.totalVaultMon()).to.equal(0n);
  });

  it("without a Pyth seed every round records block randomness", async () => {
    const { vault } = await deploy();
    await expect(vault.requestSeed({ value: FEE })).to.be.revertedWithCustomError(vault, "NoEntropy");
    await vault.runEpoch((P0 * 90n) / 100n, "crash");
    expect((await vault.getEpochs())[0].randomSource).to.equal(0n);
  });

  it("a revealed Pyth Entropy seed drives the season's genes", async () => {
    const { vault, entropy, owner, mallory } = await deployWithEntropy();
    await expect(vault.connect(mallory).requestSeed({ value: FEE })).to.be.revertedWithCustomError(vault, "NotOwner");
    await expect(vault.requestSeed({ value: FEE - 1n })).to.be.revertedWithCustomError(vault, "FeeTooLow");

    // excess is refunded: only the fee leaves the owner (plus gas)
    const extra = ethers.parseEther("0.5");
    await expect(vault.requestSeed({ value: FEE + extra })).to.emit(vault, "SeedRequested").withArgs(1n, 1n, FEE);
    expect(await ethers.provider.getBalance(await entropy.getAddress())).to.equal(FEE);
    expect(await ethers.provider.getBalance(await vault.getAddress())).to.equal(0n);
    expect(await vault.seedReady()).to.equal(false);

    // before the reveal a round falls back to block randomness
    await vault.runEpoch((P0 * 90n) / 100n, "crash");
    // only the Entropy contract may deliver the number
    await expect(vault.connect(owner)._entropyCallback(1, owner.address, SEED)).to.be.revertedWithCustomError(vault, "NotEntropy");
    await expect(entropy.reveal(1, SEED)).to.emit(vault, "SeedRevealed").withArgs(1n, 1n, SEED);
    expect([await vault.seedReady(), await vault.seasonSeed()]).to.deep.equal([true, SEED]);

    await vault.runEpoch((P0 * 95n) / 100n, "live");
    await vault.runEpoch((P0 * 99n) / 100n, "live"); // newcomer round
    expect((await vault.getEpochs()).map((e: any) => e.randomSource)).to.deep.equal([0n, 1n, 1n]);
  });

  it("the same seed gives the same genes no matter when the block is produced", async () => {
    const genes = async (waitBlocks: number) => {
      const { vault, entropy } = await deployWithEntropy();
      await vault.requestSeed({ value: FEE });
      await entropy.reveal(1, SEED);
      for (let i = 0; i < waitBlocks; i++) await ethers.provider.send("evm_mine", []);
      await vault.runEpoch((P0 * 90n) / 100n, "crash");
      await vault.runEpoch((P0 * 92n) / 100n, "live");
      await vault.runEpoch((P0 * 97n) / 100n, "live");
      return (await vault.getAllAgents()).slice(4).map((a: any) => [a.riskBps, a.momentumBias, a.stopLossBps]);
    };
    expect(await genes(0)).to.deep.equal(await genes(7));
  });

  it("a new season can request its own seed and ignores a stale reveal", async () => {
    const { vault, entropy } = await deployWithEntropy();
    await vault.requestSeed({ value: FEE }); // seq 1, never revealed
    await expect(vault.startNewSeason({ value: FEE })).to.emit(vault, "SeedRequested").withArgs(2n, 2n, FEE);
    expect(await vault.seedSequence()).to.equal(2n);
    await entropy.reveal(1, SEED); // late answer for the old season: ignored
    expect(await vault.seedReady()).to.equal(false);
    await entropy.reveal(2, SEED);
    expect(await vault.seedReady()).to.equal(true);
    await vault.startNewSeason(); // no fee: season 3 runs on block randomness
    expect([await vault.seedReady(), await vault.seedSequence()]).to.deep.equal([false, 0n]);
  });
});
