// The little of Node that the tests use (the project has no @types/node).
declare module 'node:child_process' {
  export function execFileSync(file: string, args?: string[], options?: { encoding?: 'utf8'; stdio?: string[] }): string;
}
declare module 'node:fs' {
  export function readFileSync(path: string, encoding: 'utf8'): string;
  export function readFileSync(path: string): Uint8Array;
  export function readdirSync(path: string, options?: { recursive?: boolean }): string[];
  export function existsSync(path: string): boolean;
}
