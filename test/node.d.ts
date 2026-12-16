// The little of Node that the tests use (the project has no @types/node).
declare module 'node:child_process' {
  export function execFileSync(file: string, args?: string[], options?: { encoding?: 'utf8'; stdio?: string[] }): string;
}
