import { useGitWorkspace } from '../../hooks/useGitWorkspace';
import { usePanelWorkspace } from '../tabs/PanelWorkspaceContext';
import GitSidebar from './GitSidebar';
import GitTab from './GitTab';
import GitNarrowBar from './GitNarrowBar';

/** A Git tab: its own file-list sidebar on the right when wide, a top action bar when narrow. */
export default function GitPanel({ active = true }: { active?: boolean }): React.JSX.Element {
  const workspace = usePanelWorkspace();
  const project = workspace.workspaceProject;
  const projectPath = project?.path ?? null;
  const gitWorkspace = useGitWorkspace({
    cwd: projectPath,
    enabled: Boolean(projectPath) && active,
  });

  if (!project || !projectPath) {
    return (
      <GitTab
        projectPath={null}
        sessionProjectPath={workspace.sessionProjectPath}
        sessionPath={workspace.sessionPath}
        workspace={gitWorkspace}
        onOpenProject={workspace.onOpenProject}
      />
    );
  }

  const handleGitBranchChanged = (): void => {
    void workspace.onGitBranchChanged();
  };

  return (
    <div className="@container flex h-full min-h-0 flex-1 flex-col">
      <div className="hidden shrink-0 @max-[520px]:block">
        <GitNarrowBar
          projectPath={projectPath}
          projectName={project.name}
          projects={workspace.projects}
          taskProject={workspace.taskProject}
          onSelectProject={workspace.onSelectProject}
          workspace={gitWorkspace}
          onGitBranchChanged={handleGitBranchChanged}
        />
      </div>
      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          <GitTab
            projectPath={projectPath}
            sessionProjectPath={workspace.sessionProjectPath}
            sessionPath={workspace.sessionPath}
            workspace={gitWorkspace}
            onOpenProject={workspace.onOpenProject}
          />
        </div>
        <div className="flex w-72 shrink-0 flex-col border-l-[0.5px] border-foreground/27 @max-[520px]:hidden">
          <GitSidebar
            embedded
            projectPath={projectPath}
            projectName={project.name}
            projects={workspace.projects}
            taskProject={workspace.taskProject}
            onSelectProject={workspace.onSelectProject}
            workspace={gitWorkspace}
            onGitBranchChanged={handleGitBranchChanged}
            shortcutBindings={workspace.shortcutBindings}
          />
        </div>
      </div>
    </div>
  );
}
