import { create, type StateCreator } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import { RIGHT_SIDEBAR_DEFAULT_WIDTH, TERMINAL_DEFAULT_HEIGHT } from '../lib/layoutConstants';
import type { SettingsSectionId } from '../lib/settingsSections';
import { DEFAULT_SETTINGS_SECTION } from '../lib/settingsSections';
import type {
  ContextUsage,
  ModelInfo,
  PiSessionInfo,
  ProjectDirectory,
  TaskInfo,
  ThinkingLevel,
  UpdateStatus,
} from '../../../shared/ipcContract';
import type { Platform } from '../../../shared/platform';
import type { SideChatInfo } from '../../../shared/sideChat';
import { createPersistedSessionMap } from '../lib/persistedSessionMap';
import { baseName } from '../lib/utils';
import { parseStoredQuotes, type MessageQuote, type QuoteContent } from '../lib/messageQuotes';
import { WORKSPACE_TABS, type WorkspaceTab } from '../lib/workspaceTabs';
import { ensureQuoteTab } from './panelTabsStore';
import {
  addFileVisit,
  EMPTY_FILE_HISTORY,
  moveInFileHistory,
  type FileHistory,
  type FileVisit,
} from '../lib/fileHistory';
/** The agent's turn status; `transcriptController` imports it from here. */
export type AgentStatus = 'idle' | 'streaming' | 'tool_running' | 'error';

/** One terminal tab as shown in the panel's tab strip (mirrored from the controller). */
export interface TerminalTabView {
  id: string;
  title: string;
}

export interface SessionEntry {
  sessionPath: string;
  persistedSessionId: string;
  /** The session this one was forked from, when known. The sidebar keeps the
   *  lineage from the listed sessions; this covers a fork that has no file yet
   *  (a fork of the first message, before its first response). */
  parentSessionPath?: string;
  /** Started by `pigi subagent`; covers the time before its file is listed. */
  isSubagent?: boolean;
  /** Present when this session is a side chat of another session. */
  sideChat?: SideChatInfo;
  status: AgentStatus;
  title: string;
  cwd: string;
  createdAt: string;
  model: ModelInfo | null;
  thinkingLevel: ThinkingLevel | null;
  contextUsage: ContextUsage | null;
  autoCompactionEnabled: boolean;
  messageCount: number;
  error: string | null;
}

interface AppState {
  // Sessions (keyed by sessionPath)
  sessions: Map<string, SessionEntry>;
  activeSessionPath: string | null;
  // Remembered scroll positions per session (sessionPath -> scrollTop)
  // scrollTop = -1 means "was at bottom, auto-scroll on restore"
  scrollPositions: Map<string, number>;
  setScrollPosition: (sessionPath: string, scrollTop: number) => void;

  recentProjects: ProjectDirectory[];
  activeProject: ProjectDirectory | null;
  /** Pigi tasks (~/.pigi/tasks), newest first; loaded once at startup, updated per action. */
  tasks: TaskInfo[];
  setTasks: (tasks: TaskInfo[]) => void;
  /** Inserts or replaces one task after a create/update/report reply. */
  upsertTask: (task: TaskInfo) => void;
  projectSessions: Record<string, PiSessionInfo[]>;
  /**
   * The project Files and Git browse per session (sessionPath, or '' before the
   * first message). Choosing one changes only those tabs, never the session or
   * the global active project, and the map is not persisted.
   */
  workspaceProjectBySession: Map<string, string>;
  /** An empty `projectPath` removes that session's choice. */
  setWorkspaceProject: (sessionPath: string | null, projectPath: string | null) => void;

  addSession: (sessionPath: string, cwd: string) => void;
  addSessionEntry: (entry: SessionEntry) => void;
  removeSession: (sessionPath: string) => void;
  setActiveSession: (sessionPath: string | null) => void;
  updateSession: (sessionPath: string, updates: Partial<Omit<SessionEntry, 'sessionPath'>>) => void;
  setProjects: (recentProjects: ProjectDirectory[], activeProject: ProjectDirectory | null) => void;
  setProjectSessions: (sessionsByCwd: Record<string, PiSessionInfo[]>) => void;
  setProjectSessionList: (cwd: string, sessions: PiSessionInfo[]) => void;
  /**
   * A partial list from a parse still in flight. It is merged, not substituted:
   * the sidebar must not lose the rows a later chunk has not reached yet.
   */
  mergeProjectSessionList: (cwd: string, sessions: PiSessionInfo[]) => void;
  /**
   * The session file changed without a list refresh: the sidebar's row follows
   * a turn that just ended, or the title a rename wrote, without re-reading
   * every session file in the project.
   */
  patchProjectSession: (sessionPath: string, patch: ProjectSessionPatch) => void;

