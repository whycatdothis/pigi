import { useCallback, useEffect, useRef, useState } from 'react';
import {
  IconLoader2,
  IconMessageCircle,
  IconPlus,
  IconQuote,
  IconTerminal2,
  IconX,
} from '@tabler/icons-react';
import { FolderOpen, GitBranch } from 'lucide-react';
import type { ShortcutBinding } from '../../../../shared/ipcContract';
import {
  normalizeInsertIndex,
  type CreatablePanelTabType,
  type PanelSide,
  type PanelTab,
} from '../../lib/panelTabs';
import { usePanelTabsStore } from '../../state/panelTabsStore';
import { formatShortcutLabel } from '../../shortcuts/formatShortcutLabel';
import { cn } from '../../lib/utils';
import { COMPACT_KBD_CLASS_NAME, Kbd } from '../ui/kbd';
import { SpinningIcon } from '../ui/spinningIcon';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu';
import { terminalController } from '../terminal/terminalController';

const TAB_DRAG_MIME = 'application/x-pigi-panel-tab';

const HEADER_TAB_CLASS_NAME =
  'follows-text-size-capped h-full gap-1.5 px-3 text-ui font-normal text-muted-foreground hover:text-foreground/80 dark:hover:text-foreground/80 data-[state=active]:text-foreground';

const TAB_CLASS_NAME = cn(
  HEADER_TAB_CLASS_NAME,
  'group/tab relative flex shrink-0 cursor-pointer items-center border-r-[0.5px] border-r-foreground/27 select-none [-webkit-app-region:no-drag]',
);

const TAB_ITEMS: { type: CreatablePanelTabType; label: string }[] = [
  { type: 'terminal', label: 'Terminal' },
  { type: 'files', label: 'Files' },
  { type: 'git', label: 'Git' },
  { type: 'sideChat', label: 'Side chat' },
  { type: 'quote', label: 'Quotes' },
];

const TAB_TYPE_BY_NAME = new Map(TAB_ITEMS.map((item) => [item.type, item]));

function tabLabel(tab: PanelTab): string {
  if (tab.type === 'chat') return 'Chat';
  return TAB_TYPE_BY_NAME.get(tab.type)?.label ?? tab.type;
}

function tabIcon(tab: PanelTab): React.JSX.Element {
  switch (tab.type) {
    case 'terminal':
      return <IconTerminal2 size={16} className="shrink-0" />;
    case 'files':
      return <FolderOpen size={16} className="shrink-0" />;
    case 'git':
      return <GitBranch size={16} className="shrink-0" />;
    case 'sideChat':
      return <IconMessageCircle size={16} className="shrink-0" />;
    case 'quote':
      return <IconQuote size={16} className="shrink-0" />;
    default:
      return <IconMessageCircle size={16} className="shrink-0" />;
  }
}

function ChatActivity({ activity }: { activity: 'running' | 'unread' }): React.JSX.Element {
  return activity === 'running' ? (
    <SpinningIcon className="animate-[spin_1.8s_linear_infinite]">
      <IconLoader2 size={14} aria-label="Running" />
    </SpinningIcon>
  ) : (
    <span
      role="status"
      aria-label="Finished"
      className="size-2 shrink-0 rounded-full bg-[var(--system-accent)]"
    />
  );
}

export interface PanelTabChatOptions {
  title?: string;
  renameTitle?: string;
  activity?: 'running' | 'unread' | null;
  onRename?: (name: string) => void;
  shortcutBinding?: ShortcutBinding;
}

