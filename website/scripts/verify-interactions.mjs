// Drives the built page in a real browser and asserts interactions and narrow-viewport layout.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { chromium } from 'playwright';

const ROOT = resolve(import.meta.dirname, '..', 'dist');
const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
};

const server = createServer(async (request, response) => {
  const url = new URL(request.url ?? '/', 'http://localhost');
  const pathname = url.pathname.endsWith('/') ? `${url.pathname}index.html` : url.pathname;
  try {
    const body = await readFile(join(ROOT, pathname));
    response.writeHead(200, {
      'Content-Type': CONTENT_TYPES[extname(pathname)] ?? 'application/octet-stream',
    });
    response.end(body);
  } catch {
    response.writeHead(404);
    response.end('not found');
  }
});

await new Promise((done) => server.listen(0, done));
const { port } = server.address();

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

// The download href needs no API lookup; the download checks assert this stays empty.
const releaseApiRequests = [];
page.on('request', (request) => {
  if (request.url().startsWith('https://api.github.com/')) releaseApiRequests.push(request.url());
});

await page.goto(`http://localhost:${port}/`, { waitUntil: 'networkidle' });

// Must match the claim and sections in src/lib/features.ts.
const CLAIM = ['pi', 'fork', 'tree'];
const SECTIONS = [
  { id: 'yours', visual: 'appearance', kind: 'window' },
  { id: 'project', visual: 'files', kind: 'window' },
  { id: 'flow', visual: 'terminal', kind: 'window' },
];
const VISUAL_IDS = [...CLAIM, ...SECTIONS.map((section) => section.visual)];

const results = [];
function check(name, passed, detail = '') {
  results.push({ name, passed, detail });
}

// Scrolls a visual into view so its hover targets are on screen.
async function showVisual(id) {
  const panel = page.locator(`[data-feature-panel="${id}"]`);
  if ((await panel.count()) > 0) {
    await panel.first().scrollIntoViewIfNeeded();
    await page.waitForTimeout(150);
  }
}

{
  await page.evaluate(() => localStorage.removeItem('theme'));
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.reload({ waitUntil: 'networkidle' });
  const fromSystem = await page.evaluate(() => document.documentElement.className);
  check('theme: an untouched browser follows the system', fromSystem === 'dark', fromSystem);

  await page.click('[data-theme-toggle]');
  const afterClick = await page.evaluate(() => ({
    className: document.documentElement.className,
    stored: localStorage.getItem('theme'),
    colorScheme: document.documentElement.style.colorScheme,
  }));
  check(
    'theme: the toggle flips it and remembers the choice',
    afterClick.className === '' &&
      afterClick.stored === 'light' &&
      afterClick.colorScheme === 'light',
    JSON.stringify(afterClick),
  );

  await page.reload({ waitUntil: 'networkidle' });
  const afterReload = await page.evaluate(() => document.documentElement.className);
  check('theme: the choice survives a reload', afterReload === '', `class="${afterReload}"`);

  await page.emulateMedia({ colorScheme: 'light' });
}

