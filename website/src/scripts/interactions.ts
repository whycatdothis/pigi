import {
  RAIL_COLOR,
  RAIL_COLOR_CURRENT,
  RAIL_WIDTH_PX,
  RAIL_SPAN_CLASS,
  collectRailSpans,
  isRailOwner,
  railLeftPx,
  type TreeRowShape,
} from '../lib/treeGeometry';
import {
  ACCENT_PRESETS,
  SITE_THEME,
  appearanceSummary,
  previewProperties,
  themeTokens,
  type ThemeChoice,
} from '../lib/appTheme';

// A crop region fills its column: the scale that fits the crop's width, the
// box that clips it, and the frame's height.
function initDetailCrops(): void {
  for (const frame of document.querySelectorAll<HTMLElement>('[data-detail-crop]')) {
    const cropBox = frame.querySelector<HTMLElement>('[data-detail-box]');
    const canvas = frame.querySelector<HTMLElement>('[data-detail-canvas]');
    const [x, y, width, height] = (frame.dataset.detailCrop ?? '').split(' ').map(Number);
    if (cropBox === null || canvas === null) continue;
    if (![x, y, width, height].every(Number.isFinite) || width <= 0) continue;

    const measure = (): void => {
      const scale = frame.clientWidth / width;
      cropBox.style.width = `${width * scale}px`;
      cropBox.style.height = `${height * scale}px`;
      canvas.style.transform = `translate(${-x * scale}px, ${-y * scale}px) scale(${scale})`;
      frame.style.height = `${height * scale}px`;
      frame.dataset.cropReady = 'true';
    };

    measure();
    new ResizeObserver(measure).observe(frame);
  }
}

// Below the app's minimum window width (680, `createMainWindow.ts`) draw the
// window at that width and scale it down; above it the window is fluid.
function initWindowFits(): void {
  for (const fit of document.querySelectorAll<HTMLElement>('[data-window-fit]')) {
    const canvas = fit.querySelector<HTMLElement>('[data-window-canvas]');
    const window_ = canvas?.firstElementChild;
    const minWidth = Number(fit.dataset.windowFit);
    if (!(window_ instanceof HTMLElement) || !canvas || !Number.isFinite(minWidth) || minWidth <= 0)
      continue;

    // offsetHeight, not a rect: the canvas may carry a scale transform, and a
    // rect height would be scaled with it.
    const windowHeight = window_.offsetHeight;
    let appliedScale = 0;

    const measure = (): void => {
      const available = fit.clientWidth;
      const scale = Math.min(1, available / minWidth);
      // The observer refires on the height written below; this stops the loop.
      if (Math.abs(scale - appliedScale) < 0.001) return;
      appliedScale = scale;

      canvas.style.width = scale < 1 ? `${minWidth}px` : '';
      canvas.style.transform = scale < 1 ? `scale(${scale})` : '';
      fit.style.height = scale < 1 ? `${windowHeight * scale}px` : '';
    };

    measure();
    new ResizeObserver(measure).observe(fit);
  }
}

// Pins the transcript to its end like the app; `overflow: hidden` still scrolls
// programmatically without trapping the wheel. Width changes wrapping, so re-pin.
function initTranscriptClips(): void {
  for (const clip of document.querySelectorAll<HTMLElement>('[data-transcript-clip]')) {
    const column = clip.firstElementChild;
    if (!(column instanceof HTMLElement)) continue;
    const pin = (): void => {
      clip.scrollTop = clip.scrollHeight;
    };
    pin();
    // A scroll write cannot change the column's size, so this cannot loop.
    new ResizeObserver(pin).observe(column);
  }
}

const PREVIEW_OPEN_DELAY_MS = 260;

interface TreeRowInfo extends TreeRowShape {
  id: string;
  onPath: boolean;
  element: HTMLElement;
}

function initSessionTrees(): void {
  for (const tree of document.querySelectorAll<HTMLElement>('[data-tree]')) {
    const rails = tree.querySelector<HTMLElement>('[data-tree-rails]');
    const rows = Array.from(tree.querySelectorAll<HTMLElement>('[data-tree-row]'));
    if (!rails || rows.length === 0) continue;
    bindSessionTree(tree, rails, rows);
  }
}

