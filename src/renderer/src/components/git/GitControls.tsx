import type { GitDiffSummary } from '../../../../shared/ipcContract';
import type { GitWorkspace } from '../../hooks/useGitWorkspace';
import { cn } from '../../lib/utils';
import GitBasePicker from './GitBasePicker';
import GitDiffModeMenu from './GitDiffModeMenu';

export const GIT_VIEW_LABELS = [
  { value: 'status', label: 'Git status' },
  { value: 'diff', label: 'Diff' },
  { value: 'commits', label: 'Commits' },
] as const;

export function GitViewToggle({
  view,
  onChange,
}: {
  view: GitWorkspace['view'];
  onChange: GitWorkspace['setView'];
}): React.JSX.Element {
  return (
    <div className="flex items-center gap-0.5 rounded-control bg-foreground/7 p-0.5">
      {GIT_VIEW_LABELS.map((item) => (
        <button
          key={item.value}
          type="button"
          aria-pressed={view === item.value}
          onClick={() => onChange(item.value)}
          className={cn(
            'h-6 flex-1 rounded-control-sm px-1 text-ui leading-none whitespace-nowrap transition-colors',
            view === item.value
              ? 'bg-background text-foreground shadow-xs'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

export function GitDiffControls({
  projectPath,
  summary,
  workspace,
  disabled,
}: {
  projectPath: string;
  summary: GitDiffSummary | null;
  workspace: GitWorkspace;
  disabled: boolean;
}): React.JSX.Element {
  return (
    <>
      {workspace.view === 'diff' && (
        <GitDiffModeMenu
          mode={workspace.mode}
          defaultBase={summary?.defaultBase ?? null}
          baseLabel={summary?.baseLabel ?? null}
          disabled={disabled}
          onSelect={workspace.selectMode}
        />
      )}
      {workspace.mode === 'branch' && workspace.view !== 'commits' && (
        <div className="flex items-center gap-2">
          <span className="shrink-0 text-caption whitespace-nowrap text-muted-foreground">
            Compare vs
          </span>
          <GitBasePicker
            projectPath={projectPath}
            summary={summary}
            base={workspace.base}
            disabled={disabled}
            onSelect={workspace.selectBase}
          />
        </div>
      )}
    </>
  );
}