{
  await page.reload({ waitUntil: 'networkidle' });
  const claim = await page.evaluate(() => {
    const section = document.querySelector('#features');
    const plates = [...section.querySelectorAll('[data-feature-panel]')].map((panel) => {
      const box = panel.querySelector('.detail-frame').getBoundingClientRect();
      return {
        id: panel.dataset.featurePanel,
        width: Math.round(box.width),
        height: Math.round(box.height),
      };
    });
    return {
      title: section.querySelector('[data-feature-claim]')?.textContent.trim() ?? '',
      body: section.querySelector('.feature-body')?.textContent.trim() ?? '',
      plates,
    };
  });
  check(
    'features: the claim says the pi you have is unchanged, with a plate each for commands, fork and tree',
    claim.title === 'Your pi, unchanged.' &&
      claim.plates.map((plate) => plate.id).join() === CLAIM.join() &&
      claim.body.includes('configuration') &&
      claim.body.includes('Forking') &&
      claim.body.includes('tree'),
    JSON.stringify(claim),
  );
  check(
    'features: the claim’s plates are one row of equal squares',
    claim.plates.every(
      (plate) =>
        Math.abs(plate.width - claim.plates[0].width) <= 1 &&
        Math.abs(plate.height - claim.plates[0].height) <= 1,
    ) && claim.plates[0].width > 200,
    JSON.stringify(claim.plates),
  );

  const sections = await page.evaluate(() =>
    [...document.querySelectorAll('[data-feature-row]')].map((row) => ({
      id: row.dataset.featureRow,
      visuals: [...row.querySelectorAll('[data-feature-panel]')].map(
        (panel) => panel.dataset.featurePanel,
      ),
      title: row.querySelector('h3')?.textContent.trim() ?? '',
      body: row.querySelector('.feature-body')?.textContent.trim() ?? '',
      cards: row.querySelectorAll('.feature-card').length,
    })),
  );
  check(
    'features: the claim opens the showcase, then three sections, each one visual, in order',
    sections.length === SECTIONS.length &&
      sections.every(
        (section, index) =>
          section.id === SECTIONS[index].id &&
          JSON.stringify(section.visuals) === JSON.stringify([SECTIONS[index].visual]) &&
          section.cards === 0,
      ),
    JSON.stringify(sections.map((section) => [section.id, section.visuals])),
  );
  check(
    'features: every section says its claim and nothing else',
    sections.every((section) => section.title !== '' && section.body.length > 40),
    JSON.stringify(sections.map((section) => [section.id, section.body.length])),
  );

  const layout = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    sections: [...document.querySelectorAll('[data-feature-row]')].map((row) => {
      const copy = row.querySelector('.feature-copy').getBoundingClientRect();
      const visual = row.querySelector('.feature-visual').getBoundingClientRect();
      return {
        id: row.dataset.featureRow,
        copyWidth: Math.round(copy.width),
        visualWidth: Math.round(visual.width),
        visualLeft: visual.left < copy.left,
      };
    }),
  }));
  check(
    'features: at desktop the visuals alternate sides, each in the wider column',
    layout.overflow === 0 &&
      layout.sections.every(
        (section, index) =>
          section.visualLeft === (index % 2 === 1) &&
          section.visualWidth > section.copyWidth &&
          section.visualWidth > 600,
      ),
    JSON.stringify(layout),
  );

  const visuals = await page.evaluate(() =>
    [...document.querySelectorAll('[data-feature-panel]')].map((panel) => {
      const frame = panel.querySelector('.detail-frame');
      const windowFit = panel.querySelector('[data-window-fit]');
      const rect = panel.getBoundingClientRect();
      if (frame !== null) {
        const box = frame.querySelector('[data-detail-box]');
        const canvas = frame.querySelector('[data-detail-canvas]');
        const [x, y, width, height] = frame.dataset.detailCrop.split(' ').map(Number);
        const frameBox = frame.getBoundingClientRect();
        const boxBox = box.getBoundingClientRect();
        return {
          id: panel.dataset.featurePanel,
          kind: 'crop',
          ready: frame.dataset.cropReady === 'true',
          inside:
            boxBox.left >= frameBox.left - 1 &&
            boxBox.right <= frameBox.right + 1 &&
            boxBox.top >= frameBox.top - 1 &&
            boxBox.bottom <= frameBox.bottom + 1,
          scaled: getComputedStyle(canvas).transform !== 'none',
          canvasWidth: canvas.offsetWidth,
          region: x >= 0 && y >= 0 && (x + width <= canvas.offsetWidth || y + height <= 800),
          frameWidth: Math.round(frameBox.width),
          boxWidth: Math.round(boxBox.width),
          frameHeight: Math.round(frameBox.height),
          boxHeight: Math.round(boxBox.height),
        };
      }
      const windowBox = windowFit.getBoundingClientRect();
      return {
        id: panel.dataset.featurePanel,
        kind: 'window',
        width: Math.round(windowBox.width),
        height: Math.round(windowBox.height),
        inside: windowBox.left >= rect.left - 1 && windowBox.right <= rect.right + 1,
        unscaled:
          getComputedStyle(windowFit.querySelector('[data-window-canvas]')).transform === 'none',
      };
    }),
  );
  check(
    'features: a crop is one region of a window, scaled to fill its frame',
    visuals
      .filter((visual) => visual.kind === 'crop')
      .map((visual) => visual.id)
      .join() === CLAIM.join() &&
      visuals
        .filter((visual) => visual.kind === 'crop')
        .every(
          (crop) =>
            crop.ready &&
            crop.inside &&
            crop.scaled &&
            crop.canvasWidth >= 680 &&
            crop.region &&
            crop.boxWidth === crop.frameWidth &&
            Math.abs(crop.frameHeight - crop.boxHeight) <= 1,
        ),
    JSON.stringify(visuals.filter((visual) => visual.kind === 'crop')),
  );
  check(
    'features: a window is the whole app, the app’s own 800px tall and unscaled',
    visuals
      .filter((visual) => visual.kind === 'window')
      .map((visual) => visual.id)
      .join() === 'appearance,files,terminal' &&
      visuals
        .filter((visual) => visual.kind === 'window')
        .every(
          (window_) =>
            window_.inside &&
            window_.unscaled &&
            window_.height === 800 &&
            window_.width >= 680 &&
            window_.width <= 1200,
        ),
    JSON.stringify(visuals.filter((visual) => visual.kind === 'window')),
  );

  const interior = await page.evaluate(() =>
    [...document.querySelectorAll('.detail-frame')].map((frame) => {
      const [x, y, width, height] = frame.dataset.detailCrop.split(' ').map(Number);
      const canvas = frame.querySelector('[data-detail-canvas]');
      const window_ = canvas.querySelector('[data-window-title]');
      const sidebar = canvas.querySelector('aside');
      const box = window_.getBoundingClientRect();
      const canvasBox = canvas.getBoundingClientRect();
      const scale = canvasBox.width / canvas.offsetWidth;
      const sidebarRight = sidebar ? (sidebar.getBoundingClientRect().right - box.left) / scale : 0;
      return {
        crop: [x, y, width, height],
        clear: x >= 4 && y >= 4 && x + width <= 680 - 4 && y + height <= 800 - 4,
        divider:
          sidebarRight > 0 &&
          x < sidebarRight &&
          x + width > sidebarRight &&
          // a crop over the whole window (a dialog's backdrop) has no divider to cross
          !(width >= 680 - 8),
        covered: canvas.querySelector('[role="dialog"]') !== null,
      };
    }),
  );
  check(
    'features: a crop never slices the window border or the sidebar divider',
    interior.every((crop) => crop.clear && (crop.covered || !crop.divider)),
    JSON.stringify(interior),
  );

  const slashMenu = await page.evaluate(() => {
    const panel = document.querySelector('[data-feature-panel="pi"]');
    const menu = panel.querySelector('[role="listbox"]');
    const frame = panel.querySelector('.detail-frame').getBoundingClientRect();
    const box = menu.getBoundingClientRect();
    return {
      visible: menu.checkVisibility(),
      inside:
        box.left >= frame.left - 1 &&
        box.right <= frame.right + 1 &&
        box.top >= frame.top - 1 &&
        box.bottom <= frame.bottom + 1,
      items: menu.querySelectorAll('[role="option"]').length,
    };
  });
  check(
    'features: the pi crop frames the composer and the open slash menu',
    slashMenu.visible && slashMenu.inside && slashMenu.items >= 7,
    JSON.stringify(slashMenu),
  );

  const composer = await page.evaluate(() => {
    const group = document.querySelector('main > section:first-of-type [data-slot="input-group"]');
    const editor = group.querySelector('.chat-composer');
    const range = document.createRange();
    range.selectNodeContents(editor);
    const box = editor.getBoundingClientRect();
    const text = range.getBoundingClientRect();
    const label = [...group.querySelectorAll('button')].map(
      (button) => button.getAttribute('aria-label') ?? button.textContent.trim(),
    );
    return {
      placeholder: editor.textContent.trim(),
      inset: Math.round(text.left - box.left),
      padding: Math.round(Number.parseFloat(getComputedStyle(editor).paddingLeft)),
      labels: label,
      capsule: group.parentElement.querySelector('[style*="color-mix"]') !== null,
    };
  });
  check(
    'composer: the app’s placeholder, left-aligned at the editor’s own inset',
    composer.placeholder === 'Ask anything' && Math.abs(composer.inset - composer.padding) <= 1,
    JSON.stringify(composer),
  );
  check(
    'composer: the attach button, the / $ @ triggers, the model picker and the send button',
    JSON.stringify(composer.labels) ===
      JSON.stringify([
        'Add attachments',
        'command',
        'directory',
        'file',
        'DeepSeek V4.1 Flashmax',
        'Send',
      ]) && composer.capsule,
    JSON.stringify(composer.labels),
  );

  const lists = await page.evaluate(() =>
    [...document.querySelectorAll('[data-window-fit]')].map((fit) => {
      const rows = [...fit.querySelectorAll('[data-sidebar-row]')];
      return {
        title: fit.querySelector('[data-window-title]').dataset.windowTitle,
        count: rows.length,
        selected: rows
          .filter((row) => row.querySelector('[data-active]') !== null)
          .map((row) => row.dataset.sidebarRow),
      };
    }),
  );
  const withoutList = lists.filter((list) => list.count === 0).map((list) => list.title);
  check(
    'sidebar: only the Appearance page and the Files tab draw a sidebar of their own',
    JSON.stringify(withoutList.toSorted()) ===
      JSON.stringify(['Appearance', 'Copy file names from the Files tab']),
    JSON.stringify(withoutList),
  );
  const sessionLists = lists.filter((list) => list.count > 0);
  check(
    'sidebar: every chat window lists three sessions, its own selected',
    sessionLists.length === 5 &&
      sessionLists.every(
        (list) => list.count === 3 && list.selected.length === 1 && list.selected[0] === list.title,
      ),
    JSON.stringify(sessionLists.map((list) => [list.title, list.count, list.selected])),
  );
}

