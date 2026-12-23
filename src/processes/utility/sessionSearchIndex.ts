import { chmodSync, createReadStream, mkdirSync, renameSync, rmSync } from 'node:fs';
import type { Stats } from 'node:fs';
import { open, stat } from 'node:fs/promises';
import { dirname } from 'node:path';
import { createInterface } from 'node:readline';
import { DatabaseSync, type StatementSync } from 'node:sqlite';
import type { SessionMessageHit } from '../../shared/ipcContract';
import {
  matchMessageText,
  parseSearchableMessage,
  type SearchableSessionMessage,
} from './sessionMessageSearch';

const SCHEMA_VERSION = 2;
const INDEX_READ_CONCURRENCY = 4;
const MAX_RETURNED_HITS = 200;
const SWEEP_INTERVAL_MS = 1000;
const SQLITE_CORRUPT = 11;
const SQLITE_NOTADB = 26;

const FTS_SEARCH_SQL = `
WITH latest AS (
  SELECT MAX(m.id) AS message_id
  FROM messages_fts
  JOIN messages m ON m.id = messages_fts.rowid
  JOIN active_paths a ON a.path = m.session_path
  WHERE messages_fts MATCH ? AND instr(m.text_lower, ?) > 0
  GROUP BY m.session_path
)
SELECT m.session_path AS session_path, m.role AS role, m.text AS text
FROM latest l
JOIN messages m ON m.id = l.message_id
JOIN sessions s ON s.path = m.session_path
ORDER BY s.mtime_ms DESC
LIMIT ${MAX_RETURNED_HITS}
`;

const SCAN_SEARCH_SQL = `
WITH latest AS (
  SELECT MAX(m.id) AS message_id
  FROM active_paths a
  CROSS JOIN messages m INDEXED BY messages_session_seq
  WHERE m.session_path = a.path AND instr(m.text_lower, ?) > 0
  GROUP BY m.session_path
)
SELECT m.session_path AS session_path, m.role AS role, m.text AS text
FROM latest l
JOIN messages m ON m.id = l.message_id
JOIN sessions s ON s.path = m.session_path
ORDER BY s.mtime_ms DESC
LIMIT ${MAX_RETURNED_HITS}
`;

interface PreparedStatements {
  selectSession: StatementSync;
  deleteMessages: StatementSync;
  insertMessage: StatementSync;
  upsertSession: StatementSync;
  deleteSession: StatementSync;
  clearActive: StatementSync;
  insertActive: StatementSync;
  deleteActive: StatementSync;
  ftsSearch: StatementSync;
  scanSearch: StatementSync;
}

interface IndexedSession {
  mtimeMs: number;
  size: number;
  indexedSize: number;
  messageCount: number;
  fileIdentity: string;
  headSample: string;
}

