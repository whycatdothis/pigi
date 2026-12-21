/**
 * Terminal controller - owns the xterm.js instances for the app lifetime,
 * decoupled from React's component lifecycle.
 *
 * Terminals are organized in two levels:
 *   - Project groups, keyed by the project's working directory. The panel shows
 *     the group for the active project and auto-follows project switches; other
 *     groups stay alive in the background. An LRU keeps the PROJECT_LRU_MAX most
 *     recent groups (opening a further project evicts and kills the oldest), and
 *     an idle group is killed after GROUP_TTL_MS with no I/O.
 *   - Tabs within a group. Each tab is an independent shell; "+" opens a new one
 *     in the project's cwd, and closing the last tab hides the panel.
 *
 * Because the xterm instances and their PTY wiring live here (not in a
 * component), they survive React remounts (StrictMode, HMR) and panel show/hide
 * without losing scrollback or the shell process. The controller is the single
 * source of truth; it mirrors the active group's tab strip into the app store
 * (via setTerminalTabs) so React can render it.
 */
import { Terminal } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebglAddon } from '@xterm/addon-webgl';
import { WebLinksAddon } from '@xterm/addon-web-links';
import '@xterm/xterm/css/xterm.css';
import './terminalTheme.css';
import { useAppStore, type TerminalTabView } from '../../state/appStore';

/**
 * The terminal keeps its shipped size as the anchor and scales with the code
 * size setting (14px default), so changing the code font size moves the
 * terminal proportionally instead of jumping to the body size.
 */
const TERMINAL_BASE_FONT_SIZE = 15;
const FALLBACK_FONT_FAMILY =
  "ui-monospace, SFMono-Regular, Menlo, Monaco, 'Courier New', monospace";
/** Max number of project groups kept alive; opening a further project evicts the LRU. */
const PROJECT_LRU_MAX = 5;
/** A cached (off-screen) group is killed after this long with no terminal I/O. */
const GROUP_TTL_MS = 60 * 60 * 1000;

// Globally unique across renderer lifetimes: the main process keeps terminal
// processes keyed by id until they're stopped, so a reused id after a renderer
// reload could otherwise attach a new tab to a stale shell.
function nextTabId(): string {
  return `term-${crypto.randomUUID()}`;
}

type TerminalTheme = NonNullable<ConstructorParameters<typeof Terminal>[0]>['theme'];

/**
 * Normalize any CSS color (hex, rgb, oklch, ...) to a concrete `rgb(...)` string.
 * xterm's canvas renderers only parse hex/rgb, and the app tokens use `oklch()`,
 * so we round-trip the color through a 1x1 canvas and read back sRGB bytes.
 */
function cssColorToRgb(color: string): string {
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  const ctx = canvas.getContext('2d');
  if (!ctx) return color;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return `rgb(${r}, ${g}, ${b})`;
}

/**
 * Read the terminal theme from the app's CSS custom properties (see main.css).
 * The palette lives entirely in CSS (per light/dark), so reskinning the terminal
 * is a CSS-only change; `background` tracks --background so the panel blends in.
 */
/** One PTY resize per settled change: a burst of fits is one fit. */
export const FIT_DEBOUNCE_MS = 80;

function readTerminalFont(): { fontFamily: string; fontSize: number } {
  const styles = getComputedStyle(document.documentElement);
  const family = styles.getPropertyValue('--app-font-code').trim();
  const scale = Number.parseFloat(styles.getPropertyValue('--app-font-code-scale'));
  return {
    fontFamily: family || FALLBACK_FONT_FAMILY,
    fontSize: Number.isFinite(scale)
      ? Math.max(8, Math.round(TERMINAL_BASE_FONT_SIZE * scale))
      : TERMINAL_BASE_FONT_SIZE,
  };
}

function readTerminalTheme(): TerminalTheme {
  const styles = getComputedStyle(document.documentElement);
  const color = (name: string): string => cssColorToRgb(styles.getPropertyValue(name).trim());
  return {
    background: color('--background'),
    foreground: color('--terminal-foreground'),
    cursor: color('--terminal-cursor'),
    selectionBackground: color('--terminal-selection'),
    selectionInactiveBackground: color('--terminal-selection-inactive'),
    black: color('--terminal-black'),
    red: color('--terminal-red'),
    green: color('--terminal-green'),
    yellow: color('--terminal-yellow'),
    blue: color('--terminal-blue'),
    magenta: color('--terminal-magenta'),
    cyan: color('--terminal-cyan'),
    white: color('--terminal-white'),
    brightBlack: color('--terminal-bright-black'),
    brightRed: color('--terminal-bright-red'),
    brightGreen: color('--terminal-bright-green'),
    brightYellow: color('--terminal-bright-yellow'),
    brightBlue: color('--terminal-bright-blue'),
    brightMagenta: color('--terminal-bright-magenta'),
    brightCyan: color('--terminal-bright-cyan'),
    brightWhite: color('--terminal-bright-white'),
  };
}