{
  // Click via `evaluate`: these controls live inside the visuals, and a Playwright
  // click would scroll the section into view and move the pointer onto it.
  const clickIn = (id, selector) =>
    page.evaluate(
      ([visualId, target]) => {
        const panel = document.querySelector(`[data-feature-panel="${visualId}"]`);
        const element = panel?.querySelector(target);
        if (!(element instanceof HTMLElement)) return false;
        element.click();
        return true;
      },
      [id, selector],
    );

  await showVisual('files');
  await clickIn('files', '[data-file-view="source"]');
  const viewer = await page.evaluate(() => {
    const root = document.querySelector('[data-file-viewer]');
    const visible = (selector) => root.querySelector(selector)?.checkVisibility() ?? false;
    return {
      view: root.dataset.view,
      source: visible('[data-file-source]'),
      preview: visible('[data-file-preview]'),
      pressed: root.querySelector('[data-file-view="source"]').getAttribute('aria-pressed'),
    };
  });
  check(
    'files: Source swaps the rendered page for the highlighted file',
    viewer.view === 'source' && viewer.source && !viewer.preview && viewer.pressed === 'true',
    JSON.stringify(viewer),
  );

  const tokens = await page.evaluate(
    () =>
      new Set(
        [...document.querySelectorAll('[data-file-viewer] .code-token')].map(
          (token) => getComputedStyle(token).color,
        ),
      ).size,
  );
  check('files: the source is highlighted, more than one colour', tokens > 1, `colours=${tokens}`);
}

