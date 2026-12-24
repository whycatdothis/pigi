import { useCallback, useRef } from 'react';
import { toast } from 'sonner';
import type { CreatablePanelTabType, PanelSide } from '../lib/panelTabs';
import { useAppStore } from '../state/appStore';
import { usePanelTabsStore } from '../state/panelTabsStore';
import { createSideChatSession } from '../services/sideChatSession';
import { isRightSidebarSessionLive } from '../state/rightSidebarSessions';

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
      // The user may have left the parent session while the side chat forked;
      // its tab belongs to that session's own right sidebar, never this one's.
      if (!isRightSidebarSessionLive(parentSessionPath)) return;
      usePanelTabsStore.getState().addTab('sideChat', side, {
        sessionPath: created.sessionPath,
      });
      if (side === 'right') useAppStore.getState().setRightSidebarOpen(true);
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
