import { IconSearch } from '@tabler/icons-react';
import { ProjectPicker } from '../projectPicker';
import { Button } from '../ui/button';
import { usePanelWorkspace } from '../tabs/PanelWorkspaceContext';
import FileTreeSidebar from './FileTreeSidebar';
import FilesTab from './FilesTab';
import { FileHistoryButtons } from './fileHistoryButtons';

/** A Files tab: its own tree sidebar on the right when wide, a top action bar when narrow. */
export default function FilesPanel(): React.JSX.Element {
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
    <div className="@container flex h-full min-h-0 flex-1 flex-col">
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
        <div className="flex w-64 shrink-0 flex-col border-l-[0.5px] border-foreground/27 @max-[520px]:hidden">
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
        </div>
      </div>
    </div>
  );
}