{
  await page.evaluate(() => localStorage.removeItem('theme'));
  await page.reload({ waitUntil: 'networkidle' });
  await showVisual('appearance');
  const appToken = (name) =>
    page.evaluate(
      (property) => getComputedStyle(document.documentElement).getPropertyValue(property).trim(),
      name,
    );
  const clickInStill = (selector) =>
    page.evaluate((target) => {
      const element = document
        .querySelector('[data-mode-previews]')
        .closest('[data-window-canvas]')
        .querySelector(target);
      element.click();
    }, selector);

  const pinkPrimary = await appToken('--app-primary');
  const pageColours = () =>
    page.evaluate(() => ({
      page: getComputedStyle(document.body).backgroundColor,
      button: getComputedStyle(document.querySelector('[data-download-link]')).backgroundColor,
    }));
  const pinkPage = await pageColours();
  await clickInStill('[data-accent-option="blue"]');
  // The download button transitions to its new fill.
  await page.waitForTimeout(400);
  const accent = await page.evaluate(() => ({
    pressed: [...document.querySelectorAll('[data-accent-option][aria-pressed="true"]')].map(
      (option) => option.dataset.accentOption,
    ),
  }));
  const bluePrimary = await appToken('--app-primary');
  check(
    'appearance: an accent re-derives the page’s accent and moves the check',
    bluePrimary !== '' &&
      bluePrimary !== pinkPrimary &&
      JSON.stringify(accent.pressed) === '["blue"]',
    JSON.stringify({ pinkPrimary, bluePrimary, ...accent }),
  );
  const bluePage = await pageColours();
  check(
    'appearance: the accent re-colours the page and its download button too',
    bluePage.page !== pinkPage.page && bluePage.button !== pinkPage.button,
    JSON.stringify({ pinkPage, bluePage }),
  );

  await clickInStill('[data-theme-picker]');
  await clickInStill('[data-theme-option="nord"]');
  const nord = await page.evaluate(() => ({
    name: document.querySelector('[data-theme-name]').textContent.trim(),
    background: getComputedStyle(document.documentElement)
      .getPropertyValue('--app-background')
      .trim(),
    menu: document.querySelector('[data-theme-menu]').dataset.open,
  }));
  check(
    'appearance: a named theme re-skins the page and names itself',
    nord.name === 'Nord' && nord.background !== '' && nord.menu === 'false',
    JSON.stringify(nord),
  );

  await clickInStill('[data-theme-mode="dark"]');
  const dark = await page.evaluate(() => ({
    className: document.documentElement.className,
    stored: localStorage.getItem('theme'),
    checked: document.querySelector('[data-theme-mode][aria-checked="true"]')?.dataset.themeMode,
  }));
  check(
    'appearance: the Dark preview puts the whole page in dark mode, remembered',
    dark.className === 'dark' && dark.stored === 'dark' && dark.checked === 'dark',
    JSON.stringify(dark),
  );

  await clickInStill('[data-theme-mode="system"]');
  const system = await page.evaluate(() => localStorage.getItem('theme'));
  check(
    'appearance: System forgets the choice and follows the system',
    system === null,
    `${system}`,
  );

  await page.evaluate(() => localStorage.removeItem('theme'));
  await page.reload({ waitUntil: 'networkidle' });
}

