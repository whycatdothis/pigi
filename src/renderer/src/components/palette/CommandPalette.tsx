import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import fuzzysort from 'fuzzysort';
import {
  IconEyeOff,
  IconFolder,
  IconListCheck,
  IconLoader2,
  IconSearch,
} from '@tabler/icons-react';
import type {
  PiSessionInfo,
  ProjectDirectory,
  SessionMessageHit,
  TaskInfo,
} from '../../../../shared/ipcContract';
import type { SessionEntry } from '../../state/appStore';
import { cn, formatRelativeTime } from '../../lib/utils';
import { FileIcon } from '../fileIcon';
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandList,
} from '../ui/command';
import { SpinningIcon } from '../ui/spinningIcon';
import { buildPaletteSessions, type PaletteSession } from './paletteSessions';
import { FuzzyText, SessionStatusMark, SnippetText } from './paletteDisplay';
import {
  COMMAND_LIST_ID,
  FILE_SEARCH_DEBOUNCE_MS,
  MAX_FILE_ROWS,
  MAX_PROJECT_ROWS,
  MAX_SESSION_ROWS,
  MAX_TASK_ROWS,
  MESSAGE_INDEX_POLL_MAX_MS,
  MESSAGE_INDEX_POLL_MS,
  MESSAGE_SEARCH_DEBOUNCE_MS,
  MESSAGE_SEARCH_SHORT_DEBOUNCE_MS,
  PALETTE_TABS,
  placeholderFor,
  splitFilePath,
  type PaletteTab,
} from './paletteConfig';

export type { PaletteTab } from './paletteConfig';

let syncedSearchPathsKey = '';

interface SessionRow {
  session: PaletteSession;
  titleResult: Fuzzysort.Result | null;
  projectResult: Fuzzysort.Result | null;
  messageHit: SessionMessageHit | null;
}

interface TaskRow {
  task: TaskInfo;
  result: Fuzzysort.Result | null;
}

interface ProjectRow {
  project: ProjectDirectory;
  nameResult: Fuzzysort.Result | null;
  pathResult: Fuzzysort.Result | null;
}

interface FileSearchState {
  projectPath: string;
  files: string[];
  error: string | null;
  loading: boolean;
}

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialTab: PaletteTab;
  autoSelectPrevious?: boolean;
  projectSessions: Record<string, PiSessionInfo[]>;
  sessions: Map<string, SessionEntry>;
  tasks: TaskInfo[];
  recentProjects: ProjectDirectory[];
  navigationBackStack: string[];
  activeProjectPath: string | null;
  activeSessionPath: string | null;
  workspaceProjectPath: string | null;
  onSwitchSession: (sessionPath: string) => void;
  onSelectFile: (path: string) => void;
  onSelectTask: (taskPath: string) => void;
  onSelectProject: (projectPath: string) => void;
}