  sidebarExpanded: boolean;
  setSidebarExpanded: (expanded: boolean) => void;
  toggleSidebar: () => void;

  // Settings page (replaces the sidebar and the main area while open)
  settingsOpen: boolean;
  settingsSection: SettingsSectionId;
  openSettings: () => void;
  closeSettings: () => void;
  setSettingsSection: (section: SettingsSectionId) => void;

  /**
   * The packages page, in the main area beside the normal sidebar. Showing a
   * session, a new chat or another workspace tab closes it.
   */
  packagesOpen: boolean;
  openPackages: () => void;
  closePackages: () => void;

  newTaskDraftOpen: boolean;
  openNewTaskDraft: () => void;
  closeNewTaskDraft: () => void;

  // Workspace views in the main area. The tabs are fixed and never close.
  workspaceTab: WorkspaceTab;
  setWorkspaceTab: (tab: WorkspaceTab) => void;
  /** The file each project last opened in the Files tab, persisted per project: its active tab. */
  lastFileByProject: Map<string, string>;
  /** Shows the file, opening a tab for it right of the active one if it has none. */
  setLastFile: (projectPath: string, path: string) => void;
  /** The Files tab's open files per project, in tab order, persisted; past the cap, the least recent tab goes. */
  openFilesByProject: Map<string, readonly string[]>;
  /** Closing the active tab activates its right neighbour, else its left one. */
  closeFile: (projectPath: string, path: string) => void;
  /** Files tab back/forward per project, for this run only. */
  fileHistoryByProject: Map<string, FileHistory>;
  /** Call before showing the file: a project's first visit starts from the file on screen. */
  recordFileVisit: (projectPath: string, visit: FileVisit) => void;
  /** The visit to show, or null at either end. */
  stepFileHistory: (projectPath: string, step: -1 | 1) => FileVisit | null;

  // Bottom terminal panel. `terminalMounted` stays true after first open so the
  // xterm instance (and its PTY) persist while the panel is toggled hidden.
  terminalOpen: boolean;
  terminalMounted: boolean;
  toggleTerminal: () => void;
  setTerminalOpen: (open: boolean) => void;
  // Committed panel height. Live dragging updates the shared layout CSS value
  // directly, then saves the final height here when the gesture ends.
  terminalHeight: number;
  setTerminalHeight: (height: number) => void;
  terminalDragging: boolean;
  setTerminalDragging: (dragging: boolean) => void;
  // Tab strip for the currently-shown project group. The terminal controller is
  // the source of truth and mirrors the active group here so React can render it.
  terminalTabs: TerminalTabView[];
  activeTerminalTabId: string | null;
  setTerminalTabs: (tabs: TerminalTabView[], activeTabId: string | null) => void;

  // Quotes collected from the transcript, per session, waiting to be sent
  // together. Persisted in localStorage, like the chat input drafts.
  quotesBySession: Map<string, MessageQuote[]>;
  addQuote: (sessionPath: string, content: QuoteContent, comment: string) => void;
  updateQuoteComment: (sessionPath: string, quoteId: string, comment: string) => void;
  removeQuote: (sessionPath: string, quoteId: string) => void;
  setSessionQuotes: (sessionPath: string, quotes: MessageQuote[]) => void;
  /** One comment on all of a session's quotes, sent after them. */
  globalCommentBySession: Map<string, string>;
  /** An empty comment removes it. */
  setGlobalComment: (sessionPath: string, comment: string) => void;

  /**
   * Sessions a collapsed project keeps listed: the ones running when it was
   * collapsed. Here rather than in the sidebar, which unmounts while Files,
   * Git or Settings is showing.
   */
  visibleWhenCollapsedSessionIds: Record<string, Set<string>>;
  /** An empty set removes the project's entry. */
  setVisibleWhenCollapsedSessionIds: (projectPath: string, sessionIds: Set<string>) => void;

  /**
   * Parents whose subagent group is open in the sidebar; a group starts
   * collapsed. Persisted in localStorage, like the unread sessions.
   */
  expandedSubagentGroups: ReadonlySet<string>;
  setSubagentGroupsExpanded: (parentPaths: string[], expanded: boolean) => void;
  /** Sessions whose forks and subagents the sidebar hides. Persisted, like the groups. */
  collapsedSessionParents: ReadonlySet<string>;
  setSessionChildrenCollapsed: (parentPaths: string[], collapsed: boolean) => void;

