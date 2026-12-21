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

// Must match the rows and stills in src/lib/features.ts.
const ROW_COUNT = 5;
const STILL_IDS = [
  'pi',
  'appearance',
  'views',
  'packages',
  'files',
  'git',
  'quote',
  'fork',
  'tree',
  'subagents',
  'terminal',
  'switcher',
  'minimap',
];

const results = [];
function check(name, passed, detail = '') {
  results.push({ name, passed, detail });
}

// Scrolls a card into view so its timers and hover targets are on screen.
async function showStill(id) {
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
  const expectedRows = [
    { id: 'pi', cards: ['pi'] },
    { id: 'yours', cards: ['appearance', 'views', 'packages'] },
    { id: 'project', cards: ['files', 'git', 'quote'] },
    { id: 'branch', cards: ['fork', 'tree', 'subagents'] },
    { id: 'flow', cards: ['terminal', 'switcher', 'minimap'] },
  ];
  const readShowcase = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('[data-feature-row]')].map((row) => ({
        id: row.dataset.featureRow,
        cards: [...row.querySelectorAll('[data-feature-panel]')].map(
          (panel) => panel.dataset.featurePanel,
        ),
      })),
    );

  const atLoad = await readShowcase();
  check(
    'features: five sections carry all thirteen cards, in order',
    atLoad.length === ROW_COUNT && JSON.stringify(atLoad) === JSON.stringify(expectedRows),
    JSON.stringify(atLoad),
  );
  check(
    'features: every card id the tests use exists, once',
    STILL_IDS.every(
      (id) => atLoad.flatMap((row) => row.cards).filter((card) => card === id).length === 1,
    ),
    JSON.stringify(atLoad.flatMap((row) => row.cards)),
  );

  const layout = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    sections: [...document.querySelectorAll('[data-feature-row]')].map((row) => {
      const [copy, ...cards] = [...row.children].map((child) => child.getBoundingClientRect());
      return {
        id: row.dataset.featureRow,
        copyWidth: Math.round(copy.width),
        cardWidth: Math.round(cards[0].width),
        cards: cards.length,
        copyBesideFirstCard: cards[0].left >= copy.right - 1,
        paired: cards.length === 1 || cards[1].left <= cards[0].left + 1,
        cardsAligned: cards.every((card) => Math.abs(card.width - cards[0].width) <= 1),
      };
    }),
  }));
  check(
    'features: the copy sits beside the first card, the cards paired in one column each',
    layout.overflow === 0 &&
      layout.sections.every(
        (section) =>
          section.copyBesideFirstCard &&
          section.paired &&
          section.cardsAligned &&
          Math.abs(section.cardWidth - section.copyWidth) <= 1 &&
          section.cardWidth > 500,
      ),
    JSON.stringify(layout),
  );

  const crops = await page.evaluate(() =>
    [...document.querySelectorAll('[data-feature-panel]')].map((panel) => {
      const frame = panel.querySelector('.detail-frame');
      const box = panel.querySelector('[data-detail-box]');
      const canvas = panel.querySelector('[data-detail-canvas]');
      const [, , width, height] = frame.dataset.detailCrop.split(' ').map(Number);
      const frameBox = frame.getBoundingClientRect();
      const boxBox = box.getBoundingClientRect();
      return {
        id: panel.dataset.featurePanel,
        ready: frame.dataset.cropReady === 'true',
        inside:
          boxBox.left >= frameBox.left - 1 &&
          boxBox.right <= frameBox.right + 1 &&
          boxBox.top >= frameBox.top - 1 &&
          boxBox.bottom <= frameBox.bottom + 1,
        scaled: getComputedStyle(canvas).transform !== 'none',
        canvasWidth: canvas.offsetWidth,
        region: width < canvas.offsetWidth || height < 800,
        frameHeight: Math.round(frameBox.height),
        boxHeight: Math.round(boxBox.height),
      };
    }),
  );
  check(
    'features: every card clips a scaled crop of its window to the crop box',
    crops.every(
      (crop) =>
        crop.ready &&
        crop.inside &&
        crop.scaled &&
        crop.canvasWidth >= 680 &&
        Math.abs(crop.frameHeight - crop.boxHeight) <= 1,
    ),
    JSON.stringify(crops),
  );
  check(
    'features: no card is a whole app window — every one is a region of it',
    crops.length === STILL_IDS.length && crops.every((crop) => crop.region),
    JSON.stringify(crops.map((crop) => [crop.id, crop.region])),
  );

  await showStill('views');
  const shown = await page.evaluate(
    () =>
      [...document.querySelectorAll('[data-feature-panel]')].filter(
        (panel) => getComputedStyle(panel).visibility !== 'hidden',
      ).length,
  );
  check(
    'features: every card is on the page at once, nothing hidden behind a tab',
    shown === STILL_IDS.length,
    `shown=${shown}`,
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
        forks: rows
          .filter((row) => row.querySelector('[data-lineage-depth]') !== null)
          .map((row) => row.dataset.sidebarRow),
      };
    }),
  );
  const withoutList = lists.filter((list) => list.count === 0).map((list) => list.title);
  check(
    'sidebar: only Files, Git and Settings draw a sidebar of their own',
    JSON.stringify(withoutList.toSorted()) ===
      JSON.stringify([
        'Appearance',
        'Copy file names from the Files tab',
        'Copy file names from the Files tab',
      ]),
    JSON.stringify(withoutList),
  );

  const packagesList = lists.find((list) => list.title === 'Packages');
  check(
    'sidebar: the Packages page selects no session',
    packagesList?.count === 3 && packagesList.selected.length === 0,
    JSON.stringify(packagesList),
  );

  const sessionLists = lists.filter((list) => list.count > 0 && list.title !== 'Packages');
  const isSubagentList = (list) => list.forks.some((title) => title.includes('subagents'));
  check(
    'sidebar: every session window lists three rows, its open session selected',
    sessionLists.length > 0 &&
      sessionLists.every(
        (list) =>
          list.count === (isSubagentList(list) ? 5 : 3) &&
          list.selected.length === 1 &&
          list.selected[0] === list.title,
      ),
    JSON.stringify(sessionLists.map((list) => [list.title, list.count, list.selected])),
  );

  const forkLists = sessionLists.filter((list) => !isSubagentList(list));
  check(
    'sidebar: the fork is listed under the session it came from',
    forkLists.length > 0 && forkLists.every((list) => list.forks.length === 1),
    JSON.stringify(forkLists.map((list) => list.forks)),
  );
  const subagentList = sessionLists.find(isSubagentList);
  check(
    'sidebar: the subagents fold under their session, two of them',
    subagentList?.forks.length === 3,
    JSON.stringify(subagentList?.forks),
  );
}

