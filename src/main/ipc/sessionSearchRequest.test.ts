import { describe, expect, it } from 'vitest';
import type { SessionMessageSearchResult } from '../../shared/ipcContract';
import {
  SessionSearchDispatcher,
  validateSessionSearchRequest,
  type SessionSearchPost,
} from './sessionSearchRequest';

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

describe('validateSessionSearchRequest', () => {
  it('accepts null paths and deduplicates session paths', () => {
    expect(validateSessionSearchRequest(null, 'needle')).toEqual({
      ok: true,
      request: { sessionPaths: null, query: 'needle' },
    });
    expect(validateSessionSearchRequest(['/a', '/a', '/b'], 'x')).toEqual({
      ok: true,
      request: { sessionPaths: ['/a', '/b'], query: 'x' },
    });
  });

  it('rejects malformed, overlong, or oversized requests', () => {
    expect(validateSessionSearchRequest('nope', '').ok).toBe(false);
    expect(validateSessionSearchRequest([''], '').ok).toBe(false);
    expect(validateSessionSearchRequest(['x'.repeat(4097)], '').ok).toBe(false);
    expect(validateSessionSearchRequest(null, 'x'.repeat(501)).ok).toBe(false);
    expect(
      validateSessionSearchRequest(
        Array.from({ length: 100_001 }, (_, i) => `/${i}`),
        '',
      ).ok,
    ).toBe(false);
  });
});

describe('SessionSearchDispatcher', () => {
  it('requires session paths before queries', async () => {
    const dispatcher = new SessionSearchDispatcher();
    let posted = 0;
    const post: SessionSearchPost = () => {
      posted += 1;
      return Promise.resolve({ success: true, hits: [], indexing: false });
    };
    expect(await dispatcher.dispatch(null, 'needle', '/tmp/index.sqlite', post)).toEqual({
      success: false,
      error: 'session search paths are not initialized',
    });
    expect(posted).toBe(0);
  });

  it('coalesces queued queries to the latest one while one is in flight', async () => {
    const dispatcher = new SessionSearchDispatcher();
    const first = deferred<SessionMessageSearchResult>();
    const calls: Array<{ paths: string[] | null; stored: string[] | null; query: string }> = [];
    const post: SessionSearchPost = (paths, stored, query) => {
      calls.push({ paths, stored, query });
      if (calls.length === 1) return first.promise;
      return Promise.resolve({ success: true, hits: [], indexing: false });
    };

    const running = dispatcher.dispatch(['/a'], 'warm', '/tmp/index.sqlite', post);
    const second = dispatcher.dispatch(null, 'old', '/tmp/index.sqlite', post);
    const latest = dispatcher.dispatch(null, 'new', '/tmp/index.sqlite', post);
    expect(await second).toEqual({ success: false, error: 'search superseded' });

    first.resolve({ success: true, hits: [], indexing: true });
    await running;
    await latest;

    expect(calls).toEqual([
      { paths: ['/a'], stored: ['/a'], query: 'warm' },
      { paths: null, stored: ['/a'], query: 'new' },
    ]);
  });

  it('restores a pending scope when posting fails', async () => {
    const dispatcher = new SessionSearchDispatcher();
    const calls: Array<{ paths: string[] | null; stored: string[] | null; query: string }> = [];
    let failFirst = true;
    const post: SessionSearchPost = (paths, stored, query) => {
      calls.push({ paths, stored, query });
      if (failFirst) {
        failFirst = false;
        return Promise.reject(new Error('worker unavailable'));
      }
      return Promise.resolve({ success: true, hits: [], indexing: false });
    };

    expect(await dispatcher.dispatch(['/a'], 'first', '/tmp/index.sqlite', post)).toEqual({
      success: false,
      error: 'worker unavailable',
    });
    await dispatcher.dispatch(null, 'second', '/tmp/index.sqlite', post);

    expect(calls[1]).toEqual({ paths: ['/a'], stored: ['/a'], query: 'second' });
  });

  it('sends a newer scope with the queued query', async () => {
    const dispatcher = new SessionSearchDispatcher();
    const first = deferred<SessionMessageSearchResult>();
    const calls: Array<{ paths: string[] | null; stored: string[] | null; query: string }> = [];
    const post: SessionSearchPost = (paths, stored, query) => {
      calls.push({ paths, stored, query });
      return calls.length === 1
        ? first.promise
        : Promise.resolve({ success: true, hits: [], indexing: false });
    };

    const running = dispatcher.dispatch(['/a'], '', '/tmp/index.sqlite', post);
    const next = dispatcher.dispatch(['/a', '/b'], 'needle', '/tmp/index.sqlite', post);
    first.resolve({ success: true, hits: [], indexing: false });
    await running;
    await next;

    expect(calls).toEqual([
      { paths: ['/a'], stored: ['/a'], query: '' },
      { paths: ['/a', '/b'], stored: ['/a', '/b'], query: 'needle' },
    ]);
  });
});
