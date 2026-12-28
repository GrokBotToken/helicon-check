import { type Severity } from "./rules.js";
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
export declare function scanContent(content: string, file: string, opts?: ScanOptions): Finding[];
export declare function listFiles(root: string, markdown: boolean): string[];
export declare function scanPath(root: string, opts?: ScanOptions): ScanResult;
