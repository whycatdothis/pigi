import { useState } from 'react';
import { IconChevronDown } from '@tabler/icons-react';
import type { ProjectDirectory } from '../../../../shared/ipcContract';
import type { GitWorkspace } from '../../hooks/useGitWorkspace';
import { ProjectPicker } from '../projectPicker';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import GitBranchPicker from './GitBranchPicker';
import { GitDiffControls, GitViewToggle } from './GitControls';
import { CommitsView, FileList, StatusView } from './GitSidebar';

function filePickerLabel(
  workspace: GitWorkspace,
  summary: NonNullable<GitWorkspace['summary']>,
): string {
  const { selection, view } = workspace;
  if (view === 'status') return selection?.path ?? 'Changes';
  if (view === 'diff') {
    const path = selection?.list === 'files' ? selection.path : summary.files[0]?.path;
    return path ?? 'Files';
  }
  if (selection?.list === 'commit') return selection.path;
  return 'Commits';
}

export default function GitNarrowBar({
  projectPath,
  projectName,
  projects,
  taskProject,
  onSelectProject,
  workspace,
  onGitBranchChanged,
}: {
  projectPath: string;
  projectName: string;
  projects: ProjectDirectory[];
  taskProject: ProjectDirectory | null;
  onSelectProject: (path: string) => void;
  workspace: GitWorkspace;
  onGitBranchChanged: () => void;
}): React.JSX.Element {
  const [pickerOpen, setPickerOpen] = useState(false);
  const { summary, status, view, selection } = workspace;
  const disabled = status === 'loading' && !summary;
  const label = summary ? filePickerLabel(workspace, summary) : 'Loading…';
  const pickerWorkspace: GitWorkspace = {
    ...workspace,
    select: (next) => {
      workspace.select(next);
      setPickerOpen(false);
    },
  };

  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1.5 border-b-[0.5px] border-foreground/27 px-2 py-1.5">
      <div className="flex min-w-28 shrink-0 items-center">
        <ProjectPicker
          variant="sidebarTitle"
          projectName={projectName}
          selectedProjectPath={projectPath}
          recentProjects={projects}
          taskProject={taskProject}
          onSelectProject={onSelectProject}
        />
      </div>
      {summary ? (
        <div className="flex shrink-0 items-center">
          <GitBranchPicker
            projectPath={projectPath}
            label={summary.branch ?? (summary.detached ? 'Detached HEAD' : 'No branch')}
            variant="sidebar"
            onSwitched={() => {
              workspace.refresh();
              onGitBranchChanged();
            }}
          />
        </div>
      ) : null}
      <div className="w-48 shrink-0">
        <GitViewToggle view={view} onChange={workspace.setView} />
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <GitDiffControls
          projectPath={projectPath}
          summary={summary}
          workspace={workspace}
          disabled={disabled}
        />
      </div>
      {summary && (
        <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label="Choose file or commit"
              className="flex h-7 max-w-48 shrink-0 items-center gap-1 rounded-control px-2 text-ui text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <span className="truncate">{label}</span>
              <IconChevronDown className="size-3.5 shrink-0" />
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-80 gap-0 bg-popover/50 p-2">
            <div className="max-h-80 overflow-y-auto no-scrollbar">
              {view === 'status' && <StatusView summary={summary} workspace={pickerWorkspace} />}
              {view === 'diff' &&
                (summary.files.length === 0 ? (
                  <p className="px-2 py-2 text-caption text-muted-foreground">
                    No changes against {summary.baseLabel}.
                  </p>
                ) : (
                  <ul>
                    <FileList
                      files={summary.files}
                      fileList={workspace.fileList}
                      selectedPath={selection?.list === 'files' ? selection.path : null}
                      onSelectFile={(path) => {
                        workspace.select({ list: 'files', path });
                        setPickerOpen(false);
                      }}
                    />
                  </ul>
                ))}
              {view === 'commits' && <CommitsView summary={summary} workspace={pickerWorkspace} />}
            </div>
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}
