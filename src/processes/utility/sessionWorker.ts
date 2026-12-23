import {
  type AgentSessionServices,
  CONFIG_DIR_NAME,
  createAgentSessionServices,
  getAgentDir,
  type ModelRuntime,
  type SessionInfo,
  SessionManager,
  SettingsManager,
  VERSION,
} from '@earendil-works/pi-coding-agent';
import { createReadStream } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import type {
  PiSessionInfo,
  SessionWorkerCommand,
  SessionWorkerResponse,
  ThinkingLevel,
} from '../../shared/ipcContract';
import { promptTitle } from '../../shared/chatAttachments';
import {
  extractPiSettingsValues,
  findPiSettingField,
  isPiSettingValueValid,
  type PiSettingsScope,
  type PiSettingsSnapshot,
  type PiSettingUpdate,
} from '../../shared/piSettings';
import { toModelInfo } from '../../shared/modelInfo';
import { createModelRuntime } from './fileCredentialStore';
import { writePiSettingsDocument } from './piSettingsWrite';
import { isSubagentSession } from './subagentMarker';
import { readSideChatInfo } from './sideChatMarker';
import { resolveProjectTrust } from './projectTrust';
import { collectCacheWarmEntries } from './sessionEntries';
import {
  findSessionMessageMatch,
  parseSearchableMessage,
  type SearchableSessionMessage,
} from './sessionMessageSearch';

function sendToMain(response: SessionWorkerResponse): void {
  process.parentPort?.postMessage(response);
}

// =============================================================================
// Model catalog
//
// The catalog is a property of the user environment (user-level extensions
// register providers; credentials live in agentDir/auth.json), not of the
// active project — project-level extensions that register providers are out
// of scope by product decision. So this worker loads it at startup and
// rebuilds it on credential changes (login/logout) and on demand from the
// renderer (picker refresh).
//
// Self-healing rules, in order of escalation:
// - Every reload builds fresh services and is time-boxed end to end, so a
//   wedged SDK network call can never poison the reload chain (stale
//   outcomes are simply dropped).
// - The one network refresh per load is aborted for real via AbortController,
//   so a hung fetch settles instead of wedging the provider's coalesced
//   in-flight refresh for everyone.
// - If the catalog has never been published and services cannot be built,
//   the worker exits so main respawns a fresh process — the only guaranteed
//   way to clear an SDK network call that ignores abort signals.
// =============================================================================

// Upper bounds per load. The SDK's own reload path has no reliable timeout
// (refresh drops abort signals in some paths, and a provider's coalesced
// in-flight refresh ignores later signals), so these races are the real
// protection, with process restart as the final fallback. The services bound
// sits well above ModelRuntime.create's internal 15s refresh so a healthy
// but slow build is not mistaken for a wedge.
const CATALOG_SERVICES_TIMEOUT_MS = 30000;
const CATALOG_REFRESH_TIMEOUT_MS = 10000;

let catalogServices: AgentSessionServices | null = null;
let lastPublishedCatalogKey: string | null = null;
// Coalesced reload: concurrent requests join the in-flight reload instead of
// queueing behind it, so a burst (login + picker refresh) costs one rebuild.
let pendingReload: Promise<void> | null = null;
let trailingReloadNeeded = false;
// Generation guard for process.cwd(): an abandoned timed-out build must not
// restore cwd over a newer build's registration (which pins cwd to agentDir).
let catalogBuildGeneration = 0;

