import { createContext, useContext } from 'react';
import type { ProjectDirectory, ShortcutBinding } from '../../../../shared/ipcContract';
import type { LineRange } from '../../lib/filePathCandidates';
import type { CreatablePanelTabType, PanelSide } from '../../lib/panelTabs';
import type { FileLineTarget } from '../files/FileViewer';

export interface RevealedDirectory {
  projectPath: string;
  path: string;
}

export interface PanelWorkspaceValue {
  sessionPath: string | null;
  activeCwd: string;
  sessionProjectPath: string | null;
  workspaceProject: ProjectDirectory | null;
  projects: ProjectDirectory[];
  taskProject: ProjectDirectory | null;
  selectedFilePath: string | null;
  fileRevision: number;
  fileLineTarget: FileLineTarget | null;
  revealedDirectory: RevealedDirectory | null;
  shortcutBindings: Map<string, ShortcutBinding> | null;
  onOpenProject: () => void;
  onSelectProject: (path: string) => void;
  onOpenFile: (path: string, lines?: LineRange | null) => void;
  onStepFileHistory: (step: -1 | 1) => void;
  onActiveFileChanged: () => void;
  onFindFile: () => void;
  onOpenSettings: () => void;
  onGitBranchChanged: () => Promise<void>;
  /** The target defaults to the session the quotes were collected on. */
  onSendQuotes: (message: string, targetSessionPath?: string) => Promise<void>;
  createTab: (side: PanelSide, type: CreatablePanelTabType) => void;
}

const defaultValue: PanelWorkspaceValue = {
  sessionPath: null,
  activeCwd: '',
  sessionProjectPath: null,
  workspaceProject: null,
  projects: [],
  taskProject: null,
  selectedFilePath: null,
  fileRevision: 0,
  fileLineTarget: null,
  revealedDirectory: null,
  shortcutBindings: null,
  onOpenProject: () => {},
  onSelectProject: () => {},
  onOpenFile: () => {},
  onStepFileHistory: () => {},
  onActiveFileChanged: () => {},
  onFindFile: () => {},
  onOpenSettings: () => {},
  onGitBranchChanged: () => Promise.resolve(),
  onSendQuotes: () => Promise.resolve(),
  createTab: () => {},
};

export const PanelWorkspaceContext = createContext<PanelWorkspaceValue>(defaultValue);

export function usePanelWorkspace(): PanelWorkspaceValue {
  return useContext(PanelWorkspaceContext);
}
