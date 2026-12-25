import { IconFiles, IconLayoutGrid, IconListCheck, IconMessages } from '@tabler/icons-react';
import { FolderClosed } from 'lucide-react';

export type PaletteTab = 'all' | 'sessions' | 'files' | 'tasks' | 'projects';

export const PALETTE_TABS: Array<{
  id: PaletteTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'all', label: 'All', icon: IconLayoutGrid },
  { id: 'sessions', label: 'Sessions', icon: IconMessages },
  { id: 'files', label: 'Files', icon: IconFiles },
  { id: 'tasks', label: 'Tasks', icon: IconListCheck },
  { id: 'projects', label: 'Projects', icon: FolderClosed },
];

export const MAX_SESSION_ROWS = 50;
export const MAX_ALL_SESSION_ROWS = 8;
export const MAX_ALL_FILE_ROWS = 5;
export const MAX_ALL_SECTION_ROWS = 10;
export const MAX_FILE_ROWS = 30;
export const MAX_TASK_ROWS = 50;
export const MAX_PROJECT_ROWS = 50;
export const QUERY_DEBOUNCE_MS = 150;
export const MESSAGE_INDEX_POLL_MS = 200;
export const MESSAGE_INDEX_POLL_MAX_MS = 1000;
export const COMMAND_LIST_ID = 'command-palette-list';

export type PaletteValueKind = 'session' | 'file' | 'task' | 'project';

export function paletteValue(kind: PaletteValueKind, id: string): string {
  return `${kind}:${id}`;
}

export function parsePaletteValue(value: string): { kind: PaletteValueKind; id: string } | null {
  const separator = value.indexOf(':');
  if (separator <= 0) return null;
  const kind = value.slice(0, separator);
  const id = value.slice(separator + 1);
  if (kind !== 'session' && kind !== 'file' && kind !== 'task' && kind !== 'project') return null;
  if (id.length === 0) return null;
  return { kind, id };
}

export function splitFilePath(path: string): { name: string; directory: string } {
  const slash = path.lastIndexOf('/');
  return slash === -1
    ? { name: path, directory: '' }
    : { name: path.slice(slash + 1), directory: path.slice(0, slash) };
}

export function stepPaletteTab(tab: PaletteTab, step: number): PaletteTab {
  const index = PALETTE_TABS.findIndex((candidate) => candidate.id === tab);
  const next = PALETTE_TABS[(index + step + PALETTE_TABS.length) % PALETTE_TABS.length];
  return next?.id ?? tab;
}

export function placeholderFor(tab: PaletteTab): string {
  switch (tab) {
    case 'all':
      return 'Search messages, files, tasks and projects…';
    case 'sessions':
      return 'Search all messages…';
    case 'files':
      return 'Search files by name…';
    case 'tasks':
      return 'Search tasks…';
    case 'projects':
      return 'Search projects…';
  }
}
