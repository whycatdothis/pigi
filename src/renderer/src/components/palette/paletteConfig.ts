import { IconFiles, IconFolder, IconListCheck, IconMessages } from '@tabler/icons-react';

export type PaletteTab = 'sessions' | 'files' | 'tasks' | 'projects';

export const PALETTE_TABS: Array<{
  id: PaletteTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'sessions', label: 'Sessions', icon: IconMessages },
  { id: 'files', label: 'Files', icon: IconFiles },
  { id: 'tasks', label: 'Tasks', icon: IconListCheck },
  { id: 'projects', label: 'Projects', icon: IconFolder },
];

export const MAX_SESSION_ROWS = 50;
export const MAX_FILE_ROWS = 30;
export const MAX_TASK_ROWS = 50;
export const MAX_PROJECT_ROWS = 50;
export const FILE_SEARCH_DEBOUNCE_MS = 70;
export const MESSAGE_SEARCH_DEBOUNCE_MS = 120;
export const MESSAGE_SEARCH_SHORT_DEBOUNCE_MS = 250;
export const MESSAGE_INDEX_POLL_MS = 200;
export const MESSAGE_INDEX_POLL_MAX_MS = 1000;
export const COMMAND_LIST_ID = 'command-palette-list';

export function splitFilePath(path: string): { name: string; directory: string } {
  const slash = path.lastIndexOf('/');
  return slash === -1
    ? { name: path, directory: '' }
    : { name: path.slice(slash + 1), directory: path.slice(0, slash) };
}

export function placeholderFor(tab: PaletteTab): string {
  switch (tab) {
    case 'sessions':
      return 'Search sessions and all messages…';
    case 'files':
      return 'Search files by name…';
    case 'tasks':
      return 'Search tasks…';
    case 'projects':
      return 'Search projects…';
  }
}