{
  await showVisual('tree');
  const tree = page.locator('[data-feature-panel="tree"] [data-tree]');
  const rails = () =>
    tree
      .locator('[data-tree-rails] > span')
      .evaluateAll((spans) => spans.map((span) => span.style.height));

  await page.mouse.move(4, 4);
  await page.waitForTimeout(200);
  const restingRails = await rails();

  // u5 is on another branch, so lighting it must change the rails.
  await tree.locator('[data-row-id="u5"]').hover();
  await page.waitForTimeout(450);

  const hoveredRails = await rails();
  check(
    'session tree: hovering a row moves the light',
    JSON.stringify(restingRails) !== JSON.stringify(hoveredRails),
    `${JSON.stringify(restingRails)} -> ${JSON.stringify(hoveredRails)}`,
  );

  const preview = await tree.evaluate((node) => {
    const card = node.querySelector('[data-tree-preview]');
    const time = card.querySelector('[data-tree-preview-time]');
    const row = node.querySelector('[data-row-id="u5"]');
    return {
      open: card.dataset.open,
      opacity: getComputedStyle(card).opacity,
      time: time.textContent.trim(),
      rowTime: row.querySelector('[data-tree-row-time]').textContent.trim(),
      body: card.querySelector('[data-tree-preview-body]').textContent.trim().length,
    };
  });
  check(
    'session tree: hovering opens the preview, drawn and about that row',
    preview.open === 'true' &&
      preview.opacity === '1' &&
      preview.body > 0 &&
      preview.time === preview.rowTime,
    JSON.stringify(preview),
  );

  await tree.locator('[data-row-id="u2"]').click();
  await page.waitForTimeout(120);
  const currentId = await tree
    .locator('[data-tree-row][data-current="true"]')
    .getAttribute('data-row-id');
  const chipCount = await tree.locator('.tree-row-chip:visible').count();
  check(
    'session tree: clicking moves the session',
    currentId === 'u2' && chipCount === 1,
    `current=${currentId} chips=${chipCount}`,
  );

  await page.mouse.move(4, 4);
}

