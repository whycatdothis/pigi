import type { ShortcutBinding } from './ipcContract';

export interface ShortcutEntry {
  id: string;
  label: string;
  defaultBinding: ShortcutBinding;
}

/**
 * Canonical shortcut defaults — single source of truth shared by main process
 * store and renderer registry. Add new shortcuts here.
 */
export const SHORTCUT_DEFAULTS: ShortcutEntry[] = [
  {
    id: 'sidebar.newChat',
    label: 'New chat',
    defaultBinding: { key: 'n', meta: true },
  },
  {
    id: 'sidebar.newOneOffChat',
    label: 'New one-off chat',
    defaultBinding: { key: 'n', meta: true, shift: true },
  },
  {
    id: 'sidebar.newTask',
    label: 'New task',
    defaultBinding: { key: 't', meta: true },
  },
  {
    id: 'sidebar.openProject',
    label: 'Open project',
    defaultBinding: { key: 'o', meta: true },
  },
  {
    id: 'sidebar.toggle',
    label: 'Toggle sidebar',
    defaultBinding: { key: 'b', meta: true },
  },
  {
    id: 'navigation.openPalette',
    label: 'Command palette',
    defaultBinding: { key: 'k', meta: true },
  },
  {
    id: 'navigation.openSwitcher',
    label: 'Session switcher',
    defaultBinding: { key: 'r', ctrl: true },
  },
  {
    id: 'navigation.closeOrSelectSwitcher',
    label: 'Quick session switch (Ctrl+Tab)',
    defaultBinding: { key: 'Tab', ctrl: true },
  },
  {
    id: 'navigation.prev',
    label: 'Previous session (previous file in Files)',
    defaultBinding: { key: '[', meta: true },
  },
  {
    id: 'navigation.next',
    label: 'Next session (next file in Files)',
    defaultBinding: { key: ']', meta: true },
  },
  {
    id: 'navigation.previousProjectThread',
    label: 'Previous project thread',
    defaultBinding: { key: '[', meta: true, shift: true },
  },
  {
    id: 'navigation.nextProjectThread',
    label: 'Next project thread',
    defaultBinding: { key: ']', meta: true, shift: true },
  },
  {
    id: 'workspace.chat',
    label: 'Chat tab',
    defaultBinding: { key: '1', meta: true },
  },
  {
    id: 'workspace.files',
    label: 'Files tab',
    defaultBinding: { key: '2', meta: true },
  },
  {
    id: 'workspace.git',
    label: 'Git tab',
    defaultBinding: { key: '3', meta: true },
  },
  {
    id: 'files.search',
    label: 'Find file',
    defaultBinding: { key: 'p', meta: true },
  },
  {
    id: 'quotes.send',
    label: 'Send quotes',
    defaultBinding: { key: 'Enter', meta: true },
  },
  {
    id: 'terminal.toggle',
    label: 'Toggle terminal',
    defaultBinding: { key: 'j', meta: true },
  },
  {
    id: 'settings.open',
    label: 'Open settings',
    defaultBinding: { key: ',', meta: true },
  },
];