function directoryName(path: string): string {
  const base = path.replace(/\/+$/, '').split('/').pop();
  return base && base.length > 0 ? base : 'Terminal';
}

interface TerminalTab {
  id: string;
  /** Project group this tab belongs to (also the shell's working directory). */
  groupKey: string;
  cwd: string;
  terminal: Terminal;
  fitAddon: FitAddon;
  /** Persistent element xterm renders into; re-parented into the React container. */
  host: HTMLDivElement;
  started: boolean;
  /** Latest OSC title reported by the shell (empty until it sets one). */
  title: string;
  /** Removes the preload data/exit subscriptions for this tab. */
  disposeData: () => void;
}

interface ProjectGroup {
  key: string;
  tabs: TerminalTab[];
  activeTabId: string | null;
  /** Idle-eviction timer; armed only while the group is not the shown one. */
  ttlTimer: ReturnType<typeof setTimeout> | null;
}

class TerminalController {
  /** Font the cached terminals are drawn with, to tell a refit from a repaint. */
  private appliedFont: { fontFamily: string; fontSize: number } | null = null;
  /** Pending debounced fit, so a burst of appearance changes fits once. */
  private fitTimer: number | null = null;
  private readonly groups = new Map<string, ProjectGroup>();
  /** project keys ordered least- to most-recently-used (last = MRU). */
  private recency: string[] = [];
  /** project key of the group currently shown in the panel container. */
  private activeProjectKey: string | null = null;
  /** The React panel container the active tab is parented into. */
  private container: HTMLElement | null = null;
  /** Standalone terminal panel tabs, keyed by their panel tab id. */
  private readonly surfaces = new Map<string, TerminalTab>();

  private get activeGroup(): ProjectGroup | null {
    return this.activeProjectKey ? (this.groups.get(this.activeProjectKey) ?? null) : null;
  }

  private get activeTab(): TerminalTab | null {
    const group = this.activeGroup;
    if (!group || !group.activeTabId) return null;
    return group.tabs.find((tab) => tab.id === group.activeTabId) ?? null;
  }

  private createTab(id: string, groupKey: string, cwd: string): TerminalTab {
    const host = document.createElement('div');
    host.style.width = '100%';
    host.style.height = '100%';

    const { fontFamily, fontSize } = readTerminalFont();
    const terminal = new Terminal({
      cursorBlink: true,
      cursorStyle: 'bar',
      // Treat Option as the Meta key so every Option shortcut emits the
      // ESC-prefixed sequence shells expect (M-b, M-d, M-f, M-Backspace, ...).
      // Trade-off: Option can no longer type accented characters in the terminal.
      macOptionIsMeta: true,
      fontSize,
      fontFamily,
      allowProposedApi: true,
      theme: readTerminalTheme(),
    });
    const fitAddon = new FitAddon();
    terminal.loadAddon(fitAddon);
    terminal.loadAddon(new WebLinksAddon((_event, uri) => window.piApi.openExternal(uri)));
    terminal.open(host);
    try {
      terminal.loadAddon(new WebglAddon());
    } catch {
      // WebGL unavailable — xterm falls back to the DOM renderer automatically.
    }

    const tab: TerminalTab = {
      id,
      groupKey,
      cwd,
      terminal,
      fitAddon,
      host,
      started: false,
      title: '',
      disposeData: () => {},
    };

    // Command shortcuts (which xterm never forwards to the shell) plus Option+
    // Arrow word motion (arrows go through the cursor-key path, so macOptionIsMeta
    // doesn't turn them into word motion). Everything else falls through so app
    // shortcuts (Cmd+J, Cmd+[/]) and copy/paste keep working.
    terminal.attachCustomKeyEventHandler((event) => this.handleMacKeyBindings(id, event));

    terminal.onData((data) => {
      if (!tab.started) {
        this.startTab(tab);
        return;
      }
      window.piApi.terminal.write(id, data);
      this.markActivity(tab.groupKey);
    });
    terminal.onTitleChange((title) => {
      tab.title = title;
      if (this.groups.has(tab.groupKey) && tab.groupKey === this.activeProjectKey) {
        this.syncActiveGroupToStore();
      }
    });
    const offData = window.piApi.terminal.onData(id, (data) => {
      terminal.write(data);
      this.markActivity(tab.groupKey);
    });
    const offExit = window.piApi.terminal.onExit(id, (exitCode) => {
      const suffix = exitCode != null ? ` (${exitCode})` : '';
      terminal.write(`\r\n\x1b[2m[process exited${suffix}]\x1b[0m\r\n`);
      // Allow the shell to be respawned the next time this tab is shown.
      tab.started = false;
    });
    tab.disposeData = () => {
      offData();
      offExit();
    };

    return tab;
  }