function bindSessionTree(tree: HTMLElement, rails: HTMLElement, rows: HTMLElement[]): void {
  const preview = tree.querySelector<HTMLElement>('[data-tree-preview]');

  const rowInfos: TreeRowInfo[] = rows.map((element) => ({
    id: element.dataset.rowId ?? '',
    depth: Number(element.dataset.depth ?? 0),
    isBranchChild: element.dataset.branchChild === 'true',
    onPath: element.dataset.onPath === 'true',
    element,
  }));

  // depth -> id of the row the active path goes through at that depth.
  const pathOwners = new Map<number, string>();
  for (const row of rowInfos) {
    if (row.onPath) pathOwners.set(row.depth, row.id);
  }

  // The session's current row: the last on-path row.
  const restingRowId = [...rowInfos].reverse().find((row) => row.onPath)?.id ?? rowInfos[0].id;

  const elbows = new Map<string, HTMLElement>();
  for (const elbow of tree.querySelectorAll<HTMLElement>('[data-tree-elbow]')) {
    elbows.set(elbow.dataset.treeElbow ?? '', elbow);
  }

  function paint(litRowId: string): void {
    const spans = collectRailSpans(
      rowInfos,
      rowInfos.map((row) => row.id),
      pathOwners,
      litRowId,
    );

    rails.replaceChildren(
      ...spans.map((span) => {
        const litHeight =
          span.litEndPx === null ? span.endPx - span.topPx : span.litEndPx - span.topPx;
        const line = document.createElement('span');
        line.className = RAIL_SPAN_CLASS;
        line.style.left = `${railLeftPx(span.forkDepth)}px`;
        line.style.top = `${span.topPx}px`;
        line.style.width = `${RAIL_WIDTH_PX}px`;
        line.style.height = `${litHeight}px`;
        line.style.background = span.litEndPx === null ? RAIL_COLOR : RAIL_COLOR_CURRENT;
        return line;
      }),
    );

    for (const row of rowInfos) {
      const elbow = elbows.get(row.id);
      if (!elbow) continue;
      elbow.style.background = isRailOwner(row, row.id, pathOwners)
        ? RAIL_COLOR_CURRENT
        : RAIL_COLOR;
    }
  }

  function setCurrent(rowId: string): void {
    for (const row of rowInfos) {
      row.element.dataset.current = String(row.id === rowId);
    }
  }

  let previewTimer: number | undefined;

  function hidePreview(): void {
    window.clearTimeout(previewTimer);
    if (preview) preview.dataset.open = 'false';
  }

  for (const row of rowInfos) {
    row.element.addEventListener('mouseenter', () => {
      paint(row.id);
      if (!preview) return;

      window.clearTimeout(previewTimer);
      previewTimer = window.setTimeout(() => {
        const body = preview.querySelector<HTMLElement>('[data-tree-preview-body]');
        if (body) body.textContent = row.element.dataset.preview ?? '';
        const time = preview.querySelector<HTMLElement>('[data-tree-preview-time]');
        const rowTime = row.element.querySelector<HTMLElement>('[data-tree-row-time]');
        if (time) time.textContent = rowTime?.textContent?.trim() ?? '';
        preview.style.top = `${row.element.parentElement?.offsetTop ?? 0}px`;
        preview.dataset.open = 'true';
      }, PREVIEW_OPEN_DELAY_MS);
    });

    row.element.addEventListener('click', () => {
      setCurrent(row.id);
      hidePreview();
    });
  }

  tree.addEventListener('mouseleave', () => {
    hidePreview();
    paint(restingRowId);
  });
}

const HEADER_SCROLLED_AT_PX = 4;

function initHeaderScroll(): void {
  const header = document.querySelector<HTMLElement>('[data-site-header]');
  if (header === null) return;

  let frame = 0;
  const sync = (): void => {
    frame = 0;
    header.toggleAttribute('data-scrolled', window.scrollY > HEADER_SCROLLED_AT_PX);
  };
  const schedule = (): void => {
    if (frame !== 0) return;
    frame = requestAnimationFrame(sync);
  };

  window.addEventListener('scroll', schedule, { passive: true });
  // A reload or anchor can land scrolled without firing a scroll event.
  sync();
}

type ColorModeChoice = 'light' | 'dark' | 'system';

// Same key and values as the app; `system` is stored as no entry.
const THEME_STORAGE_KEY = 'theme';
const DARK_QUERY = '(prefers-color-scheme: dark)';

function storedColorMode(): ColorModeChoice {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return stored === 'light' || stored === 'dark' ? stored : 'system';
  } catch {
    return 'system';
  }
}

function setColorMode(mode: ColorModeChoice): void {
  const dark = mode === 'dark' || (mode === 'system' && window.matchMedia(DARK_QUERY).matches);
  document.documentElement.classList.toggle('dark', dark);
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
  try {
    if (mode === 'system') localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    // Private mode: the mode still holds for this page view.
  }
}

// The initial mode is set before first paint by the inline script in BaseLayout.
function initThemeToggle(): void {
  window.matchMedia(DARK_QUERY).addEventListener('change', () => {
    if (storedColorMode() === 'system') setColorMode('system');
  });

  const button = document.querySelector<HTMLElement>('[data-theme-toggle]');
  if (button === null) return;
  button.addEventListener('click', () => {
    setColorMode(document.documentElement.classList.contains('dark') ? 'light' : 'dark');
  });
}

function initTerminalTabs(): void {
  for (const root of document.querySelectorAll<HTMLElement>('[data-terminal-tabs]')) {
    const tabs = Array.from(root.querySelectorAll<HTMLElement>('[data-terminal-tab]'));

    for (const tab of tabs) {
      tab.addEventListener('click', () => {
        for (const other of tabs) {
          // `data-state` mirrors Radix, which the tab's classes style off.
          other.dataset.state = other === tab ? 'active' : 'inactive';
        }
      });
    }
  }
}