{
  // Hold the 1.5s cycle (reduced motion) so the checks are deterministic; cycling is
  // checked once below. Reload first: tabs clicked in other rows are outside clicks.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload({ waitUntil: 'networkidle' });
  await showStill('views');
  const root = page.locator('[data-view-modes]');
  const menu = root.locator('[data-view-mode-menu]');

  const initial = await root.getAttribute('data-active');
  check('view modes: opens on Compact', initial === 'compact', String(initial));
  check(
    'view modes: the menu ships open, on the checked item',
    (await menu.getAttribute('data-open')) === 'true',
    String(await menu.getAttribute('data-open')),
  );

  // A click on the page, or in another card, is a click outside this still: the open
  // menu closes and does not reopen; the toolbar trigger opens it again.
  await page.click('[data-feature-panel="terminal"] .feature-card-title');
  const closedByOtherCard = await menu.getAttribute('data-open');
  await page.click('[data-view-modes] [data-view-menu-trigger]');
  const reopenedByTrigger = await menu.getAttribute('data-open');
  check(
    'view modes: a click outside the card closes the menu, and the trigger reopens it',
    closedByOtherCard === 'false' && reopenedByTrigger === 'true',
    `otherCard=${closedByOtherCard} reopened=${reopenedByTrigger}`,
  );

  const density = () =>
    page.evaluate(() => {
      const window_ = document.querySelector('[data-view-modes]');
      const menu_ = window_.querySelector('[data-view-mode-menu]');
      const shown = [...window_.querySelectorAll('[data-view-panel]')]
        .filter((panel) => getComputedStyle(panel).display !== 'none')
        .map((panel) => panel.dataset.viewPanel);
      const ticked = [...menu_.querySelectorAll('[data-view-mode-button]')]
        .filter((button) =>
          [...button.querySelectorAll('svg')].some(
            (icon) => getComputedStyle(icon).visibility !== 'hidden',
          ),
        )
        .map((button) => button.dataset.viewModeButton);
      return { active: window_.dataset.active, shown, ticked, open: menu_.dataset.open };
    });

  await page.emulateMedia({ reducedMotion: null });
  await page.mouse.move(4, 4);
  const before = await density();
  await page.waitForTimeout(1700);
  const cycled = await density();
  check(
    'view modes: the still opens the next density on its own, and the check goes with it',
    before.active === 'compact' &&
      cycled.active !== before.active &&
      cycled.shown.length === 1 &&
      cycled.shown[0] === cycled.active &&
      cycled.ticked.length === 1 &&
      cycled.ticked[0] === cycled.active &&
      cycled.open === 'true',
    JSON.stringify({ before: before.active, cycled }),
  );

  // The row scrolled out of view: the still has nothing to animate.
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForTimeout(150);
  const beforeOffscreen = await density();
  await page.waitForTimeout(1700);
  const offscreen = await density();
  check(
    'view modes: the cycle pauses while the row is off screen',
    offscreen.active === beforeOffscreen.active,
    JSON.stringify({ before: beforeOffscreen.active, offscreen: offscreen.active }),
  );
  await page.locator('[data-feature-row="yours"]').scrollIntoViewIfNeeded();
  await page.emulateMedia({ reducedMotion: 'reduce' });

  const chooseMode = async (mode) => {
    if ((await menu.getAttribute('data-open')) !== 'true') {
      await page.click('[data-view-modes] [data-view-menu-trigger]');
    }
    await page.click(`[data-view-modes] [data-view-mode-button="${mode}"]`);
  };

  for (const mode of ['all', 'minimal', 'compact']) {
    await chooseMode(mode);
    const state = await page.evaluate(() => {
      const window = document.querySelector('[data-view-modes]');
      const menu = window.querySelector('[data-view-mode-menu]');
      const shown = [...window.querySelectorAll('[data-view-panel]')].filter(
        (panel) => getComputedStyle(panel).display !== 'none',
      );
      // The app's menu styles off `data-state`, so assert on that.
      const checked = [...menu.querySelectorAll('[data-view-mode-button]')]
        .filter((button) => button.dataset.state === 'checked')
        .map((button) => button.dataset.viewModeButton);
      const selected = [...menu.querySelectorAll('[data-view-mode-button]')].filter(
        (button) => button.getAttribute('aria-checked') === 'true',
      );
      // Count drawn ticks, not markup: an icon present only on the initially active item
      // passed every attribute check.
      const ticked = [...menu.querySelectorAll('[data-view-mode-button]')]
        .filter((button) =>
          [...button.querySelectorAll('svg')].some(
            (icon) => getComputedStyle(icon).visibility !== 'hidden',
          ),
        )
        .map((button) => button.dataset.viewModeButton);
      return {
        active: window.dataset.active,
        shown: shown.map((panel) => panel.dataset.viewPanel),
        checked,
        checkedCount: selected.length,
        ticked,
        menuOpen: menu.dataset.open,
      };
    });
    check(
      `view modes: choosing ${mode} shows that panel, checks that item, and closes the menu`,
      state.active === mode &&
        state.shown.length === 1 &&
        state.shown[0] === mode &&
        state.checked.length === 1 &&
        state.checked[0] === mode &&
        state.checkedCount === 1 &&
        state.ticked.length === 1 &&
        state.ticked[0] === mode &&
        state.menuOpen === 'false',
      JSON.stringify(state),
    );
  }

  await chooseMode('minimal');
  const timer = page.locator('[data-minimal-timer]');
  await timer.click();
  // Wait out the chevron's rotate transition.
  await page.waitForTimeout(250);
  const unfolded = await page.evaluate(() => {
    const turn = document.querySelector('[data-minimal-turn]');
    const button = turn.querySelector('[data-minimal-timer]');
    const chevron = button.querySelector('svg');
    const details = turn.lastElementChild;
    const collapsed = details.previousElementSibling;
    return {
      open: turn.dataset.details,
      expanded: button.getAttribute('aria-expanded'),
      chevron: getComputedStyle(chevron).rotate,
      details: getComputedStyle(details).display,
      collapsed: getComputedStyle(collapsed).display,
      entries: details.querySelectorAll('.markdown-body').length,
    };
  });
  check(
    'view modes: the minimal timer unfolds the turn, and the chevron turns with it',
    unfolded.open === 'true' &&
      unfolded.expanded === 'true' &&
      unfolded.chevron === '90deg' &&
      unfolded.details !== 'none' &&
      unfolded.collapsed === 'none' &&
      unfolded.entries > 0,
    JSON.stringify(unfolded),
  );

  await timer.click();
  await page.waitForTimeout(250);
  const folded = await page.evaluate(() => {
    const turn = document.querySelector('[data-minimal-turn]');
    const chevron = turn.querySelector('[data-minimal-timer] svg');
    return {
      open: turn.dataset.details,
      chevron: getComputedStyle(chevron).rotate,
      details: getComputedStyle(turn.lastElementChild).display,
      collapsed: getComputedStyle(turn.lastElementChild.previousElementSibling).display,
    };
  });
  check(
    'view modes: clicking the timer again folds the turn back',
    folded.open === 'false' &&
      folded.chevron !== '90deg' &&
      folded.details === 'none' &&
      folded.collapsed !== 'none',
    JSON.stringify(folded),
  );

  await chooseMode('minimal');
  const above = await page.evaluate(() => {
    const panel = [...document.querySelectorAll('[data-view-panel]')].find(
      (node) => getComputedStyle(node).display !== 'none',
    );
    const scroller = panel.querySelector('.overflow-y-auto');
    const first = scroller.firstElementChild.firstElementChild;
    return Math.round(first.getBoundingClientRect().top - scroller.getBoundingClientRect().top);
  });
  check('view modes: a short turn starts at the top', above <= 40, `gap=${above}px`);

  await page.emulateMedia({ reducedMotion: null });
  const settled = await density();
  await page.waitForTimeout(1700);
  const stillSettled = await density();
  check(
    'view modes: a density a reader picked is not taken away a second later',
    settled.active !== undefined && stillSettled.active === settled.active,
    JSON.stringify({ settled: settled.active, after: stillSettled.active }),
  );

  await page.click('[data-view-modes] [data-view-menu-trigger]');
  const reopened = await menu.getAttribute('data-open');
  await page.click('h1');
  const afterOutsideClick = await menu.getAttribute('data-open');
  check(
    'view modes: the button reopens the menu and an outside click closes it',
    reopened === 'true' && afterOutsideClick === 'false',
    `reopened=${reopened} afterOutsideClick=${afterOutsideClick}`,
  );
}