  rightSidebarOpen: boolean;
  setRightSidebarOpen: (open: boolean) => void;
  toggleRightSidebar: () => void;
  /** The right sidebar's preferred width; each session keeps its own (see state/rightSidebarSessions). */
  rightSidebarWidth: number;
  setRightSidebarWidth: (width: number) => void;

  // Tool block view mode and diagram theme live in the settings store
  // (persisted preferences).

  platform: Platform;
  setPlatform: (platform: Platform) => void;

  // Auto-update status, pushed from main. Only 'downloaded' shows UI (the
  // Settings blue dot and its install entry); every other phase is transient.
  updateStatus: UpdateStatus;
  setUpdateStatus: (status: UpdateStatus) => void;

  // Navigation history (sessionPath[] stacks for back/forward)
  navigationBackStack: string[];
  navigationForwardStack: string[];

  /** Call BEFORE changing activeSessionPath to record the current session in history */
  pushNavigationHistory: (sessionPath: string) => void;
  /** Returns target sessionPath or null, updates stacks and activeSessionPath internally */
  navigateBack: () => string | null;
  /** Returns target sessionPath or null, updates stacks and activeSessionPath internally */
  navigateForward: () => string | null;
  removeFromNavigationHistory: (sessionPath: string) => void;

  // Sessions whose run finished while the user was viewing another session;
  // cleared when the session is opened. Persisted in localStorage, and kept
  // across process exits (the pool reaps idle background processes).
  unreadSessionPaths: Set<string>;

  // Tracks session paths that were manually renamed (to suppress typewriter animation)
  renamedSessionPaths: Set<string>;
  markSessionRenamed: (sessionPath: string) => void;
  clearSessionRenamed: (sessionPath: string) => void;
}

/**
 * A finished run counts as seen once its session is open in the Chat tab; on
 * Files or Git it stays unread, which is what the Chat tab's dot shows.
 */
function markSeen(
  state: AppState,
  sessionPath: string | null,
  workspaceTab: WorkspaceTab,
): Partial<AppState> {
  if (
    sessionPath === null ||
    workspaceTab !== WORKSPACE_TABS.chat ||
    !state.unreadSessionPaths.has(sessionPath)
  ) {
    return {};
  }
  const unreadSessionPaths = new Set(state.unreadSessionPaths);
  unreadSessionPaths.delete(sessionPath);
  return { unreadSessionPaths };
}

export function isAgentBusy(status: AgentStatus): boolean {
  return status === 'streaming' || status === 'tool_running';
}

export function isAgentIdle(status: AgentStatus): boolean {
  return !isAgentBusy(status);
}

/**
 * Whether `updates` would change anything. Every agent event rewrites the
 * status, and the sessions map's identity is what the app shell and the sidebar
 * re-render on, so an unchanged write has to stay a no-op.
 */
function hasSessionChange(
  existing: SessionEntry,
  updates: Partial<Omit<SessionEntry, 'sessionPath'>>,
): boolean {
  return (Object.keys(updates) as (keyof typeof updates)[]).some(
    (key) => !Object.is(existing[key], updates[key]),
  );
}

const UNREAD_SESSIONS_STORAGE_KEY = 'pigi.unreadSessionPaths';
export const EXPANDED_SUBAGENT_GROUPS_STORAGE_KEY = 'pigi.expandedSubagentGroups';
export const COLLAPSED_SESSION_PARENTS_STORAGE_KEY = 'pigi.collapsedSessionParents';

function loadPathSet(storageKey: string): Set<string> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
    return Array.isArray(parsed)
      ? new Set(parsed.filter((path): path is string => typeof path === 'string'))
      : new Set();
  } catch {
    return new Set();
  }
}

const LAST_SESSION_STORAGE_KEY = 'pigi.lastSessionPath';

/** The session that was open when the app last closed, reopened at launch. */
export function loadLastSessionPath(): string | null {
  return localStorage.getItem(LAST_SESSION_STORAGE_KEY);
}

export const QUOTES_STORAGE_KEY = 'pigi.quotesBySession';

const storedQuotes = createPersistedSessionMap({
  storageKey: QUOTES_STORAGE_KEY,
  // Quotes change on discrete actions (add, edit, delete, send).
  saveDelayMs: 300,
  parse: parseStoredQuotes,
});

export const GLOBAL_COMMENTS_STORAGE_KEY = 'pigi.globalCommentBySession';

const storedGlobalComments = createPersistedSessionMap<string>({
  storageKey: GLOBAL_COMMENTS_STORAGE_KEY,
  saveDelayMs: 300,
  parse: (value) => (typeof value === 'string' && value.trim() ? value : undefined),
});

export const LAST_FILE_STORAGE_KEY = 'pigi.lastFileByProject';