/** The tab strip for either side panel: drag between sides, close, and new. */
export default function PanelTabBar({
  side,
  quoteCount = 0,
  chat,
  onNewTab,
  className,
}: {
  side: PanelSide;
  quoteCount?: number;
  chat?: PanelTabChatOptions;
  onNewTab: (type: CreatablePanelTabType) => void;
  className?: string;
}): React.JSX.Element {
  const tabs = usePanelTabsStore((state) => state.tabsBySide[side]);
  const activeId = usePanelTabsStore((state) => state.activeTabBySide[side]);
  const activateTab = usePanelTabsStore((state) => state.activateTab);
  const closeTab = usePanelTabsStore((state) => state.closeTab);
  const moveTab = usePanelTabsStore((state) => state.moveTab);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const [isRenamingChat, setIsRenamingChat] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const chatTabRef = useRef<HTMLDivElement>(null);
  const tabListRef = useRef<HTMLDivElement>(null);
  const restoreChatFocusRef = useRef(false);
  const chatName = (chat?.renameTitle?.trim() || chat?.title?.trim()) ?? '';

  const handleStartRename = useCallback(() => {
    if (!chat?.onRename || !chatName) return;
    setRenameValue(chatName);
    setIsRenamingChat(true);
  }, [chat, chatName]);

  const handleFinishRename = useCallback(() => {
    const trimmed = renameValue.trim();
    if (trimmed && trimmed !== chatName) chat?.onRename?.(trimmed);
    setIsRenamingChat(false);
  }, [chat, chatName, renameValue]);

  const handleRenameKeyDown = useCallback(
    (event: React.KeyboardEvent) => {
      if (event.nativeEvent.isComposing || event.key === 'Process') return;
      if (event.key === 'Enter') {
        event.preventDefault();
        restoreChatFocusRef.current = true;
        handleFinishRename();
      } else if (event.key === 'Escape') {
        event.preventDefault();
        restoreChatFocusRef.current = true;
        setIsRenamingChat(false);
      }
    },
    [handleFinishRename],
  );

  useEffect(() => {
    if (isRenamingChat || !restoreChatFocusRef.current) return;
    restoreChatFocusRef.current = false;
    chatTabRef.current?.focus();
  }, [isRenamingChat]);

  useEffect(() => {
    const clearDrop = (): void => setDropIndex(null);
    window.addEventListener('dragend', clearDrop);
    return () => window.removeEventListener('dragend', clearDrop);
  }, []);

  useEffect(() => {
    if (!activeId) return;
    const activeTab = tabListRef.current?.querySelector<HTMLElement>(
      `[data-tab-id="${CSS.escape(activeId)}"]`,
    );
    activeTab?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [activeId, tabs.length]);

  const close = (tab: PanelTab): void => {
    if (tab.type === 'terminal') terminalController.disposeSurface(tab.id);
    closeTab(tab.id);
  };

  const handleDragOverTab = (event: React.DragEvent<HTMLDivElement>, index: number): void => {
    if (!event.dataTransfer.types.includes(TAB_DRAG_MIME)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    const rect = event.currentTarget.getBoundingClientRect();
    const half = rect.left + rect.width / 2;
    const raw = event.clientX > half ? index + 1 : index;
    const nextIndex = normalizeInsertIndex(side, raw, tabs.length);
    setDropIndex((current) => (current === nextIndex ? current : nextIndex));
  };

  return (
    <div
      className={cn(
        'flex h-full min-w-0 items-stretch gap-1 [-webkit-app-region:no-drag]',
        className,
      )}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropIndex(null);
      }}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes(TAB_DRAG_MIME)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        if (event.target === event.currentTarget) {
          const nextIndex = normalizeInsertIndex(side, tabs.length, tabs.length);
          setDropIndex((current) => (current === nextIndex ? current : nextIndex));
        }
      }}
      onDrop={(event) => {
        const id = event.dataTransfer.getData(TAB_DRAG_MIME);
        if (!id) return;
        event.preventDefault();
        moveTab(id, side, dropIndex ?? normalizeInsertIndex(side, tabs.length, tabs.length));
        setDropIndex(null);
      }}
    >
      <div
        ref={tabListRef}
        role="tablist"
        aria-orientation="horizontal"
        className="no-scrollbar flex h-full min-w-0 flex-1 items-stretch overflow-x-auto overflow-y-hidden"
      >
        {tabs.map((tab, index) => {
          const isActive = tab.id === activeId;
          const isChat = tab.type === 'chat';
          const label = isChat ? chat?.title?.trim() || 'Chat' : tabLabel(tab);
          const chatStatus =
            isChat && !isActive && chat?.activity ? (
              <ChatActivity activity={chat.activity} />
            ) : null;
          if (isChat && isRenamingChat) {
            return (
              <div
                key={tab.id}
                ref={chatTabRef}
                role="tab"
                aria-selected={isActive}
                data-state={isActive ? 'active' : 'inactive'}
                tabIndex={0}
                className={cn(TAB_CLASS_NAME, 'max-w-64 min-w-32')}
              >
                <input
                  type="text"
                  value={renameValue}
                  onChange={(event) => setRenameValue(event.target.value)}
                  onBlur={handleFinishRename}
                  onKeyDown={handleRenameKeyDown}
                  aria-label="Rename chat"
                  autoFocus
                  className="min-w-0 flex-1 bg-transparent outline-none caret-foreground"
                />
              </div>
            );
          }
          return (
            <div
              key={tab.id}
              ref={isChat ? chatTabRef : undefined}
              role="tab"
              aria-selected={isActive}
              aria-label={
                isChat && chat?.shortcutBinding
                  ? `${label} tab (${formatShortcutLabel(chat.shortcutBinding)})`
                  : `${label} tab`
              }
              data-state={isActive ? 'active' : 'inactive'}
              data-tab-id={tab.id}
              tabIndex={isActive ? 0 : -1}
              title={isChat ? label : undefined}
              draggable={!isChat}
              onDragStart={(event) => {
                if (isChat) return;
                event.dataTransfer.setData(TAB_DRAG_MIME, tab.id);
                event.dataTransfer.effectAllowed = 'move';
              }}
              onDragEnd={() => setDropIndex(null)}
              onDragOver={(event) => handleDragOverTab(event, index)}
              onClick={() => activateTab(tab.id)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  activateTab(tab.id);
                }
              }}
              onDoubleClick={isChat && chat?.onRename && chatName ? handleStartRename : undefined}
              className={cn(
                TAB_CLASS_NAME,
                isChat ? 'max-w-64 min-w-32' : 'max-w-48',
                dropIndex === index && 'border-l-2 border-l-[var(--system-accent)]',
              )}
            >
              {isChat ? (
                <>
                  <IconMessageCircle size={16} className="hidden shrink-0 @max-[320px]:inline" />
                  <span className="min-w-0 truncate">{label}</span>
                  {(chat?.shortcutBinding || chatStatus) && (
                    <span className="grid shrink-0 place-items-center">
                      {chat?.shortcutBinding && (
                        <Kbd
                          className={cn(
                            COMPACT_KBD_CLASS_NAME,
                            '[grid-area:1/1] opacity-0 transition-opacity group-hover/tab:opacity-100 group-focus-visible/tab:opacity-100 @max-[600px]:hidden',
                          )}
                        >
                          {formatShortcutLabel(chat.shortcutBinding)}
                        </Kbd>
                      )}
                      {chatStatus && (
                        <span
                          className={cn(
                            'flex [grid-area:1/1] transition-opacity',
                            chat?.shortcutBinding &&
                              'group-hover/tab:opacity-0 group-focus-visible/tab:opacity-0 @max-[600px]:group-hover/tab:opacity-100 @max-[600px]:group-focus-visible/tab:opacity-100',
                          )}
                        >
                          {chatStatus}
                        </span>
                      )}
                    </span>
                  )}
                </>
              ) : (
                <>
                  {tabIcon(tab)}
                  <span className="min-w-0 truncate">{label}</span>
                  {tab.type === 'quote' && quoteCount > 0 && (
                    <span className="shrink-0 rounded-full bg-foreground/10 px-1.5 text-3xs leading-4 tabular-nums">
                      {quoteCount}
                    </span>
                  )}
                  <button
                    type="button"
                    aria-label={`Close ${label} tab`}
                    title="Close tab"
                    onClick={(event) => {
                      event.stopPropagation();
                      close(tab);
                    }}
                    className="-mr-1 flex size-4 shrink-0 items-center justify-center rounded-full text-muted-foreground opacity-0 transition-opacity group-hover/tab:opacity-100 group-data-[state=active]/tab:opacity-100 hover:bg-foreground/10 hover:text-foreground"
                  >
                    <IconX size={10} />
                  </button>
                </>
              )}
            </div>
          );
        })}
        {dropIndex === tabs.length && (
          <span className="w-0.5 shrink-0 bg-[var(--system-accent)]" aria-hidden />
        )}
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label="New tab"
            title="New tab"
            className="flex size-7 shrink-0 items-center justify-center self-center rounded-control text-muted-foreground transition-colors hover:bg-muted hover:text-foreground [-webkit-app-region:no-drag]"
          >
            <IconPlus size={16} />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          sideOffset={6}
          className="menu-content w-44 bg-popover/50 backdrop-blur-md"
        >
          {TAB_ITEMS.map(({ type, label }) => (
            <DropdownMenuItem key={type} onSelect={() => onNewTab(type)}>
              {tabIcon({ id: type, type })}
              {label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
