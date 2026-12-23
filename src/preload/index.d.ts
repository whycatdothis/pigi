import type { PigiSettingsChange, PigiSettingsReadResult } from '../shared/pigiSettings';
import type {
  CacheWarmEntry,
  CreateSessionOptions,
  RemoteCommandOutput,
  RemoteCommandRequest,
  PiCommand,
  PiPush,
  GitBranchResult,
  GitBranchListResult,
  GitCommitFilesResult,
  GitStageResult,
  GitSwitchBranchResult,
  GitDiffFileResult,
  GitDiffScope,
  GitDiffSource,
  GitDiffSummaryResult,
  ModelCatalogSnapshot,
  PickAttachmentsResult,
  ChatAttachmentKind,
  CliInstallResult,
  CliInstallState,
  ProjectSessionsChunk,
  ProjectDirectoryResult,
  ExistingPath,
  ProjectFileResult,
  FindDefinitionResult,
  ProjectFilesChanged,
  ProjectFileSearchResult,
  SessionMessageSearchResult,
  PathCompletionResult,
  ProjectStateResult,
  ListTasksResult,
  PickDirectoryResult,
  TaskResult,
  TaskUpdate,
  RendererTelemetryReport,
  SessionListResult,
  ShortcutBinding,
  ShortcutDefinition,
  StreamBatch,
  UpdateStatus,
} from '../shared/ipcContract';
import type { PiSettingsResult, PiSettingsScope, PiSettingUpdate } from '../shared/piSettings';
import type {
  CatalogPackageDetailResult,
  CatalogSearchResult,
  PiPackageOperation,
  PiPackageOperationResult,
  PiPackagesHealthResult,
  PiPackagesResult,
} from '../shared/piPackages';

interface PiApi {
  // Session lifecycle (via main process IPC)
  createSession: (
    cwd: string,
    parentSessionPath?: string,
    options?: CreateSessionOptions,
  ) => Promise<{ success: boolean; sessionPath?: string; error?: string }>;
  resumeSession: (
    sessionPath: string,
  ) => Promise<{ success: boolean; sessionPath?: string; error?: string }>;
  destroySession: (sessionPath: string) => Promise<{ success: boolean }>;
  touchSession: (sessionPath: string) => Promise<{ success: boolean; error?: string }>;
  getBusySessions: () => Promise<string[]>;

  getProjects: () => Promise<ProjectStateResult>;
  getGitBranch: (cwd: string) => Promise<GitBranchResult>;
  getGitDiffSummary: (cwd: string, scope: GitDiffScope) => Promise<GitDiffSummaryResult>;
  getGitDiffFile: (
    cwd: string,
    source: GitDiffSource,
    path: string,
    oldPath: string | null,
  ) => Promise<GitDiffFileResult>;
  getGitCommitFiles: (cwd: string, commit: string) => Promise<GitCommitFilesResult>;
  listGitBranches: (cwd: string, includeRemote: boolean) => Promise<GitBranchListResult>;
  switchGitBranch: (cwd: string, branch: string) => Promise<GitSwitchBranchResult>;
  setGitStaged: (cwd: string, staged: boolean) => Promise<GitStageResult>;
  searchProjectFiles: (
    cwd: string,
    query: string,
    limit?: number,
  ) => Promise<ProjectFileSearchResult>;
  searchSessionMessages: (
    sessionPaths: string[] | null,
    query: string,
  ) => Promise<SessionMessageSearchResult>;
  completePath: (cwd: string, token: string) => Promise<PathCompletionResult>;
  listProjectDirectory: (cwd: string, path: string) => Promise<ProjectDirectoryResult>;
  watchProjectFiles: (cwd: string, directories: string[], filePath: string | null) => void;
  onProjectFilesChanged: (callback: (change: ProjectFilesChanged) => void) => () => void;
  readProjectFile: (cwd: string, path: string) => Promise<ProjectFileResult>;
  findDefinition: (
    cwd: string,
    path: string,
    line: number,
    column: number,
  ) => Promise<FindDefinitionResult>;
  resolveExistingPaths: (cwd: string, paths: string[]) => Promise<(ExistingPath | null)[]>;
  setActiveProject: (path: string) => Promise<ProjectStateResult>;
  openProjectDirectory: () => Promise<ProjectStateResult>;
  openOneOffChat: () => Promise<ProjectStateResult>;
  removeProject: (path: string) => Promise<ProjectStateResult>;
  reorderProjects: (paths: string[]) => Promise<ProjectStateResult>;
  listTasks: () => Promise<ListTasksResult>;
  createTask: (name: string) => Promise<TaskResult>;
  updateTask: (taskPath: string, update: TaskUpdate) => Promise<TaskResult>;
  pickDirectory: () => Promise<PickDirectoryResult>;
  pickAttachments: (kind: ChatAttachmentKind) => Promise<PickAttachmentsResult>;
  getPathForFile: (file: File) => string;
  renamePersistedSession: (
    sessionPath: string,
    name: string,
  ) => Promise<{ success: boolean; error?: string }>;
  readSessionMessages: (sessionPath: string) => Promise<{
    success: boolean;
    messages?: unknown[];
    compactionCount?: number;
    thinkingLevel?: string;
    model?: { provider: string; modelId: string } | null;
    cacheWarmEntries?: CacheWarmEntry[];
    error?: string;
  }>;
  listProjectSessions: (cwds: string[]) => Promise<SessionListResult>;
  onProjectSessionsChunk: (callback: (chunk: ProjectSessionsChunk) => void) => () => void;

