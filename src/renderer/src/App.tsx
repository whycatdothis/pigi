import {
  useEffect,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { toast } from 'sonner';
import { useShallow } from 'zustand/react/shallow';
import {
  isAgentBusy,
  loadLastSessionPath,
  useAppStore,
  workspaceProjectForSession,
  type SessionEntry,
} from './state/appStore';
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts';
import { useShortcutsStore } from './state/shortcutsStore';
import { useSessionTreeNavigation } from './hooks/useSessionTreeNavigation';
import { formatShortcutLabel } from './shortcuts/formatShortcutLabel';
import { detectPlatform } from './lib/platform';
import {
  detachTranscriptSession,
  disposeTranscriptSession,
  ensureTranscriptSession,
  getTranscriptController,
  markSessionHydrated,
} from './hooks/useTranscript';
import { useSessionChat } from './hooks/useSessionChat';
import { useModelCatalog } from './hooks/useModelCatalog';
import { useEscapeAbortScope } from './hooks/useEscapeAbortScope';
import {
  TranscriptController,
  type TranscriptNode,
  type UserNode,
} from './state/transcriptController';
import {
  resumeSession,
  createSession,
  prompt,
  steer,
  compact,
  reload,
  getProjects,
  getState,
  getSessionOptions,
  getAuthProviders,
  loginOAuth,
  loginApiKey,
  logout,
  listProjectSessions,
  onProjectSessionsChunk,
  openProjectDirectory,
  openOneOffChat,
  setActiveProject,
  touchSession,
  setModel,
  setThinkingLevel,
  removeProject,
  reorderProjects,
  renameSession,
  readSessionMessages,
  abortBranchSummary,
  listTasks,
  createTask,
  updateTask,
} from './services/piAgentClient';
import type {
  AuthProviderInfo,
  ModelInfo,
  PiSessionInfo,
  ProjectDirectory,
  PromptInput,
  SkillSlashCommand,
  TaskUpdate,
  ThinkingLevel,
} from '../../shared/ipcContract';
import { clampThinkingLevelTo } from '../../shared/thinkingLevels';
import { installRemoteCommands } from './services/remoteCommands';
import {
  attachmentFilePaths,
  attachmentImageSources,
  chatMessageTitle,
  toPromptAttachments,
  type ChatAttachment,
} from './lib/chatAttachments';
import Sidebar from './components/sidebar';
import SettingsSidebar from './components/settings/SettingsSidebar';
import SettingsPage from './components/settings/SettingsPage';
import SessionToolbar from './components/session/SessionToolbar';
import MessageList, { type MessageListHandle } from './components/transcript/MessageList';
import SessionTreeDialog from './components/sessionTree/SessionTreeDialog';
import BranchSummaryPrompt from './components/sessionTree/BranchSummaryPrompt';
import { MessageActionsContext, type MessageActions } from './components/message/messageActions';
import { ChatFilesContext, type ChatFiles } from './components/message/chatFiles';
import { projectRelativePath } from './lib/projectFileLinks';
import type { LineRange } from './lib/filePathCandidates';
import { SessionTreeHelpContext } from './components/sessionTree/sessionTreeHelp';
import SessionTreeHelpDialog from './components/sessionTree/SessionTreeHelpDialog';
import TerminalPanel from './components/terminal/TerminalPanel';
import ChatInput, { type ChatInputHandle } from './components/chatInput';
import RightSidebar, { RightSidebarEqualGuide } from './components/rightSidebar/RightSidebar';
import ChatSurface from './components/chat/ChatSurface';
import { openSideChatSession, sendToSideChat } from './services/sideChatSession';
import LoginDialog from './components/app/LoginDialog';
import WorkspaceHeader from './components/app/WorkspaceHeader';
import { WelcomeScreen } from './components/app/WelcomeScreen';
import type { FileLineTarget } from './components/files/FileViewer';
import CommandPalette, { type PaletteTab } from './components/palette/CommandPalette';
import PanelTabView from './components/tabs/PanelTabView';
import RightPanelDropZone from './components/tabs/RightPanelDropZone';
import { PanelWorkspaceContext } from './components/tabs/PanelWorkspaceContext';
import PackagesPage from './components/packages/PackagesPage';
import { reloadSessionResources } from './lib/sessionResourceReload';
import { SidebarProvider } from './components/ui/sidebar';
import { SidebarToggle } from './components/sidebar/sidebarToggle';
import { cn } from './lib/utils';
import { getProjectSessions } from './lib/projectSessions';
import { WORKSPACE_TABS, type WorkspaceTab } from './lib/workspaceTabs';
import { CHAT_TAB_ID } from './lib/panelTabs';
import { focusedPanelIsFiles, usePanelTabsStore } from './state/panelTabsStore';
import {
  TERMINAL_HEIGHT_PROPERTY,
  TERMINAL_HEIGHT_VALUE,
  SIDEBAR_DEFAULT_WIDTH,
  SIDEBAR_MIN_WIDTH,
  SIDEBAR_MAX_WIDTH,
  SIDEBAR_WIDTH_PROPERTY,
  RIGHT_SIDEBAR_MIN_WIDTH,
  RIGHT_SIDEBAR_EQUAL_SNAP_PX,
  RIGHT_SIDEBAR_EQUAL_RELEASE_PX,
  RIGHT_SIDEBAR_PREFERRED_WIDTH_PROPERTY,
  RIGHT_SIDEBAR_WIDTH_PROPERTY,
  rightSidebarSplitWidth,
  sidebarToggleLeft,
  SIDEBAR_TOGGLE_CLEARANCE_PX,
  SIDEBAR_TRANSITION_CLASS_NAME,
} from './lib/layoutConstants';
import { usePanelResize } from './hooks/usePanelResize';
import { rightSidebarSessionKey, switchRightSidebarSession } from './state/rightSidebarSessions';
import { usePanelTabActions } from './hooks/usePanelTabActions';
import { usePanelWorkspaceValue } from './hooks/usePanelWorkspaceValue';
import { useGitBranch } from './hooks/useGitBranch';
import { useUpdateInstall } from './hooks/useUpdateInstall';

/** User prompt texts from a transcript, most recent last (for chat input recall). */
function extractUserHistory(nodes: TranscriptNode[]): string[] {
  return nodes
    .filter((node) => node.role === 'user')
    .map((node) => node.text)
    .filter((text) => text.length > 0);
}

/** Read once: App re-renders on every streaming update. */
const LAST_SESSION_PATH_AT_LAUNCH = loadLastSessionPath();

function App(): React.JSX.Element {
  const [sidebarWidth, setSidebarWidth] = useState(SIDEBAR_DEFAULT_WIDTH);
  const sidebarRef = useRef<HTMLDivElement>(null);
  const [rightSidebarEqualGuide, setRightSidebarEqualGuide] = useState(false);
  const rightSidebarSnapLatchedRef = useRef(false);
  const rightSidebarRef = useRef<HTMLDivElement>(null);
  const rightSidebarContentRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  // Used only for immediate sidebar feedback while a persisted session is resuming.
  const [pendingSelectedPath, setPendingSelectedPath] = useState<string | null>(null);
  const {
    activeSessionPath,
    sessions,
    addSession,
    addSessionEntry,
    setActiveSession,
    removeSession,
    activeProject,
    recentProjects,
    projectSessions,
    setProjectSessionList,
    mergeProjectSessionList,
    navigationBackStack,
    pushNavigationHistory,
    removeFromNavigationHistory,
    terminalOpen,
    terminalMounted,
    toggleTerminal,
    terminalHeight,
    sidebarExpanded,
    rightSidebarOpen,
    rightSidebarWidth,
    setRightSidebarWidth,
    platform,
    settingsOpen,
    packagesOpen,
    settingsSection,
    openSettings,
    closeSettings,
    setSettingsSection,
    lastFileByProject,
    workspaceProjectBySession,
    tasks,
  } = useAppStore(
    useShallow((state) => ({
      activeSessionPath: state.activeSessionPath,
      sessions: state.sessions,
      addSession: state.addSession,
      addSessionEntry: state.addSessionEntry,
      setActiveSession: state.setActiveSession,
      removeSession: state.removeSession,
      activeProject: state.activeProject,
      recentProjects: state.recentProjects,
      tasks: state.tasks,
      projectSessions: state.projectSessions,
      setProjectSessionList: state.setProjectSessionList,
      mergeProjectSessionList: state.mergeProjectSessionList,
      navigationBackStack: state.navigationBackStack,
      pushNavigationHistory: state.pushNavigationHistory,
      removeFromNavigationHistory: state.removeFromNavigationHistory,
      terminalOpen: state.terminalOpen,
      terminalMounted: state.terminalMounted,
      toggleTerminal: state.toggleTerminal,
      terminalHeight: state.terminalHeight,
      sidebarExpanded: state.sidebarExpanded,
      rightSidebarOpen: state.rightSidebarOpen,
      rightSidebarWidth: state.rightSidebarWidth,
      setRightSidebarWidth: state.setRightSidebarWidth,
      platform: state.platform,
      settingsOpen: state.settingsOpen,
      packagesOpen: state.packagesOpen,
      settingsSection: state.settingsSection,
      openSettings: state.openSettings,
      closeSettings: state.closeSettings,
      setSettingsSection: state.setSettingsSection,
      lastFileByProject: state.lastFileByProject,
      workspaceProjectBySession: state.workspaceProjectBySession,
    })),
  );

  const leftTabs = usePanelTabsStore((state) => state.tabsBySide.left);
  const leftActiveTabId = usePanelTabsStore((state) => state.activeTabBySide.left);
  const leftActiveTab = leftTabs.find((tab) => tab.id === leftActiveTabId) ?? null;
  useEffect(() => {
    useAppStore.getState().setWorkspaceTab(leftActiveTab?.type ?? 'chat');
  }, [leftActiveTab?.type]);

  const {
    pendingUpdateVersion,
    checkForUpdates: handleCheckForUpdates,
    installUpdate: handleInstallUpdate,
  } = useUpdateInstall();

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteInitialTab, setPaletteInitialTab] = useState<PaletteTab>('all');
  const [paletteAutoPreselect, setPaletteAutoPreselect] = useState(false);
  // A fresh key per open resets the query and lands on the requested tab.
  const [paletteKey, setPaletteKey] = useState(0);
  // Re-opening the current file bumps this revision, so the viewer re-reads it
  // instead of showing what the agent changed since it was opened.
  const [fileRevision, setFileRevision] = useState(0);
  // The lines a chat link asked for; a new object per open, so following the
  // same link again scrolls back to them.
  const [fileLineTarget, setFileLineTarget] = useState<FileLineTarget | null>(null);
  // A directory a link pointed at: the tree opens to it. A new object per
  // click, so following the same link again reveals it again.
  const [revealedDirectory, setRevealedDirectory] = useState<{
    projectPath: string;
    path: string;
  } | null>(null);

  const activeSession = activeSessionPath ? (sessions.get(activeSessionPath) ?? null) : null;
  const activeProjectPath = activeProject?.path ?? null;
  const workspaceProject = useMemo(
    () =>
      workspaceProjectForSession({
        recentProjects,
        activeProject,
        activeSessionPath,
        workspaceProjectBySession,
        tasks,
        sessions,
      }),
    [recentProjects, activeProject, activeSessionPath, workspaceProjectBySession, tasks, sessions],
  );
  const workspaceProjectPath = workspaceProject?.path ?? null;
  // The task section the Files/Git project picker shows for a task session.
  const activeTaskCwd = activeSession?.cwd;
  const taskProject = useMemo(() => {
    const task = tasks.find((candidate) => candidate.path === activeTaskCwd);
    return task ? { path: task.path, name: task.name } : null;
  }, [tasks, activeTaskCwd]);
  // The new-session composer's task workspaces; hidden tasks stay out of it.
  const pickerTasks = useMemo(() => tasks.filter((task) => !task.hidden), [tasks]);
  // The composer's project chip names a picked task by its display name, not
  // the directory's birth name.
  const composerProject = useMemo(() => {
    if (!activeProject) return activeProject;
    const task = tasks.find((candidate) => candidate.path === activeProject.path);
    return task ? { ...activeProject, name: task.name } : activeProject;
  }, [activeProject, tasks]);
  // What the session works in. Quotes from another project need an absolute
  // reference, because the agent resolves relative paths against this one.
  const sessionProjectPath = activeSession?.cwd ?? activeProjectPath;
  const activeCwd = activeSession?.cwd ?? activeProjectPath ?? window.piApi.getCwd();
  const { createTab: createPanelTab, focusOrCreateTab } = usePanelTabActions(activeCwd);
  const findSessionByPath = useCallback(
    (path: string): PiSessionInfo | undefined => {
      for (const cwd of Object.keys(projectSessions)) {
        const found = projectSessions[cwd].find((s) => s.path === path);
        if (found) return found;
      }
      return undefined;
    },
    [projectSessions],
  );
  // Terminal tabs are grouped per project (a session's cwd is its project
  // path), so switching sessions within a project keeps the same terminal
  // tabs. Prefer the pending selection: it is known synchronously, while the
  // store's activeProject lands via IPC — deriving the key from activeProject
  // alone could briefly open the group of the project the user just left.
  const pendingTerminalSession = pendingSelectedPath
    ? findSessionByPath(pendingSelectedPath)
    : undefined;
  const terminalProjectCwd = pendingTerminalSession?.cwd ?? activeCwd;
  // The picker has two model sources: the session-scoped list (authoritative
  // for sessions created with an explicit model list) and the global catalog
  // pushed from main (for drafts and unscoped sessions). Scoped wins when
  // non-empty. The scoped list is tagged with its owning session, so a stale
  // list can never bleed into another session's (or a draft's) picker.
  const { models: catalogModels, refresh: handleRequestModelRefresh } = useModelCatalog();
  const [scoped, setScoped] = useState<{ sessionPath: string; models: ModelInfo[] } | null>(null);
  const scopedModels = scoped && scoped.sessionPath === activeSessionPath ? scoped.models : [];
  const modelOptions = scopedModels.length > 0 ? scopedModels : catalogModels;
  const [sessionThinkingLevels, setSessionThinkingLevels] = useState<ThinkingLevel[]>([]);
  const [skillOptions, setSkillOptions] = useState<SkillSlashCommand[]>([]);
  const selectedSessionPath = pendingSelectedPath ?? activeSessionPath ?? null;
  const {
    transcript,
    restoreInputs,
    setRestoreInputs,
    handleRestoredInputs,
    send: sendSessionMessage,
    handleAbort: abortSession,
    handleEditQueuedMessage,
    userHistory,
  } = useSessionChat(activeSessionPath);
  const [loginDialogOpen, setLoginDialogOpen] = useState(false);
  const [authProviders, setAuthProviders] = useState<AuthProviderInfo[]>([]);
  const chatInputRef = useRef<ChatInputHandle>(null);
  const messageListRef = useRef<MessageListHandle>(null);
  // Bumped whenever the session grows, so an open tree dialog refreshes itself.
  const sessionTreeRevision = `${transcript.nodes.length}:${transcript.status}`;
  // A branch summary owns the session's turn; the abort path below needs to
  // know, and the tree navigation sets it while it runs one.
  const [branchSummaryBusy, setBranchSummaryBusy] = useState(false);
  const prevTerminalOpenRef = useRef(terminalOpen);
  useEffect(() => {
    if (prevTerminalOpenRef.current && !terminalOpen) {
      chatInputRef.current?.focus();
    }
    prevTerminalOpenRef.current = terminalOpen;
  }, [terminalOpen]);
  const lastModelRef = useRef<{ provider: string; id: string } | null>(null);
  const lastThinkingLevelRef = useRef<ThinkingLevel | null>(null);
  // State mirrors of refs for render access (updated alongside refs).
  const [lastModelSnapshot, setLastModelSnapshot] = useState<{
    provider: string;
    id: string;
  } | null>(null);
  const [lastThinkingLevelSnapshot, setLastThinkingLevelSnapshot] = useState<ThinkingLevel | null>(
    null,
  );

  // Draft chat: shown immediately on "new", no process/session until first message.
  const [isDraftChat, setIsDraftChat] = useState(false);
  // Lazy initializer: `useRef(new …)` would build and drop a controller on
  // every render, and App renders on every streaming batch.
  const [draftController] = useState(() => new TranscriptController());
  // True while the draft's createSession is in-flight (prevents duplicate spawns).
  const [isDraftSpawning, setIsDraftSpawning] = useState(false);
  const isDraftSpawningRef = useRef(false);
  const draftSubscribe = useCallback(
    (onStoreChange: () => void) => draftController.subscribe(onStoreChange),
    [draftController],
  );
  const draftGetSnapshot = useCallback(() => draftController.state, [draftController]);
  const draftState = useSyncExternalStore(draftSubscribe, draftGetSnapshot);
  const isDraftEmpty = draftState.nodes.length === 0;

  // User prompt history for up/down arrow recall in the chat input
  // (most recent last). Builtin slash commands never create user nodes, so
  // this contains only real prompts.
  const draftUserHistory = useMemo(() => extractUserHistory(draftState.nodes), [draftState.nodes]);

  // Draft mode derives thinking levels from the catalog (last-used model
  // first, otherwise the first model); sessions own theirs via
  // get_session_options. This is render-time derivation (not an effect), so
  // a late-arriving lastModel seed — the last session's model is read
  // asynchronously on first load — recomputes it like any derived value.
  const draftThinkingLevels = useMemo(() => {
    const matched = lastModelSnapshot
      ? catalogModels.find(
          (model) =>
            model.id === lastModelSnapshot.id && model.provider === lastModelSnapshot.provider,
        )
      : null;
    return matched?.thinkingLevels ?? catalogModels[0]?.thinkingLevels ?? [];
  }, [catalogModels, lastModelSnapshot]);

  // The remembered level may come from a different model (or a session file
  // written by another tool); clamp it to what the draft model supports so
  // the picker never shows a level the model doesn't have. The raw snapshot
  // is kept — the backend clamps identically on session creation.
  const draftThinkingLevel = useMemo(() => {
    if (!lastThinkingLevelSnapshot) return null;
    if (draftThinkingLevels.length === 0) return lastThinkingLevelSnapshot;
    return clampThinkingLevelTo(lastThinkingLevelSnapshot, draftThinkingLevels);
  }, [lastThinkingLevelSnapshot, draftThinkingLevels]);

  // Synthetic session entry for draft mode — provides model/thinking display.
  const draftSession = useMemo((): SessionEntry | null => {
    if (!isDraftChat) return null;
    const resolvedModel =
      lastModelSnapshot && modelOptions.length > 0
        ? (modelOptions.find(
            (m) => m.id === lastModelSnapshot.id && m.provider === lastModelSnapshot.provider,
          ) ?? null)
        : null;
    return {
      sessionPath: '',
      persistedSessionId: '',
      status: 'idle' as const,
      title: '',
      cwd: activeCwd,
      createdAt: '',
      model: resolvedModel,
      thinkingLevel: draftThinkingLevel,
      contextUsage: null,
      autoCompactionEnabled: false,
      messageCount: 0,
      error: null,
    };
  }, [isDraftChat, modelOptions, activeCwd, lastModelSnapshot, draftThinkingLevel]);

  // Pending prompt buffer: holds messages sent before the utility process is ready.
  const pendingPromptsRef = useRef<Map<string, PromptInput[]>>(new Map());
  // Tracks sessions whose utility process is still spawning.
  const pendingResumesRef = useRef<Set<string>>(new Set());
  // Bumped by every session selection. A resume that awaited (project IPC,
  // reading a large session file) must not select its session or project
  // over a click that came after it: that left one session showing with the
  // other's project in Files and Git.
  const selectionRequestRef = useRef(0);

  const refreshSessionState = useCallback(async (sessionId: string): Promise<void> => {
    try {
      const sessionState = await getState(sessionId);
      useAppStore.getState().updateSession(sessionId, {
        model: sessionState.model,
        thinkingLevel: sessionState.thinkingLevel,
        contextUsage: sessionState.contextUsage,
        autoCompactionEnabled: sessionState.autoCompactionEnabled,
        messageCount: sessionState.messageCount,
      });
      if (sessionState.model) {
        lastModelRef.current = {
          provider: sessionState.model.provider,
          id: sessionState.model.id,
        };
        setLastModelSnapshot({ provider: sessionState.model.provider, id: sessionState.model.id });
      }
      if (sessionState.thinkingLevel) {
        lastThinkingLevelRef.current = sessionState.thinkingLevel;
        setLastThinkingLevelSnapshot(sessionState.thinkingLevel);
      }
    } catch (err) {
      console.error('Failed to refresh session state:', err);
    }
  }, []);

  const refreshSessionOptions = useCallback(async (sessionId: string): Promise<void> => {
    try {
      const options = await getSessionOptions(sessionId);
      // Only write if this session still owns the shared option state. A refresh
      // that resolves after the user switched sessions or entered a draft must
      // not clobber the new owner's picker.
      if (useAppStore.getState().activeSessionPath !== sessionId) {
        return;
      }
      setScoped({ sessionPath: sessionId, models: options.models });
      setSessionThinkingLevels(options.thinkingLevels);
      setSkillOptions(options.skills);
    } catch (err) {
      // Keep the last known options on transient failures — the global
      // catalog still backs the model list, so nothing blanks out.
      console.error('Failed to refresh session options:', err);
    }
  }, []);

  /** A package was installed, removed or updated: running sessions pick it up. */
  const handlePackagesChanged = useCallback(
    () =>
      reloadSessionResources((sessionPath) => {
        if (useAppStore.getState().activeSessionPath !== sessionPath) return;
        void refreshSessionState(sessionPath);
        void refreshSessionOptions(sessionPath);
      }),
    [refreshSessionOptions, refreshSessionState],
  );

  // The `pigi` CLI's requests run here, where the session state lives.
  useEffect(() => installRemoteCommands(), []);

  const thinkingLevelOptions = activeSessionPath ? sessionThinkingLevels : draftThinkingLevels;

  const handleSidebarResizeStart = usePanelResize({
    containerRef: sidebarRef,
    property: SIDEBAR_WIDTH_PROPERTY,
    edge: 'right',
    size: sidebarWidth,
    getBounds: () => ({ minimum: SIDEBAR_MIN_WIDTH, maximum: SIDEBAR_MAX_WIDTH }),
    onCommit: setSidebarWidth,
    onCollapsedChange: (collapsed) => useAppStore.getState().setSidebarExpanded(!collapsed),
  });

  // The right sidebar can grow until the left sidebar is all that remains.
  const rightSidebarMaxWidth = (): number =>
    Math.max(RIGHT_SIDEBAR_MIN_WIDTH, window.innerWidth - (sidebarExpanded ? sidebarWidth : 0));
  // Equal split is measured from the workspace left edge, excluding the app sidebar.
  const rightSidebarEqualTarget = (): number =>
    (window.innerWidth - (sidebarExpanded ? sidebarWidth : 0)) / 2;
  const snapRightSidebarWidth = (size: number): number => {
    const target = rightSidebarEqualTarget();
    const distance = Math.abs(size - target);
    if (rightSidebarSnapLatchedRef.current) {
      if (distance <= RIGHT_SIDEBAR_EQUAL_RELEASE_PX) return target;
      rightSidebarSnapLatchedRef.current = false;
    } else if (distance <= RIGHT_SIDEBAR_EQUAL_SNAP_PX) {
      rightSidebarSnapLatchedRef.current = true;
      return target;
    }
    return Math.round(size);
  };
  const handleRightSidebarSplit = useCallback(
    (rightFraction: number): void => {
      setRightSidebarWidth(
        rightSidebarSplitWidth({
          windowWidth: window.innerWidth,
          appSidebarWidth: sidebarExpanded ? sidebarWidth : 0,
          rightFraction,
        }),
      );
    },
    [sidebarExpanded, sidebarWidth],
  );
  const handleRightSidebarResizeStart = usePanelResize({
    containerRef: rightSidebarRef,
    property: RIGHT_SIDEBAR_PREFERRED_WIDTH_PROPERTY,
    edge: 'left',
    size: rightSidebarWidth,
    getBounds: () => ({ minimum: RIGHT_SIDEBAR_MIN_WIDTH, maximum: rightSidebarMaxWidth() }),
    adjustSize: snapRightSidebarWidth,
    onSizeChange: (size) =>
      setRightSidebarEqualGuide(Math.abs(size - rightSidebarEqualTarget()) < 0.5),
    onCommit: setRightSidebarWidth,
    onCollapsedChange: (collapsed) => {
      useAppStore.getState().setRightSidebarOpen(!collapsed);
      if (collapsed) setRightSidebarEqualGuide(false);
    },
    onDraggingChange: (dragging) => {
      rightSidebarSnapLatchedRef.current = false;
      if (!dragging) setRightSidebarEqualGuide(false);
    },
  });

  const refreshProjectSessions = useCallback(
    async (projects: ProjectDirectory[]): Promise<void> => {
      await listProjectSessions(projects.map((project) => project.path));
    },
    [],
  );

  useEffect(() => {
    useAppStore.getState().setPlatform(detectPlatform());
  }, []);

  // The right sidebar belongs to the session it was opened in: save it before
  // the new session's tabs paint, so no session ever shows another's tabs.
  const rightSidebarSessionKeyRef = useRef(rightSidebarSessionKey(activeSessionPath));
  useLayoutEffect(() => {
    const nextKey = rightSidebarSessionKey(activeSessionPath);
    const previousKey = rightSidebarSessionKeyRef.current;
    if (previousKey === nextKey) return;
    rightSidebarSessionKeyRef.current = nextKey;
    switchRightSidebarSession(previousKey, nextKey);
  }, [activeSessionPath]);

  useEffect(() => {
    return onProjectSessionsChunk((chunk) => {
      if (chunk.success) {
        if (chunk.partial) mergeProjectSessionList(chunk.cwd, chunk.sessions ?? []);
        else setProjectSessionList(chunk.cwd, chunk.sessions ?? []);
        // Seed lastModel/thinkingLevel from the first available session on first
        // load. Only from the full list: a partial one would start the same read
        // again on every chunk until it lands.
        if (
          !chunk.partial &&
          !lastModelRef.current &&
          chunk.sessions &&
          chunk.sessions.length > 0
        ) {
          void readSessionMessages(chunk.sessions[0].path)
            .then((result) => {
              if (result.model && !lastModelRef.current) {
                lastModelRef.current = {
                  provider: result.model.provider,
                  id: result.model.modelId,
                };
                setLastModelSnapshot({
                  provider: result.model.provider,
                  id: result.model.modelId,
                });
              }
              if (result.thinkingLevel && !lastThinkingLevelRef.current) {
                lastThinkingLevelRef.current = result.thinkingLevel as ThinkingLevel;
                setLastThinkingLevelSnapshot(result.thinkingLevel as ThinkingLevel);
              }
            })
            .catch(() => {});
        }
      }
    });
  }, [mergeProjectSessionList, setProjectSessionList]);

  useEffect(() => {
    void getProjects().then((result) => {
      if (result.success) {
        useAppStore.getState().setProjects(result.recentProjects, result.activeProject);
        void refreshProjectSessions(result.recentProjects);
      }
    });
    void listTasks().then((result) => {
      if (result.success) {
        useAppStore.getState().setTasks(result.tasks);
        // Task sessions list under the task directory, exactly like a project.
        void listProjectSessions(result.tasks.map((task) => task.path));
      }
    });
  }, [refreshProjectSessions]);

  useEffect(() => {
    // Warm the fuzzy indices for the session's project and the one Files/Git
    // browse, so neither the first Cmd+P nor the first @ mention waits for a
    // scan after the project changes.
    const paths = new Set([activeProjectPath, workspaceProjectPath]);
    for (const path of paths) {
      if (path) void window.piApi.searchProjectFiles(path, '', 1).catch(() => {});
    }
  }, [activeProjectPath, workspaceProjectPath]);

  useEffect(() => {
    if (!activeSessionPath) {
      return;
    }
    useAppStore.getState().updateSession(activeSessionPath, { status: transcript.status });
    // Defer to next frame to avoid cascading renders from the async setState chain
    const frame = requestAnimationFrame(() => {
      void refreshSessionState(activeSessionPath);
    });
    return () => cancelAnimationFrame(frame);
  }, [activeSessionPath, refreshSessionState, transcript.status]);

  useEffect(() => {
    // The rAF boundary is for the react-hooks/set-state-in-effect rule: the
    // refresh lands its setState asynchronously, and the rule also flags a
    // direct (even async) call of a state-setting closure in an effect body.
    const frame = requestAnimationFrame(() => {
      if (activeSessionPath) {
        void refreshSessionOptions(activeSessionPath);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [activeSessionPath, refreshSessionOptions]);

  const isIdle = transcript.status === 'idle';
  const anySessionBusy = useMemo(
    () => [...sessions.values()].some((entry) => isAgentBusy(entry.status)),
    [sessions],
  );
  const { gitBranch, refreshGitBranch } = useGitBranch({
    cwd: activeCwd,
    sessionPath: activeSessionPath,
    isIdle,
    anySessionBusy,
  });

  useEffect(() => {
    return window.piApi.onProcessExit(({ sessionPath }) => {
      const panel = usePanelTabsStore.getState();
      const openSideChat = [...panel.tabsBySide.left, ...panel.tabsBySide.right].some(
        (tab) => tab.type === 'sideChat' && tab.sessionPath === sessionPath,
      );
      if (openSideChat) detachTranscriptSession(sessionPath);
      else disposeTranscriptSession(sessionPath);
      removeFromNavigationHistory(sessionPath);
      removeSession(sessionPath);
    });
  }, [removeSession, removeFromNavigationHistory]);
  useEffect(() => {
    if (!activeSessionPath) {
      return;
    }
    void touchSession(activeSessionPath);
  }, [activeSessionPath]);

  async function handleSend(message: string, attachments: ChatAttachment[] = []): Promise<void> {
    const cwd = activeSession?.cwd ?? activeProject?.path ?? window.piApi.getCwd();
    const promptAttachments = toPromptAttachments(attachments);
    const imageSources = attachmentImageSources(attachments);
    const filePaths = attachmentFilePaths(attachments);

    // Draft chat: first message triggers session creation in background.
    if (isDraftChat || !activeSessionPath) {
      if (!activeSessionPath && draftController.state.status === 'error') {
        draftController.reset();
      }

      draftController.addUserMessage(message, {
        imageSources,
        filePaths,
        promptAttachments,
      });

      // If already spawning (user typed multiple messages fast), just buffer
      if (isDraftSpawningRef.current) {
        return;
      }
      isDraftSpawningRef.current = true;
      setIsDraftSpawning(true);
      setIsDraftChat(true);

      // Retry createSession up to 3 times with a delay to handle transient failures
      // (e.g., warm process was stale, pi agent crashed on init).
      const MAX_CREATE_RETRIES = 3;
      const RETRY_DELAY_MS = 1000;
      let sessionPath: string | null = null;
      let lastError: unknown = null;

      for (let attempt = 0; attempt < MAX_CREATE_RETRIES; attempt++) {
        try {
          sessionPath = await createSession(cwd);
          break;
        } catch (err) {
          lastError = err;
          console.error(
            `Failed to create session (attempt ${attempt + 1}/${MAX_CREATE_RETRIES}):`,
            err,
          );
          if (attempt < MAX_CREATE_RETRIES - 1) {
            await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
          }
        }
      }

      if (!sessionPath) {
        console.error('All session creation attempts failed:', lastError);
        isDraftSpawningRef.current = false;
        setIsDraftSpawning(false);
        draftController.setError(
          'Failed to start agent process. Please try sending your message again.',
        );
        return;
      }

      try {
        addSession(sessionPath, cwd);
        useAppStore.getState().updateSession(sessionPath, {
          title: chatMessageTitle(message, attachments),
        });

        // Transfer draft controller content to the real session.
        // Draft only contains UserNodes (optimistic messages), so we just add them.
        const controller = getTranscriptController(sessionPath);
        const draftNodes = draftController.state.nodes;
        for (const node of draftNodes) {
          if (node.role === 'user') {
            controller.addUserMessage(node.text, {
              imageSources: node.imageSources,
              filePaths: node.filePaths,
              promptAttachments: node.promptAttachments,
            });
          }
        }
        markSessionHydrated(sessionPath);
        ensureTranscriptSession(sessionPath);

        if (lastModelRef.current) {
          void setModel(sessionPath, lastModelRef.current.provider, lastModelRef.current.id).catch(
            () => {},
          );
        }
        if (lastThinkingLevelRef.current) {
          void setThinkingLevel(sessionPath, lastThinkingLevelRef.current).catch(() => {});
        }

        setIsDraftChat(false);
        isDraftSpawningRef.current = false;
        setIsDraftSpawning(false);
        controller.setStatus('streaming');
        // Sync the status to the store immediately: the working timer (minimal
        // view) keys off the session status and must appear as soon as the
        // session activates, without waiting for the first agent event round-trip.
        useAppStore.getState().updateSession(sessionPath, { status: 'streaming' });
        pushNavigationHistory(sessionPath);
        setActiveSession(sessionPath);

        // Send the prompt (and any additional messages typed while spawning)
        const messages = draftNodes
          .filter((n): n is UserNode => n.role === 'user')
          .map((n) => ({
            message: n.promptText ?? n.text,
            attachments: n.promptAttachments ?? [],
          }));

        if (messages.length > 0) {
          await prompt(sessionPath, messages[0].message, messages[0].attachments);
          for (let i = 1; i < messages.length; i++) {
            await steer(sessionPath, messages[i].message, messages[i].attachments);
          }
        }
      } catch (err) {
        console.error('Failed to initialize session after creation:', err);
        isDraftSpawningRef.current = false;
        setIsDraftSpawning(false);
        toast.error('Failed to start session. Please try again.');
      }
      return;
    }

    const sessionPath = activeSessionPath;
    const existing = useAppStore.getState().sessions.get(sessionPath);
    if (existing?.title === 'New chat') {
      useAppStore.getState().updateSession(sessionPath, {
        title: chatMessageTitle(message, attachments),
      });
    }

    // If the session is still pending (utility process not ready), buffer the prompt
    if (pendingResumesRef.current.has(sessionPath)) {
      const queue = pendingPromptsRef.current.get(sessionPath) ?? [];
      queue.push({ message, attachments: promptAttachments });
      pendingPromptsRef.current.set(sessionPath, queue);
      getTranscriptController(sessionPath).addUserMessage(message, {
        imageSources,
        filePaths,
        promptAttachments,
      });
      return;
    }

    await sendSessionMessage(message, attachments, 'send');
  }

  // The right sidebar is memoized, so it gets a stable wrapper that always sends
  // through the current handleSend (same path as pressing Enter in the input).
  const handleSendRef = useRef(handleSend);
  useEffect(() => {
    handleSendRef.current = handleSend;
  });
  // The composer is memoized for the same reason; a new function per render
  // would defeat it while a turn streams.
  const handleSendStable = useCallback(
    (message: string, attachments: ChatAttachment[] = []): Promise<void> =>
      handleSendRef.current(message, attachments).catch((error) => {
        toast.error(error instanceof Error ? error.message : 'Failed to send the message');
      }),
    [],
  );
  const handleSendQuotes = useCallback(
    (message: string, targetSessionPath?: string): Promise<void> => {
      const current = useAppStore.getState().activeSessionPath;
      if (current && targetSessionPath && targetSessionPath !== current) {
        const marker = useAppStore.getState().sessions.get(targetSessionPath)?.sideChat;
        const parent = marker?.parentSessionPath ?? current;
        return sendToSideChat(parent, targetSessionPath, message);
      }
      // A file or diff review ends in the chat, where the agent answers it.
      const panel = usePanelTabsStore.getState();
      if (panel.activeTabBySide.left !== CHAT_TAB_ID) panel.activateTab(CHAT_TAB_ID);
      return handleSendRef.current(message);
    },
    [],
  );

  const handleFollowUp = useCallback(
    async (message: string, attachments: ChatAttachment[] = []): Promise<void> => {
      try {
        await sendSessionMessage(message, attachments, 'followUp');
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Failed to send the message');
      }
    },
    [sendSessionMessage],
  );

  const handleAbort = useCallback(async () => {
    if (!activeSessionPath) {
      return;
    }
    // A branch summary runs its own turn inside the SDK; aborting it resumes
    // the pending navigation (which then reports cancelled).
    if (branchSummaryBusy) {
      await abortBranchSummary(activeSessionPath);
      return;
    }
    // If session is still pending (process not ready), just clear the buffered prompts
    if (pendingResumesRef.current.has(activeSessionPath)) {
      const bufferedMessages = pendingPromptsRef.current.get(activeSessionPath);
      pendingPromptsRef.current.delete(activeSessionPath);
      if (bufferedMessages && bufferedMessages.length > 0) {
        for (let i = 0; i < bufferedMessages.length; i++) {
          getTranscriptController(activeSessionPath).removeLastUserMessage();
        }
        setRestoreInputs(bufferedMessages);
      }
      return;
    }
    await abortSession();
  }, [activeSessionPath, branchSummaryBusy, abortSession, setRestoreInputs]);

  // Escape closes the settings page. The shortcut recorder stops the event in
  // the capture phase while capturing, so its Escape never reaches this.
  useEffect(() => {
    if (!settingsOpen) {
      return;
    }
    function handleKeyDown(event: KeyboardEvent): void {
      // The shortcut recorder owns Escape while capturing a binding.
      if (
        event.defaultPrevented ||
        event.key !== 'Escape' ||
        useShortcutsStore.getState().isRecording
      ) {
        return;
      }
      closeSettings();
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [settingsOpen, closeSettings]);

  /** Enter draft chat mode — instant, no process spawned. */
  const handleNewSession = useCallback((): void => {
    useAppStore.getState().closePackages();
    if (isDraftChat && !activeSessionPath && draftController.state.status !== 'error') {
      return;
    }
    // A new chat follows the project picked for it, not the old draft's Files/Git choice.
    useAppStore.getState().setWorkspaceProject(null, null);
    selectionRequestRef.current += 1;
    // Push current active session to navigation history so it's not lost.
    // Pass empty string as sentinel (no real session path is empty) so the
    // current activeSessionPath gets pushed to backStack.
    pushNavigationHistory('');
    draftController.reset();
    isDraftSpawningRef.current = false;
    setIsDraftSpawning(false);
    setActiveSession(null);
    setIsDraftChat(true);
    setPendingSelectedPath(null);
    // The draft picker reads the global catalog (already subscribed above);
    // the previous session's scoped list is ignored automatically because it
    // is tagged with that session's path.
  }, [draftController, isDraftChat, activeSessionPath, pushNavigationHistory, setActiveSession]);

  const handleNewSessionForProject = useCallback(
    (path: string): void => {
      const result = setActiveProject(path);
      void result.then((r) => {
        if (r.success) {
          useAppStore.getState().setProjects(r.recentProjects, r.activeProject);
        }
      });
      handleNewSession();
    },
    [handleNewSession],
  );

  const handleNewOneOffChat = useCallback((): void => {
    void openOneOffChat().then((result) => {
      if (!result.success) {
        toast.error(result.error || 'Failed to open the one-off chat directory');
        return;
      }
      useAppStore.getState().setProjects(result.recentProjects, result.activeProject);
      handleNewSession();
    });
  }, [handleNewSession]);

  const handleResumeSession = useCallback(
    async (
      session: PiSessionInfo,
      options?: {
        skipHistory?: boolean;
        /** What to put in the input box once this session is showing (a fork). */
        prefillInput?: PromptInput;
        /**
         * The session was created for this call: its process is already
         * attached and its file appears with the first response, so there is
         * nothing to hydrate or resume yet.
         */
        freshSession?: boolean;
      },
    ): Promise<void> => {
      if (session.sideChat) {
        try {
          await openSideChatSession(session);
        } catch (error) {
          toast.error(error instanceof Error ? error.message : 'Failed to open the side chat');
        }
        return;
      }
      const request = ++selectionRequestRef.current;
      const isLatestSelection = (): boolean => request === selectionRequestRef.current;
      setIsDraftChat(false);
      setPendingSelectedPath(session.path);

      // Switched in the store at once, so a click that follows compares against
      // this project rather than the one still being persisted.
      const store = useAppStore.getState();
      if (store.activeProject?.path !== session.cwd) {
        const known = store.recentProjects.find((project) => project.path === session.cwd);
        if (known) store.setProjects(store.recentProjects, known);
        void setActiveProject(session.cwd).then((result) => {
          if (result.success && isLatestSelection()) {
            useAppStore.getState().setProjects(result.recentProjects, result.activeProject);
          }
        });
      }

      const existing = store.sessions.get(session.path);
      if (existing) {
        if (!options?.skipHistory) {
          pushNavigationHistory(existing.sessionPath);
        }
        setPendingSelectedPath(null);
        setActiveSession(existing.sessionPath);
        return;
      }

      const sessionPath = session.path;

      addSessionEntry({
        sessionPath,
        persistedSessionId: session.id,
        parentSessionPath: session.parentSessionPath,
        status: 'idle',
        title: session.name ?? session.firstMessage,
        cwd: session.cwd,
        createdAt: session.created,
        model: null,
        thinkingLevel: null,
        contextUsage: null,
        autoCompactionEnabled: false,
        messageCount: session.messageCount,
        error: null,
      });
      // Mark as hydrated so useTranscript doesn't try getMessages via port
      markSessionHydrated(sessionPath);
      // A fresh session is one this app just created (`createSession` spawned its
      // process), so there is no resume coming to clear a pending mark: buffering
      // would never flush and every later action would see a starting session.
      if (!options?.freshSession) {
        pendingResumesRef.current.add(sessionPath);
      }

      // Hydrate transcript from session file (fast path, no utility process needed)
      if (!options?.freshSession) {
        try {
          const { messages, compactionCount, cacheWarmEntries, thinkingLevel, model } =
            await readSessionMessages(sessionPath);
          const controller = getTranscriptController(sessionPath);
          controller.hydrate(messages, compactionCount, cacheWarmEntries);
          if (model) {
            const matchedModel = modelOptions.find(
              (m) => m.id === model.modelId && m.provider === model.provider,
            );
            useAppStore.getState().updateSession(sessionPath, {
              thinkingLevel: thinkingLevel as ThinkingLevel,
              ...(matchedModel ? { model: matchedModel } : {}),
            });
          } else {
            useAppStore
              .getState()
              .updateSession(sessionPath, { thinkingLevel: thinkingLevel as ThinkingLevel });
          }
        } catch (err) {
          console.error('Failed to hydrate session from file:', err);
        }
      }

      // A later selection wins; this session still resumes in the background.
      if (isLatestSelection()) {
        if (!options?.skipHistory) {
          pushNavigationHistory(sessionPath);
        }
        setActiveSession(sessionPath);
        setPendingSelectedPath(null);
        if (options?.prefillInput) {
          setRestoreInputs([options.prefillInput]);
        }
      }

      if (options?.freshSession) {
        void refreshSessionState(sessionPath);
        void refreshSessionOptions(sessionPath);
        void touchSession(sessionPath);
        return;
      }

      // Spawn utility process in background
      try {
        await resumeSession(sessionPath);
        pendingResumesRef.current.delete(sessionPath);

        // Wire up live subscriptions (port is now available under sessionPath)
        ensureTranscriptSession(sessionPath);

        void refreshSessionState(sessionPath);
        void refreshSessionOptions(sessionPath);
        void touchSession(sessionPath);

        // No session-list refresh here: resume changes no session metadata,
        // and re-fetching under the user's cursor made the sidebar list
        // visibly shift right after a click. This applies to all resume paths
        // (list click, switcher, navigation history) for consistent behavior;
        // the tradeoff is that metadata stays as-of the last refresh until the
        // next one. Refreshes still happen on app start, project select,
        // session create/rename, and after flushing buffered prompts below
        // (which do change the session).

        const bufferedMessages = pendingPromptsRef.current.get(sessionPath);
        if (bufferedMessages && bufferedMessages.length > 0) {
          pendingPromptsRef.current.delete(sessionPath);
          await prompt(sessionPath, bufferedMessages[0].message, bufferedMessages[0].attachments);
          for (let i = 1; i < bufferedMessages.length; i++) {
            await steer(sessionPath, bufferedMessages[i].message, bufferedMessages[i].attachments);
          }
          void listProjectSessions([session.cwd]);
        }
      } catch (err) {
        console.error('Failed to resume session process:', err);
        const store = useAppStore.getState();
        store.removeSession(sessionPath);
        disposeTranscriptSession(sessionPath);
        if (store.activeSessionPath === sessionPath) {
          store.setActiveSession(null);
        }
        const bufferedMessages = pendingPromptsRef.current.get(sessionPath);
        if (bufferedMessages && bufferedMessages.length > 0) {
          setRestoreInputs(bufferedMessages);
        }
        pendingPromptsRef.current.delete(sessionPath);
        pendingResumesRef.current.delete(sessionPath);
        toast.error('Failed to resume session. Please try again.');
      }
    },
    [
      modelOptions,
      addSessionEntry,
      pushNavigationHistory,
      refreshSessionState,
      refreshSessionOptions,
      setActiveSession,
      setRestoreInputs,
    ],
  );

  // Reopen the last session once the list that contains it has loaded, unless
  // the reader has already picked a session or started a new chat.
  const sessionToRestoreRef = useRef(LAST_SESSION_PATH_AT_LAUNCH);
  useEffect(() => {
    const path = sessionToRestoreRef.current;
    if (!path) return;
    const session = findSessionByPath(path);
    if (!session) {
      // Every project has listed and it is not there (deleted, or its project
      // removed): stop, or re-adding that project later would jump to it.
      const allListed =
        recentProjects.length > 0 &&
        recentProjects.every((project) => project.path in projectSessions);
      if (allListed) sessionToRestoreRef.current = null;
      return;
    }
    // The rAF boundary is for the react-hooks/set-state-in-effect rule.
    const frame = requestAnimationFrame(() => {
      sessionToRestoreRef.current = null;
      const userActed =
        selectionRequestRef.current !== 0 ||
        isDraftSpawningRef.current ||
        useAppStore.getState().activeSessionPath !== null;
      if (!userActed) void handleResumeSession(session, { skipHistory: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [findSessionByPath, handleResumeSession, projectSessions, recentProjects]);

  const tree = useSessionTreeNavigation({
    activeSessionPath,
    activeCwd,
    busy: transcript.status !== 'idle',
    compacting: transcript.isCompacting,
    branchSummaryBusy,
    setBranchSummaryBusy,
    // A session that is still spawning its process cannot be read or moved; the
    // prompt buffer would swallow one and the tree actions would look broken.
    isSessionStarting: (sessionPath) => pendingResumesRef.current.has(sessionPath),
    abortTurn: handleAbort,
    resumeSession: handleResumeSession,
    setRestoreInput: (input) => setRestoreInputs([input]),
    refreshSessionState: (sessionPath) => {
      void refreshSessionState(sessionPath);
    },
    messageListRef,
  });

  /** Anything that blocks sending a new prompt into this session. */
  const isSessionBusy = transcript.status !== 'idle' || tree.branchSummaryBusy;

  useEscapeAbortScope({
    sessionPath: activeSessionPath,
    active: leftActiveTab?.type === 'chat' && !settingsOpen && !packagesOpen,
    busy: isSessionBusy,
    onAbort: handleAbort,
  });

  const messageActions = useMemo<MessageActions>(() => {
    if (!activeSessionPath) {
      return { onTree: null, onFork: null, onEdit: null, disabledReason: null };
    }
    return {
      onTree: tree.onTreeMessage,
      onFork: tree.onForkMessage,
      onEdit: tree.onEditMessage,
      disabledReason: tree.disabledReason,
    };
  }, [
    activeSessionPath,
    tree.disabledReason,
    tree.onEditMessage,
    tree.onForkMessage,
    tree.onTreeMessage,
  ]);

  const handleOpenProject = useCallback(async () => {
    const result = await openProjectDirectory();
    if (result.success) {
      const store = useAppStore.getState();
      store.setProjects(result.recentProjects, result.activeProject);
      store.setWorkspaceProject(null, null);
      await refreshProjectSessions(result.recentProjects);
      setPendingSelectedPath(null);
      setActiveSession(null);
    }
  }, [refreshProjectSessions, setActiveSession]);

  const handleCycleProjectSession = useCallback(
    (direction: -1 | 1) => {
      if (pendingSelectedPath) return;
      const orderedSessions = getProjectSessions(activeCwd, projectSessions, sessions);
      if (orderedSessions.length === 0) return;
      const currentIndex = isDraftChat
        ? -1
        : orderedSessions.findIndex((session) => session.path === activeSessionPath);
      const nextIndex =
        currentIndex < 0
          ? direction === 1
            ? 0
            : orderedSessions.length - 1
          : (currentIndex + direction + orderedSessions.length) % orderedSessions.length;
      if (nextIndex === currentIndex) return;
      void handleResumeSession(orderedSessions[nextIndex]);
    },
    [
      activeCwd,
      activeSessionPath,
      handleResumeSession,
      isDraftChat,
      pendingSelectedPath,
      projectSessions,
      sessions,
    ],
  );

  const handleSelectWorkspaceTab = useCallback(
    (tab: WorkspaceTab) => {
      const panel = usePanelTabsStore.getState();
      const activeLeft = panel.tabsBySide.left.find(
        (candidate) => candidate.id === panel.activeTabBySide.left,
      );
      const activeRight = panel.tabsBySide.right.find(
        (candidate) => candidate.id === panel.activeTabBySide.right,
      );
      if (activeLeft?.type !== tab && activeRight?.type !== tab) {
        window.piApi.reportTelemetry({ type: 'feature_used', feature: `tab.${tab}` });
      }
      if (tab === WORKSPACE_TABS.chat) {
        panel.activateTab(CHAT_TAB_ID);
        return;
      }
      if (tab === WORKSPACE_TABS.files || tab === WORKSPACE_TABS.git) {
        focusOrCreateTab(tab);
      }
    },
    [focusOrCreateTab],
  );

  const openFileInProject = useCallback(
    async (
      project: ProjectDirectory,
      path: string,
      lines?: LineRange | null,
      { fromHistory = false } = {},
    ) => {
      const store = useAppStore.getState();
      const filePath = projectRelativePath(project.path, path);
      // A link to a folder has no file to read: open the tree at it instead.
      // The project switch below would hide the tree's old contents, so this
      // runs first.
      if ((await window.piApi.listProjectDirectory(project.path, filePath)).success) {
        store.setWorkspaceProject(
          store.activeSessionPath,
          project.path === store.activeProject?.path ? null : project.path,
        );
        focusOrCreateTab('files');
        setRevealedDirectory({ projectPath: project.path, path: filePath });
        return;
      }
      // Opening a file from another view (a chat link) brings Files back to the
      // project that file belongs to.
      store.setWorkspaceProject(
        store.activeSessionPath,
        project.path === store.activeProject?.path ? null : project.path,
      );
      if (!fromHistory) store.recordFileVisit(project.path, { filePath, lines: lines ?? null });
      store.setLastFile(project.path, filePath);
      // A folder revealed earlier would keep winning over this file.
      setRevealedDirectory(null);
      setFileLineTarget(lines ? { projectPath: project.path, filePath, lines } : null);
      setFileRevision((revision) => revision + 1);
      focusOrCreateTab('files');
    },
    [focusOrCreateTab],
  );

  /** A chat link or file mention: the file lives in the session's own project. */
  const handleOpenFile = useCallback(
    (path: string, lines?: LineRange | null) => {
      const project = useAppStore.getState().activeProject;
      if (project) void openFileInProject(project, path, lines);
    },
    [openFileInProject],
  );

  /** A file picked inside Files or Git: it belongs to the project they are browsing. */
  const handleOpenWorkspaceFile = useCallback(
    (path: string, lines?: LineRange | null) => {
      const store = useAppStore.getState();
      const project = workspaceProjectForSession(store);
      if (project) void openFileInProject(project, path, lines);
    },
    [openFileInProject],
  );

  const handleStepFileHistory = useCallback(
    (step: -1 | 1) => {
      const store = useAppStore.getState();
      const project = workspaceProjectForSession(store);
      const visit = project && store.stepFileHistory(project.path, step);
      if (project && visit) {
        void openFileInProject(project, visit.filePath, visit.lines, { fromHistory: true });
      }
    },
    [openFileInProject],
  );

  const handleUpdateTask = useCallback(async (taskPath: string, update: TaskUpdate) => {
    const result = await updateTask(taskPath, update);
    if (result.success) useAppStore.getState().upsertTask(result.task);
    return result;
  }, []);

  const handleSelectWorkspaceProject = useCallback((path: string) => {
    const store = useAppStore.getState();
    store.setWorkspaceProject(
      store.activeSessionPath,
      path === store.activeProject?.path ? null : path,
    );
  }, []);

  const chatFiles = useMemo<ChatFiles>(
    () => ({ cwd: activeCwd, onOpenFile: handleOpenFile }),
    [activeCwd, handleOpenFile],
  );

  const handleActiveFileChanged = useCallback(() => {
    setFileRevision((revision) => revision + 1);
  }, []);

  const openPalette = useCallback(
    (tab: PaletteTab, autoSelectPrevious = false) => {
      closeSettings();
      setPaletteInitialTab(tab);
      setPaletteAutoPreselect(autoSelectPrevious);
      setPaletteOpen(true);
      setPaletteKey((key) => key + 1);
    },
    [closeSettings],
  );

  const handleOpenFileSearch = useCallback(() => openPalette('files'), [openPalette]);

  const shortcutActions = useMemo(
    () => ({
      'workspace.chat': () => {
        closeSettings();
        handleSelectWorkspaceTab(WORKSPACE_TABS.chat);
      },
      'workspace.files': () => {
        closeSettings();
        handleSelectWorkspaceTab(WORKSPACE_TABS.files);
      },
      'workspace.git': () => {
        closeSettings();
        handleSelectWorkspaceTab(WORKSPACE_TABS.git);
      },
      'files.search': () => {
        handleOpenFileSearch();
      },
      'sidebar.newChat': () => {
        closeSettings();
        handleNewSession();
      },
      'sidebar.newOneOffChat': () => {
        closeSettings();
        handleSelectWorkspaceTab(WORKSPACE_TABS.chat);
        handleNewOneOffChat();
      },
      'sidebar.newTask': () => {
        closeSettings();
        handleSelectWorkspaceTab(WORKSPACE_TABS.chat);
        useAppStore.getState().openNewTaskDraft();
      },
      'sidebar.openProject': () => {
        closeSettings();
        handleOpenProject();
      },
      'sidebar.toggle': () => {
        useAppStore.getState().toggleSidebar();
      },
      'navigation.openPalette': () => {
        openPalette('all');
      },
      'navigation.openSwitcher': () => {
        openPalette('sessions');
      },
      'navigation.closeOrSelectSwitcher': () => {
        // Ctrl+Tab: preselect previous session so immediate release switches.
        openPalette('sessions', true);
      },
      'navigation.prev': () => {
        closeSettings();
        // The Files tab has its own history; the session one stays put there.
        if (focusedPanelIsFiles()) {
          handleStepFileHistory(-1);
          return;
        }
        const targetPath = useAppStore.getState().navigateBack();
        if (targetPath) {
          const session = findSessionByPath(targetPath);
          if (session) {
            void handleResumeSession(session, { skipHistory: true });
          }
        }
      },
      'navigation.next': () => {
        closeSettings();
        if (focusedPanelIsFiles()) {
          handleStepFileHistory(1);
          return;
        }
        const targetPath = useAppStore.getState().navigateForward();
        if (targetPath) {
          const session = findSessionByPath(targetPath);
          if (session) {
            void handleResumeSession(session, { skipHistory: true });
          }
        }
      },
      'navigation.previousProjectThread': () => {
        closeSettings();
        handleCycleProjectSession(-1);
      },
      'navigation.nextProjectThread': () => {
        closeSettings();
        handleCycleProjectSession(1);
      },
      'terminal.toggle': () => {
        toggleTerminal();
      },
      'settings.open': () => {
        openSettings();
      },
    }),
    [
      handleNewSession,
      handleNewOneOffChat,
      handleOpenProject,
      handleResumeSession,
      handleCycleProjectSession,
      handleSelectWorkspaceTab,
      handleOpenFileSearch,
      openPalette,
      handleStepFileHistory,
      findSessionByPath,
      toggleTerminal,
      openSettings,
      closeSettings,
    ],
  );
  const shortcutBindings = useKeyboardShortcuts(shortcutActions);
  const terminalToggleBinding = shortcutBindings?.get('terminal.toggle');
  const terminalShortcutLabel = terminalToggleBinding
    ? formatShortcutLabel(terminalToggleBinding)
    : '';

  const handleSelectProject = useCallback(async (path: string) => {
    const result = await setActiveProject(path);
    if (result.success) {
      const store = useAppStore.getState();
      store.setProjects(result.recentProjects, result.activeProject);
      store.setWorkspaceProject(null, null);
      void listProjectSessions([path]);
    }
  }, []);

  const handleRemoveProject = useCallback(async (path: string) => {
    const result = await removeProject(path);
    if (result.success) {
      useAppStore.getState().setProjects(result.recentProjects, result.activeProject);
    }
  }, []);

  const handleReorderProjects = useCallback(async (paths: string[]) => {
    const result = await reorderProjects(paths);
    if (result.success) {
      useAppStore.getState().setProjects(result.recentProjects, result.activeProject);
    }
  }, []);

  const handleCreateTask = useCallback(
    async (name: string) => {
      const result = await createTask(name);
      if (result.success) {
        useAppStore.getState().upsertTask(result.task);
        void listProjectSessions([result.task.path]);
        handleNewSessionForProject(result.task.path);
      }
      return result;
    },
    [handleNewSessionForProject],
  );

  /** A palette task pick: resume its latest chat, or start one when it has none. */
  const handleSelectTaskFromSwitcher = useCallback(
    (taskPath: string) => {
      const latest = (projectSessions[taskPath] ?? [])
        .filter((session) => !session.isSubagent && !session.sideChat)
        .sort((a, b) => (b.modified || b.created).localeCompare(a.modified || a.created))[0];
      if (latest) void handleResumeSession(latest);
      else handleNewSessionForProject(taskPath);
    },
    [projectSessions, handleResumeSession, handleNewSessionForProject],
  );

  /** A palette project pick: open its latest chat, or start one when it has none. */
  const handleSelectProjectFromPalette = useCallback(
    (projectPath: string) => {
      const latest = (projectSessions[projectPath] ?? [])
        .filter((session) => !session.isSubagent && !session.sideChat)
        .sort((a, b) => (b.modified || b.created).localeCompare(a.modified || a.created))[0];
      if (latest) void handleResumeSession(latest);
      else handleNewSessionForProject(projectPath);
    },
    [projectSessions, handleResumeSession, handleNewSessionForProject],
  );

  const handleSwitchSessionFromPalette = useCallback(
    (sessionPath: string) => {
      const session = findSessionByPath(sessionPath);
      if (session) {
        void handleResumeSession(session);
        return;
      }
      const entry = useAppStore.getState().sessions.get(sessionPath);
      if (!entry) return;
      void handleResumeSession({
        path: entry.sessionPath,
        id: entry.persistedSessionId,
        cwd: entry.cwd,
        name: entry.title,
        parentSessionPath: entry.parentSessionPath,
        isSubagent: entry.isSubagent,
        sideChat: entry.sideChat,
        created: entry.createdAt,
        modified: entry.createdAt,
        messageCount: entry.messageCount,
        firstMessage: entry.title,
      });
    },
    [findSessionByPath, handleResumeSession],
  );

  const handleLogin = useCallback(async () => {
    let sessionPath = activeSessionPath;
    if (!sessionPath) {
      // Need a real session for auth — create one immediately
      const cwd = activeProject?.path ?? window.piApi.getCwd();
      try {
        sessionPath = await createSession(cwd);
        addSession(sessionPath, cwd);
        setIsDraftChat(false);
        setActiveSession(sessionPath);
      } catch {
        return;
      }
    }
    const result = await getAuthProviders(sessionPath);
    if (result.success) {
      setAuthProviders(result.providers);
    }
    setLoginDialogOpen(true);
  }, [
    activeSessionPath,
    activeProject,
    addSession,
    setActiveSession,
    setAuthProviders,
    setLoginDialogOpen,
  ]);

  const handleRenameSession = useCallback(
    async (sessionPath: string, name: string) => {
      // Mark as manually renamed to suppress sidebar typewriter animation
      useAppStore.getState().markSessionRenamed(sessionPath);
      const entry = Array.from(sessions.values()).find((s) => s.sessionPath === sessionPath);
      let renamed = false;
      if (entry) {
        // Session is running, rename via SDK
        try {
          await renameSession(entry.sessionPath, name);
          renamed = true;
        } catch (err) {
          console.error('Failed to rename session:', err);
        }
      } else {
        // Session is not running; rename directly via persisted session file
        const result = await window.piApi.renamePersistedSession(sessionPath, name);
        if (result.success) renamed = true;
        else console.error('Failed to rename persisted session:', result.error);
      }
      if (entry && renamed) {
        useAppStore.getState().updateSession(sessionPath, { title: name });
      }
      const sessionCwd = entry?.cwd ?? findSessionByPath(sessionPath)?.cwd;
      if (sessionCwd) {
        void listProjectSessions([sessionCwd]);
      }
    },
    [sessions, findSessionByPath],
  );

  const handleSelectModel = useCallback(
    async (model: ModelInfo) => {
      lastModelRef.current = { provider: model.provider, id: model.id };
      setLastModelSnapshot({ provider: model.provider, id: model.id });
      if (model.thinkingLevels.length > 0) {
        setSessionThinkingLevels(model.thinkingLevels);
      }
      // No thinking-level clamp needed here: the backend re-clamps on setModel
      // (and on setThinkingLevel), refreshSessionState propagates the clamped
      // value, and the draft display clamps via draftThinkingLevel.
      if (!activeSessionPath) {
        return;
      }
      await setModel(activeSessionPath, model.provider, model.id);
      await refreshSessionState(activeSessionPath);
      await refreshSessionOptions(activeSessionPath);
    },
    [activeSessionPath, refreshSessionState, refreshSessionOptions],
  );

  const handleSelectThinkingLevel = useCallback(
    async (thinkingLevel: ThinkingLevel) => {
      lastThinkingLevelRef.current = thinkingLevel;
      setLastThinkingLevelSnapshot(thinkingLevel);
      if (!activeSessionPath) {
        return;
      }
      await setThinkingLevel(activeSessionPath, thinkingLevel);
      await refreshSessionState(activeSessionPath);
      await refreshSessionOptions(activeSessionPath);
    },
    [activeSessionPath, refreshSessionOptions, refreshSessionState],
  );

  // Pulled out of the hook result so the shortcut handler below can depend on a
  // stable function rather than on the whole object.
  const openTreeDialog = tree.onDialogOpenChange;

  const handleSlashCommand = useCallback(
    async (command: string, arg: string) => {
      try {
        switch (command) {
          case 'compact': {
            if (!activeSessionPath) return;
            await compact(activeSessionPath);
            break;
          }
          case 'reload': {
            if (!activeSessionPath) return;
            let modelsJsonError: string | undefined;
            try {
              ({ modelsJsonError } = await reload(activeSessionPath));
            } catch (err) {
              toast.error(err instanceof Error ? err.message : String(err));
              return;
            }
            await refreshSessionState(activeSessionPath);
            await refreshSessionOptions(activeSessionPath);
            if (modelsJsonError) {
              toast.error(`models.json error: ${modelsJsonError}`);
            }
            toast.success('Reloaded extensions, skills, prompts, settings and context files');
            break;
          }

          case 'name': {
            if (!activeSessionPath || !arg) return;
            try {
              await renameSession(activeSessionPath, arg);
            } catch {
              // Fallback: update local state only
            }
            useAppStore.getState().updateSession(activeSessionPath, { title: arg });
            break;
          }
          case 'new': {
            handleNewSession();
            break;
          }
          case 'tree': {
            if (!activeSessionPath) return;
            openTreeDialog(true);
            break;
          }
          case 'login': {
            let sessionId = activeSessionPath;
            if (!sessionId) {
              const cwd = activeProject?.path ?? window.piApi.getCwd();
              try {
                sessionId = await createSession(cwd);
                addSession(sessionId, cwd);
                setIsDraftChat(false);
                setActiveSession(sessionId);
              } catch {
                return;
              }
            }
            if (!sessionId) return;
            if (arg) {
              // /login <provider> — start OAuth flow directly
              const result = await loginOAuth(sessionId, arg);
              if (result.success) {
                toast.success(`Authenticated with ${arg}`);
              } else {
                toast.error(result.error || 'Login failed');
              }
              await refreshSessionOptions(sessionId);
            } else {
              // /login — open login dialog
              const result = await getAuthProviders(sessionId);
              if (result.success) {
                setAuthProviders(result.providers);
              }
              setLoginDialogOpen(true);
            }
            break;
          }
          case 'logout': {
            if (!activeSessionPath || !arg) return;
            await logout(activeSessionPath, arg);
            await refreshSessionOptions(activeSessionPath);
            break;
          }
        }
      } catch (err) {
        console.error(`[slash command /${command}] failed:`, err);
      }
    },
    [
      activeSessionPath,
      activeProject,
      addSession,
      handleNewSession,
      refreshSessionOptions,
      refreshSessionState,
      setActiveSession,
      openTreeDialog,
      setAuthProviders,
      setLoginDialogOpen,
    ],
  );

  // Reserve the terminal's height in the workspace layout so the message list's
  // actual scroll viewport ends above the input. Match the drawer timing,
  // and resize immediately during dragging. No transform on the input means
  // its fixed-position menus retain the window as their containing block.
  const workspaceLayoutClassName = `absolute inset-x-0 top-0 flex flex-col transition-[bottom] reduce-motion:transition-none group-data-[panel-resizing]/terminal-layout:transition-none ${
    terminalOpen
      ? 'duration-[340ms] ease-[cubic-bezier(0.32,0.72,0,1)]'
      : 'duration-[240ms] ease-[cubic-bezier(0.32,0.72,0,1)]'
  }`;
  const workspaceLayoutStyle = { bottom: terminalOpen ? TERMINAL_HEIGHT_VALUE : 0 };
  const terminalLayoutStyle: React.CSSProperties & { [TERMINAL_HEIGHT_PROPERTY]: string } = {
    [TERMINAL_HEIGHT_PROPERTY]: `${terminalHeight}px`,
  };

  const sidebarLayoutStyle: React.CSSProperties & { [SIDEBAR_WIDTH_PROPERTY]: string } = {
    [SIDEBAR_WIDTH_PROPERTY]: `${sidebarWidth}px`,
  };
  const rightSidebarLayoutStyle: React.CSSProperties & {
    [RIGHT_SIDEBAR_PREFERRED_WIDTH_PROPERTY]: string;
    [RIGHT_SIDEBAR_WIDTH_PROPERTY]: string;
  } = {
    // The drag writes only the preferred width; CSS caps it so a window made
    // narrower after a wide drag leaves the left sidebar its room.
    [RIGHT_SIDEBAR_PREFERRED_WIDTH_PROPERTY]: `${rightSidebarWidth}px`,
    [RIGHT_SIDEBAR_WIDTH_PROPERTY]: `min(var(${RIGHT_SIDEBAR_PREFERRED_WIDTH_PROPERTY}), max(${RIGHT_SIDEBAR_MIN_WIDTH}px, 100vw - ${sidebarExpanded ? sidebarWidth : 0}px))`,
  };
  const selectedFilePath = workspaceProjectPath
    ? (lastFileByProject.get(workspaceProjectPath) ?? null)
    : null;
  const workspaceTitle = isDraftChat ? 'New chat' : 'Chat';
  const workspaceHeaderInset = sidebarExpanded
    ? undefined
    : sidebarToggleLeft(platform) + SIDEBAR_TOGGLE_CLEARANCE_PX;

  const panelWorkspace = usePanelWorkspaceValue({
    sessionPath: activeSessionPath,
    activeCwd,
    sessionProjectPath,
    workspaceProject,
    projects: recentProjects,
    taskProject,
    selectedFilePath,
    fileRevision,
    fileLineTarget,
    revealedDirectory,
    shortcutBindings,
    onOpenProject: handleOpenProject,
    onSelectProject: handleSelectWorkspaceProject,
    onOpenFile: handleOpenWorkspaceFile,
    onStepFileHistory: handleStepFileHistory,
    onActiveFileChanged: handleActiveFileChanged,
    onFindFile: handleOpenFileSearch,
    onOpenSettings: openSettings,
    onGitBranchChanged: refreshGitBranch,
    onSendQuotes: handleSendQuotes,
    createTab: createPanelTab,
  });

  return (
    <SessionTreeHelpContext.Provider value={tree.help}>
      <MessageActionsContext.Provider value={messageActions}>
        <SidebarProvider className="h-screen min-h-0" data-testid="app-shell">
          <PanelWorkspaceContext.Provider value={panelWorkspace}>
            {/* Collapsed to zero width rather than unmounted, so scroll position and
              expanded projects survive. The width animates (reserving real space for
              the chat); the content, anchored to its right edge at its full width,
              slides with it without reflowing. min-w-full covers a wrapper still
              easing wider than the content. */}
            <div
              ref={sidebarRef}
              inert={!sidebarExpanded}
              className={cn(
                'relative flex h-full shrink-0 justify-end overflow-hidden transition-[width] data-[panel-resizing]:transition-none',
                SIDEBAR_TRANSITION_CLASS_NAME,
                sidebarExpanded ? 'w-(--sidebar-width)' : 'w-0',
              )}
              style={sidebarLayoutStyle}
            >
              <div className="flex h-full w-(--sidebar-width) min-w-full shrink-0">
                {settingsOpen ? (
                  <SettingsSidebar
                    activeSection={settingsSection}
                    onSelectSection={setSettingsSection}
                    onClose={closeSettings}
                  />
                ) : (
                  // Sidebar is memoized and App re-renders on every streaming update:
                  // pass only stable props (store values, useCallback), no inline functions or objects.
                  <Sidebar
                    sessions={sessions}
                    // The packages page is the selection while it shows.
                    selectedSessionPath={packagesOpen ? null : selectedSessionPath}
                    recentProjects={recentProjects}
                    tasks={tasks}
                    projectSessions={projectSessions}
                    shortcutBindings={shortcutBindings}
                    onNewSession={handleNewSession}
                    onNewOneOffChat={handleNewOneOffChat}
                    onNewSessionForProject={handleNewSessionForProject}
                    onCreateTask={handleCreateTask}
                    onUpdateTask={handleUpdateTask}
                    onResumeSession={handleResumeSession}
                    onOpenProject={handleOpenProject}
                    onRemoveProject={handleRemoveProject}
                    onReorderProjects={handleReorderProjects}
                    onRenameSession={handleRenameSession}
                    onLogin={handleLogin}
                    pendingUpdateVersion={pendingUpdateVersion}
                    onCheckForUpdates={handleCheckForUpdates}
                    onInstallUpdate={handleInstallUpdate}
                    onOpenSettings={openSettings}
                  />
                )}
              </div>
            </div>

            {/* Outside <main>: its overflow-hidden clipped the half over the
              sidebar, and the diff viewer's sticky gutters painted over the rest. */}
            {sidebarExpanded && (
              <div className="relative z-20 w-0 shrink-0">
                <div
                  aria-label="Resize sidebar"
                  role="separator"
                  aria-orientation="vertical"
                  className="absolute inset-y-0 -left-1 w-2 cursor-col-resize"
                  onPointerDown={handleSidebarResizeStart}
                />
              </div>
            )}
            {/* `clip`, not `hidden`: the closed terminal waits translated below
              this box, and a `hidden` box still scrolls by script, so any
              `scrollIntoView` inside slid the header up and the terminal in. */}
            <main
              ref={mainRef}
              data-panel-side="left"
              className="group/terminal-layout relative flex min-w-0 flex-1 flex-col overflow-clip border-l-[0.5px] border-foreground/27 bg-background"
              style={terminalLayoutStyle}
            >
              {settingsOpen ? (
                <SettingsPage section={settingsSection} cwd={activeCwd} models={catalogModels} />
              ) : packagesOpen ? (
                <PackagesPage
                  key={activeProjectPath ?? ''}
                  projectPath={activeProjectPath}
                  onPackagesChanged={handlePackagesChanged}
                />
              ) : (
                <>
                  {/* The header queries this wrapper's width for its own padding;
                    its tabs query the header's content width. A container cannot
                    query itself, so the extra wrapper keeps the narrow padding
                    from being dead CSS. */}
                  <div className="@container shrink-0">
                    {activeSession ? (
                      <SessionToolbar
                        key={activeSessionPath}
                        sessionPath={activeSessionPath ?? ''}
                        onRenameSession={handleRenameSession}
                        onOpenTree={() => openTreeDialog(true)}
                        treeDisabledReason={tree.disabledReason}
                        terminalOpen={terminalOpen}
                        onToggleTerminal={toggleTerminal}
                        terminalShortcutLabel={terminalShortcutLabel}
                      />
                    ) : (
                      <WorkspaceHeader title={workspaceTitle} titleInset={workspaceHeaderInset} />
                    )}
                  </div>
                  <div className="relative min-h-0 flex-1">
                    {leftTabs
                      .filter((tab) => tab.type !== 'chat')
                      .map((tab) => (
                        <div
                          key={tab.id}
                          className={cn(
                            'absolute inset-0 flex min-h-0 flex-col',
                            leftActiveTabId === tab.id
                              ? 'visible'
                              : 'pointer-events-none invisible',
                          )}
                        >
                          <div className="relative min-h-0 flex-1 overflow-clip">
                            <div className={workspaceLayoutClassName} style={workspaceLayoutStyle}>
                              <PanelTabView tab={tab} active={leftActiveTabId === tab.id} />
                            </div>
                          </div>
                        </div>
                      ))}
                    {/* Kept mounted and laid out while another tab shows, with only
                      its paint skipped: `display: none` collapses every measured
                      row, so a transcript that grew meanwhile came back off the
                      bottom. Laid out, the virtualizer measures real rows, the
                      composer keeps its state, and switching back resizes the
                      box, which re-glues a reader who was following. */}
                    <div
                      className={cn(
                        'absolute inset-0 flex min-h-0 flex-col',
                        leftActiveTab?.type === 'chat'
                          ? 'visible'
                          : 'pointer-events-none invisible',
                      )}
                    >
                      {activeSession ? (
                        <div className="relative min-h-0 flex-1 overflow-clip">
                          <div className={workspaceLayoutClassName} style={workspaceLayoutStyle}>
                            <ChatSurface
                              sessionPath={activeSessionPath ?? ''}
                              session={activeSession}
                              active={leftActiveTab?.type === 'chat'}
                              transcript={transcript}
                              chatFiles={chatFiles}
                              messageListRef={messageListRef}
                              chatInputRef={chatInputRef}
                              isStreaming={isSessionBusy}
                              busyLabel={branchSummaryBusy ? 'Summarizing branch...' : undefined}
                              queuedSteering={transcript.queuedSteering}
                              queuedFollowUp={transcript.queuedFollowUp}
                              onEditQueuedMessage={handleEditQueuedMessage}
                              onSend={handleSendStable}
                              onFollowUp={handleFollowUp}
                              onAbort={handleAbort}
                              onSlashCommand={handleSlashCommand}
                              gitBranch={gitBranch}
                              gitCwd={activeCwd}
                              restoreInputs={restoreInputs}
                              onRestoredInputs={handleRestoredInputs}
                              onRefreshGitBranch={refreshGitBranch}
                              modelOptions={activeSessionPath ? modelOptions : []}
                              thinkingLevelOptions={activeSessionPath ? thinkingLevelOptions : []}
                              skillOptions={activeSessionPath ? skillOptions : []}
                              userHistory={userHistory}
                              onSelectModel={handleSelectModel}
                              onSelectThinkingLevel={handleSelectThinkingLevel}
                              onRequestModelRefresh={handleRequestModelRefresh}
                              recentProjects={recentProjects}
                            />
                          </div>
                        </div>
                      ) : isDraftChat ? (
                        <div className="relative min-h-0 flex-1 overflow-clip">
                          <div className={workspaceLayoutClassName} style={workspaceLayoutStyle}>
                            {isDraftEmpty ? (
                              <div className="relative z-10 flex flex-1 flex-col">
                                <ChatInput
                                  ref={chatInputRef}
                                  onSend={handleSendStable}
                                  onFollowUp={handleFollowUp}
                                  onAbort={handleAbort}
                                  onSlashCommand={handleSlashCommand}
                                  isStreaming={isDraftSpawning}
                                  gitBranch={gitBranch}
                                  gitCwd={activeCwd}
                                  restoreInputs={restoreInputs}
                                  onRestoredInputs={handleRestoredInputs}
                                  onRefreshGitBranch={refreshGitBranch}
                                  session={draftSession}
                                  modelOptions={modelOptions}
                                  thinkingLevelOptions={thinkingLevelOptions}
                                  skillOptions={skillOptions}
                                  onSelectModel={handleSelectModel}
                                  onSelectThinkingLevel={handleSelectThinkingLevel}
                                  onRequestModelRefresh={handleRequestModelRefresh}
                                  userHistory={draftUserHistory}
                                  isNewSession
                                  recentProjects={recentProjects}
                                  pickerTasks={pickerTasks}
                                  activeProject={composerProject}
                                  onSelectProject={handleSelectProject}
                                />
                              </div>
                            ) : (
                              <>
                                <ChatFilesContext.Provider value={chatFiles}>
                                  <MessageList nodes={draftState.nodes} sessionPath="" />
                                </ChatFilesContext.Provider>
                                <div className="relative z-10 shrink-0">
                                  <ChatInput
                                    ref={chatInputRef}
                                    onSend={handleSendStable}
                                    onFollowUp={handleFollowUp}
                                    onAbort={handleAbort}
                                    onSlashCommand={handleSlashCommand}
                                    isStreaming={isDraftSpawning}
                                    gitBranch={gitBranch}
                                    gitCwd={activeCwd}
                                    restoreInputs={restoreInputs}
                                    onRestoredInputs={handleRestoredInputs}
                                    onRefreshGitBranch={refreshGitBranch}
                                    session={draftSession}
                                    modelOptions={modelOptions}
                                    thinkingLevelOptions={thinkingLevelOptions}
                                    skillOptions={skillOptions}
                                    onSelectModel={handleSelectModel}
                                    onSelectThinkingLevel={handleSelectThinkingLevel}
                                    onRequestModelRefresh={handleRequestModelRefresh}
                                    userHistory={draftUserHistory}
                                    recentProjects={recentProjects}
                                  />
                                </div>
                              </>
                            )}
                          </div>
                        </div>
                      ) : (
                        <WelcomeScreen
                          hasProjects={recentProjects.length > 0}
                          shortcutBindings={shortcutBindings}
                          onOpenProject={handleOpenProject}
                          onNewSession={handleNewSession}
                        />
                      )}
                    </div>
                  </div>
                </>
              )}
              {terminalMounted && (
                <TerminalPanel
                  resizeContainerRef={mainRef}
                  projectCwd={terminalProjectCwd}
                  visible={terminalOpen && !settingsOpen && !packagesOpen}
                  onClose={toggleTerminal}
                />
              )}
            </main>

            <RightPanelDropZone rightSidebarOpen={rightSidebarOpen} />

            {/* Mirrors the left sidebar: the wrapper's width animates (reserving real
              space), and the content, anchored to the wrapper's left edge at its
              full width, slides in from the right without reflowing. */}
            <div
              ref={rightSidebarRef}
              data-panel-side="right"
              inert={!rightSidebarOpen}
              className={cn(
                'relative flex h-full shrink-0 overflow-clip transition-[width] data-[panel-resizing]:transition-none',
                SIDEBAR_TRANSITION_CLASS_NAME,
                rightSidebarOpen ? 'w-(--right-sidebar-width)' : 'w-0',
              )}
              style={rightSidebarLayoutStyle}
            >
              <div className="flex h-full w-(--right-sidebar-width) min-w-full shrink-0 border-l-[0.5px] border-foreground/27 bg-background">
                <RightSidebar
                  contentRef={rightSidebarContentRef}
                  onSelectSplit={handleRightSidebarSplit}
                />
              </div>
              {rightSidebarOpen && (
                <div
                  aria-label="Resize right sidebar"
                  role="separator"
                  aria-orientation="vertical"
                  className="absolute inset-y-0 left-0 z-10 w-1.5 cursor-col-resize [-webkit-app-region:no-drag]"
                  onPointerDown={handleRightSidebarResizeStart}
                />
              )}
            </div>
            {rightSidebarEqualGuide && <RightSidebarEqualGuide sidebarWidth={sidebarWidth} />}

            {!sidebarExpanded && (
              // Beside the traffic lights while the sidebar (and its own toggle) is hidden.
              // Must follow <main> in DOM order: Electron applies app-region rects in
              // order, so the toolbar's drag rect would otherwise swallow the click.
              <SidebarToggle
                shortcutBinding={shortcutBindings?.get('sidebar.toggle')}
                className="fixed top-1 z-30 animate-in fade-in-0 duration-300"
                style={{ left: sidebarToggleLeft(platform) }}
              />
            )}

            <CommandPalette
              key={paletteKey}
              open={paletteOpen}
              onOpenChange={setPaletteOpen}
              initialTab={paletteInitialTab}
              autoSelectPrevious={paletteAutoPreselect}
              projectSessions={projectSessions}
              sessions={sessions}
              tasks={tasks}
              recentProjects={recentProjects}
              navigationBackStack={navigationBackStack}
              activeProjectPath={activeProject?.path ?? null}
              activeSessionPath={activeSessionPath}
              workspaceProjectPath={workspaceProjectPath}
              onSwitchSession={handleSwitchSessionFromPalette}
              onSelectFile={handleOpenWorkspaceFile}
              onSelectTask={handleSelectTaskFromSwitcher}
              onSelectProject={handleSelectProjectFromPalette}
            />

            <SessionTreeHelpDialog open={tree.helpOpen} onOpenChange={tree.onHelpOpenChange} />
            <SessionTreeDialog
              open={tree.dialogOpen}
              onOpenChange={tree.onDialogOpenChange}
              sessionPath={activeSessionPath ?? ''}
              revision={sessionTreeRevision}
              onSelect={(entryId) => {
                void tree.onSelect(entryId);
              }}
            />

            <BranchSummaryPrompt
              open={tree.summaryPrompt !== null}
              abandonedCount={tree.summaryPrompt?.abandonedCount ?? 0}
              onCancel={tree.onSummaryCancel}
              onConfirm={tree.onSummaryConfirm}
            />

            <LoginDialog
              open={loginDialogOpen}
              onOpenChange={setLoginDialogOpen}
              providers={authProviders}
              onLoginOAuth={async (providerId) => {
                if (!activeSessionPath) return;
                const result = await loginOAuth(activeSessionPath, providerId);
                if (!result.success) throw new Error(result.error || 'Login failed');
                await refreshSessionOptions(activeSessionPath);
                const updated = await getAuthProviders(activeSessionPath);
                if (updated.success) setAuthProviders(updated.providers);
              }}
              onLoginApiKey={async (providerId, apiKey) => {
                if (!activeSessionPath) return;
                const result = await loginApiKey(activeSessionPath, providerId, apiKey);
                if (!result.success) throw new Error(result.error || 'Failed to save API key');
                await refreshSessionOptions(activeSessionPath);
                const updated = await getAuthProviders(activeSessionPath);
                if (updated.success) setAuthProviders(updated.providers);
              }}
              onLogout={async (providerId) => {
                if (!activeSessionPath) return;
                await logout(activeSessionPath, providerId);
                await refreshSessionOptions(activeSessionPath);
                const result = await getAuthProviders(activeSessionPath);
                if (result.success) setAuthProviders(result.providers);
              }}
            />
          </PanelWorkspaceContext.Provider>
        </SidebarProvider>
      </MessageActionsContext.Provider>
    </SessionTreeHelpContext.Provider>
  );
}

export default App;