{
  await showVisual('terminal');
  const tabs = page.locator('[data-feature-panel="terminal"] [data-terminal-tab]');
  await tabs.nth(1).click();
  const state = await tabs.evaluateAll((nodes) =>
    nodes.map((node) => ({
      tab: node.dataset.terminalTab,
      // Radix's `data-state` is what the tab's classes read.
      active: String(node.dataset.state === 'active'),
    })),
  );
  check(
    'terminal: clicking a tab activates it and only it',
    state[1].active === 'true' && state[0].active === 'false',
    JSON.stringify(state),
  );
}

{
  const structure = await page.evaluate(() => ({
    mains: document.querySelectorAll('main').length,
    inWindows: document.querySelectorAll('[data-window-canvas] main').length,
    features: document.querySelector('header nav a')?.getAttribute('href'),
    githubName: document.querySelector('header a[aria-label="GitHub"]') !== null,
  }));
  check(
    'structure: the page has one main region, and the windows have none',
    structure.mains === 1 && structure.inWindows === 0,
    JSON.stringify(structure),
  );
  check(
    'structure: Features works from any page, and the GitHub link has a name',
    structure.features === '/#features' && structure.githubName,
    JSON.stringify({ features: structure.features, githubName: structure.githubName }),
  );

  // The app prefixes a command with its tool name, `$` only for bash (toolDisplay.ts).
  const home = await readFile(join(ROOT, 'index.html'), 'utf8');
  const strayPrefixes = ['$ read', '$ edit', '$ write', '→'].filter((needle) =>
    home.includes(needle),
  );
  check(
    'tool cards: no command wears a prefix the app does not use',
    strayPrefixes.length === 0,
    JSON.stringify(strayPrefixes),
  );

  const notFound = await readFile(join(ROOT, '404.html'), 'utf8');
  check(
    'structure: the 404 names no canonical URL and asks not to be indexed',
    !notFound.includes('rel="canonical"') && notFound.includes('name="robots" content="noindex"'),
    `canonical=${notFound.includes('rel="canonical"')} noindex=${notFound.includes('name="robots" content="noindex"')}`,
  );
}

{
  // Written out to assert the shipped shape: `latest/download`, no version, so a new
  // release needs no rebuild and visitors need no API lookup.
  const EXPECTED_DOWNLOAD_URL =
    'https://github.com/whycatdothis/pigi/releases/latest/download/pigi-arm64.dmg';

  const links = await page.locator('[data-download-link]').evaluateAll((nodes) =>
    nodes.map((node) => ({
      href: node.getAttribute('href'),
      event: node.dataset.umamiEvent ?? null,
    })),
  );

  check(
    'download: every button on the page points at the latest arm64 DMG',
    links.length === 3 && links.every((link) => link.href === EXPECTED_DOWNLOAD_URL),
    JSON.stringify(links.map((link) => link.href)),
  );
  check(
    'download: the header, the hero and the closing each carry one',
    (await page.locator('header [data-download-link]').count()) === 1 &&
      (await page.locator('main > section:first-of-type [data-download-link]').count()) === 1 &&
      (await page.locator('main > section:last-of-type [data-download-link]').count()) === 1,
    `total=${links.length}`,
  );
  check(
    'download: the click carries its event name in the markup',
    links.every((link) => link.event === 'download-release'),
    JSON.stringify(links.map((link) => link.event)),
  );
  check(
    'download: the page asks the releases API for nothing',
    releaseApiRequests.length === 0,
    JSON.stringify(releaseApiRequests),
  );

  const readButton = (selector) =>
    page.evaluate((target) => {
      const button = document.querySelector(target);
      return button === null
        ? null
        : {
            label: button.textContent.replace(/\s+/g, ' ').trim(),
            href: button.getAttribute('href'),
            icons: button.querySelectorAll('svg').length,
          };
    }, selector);
  const hero = await readButton('main > section:first-of-type a[data-download-link]');
  check(
    'download: the hero carries the primary button, for macOS',
    hero !== null &&
      hero.label === 'Download for macOS' &&
      hero.icons === 1 &&
      hero.href === EXPECTED_DOWNLOAD_URL,
    JSON.stringify(hero),
  );
  const closing = await readButton('main > section:last-of-type a[data-download-link]');
  check(
    'download: the closing repeats the primary button with the same words',
    closing !== null && closing.label === 'Download for macOS' && closing.icons === 1,
    JSON.stringify(closing),
  );
}