  private disposeTab(tab: TerminalTab): void {
    tab.disposeData();
    tab.host.parentElement?.removeChild(tab.host);
    tab.terminal.dispose();
    void window.piApi.terminal.stop(tab.id);
  }

  private disposeGroup(key: string): void {
    const group = this.groups.get(key);
    if (!group) return;
    this.clearGroupTtl(group);
    for (const tab of group.tabs) this.disposeTab(tab);
    this.groups.delete(key);
    this.recency = this.recency.filter((k) => k !== key);
    if (this.activeProjectKey === key) {
      this.activeProjectKey = null;
      this.syncActiveGroupToStore();
    }
  }

  /** Reset a group's idle timer on I/O (no-op for the shown group, which is exempt). */
  private markActivity(key: string): void {
    const group = this.groups.get(key);
    if (group) this.armGroupTtl(group);
  }

  private armGroupTtl(group: ProjectGroup): void {
    this.clearGroupTtl(group);
    if (group.key === this.activeProjectKey) return;
    group.ttlTimer = setTimeout(() => {
      group.ttlTimer = null;
      this.disposeGroup(group.key);
    }, GROUP_TTL_MS);
  }

  private clearGroupTtl(group: ProjectGroup): void {
    if (group.ttlTimer) {
      clearTimeout(group.ttlTimer);
      group.ttlTimer = null;
    }
  }

  private attachActiveTab(): void {
    const group = this.activeGroup;
    if (!group || !this.container) return;
    const active = this.activeTab;
    for (const tab of group.tabs) {
      if (tab !== active && tab.host.parentElement === this.container) {
        this.container.removeChild(tab.host);
      }
    }
    if (active && active.host.parentElement !== this.container) {
      this.container.appendChild(active.host);
    }
  }

  private startTab(tab: TerminalTab): void {
    if (tab.started) return;
    tab.started = true;
    if (tab.groupKey.startsWith('surface:')) {
      this.fitSurface(tab.groupKey.slice('surface:'.length));
    } else if (tab === this.activeTab) {
      this.fit();
    }
    void window.piApi.terminal.start(tab.id, tab.cwd, tab.terminal.cols, tab.terminal.rows);
  }

  private ensureActiveStarted(): void {
    const tab = this.activeTab;
    if (!tab) return;
    this.startTab(tab);
  }

  private syncActiveGroupToStore(): void {
    const group = this.activeGroup;
    const tabs: TerminalTabView[] = group
      ? group.tabs.map((tab) => ({ id: tab.id, title: tab.title.trim() || directoryName(tab.cwd) }))
      : [];
    useAppStore.getState().setTerminalTabs(tabs, group?.activeTabId ?? null);
  }

  private tabById(id: string): TerminalTab | null {
    for (const group of this.groups.values()) {
      const tab = group.tabs.find((candidate) => candidate.id === id);
      if (tab) return tab;
    }
    for (const tab of this.surfaces.values()) {
      if (tab.id === id) return tab;
    }
    return null;
  }

  /** Clear a tab's scrollback (macOS-style Cmd+K "Clear Buffer"). */
  private clearTab(id: string): void {
    this.tabById(id)?.terminal.clear();
  }

