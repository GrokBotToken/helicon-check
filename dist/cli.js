import { existsSync, writeFileSync, appendFileSync } from "node:fs";
import { scanPath } from "./scan.js";
import { format } from "./report.js";
import { RULES, DEFAULT_MAX_LOG_RANGE } from "./rules.js";
export const VERSION = "0.1.0";
const HELP = `helicon-check ${VERSION} - read-only scan of Avalanche app code for changes from the Helicon upgrade and later releases.

Usage: helicon-check [path] [options]

  path                      File or directory to scan (default: current directory)

Options:
  --format <text|json|markdown>  Output format (default: text)
  --json                    Same as --format json
  --markdown                Same as --format markdown
  --max-log-range <n>       eth_getLogs block-range limit to check against (default: ${DEFAULT_MAX_LOG_RANGE})
  --fail-on <level>         Exit 1 when a finding is at least this severe: error, warning, info, none (default: error)
  --no-markdown             Do not scan .md/.mdx files
  --output <file>           Write the report to a file instead of stdout
  --rules                   List the rules and their sources, then exit
  --version                 Print the version
  --help                    Show this help

Exit codes: 0 = nothing at or above --fail-on, 1 = findings at or above --fail-on, 2 = usage or input error.
helicon-check only reads files. It never runs the scanned code and never makes network calls.
`;
export class UsageError extends Error {
}
export function parseArgs(argv) {
    const a = { path: ".", format: "text", maxLogRange: DEFAULT_MAX_LOG_RANGE, failOn: "error", markdown: true, rules: false, version: false, help: false };
    let pathSet = false;
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        const next = (name) => {
            const v = argv[++i];
            if (v === undefined)
                throw new UsageError(`${name} needs a value`);
            return v;
        };
        if (arg === "--help" || arg === "-h")
            a.help = true;
        else if (arg === "--version" || arg === "-v")
            a.version = true;
        else if (arg === "--json")
            a.format = "json";
        else if (arg === "--markdown")
            a.format = "markdown";
        else if (arg === "--rules")
            a.rules = true;
        else if (arg === "--no-markdown")
            a.markdown = false;
        else if (arg === "--format" || arg.startsWith("--format=")) {
            const v = arg.includes("=") ? arg.slice(9) : next("--format");
            if (v !== "text" && v !== "json" && v !== "markdown")
                throw new UsageError(`--format must be text, json or markdown`);
            a.format = v;
        }
        else if (arg === "--max-log-range" || arg.startsWith("--max-log-range=")) {
            const v = arg.includes("=") ? arg.slice(16) : next("--max-log-range");
            const n = Number(v);
            if (!Number.isInteger(n) || n <= 0)
                throw new UsageError("--max-log-range must be a positive integer");
            a.maxLogRange = n;
        }
        else if (arg === "--fail-on" || arg.startsWith("--fail-on=")) {
            const v = arg.includes("=") ? arg.slice(10) : next("--fail-on");
            if (v !== "error" && v !== "warning" && v !== "info" && v !== "none")
                throw new UsageError("--fail-on must be error, warning, info or none");
            a.failOn = v;
        }
        else if (arg === "--output" || arg.startsWith("--output=")) {
            a.output = arg.includes("=") ? arg.slice(9) : next("--output");
        }
        else if (arg.startsWith("-")) {
            throw new UsageError(`unknown option ${arg}`);
        }
        else if (!pathSet) {
            a.path = arg;
            pathSet = true;
        }
        else {
            throw new UsageError(`unexpected argument ${arg}`);
        }
    }
    return a;
}
export function rulesText() {
    const out = [];
    for (const r of Object.values(RULES)) {
        out.push(`${r.id} [${r.severity}] - ${r.title}`);
        out.push(`  ${r.advice}`);
        for (const s of r.sources)
            out.push(`  source: ${s}`);
        out.push("");
    }
    return out.join("\n");
}
const RANK = { info: 1, warning: 2, error: 3 };
export function shouldFail(counts, failOn) {
    if (failOn === "none")
        return false;
    return Object.keys(counts).some((s) => RANK[s] >= RANK[failOn] && counts[s] > 0);
}
export function main(argv, io = { stdout: (s) => process.stdout.write(s), stderr: (s) => process.stderr.write(s) }) {
    let args;
    try {
        args = parseArgs(argv);
    }
    catch (e) {
        io.stderr(`helicon-check: ${e.message}\n\n${HELP}`);
        return 2;
    }
    if (args.help) {
        io.stdout(HELP);
        return 0;
    }
    if (args.version) {
        io.stdout(VERSION + "\n");
        return 0;
    }
    if (args.rules) {
        io.stdout(rulesText());
        return 0;
    }
    if (!existsSync(args.path)) {
        io.stderr(`helicon-check: path not found: ${args.path}\n`);
        return 2;
    }
    const result = scanPath(args.path, { maxLogRange: args.maxLogRange, markdown: args.markdown });
    const text = format(result, args.format);
    if (args.output)
        writeFileSync(args.output, text);
    else
        io.stdout(text);
    return shouldFail(result.counts, args.failOn) ? 1 : 0;
}
export { appendFileSync };