  // Commands (via control MessagePort, direct to utility)
  send: (sessionPath: string, command: PiCommand) => Promise<unknown>;

  // Subscriptions (via data MessagePort)
  onPush: (sessionPath: string, callback: (message: PiPush) => void) => () => void;
  onStreamBatch: (sessionPath: string, callback: (batch: StreamBatch) => void) => () => void;

  onProcessExit: (callback: (data: { sessionPath: string; code: number }) => void) => () => void;

  getCwd: () => string;
  getHomeDir: () => string;
  openExternal: (url: string) => void;
  previewFile: (path: string) => void;
  getModelCatalog: () => Promise<ModelCatalogSnapshot>;
  refreshModelCatalog: () => Promise<ModelCatalogSnapshot>;
  onModelCatalogUpdated: (callback: (snapshot: ModelCatalogSnapshot) => void) => () => void;

  // Pi settings (settings.json)
  getPiSettings: (cwd: string) => Promise<PiSettingsResult>;
  setPiSettings: (
    cwd: string,
    scope: PiSettingsScope,
    updates: PiSettingUpdate[],
  ) => Promise<PiSettingsResult>;

  // Pi packages
  listPiPackages: (cwd: string | null) => Promise<PiPackagesResult>;
  checkPiPackages: (cwd: string | null) => Promise<PiPackagesHealthResult>;
  runPiPackageOperation: (
    cwd: string | null,
    operation: PiPackageOperation,
  ) => Promise<PiPackageOperationResult>;
  pickPackageFolder: () => Promise<string | null>;
  searchPiPackageCatalog: (query: string) => Promise<CatalogSearchResult>;
  getPiCatalogPackage: (name: string) => Promise<CatalogPackageDetailResult>;

  getShortcuts: () => Promise<ShortcutDefinition[]>;
  setShortcut: (
    id: string,
    binding: ShortcutBinding,
  ) => Promise<{ success: boolean; error?: string }>;
  setAppearanceTheme: (theme: 'system' | 'light' | 'dark') => void;
  /** pigi's own settings, read synchronously so the first paint can use them. */
  readPigiSettings: () => PigiSettingsReadResult;
  /** Apply the changed slices. */
  changePigiSettings: (change: PigiSettingsChange) => Promise<void>;
  /** A prompt, a feature used or an uncaught error; main drops it when telemetry is off. */
  reportTelemetry: (report: RendererTelemetryReport) => void;

  update: {
    getStatus: () => Promise<UpdateStatus>;
    check: () => Promise<UpdateStatus>;
    cancelDownload: () => void;
    dismissWindow: () => void;
    quitAndInstall: () => void;
    setProgressWindowContentHeight: (height: number) => void;
    onStatus: (callback: (status: UpdateStatus) => void) => () => void;
  };

  remoteControl: {
    onCommand: (callback: (request: RemoteCommandRequest) => void) => () => void;
    onCancel: (callback: (requestId: number) => void) => () => void;
    send: (output: RemoteCommandOutput) => void;
    ready: () => void;
  };

  /** The `pigi` command on the PATH of terminals outside pigi (docs/cli.md §11). */
  cli: {
    getInstallState: () => Promise<CliInstallState>;
    setInstalled: (installed: boolean) => Promise<CliInstallResult>;
    onInstallStateChanged: (callback: (state: CliInstallState) => void) => () => void;
  };

  // Bottom-panel terminals (one PTY per tab, keyed by id, I/O over a MessagePort each)
  terminal: {
    start: (id: string, cwd: string, cols: number, rows: number) => Promise<{ success: boolean }>;
    stop: (id: string) => void;
    write: (id: string, data: string) => void;
    resize: (id: string, cols: number, rows: number) => void;
    onData: (id: string, callback: (data: string) => void) => () => void;
    onExit: (id: string, callback: (exitCode: number | null) => void) => () => void;
  };
}

declare global {
  interface Window {
    piApi: PiApi;
  }
}