{
  await showStill('minimap');
  const scope = page.locator('[data-feature-panel="minimap"] [data-minimap-scope]');
  const litIndex = () =>
    scope
      .locator('[data-minimap-bar]')
      .evaluateAll((bars) => bars.findIndex((bar) => bar.style.backgroundColor.includes('accent')));

  const litCount = await scope
    .locator('[data-minimap-bar]')
    .evaluateAll(
      (bars) => bars.filter((bar) => bar.style.backgroundColor.includes('accent')).length,
    );
  check('minimap: exactly one bar is lit', litCount === 1, `lit=${litCount}`);

  await scope.locator('[data-minimap-scroll]').evaluate((node) => {
    node.scrollTop = 0;
  });
  await page.waitForTimeout(200);
  const atTop = await litIndex();
  check('minimap: scrolling to the top moves the light up', atTop === 0, `lit=${atTop}`);

  await scope.locator('[data-minimap-scroll]').evaluate((node) => {
    node.scrollTop = node.scrollHeight;
  });
  await page.waitForTimeout(200);
  const atBottom = await litIndex();
  check(
    'minimap: scrolling to the bottom moves it to the newest',
    atBottom === 7,
    `lit=${atBottom}`,
  );

  // `scrollIntoView` above also scrolled the page; take the baseline after it.
  const pageBefore = await page.evaluate(() => {
    window.scrollBy({ top: 30, behavior: 'instant' });
    return window.scrollY;
  });
  await page.waitForTimeout(150);
  await scope.locator('[data-minimap-bar]').nth(2).click();
  await page.waitForTimeout(700);
  const pageAfter = await page.evaluate(() => window.scrollY);
  check(
    'minimap: a bar moves the transcript, not the page',
    Math.abs(pageAfter - pageBefore) <= 2,
    `${Math.round(pageBefore)} -> ${Math.round(pageAfter)}`,
  );

  // Pointer off the strip: hover opens the list, which covers the bars.
  await page.mouse.move(4, 4);
  await page.waitForTimeout(500);

  await scope.locator('[data-minimap-scroll]').evaluate((node) => {
    node.scrollTop = node.scrollHeight;
  });
  await page.waitForTimeout(200);

  await scope.locator('[data-minimap]').hover();
  await page.waitForTimeout(400);
  const panelOpen = await scope.locator('[data-minimap-panel]').getAttribute('data-open');
  const panelVisible = await scope.locator('[data-minimap-panel]').isVisible();
  check(
    'minimap: hovering the strip opens the list',
    panelOpen === 'true' && panelVisible,
    `open=${panelOpen} visible=${panelVisible}`,
  );

  const litEntries = async () =>
    scope.evaluate((node) =>
      [...node.querySelectorAll('[data-minimap-entry]')]
        .map((entry, index) =>
          getComputedStyle(entry).backgroundColor === 'rgba(0, 0, 0, 0)' ? -1 : index,
        )
        .filter((index) => index >= 0),
    );
  check(
    'minimap: the list lights the entry the bars light',
    JSON.stringify(await litEntries()) === JSON.stringify([atBottom]),
    JSON.stringify(await litEntries()),
  );

  await scope.locator('[data-minimap-entry]').first().click();
  await page.waitForTimeout(800);
  // The transcript has top padding, so measure the first message, not scrollTop.
  const landed = await scope.evaluate((node) => {
    const scroller = node.querySelector('[data-minimap-scroll]');
    const message = scroller.querySelector('[data-message-index]');
    return Math.round(message.getBoundingClientRect().top - scroller.getBoundingClientRect().top);
  });
  check('minimap: clicking an entry jumps to that message', Math.abs(landed) <= 2, `${landed}px`);
  check(
    'minimap: the pick closes the list',
    (await scope.locator('[data-minimap-panel]').getAttribute('data-open')) === 'false',
    `open=${await scope.locator('[data-minimap-panel]').getAttribute('data-open')}`,
  );
  check(
    'minimap: the light follows the jump',
    JSON.stringify(await litEntries()) === JSON.stringify([await litIndex()]),
    JSON.stringify({ entries: await litEntries(), bar: await litIndex() }),
  );
  await page.emulateMedia({ reducedMotion: null });
}

