import { open } from 'node:fs/promises';
import { SIDE_CHAT_ENTRY_TYPE, type SideChatInfo } from '../../shared/sideChat';

interface SessionFile {
  path: string;
  id: string;
  parentSessionPath?: string;
}

interface NegativeScan {
  dev: number;
  ino: number;
  offset: number;
  remainder: Buffer;
}

const infoByPath = new Map<string, SideChatInfo>();
const negativeScanByPath = new Map<string, NegativeScan>();

function parseMarkerLine(line: string, sessionId: string): SideChatInfo | undefined {
  let entry: unknown;
  try {
    entry = JSON.parse(line);
  } catch {
    return undefined;
  }
  if (typeof entry !== 'object' || entry === null) return undefined;
  if (Reflect.get(entry, 'customType') !== SIDE_CHAT_ENTRY_TYPE) return undefined;
  const data: unknown = Reflect.get(entry, 'data');
  if (typeof data !== 'object' || data === null) return undefined;
  if (Reflect.get(data, 'sessionId') !== sessionId) return undefined;
  const parentSessionPath: unknown = Reflect.get(data, 'parentSessionPath');
  const index: unknown = Reflect.get(data, 'index');
  if (typeof parentSessionPath !== 'string' || typeof index !== 'number') return undefined;
  const timestamp: unknown = Reflect.get(entry, 'timestamp');
  const startedAt =
    typeof timestamp === 'string'
      ? timestamp
      : typeof timestamp === 'number'
        ? new Date(timestamp).toISOString()
        : new Date(0).toISOString();
  return { parentSessionPath, index, startedAt };
}

const CHUNK_SIZE = 64 * 1024;
const NEWLINE = 0x0a;

/**
 * Read a session's side-chat marker. The marker is appended after a fork's
 * copied history; missing markers are cached with the scanned byte offset so
 * subsequent session lists only read bytes appended since the last check.
 */
export async function readSideChatInfo(session: SessionFile): Promise<SideChatInfo | undefined> {
  if (!session.parentSessionPath) return undefined;
  const cached = infoByPath.get(session.path);
  if (cached) return cached;

  try {
    const handle = await open(session.path, 'r');
    try {
      const stats = await handle.stat();
      const previous = negativeScanByPath.get(session.path);
      const resume =
        previous &&
        previous.dev === stats.dev &&
        previous.ino === stats.ino &&
        stats.size >= previous.offset
          ? previous
          : undefined;
      let position = resume?.offset ?? 0;
      let pending = resume?.remainder ?? Buffer.alloc(0);
      const buffer = Buffer.alloc(CHUNK_SIZE);

      while (position < stats.size) {
        const length = Math.min(CHUNK_SIZE, stats.size - position);
        const { bytesRead } = await handle.read(buffer, 0, length, position);
        if (bytesRead <= 0) break;
        position += bytesRead;
        const chunk = buffer.subarray(0, bytesRead);
        const combined = pending.length > 0 ? Buffer.concat([pending, chunk]) : Buffer.from(chunk);
        let start = 0;
        let newline = combined.indexOf(NEWLINE, start);
        while (newline !== -1) {
          const line = combined.subarray(start, newline);
          if (line.includes(SIDE_CHAT_ENTRY_TYPE)) {
            const info = parseMarkerLine(line.toString('utf8'), session.id);
            if (info) {
              infoByPath.set(session.path, info);
              negativeScanByPath.delete(session.path);
              return info;
            }
          }
          start = newline + 1;
          newline = combined.indexOf(NEWLINE, start);
        }
        pending = Buffer.from(combined.subarray(start));
      }

      if (pending.includes(SIDE_CHAT_ENTRY_TYPE)) {
        const info = parseMarkerLine(pending.toString('utf8'), session.id);
        if (info) {
          infoByPath.set(session.path, info);
          negativeScanByPath.delete(session.path);
          return info;
        }
      }
      negativeScanByPath.set(session.path, {
        dev: stats.dev,
        ino: stats.ino,
        offset: position,
        remainder: pending,
      });
      return undefined;
    } finally {
      await handle.close();
    }
  } catch {
    return undefined;
  }
}
