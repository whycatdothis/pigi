import { useCallback, useRef } from 'react';
import { toast } from 'sonner';
import type { CreatablePanelTabType, PanelSide } from '../lib/panelTabs';
import { useAppStore } from '../state/appStore';
import { usePanelTabsStore } from '../state/panelTabsStore';
import { createSideChatSession } from '../services/sideChatSession';

export function usePanelTabActions(activeCwd: string): {
  createTab: (side: PanelSide, type: CreatablePanelTabType) => void;
  focusOrCreateTab: (type: CreatablePanelTabType) => void;
} {
  const sideChatCreatingRef = useRef(false);

  const openSideChat = useCallback(async (side: PanelSide) => {
    const parentSessionPath = useAppStore.getState().activeSessionPath;
    if (!parentSessionPath) {
      toast.error('Open a session first');
      return;
    }
    if (sideChatCreatingRef.current) return;
    sideChatCreatingRef.current = true;
    try {
      const created = await createSideChatSession(parentSessionPath);
      usePanelTabsStore.getState().addTab('sideChat', side, {
        sessionPath: created.sessionPath,
        pendingInput: created.pendingInput,
      });
      if (side === 'right') useAppStore.getState().setRightSidebarOpen(true);
      if (created.droppedFileNames && created.droppedFileNames.length > 0) {
        toast.warning(
          `Not restored (sent without content): ${created.droppedFileNames.join(', ')}`,
        );
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to create side chat');
    } finally {
      sideChatCreatingRef.current = false;
    }
  }, []);

  const createTab = useCallback(
    (side: PanelSide, type: CreatablePanelTabType) => {
      if (side === 'right') useAppStore.getState().setRightSidebarOpen(true);
      if (type === 'sideChat') {
        void openSideChat(side);
        return;
      }
      usePanelTabsStore
        .getState()
        .addTab(type, side, type === 'terminal' ? { cwd: activeCwd } : undefined);
    },
    [activeCwd, openSideChat],
  );

  const focusOrCreateTab = useCallback((type: CreatablePanelTabType) => {
    const panel = usePanelTabsStore.getState();
    const inRight = panel.tabsBySide.right.find((tab) => tab.type === type);
    const existing = inRight ?? panel.tabsBySide.left.find((tab) => tab.type === type);
    if (existing) {
      panel.activateTab(existing.id);
      if (inRight) useAppStore.getState().setRightSidebarOpen(true);
      return;
    }
    panel.addTab(type, 'right');
    useAppStore.getState().setRightSidebarOpen(true);
  }, []);

  return { createTab, focusOrCreateTab };
}