{
  await showStill('tree');
  const tree = page.locator('[data-tree]');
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

  // Regressions: the card stayed at opacity 0, and kept the first row's time.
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

  await page.mouse.move(10, 10);
}

{
  await showStill('switcher');
  const switcher = page.locator('[data-session-switcher]');
  const visibleRows = () => switcher.locator('[data-switcher-row]:visible').count();

  const before = await visibleRows();
  check('switcher: starts with every session', before === 9, `visible=${before}`);

  await switcher.locator('[data-switcher-input]').fill('mmw');
  const after = await visibleRows();
  const marked = await switcher.locator('[data-switcher-title] mark').allTextContents();
  check(
    'switcher: a subsequence narrows the list and marks the letters',
    after === 1 && marked.join('').toLowerCase() === 'mmw',
    `visible=${after} marks=${JSON.stringify(marked)}`,
  );

  await switcher.locator('[data-switcher-input]').fill('zzz');
  const empty = await switcher.locator('[data-switcher-empty]').isVisible();
  check('switcher: no match shows the empty state', empty, String(empty));

  await switcher.locator('[data-switcher-input]').fill('');
  await switcher.locator('[data-switcher-input]').press('ArrowDown');
  const selectedTitle = await switcher
    .locator('[data-switcher-row][data-selected="true"]')
    .getAttribute('data-title');
  check(
    'switcher: the down arrow moves the selection',
    selectedTitle === 'Minimap widths while resizing',
    String(selectedTitle),
  );

  const announced = await switcher.evaluate((node) => {
    const input = node.querySelector('[data-switcher-input]');
    const selected = [...node.querySelectorAll('[data-switcher-row]')].filter(
      (row) => row.getAttribute('aria-selected') === 'true',
    );
    return {
      selected: selected.map((row) => row.dataset.title),
      activeDescendant: input.getAttribute('aria-activedescendant'),
      describesSelected: document.getElementById(input.getAttribute('aria-activedescendant') ?? '')
        ?.dataset.title,
      role: input.getAttribute('role'),
      expanded: input.getAttribute('aria-expanded'),
    };
  });
  check(
    'switcher: the selection the arrow key made is the one announced',
    JSON.stringify(announced.selected) === JSON.stringify(['Minimap widths while resizing']) &&
      announced.role === 'combobox' &&
      announced.expanded === 'true' &&
      announced.describesSelected === announced.selected[0],
    JSON.stringify(announced),
  );

  await switcher.locator('[data-switcher-input]').press('Enter');
  const taken = await switcher.getAttribute('data-selected-title');
  check(
    'switcher: enter takes the row it points at',
    taken === 'Minimap widths while resizing',
    String(taken),
  );

  await switcher.locator('[data-switcher-input]').press('Escape');
  const reset = await visibleRows();
  check('switcher: escape clears the query', reset === 9, `visible=${reset}`);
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
  // Click via `evaluate`: these controls live inside the stills, and a Playwright
  // click would scroll the row into view and move the pointer onto it.
  const clickIn = (id, selector) =>
    page.evaluate(
      ([stillId, target]) => {
        const panel = document.querySelector(`[data-feature-panel="${stillId}"]`);
        const element = panel?.querySelector(target);
        if (!(element instanceof HTMLElement)) return false;
        element.click();
        return true;
      },
      [id, selector],
    );

  await showStill('files');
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

  await showStill('quote');
  const before = await page.evaluate(
    () => document.querySelector('[data-quote-list]').children.length,
  );
  await clickIn('quote', '[data-quote-button]');
  const quoted = await page.evaluate(() => ({
    cards: document.querySelector('[data-quote-list]').children.length,
    count: document.querySelector('[data-quote-count]').textContent.trim(),
    last: document.querySelector('[data-quote-list]').lastElementChild?.textContent ?? '',
    button: document.querySelector('[data-quote-button]') !== null,
  }));
  check(
    'quote: the Quote button adds the selection to the panel and counts it',
    quoted.cards === before + 1 &&
      quoted.count === String(before + 1) &&
      quoted.last.includes('as well as on hover') &&
      !quoted.button,
    JSON.stringify(quoted),
  );

  await showStill('packages');
  await clickIn('packages', '[data-packages-tab="marketplace"]');
  const packages = await page.evaluate(() => {
    const root = document.querySelector('[data-packages]');
    return {
      tab: root.dataset.tab,
      popular: [...root.querySelectorAll('h2')].some(
        (heading) => heading.textContent.trim() === 'Popular' && heading.checkVisibility(),
      ),
      selected: root.querySelector('[data-packages-tab="marketplace"]').dataset.state,
    };
  });
  check(
    'packages: the Marketplace tab shows the catalog',
    packages.tab === 'marketplace' && packages.popular && packages.selected === 'active',
    JSON.stringify(packages),
  );
}

