/**
 * What the page claims, one visual per claim.
 *
 * A visual is either the whole window or a region of it: the whole window when
 * the claim is about how the app feels together, the region — `x, y, width,
 * height` in the still's own window pixels, scaled by `initDetailCrops`
 * (`src/scripts/interactions.ts`) to fill the column — when the claim is about
 * one control.
 */
export interface FeatureCrop {
  /** Logical pixels inside the still's window: left, top, width, height. */
  x: number;
  y: number;
  width: number;
  height: number;
}

export type FeatureVisual =
  | { kind: 'window'; id: string }
  | {
      kind: 'crop';
      id: string;
      crop: FeatureCrop;
    };

export interface FeatureSection {
  id: string;
  title: string;
  body: string;
  visual: FeatureVisual;
}

// The statement the hero hands off to: what pigi keeps, and what it adds on top.
//
// Its crops are the same square so the plates stand as one row at a time the
// window's own size: none of them is scaled into a mockup.
export const FEATURE_CLAIM = {
  title: 'Your pi, unchanged.',
  body: 'Models, skills, extensions and sessions are the ones already on your machine, read from pi’s own configuration and session directory — nothing to import, nothing to keep in sync. Forking still copies the conversation up to any message into a chat of its own; the tree still keeps every branch, hover a row to read it, click to go back. Nothing is deleted.',
  visuals: [
    { kind: 'crop', id: 'pi', crop: { x: 250, y: 369, width: 424, height: 424 } },
    { kind: 'crop', id: 'fork', crop: { x: 250, y: 41, width: 424, height: 424 } },
    { kind: 'crop', id: 'tree', crop: { x: 250, y: 72, width: 424, height: 424 } },
  ],
} as const satisfies {
  title: string;
  body: string;
  visuals: readonly Extract<FeatureVisual, { kind: 'crop' }>[];
};

// Order must match the windows in FeatureShowcase.astro.
export const FEATURE_SECTIONS: readonly FeatureSection[] = [
  {
    id: 'yours',
    title: 'Make it yours.',
    body: 'Light, dark or the system’s, named themes from GitHub to Catppuccin, eight accents and your own colours with a contrast floor. The controls in this window are live: pick a mode, a theme or an accent and the whole page follows, coloured by the app’s own code.',
    visual: { kind: 'window', id: 'appearance' },
  },
  {
    id: 'project',
    title: 'The project, beside the chat.',
    body: '<span class="mono">⌘2</span> opens the project’s files beside the conversation — the source highlighted, the rendered page a click away — and <span class="mono">⌘3</span> shows what the agent changed, against main or any ref.',
    visual: { kind: 'window', id: 'files' },
  },
  {
    id: 'flow',
    title: 'One keystroke away.',
    body: '<span class="mono">⌘J</span> opens a terminal in the project the agent is working in — run the test it just broke without leaving the conversation.',
    visual: { kind: 'window', id: 'terminal' },
  },
];
