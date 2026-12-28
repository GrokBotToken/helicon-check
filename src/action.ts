import { appendFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { scanPath } from "./scan.js";
import { format, type Format } from "./report.js";
import { shouldFail } from "./cli.js";
import { DEFAULT_MAX_LOG_RANGE, type Severity } from "./rules.js";

// GitHub passes action inputs as INPUT_<NAME> with spaces replaced by underscores, upper-cased.
function input(name: string, env: NodeJS.ProcessEnv): string {
  // GitHub keeps hyphens in input env names (fail-on -> INPUT_FAIL-ON); accept an underscored form too.
  const key = "INPUT_" + name.replace(/ /g, "_").toUpperCase();
  const alt = key.replace(/-/g, "_");
  return (env[key] ?? env[alt] ?? "").trim();
}

export function runAction(env: NodeJS.ProcessEnv = process.env, log: (s: string) => void = (s) => process.stdout.write(s + "\n")): number {
  const workspace = env.GITHUB_WORKSPACE ?? process.cwd();
  const pathInput = input("path", env) || ".";
  const target = pathInput.startsWith("/") ? pathInput : join(workspace, pathInput);
  const fmtRaw = input("format", env) || "text";
  const fmt: Format = fmtRaw === "json" || fmtRaw === "markdown" ? fmtRaw : "text";
  const failRaw = input("fail-on", env) || "error";
  const failOn = (["error", "warning", "info", "none"].includes(failRaw) ? failRaw : "error") as Severity | "none";
  const rangeRaw = input("max-log-range", env);
  const maxLogRange = rangeRaw ? Number(rangeRaw) : DEFAULT_MAX_LOG_RANGE;
  const markdown = (input("markdown", env) || "true").toLowerCase() !== "false";

  if (!Number.isInteger(maxLogRange) || maxLogRange <= 0) {
    log(`::error::helicon-check: max-log-range must be a positive integer, got "${rangeRaw}"`);
    return 2;
  }
  if (!existsSync(target)) {
    log(`::error::helicon-check: path not found: ${pathInput}`);
    return 2;
  }

  const result = scanPath(target, { maxLogRange, markdown });
  result.root = pathInput;
  log(format(result, fmt).trimEnd());

  for (const f of result.findings) {
    const level = f.severity === "error" ? "error" : f.severity === "warning" ? "warning" : "notice";
    const msg = `${f.rule}: ${f.message} (${f.sources[0]})`.replace(/\r?\n/g, " ");
    log(`::${level} file=${f.file},line=${f.line},col=${f.column}::${msg}`);
  }

  if (env.GITHUB_OUTPUT) {
    appendFileSync(
      env.GITHUB_OUTPUT,
      [
        `errors=${result.counts.error}`,
        `warnings=${result.counts.warning}`,
        `infos=${result.counts.info}`,
        `findings=${result.findings.length}`,
        `files-scanned=${result.filesScanned}`,
        "",
      ].join("\n"),
    );
  }
  if (env.GITHUB_STEP_SUMMARY) {
    appendFileSync(env.GITHUB_STEP_SUMMARY, format(result, "markdown"));
  }
  return shouldFail(result.counts, failOn) ? 1 : 0;
}

if (process.argv[1] && /action\.js$/.test(process.argv[1])) {
  process.exitCode = runAction();
}
