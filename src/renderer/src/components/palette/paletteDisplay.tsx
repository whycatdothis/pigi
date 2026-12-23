import { IconLoader2 } from '@tabler/icons-react';
import { findTextMatchRange } from '../../../../shared/sessionSearchText';
import type { PaletteSession } from './paletteSessions';
import { SpinningIcon } from '../ui/spinningIcon';

export function FuzzyText({
  result,
  fallback,
}: {
  result: Fuzzysort.Result | null;
  fallback: string;
}): React.JSX.Element {
  if (!result) return <>{fallback}</>;
  const highlighted = result.highlight((match, index) => (
    <span
      key={index}
      className="rounded-inline bg-accent-subtle px-0.5 font-medium text-[var(--system-accent)]"
    >
      {match}
    </span>
  ));
  if (Array.isArray(highlighted) && highlighted.length === 0) return <>{fallback}</>;
  return <>{highlighted}</>;
}

export function SnippetText({
  snippet,
  query,
}: {
  snippet: string;
  query: string;
}): React.JSX.Element {
  const trimmed = query.trim().replace(/\s+/g, ' ').toLowerCase();
  const range = findTextMatchRange(snippet, snippet.toLowerCase(), trimmed);
  if (!range) return <>{snippet}</>;
  return (
    <>
      {snippet.slice(0, range.start)}
      <span className="rounded-inline bg-accent-subtle px-0.5 font-medium text-[var(--system-accent)]">
        {snippet.slice(range.start, range.end)}
      </span>
      {snippet.slice(range.end)}
    </>
  );
}

export function SessionStatusMark({
  status,
}: {
  status: PaletteSession['status'];
}): React.JSX.Element | null {
  if (status === 'streaming' || status === 'tool_running') {
    return (
      <span className="flex shrink-0 items-center gap-1 text-caption text-[var(--system-accent)]">
        <SpinningIcon className="animate-[spin_1.8s_linear_infinite]">
          <IconLoader2 className="size-3.5" />
        </SpinningIcon>
        {status === 'tool_running' ? 'Tool' : 'Running'}
      </span>
    );
  }
  if (status === 'error') {
    return <span className="shrink-0 text-caption text-danger-fg">Error</span>;
  }
  return null;
}