{
  // Regression: after a wide load, initWindowFits measured the already-scaled rect and
  // scaled it again, reserving 341px for a 402px window.
  const resized = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await resized.goto(`http://localhost:${port}/`, { waitUntil: 'networkidle' });
  await resized.setViewportSize({ width: 390, height: 844 });
  await resized.waitForTimeout(600);
  const fits = await resized.evaluate(() =>
    [...document.querySelectorAll('[data-window-fit]')].map((fit) => ({
      reserved: Math.round(fit.getBoundingClientRect().height),
      drawn: Math.round(fit.querySelector('[data-window-canvas]').getBoundingClientRect().height),
    })),
  );
  const worstReserve = fits.reduce(
    (worst, fit) => Math.max(worst, Math.abs(fit.reserved - fit.drawn)),
    0,
  );
  check(
    'fit: a window narrowed after a wide load still reserves what it draws',
    fits.length > 0 && worstReserve <= 2,
    `worst ${worstReserve}px over ${fits.length} windows`,
  );
  await resized.close();
}

{
  // Without the script a crop cannot be scaled out of its window, so the frame keeps
  // the CSS aspect ratio it was built with and the whole window is still drawn inside.
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    javaScriptEnabled: false,
  });
  const stillPage = await context.newPage();
  await stillPage.goto(`http://localhost:${port}/`, { waitUntil: 'load' });
  const withoutScript = await stillPage.evaluate(() => ({
    claim: {
      title: document.querySelector('[data-feature-claim]')?.textContent.trim() ?? '',
      reserved: Math.round(
        document.querySelector('#features .detail-frame')?.getBoundingClientRect().height ?? 0,
      ),
    },
    sections: [...document.querySelectorAll('[data-feature-row]')].map((row) => ({
      id: row.dataset.featureRow,
      title: row.querySelector('h3')?.textContent.trim() ?? '',
      body: row.querySelector('.feature-body')?.textContent.trim() ?? '',
      window: row.querySelector('[data-feature-panel] [data-window-fit]') !== null,
      reserved: Math.round(
        row
          .querySelector('.detail-frame, [data-feature-panel] [data-window-fit]')
          ?.getBoundingClientRect().height ?? 0,
      ),
    })),
  }));
  check(
    'features: without the script every section still draws its window, its title and its copy',
    withoutScript.claim.title === 'Your pi, unchanged.' &&
      withoutScript.claim.reserved > 100 &&
      withoutScript.sections.length === SECTIONS.length &&
      withoutScript.sections.every(
        (section) =>
          section.window && section.title !== '' && section.body !== '' && section.reserved > 100,
      ),
    JSON.stringify(withoutScript.sections.map((section) => [section.id, section.reserved])),
  );
  await context.close();
}

