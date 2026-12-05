export type AgentView = {
  id: number;
  name: string;
  generation: number;
  parentA: number;
  parentB: number;
  riskBps: number;
  momentumBias: number;
  stopLossBps: number;
  weight: number;
  cumulativePnlBps: number;
  lastEpochPnlBps: number;
  alive: boolean;
  bornEpoch: number;
  eliminatedEpoch: number;
  /** 0 founder, 1 child of two parents, 2 newcomer with random DNA */
  origin: number;
  season: number;
};

export type EpochView = {
  epochId: number;
  priceUsd: number;
  priceDeltaBps: number;
  eliminatedAgentId: number;
  spawnedAgentId: number;
  timestamp: number;
  blockNumber: number;
  triggerType: string;
  txHash: string | null;
  season: number;
  /** the eliminated agent was replaced by a random newcomer, not a child */
  newcomer: boolean;
};

export type StateView = {
  contract: string;
  explorer: string;
  summary: {
    epoch: number;
    maxGen: number;
    lastPriceUsd: number;
    totalMon: string;
    aliveCount: number;
    deadCount: number;
    season: number;
    /** rounds of the current season have epochId > seasonStartEpoch */
    seasonStartEpoch: number;
    newcomerEvery: number;
  };
  /** On-chain pool slots: a newborn takes the slot of the agent it replaced. */
  aliveIds: number[];
  agents: AgentView[];
  epochs: EpochView[];
};

export type PriceView = { symbol: string; priceUsd: number; priceUsd8: string; source: string };

export type EpochResult = {
  txHash: string;
  blockNumber: number;
  latencyMs: number;
  usedSyncRpc: boolean;
  newPriceUsd: number;
  explorerUrl: string;
  mode: "live" | "crash" | "rally";
  epoch: number;
  eliminatedId: number;
  spawnedId: number;
  priceDeltaBps: number;
  priceSource: string;
};

export type SeasonResult = {
  txHash: string;
  blockNumber: number;
  latencyMs: number;
  usedSyncRpc: boolean;
  explorerUrl: string;
  season: number;
  startEpoch: number;
};
