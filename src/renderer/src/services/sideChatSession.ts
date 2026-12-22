import type { PiSessionInfo } from '../../../shared/ipcContract';
import { useAppStore } from '../state/appStore';
import { usePanelTabsStore } from '../state/panelTabsStore';
import {
  disposeTranscriptSession,
  getTranscriptController,
  markSessionHydrated,
  ensureTranscriptSession,
} from '../hooks/useTranscript';
import { latestForkableEntry } from '../lib/latestForkableEntry';
import {
  createSession,
  destroySession,
  forkSession,
  getSessionTree,
  getState,
  listProjectSessions,
  readSessionMessages,
  renameSession,
  resumeSession,
  setModel,
  setThinkingLevel,
  touchSession,
} from './piAgentClient';

export interface SideChatCreation {
  sessionPath: string;
}

/** Numbers reserved by in-flight creations, so two quick creates cannot collide. */
const reservedIndexesByParent = new Map<string, Set<number>>();
const openingSideChats = new Map<string, Promise<void>>();

function parentTitle(parentSessionPath: string, fallback: string): string {
  const state = useAppStore.getState();
  if (state.renamedSessionPaths.has(parentSessionPath)) {
    const renamed = (state.sessions.get(parentSessionPath)?.title ?? '')
      .replace(/\s+/g, ' ')
      .trim();
    if (renamed) return renamed;
  }
  for (const listed of Object.values(state.projectSessions)) {
    const info = listed.find((session) => session.path === parentSessionPath);
    if (info) {
      const name = (info.name ?? info.firstMessage).replace(/\s+/g, ' ').trim();
      if (name) return name;
    }
  }
  const stored = (state.sessions.get(parentSessionPath)?.title ?? fallback)
    .replace(/\s+/g, ' ')
    .trim();
  return stored || 'Chat';
}

function nextSideChatIndex(parentSessionPath: string): number {
  const state = useAppStore.getState();
  let max = 0;
  for (const session of state.sessions.values()) {
    if (session.sideChat?.parentSessionPath === parentSessionPath) {
      max = Math.max(max, session.sideChat.index);
    }
  }
  for (const listed of Object.values(state.projectSessions)) {
    for (const info of listed) {
      if (info.sideChat?.parentSessionPath === parentSessionPath) {
        max = Math.max(max, info.sideChat.index);
      }
    }
  }
  for (const index of reservedIndexesByParent.get(parentSessionPath) ?? []) {
    max = Math.max(max, index);
  }
  const next = max + 1;
  const reserved = reservedIndexesByParent.get(parentSessionPath) ?? new Set<number>();
  reserved.add(next);
  reservedIndexesByParent.set(parentSessionPath, reserved);
  return next;
}

function releaseSideChatIndex(parentSessionPath: string, index: number): void {
  const reserved = reservedIndexesByParent.get(parentSessionPath);
  if (!reserved) return;
  reserved.delete(index);
  if (reserved.size === 0) reservedIndexesByParent.delete(parentSessionPath);
}

function refreshSideChatState(sessionPath: string): void {
  void getState(sessionPath)
    .then((sessionState) => {
      useAppStore.getState().updateSession(sessionPath, {
        model: sessionState.model,
        thinkingLevel: sessionState.thinkingLevel,
        contextUsage: sessionState.contextUsage,
        autoCompactionEnabled: sessionState.autoCompactionEnabled,
        messageCount: sessionState.messageCount,
      });
    })
    .catch((error) => console.error('Failed to refresh side chat state:', error));
}

function timeOf(value: unknown): number {
  if (typeof value === 'number') return value;
  return typeof value === 'string' ? Date.parse(value) : Number.NaN;
}

/** Copied history predates the side-chat marker; only its own turns belong on screen. */
function isAfterStart(value: unknown, startedAt: string | undefined): boolean {
  const start = timeOf(startedAt);
  if (!Number.isFinite(start)) return true;
  const message = Object(value);
  const persisted = timeOf(Reflect.get(message, 'pigiPersistedAt'));
  const time = Number.isFinite(persisted) ? persisted : timeOf(Reflect.get(message, 'timestamp'));
  if (!Number.isFinite(time)) return true;
  return time >= start;
}

/**
 * Fork the main session's latest forkable message into a session of its own,
 * leaving the main session and its active selection untouched. The side chat
 * opens with an empty composer.
 */
