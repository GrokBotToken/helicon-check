export interface BlockChunk {
    fromBlock: bigint;
    toBlock: bigint;
}
/**
 * Split the inclusive range [fromBlock, toBlock] into consecutive chunks of at most
 * `maxBlocks` blocks each. Query each chunk separately and concatenate the logs.
 */
export declare function chunkBlockRange(fromBlock: bigint | number, toBlock: bigint | number, maxBlocks?: bigint | number): BlockChunk[];
