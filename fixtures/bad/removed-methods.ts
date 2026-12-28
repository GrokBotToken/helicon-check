// Sample app code that still calls RPC methods removed by Helicon or later releases.
import { ethers } from "ethers";

const provider = new ethers.JsonRpcProvider(process.env.RPC_URL);

export async function accounts() {
  return provider.send("eth_accounts", []);
}

export async function coinbase() {
  return provider.send("eth_coinbase", []);
}

export async function storage(block: string) {
  return provider.send("debug_storageRangeAt", [block, 0, "0x0", "0x0", 10]);
}

export async function atomicStatus(txID: string) {
  return provider.send("avax.getAtomicTxStatus", [{ txID }]);
}

export async function xStatus(txID: string) {
  return fetch("https://api.avax.network/ext/bc/X", {
    method: "POST",
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "avm.getTxStatus", params: { txID } }),
  });
}

export async function peers() {
  return provider.send("admin_peers", []);
}
