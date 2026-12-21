/**
 * What the page claims, and the window region each claim is shown with.
 *
 * A card never shows a whole window. Its `crop` is the region it is about —
 * x, y, width, height in the still's own window coordinates — scaled into the
 * card by `initDetailCrops` (`src/scripts/interactions.ts`).
 */
export interface FeatureCrop {
  /** Logical pixels inside the still's window: left, top, width, height. */
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FeatureCard {
  // The id the card's window is keyed by.
  id: string;
  title: string;
  // Rendered with set:html; trusted copy, never user input.
  copy: string;
  crop: FeatureCrop;
  /** The window the crop is taken from; the app's minimum window unless set. */
  canvas?: number;
  /** A region narrower than the card is zoomed no further than this. */
  maxScale?: number;
}

export interface FeatureSection {
  id: string;
  title: string;
  body: string;
  cards: readonly FeatureCard[];
}

// Order must match the windows in FeatureShowcase.astro.
export const FEATURE_SECTIONS: readonly FeatureSection[] = [
  {
    id: 'pi',
    title: 'Your pi, unchanged.',
    body: 'Models, skills, extensions and sessions are the ones already on your machine, read from pi’s own configuration and session directory — no import step, no second setup, nothing to keep in sync.',
    cards: [
      {
        id: 'pi',
        title: 'The same composer',
        copy: 'The slash menu is pi’s own: commands, skills and extensions one keystroke away, and <span class="mono">/reload</span> says in the app’s words what it reads.',
        crop: { x: 246, y: 372, width: 433, height: 428 },
      },
    ],
  },
  {
    id: 'yours',
    title: 'Make it yours.',
    body: 'Light, dark or the system’s, named themes from GitHub to Catppuccin, eight accents and your own colours with a contrast floor. The card is live: pick a mode, a theme or an accent and this whole page follows, coloured by the app’s own code.',
    cards: [
      {
        id: 'appearance',
        title: 'Appearance',
        copy: 'Colours, contrast, fonts and code themes. The mode, theme and accent controls are the app’s own, running here.',
        crop: { x: 246, y: 110, width: 433, height: 462 },
      },
      {
        id: 'views',
        title: 'View modes',
        copy: 'Minimal keeps the timer and the answer, Compact folds read-only calls into one line, Show All is pi’s native log.',
        crop: { x: 244, y: 0, width: 516, height: 340 },
        canvas: 760,
      },
      {
        id: 'packages',
        title: 'Packages',
        copy: 'Extensions, skills, prompts and themes from the pi catalog, without the terminal.',
        crop: { x: 244, y: 50, width: 436, height: 332 },
      },
    ],
  },
  {
    id: 'project',
    title: 'The project, beside the chat.',
    body: '<span class="mono">⌘2</span> opens the tree, <span class="mono">⌘3</span> shows what the agent changed, and <span class="mono">Q</span> quotes any passage — the project is a keystroke away from the conversation.',
    cards: [
      {
        id: 'files',
        title: 'Files',
        copy: 'Each file with its own icon; the viewer swaps between highlighted source and the rendered page.',
        crop: { x: 0, y: 0, width: 680, height: 330 },
      },
      {
        id: 'git',
        title: 'Git',
        copy: 'Staged and unstaged, a diff against main or any ref, unified or side by side — following the agent as it edits.',
        crop: { x: 244, y: 36, width: 436, height: 360 },
      },
      {
        id: 'quote',
        title: 'Quotes',
        copy: 'Select text in a reply, a file or a diff and press <span class="mono">Q</span>: it lands in the panel with your comment, and the batch goes out as one message.',
        crop: { x: 880, y: 0, width: 320, height: 296 },
        canvas: 1200,
      },
    ],
  },
  {
    id: 'branch',
    title: 'Sessions that branch.',
    body: 'Forking copies the conversation up to any message into a chat of its own. Going back moves the session — nothing is deleted, and every branch is still in the tree.',
    cards: [
      {
        id: 'fork',
        title: 'Fork',
        copy: 'Fork from any message: the original stays where it was, and the fork is listed beneath it.',
        crop: { x: 246, y: 466, width: 433, height: 174 },
      },
      {
        id: 'tree',
        title: 'Session tree',
        copy: 'Every branch in one dialog — hover a row to read it, click to go back.',
        crop: { x: 250, y: 80, width: 424, height: 404 },
      },
      {
        id: 'subagents',
        title: 'Subagents',
        copy: 'Agents get a <span class="mono">pigi subagent</span> command that runs the task in a child session and brings the reply back.',
        crop: { x: 246, y: 360, width: 433, height: 260 },
      },
    ],
  },
  {
    id: 'flow',
    title: 'One keystroke away.',
    body: '<span class="mono">⌘J</span> opens a real terminal in the project the agent is working in, every session is one field away, and the minimap takes you anywhere in a long one.',
    cards: [
      {
        id: 'terminal',
        title: 'Terminal',
        copy: 'A terminal along the bottom, already in the project’s directory: run the test the agent just broke without leaving the conversation.',
        crop: { x: 244, y: 520, width: 436, height: 280 },
      },
      {
        id: 'switcher',
        title: 'Session switcher',
        copy: '<span class="mono">Ctrl + R</span> opens one field over every session in every project, with the letters you typed marked in the titles.',
        crop: { x: 244, y: 0, width: 436, height: 273 },
      },
      {
        id: 'minimap',
        title: 'Minimap',
        copy: 'Long sessions open as fast as the window does: one bar per message beside the transcript, and a click jumps anywhere.',
        crop: { x: 246, y: 195, width: 433, height: 370 },
      },
    ],
  },
];
