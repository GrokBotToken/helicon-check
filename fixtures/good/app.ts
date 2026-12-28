// Sample app code that avoids the Helicon-era pitfalls.
const LOOKBACK = 99n;

async function accounts(signer: any) {
  // The node's own accounts are not exposed any more; use the signer instead.
  return signer.getAddress();
}

/* Block comment mentioning debug_dumpBlock and avax.getAtomicTxStatus. */
export async function load(client: any, provider: any, address: string) {
  const tip: bigint = await client.getBlockNumber();
  const logs = await client.getLogs({
    address,
    fromBlock: tip > LOOKBACK ? tip - LOOKBACK : 0n,
    toBlock: tip,
  });
  const small = await client.getLogs({ address, fromBlock: 1000n, toBlock: 1099n });
  const one = await client.getLogs({ address, blockHash: "0xabc" });
  const atomic = await provider.send("avax.getAtomicTx", [{ txID: "x" }]);
  const fees = await provider.send("eth_feeHistory", ["0x5", "latest", []]);
  const admin_key = "not an RPC method";
  const warp_count = 3;
  return { logs, small, one, atomic, fees, admin_key, warp_count };
}
