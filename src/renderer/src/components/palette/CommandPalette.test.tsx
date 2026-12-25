// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '../../testing/jsdomSetup';
import type { PiSessionInfo, ProjectDirectory, TaskInfo } from '../../../../shared/ipcContract';
import type { SessionEntry } from '../../state/appStore';
import CommandPalette, { type PaletteTab } from './CommandPalette';

const task: TaskInfo = {
  name: 'roadmap 二期',
  path: '/tasks/roadmap',
  hidden: false,
  emoji: '🚀',
};

const project: ProjectDirectory = { name: 'pigi', path: '/work/pigi' };

const sessionA: PiSessionInfo = {
  path: '/sessions/a.jsonl',
  id: 'a',
  cwd: '/work/pigi',
  name: 'Older session',
  created: '2026-01-01T00:00:00Z',
  modified: '2026-01-02T00:00:00Z',
  messageCount: 1,
  firstMessage: 'hello',
};

const sessionB: PiSessionInfo = {
  path: '/sessions/b.jsonl',
  id: 'b',
  cwd: '/work/pigi',
  name: 'Newer session',
  created: '2026-01-03T00:00:00Z',
  modified: '2026-01-04T00:00:00Z',
  messageCount: 1,
  firstMessage: 'world',
};

const taskSession: PiSessionInfo = {
  path: '/sessions/task.jsonl',
  id: 'task',
  cwd: '/tasks/roadmap',
  created: '2026-01-01T00:00:00Z',
  modified: '2026-01-02T00:00:00Z',
  messageCount: 1,
  firstMessage: 'task hello',
};

function sessionEntry(
  sessionPath: string,
  cwd: string,
  status: SessionEntry['status'],
  title: string,
): SessionEntry {
  return {
    sessionPath,
    persistedSessionId: sessionPath,
    status,
    title,
    cwd,
    createdAt: '2026-01-01T00:00:00Z',
    model: null,
    thinkingLevel: null,
    contextUsage: null,
    autoCompactionEnabled: false,
    messageCount: 0,
    error: null,
  };
}

const searchSessionMessages = vi.fn();
const searchProjectFiles = vi.fn();

beforeEach(() => {
  searchSessionMessages.mockReset().mockResolvedValue({ success: true, hits: [] });
  searchProjectFiles.mockReset().mockResolvedValue({ success: true, files: [] });
  Object.defineProperty(window, 'piApi', {
    configurable: true,
    value: { searchSessionMessages, searchProjectFiles },
  });
});

afterEach(cleanup);

function renderPalette({
  initialTab = 'sessions',
  ...overrides
}: {
  initialTab?: PaletteTab;
  projectSessions?: Record<string, PiSessionInfo[]>;
  sessions?: Map<string, SessionEntry>;
  unreadSessionPaths?: ReadonlySet<string>;
  tasks?: TaskInfo[];
  recentProjects?: ProjectDirectory[];
  navigationBackStack?: string[];
  activeSessionPath?: string | null;
  workspaceProjectPath?: string | null;
  autoSelectPrevious?: boolean;
} = {}): {
  onSwitchSession: ReturnType<typeof vi.fn>;
  onSelectFile: ReturnType<typeof vi.fn>;
  onSelectTask: ReturnType<typeof vi.fn>;
  onSelectProject: ReturnType<typeof vi.fn>;
} {
  const onSwitchSession = vi.fn();
  const onSelectFile = vi.fn();
  const onSelectTask = vi.fn();
  const onSelectProject = vi.fn();
  render(
    <CommandPalette
      open
      onOpenChange={vi.fn()}
      initialTab={initialTab}
      projectSessions={{ '/work/pigi': [sessionA, sessionB], '/tasks/roadmap': [taskSession] }}
      sessions={new Map()}
      unreadSessionPaths={new Set()}
      tasks={[task]}
      recentProjects={[project]}
      navigationBackStack={[]}
      activeProjectPath="/work/pigi"
      activeSessionPath={null}
      workspaceProjectPath="/work/pigi"
      onSwitchSession={onSwitchSession}
      onSelectFile={onSelectFile}
      onSelectTask={onSelectTask}
      onSelectProject={onSelectProject}
      {...overrides}
    />,
  );
  return { onSwitchSession, onSelectFile, onSelectTask, onSelectProject };
}

