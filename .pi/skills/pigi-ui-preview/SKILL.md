---
name: pigi-ui-preview
description: Show the user a visual preview of a UI/design choice (icons, color swatches, spacing options, skeleton states, side-by-side variants) by injecting a throwaway overlay into the running renderer and leaving it there for the user to look at. Use when comparing design options visually without reproducing the exact app state that renders them. Requires the dev app running with CDP (see pigi-debug).
---

# pigi UI Preview

Inject a fixed overlay into the running app and **stop there**: the user looks at
it in the window and answers. Do not screenshot — a screenshot is an extra step
the user has to decode, and it cannot show hover, focus or motion.

The overlay inherits the live theme, so using the target component's real
Tailwind classes makes it production-faithful. It is still a mock; for exact
fidelity trigger the real state.

```bash
node scripts/cdp.mjs eval '
(() => {
  document.getElementById("__preview")?.remove();
  const panel = document.createElement("div");
  panel.id = "__preview";
  panel.className = "bg-background border-border text-foreground";
  panel.style.cssText = "position:fixed;top:60px;left:40px;z-index:99999;display:flex;gap:16px;padding:16px;border:1px solid;border-radius:8px";
  panel.innerHTML = `<div class="animate-pulse rounded-md bg-muted" style="width:200px;height:16px"></div>`;
  document.body.appendChild(panel);
})()'
```

Then tell the user where the panel is (which corner, roughly what it covers) and
what to answer — an option number, a name, or "none".

- The panel floats over the app, so put it where it covers least: a corner, or
  beside the region being compared. A preview of a sidebar row belongs next to
  the real sidebar row, not in the middle of the window.
- Theme classes for the panel chrome (`bg-background`, `border-border`), never
  hardcoded colors: the app may be in dark mode.
- Label every variant, and put them side by side in one panel; mirror real
  adjacency when elements interact (e.g. diff above a status footer). For icon
  choices, render each at its real size next to the row it will join, since an
  icon is chosen for how it reads against its neighbours.
- Keep the id `__preview` so re-running replaces instead of stacking.
- Remove it with
  `node scripts/cdp.mjs eval 'document.getElementById("__preview")?.remove()'`
  once the choice is made; a leftover panel overlays the real app.