function createCatalogServices(): Promise<AgentSessionServices> {
  const generation = ++catalogBuildGeneration;
  return (async () => {
    const agentDir = getAgentDir();
    const previousCwd = process.cwd();
    try {
      // cwd is pinned to agentDir: agentDir has no `.pi/` subdirectory, so
      // project-level discovery (settings/extensions) is empty by
      // construction and the catalog stays purely user-level. Some pi
      // extensions read process.cwd() while they register; match the SDK cwd
      // during service construction (same pattern as piAgent.ts).
      process.chdir(agentDir);
      const modelRuntime = await createModelRuntime(agentDir);
      return await createAgentSessionServices({
        cwd: agentDir,
        agentDir,
        modelRuntime,
        settingsManager: SettingsManager.create(agentDir, agentDir),
        // Only providers/models are needed here; skip every other resource
        // scan (skills, prompt templates, themes, context files).
        resourceLoaderOptions: {
          noSkills: true,
          noPromptTemplates: true,
          noThemes: true,
          noContextFiles: true,
        },
      });
    } finally {
      // Only the latest build may restore cwd: a superseded build that
      // settles late skips the restore (the newer build owns the cwd now).
      if (catalogBuildGeneration === generation) {
        process.chdir(previousCwd);
      }
    }
  })();
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Publish the current snapshot to main, but only when it actually changed. */
function publishCatalog(modelRuntime: ModelRuntime): void {
  const models = modelRuntime.getAvailableSnapshot().map(toModelInfo);
  // Sort for order-insensitivity, then stringify the full entries so any
  // field change (not just the provider/id set) counts as a catalog change.
  const key = JSON.stringify(
    [...models].sort((a, b) => `${a.provider}/${a.id}`.localeCompare(`${b.provider}/${b.id}`)),
  );
  if (key === lastPublishedCatalogKey) {
    return;
  }
  lastPublishedCatalogKey = key;
  sendToMain({ type: 'catalog_updated', models });
}

/**
 * Every await inside is raced against a timeout so a hung SDK call can never
 * wedge the chain: the next reload builds fresh services regardless.
 */
async function performCatalogReload(): Promise<void> {
  const servicesPromise = createCatalogServices();
  servicesPromise.catch(() => {}); // handled via the race outcome below
  const servicesOutcome = await Promise.race([
    servicesPromise.then(
      (services) => ({ outcome: 'created' as const, services }),
      () => ({ outcome: 'failed' as const }),
    ),
    delay(CATALOG_SERVICES_TIMEOUT_MS).then(() => ({ outcome: 'timed_out' as const })),
  ]);

  if (servicesOutcome.outcome !== 'created') {
    console.error(
      `Failed to build model catalog services (${servicesOutcome.outcome}); ` +
        'a fresh reload will retry from scratch',
    );
    // Never published? The picker would be empty forever in this process,
    // and the hung SDK call cannot be cleared from the inside. Exit so main
    // respawns a fresh worker.
    if (lastPublishedCatalogKey === null) {
      process.exit(1);
    }
    // A catalog exists: keep serving it. The abandoned build (if it was a
    // hang rather than a failure) leaks one pending promise, but a hung
    // fetch is still bounded by Node's default socket timeouts and the next
    // reload starts a fresh build anyway.
    return;
  }

  const services = servicesOutcome.services;
  catalogServices = services;
  // Publish the local snapshot immediately so the picker renders from
  // disk-cached models (dynamic providers included) without waiting on
  // the network…
  publishCatalog(services.modelRuntime);

  // …then do the single network refresh per load, with a real abort: the
  // SDK's reloadConfig() takes no signal, but refresh() does. Aborting makes
  // a hung fetch settle instead of wedging the provider's coalesced
  // in-flight refresh for every later refresh in this process.
  const controller = new AbortController();
  const refreshPromise = services.modelRuntime.refresh({
    allowNetwork: true,
    signal: controller.signal,
  });
  const refreshOutcome = await Promise.race([
    refreshPromise.then(
      () => 'completed' as const,
      () => 'failed' as const,
    ),
    delay(CATALOG_REFRESH_TIMEOUT_MS).then(() => 'timed_out' as const),
  ]);
  if (refreshOutcome === 'timed_out') {
    controller.abort();
    // If the refresh still finishes late (some SDK paths ignore the abort),
    // publish the result then — unless a newer reload has taken over.
    void refreshPromise.then(
      () => {
        if (catalogServices === services) {
          publishCatalog(services.modelRuntime);
        }
      },
      () => {},
    );
  }
  if (refreshOutcome === 'failed') {
    console.error('Model catalog refresh failed; serving the local snapshot');
  }
  // Publish whatever the refresh produced (including a partial result).
  if (catalogServices === services) {
    publishCatalog(services.modelRuntime);
  }
}

function reloadCatalog(): Promise<void> {
  if (pendingReload) {
    // The in-flight reload may have started before what this request needs
    // to see (a just-installed package), so queue one more pass behind it.
    trailingReloadNeeded = true;
    return pendingReload;
  }
  const run = async (): Promise<void> => {
    do {
      trailingReloadNeeded = false;
      await performCatalogReload();
    } while (trailingReloadNeeded);
  };
  pendingReload = run().finally(() => {
    pendingReload = null;
  });
  return pendingReload;
}

// =============================================================================
// Pi settings (settings.json read/write)
//
// Reads go through SettingsManager so migration and merge semantics match pi.
// Writes are read-modify-write of the requested dotted fields under the same
// proper-lockfile scheme the SDK uses, so a concurrent pi TUI cannot lose
// updates and unrelated keys are preserved byte-for-value.
// =============================================================================

function settingsFilePath(cwd: string, scope: PiSettingsScope): string {
  return scope === 'global'
    ? join(getAgentDir(), 'settings.json')
    : join(cwd, CONFIG_DIR_NAME, 'settings.json');
}

/**
 * Snapshot for the settings page. Project settings are read regardless of
 * trust so the file contents stay visible; `projectTrusted` reports whether
 * pi would actually apply them.
 */
function readPiSettings(cwd: string): PiSettingsSnapshot {
  const agentDir = getAgentDir();
  const settingsManager = SettingsManager.create(cwd, agentDir);
  return {
    global: extractPiSettingsValues(settingsManager.getGlobalSettings()),
    project: extractPiSettingsValues(settingsManager.getProjectSettings()),
    paths: {
      agentDir,
      globalSettings: settingsFilePath(cwd, 'global'),
      projectSettings: settingsFilePath(cwd, 'project'),
    },
    projectTrusted: resolveProjectTrust(cwd, agentDir),
    piVersion: VERSION,
  };
}

async function writePiSettings(
  cwd: string,
  scope: PiSettingsScope,
  updates: PiSettingUpdate[],
): Promise<PiSettingsSnapshot> {
  for (const update of updates) {
    const field = findPiSettingField(update.field);
    if (!field) {
      throw new Error(`unknown pi setting field: ${update.field}`);
    }
    if (field.globalOnly && scope === 'project') {
      throw new Error(`pi setting is global-only: ${update.field}`);
    }
    if (update.value !== null && !isPiSettingValueValid(field, update.value)) {
      throw new Error(`invalid value for pi setting: ${update.field}`);
    }
  }

  await writePiSettingsDocument(settingsFilePath(cwd, scope), updates);

  return readPiSettings(cwd);
}

async function serializeSessionInfo(session: SessionInfo): Promise<PiSessionInfo> {
  return {
    path: session.path,
    id: session.id,
    cwd: session.cwd,
    name: session.name,
    parentSessionPath: session.parentSessionPath,
    isSubagent: await isSubagentSession(session),
    sideChat: await readSideChatInfo(session),
    created: session.created.toISOString(),
    modified: session.modified.toISOString(),
    messageCount: session.messageCount,
    // Raw prompt text carries attachment markers, paths and inlined file contents.
    firstMessage: promptTitle(session.firstMessage),
  };
}

// =============================================================================
// Session lists
//
// `SessionManager.list` parses every entry of every session file — seconds on a
// directory with hundreds of megabytes of history — and a turn writes to the
// session file, so any list taken after one is a cold parse (startup, project
// switch, create, rename, fork). So a parsed list is cached per cwd and reused
// until the directory changes, which a signature over each session file's name,
// mtime and size detects in a few milliseconds.
// =============================================================================

interface SessionListCache {
  signature: string;
  sessions: PiSessionInfo[];
}

/** A partial list is published at most this often; the full one always follows. */
const PARTIAL_LIST_INTERVAL_MS = 400;

/** Where each cwd's sessions live, learned from a parsed list. */
const sessionDirByCwd = new Map<string, string>();
const sessionListCache = new Map<string, SessionListCache>();
const inFlightLists = new Map<string, Promise<PiSessionInfo[]>>();

/** Change detector for a session directory; null when it cannot be read. */
async function directorySignature(dir: string): Promise<string | null> {
  let names: string[];
  try {
    names = (await readdir(dir)).filter((name) => name.endsWith('.jsonl'));
  } catch {
    return null;
  }
  const parts = await Promise.all(
    names.map(async (name) => {
      try {
        const stats = await stat(join(dir, name));
        return `${name}:${stats.mtimeMs}:${stats.size}`;
      } catch {
        return `${name}:missing`;
      }
    }),
  );
  return parts.sort().join('|');
}

/**
 * The sessions of `cwd`, from the cache when the directory is untouched.
 * Partial lists go through `publishPartial`; they are all delivered before
 * this resolves or rejects, so a chunk can never trail the list it belongs to.
 */
async function readProjectSessions(
  cwd: string,
  publishPartial: (sessions: PiSessionInfo[]) => void,
): Promise<PiSessionInfo[]> {
  const dir = sessionDirByCwd.get(cwd);
  const before = dir ? await directorySignature(dir) : null;
  const cached = sessionListCache.get(cwd);
  if (cached && before !== null && before === cached.signature) {
    return cached.sessions;
  }

  // One serialized copy per session, so a partial chunk only pays for the
  // sessions it adds instead of re-reading every forked session's file.
  const serializedByPath = new Map<string, PiSessionInfo>();
  const serialize = (session: SessionInfo): Promise<PiSessionInfo> => {
    const known = serializedByPath.get(session.path);
    if (known) return Promise.resolve(known);
    return serializeSessionInfo(session).then((info) => {
      serializedByPath.set(session.path, info);
      return info;
    });
  };

  let lastPartialAt = 0;
  let partials: Promise<void> = Promise.resolve();
  let sessions: SessionInfo[];
  try {
    sessions = await SessionManager.list(cwd, undefined, (loaded, total, partial) => {
      if (!partial || loaded >= total) return;
      const now = Date.now();
      if (now - lastPartialAt < PARTIAL_LIST_INTERVAL_MS) return;
      lastPartialAt = now;
      partials = partials.then(async () =>
        publishPartial(await Promise.all(partial.map(serialize))),
      );
    });
  } finally {
    await partials;
  }

  const serialized = await Promise.all(sessions.map(serialize));
  // A list is only cached when the directory matched at both ends of the
  // parse, so an entry can never describe data older than its signature. The
  // first list of a cwd has no directory to compare yet, so it is not cached;
  // the second one is, and everything after that is a cheap hit.
  const knownDir = dir ?? (sessions.length > 0 ? dirname(sessions[0].path) : undefined);
  if (!knownDir) {
    sessionListCache.delete(cwd);
    return serialized;
  }
  sessionDirByCwd.set(cwd, knownDir);
  const after = await directorySignature(knownDir);
  if (before !== null && after !== null && after === before) {
    sessionListCache.set(cwd, { signature: after, sessions: serialized });
  } else {
    sessionListCache.delete(cwd);
  }
  return serialized;
}

/** Concurrent requests for one cwd share a single parse. */
function readProjectSessionsOnce(
  cwd: string,
  publishPartial: (sessions: PiSessionInfo[]) => void,
): Promise<PiSessionInfo[]> {
  const inFlight = inFlightLists.get(cwd);
  if (inFlight) return inFlight;
  const run = readProjectSessions(cwd, publishPartial).finally(() => {
    inFlightLists.delete(cwd);
  });
  inFlightLists.set(cwd, run);
  return run;
}

// =============================================================================
// Session message search
//
// Extracted chat text is a few megabytes for a sessions directory measured in
// hundreds of megabytes (thinking blocks and tool output dominate the files and
// are not message prose). Keep it per file, keyed by stat, and rescan only the
// files a turn touched. Requests queue behind one indexing run so a warm-up and
// the first query share the work instead of parsing every file twice.
// =============================================================================

interface CachedSessionSearch {
  mtimeMs: number;
  size: number;
  messages: SearchableSessionMessage[];
}

const sessionSearchCache = new Map<string, CachedSessionSearch>();
const SEARCH_INDEX_CONCURRENCY = 4;
/** A repeat query within this window reuses the last directory check. */
const SESSION_SEARCH_STAT_FRESHNESS_MS = 1000;
let sessionSearchIndexRun: Promise<void> = Promise.resolve();
let sessionSearchIndexInFlight: { key: string; promise: Promise<void> } | null = null;
let lastIndexedKey = '';
let lastIndexedAt = 0;

async function readSearchableMessages(sessionPath: string): Promise<SearchableSessionMessage[]> {
  const messages: SearchableSessionMessage[] = [];
  const lines = createInterface({
    input: createReadStream(sessionPath, { encoding: 'utf8' }),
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
  return messages;
}

async function indexSessionPaths(sessionPaths: string[]): Promise<void> {
  let next = 0;
  const run = async (): Promise<void> => {
    while (next < sessionPaths.length) {
      const sessionPath = sessionPaths[next++];
      if (!sessionPath) continue;
      try {
        const stats = await stat(sessionPath);
        const cached = sessionSearchCache.get(sessionPath);
        if (cached && cached.mtimeMs === stats.mtimeMs && cached.size === stats.size) {
          continue;
        }
        sessionSearchCache.set(sessionPath, {
          mtimeMs: stats.mtimeMs,
          size: stats.size,
          messages: await readSearchableMessages(sessionPath),
        });
      } catch {
        sessionSearchCache.delete(sessionPath);
      }
    }
  };
  const workers = Math.min(SEARCH_INDEX_CONCURRENCY, sessionPaths.length);
  await Promise.all(Array.from({ length: workers }, run));
}

function ensureSessionSearchIndex(sessionPaths: string[]): Promise<void> {
  const unique = [...new Set(sessionPaths.filter((path) => path.length > 0))];
  const key = unique.join('\0');
  if (sessionSearchIndexInFlight?.key === key) return sessionSearchIndexInFlight.promise;
  if (key === lastIndexedKey && Date.now() - lastIndexedAt < SESSION_SEARCH_STAT_FRESHNESS_MS) {
    return sessionSearchIndexRun;
  }
  const indexRun = sessionSearchIndexRun.then(async () => {
    await indexSessionPaths(unique);
    lastIndexedKey = key;
    lastIndexedAt = Date.now();
  });
  sessionSearchIndexRun = indexRun.catch(() => {});
  const entry = { key, promise: indexRun };
  sessionSearchIndexInFlight = entry;
  const clearInFlight = (): void => {
    if (sessionSearchIndexInFlight === entry) sessionSearchIndexInFlight = null;
  };
  void indexRun.then(clearInFlight, clearInFlight);
  return indexRun;
}

async function searchSessionMessages(
  requestId: string,
  sessionPaths: string[],
  rawQuery: string,
): Promise<void> {
  const query = rawQuery.trim().toLowerCase();
  try {
    await ensureSessionSearchIndex(sessionPaths);
    const hits = [];
    if (query) {
      for (const sessionPath of new Set(sessionPaths)) {
        const entry = sessionSearchCache.get(sessionPath);
        if (!entry) continue;
        const match = findSessionMessageMatch(entry.messages, query);
        if (match) hits.push({ sessionPath, ...match });
      }
    }
    sendToMain({
      type: 'session_message_search_result',
      requestId,
      success: true,
      hits,
    });
  } catch (error) {
    sendToMain({
      type: 'session_message_search_result',
      requestId,
      success: false,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

async function listProjectSessions(requestId: string, cwd: string): Promise<void> {
  const send = (chunk: { partial?: boolean; sessions: PiSessionInfo[] }): void => {
    sendToMain({ type: 'project_sessions_chunk', requestId, cwd, success: true, ...chunk });
  };
  try {
    const sessions = await readProjectSessionsOnce(cwd, (partial) =>
      send({ partial: true, sessions: partial }),
    );
    send({ sessions });
  } catch (error) {
    sendToMain({
      type: 'project_sessions_chunk',
      requestId,
      cwd,
      success: false,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

process.parentPort?.on('message', async (messageEvent) => {
  // parentPort only receives SessionWorkerCommand from main — safe narrowing
  const command: SessionWorkerCommand = messageEvent.data;
  try {
    await handleCommand(command);
  } catch (error) {
    // A command that throws must not take the worker down with it: the reply
    // is the only place the renderer can learn about it.
    console.error(`[session worker] ${command.type} failed:`, error);
  }
});

async function handleCommand(command: SessionWorkerCommand): Promise<void> {
  switch (command.type) {
    case 'list_project_sessions': {
      await Promise.all(command.cwds.map((cwd) => listProjectSessions(command.requestId, cwd)));
      break;
    }
    case 'reload_catalog': {
      await reloadCatalog();
      break;
    }
    case 'rename_session': {
      const trimmedName = command.name?.trim();
      if (!trimmedName) {
        sendToMain({
          type: 'rename_session_result',
          requestId: command.requestId,
          success: false,
          error: 'name must be a non-empty string',
        });
        break;
      }
      try {
        const sessionManager = SessionManager.open(command.sessionPath);
        sessionManager.appendSessionInfo(trimmedName);
        sendToMain({
          type: 'rename_session_result',
          requestId: command.requestId,
          success: true,
        });
      } catch (error) {
        sendToMain({
          type: 'rename_session_result',
          requestId: command.requestId,
          success: false,
          error: error instanceof Error ? error.message : String(error),
        });
      }
      break;
    }
    case 'search_session_messages': {
      await searchSessionMessages(command.requestId, command.sessionPaths, command.query);
      break;
    }
    case 'read_session_messages': {
      try {
        const sessionManager = SessionManager.open(command.sessionPath);
        const { messages, thinkingLevel, model } = sessionManager.buildSessionContext();
        const entries = sessionManager.getEntries();
        // Attach outer (persistence) timestamp from entries to each regular
        // LLM message so the renderer can compute real thinking duration.
        // buildSessionContext pushes entry.message directly for message-type
        // entries, so they share the same object reference.
        const msgSet = new Set(messages);
        for (const entry of entries) {
          if (entry.type === 'message' && msgSet.has(entry.message)) {
            (entry.message as unknown as Record<string, unknown>).pigiPersistedAt = entry.timestamp;
          }
        }
        const header = sessionManager.getHeader();
        const sideChat = header?.parentSession
          ? await readSideChatInfo({
              path: command.sessionPath,
              id: header.id,
              parentSessionPath: header.parentSession,
            })
          : undefined;
        const sideChatStartedAt = sideChat ? Date.parse(sideChat.startedAt) : Number.NaN;
        const compactionCount = entries.filter(
          (entry) =>
            entry.type === 'compaction' &&
            (!Number.isFinite(sideChatStartedAt) ||
              Date.parse(entry.timestamp) >= sideChatStartedAt),
        ).length;
        sendToMain({
          type: 'session_messages_result',
          requestId: command.requestId,
          success: true,
          messages,
          compactionCount,
          thinkingLevel: thinkingLevel as ThinkingLevel,
          model,
          cacheWarmEntries: collectCacheWarmEntries(sessionManager.buildContextEntries()),
        });
      } catch (error) {
        sendToMain({
          type: 'session_messages_result',
          requestId: command.requestId,
          success: false,
          error: error instanceof Error ? error.message : String(error),
        });
      }
      break;
    }
    case 'read_settings': {
      try {
        sendToMain({
          type: 'settings_result',
          requestId: command.requestId,
          success: true,
          snapshot: readPiSettings(command.cwd),
        });
      } catch (error) {
        sendToMain({
          type: 'settings_result',
          requestId: command.requestId,
          success: false,
          error: error instanceof Error ? error.message : String(error),
        });
      }
      break;
    }
    case 'write_settings': {
      try {
        const snapshot = await writePiSettings(command.cwd, command.scope, command.updates);
        sendToMain({
          type: 'settings_result',
          requestId: command.requestId,
          success: true,
          snapshot,
        });
      } catch (error) {
        sendToMain({
          type: 'settings_result',
          requestId: command.requestId,
          success: false,
          error: error instanceof Error ? error.message : String(error),
        });
      }
      break;
    }
  }
}

// Load and publish the model catalog as soon as the worker starts. The main
// process caches and rebroadcasts it, so renderer timing does not matter.
void reloadCatalog();
