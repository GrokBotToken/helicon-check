import { appendFileSync } from "node:fs";
import { type Format } from "./report.js";
import { type Severity } from "./rules.js";
export declare const VERSION = "0.1.0";
interface Args {
    path: string;
    format: Format;
    maxLogRange: number;
    failOn: Severity | "none";
    markdown: boolean;
    output?: string;
    rules: boolean;
    version: boolean;
    help: boolean;
}
export declare class UsageError extends Error {
}
export declare function parseArgs(argv: string[]): Args;
export declare function rulesText(): string;
export declare function shouldFail(counts: Record<Severity, number>, failOn: Severity | "none"): boolean;
export interface Io {
    stdout: (s: string) => void;
    stderr: (s: string) => void;
}
export declare function main(argv: string[], io?: Io): number;
export { appendFileSync };
