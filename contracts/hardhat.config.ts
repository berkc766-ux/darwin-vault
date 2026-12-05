import { HardhatUserConfig } from "hardhat/config";
import "@nomicfoundation/hardhat-toolbox";
import * as dotenv from "dotenv";

dotenv.config({ path: "../.env" });
dotenv.config();

const pk = process.env.OPERATOR_PRIVATE_KEY;

const config: HardhatUserConfig = {
  solidity: {
    version: "0.8.28",
    settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: "cancun", viaIR: true },
  },
  paths: { sources: "./src", tests: "./test" },
  networks: {
    monadTestnet: {
      url: process.env.NEXT_PUBLIC_MONAD_RPC_URL || "https://testnet-rpc.monad.xyz",
      chainId: Number(process.env.NEXT_PUBLIC_MONAD_CHAIN_ID || 10143),
      accounts: pk ? [pk.startsWith("0x") ? pk : `0x${pk}`] : [],
    },
  },
};

export default config;
