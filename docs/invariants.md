# Invariants

What this repository refuses to break, and the check that refuses it. Read this
before changing an area, and run the check named in its row while working —
that is faster than re-reading the code around it.

A rule that is only written in prose does not exist: it becomes an entry here
only when something fails when it is broken. The last row is the process.

## Security

| Invariant                                                                                                                  | Checked by                                                      |
| -------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Both windows are sandboxed, context-isolated, without Node or insecure content                                             | `src/main/windows/rendererSecurityPreferences.test.ts`          |
| The CSP allows only self-scripts, no `unsafe-eval`, no objects/frames/forms, images from app/data/package-image/local-file | same file                                                       |
| A window never navigates away, and only `http(s)`/`mailto` reach the system browser                                        | `src/main/windows/windowNavigation.test.ts`                     |
| `local-file://` serves only a regular file ≤ 64MB (no devices, no FIFO, no huge files)                                     | `src/main/protocols/localFile.test.ts`                          |
| Package images are http(s) at public addresses, before and after redirects                                                 | `src/shared/piPackages.test.ts`                                 |
| Markdown output is parsed, never injected: no raw HTML, no `javascript:`/`data:` hrefs                                     | `src/renderer/src/components/message/markdownMessage.test.tsx`  |
| Only the listed files may call `shell.openExternal`, write `dangerouslySetInnerHTML`, or `eval`                            | `node scripts/checkDangerousApis.mjs` (allowlist in the script) |
| The renderer never imports `electron`, `src/main`, `src/processes` or the preload; `src/shared` imports neither process    | `node scripts/checkImports.mjs` (rules in the script)           |
| pi's settings file is written 0600 through a temp file and a rename                                                        | `src/processes/utility/piSettingsWrite.test.ts`                 |

## Performance

| Invariant                                                                                      | Checked by                                                                                           |
| ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| The renderer entry, its largest chunk and all JavaScript stay inside their gzip caps           | `node scripts/checkBundleBudget.mjs` (caps in `scripts/bundleBudget.json`)                           |
| No source file may grow past 800 lines, and none of the files that already did may grow at all | `node scripts/checkFileSize.mjs` (baseline in `scripts/fileSizeBudget.json`)                         |
| A streaming message is parsed at most once per throttle interval, and never for unchanged text | `src/renderer/src/components/message/markdownMessageReparse.test.tsx`                                |
| A streaming code block is tokenized at most once per throttle interval                         | `src/renderer/src/components/message/markdownMessage.test.tsx`                                       |
| The throttle hook returns the live value the moment streaming stops                            | `src/renderer/src/hooks/useStreamingThrottledValue.test.ts`                                          |
| Stream batches carry only a tail, never the same value twice, and a truncation replaces it     | `src/processes/utility/streamBatcher.test.ts`, `src/renderer/src/state/transcriptController.test.ts` |

## Rendering

