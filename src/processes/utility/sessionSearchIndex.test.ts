import { appendFileSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SessionSearchIndex, type SessionSearchResult } from './sessionSearchIndex';

let root: string;
let dbPath: string;
let index: SessionSearchIndex | null = null;

function messageLine(role: 'user' | 'assistant', text: string): string {
  return JSON.stringify({
    type: 'message',
    message: { role, content: [{ type: 'text', text }] },
  });
}

function writeSession(name: string, text: string): string {
  const path = join(root, name);
  writeFileSync(
    path,
    [
      JSON.stringify({ type: 'session', id: name, cwd: '/tmp' }),
      messageLine('user', text),
      messageLine('assistant', `reply to ${text}`),
    ].join('\n') + '\n',
  );
  return path;
}

async function searchUntilFinal(
  index: SessionSearchIndex,
  paths: string[] | null,
  query: string,
): Promise<SessionSearchResult> {
  let result = await index.search(paths, query);
  const deadline = Date.now() + 10_000;
  while (result.indexing && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 5));
    result = await index.search(null, query);
  }
  return result;
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'pigi-search-index-'));
  dbPath = join(root, 'index.sqlite');
});

afterEach(() => {
  index?.close();
  index = null;
  rmSync(root, { recursive: true, force: true });
});

describe('SessionSearchIndex', () => {
  it('returns the latest user/assistant match with context', async () => {
    const path = join(root, 'a.jsonl');
    writeFileSync(
      path,
      [
        JSON.stringify({ type: 'session', id: 'a', cwd: '/tmp' }),
        messageLine('user', 'first needle appears here'),
        JSON.stringify({
          type: 'message',
          message: {
            role: 'assistant',
            content: [
              { type: 'thinking', thinking: 'hidden needle' },
              { type: 'text', text: 'latest answer has NEEDLE inside' },
            ],
          },
        }),
        JSON.stringify({
          type: 'message',
          message: { role: 'toolResult', content: [{ type: 'text', text: 'tool needle' }] },
        }),
      ].join('\n') + '\n',
    );
    index = new SessionSearchIndex(dbPath);
    expect((await index.search([path], 'needle')).indexing).toBe(true);
    const hits = (await searchUntilFinal(index, null, 'needle')).hits;
    expect(hits).toEqual([
      {
        sessionPath: path,
        role: 'assistant',
        snippet: 'latest answer has NEEDLE inside',
      },
    ]);
  });

  it('matches punctuation, quotes, unicode and short fallback queries', async () => {
    const path = writeSession('special.jsonl', 'C++ programming');
    appendFileSync(path, messageLine('user', 'say "quoted" thing') + '\n');
    appendFileSync(path, messageLine('user', '学习性能优化') + '\n');
    appendFileSync(path, messageLine('user', 'İstanbul notes') + '\n');
    index = new SessionSearchIndex(dbPath);

    expect((await searchUntilFinal(index, [path], 'c++')).hits.length).toBe(1);
    expect((await searchUntilFinal(index, null, 'say "quoted"')).hits.length).toBe(1);
    expect((await searchUntilFinal(index, null, '性能')).hits.length).toBe(1);
    expect((await searchUntilFinal(index, null, 'i̇stanbul')).hits.length).toBe(1);
    expect((await searchUntilFinal(index, null, 'missing')).hits).toEqual([]);
    expect((await searchUntilFinal(index, null, '\u0000')).hits).toEqual([]);
    expect((await searchUntilFinal(index, null, 'OR OR')).hits).toEqual([]);
  });

  it('limits searching to the synced scope and refreshes hot files on demand', async () => {
    const first = writeSession('first.jsonl', 'alpha');
    const second = writeSession('second.jsonl', 'beta');
    index = new SessionSearchIndex(dbPath);

    expect((await searchUntilFinal(index, [first], 'beta')).hits).toEqual([]);
    expect((await searchUntilFinal(index, [first, second], 'beta')).hits.length).toBe(1);

    appendFileSync(first, messageLine('user', 'appended gamma') + '\n');
    expect((await index.search(null, 'gamma')).hits).toEqual([]);
    await new Promise((resolve) => setTimeout(resolve, 1100));
    expect((await searchUntilFinal(index, null, 'gamma')).hits.length).toBe(1);

    const db = new DatabaseSync(dbPath);
    try {
      const row = db
        .prepare('SELECT count(*) AS count FROM messages WHERE session_path = ?')
        .get(first);
      expect(row?.['count']).toBe(3);
    } finally {
      db.close();
    }
  });

  it('persists the index and recreates a corrupt database', async () => {
    const path = writeSession('persist.jsonl', 'persistent needle');
    index = new SessionSearchIndex(dbPath);
    expect((await searchUntilFinal(index, [path], 'needle')).hits.length).toBe(1);
    index.close();

    index = new SessionSearchIndex(dbPath);
    expect((await searchUntilFinal(index, [path], 'needle')).hits.length).toBe(1);
    index.close();

    writeFileSync(dbPath, 'not a sqlite database');
    index = new SessionSearchIndex(dbPath);
    expect((await searchUntilFinal(index, [path], 'needle')).hits.length).toBe(1);
  });

  it('caps results to the newest matching sessions', async () => {
    const paths: string[] = [];
    for (let index = 0; index < 205; index++) {
      const path = writeSession(`many-${index}.jsonl`, `sharedterm session ${index}`);
      paths.push(path);
    }
    index = new SessionSearchIndex(dbPath);
    const hits = (await searchUntilFinal(index, paths, 'sharedterm')).hits;
    expect(hits.length).toBe(200);
  });

  it('rebuilds when a session file is replaced by a larger one', async () => {
    const path = writeSession('replace.jsonl', 'oldterm');
    index = new SessionSearchIndex(dbPath);
    expect((await searchUntilFinal(index, [path], 'oldterm')).hits.length).toBe(1);

    const replacement = join(root, 'replacement.jsonl');
    writeFileSync(replacement, messageLine('user', 'newterm replacement body') + '\n');
    renameSync(replacement, path);
    await new Promise((resolve) => setTimeout(resolve, 1100));

    expect((await searchUntilFinal(index, null, 'newterm')).hits.length).toBe(1);
    expect((await searchUntilFinal(index, null, 'oldterm')).hits).toEqual([]);
  });

  it('rebuilds a version-matching database whose index was dropped', async () => {
    const path = writeSession('schema.jsonl', 'schema needle');
    index = new SessionSearchIndex(dbPath);
    expect((await searchUntilFinal(index, [path], 'needle')).hits.length).toBe(1);
    index.close();
    index = null;

    const db = new DatabaseSync(dbPath);
    db.exec('DROP INDEX messages_session_seq;');
    db.close();

    index = new SessionSearchIndex(dbPath);
    expect((await searchUntilFinal(index, [path], 'needle')).hits.length).toBe(1);
  });

  it('handles missing files and files that appear later when hot', async () => {
    const missing = join(root, 'later.jsonl');
    index = new SessionSearchIndex(dbPath);
    expect((await searchUntilFinal(index, [missing], 'later')).hits).toEqual([]);

    writeFileSync(missing, messageLine('user', 'later needle') + '\n');
    await new Promise((resolve) => setTimeout(resolve, 1100));
    expect((await searchUntilFinal(index, null, 'later')).hits.length).toBe(1);
  });
});
