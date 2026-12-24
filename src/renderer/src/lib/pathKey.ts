/**
 * A path's identity for lookups. Windows paths are case-insensitive, so
 * `C:\Users\me\x.jsonl` and `c:\users\me\X.jsonl` are the same file; POSIX
 * paths are compared as they are.
 */
export function pathKey(path: string): string {
  return /^[a-zA-Z]:[\\/]|^\\\\/.test(path) ? path.toLowerCase() : path;
}