| Invariant                                                                                                                                                                                                                                                                                                                                                            | Checked by                                                                                                                                                                                                                                                                                                                                                                                  |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Nothing floats over the composer's text: every line of a multi-line prompt starts at the same left edge, and the directory button below the editor wins the hit test                                                                                                                                                                                                 | `src/renderer/src/components/chatInput/index.browser.test.tsx`                                                                                                                                                                                                                                                                                                                              |
| Every block in a message that scrolls sideways — code block, table, mermaid body, tool output — has no vertical scroll axis and leaves `overscroll-behavior` at `auto`, so a trackpad flick reaches the list                                                                                                                                                         | `src/renderer/src/components/message/markdownOverflow.browser.test.tsx`                                                                                                                                                                                                                                                                                                                     |
| A row's own column is the tick, plus the collapse chevron's box only when the row draws that chevron; a nested row's line starts under its parent's title, so a plain level steps 12px, and a chevron box ends where its title starts                                                                                                                                | `src/renderer/src/lib/sessionLineage.test.ts` (`connector geometry`)                                                                                                                                                                                                                                                                                                                        |
| A subagent group's column continues only when a fork follows the group; expanding it draws no dangling line under its last session                                                                                                                                                                                                                                   | `src/renderer/src/lib/sessionLineage.test.ts` (`draws no continuation under an expanded group with no forks after it`)                                                                                                                                                                                                                                                                      |
| Assistant text that is only whitespace is not content: it takes no text/live slot, never draws prose spacing, and never suppresses a minimal-view fallback (`hasAssistantText` is the only test)                                                                                                                                                                     | `src/renderer/src/lib/minimalRows.test.ts`, `transcriptSpacing.test.ts`                                                                                                                                                                                                                                                                                                                     |
| A single-block text of 150 characters or fewer that introduces a tool call is narration and is never a static row — a live narration disappears once the turn ends; structured text (code block, multiple lines, list, heading, table) always stays. A running activity row shows as soon as the last one is hidden — it is never parked behind the visibility timer | `src/renderer/src/lib/minimalRows.test.ts`, `src/renderer/src/components/transcript/minimalView.test.tsx`                                                                                                                                                                                                                                                                                   |
| A side chat shares the main chat surface: it shows the Working/queued bars, lists workspace directories, aborts only its own session on Escape (never when inactive), does not inherit main-session message actions, and never restores a forked user message into its composer                                                                                      | `src/renderer/src/components/sideChat/SideChatPanel.browser.test.tsx`, `src/renderer/src/services/sideChatSession.test.ts`                                                                                                                                                                                                                                                                  |
| An open right sidebar carries its toggle and the width presets on its own right edge, and the presets divide the width beside the app sidebar, which keeps its own width out of the split                                                                                                                                                                            | `src/renderer/src/lib/layoutConstants.test.ts`, `src/renderer/src/components/rightSidebar/RightSidebar.test.tsx`                                                                                                                                                                                                                                                                            |
| Each session keeps its own right sidebar — open state, width, tabs and active tab — the swap lands before paint with the width transition off, the draft chat's sidebar follows the session its first message creates, and swapping never touches the left panel                                                                                                     | `src/renderer/src/state/rightSidebarSessions.test.ts`, `src/renderer/src/hooks/useRightSidebarSession.test.tsx`                                                                                                                                                                                                                                                                             |
| Side chats are marked in their JSONL with their parent and index, named `<parent>-sidechat<N>` without auto-title overwriting it, open in the right panel rather than in the sidebar's session list with that title on the tab, and receive a round of quotes only after the user picks the session when the chat has side chats                                     | `src/processes/utility/sideChatMarker.test.ts`, `src/processes/utility/autoRenameSession.test.ts`, `src/renderer/src/services/sideChatSession.test.ts`, `src/renderer/src/components/tabs/PanelTabBar.test.tsx`, `src/renderer/src/components/rightSidebar/RightSidebar.test.tsx`, `src/renderer/src/lib/projectSessions.test.ts`, `src/renderer/src/components/quotes/QuotePanel.test.tsx` |

## Known gaps — reviewed by hand, not checked

Listed so they are decisions rather than oversights. Each one is a candidate for
the next check, not a promise that review will hold.

- **The CLI socket's caps** (`MAX_QUEUED_REQUESTS`, `MAX_IN_FLIGHT_REQUESTS`) and
  the unix `0600` mode are runtime behaviour in a module that needs a real
  Electron to start; `docs/cli.md §9` states the threat model.
- **The main process stays out of the streaming data path.** A change here shows
  up as main forwarding a batch, which no test would catch — it is a design
  property of the MessagePort handoff, described in `docs/architecture.md`.
- **`local-file`/`PreviewFile`/`ReadProjectFile` trust the renderer with any
  absolute path.** The trust model is documented; the capability handoff that
  would retire it is still in `docs/todo.md`.

## Process

| Invariant                                                              | Checked by                                      |
| ---------------------------------------------------------------------- | ----------------------------------------------- |
| Every check above runs on every push, and a red check blocks the merge | `.github/workflows/ci.yml`                      |
| Known CVEs in shipped dependencies fail the build                      | `npm audit --omit=dev --audit-level=high` in CI |
| Dependency updates arrive as reviewable PRs                            | `.github/dependabot.yml`                        |
| Every number worth watching is one command away                        | `npm run report`                                |

When something broke once, add the check that makes breaking it again
impossible — then add its row here. Deleting a row without deleting its check
is how this file starts lying.