const storedLastFiles = createPersistedSessionMap<string>({
  storageKey: LAST_FILE_STORAGE_KEY,
  saveDelayMs: 300,
  parse: (value) => (typeof value === 'string' && value.length > 0 ? value : undefined),
});

export const OPEN_FILES_STORAGE_KEY = 'pigi.openFilesByProject';

const storedOpenFiles = createPersistedSessionMap<readonly string[]>({
  storageKey: OPEN_FILES_STORAGE_KEY,
  saveDelayMs: 300,
  parse: (value) =>
    Array.isArray(value) && value.every((path) => typeof path === 'string' && path.length > 0)
      ? value
      : undefined,
});

const MAX_OPEN_FILES = 8;

/**
 * The tab to drop past the cap: never the active one, else the one shown
 * longest ago. Files not shown this run (history is in memory) go first,
 * leftmost first.
 */
function leastRecentTab(
  tabs: readonly string[],
  active: string | undefined,
  history: FileHistory | undefined,
): string | undefined {
  let dropped: string | undefined;
  let oldest = Infinity;
  for (const tab of tabs) {
    if (tab === active) continue;
    const shown = history?.visits.findLastIndex((visit) => visit.filePath === tab) ?? -1;
    if (shown < oldest) {
      oldest = shown;
      dropped = tab;
    }
  }
  return dropped;
}

/** The active file always has a tab, also when its tab list expired before it. */
function loadOpenFiles(lastFiles: ReadonlyMap<string, string>): Map<string, readonly string[]> {
  const openFiles = storedOpenFiles.load();
  for (const [projectPath, path] of lastFiles) {
    const tabs = openFiles.get(projectPath) ?? [];
    if (!tabs.includes(path)) openFiles.set(projectPath, [...tabs, path]);
  }
  return openFiles;
}

function withSessionQuotes(
  quotesBySession: Map<string, MessageQuote[]>,
  sessionPath: string,
  quotes: MessageQuote[],
): Map<string, MessageQuote[]> {
  const next = new Map(quotesBySession);
  if (quotes.length > 0) {
    next.set(sessionPath, quotes);
  } else {
    next.delete(sessionPath);
  }
  return next;
}

/** `paths` added to or removed from `set`; null when that changes nothing, so no render follows. */
function withPaths(
  set: ReadonlySet<string>,
  paths: string[],
  present: boolean,
): Set<string> | null {
  if (paths.every((path) => set.has(path) === present)) return null;
  const next = new Set(set);
  for (const path of paths) {
    if (present) next.add(path);
    else next.delete(path);
  }
  return next;
}

function toProjectDirectory(path: string, name?: string): ProjectDirectory {
  return { path, name: name ?? baseName(path) };
}

/** The task a path belongs to, when the path is that task's directory. */
function taskForPath(tasks: TaskInfo[], path: string): TaskInfo | undefined {
  return tasks.find((task) => task.path === path);
}

/** The Files/Git project of a session: its own choice while that project still exists, else the active one. */
export function workspaceProjectForSession({
  recentProjects,
  activeProject,
  activeSessionPath,
  workspaceProjectBySession,
  tasks,
  sessions,
}: {
  recentProjects: ProjectDirectory[];
  activeProject: ProjectDirectory | null;
  activeSessionPath: string | null;
  workspaceProjectBySession: Map<string, string>;
  tasks: TaskInfo[];
  sessions: Map<string, SessionEntry>;
}): ProjectDirectory | null {
  const chosenPath = workspaceProjectBySession.get(activeSessionPath ?? '');
  if (chosenPath) {
    const chosen = recentProjects.find((project) => project.path === chosenPath);
    if (chosen) return chosen;
    const chosenTask = taskForPath(tasks, chosenPath);
    if (chosenTask) return toProjectDirectory(chosenTask.path, chosenTask.name);
  }
  // A task session browses the task directory: its own documents.
  const cwd = activeSessionPath ? sessions.get(activeSessionPath)?.cwd : undefined;
  const task = cwd ? tasks.find((candidate) => candidate.path === cwd) : undefined;
  if (task) return toProjectDirectory(task.path, task.name);
  return activeProject;
}

/** What a live session can change about its own listed row. */
export interface ProjectSessionPatch {
  modified?: string;
  name?: string;
}

