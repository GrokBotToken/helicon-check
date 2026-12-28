import { RULES } from "./rules.js";
import type { ScanResult, Finding } from "./scan.js";

export type Format = "text" | "json" | "markdown";

export function formatJson(result: ScanResult): string {
  return JSON.stringify(
    {
      tool: "helicon-check",
      root: result.root,
      filesScanned: result.filesScanned,
      maxLogRange: result.maxLogRange,
      counts: result.counts,
      findings: result.findings,
    },
    null,
    2,
  ) + "\n";
}

export function formatText(result: ScanResult): string {
  const out: string[] = [];
  out.push(`helicon-check: scanned ${result.filesScanned} file(s) in ${result.root} (eth_getLogs range limit: ${result.maxLogRange} blocks)`);
  for (const f of result.findings) {
    out.push("");
    out.push(`${f.file}:${f.line}:${f.column}  ${f.severity}  ${f.rule}`);
    out.push(`  ${f.message}`);
    out.push(`  > ${f.excerpt}`);
    out.push(`  fix: ${f.advice}`);
    out.push(`  source: ${f.sources.join(" , ")}`);
  }
  out.push("");
  out.push(`${result.findings.length} finding(s): ${result.counts.error} error, ${result.counts.warning} warning, ${result.counts.info} info`);
  return out.join("\n") + "\n";
}

const mdEscape = (s: string) => s.replace(/\|/g, "\\|").replace(/\n/g, " ");

export function formatMarkdown(result: ScanResult): string {
  const out: string[] = [];
  out.push(`# helicon-check report`);
  out.push("");
  out.push(`- Scanned: ${result.filesScanned} file(s) in \`${result.root}\``);
  out.push(`- eth_getLogs range limit checked: ${result.maxLogRange} blocks`);
  out.push(`- Findings: ${result.findings.length} (${result.counts.error} error, ${result.counts.warning} warning, ${result.counts.info} info)`);
  out.push("");
  if (result.findings.length === 0) {
    out.push("No findings.");
  } else {
    out.push("| File | Line | Severity | Rule | Finding |");
    out.push("| --- | --- | --- | --- | --- |");
    for (const f of result.findings) {
      out.push(`| \`${mdEscape(f.file)}\` | ${f.line} | ${f.severity} | ${f.rule} | ${mdEscape(f.message)} |`);
    }
    out.push("");
    out.push("## Rules hit");
    out.push("");
    const hit = [...new Set(result.findings.map((f: Finding) => f.rule))];
    for (const id of hit) {
      const r = RULES[id]!;
      out.push(`- **${id}** (${r.severity}): ${r.advice} Source: ${r.sources.join(", ")}`);
    }
  }
  return out.join("\n") + "\n";
}

export function format(result: ScanResult, fmt: Format): string {
  if (fmt === "json") return formatJson(result);
  if (fmt === "markdown") return formatMarkdown(result);
  return formatText(result);
}