  private handleMacKeyBindings(id: string, event: KeyboardEvent): boolean {
    if (event.type !== 'keydown') return true;
    const { metaKey, altKey, ctrlKey, key } = event;

    // Command: jump/kill by line (Cmd is not sent to the shell by default).
    if (metaKey && !altKey && !ctrlKey) {
      if (key === 'k') {
        event.preventDefault();
        this.clearTab(id);
        return false;
      }
      const sequence =
        key === 'ArrowLeft'
          ? '\x01' // start of line (Ctrl+A)
          : key === 'ArrowRight'
            ? '\x05' // end of line (Ctrl+E)
            : key === 'Backspace'
              ? '\x15' // delete to line start (Ctrl+U)
              : null;
      if (sequence) {
        event.preventDefault();
        window.piApi.terminal.write(id, sequence);
        return false;
      }
      return true; // let Cmd+J, Cmd+[/], copy/paste, etc. through
    }

    // Option+Arrow: move by word (Option+Backspace and other Meta bindings are
    // covered by macOptionIsMeta, so they don't need an explicit mapping here).
    if (altKey && !metaKey && !ctrlKey) {
      const sequence =
        key === 'ArrowLeft'
          ? '\x1bb' // backward word (ESC b)
          : key === 'ArrowRight'
            ? '\x1bf' // forward word (ESC f)
            : null;
      if (sequence) {
        event.preventDefault();
        window.piApi.terminal.write(id, sequence);
        return false;
      }
    }

    return true;
  }

  mount(container: HTMLElement): void {
    this.container = container;
    this.attachActiveTab();
  }

  /**
   * Show the group for `projectKey`, auto-following project switches. Creates the
   * group (evicting the LRU project when at capacity) and its first tab on demand,
   * then starts the active tab's shell. Existing groups/tabs are left untouched.
   */
  activateProject(projectKey: string): void {
    let group = this.groups.get(projectKey);
    if (!group) {
      if (this.groups.size >= PROJECT_LRU_MAX) {
        const lru = this.recency[0];
        if (lru !== undefined) this.disposeGroup(lru);
      }
      group = { key: projectKey, tabs: [], activeTabId: null, ttlTimer: null };
      this.groups.set(projectKey, group);
    }

    if (this.activeProjectKey !== projectKey) {
      const previous = this.activeTab;
      if (previous && this.container && previous.host.parentElement === this.container) {
        this.container.removeChild(previous.host);
      }
      // The group we're leaving becomes idle-evictable; the one we enter is exempt.
      const previousGroup = this.activeProjectKey ? this.groups.get(this.activeProjectKey) : null;
      this.activeProjectKey = projectKey;
      if (previousGroup) this.armGroupTtl(previousGroup);
    }
    this.clearGroupTtl(group);

    if (group.tabs.length === 0) {
      const tab = this.createTab(nextTabId(), group.key, group.key);
      group.tabs.push(tab);
      group.activeTabId = tab.id;
    }

    this.recency = this.recency.filter((k) => k !== projectKey);
    this.recency.push(projectKey);

    this.attachActiveTab();
    this.syncActiveGroupToStore();
    this.ensureActiveStarted();
  }

  /** Open a new tab in the active group (in the project's cwd) and switch to it. */
  openTab(): void {
    const group = this.activeGroup;
    if (!group) return;
    const previous = this.activeTab;
    if (previous && this.container && previous.host.parentElement === this.container) {
      this.container.removeChild(previous.host);
    }
    const tab = this.createTab(nextTabId(), group.key, group.key);
    group.tabs.push(tab);
    group.activeTabId = tab.id;
    this.attachActiveTab();
    this.syncActiveGroupToStore();
    this.ensureActiveStarted();
    this.fit();
    this.focusSoon();
  }

  activateTab(id: string): void {
    const group = this.activeGroup;
    if (!group || group.activeTabId === id) return;
    const previous = this.activeTab;
    if (previous && this.container && previous.host.parentElement === this.container) {
      this.container.removeChild(previous.host);
    }
    group.activeTabId = id;
    this.attachActiveTab();
    this.syncActiveGroupToStore();
    this.ensureActiveStarted();
    this.fit();
    this.focusSoon();
  }

  /** Close a tab. Closing the last tab of the active group hides the panel. */
  closeTab(id: string): void {
    const group = this.activeGroup;
    if (!group) return;
    const index = group.tabs.findIndex((tab) => tab.id === id);
    if (index === -1) return;
    const [removed] = group.tabs.splice(index, 1);
    if (removed) this.disposeTab(removed);
    const wasActive = group.activeTabId === id;

    if (group.tabs.length === 0) {
      this.groups.delete(group.key);
      this.recency = this.recency.filter((k) => k !== group.key);
      this.activeProjectKey = null;
      this.syncActiveGroupToStore();
      useAppStore.getState().setTerminalOpen(false);
      return;
    }

    if (wasActive) {
      const neighbor = group.tabs[Math.min(index, group.tabs.length - 1)];
      group.activeTabId = neighbor.id;
      this.attachActiveTab();
      this.ensureActiveStarted();
      this.fit();
      this.focusSoon();
    }
    this.syncActiveGroupToStore();
  }

