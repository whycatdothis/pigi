import type { PiSessionInfo } from '../../../shared/ipcContract';
import { useAppStore } from '../state/appStore';
import { usePanelTabsStore } from '../state/panelTabsStore';
import { isRightSidebarSessionLive } from '../state/rightSidebarSessions';
import {
  disposeTranscriptSession,
  getTranscriptController,
  markSessionHydrated,
  ensureTranscriptSession,
  peekTranscriptController,
} from '../hooks/useTranscript';
import { sendSessionMessage } from '../hooks/useSessionChat';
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

function pathKey(path: string): string {
  return /^[a-zA-Z]:[\\/]|^\\\\/.test(path) ? path.toLowerCase() : path;
}

function parentTitle(parentSessionPath: string, fallback: string): string {
  const state = useAppStore.getState();
  if (state.renamedSessionPaths.has(parentSessionPath)) {
    const renamed = (state.sessions.get(parentSessionPath)?.title ?? '')
      .replace(/\s+/g, ' ')
      .trim();
    if (renamed) return renamed;
  }
  for (const listed of Object.values(state.projectSessions)) {
    const info = listed.find((session) => pathKey(session.path) === pathKey(parentSessionPath));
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
  const parentKey = pathKey(parentSessionPath);
  let max = 0;
  for (const session of state.sessions.values()) {
    if (session.sideChat && pathKey(session.sideChat.parentSessionPath) === parentKey) {
      max = Math.max(max, session.sideChat.index);
    }
  }
  for (const listed of Object.values(state.projectSessions)) {
    for (const info of listed) {
      if (info.sideChat && pathKey(info.sideChat.parentSessionPath) === parentKey) {
        max = Math.max(max, info.sideChat.index);
      }
    }
  }
  for (const index of reservedIndexesByParent.get(parentKey) ?? []) {
    max = Math.max(max, index);
  }
  const next = max + 1;
  const reserved = reservedIndexesByParent.get(parentKey) ?? new Set<number>();
  reserved.add(next);
  reservedIndexesByParent.set(parentKey, reserved);
  return next;
}

function releaseSideChatIndex(parentSessionPath: string, index: number): void {
  const reserved = reservedIndexesByParent.get(pathKey(parentSessionPath));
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

function focusSideChatTab(parentSessionPath: string | null, sessionPath: string): boolean {
  if (!isRightSidebarSessionLive(parentSessionPath)) return false;
  let panel = usePanelTabsStore.getState();
  const right = panel.tabsBySide.right.find(
    (tab) => tab.type === 'sideChat' && tab.sessionPath === sessionPath,
  );
  if (right) {
    panel.activateTab(right.id);
    useAppStore.getState().setRightSidebarOpen(true);
    return true;
  }
  const left = panel.tabsBySide.left.find(
    (tab) => tab.type === 'sideChat' && tab.sessionPath === sessionPath,
  );
  if (!left) return false;
  panel.moveTab(left.id, 'right', panel.tabsBySide.right.length);
  panel = usePanelTabsStore.getState();
  panel.activateTab(left.id);
  useAppStore.getState().setRightSidebarOpen(true);
  return true;
}

async function ensureSideChatSessionLoaded(
  session: PiSessionInfo,
  sideChat: NonNullable<PiSessionInfo['sideChat']>,
): Promise<void> {
  if (useAppStore.getState().sessions.has(session.path)) return;
  const hasController = peekTranscriptController(session.path) !== undefined;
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
  if (!hasController) {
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

/** Open an existing marked side chat from the sidebar in the right panel. */
export function openSideChatSession(
  session: PiSessionInfo,
  options?: { activate?: boolean },
): Promise<void> {
  const activate = options?.activate ?? true;
  const inFlight = openingSideChats.get(session.path);
  if (inFlight) {
    return inFlight.then(() => {
      if (activate) focusSideChatTab(session.sideChat?.parentSessionPath ?? null, session.path);
    });
  }
  const task = openSideChatSessionNow(session, activate).finally(() => {
    if (openingSideChats.get(session.path) === task) openingSideChats.delete(session.path);
  });
  openingSideChats.set(session.path, task);
  return task;
}

async function openSideChatSessionNow(session: PiSessionInfo, activate: boolean): Promise<void> {
  const sideChat = session.sideChat;
  if (!sideChat) throw new Error('Session is not a side chat');
  const panel = usePanelTabsStore.getState();
  const existing = [...panel.tabsBySide.left, ...panel.tabsBySide.right].find(
    (tab) => tab.type === 'sideChat' && tab.sessionPath === session.path,
  );
  if (existing) {
    await ensureSideChatSessionLoaded(session, sideChat);
    if (activate) focusSideChatTab(sideChat.parentSessionPath, session.path);
    return;
  }

  await ensureSideChatSessionLoaded(session, sideChat);
  // A session switch during the await leaves this tab for the parent's own
  // right sidebar; inserting it here would show it in another session.
  if (isRightSidebarSessionLive(sideChat.parentSessionPath)) {
    const latest = usePanelTabsStore.getState();
    latest.addTab('sideChat', 'right', { sessionPath: session.path, activate });
    if (activate) useAppStore.getState().setRightSidebarOpen(true);
  }
  void listProjectSessions([session.cwd]);
}

type SideChatState = Pick<ReturnType<typeof useAppStore.getState>, 'sessions' | 'projectSessions'>;

function attachedSideChats(state: SideChatState, parentSessionPath: string): PiSessionInfo[] {
  const seen = new Set<string>();
  const chats: PiSessionInfo[] = [];
  const parentKey = pathKey(parentSessionPath);
  const add = (chat: PiSessionInfo): void => {
    if (!chat.sideChat || pathKey(chat.sideChat.parentSessionPath) !== parentKey) return;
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

/** The side chats attached to a parent session, oldest first. */
export function sideChatsOfParent(parentSessionPath: string): PiSessionInfo[] {
  return attachedSideChats(useAppStore.getState(), parentSessionPath);
}

/** Whether `parentSessionPath` has a side chat that is not open in a tab. */
export function hasUnopenedSideChatsForParent(
  state: SideChatState,
  parentSessionPath: string,
  openPaths: ReadonlySet<string>,
): boolean {
  const seen = new Set<string>();
  const parentKey = pathKey(parentSessionPath);
  const check = (path: string, sideChatParent: string | undefined): boolean => {
    if (!sideChatParent || pathKey(sideChatParent) !== parentKey || seen.has(path)) {
      return false;
    }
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
    if (!isRightSidebarSessionLive(parentSessionPath)) break;
    try {
      await openSideChatSession(chat, { activate: false });
      if (!isRightSidebarSessionLive(parentSessionPath)) break;
      const panel = usePanelTabsStore.getState();
      const inRight = panel.tabsBySide.right.some(
        (tab) => tab.type === 'sideChat' && tab.sessionPath === chat.path,
      );
      const inLeft = panel.tabsBySide.left.some(
        (tab) => tab.type === 'sideChat' && tab.sessionPath === chat.path,
      );
      if (inRight) openedRight = true;
      if (focusPending && (inRight || inLeft)) {
        if (focusSideChatTab(parentSessionPath, chat.path)) openedRight = true;
        focusPending = false;
      }
    } catch (error) {
      firstError ??= error;
      console.error('Failed to open side chat:', error);
    }
  }
  if (openedRight && isRightSidebarSessionLive(parentSessionPath)) {
    useAppStore.getState().setRightSidebarOpen(true);
  }
  if (firstError) {
    throw firstError instanceof Error ? firstError : new Error('Failed to open side chats');
  }
}

/** Send a message into a side chat, opening its tab first. */
export async function sendToSideChat(
  parentSessionPath: string,
  sessionPath: string,
  message: string,
): Promise<void> {
  const chat = sideChatsOfParent(parentSessionPath).find(
    (candidate) => candidate.path === sessionPath,
  );
  if (!chat) throw new Error('That side chat is no longer available');
  await openSideChatSession(chat, { activate: true });
  await sendSessionMessage(sessionPath, message);
}

/** Stop a side chat's renderer subscriptions and process once its tab is gone. */
export function cleanupSideChatSession(sessionPath: string): void {
  const store = useAppStore.getState();
  if (store.activeSessionPath === sessionPath) return;
  disposeTranscriptSession(sessionPath);
  store.removeSession(sessionPath);
  void destroySession(sessionPath).catch(() => {});
}
