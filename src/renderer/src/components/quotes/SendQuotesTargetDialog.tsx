import { memo } from 'react';
import type { PiSessionInfo } from '../../../../shared/ipcContract';
import { useAppStore } from '../../state/appStore';
import { cn } from '../../lib/utils';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';

const TARGET_ROW_CLASS_NAME =
  'flex w-full flex-col gap-1 rounded-surface-sm px-2.5 py-2 text-left transition-colors hover:bg-muted';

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
    <button type="button" className={TARGET_ROW_CLASS_NAME} onClick={onSelect}>
      <span
        className={cn(
          'rounded-chip px-1.5 py-0.5 text-3xs leading-4',
          emphasized
            ? 'bg-[var(--system-accent)]/15 text-[var(--system-accent)]'
            : 'bg-foreground/10 text-muted-foreground',
        )}
      >
        {label}
      </span>
      <span className="min-w-0 truncate text-ui text-foreground">{title}</span>
    </button>
  );
}

/**
 * Asks which session gets a round of quotes when the session they were
 * collected on has side chats of its own.
 */
export const SendQuotesTargetDialog = memo(function SendQuotesTargetDialog({
  open,
  onOpenChange,
  mainSessionPath,
  sideChats,
  onSelect,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mainSessionPath: string;
  sideChats: PiSessionInfo[];
  onSelect: (sessionPath: string) => void;
}): React.JSX.Element {
  const mainTitle = useAppStore(
    (state) => state.sessions.get(mainSessionPath)?.title ?? 'Current chat',
  );
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-110">
        <DialogHeader>
          <DialogTitle>Send quotes to</DialogTitle>
          <DialogDescription>
            This chat has side chats. Choose the session the quotes are sent to.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-1">
          <TargetRow
            label="Main session"
            title={mainTitle}
            emphasized
            onSelect={() => onSelect(mainSessionPath)}
          />
          {sideChats.map((chat) => (
            <TargetRow
              key={chat.path}
              label={`Side chat ${chat.sideChat?.index ?? ''}`.trim()}
              title={chat.name ?? chat.firstMessage ?? 'Side chat'}
              emphasized={false}
              onSelect={() => onSelect(chat.path)}
            />
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
});
