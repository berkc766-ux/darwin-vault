import { expect } from "chai";
import { ethers } from "hardhat";

const P0 = 3_000n * 10n ** 8n; // $3000.00000000

async function deploy() {
  const [owner, alice, mallory] = await ethers.getSigners();
  const vault = await ethers.deployContract("DarwinVault", [P0]);
  return { vault, owner, alice, mallory };
}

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
    // PnL: APEX clamped -1800, IRON -300, HYPER clamped -2400, CONTRA +1680
    expect(agents.slice(0, 4).map((a: any) => a.lastEpochPnlBps)).to.deep.equal([-1800n, -300n, -2400n, 1680n]);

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
    // crossover (parents' mean) ± bounded mutation
    expect(child.riskBps).to.be.within(1800 - 400, 1800 + 400);
    expect(child.momentumBias).to.be.within(-22 - 20, -22 + 20);
    expect(child.stopLossBps).to.be.within(650 - 300, 650 + 300);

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
    expect(s.maxGen).to.be.greaterThan(2n);
    const ids = await vault.getAliveIds();
    const agents = await vault.getAllAgents();
    for (const id of ids) expect(agents[Number(id) - 1].alive).to.equal(true);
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
});
