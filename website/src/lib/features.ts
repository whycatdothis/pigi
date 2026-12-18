export interface FeatureStill {
  // The id the showcase's window and tab are keyed by.
  id: string;
  label: string;
}

export interface FeatureStep {
  id: string;
  title: string;
  // Rendered with set:html; trusted copy, never user input.
  body: string[];
  stills: readonly FeatureStill[];
}

// Order must match the windows in FeatureShowcase.astro.
export const FEATURE_STEPS: readonly FeatureStep[] = [
  {
    id: 'pi',
    title: 'Your pi, unchanged.',
    body: [
      'It is the pi you already have. Models, skills, extensions and sessions are the ones already on the machine, read from pi’s own configuration and session directory — no import step, no second setup, nothing to keep in sync.',
      'The composer is the same slash menu: commands and skills are one keystroke away, and <span class="mono">/reload</span> says in the app’s own words what it reads.',
    ],
    stills: [{ id: 'pi', label: 'Slash commands' }],
  },
  {
    id: 'yours',
    title: 'Make it yours.',
    body: [
      'Light, dark or the system’s, named themes from GitHub to Catppuccin, eight accents, your own colours with a contrast floor, fonts and code themes. The still is live: pick a mode, a theme or an accent and this whole page follows, coloured by the app’s own code.',
      'One transcript, three densities — Minimal keeps the timer and the answer, Compact folds consecutive read-only calls into one line, and Show All is the native pi log. Packages adds extensions, skills, prompts and themes from the pi catalog without the terminal, and an install reaches open sessions without a restart.',
    ],
    stills: [
      { id: 'appearance', label: 'Appearance' },
      { id: 'views', label: 'View modes' },
      { id: 'packages', label: 'Packages' },
    ],
  },
  {
    id: 'project',
    title: 'The project, beside the chat.',
    body: [
      '<span class="mono">⌘2</span> opens the tree with each file’s own icon, <span class="mono">⌘P</span> finds a file by name, and a file opens as highlighted source with line numbers or, for markdown, the rendered page. <span class="mono">⌘3</span> shows what the agent changed — staged and unstaged, a diff against main or any ref, unified or side by side — and follows it as it edits.',
      'Point at the exact words: select text in a reply, a file or a diff and press <span class="mono">Q</span> — the passage goes to the quotes panel with your comment, and from a file with its path and lines. Collect a few, add a global comment, send them as one message.',
    ],
    stills: [
      { id: 'files', label: 'Files' },
      { id: 'git', label: 'Git' },
      { id: 'quote', label: 'Quote' },
    ],
  },
  {
    id: 'branch',
    title: 'Sessions that branch.',
    body: [
      'Forking copies the conversation up to any message into a chat of its own, with the same model and thinking level; the original stays where it was, and the fork is listed beneath it. Going back moves the session — nothing is deleted and nothing has to be summarised, every branch is still in the tree.',
      'Hand a task to a second session. Agents inside pigi get a <span class="mono">pigi</span> command: <span class="mono">pigi subagent --wait "…"</span> runs the task in a fresh child session with the same model and returns its reply. Children gather in one row under their parent, so you can open one and watch it work.',
    ],
    stills: [
      { id: 'fork', label: 'Fork' },
      { id: 'tree', label: 'Tree' },
      { id: 'subagents', label: 'Subagents' },
    ],
  },
  {
    id: 'flow',
    title: 'One keystroke away.',
    body: [
      '<span class="mono">⌘J</span> opens a real terminal along the bottom, already in the project the agent is working in: run the test it just broke without leaving the conversation. Every session is one line away — one field over all of pigi, in every project, on <span class="mono">Ctrl + R</span>, with the letters you typed marked in the titles.',
      'A long session is not a loading screen. Sessions open as fast as the window does, parsed in their own process and drawn as a windowed list that measures a row once — and the minimap takes you anywhere in it.',
    ],
    stills: [
      { id: 'terminal', label: 'Terminal' },
      { id: 'switcher', label: 'Session switcher' },
      { id: 'switch', label: 'Instant switch' },
    ],
  },
];
