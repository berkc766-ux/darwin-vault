// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title DarwinVault — self-evolving on-chain strategy arena
/// @notice A pool of 4 strategy agents, each defined by DNA (risk, momentum bias, stop-loss),
///         is scored every epoch against a real market price. The worst agent is eliminated,
///         the two best survivors breed a mutated child, and vault weights rebalance toward
///         the fittest strategies. Everything — DNA, PnL, selection, crossover, mutation and
///         vault accounting — lives in this contract.
contract DarwinVault {
    // ─────────────────────────────────────────────────────────────── types

    struct Agent {
        uint256 id;
        string name;
        uint256 generation;
        uint256 parentA; // 0 for Gen 1
        uint256 parentB; // 0 for Gen 1
        uint16 riskBps; // 500..5000  exposure
        int16 momentumBias; // -100..+100 (+ trend follower, - contrarian)
        uint16 stopLossBps; // 200..2500 max loss per epoch
        uint256 weight; // vault allocation in bps; alive agents sum to 10_000
        int256 cumulativePnlBps;
        int256 lastEpochPnlBps;
        bool alive;
        uint256 bornEpoch;
        uint256 eliminatedEpoch;
    }

    struct EpochRecord {
        uint256 epochId;
        int256 priceUsd8;
        int256 priceDeltaBps;
        uint256 eliminatedAgentId;
        uint256 spawnedAgentId;
        uint256 timestamp;
        uint256 blockNumber; // lets indexers find the tx with a 1-block getLogs
        string triggerType;
    }

    // ─────────────────────────────────────────────────────────── constants

    uint256 public constant POOL_SIZE = 4;
    uint256 public constant TOTAL_WEIGHT = 10_000;

    uint16 internal constant RISK_MIN = 500;
    uint16 internal constant RISK_MAX = 5000;
    int16 internal constant MOM_MIN = -100;
    int16 internal constant MOM_MAX = 100;
    uint16 internal constant SL_MIN = 200;
    uint16 internal constant SL_MAX = 2500;

    // Mutation amplitudes (± range applied to the parents' average)
    int256 internal constant RISK_MUT = 400;
    int256 internal constant MOM_MUT = 20;
    int256 internal constant SL_MUT = 300;

    // Fitness used for weighting: BASE + cumulative + last epoch, floored at FLOOR.
    int256 internal constant FITNESS_BASE = 4000;
    int256 internal constant FITNESS_FLOOR = 250;

    // ─────────────────────────────────────────────────────────────── state

    address public owner;
    int256 public lastPriceUsd8;
    uint256 public currentEpoch;
    uint256 public maxGeneration;
    uint256 public nextAgentId = 1;
    uint256 public totalVaultMon;

    Agent[] internal agents; // agents[id - 1]
    EpochRecord[] internal epochs;
    uint256[POOL_SIZE] public aliveIds; // the current living pool

    mapping(address => uint256) public userDeposits;

    bool private locked;

    // ────────────────────────────────────────────────────────────── events

    event Deposited(address indexed user, uint256 amount);
    event Withdrawn(address indexed user, uint256 amount);
    event AgentEliminated(uint256 indexed agentId, uint256 indexed epoch, int256 lastEpochPnlBps);
    event AgentSpawned(
        uint256 indexed agentId,
        uint256 generation,
        uint256 parentA,
        uint256 parentB,
        uint16 riskBps,
        int16 momentumBias,
        uint16 stopLossBps
    );
    event EpochCompleted(
        uint256 indexed epoch,
        int256 priceUsd8,
        int256 priceDeltaBps,
        uint256 eliminatedAgentId,
        uint256 spawnedAgentId,
        string triggerType
    );

    error NotOwner();
    error InvalidPrice();
    error ZeroAmount();
    error InsufficientBalance();
    error TransferFailed();
    error Reentrancy();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier nonReentrant() {
        if (locked) revert Reentrancy();
        locked = true;
        _;
        locked = false;
    }

    // ───────────────────────────────────────────────────────── constructor

    constructor(int256 initialPriceUsd8) {
        if (initialPriceUsd8 <= 0) revert InvalidPrice();
        owner = msg.sender;
        lastPriceUsd8 = initialPriceUsd8;
        maxGeneration = 1;

        aliveIds[0] = _spawn("APEX-TREND", 1, 0, 0, 3800, 85, 1800, 2500);
        aliveIds[1] = _spawn("IRON-SHIELD", 1, 0, 0, 1200, 25, 400, 2500);
        aliveIds[2] = _spawn("HYPER-LEVER", 1, 0, 0, 4800, 95, 2400, 2500);
        aliveIds[3] = _spawn("CONTRA-PULSE", 1, 0, 0, 2400, -70, 900, 2500);
    }

    // ───────────────────────────────────────────────────────────── vault

    function deposit() external payable {
        if (msg.value == 0) revert ZeroAmount();
        userDeposits[msg.sender] += msg.value;
        totalVaultMon += msg.value;
        emit Deposited(msg.sender, msg.value);
    }

    function withdraw(uint256 amount) external nonReentrant {
        if (amount == 0) revert ZeroAmount();
        if (userDeposits[msg.sender] < amount) revert InsufficientBalance();
        userDeposits[msg.sender] -= amount;
        totalVaultMon -= amount;
        (bool ok,) = payable(msg.sender).call{value: amount}("");
        if (!ok) revert TransferFailed();
        emit Withdrawn(msg.sender, amount);
    }

    // ───────────────────────────────────────────────── evolution engine

    /// @notice Score every living agent against the new price, kill the worst,
    ///         breed the top two, rebalance weights. Operator-only so the arena
    ///         can't be griefed with fake prices.
    function runEpoch(int256 newPriceUsd8, string calldata triggerType) external onlyOwner {
        if (newPriceUsd8 <= 0) revert InvalidPrice();

        unchecked {
            ++currentEpoch;
        }
        uint256 epoch = currentEpoch;
        int256 priceDeltaBps = ((newPriceUsd8 - lastPriceUsd8) * 10_000) / lastPriceUsd8;

        // 1. Score each living agent from its DNA.
        for (uint256 i; i < POOL_SIZE; ++i) {
            Agent storage a = agents[aliveIds[i] - 1];
            int256 pnl = _epochPnl(a, priceDeltaBps);
            a.lastEpochPnlBps = pnl;
            a.cumulativePnlBps += pnl;
        }

        // 2. Eliminate the worst (lowest last PnL, tie → lowest cumulative).
        uint256 worstSlot = 0;
        for (uint256 i = 1; i < POOL_SIZE; ++i) {
            if (_worse(agents[aliveIds[i] - 1], agents[aliveIds[worstSlot] - 1])) worstSlot = i;
        }
        Agent storage loser = agents[aliveIds[worstSlot] - 1];
        loser.alive = false;
        loser.eliminatedEpoch = epoch;
        loser.weight = 0;
        uint256 eliminatedId = loser.id;
        emit AgentEliminated(eliminatedId, epoch, loser.lastEpochPnlBps);

        // 3. Pick the top two survivors as parents.
        (uint256 slotA, uint256 slotB) = _topTwo(worstSlot);
        Agent storage pA = agents[aliveIds[slotA] - 1];
        Agent storage pB = agents[aliveIds[slotB] - 1];

        // 4. Crossover + mutation → child.
        uint256 childId = _breed(pA, pB, newPriceUsd8);
        aliveIds[worstSlot] = childId;

        // 5. Rebalance vault weights by fitness. Child inherits its parents' mean fitness.
        _rebalance(worstSlot, (_fitness(pA) + _fitness(pB)) / 2);

        // 6. Record.
        EpochRecord storage rec = epochs.push();
        rec.epochId = epoch;
        rec.priceUsd8 = newPriceUsd8;
        rec.priceDeltaBps = priceDeltaBps;
        rec.eliminatedAgentId = eliminatedId;
        rec.spawnedAgentId = childId;
        rec.timestamp = block.timestamp;
        rec.blockNumber = block.number;
        rec.triggerType = triggerType;
        lastPriceUsd8 = newPriceUsd8;

        emit EpochCompleted(epoch, newPriceUsd8, priceDeltaBps, eliminatedId, childId, triggerType);
    }

    // ────────────────────────────────────────────────────────────── views

    function getAllAgents() external view returns (Agent[] memory) {
        return agents;
    }

    function getEpochs() external view returns (EpochRecord[] memory) {
        return epochs;
    }

    function getAliveIds() external view returns (uint256[POOL_SIZE] memory) {
        return aliveIds;
    }

    function getSummary()
        external
        view
        returns (
            uint256 epoch,
            uint256 maxGen,
            int256 lastPrice,
            uint256 totalMon,
            uint256 aliveCount,
            uint256 deadCount
        )
    {
        return (currentEpoch, maxGeneration, lastPriceUsd8, totalVaultMon, POOL_SIZE, agents.length - POOL_SIZE);
    }

    // ─────────────────────────────────────────────────────────── internals

    /// PnL = (Δprice × momentumBias / 100) × riskBps / 1000, floored at −stopLoss.
    function _epochPnl(Agent storage a, int256 priceDeltaBps) internal view returns (int256 pnl) {
        int256 aligned = (priceDeltaBps * int256(a.momentumBias)) / 100;
        pnl = (aligned * int256(uint256(a.riskBps))) / 1000;
        int256 floor = -int256(uint256(a.stopLossBps));
        if (pnl < floor) pnl = floor;
    }

    function _worse(Agent storage x, Agent storage y) internal view returns (bool) {
        if (x.lastEpochPnlBps != y.lastEpochPnlBps) return x.lastEpochPnlBps < y.lastEpochPnlBps;
        return x.cumulativePnlBps < y.cumulativePnlBps;
    }

    function _topTwo(uint256 skipSlot) internal view returns (uint256 best, uint256 second) {
        best = type(uint256).max;
        second = type(uint256).max;
        for (uint256 i; i < POOL_SIZE; ++i) {
            if (i == skipSlot) continue;
            if (best == type(uint256).max || _worse(agents[aliveIds[best] - 1], agents[aliveIds[i] - 1])) {
                second = best;
                best = i;
            } else if (second == type(uint256).max || _worse(agents[aliveIds[second] - 1], agents[aliveIds[i] - 1])) {
                second = i;
            }
        }
    }

    function _breed(Agent storage pA, Agent storage pB, int256 price) internal returns (uint256) {
        uint256 seed = uint256(keccak256(abi.encodePacked(block.timestamp, block.prevrandao, nextAgentId, price)));

        int256 risk = (int256(uint256(pA.riskBps)) + int256(uint256(pB.riskBps))) / 2 + _mutation(seed, 0, RISK_MUT);
        int256 mom = (int256(pA.momentumBias) + int256(pB.momentumBias)) / 2 + _mutation(seed, 1, MOM_MUT);
        int256 sl = (int256(uint256(pA.stopLossBps)) + int256(uint256(pB.stopLossBps))) / 2 + _mutation(seed, 2, SL_MUT);

        uint256 gen = (pA.generation > pB.generation ? pA.generation : pB.generation) + 1;
        if (gen > maxGeneration) maxGeneration = gen;

        uint256 id = nextAgentId;
        string memory name = string.concat("EVO-G", _toString(gen), "-", _toString(id));

        return _spawn(
            name,
            gen,
            pA.id,
            pB.id,
            uint16(uint256(_clamp(risk, int256(uint256(RISK_MIN)), int256(uint256(RISK_MAX))))),
            int16(_clamp(mom, MOM_MIN, MOM_MAX)),
            uint16(uint256(_clamp(sl, int256(uint256(SL_MIN)), int256(uint256(SL_MAX))))),
            0 // set by _rebalance
        );
    }

    /// Uniform mutation in [-amp, +amp], drawn from a 16-bit lane of the seed.
    function _mutation(uint256 seed, uint256 lane, int256 amp) internal pure returns (int256) {
        uint256 r = (seed >> (lane * 16)) & 0xFFFF;
        return int256(r % uint256(2 * amp + 1)) - amp;
    }

    function _fitness(Agent storage a) internal view returns (int256 f) {
        f = FITNESS_BASE + a.cumulativePnlBps + a.lastEpochPnlBps;
        if (f < FITNESS_FLOOR) f = FITNESS_FLOOR;
    }

    function _rebalance(uint256 childSlot, int256 childFitness) internal {
        int256[POOL_SIZE] memory scores;
        int256 total;
        for (uint256 i; i < POOL_SIZE; ++i) {
            scores[i] = i == childSlot ? childFitness : _fitness(agents[aliveIds[i] - 1]);
            total += scores[i];
        }
        uint256 assigned;
        for (uint256 i; i < POOL_SIZE; ++i) {
            uint256 w = i == POOL_SIZE - 1
                ? TOTAL_WEIGHT - assigned // remainder: weights always sum to exactly 10_000
                : uint256((scores[i] * int256(TOTAL_WEIGHT)) / total);
            agents[aliveIds[i] - 1].weight = w;
            assigned += w;
        }
    }

    function _spawn(
        string memory name,
        uint256 gen,
        uint256 parentA,
        uint256 parentB,
        uint16 riskBps,
        int16 momentumBias,
        uint16 stopLossBps,
        uint256 weight
    ) internal returns (uint256 id) {
        id = nextAgentId++;
        agents.push(
            Agent({
                id: id,
                name: name,
                generation: gen,
                parentA: parentA,
                parentB: parentB,
                riskBps: riskBps,
                momentumBias: momentumBias,
                stopLossBps: stopLossBps,
                weight: weight,
                cumulativePnlBps: 0,
                lastEpochPnlBps: 0,
                alive: true,
                bornEpoch: currentEpoch,
                eliminatedEpoch: 0
            })
        );
        if (parentA != 0) emit AgentSpawned(id, gen, parentA, parentB, riskBps, momentumBias, stopLossBps);
    }

    function _clamp(int256 v, int256 lo, int256 hi) internal pure returns (int256) {
        return v < lo ? lo : (v > hi ? hi : v);
    }

    function _toString(uint256 v) internal pure returns (string memory) {
        if (v == 0) return "0";
        uint256 len;
        for (uint256 t = v; t != 0; t /= 10) ++len;
        bytes memory b = new bytes(len);
        while (v != 0) {
            b[--len] = bytes1(uint8(48 + (v % 10)));
            v /= 10;
        }
        return string(b);
    }
}