describe('CommandPalette', () => {
  it('lists sessions by last run time, newest first', async () => {
    renderPalette();
    const options = await screen.findAllByRole('option');
    expect(options[0]).toHaveTextContent('Newer session');
    expect(options[1]).toHaveTextContent('Older session');
  });

  it('shows the running state of a live session as a spinner without text', async () => {
    renderPalette({
      sessions: new Map([
        [
          '/sessions/b.jsonl',
          sessionEntry('/sessions/b.jsonl', '/work/pigi', 'streaming', 'Newer session'),
        ],
      ]),
    });
    const option = await screen.findByRole('option', { name: /Newer session/ });
    expect(option.querySelector('[aria-label="Running"]')).not.toBeNull();
    expect(option).not.toHaveTextContent('Running');
  });

  it('marks an unread session with a dot at the start of its row', async () => {
    renderPalette({ unreadSessionPaths: new Set(['/sessions/b.jsonl']) });
    const option = await screen.findByRole('option', { name: /Newer session/ });
    const dot = option.querySelector('[aria-label="Unread"]');
    expect(dot).not.toBeNull();
    expect(option.firstElementChild?.contains(dot)).toBe(true);
  });

  it('searches messages instead of fuzzy matching session titles', async () => {
    renderPalette();
    const input = screen.getByPlaceholderText('Search all messages…');
    fireEvent.change(input, { target: { value: 'newer' } });
    expect(await screen.findByText('No results')).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Newer session/ })).not.toBeInTheDocument();
  });

  it('switches tabs with the arrow keys and the arrow buttons', async () => {
    renderPalette();
    const input = screen.getByPlaceholderText('Search all messages…');
    fireEvent.change(input, { target: { value: 'needle' } });
    fireEvent.keyDown(input, { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: /Sessions/ })).toHaveAttribute('aria-selected', 'true');
    fireEvent.change(input, { target: { value: '' } });

    fireEvent.keyDown(input, { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: /Files/ })).toHaveAttribute('aria-selected', 'true');

    fireEvent.keyDown(input, { key: 'ArrowLeft' });
    expect(screen.getByRole('tab', { name: /Sessions/ })).toHaveAttribute('aria-selected', 'true');
    expect(input).toHaveValue('');

    fireEvent.click(screen.getByRole('button', { name: 'Previous section' }));
    expect(screen.getByRole('tab', { name: /All/ })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Next section' }));
    expect(screen.getByRole('tab', { name: /Sessions/ })).toHaveAttribute('aria-selected', 'true');
  });

  it('shows every section on the All tab before typing', async () => {
    searchProjectFiles.mockResolvedValue({ success: true, files: ['/work/pigi/src/app.ts'] });
    renderPalette({ initialTab: 'all' });

    expect(await screen.findByRole('option', { name: /app\.ts/ })).toBeInTheDocument();
    const tabs = screen.getAllByRole('tab').map((tab) => tab.textContent);
    expect(tabs).toEqual(['All', 'Sessions', 'Files', 'Tasks', 'Projects']);
    const headings = [...document.querySelectorAll('[cmdk-group-heading]')].map(
      (heading) => heading.textContent,
    );
    expect(headings).toEqual(['Sessions', 'Files', 'Tasks', 'Projects']);
  });

  it('searches messages, files, tasks and projects together in the All tab', async () => {
    searchSessionMessages.mockImplementation((_paths: string[] | null, query: string) =>
      Promise.resolve({
        success: true,
        indexing: false,
        hits: query
          ? [
              {
                sessionPath: '/sessions/all.jsonl',
                snippet: 'message with needle inside',
                role: 'user',
              },
            ]
          : [],
      }),
    );
    searchProjectFiles.mockImplementation((_cwd: string, query: string) =>
      Promise.resolve({
        success: true,
        files: query ? ['/work/needle/needle.ts'] : [],
      }),
    );
    renderPalette({
      initialTab: 'all',
      projectSessions: {
        '/work/needle': [
          {
            ...sessionA,
            path: '/sessions/all.jsonl',
            cwd: '/work/needle',
            name: 'Alpha session',
          },
        ],
      },
      tasks: [{ ...task, name: 'needle task' }],
      recentProjects: [{ name: 'needle project', path: '/work/needle' }],
      workspaceProjectPath: '/work/needle',
    });
    const input = screen.getByPlaceholderText('Search messages, files, tasks and projects…');
    fireEvent.change(input, { target: { value: 'needle' } });

    await waitFor(() => {
      expect(screen.getByRole('option', { name: /Alpha session/ })).toHaveTextContent(
        'message with needle inside',
      );
      expect(screen.getByRole('option', { name: /needle\.ts/ })).toBeInTheDocument();
    });
    const headings = [...document.querySelectorAll('[cmdk-group-heading]')].map(
      (heading) => heading.textContent,
    );
    expect(headings).toEqual(['Sessions', 'Files', 'Tasks', 'Projects']);
    const options = screen.getAllByRole('option').map((option) => option.textContent);
    expect(options[0]).toContain('Alpha session');
    expect(options[0]).toContain('needle');
    expect(options[1]).toContain('needle.ts');
    expect(options[2]).toContain('needle task');
    expect(options[3]).toContain('needle project');
    expect(searchSessionMessages).toHaveBeenLastCalledWith(null, 'needle');
    expect(searchProjectFiles).toHaveBeenLastCalledWith('/work/needle', 'needle', 30);
  });

  it('searches every session message and opens the matching session', async () => {
    searchSessionMessages.mockImplementation((_paths: string[], query: string) =>
      Promise.resolve(
        query
          ? {
              success: true,
              hits: [
                {
                  sessionPath: '/sessions/a.jsonl',
                  snippet: 'a message with needle inside',
                  role: 'user',
                },
              ],
            }
          : { success: true, hits: [] },
      ),
    );
    const { onSwitchSession } = renderPalette();
    const input = screen.getByPlaceholderText('Search all messages…');
    fireEvent.change(input, { target: { value: 'needle' } });

    const option = await screen.findByRole('option', { name: /needle/ });
    expect(option).toHaveAttribute('aria-selected', 'true');
    expect(option).toHaveTextContent('You: a message with needle inside');
    expect(option.querySelector('.bg-accent-subtle')).toHaveTextContent('needle');
    expect(searchSessionMessages).toHaveBeenCalledWith(null, 'needle');
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(onSwitchSession).toHaveBeenCalledWith('/sessions/a.jsonl');
  });

  it('debounces queries while typing', async () => {
    searchSessionMessages.mockResolvedValue({ success: true, hits: [], indexing: false });
    renderPalette();
    const input = screen.getByPlaceholderText('Search all messages…');
    fireEvent.change(input, { target: { value: 'n' } });
    fireEvent.change(input, { target: { value: 'ne' } });
    fireEvent.change(input, { target: { value: 'needle' } });

    expect(searchSessionMessages.mock.calls.filter((call) => call[1] === 'needle')).toEqual([]);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(searchSessionMessages.mock.calls.filter((call) => call[1] === 'needle')).toEqual([]);
    expect(await screen.findByText('No results')).toBeInTheDocument();
    expect(searchSessionMessages).toHaveBeenCalledWith(null, 'needle');
    const queries = searchSessionMessages.mock.calls
      .map((call) => call[1])
      .filter((query: string) => query.length > 0);
    expect(queries).toEqual(['needle']);
  });

  it('recovers when the query returns to the debounced value', async () => {
    renderPalette();
    const input = screen.getByPlaceholderText('Search all messages…');
    fireEvent.change(input, { target: { value: 'zzz' } });
    expect(await screen.findByText('No results')).toBeInTheDocument();
    expect(searchSessionMessages).toHaveBeenCalledWith(null, 'zzz');

    fireEvent.change(input, { target: { value: 'zzzq' } });
    fireEvent.change(input, { target: { value: 'zzz' } });
    expect(await screen.findByText('No results')).toBeInTheDocument();
    expect(screen.queryByText('Searching messages…')).not.toBeInTheDocument();
  });

  it('recovers file searching when the query returns to the debounced value', async () => {
    searchProjectFiles.mockResolvedValue({ success: true, files: [] });
    renderPalette({ initialTab: 'files' });
    const input = screen.getByPlaceholderText('Search files by name…');
    fireEvent.change(input, { target: { value: 'zzz' } });
    expect(await screen.findByText('No files found')).toBeInTheDocument();

    fireEvent.change(input, { target: { value: 'zzzq' } });
    fireEvent.change(input, { target: { value: 'zzz' } });
    expect(await screen.findByText('No files found')).toBeInTheDocument();
    expect(screen.queryByText('Searching…')).not.toBeInTheDocument();
  });

  it('highlights a unicode match without shifting the highlighted range', async () => {
    searchSessionMessages.mockImplementation((_paths: string[] | null, query: string) =>
      Promise.resolve(
        query
          ? {
              success: true,
              indexing: false,
              hits: [
                {
                  sessionPath: '/sessions/a.jsonl',
                  snippet: 'İstanbul notes',
                  role: 'user',
                },
              ],
            }
          : { success: true, indexing: false, hits: [] },
      ),
    );
    renderPalette();
    const input = screen.getByPlaceholderText('Search all messages…');
    fireEvent.change(input, { target: { value: 'i̇stanbul' } });
    const option = await screen.findByRole('option', { name: /İstanbul/ });
    expect(option.querySelector('.bg-accent-subtle')).toHaveTextContent('İstanbul');
  });

  it('searches tasks in the tasks tab and preselects the match', async () => {
    const { onSelectTask } = renderPalette();
    fireEvent.click(screen.getByRole('tab', { name: /Tasks/ }));
    const input = screen.getByPlaceholderText('Search tasks…');
    fireEvent.change(input, { target: { value: 'roadmap' } });

    const option = await screen.findByRole('option', { name: /roadmap 二期/ });
    await waitFor(() => expect(option).toHaveAttribute('aria-selected', 'true'));
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(onSelectTask).toHaveBeenCalledWith('/tasks/roadmap');
  });

  it('opens the files tab directly and selects a file result', async () => {
    searchProjectFiles.mockResolvedValue({ success: true, files: ['/work/pigi/src/app.ts'] });
    const { onSelectFile } = renderPalette({ initialTab: 'files' });
    const input = screen.getByPlaceholderText('Search files by name…');

    const option = await screen.findByRole('option', { name: /app\.ts/ });
    expect(option).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(searchProjectFiles).toHaveBeenCalledWith('/work/pigi', '', 30);
    expect(onSelectFile).toHaveBeenCalledWith('/work/pigi/src/app.ts');
  });

  it('opens the projects tab and switches project', async () => {
    const { onSelectProject } = renderPalette();
    fireEvent.click(screen.getByRole('tab', { name: /Projects/ }));
    const input = screen.getByPlaceholderText('Search projects…');
    await waitFor(() =>
      expect(screen.getByRole('option', { name: /pigi/ })).toHaveAttribute('aria-selected', 'true'),
    );
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onSelectProject).toHaveBeenCalledWith('/work/pigi');
  });

  it('switches to the previous non-active session on Ctrl+Tab release', async () => {
    const { onSwitchSession } = renderPalette({
      autoSelectPrevious: true,
      activeSessionPath: '/sessions/a.jsonl',
    });
    await screen.findByRole('option', { name: /Newer session/ });
    fireEvent.keyUp(window, { key: 'Control' });
    expect(onSwitchSession).toHaveBeenCalledWith('/sessions/b.jsonl');
  });

  it('shows a message search failure instead of claiming no results', async () => {
    searchSessionMessages.mockImplementation((_paths: string[], query: string) =>
      Promise.resolve(
        query ? { success: false, error: 'worker unavailable' } : { success: true, hits: [] },
      ),
    );
    renderPalette();
    const input = screen.getByPlaceholderText('Search all messages…');
    fireEvent.change(input, { target: { value: 'needle' } });
    expect(await screen.findByText('worker unavailable')).toBeInTheDocument();
  });

  it('hides files from the project just left when the workspace project changes', async () => {
    let resolveSecond: ((value: { success: true; files: string[] }) => void) | null = null;
    searchProjectFiles.mockImplementation((cwd: string) => {
      if (cwd === '/work/pigi')
        return Promise.resolve({ success: true, files: ['/work/pigi/a.ts'] });
      return new Promise((resolve) => {
        resolveSecond = resolve;
      });
    });
    const onSelectFile = vi.fn();
    const shared = {
      open: true,
      onOpenChange: vi.fn(),
      initialTab: 'files' as PaletteTab,
      projectSessions: { '/work/pigi': [sessionA] },
      sessions: new Map<string, SessionEntry>(),
      unreadSessionPaths: new Set<string>(),
      tasks: [task],
      recentProjects: [project],
      navigationBackStack: [],
      activeProjectPath: '/work/pigi',
      activeSessionPath: null,
      onSwitchSession: vi.fn(),
      onSelectFile,
      onSelectTask: vi.fn(),
      onSelectProject: vi.fn(),
    };
    const { rerender } = render(<CommandPalette {...shared} workspaceProjectPath="/work/pigi" />);
    expect(await screen.findByRole('option', { name: /a\.ts/ })).toBeInTheDocument();

    rerender(<CommandPalette {...shared} workspaceProjectPath="/work/other" />);
    expect(screen.queryByRole('option', { name: /a\.ts/ })).not.toBeInTheDocument();
    await waitFor(() => expect(resolveSecond).not.toBeNull());
  });

  it('moves keyboard selection across All sections and selects a file', async () => {
    searchProjectFiles.mockResolvedValue({ success: true, files: ['/work/pigi/src/app.ts'] });
    const { onSelectFile } = renderPalette({
      initialTab: 'all',
      projectSessions: { '/work/pigi': [sessionA] },
    });
    await screen.findByRole('option', { name: /app\.ts/ });
    const input = screen.getByPlaceholderText('Search messages, files, tasks and projects…');
    const options = screen.getAllByRole('option');
    expect(options[0]).toHaveAttribute('aria-selected', 'true');

    fireEvent.keyDown(input, { key: 'ArrowDown' });
    await waitFor(() => expect(options[1]).toHaveAttribute('aria-selected', 'true'));
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onSelectFile).toHaveBeenCalledWith('/work/pigi/src/app.ts');
  });

  it('jumps to the last result when pressing ArrowUp from the first result', async () => {
    const { onSwitchSession } = renderPalette();
    const options = await screen.findAllByRole('option');
    expect(options[0]).toHaveAttribute('aria-selected', 'true');
    const input = screen.getByPlaceholderText('Search all messages…');

    fireEvent.keyDown(input, { key: 'ArrowUp' });
    await waitFor(() =>
      expect(options[options.length - 1]).toHaveAttribute('aria-selected', 'true'),
    );

    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onSwitchSession).toHaveBeenCalledWith('/sessions/task.jsonl');
  });

  it('caps the All tab at eight sessions while keeping full tab lists', async () => {
    const sessions = Array.from(
      { length: 12 },
      (_, index): PiSessionInfo => ({
        ...sessionA,
        path: `/sessions/many-${index}.jsonl`,
        id: `many-${index}`,
        name: `needle session ${index}`,
      }),
    );
    renderPalette({
      initialTab: 'all',
      projectSessions: { '/work/pigi': sessions },
      tasks: [],
      recentProjects: [],
    });
    const input = screen.getByPlaceholderText('Search messages, files, tasks and projects…');
    fireEvent.change(input, { target: { value: 'needle' } });
    expect(screen.getAllByRole('option')).toHaveLength(8);
    const headings = [...document.querySelectorAll('[cmdk-group-heading]')].map(
      (heading) => heading.textContent,
    );
    expect(headings).toEqual(['Sessions']);

    fireEvent.click(screen.getByRole('tab', { name: /Sessions/ }));
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(12));
  });

  it('caps the All tab at five files', async () => {
    searchProjectFiles.mockResolvedValue({
      success: true,
      files: Array.from({ length: 9 }, (_, index) => `/work/pigi/file-${index}.ts`),
    });
    renderPalette({ initialTab: 'all', projectSessions: {}, tasks: [], recentProjects: [] });
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(5));
    expect(screen.getByRole('option', { name: /file-0\.ts/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /file-5\.ts/ })).not.toBeInTheDocument();
  });

  it('subtitles a task session with the display name, not the directory name', async () => {
    renderPalette();
    expect(await screen.findByText('roadmap 二期')).toBeInTheDocument();
  });
});
