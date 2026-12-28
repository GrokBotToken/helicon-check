export type Severity = "error" | "warning" | "info";
export interface Rule {
    id: string;
    severity: Severity;
    title: string;
    /** What to do instead, only when a source says so. */
    advice: string;
    sources: string[];
}
export declare const SOURCES: {
    readonly v1150: "https://github.com/ava-labs/avalanchego/releases/tag/v1.15.0";
    readonly v1152: "https://github.com/ava-labs/avalanchego/releases/tag/v1.15.2";
    readonly v1154: "https://github.com/ava-labs/avalanchego/releases/tag/v1.15.4";
    readonly helicon: "https://docs.avax.network/docs/primary-network/helicon-upgrade";
    readonly fees: "https://docs.avax.network/docs/rpcs/other/guides/txn-fees";
    readonly cchainRpc: "https://docs.avax.network/docs/rpcs";
    readonly cchainConfig: "https://docs.avax.network/docs/nodes/chain-configs/primary-network/c-chain";
    readonly team1Guestbook: "https://github.com/avalancheteam1/workshops/blob/main/workshops/guestbook/en/README.md";
};
export declare const RULES: Record<string, Rule>;
/** Exact C-Chain methods removed in v1.15.0. */
export declare const REMOVED_CCHAIN_METHODS: string[];
export declare const REMOVED_NAMESPACES: string[];
export declare const REMOVED_XP_METHODS: string[];
/** Default public-RPC eth_getLogs block-range cap used by the log rules. */
export declare const DEFAULT_MAX_LOG_RANGE = 100;
