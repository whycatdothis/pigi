import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import fuzzysort from 'fuzzysort';
import { IconChevronLeft, IconChevronRight, IconLoader2, IconSearch } from '@tabler/icons-react';
import type {
  PiSessionInfo,
  ProjectDirectory,
  SessionMessageHit,
  TaskInfo,
} from '../../../../shared/ipcContract';
import type { SessionEntry } from '../../state/appStore';
import { cn } from '../../lib/utils';
import { Command, CommandDialog, CommandEmpty, CommandGroup, CommandList } from '../ui/command';
import { SpinningIcon } from '../ui/spinningIcon';
import { buildPaletteSessions } from './paletteSessions';
import {
  AllSections,
  FileOption,
  ProjectOption,
  SessionOption,
  TaskOption,
  type AllSectionSpec,
  type ProjectRow,
  type SessionRow,
  type TaskRow,
} from './paletteRows';
import {
  COMMAND_LIST_ID,
  MAX_ALL_FILE_ROWS,
  MAX_ALL_SECTION_ROWS,
  MAX_ALL_SESSION_ROWS,
  MAX_FILE_ROWS,
  MAX_PROJECT_ROWS,
  MAX_SESSION_ROWS,
  MAX_TASK_ROWS,
  MESSAGE_INDEX_POLL_MAX_MS,
  MESSAGE_INDEX_POLL_MS,
  PALETTE_TABS,
  QUERY_DEBOUNCE_MS,
  paletteValue,
  parsePaletteValue,
  placeholderFor,
  stepPaletteTab,
  type PaletteTab,
} from './paletteConfig';

export type { PaletteTab } from './paletteConfig';