{
  await page.evaluate(() => localStorage.removeItem('theme'));
  await page.reload({ waitUntil: 'networkidle' });
  await showStill('appearance');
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
  await showStill('terminal');
  const tabs = page.locator('[data-terminal-tab]');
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
  // Without the script a card cannot be cropped, so its frame keeps the CSS aspect
  // ratio it was built with: the page still reads, and every card still holds its window.
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    javaScriptEnabled: false,
  });
  const stillPage = await context.newPage();
  await stillPage.goto(`http://localhost:${port}/`, { waitUntil: 'load' });
  const withoutScript = await stillPage.evaluate(() => ({
    cards: [...document.querySelectorAll('[data-feature-panel]')].map((panel) => {
      const frame = panel.querySelector('.detail-frame');
      return {
        id: panel.dataset.featurePanel,
        window: frame?.querySelector('[data-window-fit]') !== null,
        title: panel.querySelector('.feature-card-title')?.textContent.trim() ?? '',
        copy: panel.querySelector('.feature-card-copy')?.textContent.trim() ?? '',
        reserved: Math.round(frame.getBoundingClientRect().height),
      };
    }),
  }));
  check(
    'features: without the script every card still holds its window, its title and its copy',
    withoutScript.cards.length === STILL_IDS.length &&
      withoutScript.cards.every(
        (card) => card.window && card.title !== '' && card.copy !== '' && card.reserved > 100,
      ),
    JSON.stringify(withoutScript.cards.map((card) => [card.id, card.reserved])),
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
    const cards = [...document.querySelectorAll('[data-feature-panel]')].map((panel) => {
      const frame = panel.querySelector('.detail-frame');
      const box = panel.querySelector('[data-detail-box]');
      const frameBox = frame.getBoundingClientRect();
      const boxBox = box.getBoundingClientRect();
      return {
        id: panel.dataset.featurePanel,
        fills: Math.abs(boxBox.width - frameBox.width) <= 1,
        inside: boxBox.left >= frameBox.left - 1 && boxBox.right <= frameBox.right + 1,
      };
    });
    return {
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      heroScale: Number((heroBox.width / 680).toFixed(3)),
      heroScaled: getComputedStyle(heroCanvas).transform !== 'none',
      heroHeight: round(heroBox.height),
      cards,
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
    'phone: every card crop fills the card it sits in',
    measured.cards.length === STILL_IDS.length &&
      measured.cards.every((card) => card.fills && card.inside),
    JSON.stringify(measured.cards.filter((card) => !card.fills || !card.inside)),
  );

  const tablet = await browser.newPage({ viewport: { width: 768, height: 900 } });
  await tablet.goto(`http://localhost:${port}/`, { waitUntil: 'networkidle' });
  const stacked = await tablet.evaluate(() => {
    const sections = [...document.querySelectorAll('[data-feature-row]')].map((row) => {
      const [copy, ...cards] = [...row.children].map((child) => child.getBoundingClientRect());
      return {
        id: row.dataset.featureRow,
        copyAbove: cards.every((card) => copy.bottom <= card.top),
        cardColumns: new Set(cards.map((card) => Math.round(card.left))).size,
      };
    });
    return {
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      sections,
    };
  });
  check(
    'tablet: the copy stacks over the cards, and the cards share one column',
    stacked.overflow === 0 &&
      stacked.sections.every((section) => section.copyAbove && section.cardColumns === 1),
    JSON.stringify(stacked.sections),
  );

  for (const width of [1024, 1280]) {
    const mid = await browser.newPage({ viewport: { width, height: 900 } });
    await mid.goto(`http://localhost:${port}/`, { waitUntil: 'networkidle' });
    const measuredMid = await mid.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      sections: [...document.querySelectorAll('[data-feature-row]')].map((row) => {
        const [copy, ...cards] = [...row.children];
        const copyBox = copy.getBoundingClientRect();
        const cardBoxes = cards.map((card) => card.getBoundingClientRect());
        return {
          id: row.dataset.featureRow,
          beside: cardBoxes[0].left >= copyBox.right - 1,
          width: Math.round(cardBoxes[0].width),
          fitsCard: cards.every((card) => {
            const frame = card.querySelector('.detail-frame').getBoundingClientRect();
            const box = card.querySelector('[data-detail-box]').getBoundingClientRect();
            return (
              box.width <= frame.width + 1 &&
              box.left >= frame.left - 1 &&
              box.right <= frame.right + 1 &&
              Math.abs(box.height - frame.height) <= 1
            );
          }),
        };
      }),
      trigger: (() => {
        const button = document.querySelector(
          '[data-feature-panel="views"] [data-view-menu-trigger]',
        );
        return button !== null && button.checkVisibility({ visibilityProperty: true });
      })(),
      triggerInCrop: (() => {
        const panel = document.querySelector('[data-feature-panel="views"]');
        const button = panel.querySelector('[data-view-menu-trigger]').getBoundingClientRect();
        const frame = panel.querySelector('.detail-frame').getBoundingClientRect();
        return (
          button.left >= frame.left - 1 &&
          button.right <= frame.right + 1 &&
          button.top >= frame.top - 1 &&
          button.bottom <= frame.bottom + 1
        );
      })(),
    }));
    check(
      `mid-width ${width}: the copy sits beside two card columns, each crop inside its card`,
      measuredMid.overflow === 0 &&
        measuredMid.sections.every(
          (section) => section.beside && section.width > 400 && section.fitsCard,
        ) &&
        measuredMid.trigger &&
        measuredMid.triggerInCrop,
      JSON.stringify({
        trigger: measuredMid.trigger,
        triggerInCrop: measuredMid.triggerInCrop,
        section: measuredMid.sections[1],
      }),
    );
    await mid.close();
  }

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