{
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await phone.goto(`http://localhost:${port}/`, { waitUntil: 'networkidle' });

  const measured = await phone.evaluate(() => {
    const round = (value) => Math.round(value);
    const hero = document.querySelector('main > section:first-of-type [data-window-fit]');
    const heroBox = hero.getBoundingClientRect();
    const heroCanvas = hero.querySelector('[data-window-canvas]');
    const visuals = [...document.querySelectorAll('[data-feature-panel]')].map((panel) => {
      const frame = panel.querySelector('.detail-frame');
      const fit = panel.querySelector('[data-window-fit]');
      if (frame !== null) {
        const box = frame.querySelector('[data-detail-box]').getBoundingClientRect();
        const frameBox = frame.getBoundingClientRect();
        return {
          id: panel.dataset.featurePanel,
          kind: 'crop',
          fills: Math.abs(box.width - frameBox.width) <= 1,
          inside: box.left >= frameBox.left - 1 && box.right <= frameBox.right + 1,
        };
      }
      const fitBox = fit.getBoundingClientRect();
      return {
        id: panel.dataset.featurePanel,
        kind: 'window',
        fills: true,
        inside:
          fitBox.height < 700 && fit.querySelector('[data-window-canvas]').style.transform !== '',
      };
    });
    return {
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      heroScale: Number((heroBox.width / 680).toFixed(3)),
      heroScaled: getComputedStyle(heroCanvas).transform !== 'none',
      heroHeight: round(heroBox.height),
      visuals,
    };
  });

  check(
    'phone: the page never scrolls sideways',
    measured.overflow === 0,
    `overflow ${measured.overflow}px`,
  );
  check(
    "phone: the hero window is the app's 680px minimum, scaled to the column",
    measured.heroScaled &&
      measured.heroScale > 0.4 &&
      measured.heroScale < 0.6 &&
      Math.abs(measured.heroHeight - Math.round(800 * measured.heroScale)) <= 2,
    JSON.stringify({ scale: measured.heroScale, height: measured.heroHeight }),
  );
  check(
    'phone: every crop fills its frame and every window is scaled to the column',
    measured.visuals.length === VISUAL_IDS.length &&
      measured.visuals.every((visual) => visual.fills && visual.inside),
    JSON.stringify(measured.visuals.filter((visual) => !visual.fills || !visual.inside)),
  );

  const tablet = await browser.newPage({ viewport: { width: 768, height: 900 } });
  await tablet.goto(`http://localhost:${port}/`, { waitUntil: 'networkidle' });
  const stacked = await tablet.evaluate(() => {
    const sections = [...document.querySelectorAll('[data-feature-row]')].map((row) => {
      const copy = row.querySelector('.feature-copy').getBoundingClientRect();
      const visual = row.querySelector('.feature-visual').getBoundingClientRect();
      return {
        id: row.dataset.featureRow,
        copyAbove: copy.bottom <= visual.top,
        visualWidth: Math.round(visual.width),
      };
    });
    return {
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      sections,
    };
  });
  check(
    'tablet: the copy stacks over its visual, and the visual keeps one column',
    stacked.overflow === 0 &&
      stacked.sections.every((section) => section.copyAbove && section.visualWidth <= 760),
    JSON.stringify(stacked.sections),
  );

  const mid = await browser.newPage({ viewport: { width: 1024, height: 900 } });
  await mid.goto(`http://localhost:${port}/`, { waitUntil: 'networkidle' });
  const between = await mid.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    sections: [...document.querySelectorAll('[data-feature-row]')].map((row) => {
      const copy = row.querySelector('.feature-copy').getBoundingClientRect();
      const visual = row.querySelector('.feature-visual').getBoundingClientRect();
      return { id: row.dataset.featureRow, copyAbove: copy.bottom <= visual.top };
    }),
  }));
  check(
    'tablet 1024: the copy still stacks over its visual',
    between.overflow === 0 && between.sections.every((section) => section.copyAbove),
    JSON.stringify(between.sections),
  );
  await mid.close();

  const wide = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await wide.goto(`http://localhost:${port}/`, { waitUntil: 'networkidle' });
  const sideBySide = await wide.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    sections: [...document.querySelectorAll('[data-feature-row]')].map((row, index) => {
      const copy = row.querySelector('.feature-copy').getBoundingClientRect();
      const visual = row.querySelector('.feature-visual').getBoundingClientRect();
      const frame = row.querySelector('.detail-frame');
      const fit = row.querySelector('[data-feature-panel] [data-window-fit]');
      return {
        id: row.dataset.featureRow,
        beside: copy.right <= visual.left + 1 || visual.right <= copy.left + 1,
        visualLeft: visual.left < copy.left,
        flipped: index % 2 === 1,
        width: Math.round(visual.width),
        fits: frame
          ? Math.abs(
              frame.querySelector('[data-detail-box]').getBoundingClientRect().width -
                frame.getBoundingClientRect().width,
            ) <= 1
          : fit !== null && fit.getBoundingClientRect().height === 800,
      };
    }),
  }));
  check(
    'desktop 1280: the copy sits beside its visual, alternating sides, and both fit',
    sideBySide.overflow === 0 &&
      sideBySide.sections.every(
        (section) =>
          section.beside &&
          section.flipped === section.visualLeft &&
          section.width > 600 &&
          section.fits,
      ),
    JSON.stringify(sideBySide.sections),
  );
  await wide.close();

  await phone.close();
  await tablet.close();
}

let failed = 0;
for (const result of results) {
  if (!result.passed) failed += 1;
  console.log(
    `${result.passed ? 'ok  ' : 'FAIL'}  ${result.name}${result.detail ? `  (${result.detail})` : ''}`,
  );
}
console.log(`\n${results.length - failed}/${results.length} passed`);

await browser.close();
server.close();
process.exit(failed === 0 ? 0 : 1);
