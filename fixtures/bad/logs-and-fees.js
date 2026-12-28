// Sample app code with a wide log query and a hardcoded gas price.
const TX_LOOKBACK_BLOCKS = 2000n;

async function loadEvents(client, address) {
  const tip = await client.getBlockNumber();
  const recent = await client.getContractEvents({
    address,
    eventName: "Signed",
    fromBlock: tip > TX_LOOKBACK_BLOCKS ? tip - TX_LOOKBACK_BLOCKS : 0n,
    toBlock: "latest",
  });
  const fixed = await client.getLogs({ address, fromBlock: 1000n, toBlock: 5000n });
  const all = await provider.getLogs({ address, fromBlock: 0, toBlock: "latest" });
  return { recent, fixed, all };
}

module.exports = {
  fuji: {
    url: "https://api.avax-test.network/ext/bc/C/rpc",
    gasPrice: 225000000000,
  },
  loadEvents,
};
