import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, extname, sep } from "node:path";
import {
  RULES,
  REMOVED_CCHAIN_METHODS,
  REMOVED_NAMESPACES,
  REMOVED_XP_METHODS,
  DEFAULT_MAX_LOG_RANGE,
  type Rule,
  type Severity,
} from "./rules.js";

export interface Finding {
  file: string;
  line: number;
  column: number;
  rule: string;
  severity: Severity;
  message: string;
  advice: string;
  sources: string[];
  excerpt: string;
}

export interface ScanOptions {
  /** eth_getLogs block-range cap to check against. Default 100. */
  maxLogRange?: number;
  /** Also scan Markdown files. Default true. */
  markdown?: boolean;
}

export interface ScanResult {
  root: string;
  filesScanned: number;
  maxLogRange: number;
  findings: Finding[];
  counts: Record<Severity, number>;
}

const CODE_EXT = new Set([".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx", ".mts", ".cts", ".py", ".json", ".jsonc"]);
const MD_EXT = new Set([".md", ".mdx"]);
const SKIP_DIRS = new Set([
  "node_modules", ".git", "dist", "build", "out", "coverage", ".next", "artifacts", "cache", "typechain", "typechain-types",
  "venv", ".venv", "__pycache__", "vendor",
]);
const MAX_FILE_BYTES = 2 * 1024 * 1024;

const HASH_COMMENT_EXT = new Set([".py"]);

interface Line {
  text: string;
  /** true when the whole line is a comment. */
  comment: boolean;
}

