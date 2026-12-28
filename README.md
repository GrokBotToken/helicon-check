# helicon-check

A read-only CLI and GitHub Action that scans Avalanche app code for things that broke or became risky after the **Helicon** upgrade (Fuji July 28, 2026; Mainnet September 22, 2026) and the AvalancheGo releases after it.

It reads JavaScript, TypeScript, Python, JSON and Markdown files. It never runs the scanned code, never connects to a node, and has **zero runtime dependencies** (Node 20+). MIT licensed.

## What it checks

| Rule | Severity | What it flags | Source |
| --- | --- | --- | --- |
| `removed-cchain-namespace` | error | Calls to methods in the C-Chain `admin`, `warp` and `personal` namespaces, removed in AvalancheGo v1.15.0. Only flagged when the name is quoted or called like a function, so variables such as `admin_key` are ignored. | [avalanchego v1.15.0 release notes](https://github.com/ava-labs/avalanchego/releases/tag/v1.15.0), [Helicon Upgrade](https://docs.avax.network/docs/primary-network/helicon-upgrade) |
| `removed-cchain-method` | error | `eth_accounts`, `eth_coinbase`, `eth_etherbase`, and the removed `debug` methods: `debug_dumpBlock`, `debug_preimage`, `debug_getBadBlocks`, `debug_accountRange`, `debug_storageRangeAt`, `debug_getModifiedAccountsByNumber`, `debug_getModifiedAccountsByHash`, `debug_getAccessibleState`. | [avalanchego v1.15.0 release notes](https://github.com/ava-labs/avalanchego/releases/tag/v1.15.0) |
| `removed-atomic-tx-status` | error | `avax.getAtomicTxStatus`, deprecated in v1.15.0 and removed in v1.15.2. Use `avax.getAtomicTx`. | [v1.15.2](https://github.com/ava-labs/avalanchego/releases/tag/v1.15.2), [v1.15.0](https://github.com/ava-labs/avalanchego/releases/tag/v1.15.0), [Helicon Upgrade](https://docs.avax.network/docs/primary-network/helicon-upgrade) |
| `removed-xp-method` | error | `platform.getBalance`, `platform.getStake`, `avm.getBalance`, `avm.getAllBalances`, `avm.getTxStatus`, removed in AvalancheGo v1.15.4 (Dec 8, 2026). The release notes name no replacement. | [avalanchego v1.15.4 release notes](https://github.com/ava-labs/avalanchego/releases/tag/v1.15.4) |
| `log-range-limit` | warning | An `eth_getLogs` / `getLogs` / `get_logs` / `queryFilter` / `getContractEvents` query whose block range is larger than 100 blocks (fixed ranges, or a lookback like `tip - 2000n`, including a lookback stored in a constant), or a fixed start with a moving end. Change the limit with `--max-log-range`. | [Team1 guestbook workshop](https://github.com/avalancheteam1/workshops/blob/main/workshops/guestbook/en/README.md) ("The public Fuji RPC now caps `eth_getLogs` at 100 blocks (checked on 2026-12-09)"), [C-Chain configs](https://docs.avax.network/docs/nodes/chain-configs/primary-network/c-chain) (`api-max-blocks-per-request`, node default 0 = no limit) |
| `log-range-unbounded` | warning | A log query that starts at block 0 or `"earliest"` and is not bounded to a small range. | same as above |
| `hardcoded-gas-price` | warning | A numeric literal assigned to `gasPrice`, `maxFeePerGas` or `maxPriorityFeePerGas`. Since Helicon (ACP-283) the minimum gas price is set by validator vote and can change, so fees should be read from the RPC. | [Transaction Fees](https://docs.avax.network/docs/rpcs/other/guides/txn-fees) |
| `base-fee-per-gas-bound` | info | A read of `baseFeePerGas`. Since Helicon the block header field is a worst-case bound, not the realized price. Genesis files that set `"baseFeePerGas": null` are ignored. | [Transaction Fees](https://docs.avax.network/docs/rpcs/other/guides/txn-fees), [C-Chain RPC](https://docs.avax.network/docs/rpcs) |

`helicon-check --rules` prints the same list with sources.

Public RPC check, Dec 28, 2026: a read-only `eth_getLogs` against `https://api.avax-test.network/ext/bc/C/rpc` and `https://api.avax.network/ext/bc/C/rpc` succeeded for 100 blocks and failed for 101 blocks with `block range too large: total block range in this request exceeds the maximum of 100 blocks`. So on that day the public Mainnet RPC had the same 100-block cap as Fuji. Other RPC providers can set different limits.

### Not checked

- **Gas limits and ACP-194.** Since Helicon, gas charged is `max(gasUsed, gasLimit / 2)`, so a gas limit more than twice the actual usage costs extra ([Transaction Fees](https://docs.avax.network/docs/rpcs/other/guides/txn-fees)). Whether a limit is too high depends on actual usage, which a text scan cannot know, so there is no rule for it.
- **Block tag meaning.** Since Helicon, `latest` and `pending` are the last executed block and `safe` and `finalized` are the last settled block ([v1.15.0](https://github.com/ava-labs/avalanchego/releases/tag/v1.15.0)). Using a tag is not itself an error, so it is not flagged.

## Usage

```sh
git clone https://github.com/GrokBotToken/helicon-check.git
cd helicon-check
node bin/helicon-check.mjs /path/to/your-avalanche-app
```

No install step is needed; the compiled JavaScript is committed in `dist/`. To rebuild from the TypeScript sources: `npm install && npm run build`.

```
helicon-check [path] [--format text|json|markdown] [--max-log-range <n>]
              [--fail-on error|warning|info|none] [--no-markdown] [--output <file>]
              [--rules] [--version] [--help]
```

Exit codes: `0` nothing at or above `--fail-on` (default `error`), `1` findings at or above it, `2` usage or input error.

Each finding prints the file and line, severity, rule, the source line, what to do, and the source URL.

### Library

```js
import { scanPath, chunkBlockRange } from "./dist/index.js";

const result = scanPath("./my-app");
console.log(result.counts);

// Split a log query into chunks of at most 100 blocks.
for (const { fromBlock, toBlock } of chunkBlockRange(tip - 2000n, tip)) {
  // await client.getLogs({ address, fromBlock, toBlock }) and collect the results
}
```

## GitHub Action

```yaml
- uses: GrokBotToken/helicon-check@main
  with:
    path: .
    fail-on: error        # error | warning | info | none
    max-log-range: '100'
```

Inputs: `path`, `format`, `fail-on`, `max-log-range`, `markdown`. Outputs: `errors`, `warnings`, `infos`, `findings`, `files-scanned`. Findings are also written as workflow annotations and a Markdown job summary. See [`.github/workflows/example.yml`](.github/workflows/example.yml).

## Scans of public repositories

Saved in [`examples/reports/`](examples/reports/) (text and JSON), from read-only shallow clones on Dec 28, 2026.

| Repository | Commit | Files | Findings |
| --- | --- | --- | --- |
| [ahmedali8/avalancheteam1-builders-brunch-workshops](https://github.com/ahmedali8/avalancheteam1-builders-brunch-workshops) | `4735d34` | 31 | 1 warning: `packages/guestbook/app/app/components/Feed.tsx:56` looks back 2000 blocks with `getContractEvents`, over the 100-block public Fuji cap. This is the issue the Team1 guestbook workshop describes. |
| [avalancheteam1/workshops](https://github.com/avalancheteam1/workshops) | `33f3a9d` | 36 | 0. The guestbook README there describes the 2000-block scan, but the app code is in the external repo above. |
| [ava-labs/avalanchejs](https://github.com/ava-labs/avalanchejs) | `995034f` | 398 | 0. |
| [ava-labs/avalanche-smart-contract-quickstart](https://github.com/ava-labs/avalanche-smart-contract-quickstart) | `3ad93ab` | 14 | 5 warnings for hardcoded `gasPrice`: four `225000000000` entries in `hardhat.config.ts` and one `470000000000` in `scripts/example.js`. The repo was last committed in 2022. The `scripts/example.js` value is only used to estimate a fee for printing, not to send a transaction, so treat that one as a weak match. |

No scanned repository used a removed RPC method.

## Tests

```sh
node --test
```

26 tests, all passing (saved output: [`examples/test-output.txt`](examples/test-output.txt)). They cover each rule on bad fixtures (`fixtures/bad/`), clean good fixtures (`fixtures/good/`), comments, look-alike identifiers, Markdown mentions, hex and string block numbers, custom limits, `chunkBlockRange`, CLI exit codes and output formats, and the GitHub Action entry point.

## Limitations

- It is a text scan, not a parser. It finds method names and literal values written in the source. Calls built from variables, SDK helpers that hide the method name, and ranges computed at runtime are not seen.
- Log-range detection understands fixed numbers, hex values, `head - N` lookbacks, lookbacks stored in a numeric constant in the same file, and the `tip > N ? tip - N : 0` pattern. Other expressions are skipped.
- The 100-block limit is the public RPC cap. A private node or another provider may allow more; set `--max-log-range` to match.
- The hardcoded gas price rule flags any numeric literal, including ones used only for estimates, and does not judge whether the value is currently valid.
- Markdown is scanned for removed method names, except lines that say the method was removed, deprecated or no longer works.
- Comments in code are skipped. Scanning this repository itself reports its own test fixtures.

## License

MIT
