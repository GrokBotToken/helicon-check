import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { scanPath, scanContent } from "../dist/scan.js";
import { chunkBlockRange } from "../dist/logs.js";
import { RULES } from "../dist/rules.js";
import { main } from "../dist/cli.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const fx = (p) => join(root, "fixtures", p);

function run(args) {
  let out = "";
  let err = "";
  const code = main(args, { stdout: (s) => (out += s), stderr: (s) => (err += s) });
  return { code, out, err };
}

const at = (result, file, line) => result.findings.filter((f) => f.file === file && f.line === line);

test("bad fixtures: removed C-Chain methods and namespaces are errors", () => {
  const r = scanPath(fx("bad"));
  const ts = r.findings.filter((f) => f.file === "removed-methods.ts");
  assert.deepEqual(
    ts.map((f) => [f.line, f.rule]),
    [
      [7, "removed-cchain-method"],
      [11, "removed-cchain-method"],
      [15, "removed-cchain-method"],
      [19, "removed-atomic-tx-status"],
      [25, "removed-xp-method"],
      [30, "removed-cchain-namespace"],
    ],
  );
  assert.ok(ts.every((f) => f.severity === "error"));
});

test("bad fixtures: python removed methods, wide get_logs range, baseFeePerGas info", () => {
  const r = scanPath(fx("bad"));
  assert.equal(at(r, "python_client.py", 5)[0].rule, "removed-cchain-method");
  assert.equal(at(r, "python_client.py", 9)[0].rule, "removed-xp-method");
  assert.equal(at(r, "python_client.py", 12)[0].rule, "log-range-limit");
  const info = at(r, "python_client.py", 15)[0];
  assert.equal(info.rule, "base-fee-per-gas-bound");
  assert.equal(info.severity, "info");
  // the python comment on line 8 names a removed method but is a comment
  assert.equal(at(r, "python_client.py", 8).length, 0);
});

test("bad fixtures: lookback constant, fixed range, unbounded range, hardcoded gas price", () => {
  const r = scanPath(fx("bad"));
  assert.match(at(r, "logs-and-fees.js", 9)[0].message, /looks back 2000 blocks/);
  assert.match(at(r, "logs-and-fees.js", 12)[0].message, /covers 4001 blocks/);
  assert.equal(at(r, "logs-and-fees.js", 13)[0].rule, "log-range-unbounded");
  assert.match(at(r, "logs-and-fees.js", 20)[0].message, /225000000000 wei/);
});

test("bad fixtures: markdown mention of removed methods is flagged", () => {
  const r = scanPath(fx("bad"));
  const md = r.findings.filter((f) => f.file === "notes.md");
  assert.deepEqual(md.map((f) => f.rule).sort(), ["removed-cchain-method", "removed-cchain-namespace"]);
});

test("bad fixtures: totals", () => {
  const r = scanPath(fx("bad"));
  assert.equal(r.filesScanned, 4);
  assert.deepEqual(r.counts, { error: 10, warning: 5, info: 1 });
});

test("good fixtures: no findings", () => {
  const r = scanPath(fx("good"));
  assert.equal(r.filesScanned, 3);
  assert.deepEqual(r.findings, []);
});

test("comments are not scanned in code", () => {
  const src = [
    "// provider.send('eth_accounts', [])",
    "/* debug_dumpBlock */",
    "/*",
    "  personal_unlockAccount",
    "*/",
    "const ok = 1; // eth_coinbase",
  ].join("\n");
  assert.deepEqual(scanContent(src, "a.ts"), []);
  assert.deepEqual(scanContent("# avm.getTxStatus\nx = 1\n", "a.py"), []);
});

test("identifiers that merely start with a removed namespace are not flagged", () => {
  assert.deepEqual(scanContent("const admin_key = 1;\nlet personal_note = 2;\nwarp_total = 3\n", "a.js"), []);
  assert.equal(scanContent('rpc("personal_unlockAccount")', "a.js").length, 1);
  assert.equal(scanContent("personal_unlockAccount()", "a.js").length, 1);
});

test("method names inside longer identifiers are not flagged", () => {
  assert.deepEqual(scanContent("const my_eth_accounts_cache = [];", "a.js"), []);
});

