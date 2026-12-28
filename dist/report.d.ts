import type { ScanResult } from "./scan.js";
export type Format = "text" | "json" | "markdown";
export declare function formatJson(result: ScanResult): string;
export declare function formatText(result: ScanResult): string;
export declare function formatMarkdown(result: ScanResult): string;
export declare function format(result: ScanResult, fmt: Format): string;
