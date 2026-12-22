import { useRef } from 'react';
import { IconSearch } from '@tabler/icons-react';
import { ProjectPicker } from '../projectPicker';
import { Button } from '../ui/button';
import { usePanelWorkspace } from '../tabs/PanelWorkspaceContext';
import FileTreeSidebar from './FileTreeSidebar';
import ResizablePanelSidebar from '../tabs/ResizablePanelSidebar';
import { TAB_SIDEBAR_FILES_DEFAULT_WIDTH } from '../../lib/layoutConstants';
import FilesTab from './FilesTab';
import { FileHistoryButtons } from './fileHistoryButtons';

/** A Files tab: its own tree sidebar on the right when wide, a top action bar when narrow. */
export default function FilesPanel(): React.JSX.Element {
  const panelRef = useRef<HTMLDivElement>(null);
  const workspace = usePanelWorkspace();
  const project = workspace.workspaceProject;
  const projectPath = project?.path ?? null;
  const findFileShortcut = workspace.shortcutBindings?.get('files.search');

  if (!project || !projectPath) {
    return (
      <FilesTab
        projectPath={null}
        sessionProjectPath={workspace.sessionProjectPath}
        filePath={null}
        fileRevision={workspace.fileRevision}
        lineTarget={null}
        sessionPath={workspace.sessionPath}
        findFileShortcut={findFileShortcut}
        onFindFile={workspace.onFindFile}
        onOpenFile={workspace.onOpenFile}
        onStepFileHistory={workspace.onStepFileHistory}
        onOpenProject={workspace.onOpenProject}
      />
    );
  }

  const lineTarget =
    workspace.fileLineTarget?.projectPath === projectPath &&
    workspace.fileLineTarget.filePath === workspace.selectedFilePath
      ? workspace.fileLineTarget
      : null;
  const revealedDirectory =
    workspace.revealedDirectory?.projectPath === projectPath ? workspace.revealedDirectory : null;

  return (
    <div ref={panelRef} className="@container flex h-full min-h-0 flex-1 flex-col">
      <div className="hidden h-10 shrink-0 items-center gap-1 overflow-x-auto border-b-[0.5px] border-foreground/27 px-2 no-scrollbar @max-[520px]:flex">
        <div className="flex min-w-28 flex-1 items-center">
          <ProjectPicker
            variant="sidebarTitle"
            projectName={project.name}
            selectedProjectPath={projectPath}
            recentProjects={workspace.projects}
            taskProject={workspace.taskProject}
            onSelectProject={workspace.onSelectProject}
          />
        </div>
        <FileHistoryButtons
          projectPath={projectPath}
          shortcutBindings={workspace.shortcutBindings}
          onStep={workspace.onStepFileHistory}
        />
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Find file"
          title="Find file"
          onClick={workspace.onFindFile}
          className="shrink-0 text-muted-foreground"
        >
          <IconSearch />
        </Button>
      </div>
      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          <FilesTab
            projectPath={projectPath}
            sessionProjectPath={workspace.sessionProjectPath}
            filePath={workspace.selectedFilePath}
            fileRevision={workspace.fileRevision}
            lineTarget={lineTarget}
            sessionPath={workspace.sessionPath}
            findFileShortcut={findFileShortcut}
            onFindFile={workspace.onFindFile}
            onOpenFile={workspace.onOpenFile}
            onStepFileHistory={workspace.onStepFileHistory}
            onOpenProject={workspace.onOpenProject}
          />
        </div>
        <ResizablePanelSidebar
          panelRef={panelRef}
          defaultWidth={TAB_SIDEBAR_FILES_DEFAULT_WIDTH}
          ariaLabel="Resize Files sidebar"
        >
          <FileTreeSidebar
            embedded
            key={projectPath}
            projectPath={projectPath}
            projectName={project.name}
            projects={workspace.projects}
            taskProject={workspace.taskProject}
            selectedFilePath={workspace.selectedFilePath}
            revealedDirectory={revealedDirectory}
            onSelectProject={workspace.onSelectProject}
            onOpenFile={workspace.onOpenFile}
            onOpenSettings={workspace.onOpenSettings}
            onActiveFileChanged={workspace.onActiveFileChanged}
            onStepFileHistory={workspace.onStepFileHistory}
            shortcutBindings={workspace.shortcutBindings}
          />
        </ResizablePanelSidebar>
      </div>
    </div>
  );
}