test("markdown lines that say a method was removed are not flagged", () => {
  assert.deepEqual(scanContent("Helicon removed eth_accounts and admin_peers.", "a.md"), []);
  assert.equal(scanContent("Call eth_accounts to list accounts.", "a.md").length, 1);
});

test("--no-markdown skips markdown files", () => {
  const withMd = scanPath(fx("bad"));
  const noMd = scanPath(fx("bad"), { markdown: false });
  assert.equal(withMd.filesScanned - noMd.filesScanned, 1);
  assert.equal(noMd.findings.filter((f) => f.file.endsWith(".md")).length, 0);
});

test("log ranges: hex, decimal strings, and exact boundary", () => {
  const hex = scanContent('await p.send("eth_getLogs", [{ fromBlock: "0x1", toBlock: "0x65" }]);', "a.js");
  assert.equal(hex.length, 1);
  assert.match(hex[0].message, /covers 101 blocks/);
  const exact = scanContent('await p.send("eth_getLogs", [{ fromBlock: "0x1", toBlock: "0x64" }]);', "a.js");
  assert.equal(exact.length, 0);
  const str = scanContent("logs = w3.eth.get_logs({'fromBlock': '100', 'toBlock': '150'})", "a.py");
  assert.equal(str.length, 0);
});

test("log ranges: custom limit", () => {
  const src = "await c.getLogs({ fromBlock: 10n, toBlock: 200n });";
  assert.equal(scanContent(src, "a.ts").length, 1);
  assert.equal(scanContent(src, "a.ts", { maxLogRange: 2048 }).length, 0);
});

test("log ranges: earliest to latest is unbounded; blockHash queries are skipped", () => {
  const e = scanContent('await c.getLogs({ fromBlock: "earliest", toBlock: "latest" });', "a.ts");
  assert.equal(e[0].rule, "log-range-unbounded");
  const h = scanContent('await c.getLogs({ blockHash: "0x1", fromBlock: 0 });', "a.ts");
  assert.equal(h.length, 0);
});

test("log ranges: lookback written inline", () => {
  const r = scanContent("const logs = await c.getLogs({ fromBlock: head - 2000, toBlock: head });", "a.js");
  assert.equal(r.length, 1);
  assert.match(r[0].message, /looks back 2000 blocks/);
  const ok = scanContent("const logs = await c.getLogs({ fromBlock: head - 50, toBlock: head });", "a.js");
  assert.equal(ok.length, 0);
});

test("hardcoded gas price: gwei helpers and zero are handled", () => {
  const g = scanContent("const tx = { maxFeePerGas: parseGwei('30') };", "a.ts");
  assert.equal(g.length, 1);
  assert.match(g[0].message, /30 gwei/);
  assert.equal(scanContent("gasPrice: 0,", "a.js").length, 0);
  assert.equal(scanContent("const gasPrice = await provider.send('eth_gasPrice', []);", "a.js").length, 0);
});

test("baseFeePerGas in a genesis config set to null is not flagged", () => {
  assert.deepEqual(scanContent('{ "baseFeePerGas": null }', "genesis.json"), []);
  assert.equal(scanContent("const b = block.baseFeePerGas;", "a.ts")[0].severity, "info");
});