  fit(): void {
    const tab = this.activeTab;
    if (!tab) return;
    tab.fitAddon.fit();
    window.piApi.terminal.resize(tab.id, tab.terminal.cols, tab.terminal.rows);
  }

  focus(): void {
    this.activeTab?.terminal.focus();
  }

  /**
   * Focus the active terminal on the next frame. Used after a tab click: the
   * Radix trigger (or the + button) grabs DOM focus during the click, so we
   * focus the terminal once that settles rather than fighting it synchronously.
   */
  private focusSoon(): void {
    requestAnimationFrame(() => this.focus());
  }

  /** Mount (or reattach) a standalone panel tab's terminal into its container. */
  mountSurface(surfaceKey: string, cwd: string, container: HTMLElement): void {
    let tab = this.surfaces.get(surfaceKey);
    if (!tab) {
      tab = this.createTab(`term-surface-${surfaceKey}`, `surface:${surfaceKey}`, cwd);
      this.surfaces.set(surfaceKey, tab);
    }
    if (tab.host.parentElement !== container) {
      tab.host.parentElement?.removeChild(tab.host);
      container.appendChild(tab.host);
    }
    if (!tab.started) {
      this.startTab(tab);
    } else {
      this.fitSurface(surfaceKey);
    }
  }

  detachSurface(surfaceKey: string): void {
    const tab = this.surfaces.get(surfaceKey);
    tab?.host.parentElement?.removeChild(tab.host);
  }

  disposeSurface(surfaceKey: string): void {
    const tab = this.surfaces.get(surfaceKey);
    if (!tab) return;
    this.surfaces.delete(surfaceKey);
    this.disposeTab(tab);
  }

  fitSurface(surfaceKey: string): void {
    const tab = this.surfaces.get(surfaceKey);
    if (!tab || !tab.host.parentElement) return;
    if (tab.host.clientWidth === 0 || tab.host.clientHeight === 0) return;
    tab.fitAddon.fit();
    window.piApi.terminal.resize(tab.id, tab.terminal.cols, tab.terminal.rows);
  }

  focusSurface(surfaceKey: string): void {
    const tab = this.surfaces.get(surfaceKey);
    if (!tab) return;
    if (!tab.started) this.startTab(tab);
    tab.terminal.focus();
  }

  /**
   * Sync every cached terminal to the current appearance: palette, code font,
   * and code size.
   *
   * Refitting is the expensive part — it re-measures a cell, forces layout, and
   * resizes the PTY — and only a font change can move the cell metrics. Dragging
   * a colour slider notifies once per frame, so a fit on every notification
   * would resize the PTY sixty times a second; the fit is skipped unless the
   * font changed, and coalesced through the same debounce the panel uses.
   */
  applyAppearance(): void {
    const theme = readTerminalTheme();
    const font = readTerminalFont();
    const fontChanged =
      this.appliedFont === null ||
      this.appliedFont.fontFamily !== font.fontFamily ||
      this.appliedFont.fontSize !== font.fontSize;
    this.appliedFont = font;
    for (const group of this.groups.values()) {
      for (const tab of group.tabs) {
        tab.terminal.options.theme = theme;
        tab.terminal.options.fontFamily = font.fontFamily;
        tab.terminal.options.fontSize = font.fontSize;
      }
    }
    for (const tab of this.surfaces.values()) {
      tab.terminal.options.theme = theme;
      tab.terminal.options.fontFamily = font.fontFamily;
      tab.terminal.options.fontSize = font.fontSize;
    }
    if (fontChanged) {
      this.scheduleFit();
    }
  }

  /** Coalesces a burst of fits into one, so the PTY is not resized per frame. */
  scheduleFit(): void {
    if (this.fitTimer !== null) {
      window.clearTimeout(this.fitTimer);
    }
    this.fitTimer = window.setTimeout(() => {
      this.fitTimer = null;
      this.fit();
      for (const key of this.surfaces.keys()) this.fitSurface(key);
    }, FIT_DEBOUNCE_MS);
  }
}

export const terminalController = new TerminalController();
