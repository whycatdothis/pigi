import type { Turn } from '../components/demos/Transcript.astro';

export const heroTurns: Turn[] = [
  {
    user: 'the tree header overlaps the row underneath',
    time: '13:52',
    thinking:
      'The band is sticky and zero-height, so it paints over the row instead of taking its space.',
    tool: {
      prefix: 'read',
      command: 'src/renderer/src/components/sessionTree/SessionTreePinnedBand.tsx',
      output: [
        '164      <div className="sticky top-0 z-20 h-0" aria-hidden="true" data-testid="session-tree-pinned">',
      ],
      duration: '0.1s',
    },
    reply:
      'It paints over the row instead of moving it: the band is an overlay, and nothing reserves its height.',
  },
  {
    user: 'reserve it then',
    time: '13:58',
    tool: {
      prefix: 'edit',
      command: 'src/renderer/src/components/sessionTree/SessionTreePinnedBand.tsx',
      diff: [
        { type: 'remove', number: 164, content: '  className="sticky top-0 z-20 h-0"' },
        {
          type: 'add',
          number: 164,
          content: '  className="sticky top-0 z-20 h-[var(--pinned-band)]"',
        },
      ],
      duration: '0.4s',
    },
    reply:
      'The band holds its own height now, so the rows move up by exactly that much while one is pinned.',
    last: true,
  },
];

export const builderTurns: Turn[] = [
  {
    user: 'the release DMG has been unsigned since the electron-builder bump',
    time: '09:05',
    thinking:
      'Notarizing is on and signing is not, so an unsigned bundle goes out for notarization and comes back. The config names no certificate, and never did.',
    tool: {
      command: "rg -n 'identity|notarize' electron-builder.yml",
      output: ['39   notarize: true'],
      duration: '0.1s',
    },
    reply:
      'The config asks for notarization and names no identity, so the certificate has to arrive from the release job. Nothing there exports one.',
  },
  {
    user: 'pin the version that reads the identity from the environment',
    time: '09:12',
    tool: {
      command: 'npm view electron-builder version',
      output: ['26.0.12'],
      duration: '0.4s',
    },
    reply:
      'Pinned to 26.0.12, and left the version in the release skill so the next bump checks it before tagging.',
  },
  {
    user: 'is the DMG reproducible from this commit',
    time: '09:18',
    tool: { command: 'git status --short', output: [], duration: '0.1s' },
    reply: 'Clean tree, and the lockfile is the one the tag will build from.',
    last: true,
  },
];

export const forkTurns: Turn[] = [
  {
    user: 'the release DMG has been unsigned since the electron-builder bump',
    time: '09:05',
    reply:
      'The config asks for notarization and names no identity, so the certificate has to arrive from the release job.',
  },
  {
    user: 'pin the version that reads the identity from the environment',
    time: '09:12',
    actionTooltip: { on: 'user', action: 'fork', label: 'Fork this msg in new session' },
    last: true,
  },
];

export const treeTurns: Turn[] = [
  {
    user: 'Add a minimap to the transcript',
    time: '09:12',
    thinking: 'One bar per user message, sized by how long the message is.',
    tool: {
      prefix: 'read',
      command: 'src/components/transcript/UserMessageMiniMap.tsx',
      output: ['78   const [maxLineWidth, setMaxLineWidth] = useState('],
      duration: '0.1s',
    },
    reply: 'One bar per user message. Here is the plan.',
  },
  {
    user: 'make the bars scale with length',
    time: '09:14',
    reply: 'Width now tracks the message length, clamped so a two-word message is still a target.',
  },
  {
    user: 'also show a timestamp on hover',
    time: '09:18',
    reply: 'Added — the list beside the bars reads the message and its time.',
  },
  {
    user: 'and dim the bars that are not active',
    time: '09:21',
    reply: 'Only the bar nearest the middle of the viewport is lit now.',
    last: true,
  },
];

export const terminalTurns: Turn[] = [
  ...heroTurns.map((turn): Turn => ({ ...turn, last: false })),
  {
    user: 'run the suite before you commit',
    time: '15:19',
    tool: {
      command: 'npm test',
      output: [' Test Files  3 passed (3)', '      Tests  49 passed (49)'],
      duration: '4.1s',
    },
    reply: 'Green. The panel is open on the run if you want the full output.',
    last: true,
  },
];

export interface SessionRow {
  title: string;
  time: string;
  depth?: number;
  hasChildren?: boolean;
  // The "2 subagents, 1 running" row that folds a parent's subagents, not a session.
  subagentGroup?: boolean;
  running?: boolean;
}

export const FORK_ROW: SessionRow = { title: 'Fork from message 12', time: '3d', depth: 1 };

const OLDER_ROW: SessionRow = { title: 'Terminal panel resize jank', time: '18m' };

export function sidebarRows(activeTitle: string): SessionRow[] {
  return [
    { title: activeTitle, time: 'now', hasChildren: true },
    FORK_ROW,
    activeTitle === OLDER_ROW.title ? { title: 'The transcript flickers', time: '2h' } : OLDER_ROW,
  ];
}

export const COPY_SESSION_TITLE = 'Copy file names from the Files tab';