/** The session lists with `sessionPath`'s row patched; null when nothing changes. */
function withPatchedSession(
  projectSessions: Record<string, PiSessionInfo[]>,
  cwd: string | undefined,
  sessionPath: string,
  patch: ProjectSessionPatch,
): Record<string, PiSessionInfo[]> | null {
  if (!cwd) return null;
  const listed = projectSessions[cwd];
  const index = listed?.findIndex((session) => session.path === sessionPath) ?? -1;
  if (!listed || index === -1) return null;
  const current = listed[index];
  // A timestamp only moves forward: a late patch must not age the row.
  const modified =
    patch.modified !== undefined && patch.modified > current.modified
      ? patch.modified
      : current.modified;
  const name = patch.name ?? current.name;
  if (modified === current.modified && name === current.name) return null;
  const next = listed.slice();
  next[index] = { ...current, modified, name };
  return { ...projectSessions, [cwd]: next };
}

const initialLastFiles = storedLastFiles.load();

const createAppState: StateCreator<AppState> = (set) => ({
  sessions: new Map(),
  activeSessionPath: null,
  scrollPositions: new Map(),
  setScrollPosition: (sessionPath, scrollTop) =>
    set((state) => {
      const scrollPositions = new Map(state.scrollPositions);
      scrollPositions.set(sessionPath, scrollTop);
      return { scrollPositions };
    }),

  recentProjects: [],
  activeProject: null,
  projectSessions: {},
  workspaceProjectBySession: new Map(),
  setWorkspaceProject: (sessionPath, projectPath) =>
    set((state) => {
      const key = sessionPath ?? '';
      if ((state.workspaceProjectBySession.get(key) ?? null) === projectPath) return {};
      const workspaceProjectBySession = new Map(state.workspaceProjectBySession);
      if (projectPath) workspaceProjectBySession.set(key, projectPath);
      else workspaceProjectBySession.delete(key);
      return { workspaceProjectBySession };
    }),

  addSession: (sessionPath, cwd) =>
    set((state) => {
      const sessions = new Map(state.sessions);
      sessions.set(sessionPath, {
        sessionPath,
        persistedSessionId: '',
        status: 'idle',
        title: 'New chat',
        cwd,
        createdAt: new Date().toISOString(),
        model: null,
        thinkingLevel: null,
        contextUsage: null,
        autoCompactionEnabled: false,
        messageCount: 0,
        error: null,
      });
      return { sessions };
    }),

  addSessionEntry: (entry) =>
    set((state) => {
      const sessions = new Map(state.sessions);
      sessions.set(entry.sessionPath, entry);
      return { sessions };
    }),

  removeSession: (sessionPath) =>
    set((state) => {
      const sessions = new Map(state.sessions);
      sessions.delete(sessionPath);
      const activeSessionPath =
        state.activeSessionPath === sessionPath ? null : state.activeSessionPath;
      return { sessions, activeSessionPath };
    }),

  setActiveSession: (activeSessionPath) =>
    set((state) => ({
      activeSessionPath,
      packagesOpen: false,
      ...markSeen(state, activeSessionPath, state.workspaceTab),
    })),

  updateSession: (sessionPath, updates) =>
    set((state) => {
      const existing = state.sessions.get(sessionPath);
      if (!existing || !hasSessionChange(existing, updates)) {
        return state;
      }
      const sessions = new Map(state.sessions);
      sessions.set(sessionPath, { ...existing, ...updates });
      const finishedUnseen =
        updates.status !== undefined &&
        isAgentBusy(existing.status) &&
        !isAgentBusy(updates.status) &&
        (sessionPath !== state.activeSessionPath || state.workspaceTab !== WORKSPACE_TABS.chat);
      if (!finishedUnseen || state.unreadSessionPaths.has(sessionPath)) {
        return { sessions };
      }
      const unreadSessionPaths = new Set(state.unreadSessionPaths);
      unreadSessionPaths.add(sessionPath);
      return { sessions, unreadSessionPaths };
    }),

  setProjects: (recentProjects, activeProject) => set({ recentProjects, activeProject }),

  tasks: [],
  setTasks: (tasks) => set({ tasks }),
  upsertTask: (task) =>
    set((state) => {
      const index = state.tasks.findIndex((candidate) => candidate.path === task.path);
      if (index === -1) return { tasks: [task, ...state.tasks] };
      const tasks = state.tasks.slice();
      tasks[index] = task;
      return { tasks };
    }),

  setProjectSessions: (projectSessions) => set({ projectSessions }),
  setProjectSessionList: (cwd, sessions) =>
    set((state) => ({
      projectSessions: {
        ...state.projectSessions,
        [cwd]: sessions,
      },
    })),

  mergeProjectSessionList: (cwd, sessions) =>
    set((state) => {
      const listed = state.projectSessions[cwd] ?? [];
      const byPath = new Map(listed.map((session) => [session.path, session]));
      for (const session of sessions) byPath.set(session.path, session);
      return {
        projectSessions: { ...state.projectSessions, [cwd]: [...byPath.values()] },
      };
    }),

  patchProjectSession: (sessionPath, patch) =>
    set((state) => {
      const next = withPatchedSession(
        state.projectSessions,
        state.sessions.get(sessionPath)?.cwd,
        sessionPath,
        patch,
      );
      return next ? { projectSessions: next } : {};
    }),

  sidebarExpanded: true,
  setSidebarExpanded: (expanded) => set({ sidebarExpanded: expanded }),
  toggleSidebar: () => set((s) => ({ sidebarExpanded: !s.sidebarExpanded })),

  settingsOpen: false,
  settingsSection: DEFAULT_SETTINGS_SECTION,
  openSettings: () => set({ settingsOpen: true }),
  closeSettings: () => set({ settingsOpen: false }),
  setSettingsSection: (settingsSection) => set({ settingsSection }),

  packagesOpen: false,
  openPackages: () => set({ packagesOpen: true, settingsOpen: false }),
  closePackages: () => set({ packagesOpen: false }),

  newTaskDraftOpen: false,
  openNewTaskDraft: () => set({ newTaskDraftOpen: true, sidebarExpanded: true }),
  closeNewTaskDraft: () => set({ newTaskDraftOpen: false }),

  workspaceTab: WORKSPACE_TABS.chat,
  setWorkspaceTab: (workspaceTab) =>
    set((state) => ({
      workspaceTab,
      packagesOpen: false,
      ...markSeen(state, state.activeSessionPath, workspaceTab),
    })),
  lastFileByProject: initialLastFiles,
  setLastFile: (projectPath, path) =>
    set((state) => {
      const active = state.lastFileByProject.get(projectPath);
      const tabs = state.openFilesByProject.get(projectPath) ?? [];
      const hasTab = tabs.includes(path);
      if (active === path && hasTab) return {};
      const activeIndex = active === undefined ? -1 : tabs.indexOf(active);
      const insertAt = activeIndex === -1 ? tabs.length : activeIndex + 1;
      const lastFileByProject = new Map(state.lastFileByProject).set(projectPath, path);
      if (hasTab) return { lastFileByProject };
      const dropped =
        tabs.length < MAX_OPEN_FILES
          ? undefined
          : leastRecentTab(tabs, active, state.fileHistoryByProject.get(projectPath));
      const opened = tabs.toSpliced(insertAt, 0, path).filter((tab) => tab !== dropped);
      return {
        lastFileByProject,
        openFilesByProject: new Map(state.openFilesByProject).set(projectPath, opened),
      };
    }),
  openFilesByProject: loadOpenFiles(initialLastFiles),
  closeFile: (projectPath, path) =>
    set((state) => {
      const tabs = state.openFilesByProject.get(projectPath) ?? [];
      const index = tabs.indexOf(path);
      if (index === -1) return {};
      const remaining = tabs.toSpliced(index, 1);
      const openFilesByProject = new Map(state.openFilesByProject).set(projectPath, remaining);
      if (state.lastFileByProject.get(projectPath) !== path) return { openFilesByProject };
      const lastFileByProject = new Map(state.lastFileByProject);
      const next = remaining[index] ?? remaining[index - 1];
      if (next === undefined) {
        lastFileByProject.delete(projectPath);
        return { openFilesByProject, lastFileByProject };
      }
      lastFileByProject.set(projectPath, next);
      // The tab that comes forward is a visit, so Back returns to the closed file.
      const history = state.fileHistoryByProject.get(projectPath) ?? EMPTY_FILE_HISTORY;
      const fileHistoryByProject = new Map(state.fileHistoryByProject).set(
        projectPath,
        addFileVisit(history, { filePath: next, lines: null }),
      );
      return { openFilesByProject, lastFileByProject, fileHistoryByProject };
    }),
  fileHistoryByProject: new Map(),
  recordFileVisit: (projectPath, visit) =>
    set((state) => {
      const shown = state.lastFileByProject.get(projectPath);
      const history =
        state.fileHistoryByProject.get(projectPath) ??
        (shown ? addFileVisit(EMPTY_FILE_HISTORY, { filePath: shown, lines: null }) : null) ??
        EMPTY_FILE_HISTORY;
      const next = addFileVisit(history, visit);
      if (next === history) return {};
      return { fileHistoryByProject: new Map(state.fileHistoryByProject).set(projectPath, next) };
    }),
  stepFileHistory: (projectPath, step) => {
    let visit: FileVisit | null = null;
    set((state) => {
      const history = state.fileHistoryByProject.get(projectPath);
      const next = history && moveInFileHistory(history, step);
      if (!next) return {};
      visit = next.visits[next.index] ?? null;
      return { fileHistoryByProject: new Map(state.fileHistoryByProject).set(projectPath, next) };
    });
    return visit;
  },

  terminalOpen: false,
  terminalMounted: false,
  toggleTerminal: () =>
    set((s) => {
      const terminalOpen = !s.terminalOpen;
      return { terminalOpen, terminalMounted: s.terminalMounted || terminalOpen };
    }),
  setTerminalOpen: (open) =>
    set((s) => ({ terminalOpen: open, terminalMounted: s.terminalMounted || open })),
  terminalHeight: TERMINAL_DEFAULT_HEIGHT,
  setTerminalHeight: (height) => set({ terminalHeight: height }),
  terminalDragging: false,
  setTerminalDragging: (dragging) => set({ terminalDragging: dragging }),
  terminalTabs: [],
  activeTerminalTabId: null,
  setTerminalTabs: (terminalTabs, activeTerminalTabId) =>
    set({ terminalTabs, activeTerminalTabId }),

  quotesBySession: storedQuotes.load(),
  addQuote: (sessionPath, content, comment) => {
    const quote: MessageQuote = { id: crypto.randomUUID(), ...content, comment };
    set((state) => ({
      quotesBySession: withSessionQuotes(state.quotesBySession, sessionPath, [
        ...(state.quotesBySession.get(sessionPath) ?? []),
        quote,
      ]),
    }));
    ensureQuoteTab();
  },
  updateQuoteComment: (sessionPath, quoteId, comment) =>
    set((state) => {
      const quotes = (state.quotesBySession.get(sessionPath) ?? []).map((quote) =>
        quote.id === quoteId ? { ...quote, comment } : quote,
      );
      return { quotesBySession: withSessionQuotes(state.quotesBySession, sessionPath, quotes) };
    }),
  removeQuote: (sessionPath, quoteId) =>
    set((state) => {
      const quotes = (state.quotesBySession.get(sessionPath) ?? []).filter(
        (quote) => quote.id !== quoteId,
      );
      return { quotesBySession: withSessionQuotes(state.quotesBySession, sessionPath, quotes) };
    }),
  setSessionQuotes: (sessionPath, quotes) =>
    set((state) => ({
      quotesBySession: withSessionQuotes(state.quotesBySession, sessionPath, quotes),
    })),
  visibleWhenCollapsedSessionIds: {},
  setVisibleWhenCollapsedSessionIds: (projectPath, sessionIds) =>
    set((state) => {
      if (sessionIds.size === 0 && !(projectPath in state.visibleWhenCollapsedSessionIds)) {
        return {};
      }
      const visibleWhenCollapsedSessionIds = { ...state.visibleWhenCollapsedSessionIds };
      if (sessionIds.size > 0) {
        visibleWhenCollapsedSessionIds[projectPath] = sessionIds;
      } else {
        delete visibleWhenCollapsedSessionIds[projectPath];
      }
      return { visibleWhenCollapsedSessionIds };
    }),
  globalCommentBySession: storedGlobalComments.load(),
  setGlobalComment: (sessionPath, comment) =>
    set((state) => {
      const globalCommentBySession = new Map(state.globalCommentBySession);
      if (comment) {
        globalCommentBySession.set(sessionPath, comment);
      } else {
        globalCommentBySession.delete(sessionPath);
      }
      return { globalCommentBySession };
    }),

  expandedSubagentGroups: loadPathSet(EXPANDED_SUBAGENT_GROUPS_STORAGE_KEY),
  setSubagentGroupsExpanded: (parentPaths, expanded) =>
    set((state) => {
      const expandedSubagentGroups = withPaths(state.expandedSubagentGroups, parentPaths, expanded);
      return expandedSubagentGroups ? { expandedSubagentGroups } : {};
    }),
  collapsedSessionParents: loadPathSet(COLLAPSED_SESSION_PARENTS_STORAGE_KEY),
  setSessionChildrenCollapsed: (parentPaths, collapsed) =>
    set((state) => {
      const collapsedSessionParents = withPaths(
        state.collapsedSessionParents,
        parentPaths,
        collapsed,
      );
      return collapsedSessionParents ? { collapsedSessionParents } : {};
    }),

  rightSidebarOpen: true,
  setRightSidebarOpen: (open) => set({ rightSidebarOpen: open }),
  toggleRightSidebar: () => set((state) => ({ rightSidebarOpen: !state.rightSidebarOpen })),
  rightSidebarWidth: RIGHT_SIDEBAR_DEFAULT_WIDTH,
  setRightSidebarWidth: (rightSidebarWidth) => set({ rightSidebarWidth }),

  platform: 'unknown',
  setPlatform: (platform) => set({ platform }),

  updateStatus: { phase: 'idle' },
  setUpdateStatus: (status) => set({ updateStatus: status }),

  navigationBackStack: [],
  navigationForwardStack: [],

  pushNavigationHistory: (sessionPath) =>
    set((state) => {
      if (sessionPath === state.activeSessionPath) return {};
      // Remove target from backStack to avoid duplicates when toggling
      // between sessions (e.g. Ctrl+Tab D↔C keeps backStack clean).
      const backStack = state.navigationBackStack.filter((p) => p !== sessionPath);
      if (state.activeSessionPath) {
        backStack.push(state.activeSessionPath);
      }
      return {
        navigationBackStack: backStack,
        navigationForwardStack: [],
      };
    }),

  navigateBack: () => {
    let targetPath: string | null = null;
    set((state) => {
      if (state.navigationBackStack.length === 0) return {};
      const nextBackStack = [...state.navigationBackStack];
      targetPath = nextBackStack.pop()!;
      const nextForwardStack = [...state.navigationForwardStack];
      if (state.activeSessionPath && !nextForwardStack.includes(state.activeSessionPath)) {
        nextForwardStack.push(state.activeSessionPath);
      }
      return {
        navigationBackStack: nextBackStack,
        navigationForwardStack: nextForwardStack,
      };
    });
    return targetPath;
  },

  navigateForward: () => {
    let targetPath: string | null = null;
    set((state) => {
      if (state.navigationForwardStack.length === 0) return {};
      const nextForwardStack = [...state.navigationForwardStack];
      targetPath = nextForwardStack.pop()!;
      const nextBackStack = [...state.navigationBackStack];
      if (state.activeSessionPath && !nextBackStack.includes(state.activeSessionPath)) {
        nextBackStack.push(state.activeSessionPath);
      }
      return {
        navigationBackStack: nextBackStack,
        navigationForwardStack: nextForwardStack,
      };
    });
    return targetPath;
  },

  removeFromNavigationHistory: (sessionPath) =>
    set((state) => ({
      navigationBackStack: state.navigationBackStack.filter((p) => p !== sessionPath),
      navigationForwardStack: state.navigationForwardStack.filter((p) => p !== sessionPath),
    })),

  unreadSessionPaths: loadPathSet(UNREAD_SESSIONS_STORAGE_KEY),

  renamedSessionPaths: new Set(),
  markSessionRenamed: (sessionPath) =>
    set((state) => {
      const next = new Set(state.renamedSessionPaths);
      next.add(sessionPath);
      return { renamedSessionPaths: next };
    }),
  clearSessionRenamed: (sessionPath) =>
    set((state) => {
      const next = new Set(state.renamedSessionPaths);
      next.delete(sessionPath);
      return { renamedSessionPaths: next };
    }),
});