function initFileViewers(): void {
  for (const root of document.querySelectorAll<HTMLElement>('[data-file-viewer]')) {
    const buttons = Array.from(root.querySelectorAll<HTMLElement>('[data-file-view]'));
    for (const button of buttons) {
      button.addEventListener('click', () => {
        root.dataset.view = button.dataset.fileView ?? 'preview';
        for (const other of buttons) other.setAttribute('aria-pressed', String(other === button));
      });
    }
  }
}

// Writes the derived `--app-*` tokens onto <html> so the whole page re-colours.
// Not persisted; until the first pick the build-time CSS stays in charge.
function initAppearanceStill(): void {
  const previews = document.querySelector<HTMLElement>('[data-mode-previews]');
  const root = previews?.closest<HTMLElement>('[data-window-canvas]');
  if (!previews || !root) return;
  const modeButtons = Array.from(root.querySelectorAll<HTMLElement>('[data-theme-mode]'));
  const picker = root.querySelector<HTMLElement>('[data-theme-picker]');
  const menu = root.querySelector<HTMLElement>('[data-theme-menu]');
  const options = Array.from(root.querySelectorAll<HTMLElement>('[data-theme-option]'));
  const accents = Array.from(root.querySelectorAll<HTMLElement>('[data-accent-option]'));
  if (!picker || !menu) return;

  let choice: ThemeChoice = SITE_THEME;
  let chosen = false;
  const html = document.documentElement;
  const currentMode = (): 'light' | 'dark' => (html.classList.contains('dark') ? 'dark' : 'light');

  const setText = (selector: string, text: string): void => {
    for (const element of root.querySelectorAll<HTMLElement>(selector)) element.textContent = text;
  };

  const render = (): void => {
    const mode = currentMode();
    if (chosen) {
      for (const [name, value] of Object.entries(themeTokens(choice, mode))) {
        html.style.setProperty(name, value);
      }
    }
    for (const [name, value] of Object.entries(previewProperties(choice))) {
      previews.style.setProperty(name, value);
    }

    const summary = appearanceSummary(choice, mode);
    setText('[data-theme-name]', summary.themeName);
    const badge = root.querySelector<HTMLElement>('[data-theme-badge]');
    if (badge) {
      badge.style.color = summary.badgeHex;
      badge.style.backgroundColor = `${summary.badgeHex}1f`;
    }
    for (const role of ['background', 'foreground'] as const) {
      setText(`[data-color-hex="${role}"]`, summary[role]);
      const swatch = root.querySelector<HTMLElement>(`[data-color-swatch="${role}"]`);
      if (swatch) swatch.style.backgroundColor = summary[role];
    }
    setText('[data-contrast]', summary.contrast);
    const separate = root.querySelector<HTMLElement>('[data-separate-switch]');
    if (separate) separate.dataset.state = summary.separate ? 'checked' : 'unchecked';
    for (const accent of accents) {
      accent.setAttribute('aria-pressed', String(accent.dataset.accentOption === summary.accentId));
    }
    for (const option of options) {
      const on = option.dataset.themeOption === choice.themeId && summary.themeName !== 'Custom';
      option.dataset.state = on ? 'checked' : 'unchecked';
      option.setAttribute('aria-checked', String(on));
    }
    const stored = storedColorMode();
    for (const button of modeButtons) {
      button.setAttribute('aria-checked', String(button.dataset.themeMode === stored));
    }
  };

  const choose = (next: ThemeChoice): void => {
    choice = next;
    chosen = true;
    render();
  };

  const setMenuOpen = (open: boolean): void => {
    menu.dataset.open = String(open);
    picker.dataset.state = open ? 'open' : 'closed';
    picker.setAttribute('aria-expanded', String(open));
  };

  for (const button of modeButtons) {
    button.addEventListener('click', () => {
      const mode = button.dataset.themeMode;
      if (mode !== 'light' && mode !== 'dark' && mode !== 'system') return;
      setColorMode(mode);
      // The <html> class may not change, but the stored choice the radios show does.
      render();
    });
  }
  for (const accent of accents) {
    const preset = ACCENT_PRESETS.find((candidate) => candidate.id === accent.dataset.accentOption);
    if (!preset) continue;
    accent.addEventListener('click', () => {
      choose({ ...choice, accent: { presetId: preset.id } });
    });
  }
  picker.addEventListener('click', (event) => {
    event.stopPropagation();
    setMenuOpen(menu.dataset.open !== 'true');
  });
  for (const option of options) {
    option.addEventListener('click', (event) => {
      event.stopPropagation();
      choose({ themeId: option.dataset.themeOption ?? SITE_THEME.themeId });
      setMenuOpen(false);
    });
  }
  document.addEventListener('click', () => {
    setMenuOpen(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || menu.dataset.open !== 'true') return;
    setMenuOpen(false);
    picker.focus({ preventScroll: true });
  });

  // Mode switches from anywhere (header, system, these radios) arrive as a class change.
  new MutationObserver(render).observe(html, { attributes: true, attributeFilter: ['class'] });
  render();
}

initHeaderScroll();
initThemeToggle();
initWindowFits();
initDetailCrops();
initTranscriptClips();
initSessionTrees();
initTerminalTabs();
initFileViewers();
initAppearanceStill();