export default function CommandPalette({
  open,
  onOpenChange,
  initialTab,
  autoSelectPrevious = false,
  projectSessions,
  sessions,
  tasks,
  recentProjects,
  navigationBackStack,
  activeProjectPath,
  activeSessionPath,
  workspaceProjectPath,
  onSwitchSession,
  onSelectFile,
  onSelectTask,
  onSelectProject,
}: CommandPaletteProps): React.JSX.Element {
  const [activeTab, setActiveTab] = useState<PaletteTab>(initialTab);
  const [query, setQuery] = useState('');
  const [selection, setSelection] = useState('');
  const [fileSearch, setFileSearch] = useState<FileSearchState>(() => ({
    projectPath: workspaceProjectPath ?? '',
    files: [],
    error: null,
    loading: initialTab === 'files' && workspaceProjectPath !== null,
  }));
  const [messageHits, setMessageHits] = useState<ReadonlyMap<string, SessionMessageHit>>(new Map());
  const [messagesSearching, setMessagesSearching] = useState(false);
  const [messageSearchError, setMessageSearchError] = useState<string | null>(null);
  const [relativeTimeBase, setRelativeTimeBase] = useState(Date.now);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const fileRequestIdRef = useRef(0);
  const messageRequestIdRef = useRef(0);

  const trimmedQuery = query.trim();
  const fuzzyQuery = trimmedQuery.toLowerCase();

  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => setRelativeTimeBase(Date.now()));
    return () => cancelAnimationFrame(frame);
  }, [open]);

  const paletteSessions = useMemo(
    () =>
      buildPaletteSessions({
        projectSessions,
        sessions,
        tasks,
        recentProjects,
      }),
    [projectSessions, sessions, tasks, recentProjects],
  );

  const sessionPathsKey = paletteSessions.map((session) => session.path).join('\0');
  const sessionPaths = useMemo(
    () => (sessionPathsKey ? sessionPathsKey.split('\0') : []),
    [sessionPathsKey],
  );

  // Warm the message index once the Sessions tab is showing, so the first
  // query rarely waits for the scan without reading files for a Files-tab open.
  useEffect(() => {
    if (!open || activeTab !== 'sessions' || sessionPaths.length === 0) return;
    if (syncedSearchPathsKey === sessionPathsKey) return;
    const key = sessionPathsKey;
    syncedSearchPathsKey = key;
    void window.piApi
      .searchSessionMessages(sessionPaths, '')
      .then((result) => {
        if (!result.success && syncedSearchPathsKey === key) syncedSearchPathsKey = '';
      })
      .catch(() => {
        if (syncedSearchPathsKey === key) syncedSearchPathsKey = '';
      });
  }, [open, activeTab, sessionPaths, sessionPathsKey]);

  useEffect(() => {
    if (!open || activeTab !== 'sessions' || !trimmedQuery) return;
    let cancelled = false;
    let timer = 0;
    let pollDelay = MESSAGE_INDEX_POLL_MS;
    const run = (): void => {
      if (cancelled) return;
      const requestId = ++messageRequestIdRef.current;
      setMessagesSearching(true);
      setMessageSearchError(null);
      window.piApi
        .searchSessionMessages(null, trimmedQuery)
        .then((result) => {
          if (cancelled || messageRequestIdRef.current !== requestId) return;
          if (result.success) {
            const hits = new Map<string, SessionMessageHit>();
            for (const hit of result.hits) hits.set(hit.sessionPath, hit);
            startTransition(() => {
              setMessageHits(hits);
              setMessagesSearching(Boolean(result.indexing));
            });
            if (result.indexing) {
              timer = window.setTimeout(run, pollDelay);
              pollDelay = Math.min(pollDelay * 2, MESSAGE_INDEX_POLL_MAX_MS);
            }
          } else {
            setMessageHits(new Map());
            setMessageSearchError(result.error);
            setMessagesSearching(false);
          }
        })
        .catch(() => {
          if (cancelled || messageRequestIdRef.current !== requestId) return;
          setMessageHits(new Map());
          setMessageSearchError('Unable to search session messages');
          setMessagesSearching(false);
        });
    };
    const delay =
      Array.from(trimmedQuery).length >= 3
        ? MESSAGE_SEARCH_DEBOUNCE_MS
        : MESSAGE_SEARCH_SHORT_DEBOUNCE_MS;
    timer = window.setTimeout(run, delay);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, activeTab, trimmedQuery, sessionPaths]);

  useEffect(() => {
    if (!open || activeTab !== 'files' || !workspaceProjectPath) return;
    let cancelled = false;
    const requestId = ++fileRequestIdRef.current;
    const timer = window.setTimeout(
      () => {
        if (cancelled) return;
        setFileSearch((previous) => ({
          projectPath: workspaceProjectPath,
          files: previous.projectPath === workspaceProjectPath ? previous.files : [],
          error: null,
          loading: true,
        }));
        window.piApi
          .searchProjectFiles(workspaceProjectPath, trimmedQuery, MAX_FILE_ROWS)
          .then((result) => {
            if (cancelled || fileRequestIdRef.current !== requestId) return;
            if (result.success) {
              startTransition(() => {
                setFileSearch({
                  projectPath: workspaceProjectPath,
                  files: result.files,
                  error: null,
                  loading: false,
                });
              });
            } else {
              setFileSearch({
                projectPath: workspaceProjectPath,
                files: [],
                error: result.error,
                loading: false,
              });
            }
          })
          .catch(() => {
            if (cancelled || fileRequestIdRef.current !== requestId) return;
            setFileSearch({
              projectPath: workspaceProjectPath,
              files: [],
              error: 'Unable to search project files',
              loading: false,
            });
          });
      },
      trimmedQuery ? FILE_SEARCH_DEBOUNCE_MS : 0,
    );
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, activeTab, workspaceProjectPath, trimmedQuery]);

  const sessionTargets = useMemo(
    () =>
      paletteSessions.map((session) => ({
        session,
        title: session.title,
        projectName: session.projectName,
      })),
    [paletteSessions],
  );

  const sessionRows = useMemo((): SessionRow[] => {
    if (!trimmedQuery) {
      return paletteSessions.slice(0, MAX_SESSION_ROWS).map((session) => ({
        session,
        titleResult: null,
        projectResult: null,
        messageHit: null,
      }));
    }
    const results = fuzzysort.go(fuzzyQuery, sessionTargets, {
      keys: ['title', 'projectName'],
      limit: MAX_SESSION_ROWS,
    });
    const rows: SessionRow[] = [];
    const seen = new Set<string>();
    for (const result of results) {
      const session = result.obj.session;
      seen.add(session.path);
      rows.push({
        session,
        titleResult: result[0] ?? null,
        projectResult: result[1] ?? null,
        messageHit: messageHits.get(session.path) ?? null,
      });
    }
    // paletteSessions is already newest-first, so message-only matches inherit
    // the same last-run order behind the title matches.
    for (const session of paletteSessions) {
      if (rows.length >= MAX_SESSION_ROWS) break;
      if (seen.has(session.path) || !messageHits.has(session.path)) continue;
      rows.push({
        session,
        titleResult: null,
        projectResult: null,
        messageHit: messageHits.get(session.path) ?? null,
      });
    }
    return rows;
  }, [paletteSessions, sessionTargets, messageHits, trimmedQuery, fuzzyQuery]);

  const taskRows = useMemo((): TaskRow[] => {
    if (!trimmedQuery) {
      return tasks.slice(0, MAX_TASK_ROWS).map((task) => ({ task, result: null }));
    }
    return fuzzysort
      .go(fuzzyQuery, tasks, { key: 'name', limit: MAX_TASK_ROWS })
      .map((result) => ({ task: result.obj, result }));
  }, [tasks, trimmedQuery, fuzzyQuery]);

  const projectRows = useMemo((): ProjectRow[] => {
    if (!trimmedQuery) {
      return recentProjects.slice(0, MAX_PROJECT_ROWS).map((project) => ({
        project,
        nameResult: null,
        pathResult: null,
      }));
    }
    const results = fuzzysort.go(fuzzyQuery, recentProjects, {
      keys: ['name', 'path'],
      limit: MAX_PROJECT_ROWS,
    });
    return results.map((result) => ({
      project: result.obj,
      nameResult: result[0] ?? null,
      pathResult: result[1] ?? null,
    }));
  }, [recentProjects, trimmedQuery, fuzzyQuery]);

  const currentFileSearch =
    fileSearch.projectPath === (workspaceProjectPath ?? '') ? fileSearch : null;
  const fileRows = useMemo(
    () =>
      workspaceProjectPath && currentFileSearch
        ? currentFileSearch.files.slice(0, MAX_FILE_ROWS)
        : [],
    [workspaceProjectPath, currentFileSearch],
  );
  const filesLoading =
    currentFileSearch?.loading ?? (activeTab === 'files' && workspaceProjectPath !== null);

  const visibleValues = useMemo(() => {
    switch (activeTab) {
      case 'sessions':
        return sessionRows.map((row) => `session:${row.session.path}`);
      case 'files':
        return fileRows.map((file) => `file:${file}`);
      case 'tasks':
        return taskRows.map((row) => `task:${row.task.path}`);
      case 'projects':
        return projectRows.map((row) => `project:${row.project.path}`);
    }
  }, [activeTab, sessionRows, fileRows, taskRows, projectRows]);

  const preferredSelection = useMemo(() => {
    if (activeTab !== 'sessions') return visibleValues[0] ?? '';
    if (autoSelectPrevious && !trimmedQuery) {
      const activeValue = activeSessionPath ? `session:${activeSessionPath}` : '';
      const previousPath = navigationBackStack[navigationBackStack.length - 1];
      const previousValue = previousPath ? `session:${previousPath}` : '';
      if (previousValue && previousValue !== activeValue && visibleValues.includes(previousValue)) {
        return previousValue;
      }
      return visibleValues.find((value) => value !== activeValue) ?? visibleValues[0] ?? '';
    }
    return visibleValues[0] ?? '';
  }, [
    activeTab,
    autoSelectPrevious,
    trimmedQuery,
    activeSessionPath,
    navigationBackStack,
    visibleValues,
  ]);

  // Derived rather than stored so a result list and its first selection land in
  // the same commit; an Enter pressed the moment rows appear already has a target.
  const selectedValue = visibleValues.includes(selection) ? selection : preferredSelection;

  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => listRef.current?.scrollTo(0, 0));
    return () => cancelAnimationFrame(frame);
  }, [open, activeTab, trimmedQuery]);

  const selectValue = useCallback(
    (value: string) => {
      if (value.startsWith('session:')) {
        onSwitchSession(value.slice('session:'.length));
      } else if (value.startsWith('file:')) {
        onSelectFile(value.slice('file:'.length));
      } else if (value.startsWith('task:')) {
        onSelectTask(value.slice('task:'.length));
      } else if (value.startsWith('project:')) {
        onSelectProject(value.slice('project:'.length));
      } else {
        return;
      }
      onOpenChange(false);
    },
    [onSwitchSession, onSelectFile, onSelectTask, onSelectProject, onOpenChange],
  );

  const changeTab = useCallback(
    (tab: PaletteTab) => {
      setActiveTab(tab);
      setQuery('');
      setSelection('');
      setMessageHits(new Map());
      setMessagesSearching(false);
      setMessageSearchError(null);
      setFileSearch({
        projectPath: workspaceProjectPath ?? '',
        files: [],
        error: null,
        loading: tab === 'files' && workspaceProjectPath !== null,
      });
    },
    [workspaceProjectPath],
  );

  const handleQueryChange = useCallback(
    (nextQuery: string) => {
      setQuery(nextQuery);
      setSelection('');
      if (activeTab === 'sessions') {
        setMessageHits(new Map());
        setMessageSearchError(null);
        setMessagesSearching(nextQuery.trim().length > 0);
      }
    },
    [activeTab],
  );

  const handleCommandKeyDown = useCallback(
    (event: React.KeyboardEvent) => {
      if (event.metaKey || event.altKey) return;
      if (event.key === 'Tab' && event.ctrlKey) {
        if (activeTab !== 'sessions' || visibleValues.length === 0) return;
        event.preventDefault();
        event.stopPropagation();
        const currentIndex = visibleValues.indexOf(selectedValue);
        const step = event.shiftKey ? -1 : 1;
        const nextIndex =
          ((currentIndex === -1 ? 0 : currentIndex) + step + visibleValues.length) %
          visibleValues.length;
        const nextValue = visibleValues[nextIndex];
        if (nextValue) setSelection(nextValue);
        return;
      }
      if (event.key !== 'Tab' || event.ctrlKey) return;
      event.preventDefault();
      event.stopPropagation();
      const index = PALETTE_TABS.findIndex((tab) => tab.id === activeTab);
      const step = event.shiftKey ? -1 : 1;
      const next = PALETTE_TABS[(index + step + PALETTE_TABS.length) % PALETTE_TABS.length];
      if (next) changeTab(next.id);
    },
    [activeTab, changeTab, selectedValue, visibleValues],
  );

  useEffect(() => {
    if (!open || !autoSelectPrevious) return;
    const handleKeyUp = (event: KeyboardEvent): void => {
      if (event.key !== 'Control' || activeTab !== 'sessions') return;
      if (!selectedValue.startsWith('session:')) return;
      selectValue(selectedValue);
    };
    window.addEventListener('keyup', handleKeyUp);
    return () => window.removeEventListener('keyup', handleKeyUp);
  }, [open, autoSelectPrevious, activeTab, selectedValue, selectValue]);

  const emptySessionMessage =
    paletteSessions.length === 0
      ? 'No sessions yet, create a session first.'
      : (messageSearchError ?? (messagesSearching ? 'Searching messages…' : 'No results'));

  const filesEmptyMessage = !workspaceProjectPath
    ? 'Open a project to search its files.'
    : filesLoading
      ? 'Searching…'
      : (currentFileSearch?.error ?? 'No files found');

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Command palette"
      description="Search sessions, messages, files, tasks and projects"
      className="top-[12vh] flex w-[min(760px,calc(100vw-4rem))] max-w-none translate-y-0 flex-col rounded-surface-xl! p-0 shadow-popover"
    >
      <Command
        value={selectedValue}
        onValueChange={setSelection}
        shouldFilter={false}
        onKeyDown={handleCommandKeyDown}
        className="flex max-h-[min(70vh,660px)] flex-col bg-transparent p-0"
      >
        <div className="flex items-center gap-3 px-4 py-3.5">
          <IconSearch className="size-5 shrink-0 text-muted-foreground" />
          <input
            ref={inputRef}
            autoFocus
            role="combobox"
            aria-expanded={open}
            aria-controls={COMMAND_LIST_ID}
            aria-autocomplete="list"
            value={query}
            onChange={(event) => handleQueryChange(event.target.value)}
            placeholder={placeholderFor(activeTab)}
            aria-label="Search command palette"
            className="min-w-0 flex-1 bg-transparent text-lg outline-hidden placeholder:text-muted-foreground/70"
          />
          {activeTab === 'sessions' && messagesSearching && (
            <SpinningIcon className="animate-[spin_1.8s_linear_infinite]">
              <IconLoader2 className="size-4 text-muted-foreground" />
            </SpinningIcon>
          )}
        </div>
        <div
          role="tablist"
          aria-label="Command palette sections"
          className="flex items-center gap-1 border-b px-3 pb-2"
        >
          {PALETTE_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = tab.id === activeTab;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  changeTab(tab.id);
                  inputRef.current?.focus();
                }}
                className={cn(
                  'flex items-center gap-1.5 rounded-control px-2.5 py-1 text-ui transition-colors',
                  active
                    ? 'bg-accent-subtle text-[var(--system-accent)]'
                    : 'text-muted-foreground hover:bg-accent-subtle/60 hover:text-foreground',
                )}
              >
                <Icon className="size-4" />
                {tab.label}
              </button>
            );
          })}
        </div>
        <CommandList
          id={COMMAND_LIST_ID}
          ref={listRef}
          className="no-scrollbar max-h-[min(52vh,460px)] scroll-py-1 overflow-x-hidden overflow-y-auto px-2 py-2"
        >
          {activeTab === 'sessions' &&
            (sessionRows.length === 0 ? (
              <CommandEmpty>{emptySessionMessage}</CommandEmpty>
            ) : (
              <CommandGroup>
                {sessionRows.map(({ session, titleResult, projectResult, messageHit }) => {
                  const value = `session:${session.path}`;
                  return (
                    <CommandItem
                      key={session.path}
                      value={value}
                      onSelect={() => selectValue(value)}
                      showCheckIcon={false}
                      className="px-3 py-2"
                    >
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="min-w-0 flex-1 truncate text-body">
                            <FuzzyText result={titleResult} fallback={session.title} />
                          </span>
                          <SessionStatusMark status={session.status} />
                          {session.path === activeSessionPath && (
                            <span className="shrink-0 text-caption text-muted-foreground">
                              Current
                            </span>
                          )}
                          <span className="shrink-0 text-caption text-muted-foreground">
                            {formatRelativeTime(session.modified, relativeTimeBase)}
                          </span>
                        </div>
                        <span className="flex min-w-0 items-center gap-1.5 text-caption text-muted-foreground">
                          <span className="shrink-0">
                            <FuzzyText result={projectResult} fallback={session.projectName} />
                          </span>
                        </span>
                        {messageHit && (
                          <span className="line-clamp-2 min-w-0 text-caption text-muted-foreground">
                            <span className="font-medium text-foreground">
                              {messageHit.role === 'user' ? 'You' : 'Assistant'}
                            </span>
                            : <SnippetText snippet={messageHit.snippet} query={trimmedQuery} />
                          </span>
                        )}
                      </div>
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            ))}

          {activeTab === 'files' &&
            (fileRows.length === 0 ? (
              <CommandEmpty>{filesEmptyMessage}</CommandEmpty>
            ) : (
              <CommandGroup>
                {fileRows.map((file) => {
                  const { name, directory } = splitFilePath(file);
                  const value = `file:${file}`;
                  return (
                    <CommandItem
                      key={file}
                      value={value}
                      onSelect={() => selectValue(value)}
                      showCheckIcon={false}
                      className="px-3 py-1.5"
                    >
                      <FileIcon path={file} />
                      <span className="min-w-0 flex-1 truncate text-body">{name}</span>
                      {directory && (
                        <span className="max-w-[45%] shrink-0 truncate text-caption text-muted-foreground">
                          {directory}
                        </span>
                      )}
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            ))}

          {activeTab === 'tasks' &&
            (taskRows.length === 0 ? (
              <CommandEmpty>{tasks.length === 0 ? 'No tasks yet.' : 'No results'}</CommandEmpty>
            ) : (
              <CommandGroup>
                {taskRows.map(({ task, result }) => {
                  const value = `task:${task.path}`;
                  return (
                    <CommandItem
                      key={task.path}
                      value={value}
                      onSelect={() => selectValue(value)}
                      showCheckIcon={false}
                      className={cn('px-3 py-2', task.hidden && 'opacity-60')}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        {task.emoji === null ? (
                          <IconListCheck className="size-4 shrink-0 text-muted-foreground" />
                        ) : (
                          <span className="size-4 shrink-0 text-center leading-none">
                            {task.emoji}
                          </span>
                        )}
                        <div className="flex min-w-0 flex-1 flex-col gap-0">
                          <span className="min-w-0 flex-1 truncate text-body">
                            <FuzzyText result={result} fallback={task.name} />
                          </span>
                          <span className="text-caption text-muted-foreground">
                            {task.hidden ? 'Hidden task' : 'Task'}
                          </span>
                        </div>
                        {task.hidden && (
                          <IconEyeOff className="size-4 shrink-0 text-muted-foreground" />
                        )}
                      </div>
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            ))}

          {activeTab === 'projects' &&
            (projectRows.length === 0 ? (
              <CommandEmpty>
                {recentProjects.length === 0 ? 'No projects yet.' : 'No results'}
              </CommandEmpty>
            ) : (
              <CommandGroup>
                {projectRows.map(({ project, nameResult, pathResult }) => {
                  const value = `project:${project.path}`;
                  return (
                    <CommandItem
                      key={project.path}
                      value={value}
                      onSelect={() => selectValue(value)}
                      showCheckIcon={false}
                      className="px-3 py-2"
                    >
                      <IconFolder className="size-4 shrink-0 text-muted-foreground" />
                      <div className="flex min-w-0 flex-1 flex-col gap-0">
                        <span className="min-w-0 flex-1 truncate text-body">
                          <FuzzyText result={nameResult} fallback={project.name} />
                        </span>
                        <span className="min-w-0 truncate text-caption text-muted-foreground">
                          <FuzzyText result={pathResult} fallback={project.path} />
                        </span>
                      </div>
                      {project.path === activeProjectPath && (
                        <span className="shrink-0 text-caption text-muted-foreground">Current</span>
                      )}
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            ))}
        </CommandList>
      </Command>
    </CommandDialog>
  );
}
