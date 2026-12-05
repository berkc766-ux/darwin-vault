import { ethers, network } from "hardhat";
import * as fs from "fs";
import * as path from "path";

/** Live ETH/USD (8 decimals) from Binance, falling back to Coinbase. */
async function livePriceUsd8(): Promise<{ price: bigint; source: string }> {
  const toUsd8 = (p: string) => BigInt(Math.round(Number(p) * 1e8));
  try {
    const r = await fetch("https://api.binance.com/api/v3/ticker/price?symbol=ETHUSDT");
    if (!r.ok) throw new Error(`binance ${r.status}`);
    const j = (await r.json()) as { price: string };
    return { price: toUsd8(j.price), source: "binance" };
  } catch {
    const r = await fetch("https://api.coinbase.com/v2/prices/ETH-USD/spot");
    if (!r.ok) throw new Error(`coinbase ${r.status}`);
    const j = (await r.json()) as { data: { amount: string } };
    return { price: toUsd8(j.data.amount), source: "coinbase" };
  }
}

async function main() {
  const [deployer] = await ethers.getSigners();
  if (!deployer) throw new Error("OPERATOR_PRIVATE_KEY missing in ../.env");
  const bal = await ethers.provider.getBalance(deployer.address);
  console.log(`network   ${network.name} (chainId ${network.config.chainId})`);
  console.log(`operator  ${deployer.address}  balance ${ethers.formatEther(bal)} MON`);

  const { price, source } = await livePriceUsd8();
  console.log(`seed price $${Number(price) / 1e8} (${source})`);

  const vault = await ethers.deployContract("DarwinVault", [price]);
  const tx = vault.deploymentTransaction()!;
  await vault.waitForDeployment();
  const address = await vault.getAddress();
  const receipt = await tx.wait();

  const out = {
    network: network.name,
    chainId: network.config.chainId,
    address,
    deployTx: tx.hash,
    blockNumber: receipt?.blockNumber,
    operator: deployer.address,
    seedPriceUsd8: price.toString(),
    seedPriceSource: source,
    deployedAt: new Date().toISOString(),
  };
  const dir = path.join(__dirname, "..", "deployments");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${network.name}.json`), JSON.stringify(out, null, 2));

  console.log(`\nDarwinVault deployed -> ${address}`);
  console.log(`tx ${tx.hash} (block ${receipt?.blockNumber})`);
  console.log(`\nSet NEXT_PUBLIC_CONTRACT_ADDRESS=${address}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