export interface SessionSearchResult {
  hits: SessionMessageHit[];
  indexing: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function errorCode(error: unknown): string | number | null {
  if (!isRecord(error)) return null;
  const code = error['code'];
  if (typeof code === 'string' || typeof code === 'number') return code;
  return null;
}

function sqliteErrorCode(error: unknown): number | null {
  if (!isRecord(error)) return null;
  const code = error['errcode'];
  return typeof code === 'number' ? code : null;
}

function isCorruptError(error: unknown): boolean {
  const code = sqliteErrorCode(error);
  if (code === SQLITE_CORRUPT || code === SQLITE_NOTADB) return true;
  const message = isRecord(error) && typeof error['message'] === 'string' ? error['message'] : '';
  return (
    message.includes('no such table') ||
    message.includes('no such column') ||
    message.includes('no such index') ||
    message.includes('malformed')
  );
}

function isMissingFileError(error: unknown): boolean {
  return errorCode(error) === 'ENOENT';
}

function hasControlCharacters(text: string): boolean {
  for (let index = 0; index < text.length; index++) {
    if (text.charCodeAt(index) <= 0x1f) return true;
  }
  return false;
}

function rowString(row: Record<string, unknown>, key: string): string | null {
  const value = row[key];
  return typeof value === 'string' ? value : null;
}

function rowNumber(row: Record<string, unknown>, key: string): number | null {
  const value = row[key];
  return typeof value === 'number' ? value : null;
}

function sameStringSet(left: ReadonlySet<string>, right: ReadonlySet<string>): boolean {
  if (left.size !== right.size) return false;
  for (const value of left) {
    if (!right.has(value)) return false;
  }
  return true;
}

interface FileEdges {
  headSample: string;
  endsWithNewline: boolean;
}

function fileIdentity(stats: Stats): string {
  return `${stats.dev}:${stats.ino}:${stats.birthtimeMs}`;
}

async function readFileEdges(path: string, size: number): Promise<FileEdges> {
  const handle = await open(path, 'r');
  try {
    if (size <= 0) return { headSample: '', endsWithNewline: false };
    const headLength = Math.min(64, size);
    const headBuffer = Buffer.alloc(headLength);
    const head = await handle.read(headBuffer, 0, headLength, 0);
    const lastBuffer = Buffer.alloc(1);
    const last = await handle.read(lastBuffer, 0, 1, size - 1);
    return {
      headSample: headBuffer.subarray(0, head.bytesRead).toString('base64'),
      endsWithNewline: last.bytesRead === 1 && lastBuffer[0] === 0x0a,
    };
  } finally {
    await handle.close();
  }
}

interface ReadMessagesResult {
  messages: SearchableSessionMessage[];
  headSample: string;
  endsWithNewline: boolean;
  stats: Stats;
}

async function readSearchableMessages(path: string, startOffset = 0): Promise<ReadMessagesResult> {
  const messages: SearchableSessionMessage[] = [];
  const lines = createInterface({
    input: createReadStream(path, { start: startOffset, encoding: 'utf8' }),
    crlfDelay: Infinity,
  });
  try {
    for await (const line of lines) {
      const message = parseSearchableMessage(line);
      if (message) messages.push(message);
    }
  } finally {
    lines.close();
  }
  const stats = await stat(path);
  const edges = await readFileEdges(path, stats.size);
  return { messages, headSample: edges.headSample, endsWithNewline: edges.endsWithNewline, stats };
}

function createSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE sessions (
      path TEXT PRIMARY KEY,
      mtime_ms REAL NOT NULL,
      size INTEGER NOT NULL,
      indexed_size INTEGER NOT NULL,
      message_count INTEGER NOT NULL,
      file_identity TEXT NOT NULL,
      head_sample TEXT NOT NULL
    ) STRICT;
    CREATE TABLE messages (
      id INTEGER PRIMARY KEY,
      session_path TEXT NOT NULL,
      seq INTEGER NOT NULL,
      role TEXT NOT NULL,
      text TEXT NOT NULL,
      text_lower TEXT NOT NULL
    ) STRICT;
    CREATE INDEX messages_session_seq ON messages(session_path, seq DESC);
    CREATE VIRTUAL TABLE messages_fts USING fts5(
      text_lower,
      content='messages',
      content_rowid='id',
      tokenize='trigram case_sensitive 1'
    );
    CREATE TRIGGER messages_ai AFTER INSERT ON messages BEGIN
      INSERT INTO messages_fts(rowid, text_lower) VALUES (new.id, new.text_lower);
    END;
    CREATE TRIGGER messages_ad AFTER DELETE ON messages BEGIN
      INSERT INTO messages_fts(messages_fts, rowid, text_lower)
      VALUES ('delete', old.id, old.text_lower);
    END;
    CREATE TRIGGER messages_au AFTER UPDATE ON messages BEGIN
      INSERT INTO messages_fts(messages_fts, rowid, text_lower)
      VALUES ('delete', old.id, old.text_lower);
      INSERT INTO messages_fts(rowid, text_lower) VALUES (new.id, new.text_lower);
    END;
  `);
}

function schemaIsComplete(db: DatabaseSync): boolean {
  const row = db
    .prepare(
      `SELECT count(*) AS count FROM sqlite_master
       WHERE (type = 'table' AND name IN ('sessions', 'messages', 'messages_fts'))
          OR (type = 'index' AND name = 'messages_session_seq')
          OR (type = 'trigger' AND name IN ('messages_ai', 'messages_ad', 'messages_au'))`,
    )
    .get();
  return rowNumber(row ?? {}, 'count') === 7;
}

function userVersion(db: DatabaseSync): number {
  const row = db.prepare('PRAGMA user_version').get();
  return rowNumber(row ?? {}, 'user_version') ?? 0;
}

function openDatabase(path: string): DatabaseSync {
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  try {
    try {
      chmodSync(path, 0o600);
    } catch {
      // Best-effort on filesystems that do not expose POSIX modes.
    }
    db.exec('PRAGMA busy_timeout = 5000;');
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA synchronous = NORMAL;');
    db.exec('PRAGMA temp_store = MEMORY;');
    db.exec('BEGIN IMMEDIATE;');
    try {
      let schemaValid = userVersion(db) === SCHEMA_VERSION && schemaIsComplete(db);
      if (schemaValid) {
        try {
          prepareStatements(db);
        } catch {
          schemaValid = false;
        }
      }
      if (!schemaValid) {
        db.exec(`
          DROP TRIGGER IF EXISTS messages_ai;
          DROP TRIGGER IF EXISTS messages_ad;
          DROP TRIGGER IF EXISTS messages_au;
          DROP TABLE IF EXISTS messages_fts;
          DROP TABLE IF EXISTS messages;
          DROP TABLE IF EXISTS sessions;
        `);
        createSchema(db);
        db.exec(`PRAGMA user_version = ${SCHEMA_VERSION};`);
      }
      db.exec('COMMIT;');
    } catch (error) {
      try {
        db.exec('ROLLBACK;');
      } catch {
        // The original schema error is the useful one.
      }
      throw error;
    }
    db.exec('CREATE TEMP TABLE IF NOT EXISTS active_paths(path TEXT PRIMARY KEY);');
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

function removeDatabaseFiles(path: string): void {
  for (const [index, candidate] of [path, `${path}-wal`, `${path}-shm`].entries()) {
    try {
      rmSync(candidate, { force: true });
    } catch {
      try {
        renameSync(candidate, `${candidate}.corrupt-${Date.now()}-${index}`);
      } catch {
        // If another process still holds the file, the next open reports it.
      }
    }
  }
}

function prepareStatements(db: DatabaseSync): PreparedStatements {
  return {
    selectSession: db.prepare(
      'SELECT mtime_ms, size, indexed_size, message_count, file_identity, head_sample FROM sessions WHERE path = ?',
    ),
    deleteMessages: db.prepare('DELETE FROM messages WHERE session_path = ?'),
    insertMessage: db.prepare(
      'INSERT INTO messages(session_path, seq, role, text, text_lower) VALUES (?, ?, ?, ?, ?)',
    ),
    upsertSession: db.prepare(`
      INSERT INTO sessions(
        path, mtime_ms, size, indexed_size, message_count, file_identity, head_sample
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(path) DO UPDATE SET
        mtime_ms = excluded.mtime_ms,
        size = excluded.size,
        indexed_size = excluded.indexed_size,
        message_count = excluded.message_count,
        file_identity = excluded.file_identity,
        head_sample = excluded.head_sample
    `),
    deleteSession: db.prepare('DELETE FROM sessions WHERE path = ?'),
    clearActive: db.prepare('DELETE FROM active_paths'),
    insertActive: db.prepare('INSERT OR IGNORE INTO active_paths(path) VALUES (?)'),
    deleteActive: db.prepare('DELETE FROM active_paths WHERE path = ?'),
    ftsSearch: db.prepare(FTS_SEARCH_SQL),
    scanSearch: db.prepare(SCAN_SEARCH_SQL),
  };
}

function parseIndexedSession(row: Record<string, unknown>): IndexedSession | null {
  const mtimeMs = rowNumber(row, 'mtime_ms');
  const size = rowNumber(row, 'size');
  const indexedSize = rowNumber(row, 'indexed_size');
  const messageCount = rowNumber(row, 'message_count');
  const fileIdentityValue = rowString(row, 'file_identity');
  const headSample = rowString(row, 'head_sample');
  if (
    mtimeMs === null ||
    size === null ||
    indexedSize === null ||
    messageCount === null ||
    fileIdentityValue === null ||
    headSample === null
  ) {
    return null;
  }
  return { mtimeMs, size, indexedSize, messageCount, fileIdentity: fileIdentityValue, headSample };
}

export class SessionSearchIndex {
  private readonly databasePath: string;
  private db: DatabaseSync | null = null;
  private statements: PreparedStatements | null = null;
  private scopePaths: string[] = [];
  private scopeSet = new Set<string>();
  private scopeInitialized = false;
  private checkedPaths = new Set<string>();
  private failedPaths = new Set<string>();
  private pendingPaths: string[] = [];
  private pendingSet = new Set<string>();
  private pendingHead = 0;
  private indexingTask: Promise<void> | null = null;
  private sweepPromise: Promise<void> | null = null;
  private lastSweepAt = 0;
  private refreshingPaths = new Map<string, Promise<void>>();
  private generation = 0;

  constructor(databasePath: string) {
    this.databasePath = databasePath;
  }

  get path(): string {
    return this.databasePath;
  }

  close(): void {
    this.db?.close();
    this.db = null;
    this.statements = null;
  }

  async search(
    sessionPaths: readonly string[] | null,
    rawQuery: string,
  ): Promise<SessionSearchResult> {
    if (sessionPaths !== null) {
      this.runWithRecovery(() => this.applyScope(sessionPaths));
    } else if (!this.scopeInitialized) {
      throw new Error('session search scope is not initialized');
    }
    const queryLower = rawQuery.trim().toLowerCase();
    if (!queryLower) return { hits: [], indexing: this.isIndexing() };

    if (!this.isIndexing()) {
      const sweep = this.sweepIfStale();
      if (sweep) {
        try {
          await sweep;
        } catch (error) {
          if (!isCorruptError(error)) throw error;
          this.recoverFromCorruption();
        }
      }
    }
    const hits = this.runWithRecovery(() => this.queryMessages(queryLower));
    return { hits, indexing: this.isIndexing() };
  }

  private isIndexing(): boolean {
    return this.indexingTask !== null || this.pendingHead < this.pendingPaths.length;
  }

  private runWithRecovery<T>(action: () => T): T {
    try {
      return action();
    } catch (error) {
      if (!isCorruptError(error)) throw error;
      this.recoverFromCorruption();
      return action();
    }
  }

  private ensureDatabase(): { db: DatabaseSync; statements: PreparedStatements } {
    if (!this.db || !this.statements) {
      this.db = openDatabase(this.databasePath);
      this.statements = prepareStatements(this.db);
    }
    return { db: this.db, statements: this.statements };
  }

  private resetDatabase(): void {
    this.generation += 1;
    this.close();
    removeDatabaseFiles(this.databasePath);
    this.scopeInitialized = false;
    this.checkedPaths.clear();
    this.failedPaths.clear();
    this.pendingPaths = [];
    this.pendingSet.clear();
    this.pendingHead = 0;
    this.refreshingPaths.clear();
    this.lastSweepAt = 0;
  }

  private recoverFromCorruption(): void {
    const paths = this.scopePaths;
    this.resetDatabase();
    this.applyScope(paths);
  }

  private transaction(db: DatabaseSync, action: () => void): void {
    db.exec('BEGIN IMMEDIATE;');
    try {
      action();
      db.exec('COMMIT;');
    } catch (error) {
      try {
        db.exec('ROLLBACK;');
      } catch {
        // The original error is the useful one.
      }
      throw error;
    }
  }

  private applyScope(paths: readonly string[]): void {
    const unique = [...new Set(paths)];
    const nextSet = new Set(unique);
    const sameScope =
      this.scopeInitialized &&
      this.scopePaths.length === unique.length &&
      sameStringSet(this.scopeSet, nextSet);
    if (sameScope) {
      this.scopePaths = unique;
      this.enqueueBackgroundRefresh(unique);
      return;
    }

    const previousSet = this.scopeSet;
    const firstScope = !this.scopeInitialized;
    const { db, statements } = this.ensureDatabase();
    this.transaction(db, () => {
      if (firstScope) {
        statements.clearActive.run();
        for (const sessionPath of unique) statements.insertActive.run(sessionPath);
      } else {
        for (const sessionPath of previousSet) {
          if (!nextSet.has(sessionPath)) statements.deleteActive.run(sessionPath);
        }
        for (const sessionPath of unique) {
          if (!previousSet.has(sessionPath)) statements.insertActive.run(sessionPath);
        }
      }
    });
    this.scopePaths = unique;
    this.scopeSet = nextSet;
    this.scopeInitialized = true;
    this.enqueueBackgroundRefresh(unique);
  }

  private enqueueBackgroundRefresh(paths: readonly string[], force = false): void {
    for (const sessionPath of paths) {
      if (!this.scopeSet.has(sessionPath)) continue;
      if (!force && this.checkedPaths.has(sessionPath) && !this.failedPaths.has(sessionPath))
        continue;
      if (this.pendingSet.has(sessionPath)) continue;
      this.pendingSet.add(sessionPath);
      this.pendingPaths.push(sessionPath);
    }
    this.startIndexingIfNeeded();
  }

  private startIndexingIfNeeded(): void {
    if (this.indexingTask || this.pendingHead >= this.pendingPaths.length) return;
    const generation = this.generation;
    const task = this.runIndexLoop(generation)
      .catch((error: unknown) => {
        console.error('[session search] indexing failed:', error);
      })
      .finally(() => {
        if (this.generation === generation && this.pendingHead >= this.pendingPaths.length) {
          this.pendingPaths = [];
          this.pendingHead = 0;
          this.pendingSet.clear();
        }
        if (this.indexingTask === task) this.indexingTask = null;
        if (this.pendingHead < this.pendingPaths.length) {
          this.startIndexingIfNeeded();
        } else {
          this.lastSweepAt = Date.now();
        }
      });
    this.indexingTask = task;
  }

  private async runIndexLoop(generation: number): Promise<void> {
    while (this.generation === generation && this.pendingHead < this.pendingPaths.length) {
      const sessionPath = this.pendingPaths[this.pendingHead++];
      if (!sessionPath) continue;
      this.pendingSet.delete(sessionPath);
      if (!this.scopeSet.has(sessionPath)) continue;
      try {
        await this.refreshPathHandled(sessionPath);
      } catch (error) {
        if (isCorruptError(error)) {
          this.recoverFromCorruption();
          return;
        }
        throw error;
      }
      await new Promise<void>((resolve) => setImmediate(resolve));
    }
  }

  private sweepIfStale(): Promise<void> | null {
    if (this.sweepPromise) return this.sweepPromise;
    if (Date.now() - this.lastSweepAt < SWEEP_INTERVAL_MS) return null;
    this.lastSweepAt = Date.now();
    const promise = this.sweepScope().finally(() => {
      if (this.sweepPromise === promise) this.sweepPromise = null;
    });
    this.sweepPromise = promise;
    return promise;
  }

  private async sweepScope(): Promise<void> {
    const paths = [...this.scopeSet];
    if (paths.length === 0) return;
    let next = 0;
    const work = async (): Promise<void> => {
      while (next < paths.length) {
        const sessionPath = paths[next++];
        if (!sessionPath) continue;
        await this.refreshPathHandled(sessionPath);
      }
    };
    const results = await Promise.allSettled(
      Array.from({ length: Math.min(INDEX_READ_CONCURRENCY, paths.length) }, work),
    );
    for (const result of results) {
      if (result.status === 'rejected') throw result.reason;
    }
  }

  private async refreshPathHandled(sessionPath: string): Promise<void> {
    const generation = this.generation;
    try {
      await this.refreshPath(sessionPath);
      if (generation !== this.generation) return;
      this.checkedPaths.add(sessionPath);
      this.failedPaths.delete(sessionPath);
    } catch (error) {
      if (isCorruptError(error)) throw error;
      if (generation !== this.generation) return;
      this.checkedPaths.add(sessionPath);
      if (isMissingFileError(error)) {
        try {
          this.runWithRecovery(() => this.removeSession(sessionPath));
          this.failedPaths.delete(sessionPath);
        } catch (removeError) {
          if (isCorruptError(removeError) || generation !== this.generation) throw removeError;
          this.failedPaths.add(sessionPath);
        }
        return;
      }
      this.failedPaths.add(sessionPath);
    }
  }

  private refreshPath(sessionPath: string): Promise<void> {
    const existing = this.refreshingPaths.get(sessionPath);
    if (existing) return existing;
    const promise = this.refreshPathOnce(sessionPath).finally(() => {
      if (this.refreshingPaths.get(sessionPath) === promise) {
        this.refreshingPaths.delete(sessionPath);
      }
    });
    this.refreshingPaths.set(sessionPath, promise);
    return promise;
  }

  private async refreshPathOnce(sessionPath: string): Promise<void> {
    const generation = this.generation;
    const stats = await stat(sessionPath);
    if (generation !== this.generation) return;
    const identity = fileIdentity(stats);
    const cached = this.readIndexedSession(sessionPath);
    if (cached && cached.mtimeMs === stats.mtimeMs && cached.size === stats.size) return;

    if (
      cached &&
      cached.fileIdentity === identity &&
      cached.indexedSize > 0 &&
      cached.indexedSize === cached.size &&
      stats.size > cached.indexedSize
    ) {
      const edges = await readFileEdges(sessionPath, stats.size);
      if (generation !== this.generation) return;
      if (edges.headSample === cached.headSample) {
        const tail = await readSearchableMessages(sessionPath, cached.indexedSize);
        if (generation !== this.generation) return;
        if (tail.stats.size !== stats.size || tail.stats.mtimeMs !== stats.mtimeMs) return;
        const indexedSize = tail.endsWithNewline ? tail.stats.size : 0;
        const { db, statements } = this.ensureDatabase();
        if (generation !== this.generation) return;
        this.transaction(db, () => {
          let seq = cached.messageCount;
          for (const message of tail.messages) {
            statements.insertMessage.run(
              sessionPath,
              seq++,
              message.role,
              message.text,
              message.textLower,
            );
          }
          statements.upsertSession.run(
            sessionPath,
            tail.stats.mtimeMs,
            tail.stats.size,
            indexedSize,
            seq,
            fileIdentity(tail.stats),
            tail.headSample,
          );
        });
        return;
      }
    }

    const full = await readSearchableMessages(sessionPath);
    if (generation !== this.generation) return;
    if (full.stats.size !== stats.size || full.stats.mtimeMs !== stats.mtimeMs) return;
    const indexedSize = full.endsWithNewline ? full.stats.size : 0;
    const { db, statements } = this.ensureDatabase();
    if (generation !== this.generation) return;
    this.transaction(db, () => {
      statements.deleteMessages.run(sessionPath);
      statements.upsertSession.run(
        sessionPath,
        full.stats.mtimeMs,
        full.stats.size,
        indexedSize,
        full.messages.length,
        fileIdentity(full.stats),
        full.headSample,
      );
      for (let index = 0; index < full.messages.length; index++) {
        const message = full.messages[index];
        if (!message) continue;
        statements.insertMessage.run(
          sessionPath,
          index,
          message.role,
          message.text,
          message.textLower,
        );
      }
    });
  }

  private readIndexedSession(sessionPath: string): IndexedSession | null {
    const { statements } = this.ensureDatabase();
    const row = statements.selectSession.get(sessionPath);
    return row ? parseIndexedSession(row) : null;
  }

  private removeSession(sessionPath: string): void {
    const { db, statements } = this.ensureDatabase();
    this.transaction(db, () => {
      statements.deleteMessages.run(sessionPath);
      statements.deleteSession.run(sessionPath);
    });
  }

  private queryMessages(queryLower: string): SessionMessageHit[] {
    const { statements } = this.ensureDatabase();
    const useFts = Array.from(queryLower).length >= 3 && !hasControlCharacters(queryLower);
    let rows: Record<string, unknown>[];
    if (useFts) {
      const matchExpression = `"${queryLower.replaceAll('"', '""')}"`;
      try {
        rows = statements.ftsSearch.all(matchExpression, queryLower);
      } catch (error) {
        if (isCorruptError(error)) throw error;
        rows = statements.scanSearch.all(queryLower);
      }
    } else {
      rows = statements.scanSearch.all(queryLower);
    }
    return this.buildHits(rows, queryLower);
  }

  private buildHits(
    rows: readonly Record<string, unknown>[],
    queryLower: string,
  ): SessionMessageHit[] {
    const hits: SessionMessageHit[] = [];
    for (const row of rows) {
      const sessionPath = rowString(row, 'session_path');
      const role = rowString(row, 'role');
      const text = rowString(row, 'text');
      if (!sessionPath || !text || (role !== 'user' && role !== 'assistant')) continue;
      const match = matchMessageText(role, text, queryLower);
      if (!match) continue;
      hits.push({ sessionPath, role, snippet: match.snippet });
    }
    return hits;
  }
}
