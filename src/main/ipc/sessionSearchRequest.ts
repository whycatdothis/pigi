import type { SessionMessageSearchResult } from '../../shared/ipcContract';

export const SESSION_SEARCH_DATABASE_FILE = 'session-search.sqlite';
export const MAX_SESSION_SEARCH_PATHS = 100_000;
const MAX_SESSION_SEARCH_PATH_LENGTH = 4096;
const MAX_SESSION_SEARCH_TOTAL_PATH_LENGTH = 16 * 1024 * 1024;

export interface SessionSearchRequest {
  sessionPaths: string[] | null;
  query: string;
}

export type SessionSearchRequestResult =
  | { ok: true; request: SessionSearchRequest }
  | { ok: false; error: string };

export function validateSessionSearchRequest(
  sessionPaths: unknown,
  query: unknown,
): SessionSearchRequestResult {
  let parsedPaths: string[] | null = null;
  if (sessionPaths !== null) {
    if (
      !Array.isArray(sessionPaths) ||
      sessionPaths.some(
        (item) =>
          typeof item !== 'string' ||
          item.length === 0 ||
          item.length > MAX_SESSION_SEARCH_PATH_LENGTH,
      )
    ) {
      return {
        ok: false,
        error: `sessionPaths must be an array of non-empty strings up to ${MAX_SESSION_SEARCH_PATH_LENGTH} characters`,
      };
    }
    let totalLength = 0;
    for (const sessionPath of sessionPaths) totalLength += sessionPath.length;
    if (totalLength > MAX_SESSION_SEARCH_TOTAL_PATH_LENGTH) {
      return { ok: false, error: 'sessionPaths payload is too large' };
    }
    parsedPaths = [...new Set(sessionPaths)];
    if (parsedPaths.length > MAX_SESSION_SEARCH_PATHS) {
      return {
        ok: false,
        error: `sessionPaths must contain at most ${MAX_SESSION_SEARCH_PATHS} paths`,
      };
    }
  }
  if (typeof query !== 'string' || query.length > 500) {
    return { ok: false, error: 'query must be a string of at most 500 characters' };
  }
  return { ok: true, request: { sessionPaths: parsedPaths, query } };
}

export type SessionSearchPost = (
  pathsToSend: string[] | null,
  storedPaths: string[] | null,
  query: string,
  indexPath: string,
) => Promise<SessionMessageSearchResult>;

interface QueuedSearch {
  query: string;
  indexPath: string;
  post: SessionSearchPost;
  resolve: (result: SessionMessageSearchResult) => void;
}

/** Keeps at most one worker search running and one latest query waiting. */
export class SessionSearchDispatcher {
  private paths: string[] | null = null;
  private pathSet = new Set<string>();
  private pendingScopePaths: string[] | null = null;
  private active = false;
  private queued: QueuedSearch | null = null;

  dispatch(
    sessionPaths: unknown,
    query: unknown,
    indexPath: string,
    post: SessionSearchPost,
  ): Promise<SessionMessageSearchResult> {
    const validated = validateSessionSearchRequest(sessionPaths, query);
    if (!validated.ok) return Promise.resolve({ success: false, error: validated.error });
    const request = validated.request;
    if (request.sessionPaths === null) {
      if (this.paths === null) {
        return Promise.resolve({
          success: false,
          error: 'session search paths are not initialized',
        });
      }
    } else {
      const samePaths =
        this.paths !== null &&
        request.sessionPaths.length === this.pathSet.size &&
        request.sessionPaths.every((sessionPath) => this.pathSet.has(sessionPath));
      if (!samePaths) {
        this.paths = request.sessionPaths;
        this.pathSet = new Set(request.sessionPaths);
        this.pendingScopePaths = request.sessionPaths;
      }
    }
    return this.enqueue(request.query, indexPath, post);
  }

  private enqueue(
    query: string,
    indexPath: string,
    post: SessionSearchPost,
  ): Promise<SessionMessageSearchResult> {
    return new Promise((resolve) => {
      this.queued?.resolve({ success: false, error: 'search superseded' });
      this.queued = { query, indexPath, post, resolve };
      this.pump();
    });
  }

  private pump(): void {
    if (this.active || !this.queued) return;
    const current = this.queued;
    this.queued = null;
    this.active = true;
    const pathsToSend = this.pendingScopePaths;
    this.pendingScopePaths = null;
    const storedPaths = this.paths;
    const settle = (result: SessionMessageSearchResult): void => {
      if (!result.success && pathsToSend !== null && this.pendingScopePaths === null) {
        this.pendingScopePaths = pathsToSend;
      }
      current.resolve(result);
      this.active = false;
      this.pump();
    };
    void current
      .post(pathsToSend, storedPaths, current.query, current.indexPath)
      .then(settle, (error: unknown) => {
        settle({ success: false, error: error instanceof Error ? error.message : String(error) });
      });
  }
}
