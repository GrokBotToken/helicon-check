// Rule definitions. Every rule cites the official source that backs it.

export type Severity = "error" | "warning" | "info";

export interface Rule {
  id: string;
  severity: Severity;
  title: string;
  /** What to do instead, only when a source says so. */
  advice: string;
  sources: string[];
}

export const SOURCES = {
  v1150: "https://github.com/ava-labs/avalanchego/releases/tag/v1.15.0",
  v1152: "https://github.com/ava-labs/avalanchego/releases/tag/v1.15.2",
  v1154: "https://github.com/ava-labs/avalanchego/releases/tag/v1.15.4",
  helicon: "https://docs.avax.network/docs/primary-network/helicon-upgrade",
  fees: "https://docs.avax.network/docs/rpcs/other/guides/txn-fees",
  cchainRpc: "https://docs.avax.network/docs/rpcs",
  cchainConfig: "https://docs.avax.network/docs/nodes/chain-configs/primary-network/c-chain",
  team1Guestbook: "https://github.com/avalancheteam1/workshops/blob/main/workshops/guestbook/en/README.md",
} as const;

export const RULES: Record<string, Rule> = {
  "removed-cchain-namespace": {
    id: "removed-cchain-namespace",
    severity: "error",
    title: "C-Chain RPC namespace removed by Helicon",
    advice: "The admin, warp and personal C-Chain namespaces were removed in AvalancheGo v1.15.0 (Helicon). Calls to any method in them fail on an upgraded node.",
    sources: [SOURCES.v1150, SOURCES.helicon],
  },
  "removed-cchain-method": {
    id: "removed-cchain-method",
    severity: "error",
    title: "C-Chain RPC method removed by Helicon",
    advice: "Removed in AvalancheGo v1.15.0 (Helicon). The call fails on an upgraded node.",
    sources: [SOURCES.v1150],
  },
  "removed-atomic-tx-status": {
    id: "removed-atomic-tx-status",
    severity: "error",
    title: "avax.getAtomicTxStatus removed",
    advice: "Deprecated in v1.15.0 and removed in v1.15.2. Use avax.getAtomicTx, which fails for a transaction that has not been accepted.",
    sources: [SOURCES.v1152, SOURCES.v1150, SOURCES.helicon],
  },
  "removed-xp-method": {
    id: "removed-xp-method",
    severity: "error",
    title: "X-Chain or P-Chain RPC method removed in AvalancheGo v1.15.4",
    advice: "Removed in AvalancheGo v1.15.4 (published Dec 8, 2026). The release notes name no replacement.",
    sources: [SOURCES.v1154],
  },
  "log-range-limit": {
    id: "log-range-limit",
    severity: "warning",
    title: "eth_getLogs range larger than the public RPC limit",
    advice: "The public Fuji RPC caps eth_getLogs at 100 blocks. Split the query into chunks of at most 100 blocks (see chunkBlockRange), or use an endpoint that allows larger ranges. Other endpoints can set their own limit with api-max-blocks-per-request (node default 0 = no limit).",
    sources: [SOURCES.team1Guestbook, SOURCES.cchainConfig],
  },
  "log-range-unbounded": {
    id: "log-range-unbounded",
    severity: "warning",
    title: "eth_getLogs from the start of the chain",
    advice: "A query that starts at block 0 or \"earliest\" grows with the chain and exceeds any finite block-range limit, such as the 100-block cap on the public Fuji RPC.",
    sources: [SOURCES.team1Guestbook, SOURCES.cchainConfig],
  },
  "hardcoded-gas-price": {
    id: "hardcoded-gas-price",
    severity: "warning",
    title: "Hardcoded gas price",
    advice: "Since Helicon (ACP-283) the C-Chain minimum gas price is set by validator vote and can change. Read the current fee from the RPC (eth_baseFee, eth_gasPrice, eth_feeHistory or eth_maxPriorityFeePerGas) instead of hardcoding it.",
    sources: [SOURCES.fees],
  },
  "base-fee-per-gas-bound": {
    id: "base-fee-per-gas-bound",
    severity: "info",
    title: "Block header baseFeePerGas is a worst-case bound since Helicon",
    advice: "Since Helicon, baseFeePerGas in a block header is an upper bound on the base fee charged when the block executes, not the realized price. Receipts report the realized effectiveGasPrice.",
    sources: [SOURCES.fees, SOURCES.cchainRpc],
  },
};

/** Exact C-Chain methods removed in v1.15.0. */
export const REMOVED_CCHAIN_METHODS = [
  "eth_accounts",
  "eth_coinbase",
  "eth_etherbase",
  "debug_dumpBlock",
  "debug_preimage",
  "debug_getBadBlocks",
  "debug_accountRange",
  "debug_storageRangeAt",
  "debug_getModifiedAccountsByNumber",
  "debug_getModifiedAccountsByHash",
  "debug_getAccessibleState",
];

export const REMOVED_NAMESPACES = ["admin", "warp", "personal"];

export const REMOVED_XP_METHODS = [
  "platform.getBalance",
  "platform.getStake",
  "avm.getBalance",
  "avm.getAllBalances",
  "avm.getTxStatus",
];

/** Default public-RPC eth_getLogs block-range cap used by the log rules. */
export const DEFAULT_MAX_LOG_RANGE = 100;