test("every finding carries at least one https source, and every rule has sources", () => {
  const r = scanPath(fx("bad"));
  for (const f of r.findings) {
    assert.ok(f.sources.length > 0, f.rule);
    for (const s of f.sources) assert.match(s, /^https:\/\//);
  }
  for (const rule of Object.values(RULES)) assert.ok(rule.sources.length > 0, rule.id);
});

test("chunkBlockRange splits into chunks of at most 100 blocks", () => {
  const chunks = chunkBlockRange(1n, 250n, 100);
  assert.deepEqual(chunks, [
    { fromBlock: 1n, toBlock: 100n },
    { fromBlock: 101n, toBlock: 200n },
    { fromBlock: 201n, toBlock: 250n },
  ]);
  for (const c of chunks) assert.ok(c.toBlock - c.fromBlock + 1n <= 100n);
  assert.deepEqual(chunkBlockRange(5, 5), [{ fromBlock: 5n, toBlock: 5n }]);
  assert.deepEqual(chunkBlockRange(10, 5), []);
  assert.throws(() => chunkBlockRange(1, 2, 0), RangeError);
});

test("CLI: exit 1 on errors by default, 0 when fail-on is none", () => {
  const bad = run([fx("bad")]);
  assert.equal(bad.code, 1);
  assert.match(bad.out, /16 finding\(s\): 10 error, 5 warning, 1 info/);
  assert.equal(run([fx("bad"), "--fail-on", "none"]).code, 0);
  const good = run([fx("good")]);
  assert.equal(good.code, 0);
  assert.match(good.out, /0 finding\(s\)/);
});

test("CLI: json and markdown output", () => {
  const j = run([fx("bad"), "--json", "--fail-on", "none"]);
  const parsed = JSON.parse(j.out);
  assert.equal(parsed.tool, "helicon-check");
  assert.equal(parsed.findings.length, 16);
  assert.ok(parsed.findings[0].sources[0].startsWith("https://"));
  const m = run([fx("bad"), "--markdown", "--fail-on", "none"]);
  assert.match(m.out, /^# helicon-check report/);
  assert.match(m.out, /\| File \| Line \| Severity \| Rule \| Finding \|/);
});

test("CLI: usage errors exit 2", () => {
  assert.equal(run(["--bogus"]).code, 2);
  assert.equal(run(["does-not-exist-xyz"]).code, 2);
  assert.equal(run([fx("bad"), "--max-log-range", "0"]).code, 2);
  assert.equal(run(["--help"]).code, 0);
  const rules = run(["--rules"]);
  assert.equal(rules.code, 0);
  for (const id of Object.keys(RULES)) assert.ok(rules.out.includes(id), id);
});

test("CLI: --output writes the report to a file", () => {
  const dir = mkdtempSync(join(tmpdir(), "helicon-"));
  const file = join(dir, "report.json");
  const r = run([fx("good"), "--json", "--output", file]);
  assert.equal(r.code, 0);
  assert.equal(r.out, "");
  assert.equal(JSON.parse(readFileSync(file, "utf8")).findings.length, 0);
});

test("bin wrapper runs", () => {
  const p = spawnSync(process.execPath, [join(root, "bin", "helicon-check.mjs"), fx("good")], { encoding: "utf8" });
  assert.equal(p.status, 0);
  assert.match(p.stdout, /0 finding/);
});

test("GitHub Action: writes outputs and summary, fails on errors", () => {
  const dir = mkdtempSync(join(tmpdir(), "helicon-action-"));
  const output = join(dir, "output.txt");
  const summary = join(dir, "summary.md");
  const p = spawnSync(process.execPath, [join(root, "dist", "action.js")], {
    encoding: "utf8",
    env: { ...process.env, GITHUB_WORKSPACE: root, INPUT_PATH: "fixtures/bad", GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: summary },
  });
  assert.equal(p.status, 1);
  const o = readFileSync(output, "utf8");
  assert.match(o, /^errors=10$/m);
  assert.match(o, /^warnings=5$/m);
  assert.match(o, /^infos=1$/m);
  assert.match(o, /^findings=16$/m);
  assert.match(readFileSync(summary, "utf8"), /# helicon-check report/);
  assert.match(p.stdout, /::error file=removed-methods.ts,line=7/);
});

test("GitHub Action: clean path passes, fail-on warning fails on warnings", () => {
  const good = spawnSync(process.execPath, [join(root, "dist", "action.js")], {
    encoding: "utf8",
    env: { ...process.env, GITHUB_WORKSPACE: root, INPUT_PATH: "fixtures/good" },
  });
  assert.equal(good.status, 0);
  const dir = mkdtempSync(join(tmpdir(), "helicon-action-"));
  const warn = spawnSync(process.execPath, [join(root, "dist", "action.js")], {
    encoding: "utf8",
    env: { ...process.env, GITHUB_WORKSPACE: root, INPUT_PATH: "fixtures/bad/logs-and-fees.js", INPUT_FAIL_ON: "warning", GITHUB_OUTPUT: join(dir, "o") },
  });
  assert.equal(warn.status, 1);
  assert.ok(existsSync(join(dir, "o")));
});
