// Generated from contracts/artifacts — do not edit by hand.
export const darwinVaultAbi = [
  {
    "inputs": [
      {
        "internalType": "int256",
        "name": "initialPriceUsd8",
        "type": "int256"
      }
    ],
    "stateMutability": "nonpayable",
    "type": "constructor"
  },
  {
    "inputs": [],
    "name": "InsufficientBalance",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "InvalidPrice",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "NotOwner",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "Reentrancy",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "TransferFailed",
    "type": "error"
  },
  {
    "inputs": [],
    "name": "ZeroAmount",
    "type": "error"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "uint256",
        "name": "agentId",
        "type": "uint256"
      },
      {
        "indexed": true,
        "internalType": "uint256",
        "name": "epoch",
        "type": "uint256"
      },
      {
        "indexed": false,
        "internalType": "int256",
        "name": "lastEpochPnlBps",
        "type": "int256"
      }
    ],
    "name": "AgentEliminated",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "uint256",
        "name": "agentId",
        "type": "uint256"
      },
      {
        "indexed": false,
        "internalType": "uint256",
        "name": "generation",
        "type": "uint256"
      },
      {
        "indexed": false,
        "internalType": "uint256",
        "name": "parentA",
        "type": "uint256"
      },
      {
        "indexed": false,
        "internalType": "uint256",
        "name": "parentB",
        "type": "uint256"
      },
      {
        "indexed": false,
        "internalType": "uint16",
        "name": "riskBps",
        "type": "uint16"
      },
      {
        "indexed": false,
        "internalType": "int16",
        "name": "momentumBias",
        "type": "int16"
      },
      {
        "indexed": false,
        "internalType": "uint16",
        "name": "stopLossBps",
        "type": "uint16"
      }
    ],
    "name": "AgentSpawned",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "address",
        "name": "user",
        "type": "address"
      },
      {
        "indexed": false,
        "internalType": "uint256",
        "name": "amount",
        "type": "uint256"
      }
    ],
    "name": "Deposited",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "uint256",
        "name": "epoch",
        "type": "uint256"
      },
      {
        "indexed": false,
        "internalType": "int256",
        "name": "priceUsd8",
        "type": "int256"
      },
      {
        "indexed": false,
        "internalType": "int256",
        "name": "priceDeltaBps",
        "type": "int256"
      },
      {
        "indexed": false,
        "internalType": "uint256",
        "name": "eliminatedAgentId",
        "type": "uint256"
      },
      {
        "indexed": false,
        "internalType": "uint256",
        "name": "spawnedAgentId",
        "type": "uint256"
      },
      {
        "indexed": false,
        "internalType": "string",
        "name": "triggerType",
        "type": "string"
      }
    ],
    "name": "EpochCompleted",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "uint256",
        "name": "season",
        "type": "uint256"
      },
      {
        "indexed": false,
        "internalType": "uint256",
        "name": "startEpoch",
        "type": "uint256"
      }
    ],
    "name": "SeasonStarted",
    "type": "event"
  },
  {
    "anonymous": false,
    "inputs": [
      {
        "indexed": true,
        "internalType": "address",
        "name": "user",
        "type": "address"
      },
      {
        "indexed": false,
        "internalType": "uint256",
        "name": "amount",
        "type": "uint256"
      }
    ],
    "name": "Withdrawn",
    "type": "event"
  },
  {
    "inputs": [],
    "name": "NEWCOMER_EVERY",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "",
        "type": "uint256"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "POOL_SIZE",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "",
        "type": "uint256"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "TOTAL_WEIGHT",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "",
        "type": "uint256"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "",
        "type": "uint256"
      }
    ],
    "name": "aliveIds",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "",
        "type": "uint256"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "currentEpoch",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "",
        "type": "uint256"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "deposit",
    "outputs": [],
    "stateMutability": "payable",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "getAliveIds",
    "outputs": [
      {
        "internalType": "uint256[4]",
        "name": "",
        "type": "uint256[4]"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "getAllAgents",
    "outputs": [
      {
        "components": [
          {
            "internalType": "uint256",
            "name": "id",
            "type": "uint256"
          },
          {
            "internalType": "string",
            "name": "name",
            "type": "string"
          },
          {
            "internalType": "uint256",
            "name": "generation",
            "type": "uint256"
          },
          {
            "internalType": "uint256",
            "name": "parentA",
            "type": "uint256"
          },
          {
            "internalType": "uint256",
            "name": "parentB",
            "type": "uint256"
          },
          {
            "internalType": "uint16",
            "name": "riskBps",
            "type": "uint16"
          },
          {
            "internalType": "int16",
            "name": "momentumBias",
            "type": "int16"
          },
          {
            "internalType": "uint16",
            "name": "stopLossBps",
            "type": "uint16"
          },
          {
            "internalType": "uint256",
            "name": "weight",
            "type": "uint256"
          },
          {
            "internalType": "int256",
            "name": "cumulativePnlBps",
            "type": "int256"
          },
          {
            "internalType": "int256",
            "name": "lastEpochPnlBps",
            "type": "int256"
          },
          {
            "internalType": "bool",
            "name": "alive",
            "type": "bool"
          },
          {
            "internalType": "uint256",
            "name": "bornEpoch",
            "type": "uint256"
          },
          {
            "internalType": "uint256",
            "name": "eliminatedEpoch",
            "type": "uint256"
          },
          {
            "internalType": "uint8",
            "name": "origin",
            "type": "uint8"
          },
          {
            "internalType": "uint256",
            "name": "season",
            "type": "uint256"
          }
        ],
        "internalType": "struct DarwinVault.Agent[]",
        "name": "",
        "type": "tuple[]"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "getEpochs",
    "outputs": [
      {
        "components": [
          {
            "internalType": "uint256",
            "name": "epochId",
            "type": "uint256"
          },
          {
            "internalType": "int256",
            "name": "priceUsd8",
            "type": "int256"
          },
          {
            "internalType": "int256",
            "name": "priceDeltaBps",
            "type": "int256"
          },
          {
            "internalType": "uint256",
            "name": "eliminatedAgentId",
            "type": "uint256"
          },
          {
            "internalType": "uint256",
            "name": "spawnedAgentId",
            "type": "uint256"
          },
          {
            "internalType": "uint256",
            "name": "timestamp",
            "type": "uint256"
          },
          {
            "internalType": "uint256",
            "name": "blockNumber",
            "type": "uint256"
          },
          {
            "internalType": "string",
            "name": "triggerType",
            "type": "string"
          },
          {
            "internalType": "uint256",
            "name": "season",
            "type": "uint256"
          },
          {
            "internalType": "bool",
            "name": "newcomer",
            "type": "bool"
          }
        ],
        "internalType": "struct DarwinVault.EpochRecord[]",
        "name": "",
        "type": "tuple[]"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "getSummary",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "epoch",
        "type": "uint256"
      },
      {
        "internalType": "uint256",
        "name": "maxGen",
        "type": "uint256"
      },
      {
        "internalType": "int256",
        "name": "lastPrice",
        "type": "int256"
      },
      {
        "internalType": "uint256",
        "name": "totalMon",
        "type": "uint256"
      },
      {
        "internalType": "uint256",
        "name": "aliveCount",
        "type": "uint256"
      },
      {
        "internalType": "uint256",
        "name": "deadCount",
        "type": "uint256"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "lastPriceUsd8",
    "outputs": [
      {
        "internalType": "int256",
        "name": "",
        "type": "int256"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "maxGeneration",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "",
        "type": "uint256"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "nextAgentId",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "",
        "type": "uint256"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "owner",
    "outputs": [
      {
        "internalType": "address",
        "name": "",
        "type": "address"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "int256",
        "name": "newPriceUsd8",
        "type": "int256"
      },
      {
        "internalType": "string",
        "name": "triggerType",
        "type": "string"
      }
    ],
    "name": "runEpoch",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "season",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "",
        "type": "uint256"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "seasonStartEpoch",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "",
        "type": "uint256"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "startNewSeason",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  },
  {
    "inputs": [],
    "name": "totalVaultMon",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "",
        "type": "uint256"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "address",
        "name": "",
        "type": "address"
      }
    ],
    "name": "userDeposits",
    "outputs": [
      {
        "internalType": "uint256",
        "name": "",
        "type": "uint256"
      }
    ],
    "stateMutability": "view",
    "type": "function"
  },
  {
    "inputs": [
      {
        "internalType": "uint256",
        "name": "amount",
        "type": "uint256"
      }
    ],
    "name": "withdraw",
    "outputs": [],
    "stateMutability": "nonpayable",
    "type": "function"
  }
] as const;
