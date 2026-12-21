# pigi website

The marketing site for pigi. Static HTML, deployed to Cloudflare Pages.

## What it is

- **Astro 7** — static output, no server, no framework runtime in the browser.
- **Tailwind 4** — via `@tailwindcss/vite`, the same major version the app uses.
- **No client framework.** The whole page is HTML and CSS; `src/scripts/interactions.ts` is the
  only script. `BaseLayout.astro` imports it once for every page, and each initializer guards on
  its own markup — the changelog has no windows, but it does have the header, the theme toggle and
  the download button.
- **Light and dark.** Both come from the app's own token sets — `.dark` here is the app's `.dark`
  block, and the terminal swaps from Atom One Light to Atom One Dark the way it does there.
- **No screenshots.** Every piece of UI on the page — the window, the transcript, the tool cards,
  the session tree, the terminal — is markup, drawn with the app's own design tokens. See
  "Keeping it honest" below.

## How the page is built

Every piece of UI is markup — no screenshots — drawn by the app window component
(`src/components/app/AppWindow.astro`) and the app's own design tokens. The window is self-contained —
sidebar, header, transcript, optional panel, overlay and right sidebar — and takes its state as props
(`tab`, `terminalOpen`, `overlayOpen`, `slashMenuOpen`, `page`). The header is the app's: the Chat,
Files and Git tabs on the left, the session's buttons on the right. Files replaces the chat column and
its composer with its own view, and a `sidebar` slot takes its sidebar's place; `page` is a full page
with no tabs (Settings). The transcripts live in `src/lib/sessions.ts`; the geometry of a window (the
app's 800px height, the sidebar's 244px, the terminal's 280px) lives in `src/lib/appLayout.ts`.

A feature is one claim and one visual. Three claims show the whole app — Appearance, Files, the terminal
with the transcript above it — because the layout is the claim: the terminal is only "a terminal in the
project" with the conversation above it and the sidebar beside it. The statement above them is about
single pieces of pi's UI that a whole window would shrink past reading, so it shows three **crops** in a
row: the composer with its slash menu open, the message actions with their fork tooltip, and the session
tree dialog.

`src/lib/features.ts` holds the copy and the visual, and `src/components/site/FeatureShowcase.astro`
draws the sections from it. A section is its copy (`h3.feature-title`, one `.feature-body` paragraph)
beside its visual; from `xl` (1280px) the two sit side by side — the copy in a 20rem column, the visual
taking the rest of the 1360px row (about 930px of window at 1440px) — and the column template flips
with the order so a mirrored section does not put the window in the narrow column. Below `xl` the copy
stacks over the visual and the visual takes the full width. A whole window is fluid in the app's own
680–1200px range, unscaled whenever its column can hold 680, so nothing is ever upscaled.

A crop (`src/components/site/DetailCrop.astro`) holds the still's window at a fixed canvas width and one
`FeatureCrop` — `x, y, width, height` in that window's own pixels — and `initDetailCrops` in
`src/scripts/interactions.ts` scales the crop's width to its plate and sets the frame's height,
re-measuring on resize. The plate is at most 620px wide and centred in its column: a detail, not a
window, and zooming past that turns app text into a mockup. The canvas is the app's minimum window
(680px, `createMainWindow.ts`), so a change to a still's layout is a change to its crop entry in
`features.ts`.

Three rules keep a crop readable rather than sliced. Its rectangle stays at least 4px inside the
window's border, so no plate shows a length of the window's own outline or the sidebar's divider (that
hairline down a plate's edge is the window, not the content; verify refuses it). Its edges fall in
background — a crop of the composer ends in the margin around the card, not through a line of text. And
it is square: the three plates of the statement sit in one row, and equal squares keep the row level at
every width from `xl` up, where each plate is about the window's own size (0.99) and nothing is
magnified into a mockup.

The statement the hero hands off to is the page's first claim — **Your pi, unchanged.** — with a
paragraph saying what that means (pi's own configuration and session directory; forking, the tree and
nothing deleted) and three square plates under it: the composer holding a `/` with the command menu
open over a new chat's empty background, so the skill under the rule is visible as a skill — pi's, not
pigi's — and `/reload` says in the app's own words what it reads; a message's actions with the fork
icon lit and its tooltip, "Fork this msg in new session"; and the session tree dialog, where hovering a
row lights its branch and shows its preview and clicking moves the session. `#features` lands on it.

Three sections follow, alternating sides of the page:

1. **Make it yours.** — the whole Appearance page. Its controls re-colour the page live.
2. **The project, beside the chat.** — the whole Files tab, the session's own project in the sidebar,
   the file open in the viewer with the Quote button over a selection.
3. **One keystroke away.** — the whole window with the terminal open under the transcript.

### The colours

The app never paints with the fallbacks in `designTokens.css`: on launch its appearance engine runs
`deriveTokens` (`src/shared/appearanceTokens.ts`) over the user's settings and writes every `--app-*`
property onto `<html>` — the accent's fill behind the send button and the selected sidebar row, the
solved secondary text, the status colours. The page runs the same function (`src/lib/appTheme.ts`):
`BaseLayout.astro` inlines its output for both modes as a `:root` and a `.dark` rule, so the first
paint is already the app's colours, and everything that reads them — in a window or on the page —
follows.

The look the page opens in is the default `pigi` theme with the app's own **Pink** accent, the one of
its eight that is the pig's. The theme picker names that **Custom**, as the app would: the accent is no
longer the theme's own, so the colours match no preset. The Appearance still changes it live: a named
theme or an accent there calls `deriveTokens` again in the browser and writes the result on `<html>`,
the way the app does on a change, and a mode there is the page's own light/dark. Nothing is remembered
but the mode; a reload is the page as it shipped.

The page's own colours come out of the same call. `--brand` is the app's `--primary`, `--brand-ink`
the ink the app solved for it, and `--brand-hover` the app's hover fill; the download pills mix the
brand toward black enough for their 15px label to clear AA (the app solves its fill for a 3:1 icon),
so the pills, the card surfaces and the hero wallpaper's main glow all follow the accent.
`--page-background` is near-white by day
(0.992 lightness, 0.004 chroma) and near-black at night (0.132, 0.012), holding only the primary's
hue — dark enough that the wallpaper is the one bright surface on the page, the way the reference
site's product shot is. The hero wallpaper (`--hero-wash`) mixes the brand with a fixed violet, blue
and peach wash, so picking another accent or theme in the Appearance still re-colours the whole page,
hero card included, which is the page's one easter egg. The two `<meta name="theme-color">` values are
sampled from the default page background (`#fffbfc` light, `#0b0608` dark).

A still shows its session the way the app shows one: a session taller than the viewport is at its
newest message, so the still is clipped at the top edge by exactly what the app would be scrolled —
no floating column, no bottom-aligned flexbox, no invented padding (`initTranscriptClips` writes
`scrollTop` on a clipped box). A session shorter than the viewport sits at the top with its two insets,
which is why each still's session is written long enough to overflow: a picture of a conversation is
the app in use, not the app just opened.

### Narrow viewports

A window is always a window the app can actually be. It is fluid from the app's minimum width
(`WINDOW_MIN_WIDTH_PX`, 680, from `createMainWindow.ts`) up to its default 1200 whenever its column can
hold 680px; when the column is narrower than that — a phone, or a 700px window — `AppWindow.astro` draws
the window on a fixed 680px canvas and `initWindowFits` in `src/scripts/interactions.ts` scales that
canvas to the room available (about 0.48 at 390px). Scaling instead of reflowing is the whole point: a
1200px window reflowed into 390px is not a small window, it is a layout the app has no such thing as,
with the sidebar dropped and every dialog cut to a ragged truncation.

A crop is always drawn from the same 680px window, and the column's width then fixes how much it is
magnified: the same region at 0.8 on a phone and about 1.6 on a desktop. Nothing inside a window is
measured against the page — everything is the window's own layout, scaled.

### What is on the page

Header, hero, statement, three feature sections, closing call to action, footer. That is the whole page:
no install section, no shortcut table, no FAQ. Nothing that is not a feature or a claim about one.

The header is the page at the top and a floating strip once the page moves. It holds the logo,
_Features_ and _Changelog_ centered, the theme toggle, a GitHub pill and the compact download pill; it
has no rule under it and no fill at rest, so the page shows through, and `initHeaderScroll` sets
`data-scrolled` past 4px for the translucent, blurred fill (and a hairline border) that keeps its
links legible over the content passing underneath.

The hero is the headline (`A sleek GUI for pi`, 64px at desktop, weight 550, tight tracking), the
two-line subhead, the primary pill download button, and the window sitting on a rounded wallpaper card
with its own shadow — no badge, no second button. The statement below it is the giant centered `h2`
(`Your pi, unchanged.`, 96px at desktop) and carries the `#features` anchor, so Features
lands on the claim and its plates.

The showcase is the claim with its three plates, then three sections, each one visual, alternating sides. The visuals keep
answering the pointer: the Appearance controls re-colour the page, Preview and Source swap in the Files
tab, a tree row lights its branch and opens its preview, a terminal tab activates.

The composer is the app's current one: `Ask anything` as the placeholder, the attach button and the
monospaced `/ command`, `$ directory`, `@ file` triggers (their labels step aside under a 320px
composer, as in the app), the model and thinking button, the round send button, and the context-usage
capsule beside the branch picker. Windows carry `text-left` of their own: the hero's section is
centred text, and without it the placeholder inherited the centring and drifted away from its inset.

The Files window and the session tree tell one story: a session that taught the Files tab to copy a file's
name. The file open in the viewer is the head of this repository's own `docs/architecture.md`, read at
build time, with a selection and the Quote button over it. Code is highlighted at build time by Shiki in
the app's default code theme (`src/lib/highlight.ts`), both modes at once, and file icons are Material
Icon Theme's, resolved the way the app resolves them (`src/lib/fileIcons.ts`).

Every window is the app's own size — a dialog is 520px wide, not 520px tall, and a shorter window
would only be a lie about how the app looks. The crop then decides what is shown of it: the pi crop
starts above the composer's slash menu and ends below the branch row, the fork crop below the chat's
toolbar and around one exchange of messages, the tree crop holds the dialog's upper half and its dimmed
edges.

The sidebar lists three rows in most windows — the session that is open, the fork that came off it,
and one older chat. A developer's own sidebar is a column of thirty, but a still is read in a second and
thirty rows say nothing three do not; the fork is the row that cannot go, because it is where the fork
action's result lives.

One markup rule the stills keep: a tooltip is a **sibling** of its button, never a child. A `<button>`
inside a `<button>` is markup a parser does not accept — it closes the outer one at the inner tag.

The download pills are real downloads — there is no `#install` anchor to scroll to. The header's says
`Download`; the hero's and the closing section's say `Download for macOS` with the Apple mark. Their URL
is version-less (`releases/latest/download/`, see below), so a release published a minute ago is
downloadable from a page built a month ago.

The closing section is the app icon, `Get it done with pigi.`, the download and GitHub pills and an
underlined link to the changelog. The footer is the logo and the unofficial disclaimer beside two link
columns (Product, Source), a hairline and a bottom row with the copyright and links to pi.dev and
GitHub.

### Search

Nobody searches for "pigi"; they search for what it is. So the title and the description name the
category — `pigi — a pi agent GUI for macOS`, a "sleek pi GUI for macOS" — and the structured data
(`SoftwareApplication` in `BaseLayout.astro`) carries the same phrases as `alternateName`: `pi agent
GUI`, `pi GUI`, `pigi GUI for pi`. The rest of the object is what the page can honestly claim: a
free, arm64 macOS developer application, licensed Apache-2.0, not affiliated with pi's authors.

Only the home page describes the app; the changelog keeps its own title and description, because a
release log is not the thing being searched for.

## Local development

```bash
cd website
npm install        # Node 24 — .node-version, engines and CI all say so
npm run dev        # http://localhost:4321
npm run build      # -> dist/
npm run preview    # serve the built output
npm run check      # astro check + the class drift check + prettier --check
```

### Visual verification

Both scripts drive the built `dist/` in a real browser:

```bash
npm run build
npm run shots         # writes .shots/*.png: full page, per section, and one per feature section at desktop
npm run verify        # asserts the interactions, the visual layout, and the narrow-viewport contract (45 checks)
npm run check:drift   # asserts the copied app classes still exist in the app
```

`npm run shots` takes a viewport width as an argument (`npm run shots 390`) so a narrow layout can be
looked at without editing the script. `npm run verify` already opens the page at 390 and 768 to check
the window contract; the screenshots at those widths are how a change to it gets looked at rather than
asserted. Neither script stubs a network call any more: the download button's href is a
`releases/latest/download/` URL that GitHub resolves at click time, so the page itself makes no request
that could be rate-limited or offline.

They import Playwright, which is a devDependency of this site like any other tool — the version is
pinned to the one the app's own browser tests use, so both share a single Chromium download.

All of it runs on every push and pull request: `.github/workflows/ci.yml` has a `website` job that
installs, runs `npm run check`, builds, and runs `npm run verify` in Chromium.

## Deploying to Cloudflare Pages

The site is a Pages project called `pigi` on the account that owns `pigi.pink`, connected to
`whycatdothis/pigi` on GitHub. A push to `main` is a deploy: Cloudflare clones the repository, runs
the build inside `website/`, and publishes `dist/`. There is nothing to run from a laptop.

|                  |                                                                         |
| ---------------- | ----------------------------------------------------------------------- |
| Build            | Triggered by a push to `main`, and by pull requests as a preview deploy |
| Root directory   | `website` — see below                                                   |
| Build command    | `npm run build` (the class drift check, then `astro build`)             |
| Output directory | `dist`                                                                  |
| Node version     | 24 — `NODE_VERSION=24`, matching `website/.node-version` and `engines`  |
| Custom domains   | `pigi.pink` and `www.pigi.pink`, both proxied CNAMEs onto the project   |
| Canonical URL    | `site` in `astro.config.mjs` — `https://pigi.pink`                      |

**The root directory is not optional.** The repository's own `package.json` has a `postinstall` of
`electron-builder install-app-deps`; a build from the repository root would try to rebuild `node-pty`
against Electron in the Pages container and fail. Building from `website/` installs only the site's
dependencies.

**Only two paths trigger a build**: `website/*` and `CHANGELOG.md` (Pages → the project → Settings →
Build watch paths). The `CHANGELOG.md` half is there because `/changelog/` is rendered from that file's
last release section; without it, a release would leave the page describing an older version. An
app-only push — a renderer change, a workflow edit, a dependency bump — builds nothing.

The cost of that: the stills on the page are copies of the app's markup, so an app change that renames
a class the site draws leaves the site drawing the old one until someone touches `website/`. That
someone does not have to remember to look: `npm run build` starts with the drift check, so the next
website push fails and names the class. The site is never _silently_ wrong for longer than that.

**The build checks before it ships.** `npm run build` starts with `scripts/checkAppClassDrift.mjs`,
which compares every class this site copied out of the app against the app's own source. The app is
one directory up in the same clone, so a push that changes a class the site draws fails the deploy
instead of publishing a page that claims to be the app and is not.

Nothing needs a Worker or a Function. There is no server-side code, no redirect table and no
`_routes.json`; `public/_headers` is the whole configuration, and it only tells the browser that
`/_astro/*` — every file named after its own contents — may be cached for a year.

`src/pages/404.astro` is not decoration. Pages answers every unknown path with `index.html` and a 200
when the build has no `404.html` — it assumes a project without one is a single-page app — so the
file is what makes `/robots.txt` the text file and a mistyped address a real 404.

The project was created for direct upload first, from `wrangler pages deploy`. Pages makes that a
one-way choice — such a project cannot be connected to a repository later — so it was deleted and
made again through "Connect to Git", with the domains moved over. If the connection ever has to be
rebuilt, these are the settings above.

### Changing the domain

`site` in `astro.config.mjs` is what the canonical URL, the Open Graph tags and any absolute link in
the page are built from, so it has to be the address a reader arrives at. Move the domain in the
Pages project, then change `site` to match and deploy again — a page that canonicalises itself to an
address it is not served from is a page that tells search engines the wrong thing.

## Analytics

Umami, and only Umami: cookieless, so the site needs no consent banner (`website-id` is in
`src/lib/site.ts`). Two events are tracked, both declared in `src/lib/site.ts` so a rename cannot
leave the dashboard reading half the site under an old label:

- `download-release` — the download button. It carries no version: the href has none, and the release
  that answers it is picked after the click, by GitHub.
- `open-github` — the GitHub links in the header and footer.

Umami binds `data-umami-event` attributes itself, which is why the download click is recorded even
though it starts a navigation away from the page. The theme toggle is deliberately not tracked: it
says nothing about whether a reader is interested in the app.

The tracker only reports from `pigi.pink` and `www.pigi.pink` (`data-domains`, derived from `site`
in `BaseLayout.astro`): `npm run verify` on localhost, `astro dev`, Pages previews and forks stay out
of the numbers.

`/privacy` (`src/pages/privacy.astro`, linked from the footer's Product column) tells readers what
the site and the app collect. A change to the tracker, its events, or anything the app sends lands
with an edit to that page.

## The download button

The href is

```
https://github.com/whycatdothis/pigi/releases/latest/download/pigi-arm64.dmg
```

`releases/latest/download/<file>` is GitHub's own shortcut: it answers with the asset of whichever
release is newest **at the moment of the click**. Nothing in the chain has to be kept in sync:

- no rebuild — a release published thirty seconds ago is downloadable from a page built last month;
- no lookup — no request per visitor, so no 60-an-hour anonymous API limit, no extension blocking
  `api.github.com`, no dependency on that host being reachable from where the reader is;
- no script — the link works with JavaScript off, and it lands on a file, not on a page of release
  notes;
- and an already-cached copy of the page is still right, because the string in it never changes.

That only works if every release publishes a file with the same name, which is why the DMG has no
version in it (`dmg.artifactName: ${name}-${arch}.${ext}` in `electron-builder.yml` → `pigi-arm64.dmg`).
The version stays where it is useful: the tag, the release page, `/changelog/`. Histories of earlier
releases keep their own copy under the same name, so old links point at old files, as they should.

The failure mode of the versioned name it replaced is worth keeping in mind, because it is what makes
the version-less one necessary rather than merely tidy: the release workflow uploads its artifacts to a
**draft** release and publishes it last (`gh release edit --draft=false`), and a draft's assets answer
404 to anyone who is not the owner. Built from the version in `package.json` — the other obvious way to
write a static link — the button would therefore be broken for the ten minutes between the version bump
and the publish, and stay broken if the notarisation failed. GitHub only ever redirects to a _published_
release, so the shortcut is immune to that whole class of ordering mistake.

Nothing about the file is printed next to the button — no version, no size, no architecture — only
what the label says out loud. The version can be served without a rebuild, the size is a curiosity,
and the architecture is the one part a reader needs before clicking.

## Keeping it honest

Four rules make the page worth its claims, and all of them need a hand when things change:

1. **Numbers are imported, not repeated.** The sidebar's width, the terminal's height and the
   transcript's column come from `src/renderer/src/lib/layoutConstants.ts`, and the tree's rows, rails
   and elbows from `sessionTreeGeometry.ts`. Both files have no imports of their own, so this site
   imports them as they are — change `SIDEBAR_DEFAULT_WIDTH` in the app and this page is built with the
   new width. The one number repeated by hand is the window's size, which lives in the main process
   beside Electron; it says so where it is defined.
2. **The app's component classes are copied, not reinvented** (`src/lib/appUi.ts`). The app's
   `components/ui/*.tsx` files are shadcn components, and almost all of what they are is a string of
   Tailwind classes. Those strings are the app's interface, so they are copied verbatim with the file
   they came from, and where the app composes one at a call site the composition is what is copied.
   `npm run check:drift` fails when a copied class no longer exists in the app, so drift turns into a
   failing check instead of a page that quietly stops matching it.
3. **Design tokens are the app's, from one file.** `src/styles/global.css` imports
   `src/shared/designTokens.css`, which is the app's `@theme inline` / `:root` / `.dark` and is imported
   by the app's `assets/main.css` too — one file, two consumers, so a colour or a radius cannot drift.
   The terminal's palette is imported from `components/terminal/terminalTheme.css` for the same reason.
   What the site declares itself belongs to the page's own layer (`--page-*`, `--window-*`, `--site-*`,
   `--hero-*`) and nothing else.
4. **Copy that asserts something about the app should be checkable in the app's source.** If a claim
   cannot be pointed at a file, it should not be on the page. Where an interaction stops short of the
   app — the palette closes instead of switching sessions, because the session behind it is a still —
   the component says so in a comment rather than papering over it.