// Field subscriptions (see sessionResourceReload): a listener that only cares
// about one slice must not run on every commit.
export const useAppStore = create<AppState>()(subscribeWithSelector(createAppState));

useAppStore.subscribe((state, previous) => {
  if (state.activeSessionPath !== previous.activeSessionPath) {
    if (state.activeSessionPath) {
      localStorage.setItem(LAST_SESSION_STORAGE_KEY, state.activeSessionPath);
    } else {
      localStorage.removeItem(LAST_SESSION_STORAGE_KEY);
    }
  }
  if (state.unreadSessionPaths !== previous.unreadSessionPaths) {
    localStorage.setItem(
      UNREAD_SESSIONS_STORAGE_KEY,
      JSON.stringify([...state.unreadSessionPaths]),
    );
  }
  if (state.expandedSubagentGroups !== previous.expandedSubagentGroups) {
    localStorage.setItem(
      EXPANDED_SUBAGENT_GROUPS_STORAGE_KEY,
      JSON.stringify([...state.expandedSubagentGroups]),
    );
  }
  if (state.collapsedSessionParents !== previous.collapsedSessionParents) {
    localStorage.setItem(
      COLLAPSED_SESSION_PARENTS_STORAGE_KEY,
      JSON.stringify([...state.collapsedSessionParents]),
    );
  }
  if (state.quotesBySession !== previous.quotesBySession) {
    storedQuotes.save(state.quotesBySession);
  }
  if (state.globalCommentBySession !== previous.globalCommentBySession) {
    storedGlobalComments.save(state.globalCommentBySession);
  }
  if (state.openFilesByProject !== previous.openFilesByProject) {
    storedOpenFiles.save(state.openFilesByProject);
  }
  if (state.lastFileByProject !== previous.lastFileByProject) {
    storedLastFiles.save(state.lastFileByProject);
  }
});