/** Split into lines and mark comment lines (and blank out trailing // comments in code). */
function prepareLines(content: string, ext: string): Line[] {
  const raw = content.split(/\r?\n/);
  const out: Line[] = [];
  let inBlock = false;
  const hash = HASH_COMMENT_EXT.has(ext);
  const slash = !hash && !MD_EXT.has(ext) && ext !== ".json";
  for (const original of raw) {
    let text = original;
    const t = original.trim();
    let comment = false;
    if (slash) {
      if (inBlock) {
        comment = true;
        const end = text.indexOf("*/");
        if (end >= 0) {
          inBlock = false;
          text = " ".repeat(end + 2) + text.slice(end + 2);
          comment = text.trim() === "";
        } else {
          text = "";
        }
      } else if (t.startsWith("/*")) {
        comment = true;
        if (!t.includes("*/")) inBlock = true;
        text = "";
      } else if (t.startsWith("//")) {
        comment = true;
        text = "";
      } else {
        // strip trailing line comment that is not inside a string (rough: preceded by whitespace or ;)
        const m = /(\s|;)\/\/(?![^"'`]*["'`]\s*$)/.exec(text);
        if (m && m.index !== undefined) {
          const before = text.slice(0, m.index);
          const quotes = (before.match(/["'`]/g) ?? []).length;
          if (quotes % 2 === 0) text = before;
        }
      }
    } else if (hash) {
      if (t.startsWith("#")) {
        comment = true;
        text = "";
      }
    }
    out.push({ text, comment });
  }
  return out;
}

function excerptOf(lines: string[], i: number): string {
  return (lines[i] ?? "").trim().slice(0, 200);
}

function makeFinding(rule: Rule, file: string, line: number, column: number, message: string, excerpt: string): Finding {
  return {
    file,
    line,
    column,
    rule: rule.id,
    severity: rule.severity,
    message,
    advice: rule.advice,
    sources: rule.sources,
    excerpt,
  };
}

const escapeRe = (s: string) => s.replace(/[.*+?^$()|[\]\\]/g, "\\$&");

const METHOD_PATTERNS: { re: RegExp; rule: string; label: (m: string) => string }[] = [
  ...REMOVED_CCHAIN_METHODS.map((name) => ({
    re: new RegExp(`(?<![A-Za-z0-9_])${escapeRe(name)}(?![A-Za-z0-9_])`, "g"),
    rule: "removed-cchain-method",
    label: (m: string) => `${m} was removed from the C-Chain RPC by Helicon (AvalancheGo v1.15.0).`,
  })),
  {
    re: new RegExp(`(?<![A-Za-z0-9_])(?:${REMOVED_NAMESPACES.join("|")})_[A-Za-z][A-Za-z0-9]*(?![A-Za-z0-9_])`, "g"),
    rule: "removed-cchain-namespace",
    label: (m: string) => `${m} is in a C-Chain RPC namespace removed by Helicon (AvalancheGo v1.15.0).`,
  },
  {
    re: /(?<![A-Za-z0-9_])avax\.getAtomicTxStatus(?![A-Za-z0-9_])/g,
    rule: "removed-atomic-tx-status",
    label: () => "avax.getAtomicTxStatus was deprecated in v1.15.0 and removed in AvalancheGo v1.15.2.",
  },
  ...REMOVED_XP_METHODS.map((name) => ({
    re: new RegExp(`(?<![A-Za-z0-9_])${escapeRe(name)}(?![A-Za-z0-9_])`, "g"),
    rule: "removed-xp-method",
    label: (m: string) => `${m} was removed in AvalancheGo v1.15.4.`,
  })),
];

// Namespace method names that are plain identifiers in other tools, e.g. just variables
// like admin_key, are only flagged when they look like RPC calls: quoted, or followed by "(".
function looksLikeRpcUse(line: string, index: number, name: string, rule: string): boolean {
  if (rule !== "removed-cchain-namespace") return true;
  const before = line[index - 1];
  const after = line.slice(index + name.length);
  const quoted = before === '"' || before === "'" || before === "`";
  return quoted || /^\s*\(/.test(after) || /^["'`]/.test(after);
}

function scanMethods(lines: Line[], raw: string[], file: string, isMarkdown: boolean, findings: Finding[]): void {
  lines.forEach((ln, i) => {
    if (ln.comment && !isMarkdown) return;
    // Docs often name a removed method to say it is gone; don't flag those mentions.
    if (isMarkdown && /\b(removed|deprecat\w*|no longer|dropped|unsupported|not served|fails?)\b/i.test(ln.text)) return;
    for (const p of METHOD_PATTERNS) {
      p.re.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = p.re.exec(ln.text)) !== null) {
        if (!looksLikeRpcUse(ln.text, m.index, m[0], p.rule)) continue;
        findings.push(makeFinding(RULES[p.rule]!, file, i + 1, m.index + 1, p.label(m[0]), excerptOf(raw, i)));
      }
    }
  });
}

const GAS_KEY = /(?<![A-Za-z0-9_])["']?(gasPrice|gas_price|maxFeePerGas|max_fee_per_gas|maxPriorityFeePerGas|max_priority_fee_per_gas)["']?\s*[:=]\s*/g;

function parseNumberLiteral(s: string): bigint | null {
  const t = s.replace(/_/g, "").replace(/^(\d+|0x[0-9a-fA-F]+)n$/, "$1");
  try {
    if (/^0x[0-9a-fA-F]+$/.test(t)) return BigInt(t);
    if (/^\d+$/.test(t)) return BigInt(t);
  } catch {
    return null;
  }
  return null;
}

function scanGas(lines: Line[], raw: string[], file: string, isMarkdown: boolean, findings: Finding[]): void {
  lines.forEach((ln, i) => {
    if (ln.comment && !isMarkdown) return;
    GAS_KEY.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = GAS_KEY.exec(ln.text)) !== null) {
      const rest = ln.text.slice(m.index + m[0].length);
      // numeric literal, optionally wrapped in BigInt(...), parseUnits/parseGwei(...), or quotes
      const lit = /^(?:BigInt\(|(?:ethers\.)?(?:utils\.)?parseUnits\(|(?:ethers\.)?(?:utils\.)?parseGwei\(|parseEther\()?\s*["']?(0x[0-9a-fA-F]+|[\d_]+(?:\.\d+)?)["']?\s*(n)?\s*(?:,\s*["']?(gwei|wei|nAVAX|ether)["']?\s*)?\)?/.exec(rest);
      if (!lit) continue;
      const numText = lit[1]!;
      const wrapper = rest.slice(0, rest.indexOf(numText));
      let wei: bigint | null = null;
      let unitNote = "wei";
      if (/parseGwei/.test(wrapper) || lit[3] === "gwei") {
        if (/^\d+$/.test(numText)) wei = BigInt(numText) * 1_000_000_000n;
        unitNote = "gwei";
      } else if (/parseUnits/.test(wrapper)) {
        continue; // unit unknown without evaluating the second argument reliably
      } else if (/parseEther/.test(wrapper) || lit[3] === "ether") {
        continue;
      } else {
        wei = parseNumberLiteral(numText);
      }
      if (wei === null || wei === 0n) continue;
      const shown = unitNote === "gwei" ? `${numText} gwei` : `${wei} wei`;
      findings.push(
        makeFinding(
          RULES["hardcoded-gas-price"]!,
          file,
          i + 1,
          m.index + 1,
          `${m[1]} is hardcoded to ${shown}.`,
          excerptOf(raw, i),
        ),
      );
    }
  });
}

function scanBaseFee(lines: Line[], raw: string[], file: string, ext: string, findings: Finding[]): void {
  const isMarkdown = MD_EXT.has(ext);
  lines.forEach((ln, i) => {
    if (ln.comment && !isMarkdown) return;
    const re = /(?<![A-Za-z0-9_])baseFeePerGas(?![A-Za-z0-9_])/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(ln.text)) !== null) {
      // Genesis/chain config files set an initial baseFeePerGas; that is not a header read.
      if (/baseFeePerGas["']?\s*:\s*(null|["']?0x0*["']?|0)\s*,?\s*\}?\s*,?\s*$/.test(ln.text.trim())) continue;
      findings.push(
        makeFinding(
          RULES["base-fee-per-gas-bound"]!,
          file,
          i + 1,
          m.index + 1,
          "Reads baseFeePerGas. Since Helicon this header field is a worst-case bound, not the realized price.",
          excerptOf(raw, i),
        ),
      );
    }
  });
}

// ---- eth_getLogs ranges ----

const LOG_CALL = /(?<![A-Za-z0-9_])(eth_getLogs|getLogs|get_logs|queryFilter|getContractEvents|createEventFilter|eth_newFilter)(?![A-Za-z0-9_])/;
const FROM_KEY = /(?<![A-Za-z0-9_])["']?(fromBlock|from_block|fromBlockNumber)["']?\s*[:=]\s*([^,}\)\n]+)/;
const TO_KEY = /(?<![A-Za-z0-9_])["']?(toBlock|to_block|toBlockNumber)["']?\s*[:=]\s*([^,}\)\n]+)/;

type BlockRef =
  | { kind: "num"; value: bigint }
  | { kind: "tag"; tag: string }
  | { kind: "minus"; base: string; offset: bigint }
  | { kind: "unknown" };

function collectConstants(lines: Line[]): Map<string, bigint> {
  const consts = new Map<string, bigint>();
  const re = /(?<![A-Za-z0-9_])(?:const|let|var)?\s*([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:BigInt\(\s*)?["']?(0x[0-9a-fA-F]+|\d[\d_]*)n?["']?\s*\)?\s*;?\s*$/;
  for (const ln of lines) {
    if (ln.comment) continue;
    const m = re.exec(ln.text.trim());
    if (m) {
      const v = parseNumberLiteral(m[2]!);
      if (v !== null) consts.set(m[1]!, v);
    }
  }
  // Python: NAME = 2000
  return consts;
}

function parseBlockRef(exprRaw: string, consts: Map<string, bigint>): BlockRef {
  let e = exprRaw.trim().replace(/,\s*$/, "");
  e = e.replace(/^(?:BigInt|int|hex)\(\s*(.*)\s*\)$/, "$1").trim();
  e = e.replace(/^["'`]|["'`]$/g, "").trim();
  const n = parseNumberLiteral(e);
  if (n !== null) return { kind: "num", value: n };
  if (/^(latest|pending|safe|finalized|earliest)$/.test(e)) return { kind: "tag", tag: e };
  if (consts.has(e)) return { kind: "num", value: consts.get(e)! };
  // Ternary, e.g. "tip > N ? tip - N : 0n": use the branch that looks back the most blocks.
  const q = e.indexOf("?");
  if (q >= 0) {
    const rest = e.slice(q + 1);
    const colon = rest.lastIndexOf(":");
    if (colon >= 0) {
      const branches = [parseBlockRef(rest.slice(0, colon), consts), parseBlockRef(rest.slice(colon + 1), consts)];
      const minus = branches.filter((b): b is { kind: "minus"; base: string; offset: bigint } => b.kind === "minus");
      if (minus.length) return minus.reduce((a, b) => (b.offset > a.offset ? b : a));
      return { kind: "unknown" };
    }
  }
  const minus = /^(.+?)\s*-\s*(?:BigInt\(\s*)?([A-Za-z_$][\w$]*|0x[0-9a-fA-F]+|\d[\d_]*)n?\s*\)?$/.exec(e);
  if (minus) {
    const offTok = minus[2]!;
    const off = parseNumberLiteral(offTok) ?? consts.get(offTok) ?? null;
    if (off !== null) return { kind: "minus", base: minus[1]!.trim(), offset: off };
  }
  return { kind: "unknown" };
}

function scanLogs(lines: Line[], raw: string[], file: string, maxRange: number, findings: Finding[]): void {
  const consts = collectConstants(lines);
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i]!;
    if (ln.comment) continue;
    const call = LOG_CALL.exec(ln.text);
    if (!call) continue;
    // Look at this line and the following lines of the call/filter object.
    let from: { ref: BlockRef; line: number; col: number } | null = null;
    let to: { ref: BlockRef; line: number } | null = null;
    let sawBlockHash = false;
    const end = Math.min(lines.length, i + 15);
    for (let j = i; j < end; j++) {
      const t = lines[j]!.text;
      if (j > i && LOG_CALL.test(t)) break;
      if (/blockHash|block_hash/.test(t)) sawBlockHash = true;
      const f = FROM_KEY.exec(t);
      if (f && !from) from = { ref: parseBlockRef(f[2]!, consts), line: j, col: f.index + 1 };
      const tt = TO_KEY.exec(t);
      if (tt && !to) to = { ref: parseBlockRef(tt[2]!, consts), line: j };
      if (from && to) break;
      // stop at the end of the statement if no keys were found within it
      if (j > i && /^\s*[\}\]\)]+;?\s*$/.test(t) && !from && !to) break;
    }
    if (sawBlockHash || !from) continue;
    const f = from.ref;
    const t = to?.ref ?? { kind: "tag", tag: "latest" }; // eth_getLogs defaults toBlock to latest
    const at = from.line;
    const report = (ruleId: string, msg: string) =>
      findings.push(makeFinding(RULES[ruleId]!, file, at + 1, from!.col, msg, excerptOf(raw, at)));

    if (f.kind === "num" && (f.value === 0n) ) {
      if (!(t.kind === "num" && t.value - f.value + 1n <= BigInt(maxRange))) {
        report("log-range-unbounded", `${call[1]} starts at block 0.`);
        continue;
      }
    }
    if (f.kind === "tag" && f.tag === "earliest") {
      report("log-range-unbounded", `${call[1]} starts at "earliest".`);
      continue;
    }
    if (f.kind === "num" && t.kind === "num") {
      const span = t.value - f.value + 1n;
      if (span > BigInt(maxRange)) report("log-range-limit", `${call[1]} covers ${span} blocks (${f.value} to ${t.value}), more than ${maxRange}.`);
      continue;
    }
    if (f.kind === "minus") {
      // from = X - N, to = X, latest, or another moving head: span is about N+1 blocks.
      const span = f.offset + 1n;
      if (span > BigInt(maxRange)) report("log-range-limit", `${call[1]} looks back ${f.offset} blocks (about ${span} blocks), more than ${maxRange}.`);
      continue;
    }
    if (f.kind === "num" && t.kind === "tag" && t.tag !== "earliest") {
      // fixed start, moving end: the range grows over time.
      report("log-range-limit", `${call[1]} starts at fixed block ${f.value} and ends at "${t.tag}", so the range grows over time and will exceed ${maxRange} blocks.`);
      continue;
    }
  }
}

export function scanContent(content: string, file: string, opts: ScanOptions = {}): Finding[] {
  const ext = extname(file).toLowerCase();
  const isMarkdown = MD_EXT.has(ext);
  const maxRange = opts.maxLogRange ?? DEFAULT_MAX_LOG_RANGE;
  const raw = content.split(/\r?\n/);
  const lines = prepareLines(content, ext);
  const findings: Finding[] = [];
  scanMethods(lines, raw, file, isMarkdown, findings);
  scanGas(lines, raw, file, isMarkdown, findings);
  scanBaseFee(lines, raw, file, ext, findings);
  if (!isMarkdown) scanLogs(lines, raw, file, maxRange, findings);
  findings.sort((a, b) => a.line - b.line || a.column - b.column || a.rule.localeCompare(b.rule));
  return findings;
}

function isScannable(name: string, markdown: boolean): boolean {
  const ext = extname(name).toLowerCase();
  if (CODE_EXT.has(ext)) return true;
  return markdown && MD_EXT.has(ext);
}

export function listFiles(root: string, markdown: boolean): string[] {
  const st = statSync(root);
  if (st.isFile()) return [root];
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const p = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name)) walk(p);
      } else if (entry.isFile() && isScannable(entry.name, markdown)) {
        if (/\.min\.js$/.test(entry.name)) continue;
        if (/^(package-lock\.json|pnpm-lock\.yaml)$/.test(entry.name)) continue;
        out.push(p);
      }
    }
  };
  walk(root);
  return out;
}

export function scanPath(root: string, opts: ScanOptions = {}): ScanResult {
  const markdown = opts.markdown ?? true;
  const maxLogRange = opts.maxLogRange ?? DEFAULT_MAX_LOG_RANGE;
  const files = listFiles(root, markdown);
  const findings: Finding[] = [];
  let scanned = 0;
  const rootIsFile = statSync(root).isFile();
  for (const f of files) {
    let content: string;
    try {
      if (statSync(f).size > MAX_FILE_BYTES) continue;
      content = readFileSync(f, "utf8");
    } catch {
      continue;
    }
    scanned++;
    const rel = rootIsFile ? f.split(sep).pop()! : relative(root, f).split(sep).join("/");
    findings.push(...scanContent(content, rel, { maxLogRange }));
  }
  const counts: Record<Severity, number> = { error: 0, warning: 0, info: 0 };
  for (const f of findings) counts[f.severity]++;
  return { root, filesScanned: scanned, maxLogRange, findings, counts };
}