export async function createSideChatSession(parentSessionPath: string): Promise<SideChatCreation> {
  const store = useAppStore.getState();
  const parent = store.sessions.get(parentSessionPath);
  if (!parent) throw new Error('The current session is not ready yet');
  const tree = await getSessionTree(parentSessionPath);
  const point = latestForkableEntry(tree);
  if (!point) throw new Error('Nothing to fork yet');
  const result = await forkSession(parentSessionPath, point.entryId, point.position);
  if (!result.success) throw new Error(result.error || 'Failed to fork the session');

  const cwd = parent.cwd;
  const index = nextSideChatIndex(parentSessionPath);
  let newPath: string | null = null;

  try {
    const title = `${parentTitle(parentSessionPath, parent.title)}-sidechat${index}`;
    const fresh = !result.sessionPath;
    newPath = result.sessionPath ?? (await createSession(cwd, parentSessionPath));
    if (fresh) {
      markSessionHydrated(newPath);
      if (parent.model) {
        await setModel(newPath, parent.model.provider, parent.model.id).catch(() => {});
      }
      if (parent.thinkingLevel) {
        await setThinkingLevel(newPath, parent.thinkingLevel).catch(() => {});
      }
    } else {
      // The fork keeps its copied history as model context, but the side chat
      // opens as an empty conversation, so the transcript starts without it.
      await resumeSession(newPath);
      markSessionHydrated(newPath);
    }

    await renameSession(newPath, title, { parentSessionPath, index });

    const now = new Date().toISOString();
    useAppStore.getState().addSessionEntry({
      sessionPath: newPath,
      persistedSessionId: '',
      parentSessionPath,
      sideChat: { parentSessionPath, index, startedAt: now },
      status: 'idle',
      title,
      cwd,
      createdAt: now,
      model: parent.model,
      thinkingLevel: parent.thinkingLevel,
      contextUsage: null,
      autoCompactionEnabled: false,
      messageCount: 0,
      error: null,
    });
    ensureTranscriptSession(newPath);
    void touchSession(newPath);
    refreshSideChatState(newPath);
    void listProjectSessions([cwd]);
    return { sessionPath: newPath };
  } catch (error) {
    if (newPath) {
      disposeTranscriptSession(newPath);
      void destroySession(newPath).catch(() => {});
    }
    throw error;
  } finally {
    releaseSideChatIndex(parentSessionPath, index);
  }
}

function focusSideChatTab(sessionPath: string): boolean {
  const panel = usePanelTabsStore.getState();
  const existing = [...panel.tabsBySide.left, ...panel.tabsBySide.right].find(
    (tab) => tab.type === 'sideChat' && tab.sessionPath === sessionPath,
  );
  if (!existing) return false;
  panel.activateTab(existing.id);
  if (panel.tabsBySide.right.some((tab) => tab.id === existing.id)) {
    useAppStore.getState().setRightSidebarOpen(true);
  }
  return true;
}

/** Open an existing marked side chat from the sidebar in the right panel. */
export function openSideChatSession(
  session: PiSessionInfo,
  options?: { activate?: boolean },
): Promise<void> {
  const activate = options?.activate ?? true;
  const inFlight = openingSideChats.get(session.path);
  if (inFlight) {
    return inFlight.then(() => {
      if (activate) focusSideChatTab(session.path);
    });
  }
  const task = openSideChatSessionNow(session, activate).finally(() => {
    if (openingSideChats.get(session.path) === task) openingSideChats.delete(session.path);
  });
  openingSideChats.set(session.path, task);
  return task;
}

async function openSideChatSessionNow(session: PiSessionInfo, activate: boolean): Promise<void> {
  const panel = usePanelTabsStore.getState();
  const existing = [...panel.tabsBySide.left, ...panel.tabsBySide.right].find(
    (tab) => tab.type === 'sideChat' && tab.sessionPath === session.path,
  );
  if (existing) {
    if (activate) focusSideChatTab(session.path);
    return;
  }

  const sideChat = session.sideChat;
  if (!sideChat) throw new Error('Session is not a side chat');
  const store = useAppStore.getState();
  if (!store.sessions.has(session.path)) {
    useAppStore.getState().addSessionEntry({
      sessionPath: session.path,
      persistedSessionId: session.id,
      parentSessionPath: session.parentSessionPath,
      sideChat,
      status: 'idle',
      title: session.name ?? session.firstMessage ?? 'Side chat',
      cwd: session.cwd,
      createdAt: session.created,
      model: null,
      thinkingLevel: null,
      contextUsage: null,
      autoCompactionEnabled: false,
      messageCount: session.messageCount,
      error: null,
    });
    markSessionHydrated(session.path);
    try {
      const { messages, compactionCount, cacheWarmEntries } = await readSessionMessages(
        session.path,
      );
      const visibleMessages = messages.filter((message) =>
        isAfterStart(message, sideChat.startedAt),
      );
      const visibleCache = cacheWarmEntries.filter((entry) =>
        isAfterStart({ pigiPersistedAt: entry.timestamp }, sideChat.startedAt),
      );
      getTranscriptController(session.path).hydrate(visibleMessages, compactionCount, visibleCache);
    } catch (error) {
      console.error('Failed to hydrate side chat:', error);
    }
    try {
      await resumeSession(session.path);
    } catch (error) {
      disposeTranscriptSession(session.path);
      useAppStore.getState().removeSession(session.path);
      throw error;
    }
    ensureTranscriptSession(session.path);
    void touchSession(session.path);
    refreshSideChatState(session.path);
  }

  const latest = usePanelTabsStore.getState();
  const opened = [...latest.tabsBySide.left, ...latest.tabsBySide.right].find(
    (tab) => tab.type === 'sideChat' && tab.sessionPath === session.path,
  );
  if (opened) {
    if (activate) focusSideChatTab(session.path);
  } else {
    latest.addTab('sideChat', 'right', { sessionPath: session.path, activate });
  }
  if (activate) useAppStore.getState().setRightSidebarOpen(true);
  void listProjectSessions([session.cwd]);
}

