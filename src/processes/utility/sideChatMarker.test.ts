import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { SIDE_CHAT_ENTRY_TYPE } from '../../shared/sideChat';
import { readSideChatInfo } from './sideChatMarker';

const directory = mkdtempSync(join(tmpdir(), 'pigi-sidechat-marker-'));
afterAll(() => rmSync(directory, { recursive: true, force: true }));

const PARENT = '/sessions/parent.jsonl';

function header(id: string): object {
  return { type: 'session', version: 3, id, parentSession: PARENT };
}

function marker(sessionId: string, index = 1): object {
  return {
    type: 'custom',
    customType: SIDE_CHAT_ENTRY_TYPE,
    timestamp: '2026-01-01T00:00:00.000Z',
    data: { version: 1, sessionId, parentSessionPath: PARENT, index },
  };
}

function message(text: string, timestamp = '2025-12-31T23:59:59.000Z'): object {
  return { type: 'message', timestamp, message: { role: 'user', content: text } };
}

function sessionFile(name: string, entries: object[]): string {
  const path = join(directory, `${name}.jsonl`);
  writeFileSync(path, entries.map((entry) => JSON.stringify(entry)).join('\n') + '\n');
  return path;
}

describe('readSideChatInfo', () => {
  it('finds a marker after copied history and returns its parent and index', async () => {
    const path = sessionFile('sidechat', [
      header('side-1'),
      message('copied one'),
      message('copied two'),
      marker('side-1', 2),
      message('own turn', '2026-01-01T00:00:01.000Z'),
    ]);
    expect(await readSideChatInfo({ path, id: 'side-1', parentSessionPath: PARENT })).toEqual({
      parentSessionPath: PARENT,
      index: 2,
      startedAt: '2026-01-01T00:00:00.000Z',
    });
  });

  it('rejects a copied marker from a fork of the side chat', async () => {
    const path = sessionFile('fork-sidechat', [
      header('side-2'),
      message('copied'),
      marker('side-1'),
      message('fork turn', '2026-01-01T00:00:01.000Z'),
    ]);
    expect(
      await readSideChatInfo({ path, id: 'side-2', parentSessionPath: PARENT }),
    ).toBeUndefined();
  });

  it('finds the marker across multiple tail chunks after a long side chat', async () => {
    const longTurns = Array.from({ length: 800 }, (_, i) => ({
      type: 'message',
      timestamp: `2026-01-02T00:00:${String(i % 60).padStart(2, '0')}.000Z`,
      message: { role: 'assistant', content: 'x'.repeat(128) },
    }));
    const path = sessionFile('long-sidechat', [
      header('side-long'),
      message('copied'),
      marker('side-long', 4),
      ...longTurns,
    ]);
    expect(
      await readSideChatInfo({ path, id: 'side-long', parentSessionPath: PARENT }),
    ).toMatchObject({ index: 4 });
  });

  it('is not fooled by a message mentioning the marker type', async () => {
    const path = sessionFile('mention', [
      header('side-3'),
      message(`about ${SIDE_CHAT_ENTRY_TYPE}`),
    ]);
    expect(
      await readSideChatInfo({ path, id: 'side-3', parentSessionPath: PARENT }),
    ).toBeUndefined();
  });

  it('finds a marker on the first line even when it starts with a chunk boundary', async () => {
    const path = join(directory, 'first-line.jsonl');
    writeFileSync(path, JSON.stringify(marker('side-5', 6)) + '\n');
    expect(await readSideChatInfo({ path, id: 'side-5', parentSessionPath: PARENT })).toMatchObject(
      { index: 6 },
    );
  });

  it('finds a marker appended after an earlier negative scan', async () => {
    const path = sessionFile('late-marker', [header('side-6'), message('copied')]);
    expect(
      await readSideChatInfo({ path, id: 'side-6', parentSessionPath: PARENT }),
    ).toBeUndefined();
    appendFileSync(path, JSON.stringify(marker('side-6', 7)) + '\n');
    expect(await readSideChatInfo({ path, id: 'side-6', parentSessionPath: PARENT })).toMatchObject(
      { index: 7 },
    );
  });

  it('resumes a partially written marker line from the cached remainder', async () => {
    const line = JSON.stringify(marker('side-9', 9));
    const path = join(directory, 'partial-marker.jsonl');
    writeFileSync(
      path,
      [header('side-9'), message('copied')].map((e) => JSON.stringify(e)).join('\n') +
        '\n' +
        line.slice(0, line.length / 2),
    );
    expect(
      await readSideChatInfo({ path, id: 'side-9', parentSessionPath: PARENT }),
    ).toBeUndefined();
    appendFileSync(path, line.slice(line.length / 2) + '\n');
    expect(await readSideChatInfo({ path, id: 'side-9', parentSessionPath: PARENT })).toMatchObject(
      { index: 9 },
    );
  });

  it('decodes a marker line whose UTF-8 path is split across a chunk boundary', async () => {
    const unicodeParent = '/sessions/\u4e2d\u6587-parent.jsonl';
    const markerLine = JSON.stringify({
      type: 'custom',
      customType: SIDE_CHAT_ENTRY_TYPE,
      timestamp: '2026-01-01T00:00:00.000Z',
      data: { version: 1, sessionId: 'side-utf8', parentSessionPath: unicodeParent, index: 8 },
    });
    const splitOffset = markerLine.indexOf('\u4e2d') + 1;
    const target = 64 * 1024 - splitOffset;
    const headerLine = JSON.stringify(header('side-utf8'));
    const emptyMessageLine = JSON.stringify({
      type: 'message',
      timestamp: '2025-12-31T23:59:59.000Z',
      message: { role: 'user', content: '' },
    });
    const baseBytes = Buffer.byteLength(headerLine) + 1 + Buffer.byteLength(emptyMessageLine);
    const filler = 'x'.repeat(target - baseBytes);
    const fillerLine = JSON.stringify({
      type: 'message',
      timestamp: '2025-12-31T23:59:59.000Z',
      message: { role: 'user', content: filler },
    });
    const path = join(directory, 'utf8-boundary.jsonl');
    writeFileSync(path, [headerLine, fillerLine, markerLine].join('\n') + '\n');
    expect(await readSideChatInfo({ path, id: 'side-utf8', parentSessionPath: PARENT })).toEqual({
      parentSessionPath: unicodeParent,
      index: 8,
      startedAt: '2026-01-01T00:00:00.000Z',
    });
  });

  it('skips sessions without a parent and unreadable files', async () => {
    const path = join(directory, 'missing.jsonl');
    expect(await readSideChatInfo({ path, id: 'side-4' })).toBeUndefined();
    expect(
      await readSideChatInfo({ path, id: 'side-4', parentSessionPath: PARENT }),
    ).toBeUndefined();
  });
});