let syncedSearchPathsKey = '';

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
  unreadSessionPaths: ReadonlySet<string>;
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
  unreadSessionPaths,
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
  const [searchQuery, setSearchQuery] = useState('');
  const [selection, setSelection] = useState('');
  const [fileSearch, setFileSearch] = useState<FileSearchState>(() => ({
    projectPath: workspaceProjectPath ?? '',
    files: [],
    error: null,
    loading: (initialTab === 'files' || initialTab === 'all') && workspaceProjectPath !== null,
  }));
  const [messageHits, setMessageHits] = useState<ReadonlyMap<string, SessionMessageHit>>(new Map());
  const [messagesSearching, setMessagesSearching] = useState(false);
  const [messageSearchError, setMessageSearchError] = useState<string | null>(null);
  const [relativeTimeBase, setRelativeTimeBase] = useState(Date.now);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const fileRequestIdRef = useRef(0);
  const messageRequestIdRef = useRef(0);

  const trimmedQuery = searchQuery.trim();
  const fuzzyQuery = trimmedQuery.toLowerCase();
  const queryPending = query.trim() !== trimmedQuery;

  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => setRelativeTimeBase(Date.now()));
    return () => cancelAnimationFrame(frame);
  }, [open]);

  useEffect(() => {
    if (!open || query === searchQuery) return;
    const delay = query.trim() === '' ? 0 : QUERY_DEBOUNCE_MS;
    const timer = window.setTimeout(() => {
      startTransition(() => setSearchQuery(query));
    }, delay);
    return () => window.clearTimeout(timer);
  }, [open, query, searchQuery]);

  const paletteSessions = useMemo(
    () =>
      buildPaletteSessions({
        projectSessions,
        sessions,
        tasks,
        recentProjects,
        unreadSessionPaths,
      }),
    [projectSessions, sessions, tasks, recentProjects, unreadSessionPaths],
  );

  const sessionPathsKey = useMemo(
    () => paletteSessions.map((session) => session.path).join('\0'),
    [paletteSessions],
  );
  const sessionPaths = useMemo(
    () => (sessionPathsKey ? sessionPathsKey.split('\0') : []),
    [sessionPathsKey],
  );

  // Warm the message index once a message-searching tab is showing, so the first
  // query rarely waits for the scan without reading files for a files-only open.
  useEffect(() => {
    if (!open || (activeTab !== 'sessions' && activeTab !== 'all') || sessionPaths.length === 0)
      return;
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
    if (!open || (activeTab !== 'sessions' && activeTab !== 'all')) return;
    let cancelled = false;
    let startTimer = 0;
    let pollTimer = 0;
    let pollDelay = MESSAGE_INDEX_POLL_MS;
    const clearHits = (): void => {
      setMessageHits((previous) => (previous.size === 0 ? previous : new Map()));
    };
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
              pollTimer = window.setTimeout(run, pollDelay);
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
    startTimer = window.setTimeout(() => {
      if (cancelled) return;
      clearHits();
      if (!trimmedQuery) {
        setMessagesSearching(false);
        setMessageSearchError(null);
        return;
      }
      run();
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(startTimer);
      window.clearTimeout(pollTimer);
    };
  }, [open, activeTab, trimmedQuery, sessionPaths]);

  useEffect(() => {
    if (!open || (activeTab !== 'files' && activeTab !== 'all') || !workspaceProjectPath) return;
    let cancelled = false;
    const requestId = ++fileRequestIdRef.current;
    const startTimer = window.setTimeout(() => {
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
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(startTimer);
    };
  }, [open, activeTab, workspaceProjectPath, trimmedQuery]);

  const sessionRows = useMemo((): SessionRow[] => {
    if (!trimmedQuery) {
      return paletteSessions
        .slice(0, MAX_SESSION_ROWS)
        .map((session) => ({ session, messageHit: null }));
    }
    const rows: SessionRow[] = [];
    // paletteSessions is already newest-first, so message matches keep last-run order.
    for (const session of paletteSessions) {
      if (rows.length >= MAX_SESSION_ROWS) break;
      const messageHit = messageHits.get(session.path);
      if (!messageHit) continue;
      rows.push({ session, messageHit });
    }
    return rows;
  }, [paletteSessions, messageHits, trimmedQuery]);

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
    currentFileSearch?.loading ??
    ((activeTab === 'files' || activeTab === 'all') && workspaceProjectPath !== null);

  const shownSessionRows = useMemo(
    () => (activeTab === 'all' ? sessionRows.slice(0, MAX_ALL_SESSION_ROWS) : sessionRows),
    [activeTab, sessionRows],
  );
  const shownFileRows = useMemo(
    () => (activeTab === 'all' ? fileRows.slice(0, MAX_ALL_FILE_ROWS) : fileRows),
    [activeTab, fileRows],
  );
  const shownTaskRows = useMemo(
    () => (activeTab === 'all' ? taskRows.slice(0, MAX_ALL_SECTION_ROWS) : taskRows),
    [activeTab, taskRows],
  );
  const shownProjectRows = useMemo(
    () => (activeTab === 'all' ? projectRows.slice(0, MAX_ALL_SECTION_ROWS) : projectRows),
    [activeTab, projectRows],
  );

  const allSectionSpecs = useMemo((): AllSectionSpec[] => {
    if (activeTab !== 'all') return [];
    return [
      {
        key: 'sessions' as const,
        label: 'Sessions',
        values: shownSessionRows.map((row) => paletteValue('session', row.session.path)),
      },
      {
        key: 'files' as const,
        label: 'Files',
        values: shownFileRows.map((file) => paletteValue('file', file)),
      },
      {
        key: 'tasks' as const,
        label: 'Tasks',
        values: shownTaskRows.map((row) => paletteValue('task', row.task.path)),
      },
      {
        key: 'projects' as const,
        label: 'Projects',
        values: shownProjectRows.map((row) => paletteValue('project', row.project.path)),
      },
    ].filter((section) => section.values.length > 0);
  }, [activeTab, shownSessionRows, shownFileRows, shownTaskRows, shownProjectRows]);

  const visibleValues = useMemo(() => {
    switch (activeTab) {
      case 'all':
        return allSectionSpecs.flatMap((section) => section.values);
      case 'sessions':
        return shownSessionRows.map((row) => paletteValue('session', row.session.path));
      case 'files':
        return shownFileRows.map((file) => paletteValue('file', file));
      case 'tasks':
        return shownTaskRows.map((row) => paletteValue('task', row.task.path));
      case 'projects':
        return shownProjectRows.map((row) => paletteValue('project', row.project.path));
    }
  }, [
    activeTab,
    allSectionSpecs,
    shownSessionRows,
    shownFileRows,
    shownTaskRows,
    shownProjectRows,
  ]);

  const preferredSelection = useMemo(() => {
    if (activeTab !== 'sessions') return visibleValues[0] ?? '';
    if (autoSelectPrevious && !trimmedQuery) {
      const activeValue = activeSessionPath ? paletteValue('session', activeSessionPath) : '';
      const previousPath = navigationBackStack[navigationBackStack.length - 1];
      const previousValue = previousPath ? paletteValue('session', previousPath) : '';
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
      const parsed = parsePaletteValue(value);
      if (!parsed) return;
      switch (parsed.kind) {
        case 'session':
          onSwitchSession(parsed.id);
          break;
        case 'file':
          onSelectFile(parsed.id);
          break;
        case 'task':
          onSelectTask(parsed.id);
          break;
        case 'project':
          onSelectProject(parsed.id);
          break;
      }
      onOpenChange(false);
    },
    [onSwitchSession, onSelectFile, onSelectTask, onSelectProject, onOpenChange],
  );

  const changeTab = useCallback(
    (tab: PaletteTab) => {
      setActiveTab(tab);
      setQuery('');
      setSearchQuery('');
      setSelection('');
      setMessageHits(new Map());
      setMessagesSearching(false);
      setMessageSearchError(null);
      setFileSearch({
        projectPath: workspaceProjectPath ?? '',
        files: [],
        error: null,
        loading: (tab === 'files' || tab === 'all') && workspaceProjectPath !== null,
      });
    },
    [workspaceProjectPath],
  );

  const handleQueryChange = useCallback((nextQuery: string) => {
    setQuery(nextQuery);
    setSelection('');
  }, []);

  const switchTab = useCallback(
    (step: number) => {
      changeTab(stepPaletteTab(activeTab, step));
    },
    [activeTab, changeTab],
  );

  const handleCommandKeyDown = useCallback(
    (event: React.KeyboardEvent) => {
      if (event.metaKey || event.altKey) return;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        if (event.ctrlKey || event.shiftKey) return;
        if (inputRef.current?.value) return;
        event.preventDefault();
        event.stopPropagation();
        switchTab(event.key === 'ArrowLeft' ? -1 : 1);
        return;
      }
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
      switchTab(event.shiftKey ? -1 : 1);
    },
    [activeTab, selectedValue, switchTab, visibleValues],
  );

  useEffect(() => {
    if (!open || !autoSelectPrevious) return;
    const handleKeyUp = (event: KeyboardEvent): void => {
      if (event.key !== 'Control' || activeTab !== 'sessions') return;
      if (parsePaletteValue(selectedValue)?.kind !== 'session') return;
      selectValue(selectedValue);
    };
    window.addEventListener('keyup', handleKeyUp);
    return () => window.removeEventListener('keyup', handleKeyUp);
  }, [open, autoSelectPrevious, activeTab, selectedValue, selectValue]);

  const messagesPending = queryPending || messagesSearching;
  const emptySessionMessage =
    paletteSessions.length === 0
      ? 'No sessions yet, create a session first.'
      : messagesPending
        ? 'Searching messages…'
        : (messageSearchError ?? 'No results');

  const filesEmptyMessage = !workspaceProjectPath
    ? 'Open a project to search its files.'
    : filesLoading || queryPending
      ? 'Searching…'
      : (currentFileSearch?.error ?? 'No files found');

  const allEmptyMessage =
    filesLoading || messagesPending
      ? 'Searching…'
      : (messageSearchError ?? currentFileSearch?.error ?? 'No results');

  const allErrors = [messageSearchError, currentFileSearch?.error]
    .filter((error): error is string => error !== null && error !== undefined)
    .join(' · ');

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Command palette"
      description="Search messages, files, tasks and projects"
      className="top-[6vh] flex w-[min(760px,calc(100vw-4rem))] max-w-none translate-y-0 flex-col rounded-surface-xl! p-0 shadow-popover"
    >
      <Command
        value={selectedValue}
        onValueChange={setSelection}
        shouldFilter={false}
        loop
        onKeyDown={handleCommandKeyDown}
        className="flex max-h-[70vh] flex-col bg-transparent p-0"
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
          {(activeTab === 'sessions' || activeTab === 'all') && messagesPending && (
            <SpinningIcon className="animate-[spin_1.8s_linear_infinite]">
              <IconLoader2 className="size-4 text-muted-foreground" />
            </SpinningIcon>
          )}
        </div>
        <div className="flex items-center gap-1 border-b px-3 pb-2">
          <div
            role="tablist"
            aria-label="Command palette sections"
            className="flex min-w-0 items-center gap-1"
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
          <div className="ml-auto flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              aria-label="Previous section"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                switchTab(-1);
                inputRef.current?.focus();
              }}
              className="rounded-control p-1 text-muted-foreground transition-colors hover:bg-accent-subtle/60 hover:text-foreground"
            >
              <IconChevronLeft className="size-4" />
            </button>
            <button
              type="button"
              aria-label="Next section"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                switchTab(1);
                inputRef.current?.focus();
              }}
              className="rounded-control p-1 text-muted-foreground transition-colors hover:bg-accent-subtle/60 hover:text-foreground"
            >
              <IconChevronRight className="size-4" />
            </button>
          </div>
        </div>
        <CommandList
          id={COMMAND_LIST_ID}
          ref={listRef}
          className="no-scrollbar max-h-[calc(70vh-112px)] scroll-py-1 overflow-x-hidden overflow-y-auto px-2 py-1"
        >
          {activeTab === 'all' &&
            (allSectionSpecs.length === 0 ? (
              <CommandEmpty>{allEmptyMessage}</CommandEmpty>
            ) : (
              <>
                {allErrors && (
                  <div className="px-3 py-2 text-caption text-danger-fg">{allErrors}</div>
                )}
                <AllSections
                  specs={allSectionSpecs}
                  sessionRows={shownSessionRows}
                  fileRows={shownFileRows}
                  taskRows={shownTaskRows}
                  projectRows={shownProjectRows}
                  activeSessionPath={activeSessionPath}
                  activeProjectPath={activeProjectPath}
                  relativeTimeBase={relativeTimeBase}
                  query={trimmedQuery}
                  onSelect={selectValue}
                />
              </>
            ))}

          {activeTab === 'sessions' &&
            (shownSessionRows.length === 0 ? (
              <CommandEmpty>{emptySessionMessage}</CommandEmpty>
            ) : (
              <CommandGroup>
                {shownSessionRows.map((row) => (
                  <SessionOption
                    key={row.session.path}
                    row={row}
                    activeSessionPath={activeSessionPath}
                    relativeTimeBase={relativeTimeBase}
                    query={trimmedQuery}
                    onSelect={selectValue}
                  />
                ))}
              </CommandGroup>
            ))}

          {activeTab === 'files' &&
            (shownFileRows.length === 0 ? (
              <CommandEmpty>{filesEmptyMessage}</CommandEmpty>
            ) : (
              <CommandGroup>
                {shownFileRows.map((file) => (
                  <FileOption key={file} file={file} onSelect={selectValue} />
                ))}
              </CommandGroup>
            ))}

          {activeTab === 'tasks' &&
            (shownTaskRows.length === 0 ? (
              <CommandEmpty>{tasks.length === 0 ? 'No tasks yet.' : 'No results'}</CommandEmpty>
            ) : (
              <CommandGroup>
                {shownTaskRows.map((row) => (
                  <TaskOption key={row.task.path} row={row} onSelect={selectValue} />
                ))}
              </CommandGroup>
            ))}

          {activeTab === 'projects' &&
            (shownProjectRows.length === 0 ? (
              <CommandEmpty>
                {recentProjects.length === 0 ? 'No projects yet.' : 'No results'}
              </CommandEmpty>
            ) : (
              <CommandGroup>
                {shownProjectRows.map((row) => (
                  <ProjectOption
                    key={row.project.path}
                    row={row}
                    activeProjectPath={activeProjectPath}
                    onSelect={selectValue}
                  />
                ))}
              </CommandGroup>
            ))}
        </CommandList>
      </Command>
    </CommandDialog>
  );
}
