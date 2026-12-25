import { IconLoader2 } from '@tabler/icons-react';
import { findTextMatchRange } from '../../../../shared/sessionSearchText';
import { formatRelativeTime } from '../../lib/utils';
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
  const snippetLower = snippet.toLowerCase();
  const candidates = [query.trim().replace(/\s+/g, ' ').toLowerCase(), query.trim().toLowerCase()];
  let range: ReturnType<typeof findTextMatchRange> = null;
  for (const candidate of candidates) {
    range = findTextMatchRange(snippet, snippetLower, candidate);
    if (range) break;
  }
  if (!range) return <span className="min-w-0 truncate">{snippet}</span>;
  const before = snippet.slice(0, range.start);
  const after = snippet.slice(range.end);
  return (
    <span className="flex min-w-0 flex-1 items-baseline">
      {before && (
        // Clipped from the left so the characters next to the match survive.
        <span className="flex min-w-0 justify-end overflow-hidden whitespace-nowrap">
          <span>{before}</span>
        </span>
      )}
      <span className="shrink-0 whitespace-nowrap rounded-inline bg-accent-subtle px-0.5 font-medium text-[var(--system-accent)]">
        {snippet.slice(range.start, range.end)}
      </span>
      {after && <span className="min-w-0 truncate whitespace-nowrap">{after}</span>}
    </span>
  );
}

export function SessionStatusMark({
  session,
  relativeTimeBase,
}: {
  session: PaletteSession;
  relativeTimeBase: number;
}): React.JSX.Element {
  if (session.status === 'streaming' || session.status === 'tool_running') {
    return (
      <SpinningIcon className="animate-[spin_1.8s_linear_infinite]">
        <IconLoader2 className="size-3.5 text-[var(--system-accent)]" aria-label="Running" />
      </SpinningIcon>
    );
  }
  if (session.status === 'error') {
    return (
      <span
        role="status"
        aria-label="Error"
        className="size-2 shrink-0 rounded-full bg-danger-fg"
      />
    );
  }
  if (session.unread) {
    return (
      <span
        role="status"
        aria-label="Unread"
        className="size-2 shrink-0 rounded-full bg-[var(--system-accent)]"
      />
    );
  }
  return (
    <span className="text-caption text-muted-foreground tabular-nums">
      {formatRelativeTime(session.modified, relativeTimeBase)}
    </span>
  );
}