type SideChatState = Pick<ReturnType<typeof useAppStore.getState>, 'sessions' | 'projectSessions'>;

function attachedSideChats(state: SideChatState, parentSessionPath: string): PiSessionInfo[] {
  const seen = new Set<string>();
  const chats: PiSessionInfo[] = [];
  const add = (chat: PiSessionInfo): void => {
    if (!chat.sideChat || chat.sideChat.parentSessionPath !== parentSessionPath) return;
    if (seen.has(chat.path)) return;
    seen.add(chat.path);
    chats.push(chat);
  };
  for (const listed of Object.values(state.projectSessions)) {
    for (const info of listed) add(info);
  }
  for (const entry of state.sessions.values()) {
    if (!entry.sideChat) continue;
    add({
      path: entry.sessionPath,
      id: entry.persistedSessionId,
      cwd: entry.cwd,
      name: entry.title,
      parentSessionPath: entry.parentSessionPath,
      sideChat: entry.sideChat,
      created: entry.createdAt,
      modified: entry.createdAt,
      messageCount: entry.messageCount,
      firstMessage: entry.title,
    });
  }
  chats.sort((left, right) => (left.sideChat?.index ?? 0) - (right.sideChat?.index ?? 0));
  return chats;
}

/** Whether `parentSessionPath` has a side chat that is not open in a tab. */
export function hasUnopenedSideChatsForParent(
  state: SideChatState,
  parentSessionPath: string,
  openPaths: ReadonlySet<string>,
): boolean {
  const seen = new Set<string>();
  const check = (path: string, sideChatParent: string | undefined): boolean => {
    if (sideChatParent !== parentSessionPath || seen.has(path)) return false;
    seen.add(path);
    return !openPaths.has(path);
  };
  for (const listed of Object.values(state.projectSessions)) {
    for (const info of listed) {
      if (check(info.path, info.sideChat?.parentSessionPath)) return true;
    }
  }
  for (const entry of state.sessions.values()) {
    if (check(entry.sessionPath, entry.sideChat?.parentSessionPath)) return true;
  }
  return false;
}

/** Open (or focus) every side chat attached to a parent session. */
export async function openPreviousSideChats(parentSessionPath: string): Promise<void> {
  const chats = attachedSideChats(useAppStore.getState(), parentSessionPath);
  if (chats.length === 0) return;
  let focusPending = true;
  let openedRight = false;
  let firstError: unknown;
  for (const chat of chats) {
    const panel = usePanelTabsStore.getState();
    const existingRight = panel.tabsBySide.right.find(
      (tab) => tab.type === 'sideChat' && tab.sessionPath === chat.path,
    );
    if (existingRight) {
      openedRight = true;
      if (focusPending) {
        focusSideChatTab(chat.path);
        focusPending = false;
      }
      continue;
    }
    const existingLeft = panel.tabsBySide.left.find(
      (tab) => tab.type === 'sideChat' && tab.sessionPath === chat.path,
    );
    if (existingLeft) continue;
    try {
      await openSideChatSession(chat, { activate: false });
      openedRight = true;
      if (focusPending) {
        focusSideChatTab(chat.path);
        focusPending = false;
      }
    } catch (error) {
      firstError ??= error;
      console.error('Failed to open side chat:', error);
    }
  }
  if (openedRight) useAppStore.getState().setRightSidebarOpen(true);
  if (firstError) {
    throw firstError instanceof Error ? firstError : new Error('Failed to open side chats');
  }
}

/** Stop a side chat's renderer subscriptions and process once its tab is gone. */
export function cleanupSideChatSession(sessionPath: string): void {
  const store = useAppStore.getState();
  if (store.activeSessionPath === sessionPath) return;
  disposeTranscriptSession(sessionPath);
  store.removeSession(sessionPath);
  void destroySession(sessionPath).catch(() => {});
}
