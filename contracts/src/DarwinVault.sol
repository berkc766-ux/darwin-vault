// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// Pyth Entropy v2 (https://docs.pyth.network/entropy): verifiable randomness, delivered by callback.
interface IEntropyV2 {
    function requestV2() external payable returns (uint64 assignedSequenceNumber);
    function getFeeV2() external view returns (uint128 feeAmount);
}

/// @title DarwinVault — self-evolving on-chain strategy arena
/// @notice A pool of 4 strategy agents, each defined by DNA (risk, momentum bias, stop-loss),
///         is scored every epoch against a real market price. The worst agent is eliminated,
///         the two best survivors breed a mutated child (every 3rd round of a season a random
///         newcomer arrives instead, to keep the gene pool diverse), and vault weights rebalance
///         toward the fittest strategies. The owner can start a new season, which retires the
///         pool and re-seeds the 4 founders. Everything — DNA, PnL, selection, crossover,
///         mutation, seasons and vault accounting — lives in this contract.
///         Randomness: each season asks Pyth Entropy for a 32-byte seed; every mutation and
///         newcomer of that season is drawn from it, so neither the operator nor a block producer
///         can steer the genes. Until the seed arrives (≈1 block) a round falls back to block
///         randomness, and every round records which source it used.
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
        uint256 eliminatedEpoch; // also set when a season ends and the pool is retired
        uint8 origin; // 0 founder, 1 child of two parents, 2 newcomer (random DNA)
        uint256 season;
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
        uint256 season;
        bool newcomer; // the replacement was a random newcomer, not a child
        uint8 randomSource; // 0 block randomness (fallback), 1 Pyth Entropy season seed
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

    // Mutation amplitudes (± range applied to the gene inherited from one parent)
    int256 internal constant RISK_MUT = 700;
    int256 internal constant MOM_MUT = 35;
    int256 internal constant SL_MUT = 450;

    /// Every Nth round of a season a random newcomer replaces the eliminated agent.
    uint256 public constant NEWCOMER_EVERY = 3;
    /// Armor is insurance: a tighter stop-loss costs (SL_MAX - stopLoss) / ARMOR_FEE_DIV bps per round.
    int256 internal constant ARMOR_FEE_DIV = 40;

    uint8 internal constant ORIGIN_FOUNDER = 0;
    uint8 internal constant ORIGIN_CHILD = 1;
    uint8 internal constant ORIGIN_NEWCOMER = 2;

    uint8 public constant RANDOM_BLOCK = 0;
    uint8 public constant RANDOM_PYTH = 1;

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
    uint256 public season = 1;
    uint256 public seasonStartEpoch; // rounds of the current season have epochId > this

    IEntropyV2 public immutable entropy; // address(0) → block randomness only
    uint64 public seedSequence; // Pyth request number of the current season's seed (0 = none)
    bytes32 public seasonSeed; // revealed Pyth random number for the current season
    bool public seedReady;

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
    event SeasonStarted(uint256 indexed season, uint256 startEpoch);
    event SeedRequested(uint256 indexed season, uint64 sequenceNumber, uint256 fee);
    event SeedRevealed(uint256 indexed season, uint64 sequenceNumber, bytes32 seed);

    error NotOwner();
    error InvalidPrice();
    error ZeroAmount();
    error InsufficientBalance();
    error TransferFailed();
    error Reentrancy();
    error NoEntropy();
    error FeeTooLow();
    error NotEntropy();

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

    constructor(int256 initialPriceUsd8, address entropy_) {
        if (initialPriceUsd8 <= 0) revert InvalidPrice();
        owner = msg.sender;
        entropy = IEntropyV2(entropy_);
        lastPriceUsd8 = initialPriceUsd8;
        _seedFounders();
    }

    function _seedFounders() internal {
        maxGeneration = 1;
        aliveIds[0] = _spawn("APEX-TREND", 1, 0, 0, 3800, 85, 1800, 2500, ORIGIN_FOUNDER);
        aliveIds[1] = _spawn("IRON-SHIELD", 1, 0, 0, 1200, 25, 400, 2500, ORIGIN_FOUNDER);
        aliveIds[2] = _spawn("HYPER-LEVER", 1, 0, 0, 4800, 95, 2400, 2500, ORIGIN_FOUNDER);
        aliveIds[3] = _spawn("CONTRA-PULSE", 1, 0, 0, 2400, -70, 900, 2500, ORIGIN_FOUNDER);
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

    // ─────────────────────────────────────────────────────── randomness

    /// @notice Ask Pyth Entropy for this season's seed. Send at least `entropy.getFeeV2()`;
    ///         any excess is refunded. Rounds use block randomness until the seed is revealed.
    function requestSeed() public payable onlyOwner {
        if (address(entropy) == address(0)) revert NoEntropy();
        uint256 fee = entropy.getFeeV2();
        if (msg.value < fee) revert FeeTooLow();
        seedReady = false;
        seasonSeed = bytes32(0);
        seedSequence = entropy.requestV2{value: fee}();
        emit SeedRequested(season, seedSequence, fee);
        if (msg.value > fee) {
            (bool ok,) = payable(msg.sender).call{value: msg.value - fee}("");
            if (!ok) revert TransferFailed();
        }
    }

    /// Called by the Entropy contract with the revealed random number.
    function _entropyCallback(uint64 sequenceNumber, address, bytes32 randomNumber) external {
        if (msg.sender != address(entropy) || address(entropy) == address(0)) revert NotEntropy();
        if (sequenceNumber != seedSequence) return; // a stale request from an earlier season
        seasonSeed = randomNumber;
        seedReady = true;
        emit SeedRevealed(season, sequenceNumber, randomNumber);
    }

    /// A fresh 256-bit draw for one spawn: from the season's Pyth seed when it has arrived,
    /// else from block data. Agent ids are unique, so every draw of a season is distinct.
    function _draw(bytes32 salt) internal view returns (uint256 seed, uint8 source) {
        if (seedReady) return (uint256(keccak256(abi.encodePacked(seasonSeed, nextAgentId, salt))), RANDOM_PYTH);
        return (uint256(keccak256(abi.encodePacked(block.timestamp, block.prevrandao, nextAgentId, salt))), RANDOM_BLOCK);
    }

    // ───────────────────────────────────────────────── evolution engine

    /// @notice Retire the current pool and re-seed the 4 founders as a new season.
    ///         History (agents + epochs) is kept; the vault and its deposits are untouched.
    ///         Send the Entropy fee to request the new season's seed in the same transaction.
    function startNewSeason() external payable onlyOwner {
        for (uint256 i; i < POOL_SIZE; ++i) {
            Agent storage a = agents[aliveIds[i] - 1];
            a.alive = false;
            a.weight = 0;
            a.eliminatedEpoch = currentEpoch;
        }
        ++season;
        seasonStartEpoch = currentEpoch;
        _seedFounders();
        seedReady = false;
        seasonSeed = bytes32(0);
        seedSequence = 0;
        emit SeasonStarted(season, currentEpoch);
        if (msg.value > 0) requestSeed();
    }

    /// @notice Score every living agent against the new price, kill the worst,
    ///         breed the top two (or admit a newcomer every NEWCOMER_EVERY rounds),
    ///         rebalance weights. Operator-only so the arena can't be griefed with fake prices.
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

        // 3+4. Replace it: every NEWCOMER_EVERY-th round of the season a random newcomer
        //      arrives (fresh genes, neutral fitness); otherwise the top two survivors breed.
        bool newcomer = (epoch - seasonStartEpoch) % NEWCOMER_EVERY == 0;
        uint256 childId;
        int256 childFitness;
        (uint256 seed, uint8 randomSource) = _draw(newcomer ? bytes32("newcomer") : bytes32("child"));
        if (newcomer) {
            childId = _newcomer(seed);
            childFitness = FITNESS_BASE;
        } else {
            (uint256 slotA, uint256 slotB) = _topTwo(worstSlot);
            Agent storage pA = agents[aliveIds[slotA] - 1];
            Agent storage pB = agents[aliveIds[slotB] - 1];
            childId = _breed(pA, pB, seed);
            childFitness = (_fitness(pA) + _fitness(pB)) / 2;
        }
        aliveIds[worstSlot] = childId;

        // 5. Rebalance vault weights by fitness.
        _rebalance(worstSlot, childFitness);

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
        rec.season = season;
        rec.newcomer = newcomer;
        rec.randomSource = randomSource;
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

    /// PnL = (Δprice × momentumBias / 100) × riskBps / 1000 − armorFee, floored at −stopLoss.
    /// armorFee = (SL_MAX − stopLoss) / 40: a tight stop-loss is insurance and insurance costs.
    function _epochPnl(Agent storage a, int256 priceDeltaBps) internal view returns (int256 pnl) {
        int256 aligned = (priceDeltaBps * int256(a.momentumBias)) / 100;
        pnl = (aligned * int256(uint256(a.riskBps))) / 1000;
        pnl -= (int256(uint256(SL_MAX)) - int256(uint256(a.stopLossBps))) / ARMOR_FEE_DIV;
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

    function _breed(Agent storage pA, Agent storage pB, uint256 seed) internal returns (uint256) {
        // Uniform crossover: each gene is copied from one parent (seed bits 96..98), then mutated.
        // Copying instead of averaging keeps the gene pool from collapsing onto one value.
        int256 risk = int256(uint256(_pick(seed, 0) ? pA.riskBps : pB.riskBps)) + _mutation(seed, 0, RISK_MUT);
        int256 mom = int256(_pick(seed, 1) ? pA.momentumBias : pB.momentumBias) + _mutation(seed, 1, MOM_MUT);
        int256 sl = int256(uint256(_pick(seed, 2) ? pA.stopLossBps : pB.stopLossBps)) + _mutation(seed, 2, SL_MUT);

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
            0, // set by _rebalance
            ORIGIN_CHILD
        );
    }

    /// A newcomer from outside the island: uniformly random DNA across the full ranges.
    function _newcomer(uint256 seed) internal returns (uint256) {        uint16 risk = uint16(uint256(RISK_MIN) + (seed & 0xFFFF) % (uint256(RISK_MAX) - uint256(RISK_MIN) + 1));
        int16 mom = int16(int256(MOM_MIN) + int256(((seed >> 16) & 0xFFFF) % uint256(int256(MOM_MAX) - int256(MOM_MIN) + 1)));
        uint16 sl = uint16(uint256(SL_MIN) + ((seed >> 32) & 0xFFFF) % (uint256(SL_MAX) - uint256(SL_MIN) + 1));
        return _spawn(string.concat("WILD-", _toString(nextAgentId)), 1, 0, 0, risk, mom, sl, 0, ORIGIN_NEWCOMER);
    }

    function _pick(uint256 seed, uint256 lane) internal pure returns (bool) {
        return (seed >> (96 + lane)) & 1 == 1;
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
        uint256 weight,
        uint8 origin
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
                eliminatedEpoch: 0,
                origin: origin,
                season: season
            })
        );
        if (origin != ORIGIN_FOUNDER) emit AgentSpawned(id, gen, parentA, parentB, riskBps, momentumBias, stopLossBps);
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
