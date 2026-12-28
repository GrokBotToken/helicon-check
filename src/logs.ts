// Split a block range into chunks that fit a block-range limit.
// The public Fuji RPC caps eth_getLogs at 100 blocks:
// https://github.com/avalancheteam1/workshops/blob/main/workshops/guestbook/en/README.md

export interface BlockChunk {
  fromBlock: bigint;
  toBlock: bigint;
}

/**
 * Split the inclusive range [fromBlock, toBlock] into consecutive chunks of at most
 * `maxBlocks` blocks each. Query each chunk separately and concatenate the logs.
 */
export function chunkBlockRange(fromBlock: bigint | number, toBlock: bigint | number, maxBlocks: bigint | number = 100): BlockChunk[] {
  const from = BigInt(fromBlock);
  const to = BigInt(toBlock);
  const size = BigInt(maxBlocks);
  if (size <= 0n) throw new RangeError("maxBlocks must be positive");
  if (from < 0n || to < 0n) throw new RangeError("block numbers must be non-negative");
  const chunks: BlockChunk[] = [];
  for (let start = from; start <= to; start += size) {
    const end = start + size - 1n < to ? start + size - 1n : to;
    chunks.push({ fromBlock: start, toBlock: end });
  }
  return chunks;
}
