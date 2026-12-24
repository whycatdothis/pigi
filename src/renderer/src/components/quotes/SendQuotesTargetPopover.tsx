import { memo, type ReactNode } from 'react';
import type { PiSessionInfo } from '../../../../shared/ipcContract';
import { useAppStore } from '../../state/appStore';
import { cn } from '../../lib/utils';
import { Popover, PopoverAnchor, PopoverContent } from '../ui/popover';

const TARGET_ROW_CLASS_NAME =
  'flex w-full items-center gap-1.5 rounded-surface-sm px-1.5 py-1.5 text-left transition-colors hover:bg-muted';

function TargetRow({
  label,
  title,
  emphasized,
  onSelect,
}: {
  label: string;
  title: string;
  emphasized: boolean;
  onSelect: () => void;
}): React.JSX.Element {
  return (
    <button
      type="button"
      title={title}
      aria-label={`${label} ${title}`}
      className={TARGET_ROW_CLASS_NAME}
      onClick={onSelect}
    >
      <span
        className={cn(
          'shrink-0 rounded-chip px-1 py-px text-3xs leading-4',
          emphasized
            ? 'bg-[var(--system-accent)]/15 text-[var(--system-accent)]'
            : 'bg-foreground/10 text-muted-foreground',
        )}
      >
        {label}
      </span>
      <span className="min-w-0 flex-1 truncate text-ui text-foreground">{title}</span>
    </button>
  );
}

/**
 * Asks which session gets a round of quotes when the session they were
 * collected on has side chats of its own. Hangs above the Send button.
 */
export const SendQuotesTargetPopover = memo(function SendQuotesTargetPopover({
  open,
  onOpenChange,
  mainSessionPath,
  sideChats,
  onSelect,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mainSessionPath: string;
  sideChats: PiSessionInfo[];
  onSelect: (sessionPath: string) => void;
  children: ReactNode;
}): React.JSX.Element {
  const mainTitle = useAppStore(
    (state) => state.sessions.get(mainSessionPath)?.title ?? 'Current chat',
  );
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverAnchor asChild>{children}</PopoverAnchor>
      <PopoverContent side="top" align="center" sideOffset={6} className="w-56 gap-0.5 p-1">
        <p className="px-1.5 pb-1 pt-0.5 text-caption text-muted-foreground">Send quotes to</p>
        <TargetRow
          label="Main"
          title={mainTitle}
          emphasized
          onSelect={() => onSelect(mainSessionPath)}
        />
        {sideChats.map((chat) => (
          <TargetRow
            key={chat.path}
            label={`Side ${chat.sideChat?.index ?? ''}`.trim()}
            title={chat.name ?? chat.firstMessage ?? 'Side chat'}
            emphasized={false}
            onSelect={() => onSelect(chat.path)}
          />
        ))}
      </PopoverContent>
    </Popover>
  );
});
