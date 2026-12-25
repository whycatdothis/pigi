# Changelog

## [0.6.42] - 2026-12-25

### Changed

- The command palette's All tab shows up to eight sessions and five files, session rows give more room to the project or task name, and the Projects tab uses the collapsed-sidebar project icon.

## [0.6.41] - 2026-12-25

### Changed

- The command palette's session search matches messages only, no longer fuzzy-matching session titles.
- Session rows in the command palette carry their relative time at the left edge, replaced there by the running spinner (no "Running"/"Tool" text) or the unread/error dot, and keep the project or task name at the far right.
- A message match in the command palette always keeps the matched text highlighted in view, with clipped context on either side.
- Left and right arrow keys switch the command palette's tabs, and two arrow buttons at the far right of the tab strip do the same.
- The command palette's All tab group headings no longer add a "(top N)" suffix.

## [0.6.40] - 2026-12-25

### Changed

- Every panel divider — left sidebar, right sidebar, terminal and the Files and Git tree sidebars — is easier to grab: a wider 16px hit area and a theme-coloured line on the dragged edge that lights up on hover and stays lit while dragging.

## [0.6.39] - 2026-12-24

### Changed

- The right sidebar is per session: each session remembers whether it was open, its width and its tabs, switching sessions shows that session's own sidebar at once without animating the width, and a side chat tab kept in an inactive session's sidebar keeps its transcript.
- Reopening a session's previous side chats moved from a header button into the first entry of the new-tab menu and the first button of an empty right sidebar, so it no longer squeezes the tab strip.
- Choosing where quotes go happens in a small popup above the Send button, with each session on one line behind a short Main or Side label and long titles cut off.
- `pigi subagent` has no `--wait` (or `--timeout`) any more: it always returns as soon as the child starts and posts the outcome to the parent as a notice, so a bash call never sits open for a subagent. `pigi session wait` is now `pigi session result`, named for what it returns; on a subagent that is still running and has its notice coming it refuses instead of holding the call open, naming the child and saying to end the turn. The notice text and the bundled skill use the new name.

## [0.6.38] - 2026-12-23

### Added

- A width button on the right sidebar's own edge resizes it to a preset share of the workspace: left 2/3, even halves, left 1/3 or the full width, measured without the app sidebar.
- Sending quotes asks which session should receive them when the current chat has side chats, labelled main session versus side chat.

### Changed

- An empty right sidebar offers a button for each tab type it can open instead of a hint line, so the first tab is one click away.
- The command palette is capped at 70% of the app height instead of stretching nearly full window height.
- Panel tabs have a minimum width so short labels no longer pack them tight, chat and side chat tabs are wider still, and a tab's close button sits on the tab's own right edge.
- The right sidebar's toggle moves to the right sidebar's right edge while it is open, instead of staying in the chat's toolbar.
- Side chats no longer appear in the sidebar's session list; they live in the right panel's tabs.

## [0.6.37] - 2026-12-23

### Added

- The command palette gains an All tab that searches sessions and all messages, files, tasks and projects together in sections; `⌘K` now opens this tab by default.

### Changed

- Typing in the command palette no longer runs searches on every keystroke; filtering and file or message queries wait briefly for typing to pause, keeping input responsive with large session lists.
- Command palette rows are more compact with project and task labels inline and aligned project/time columns, the All tab shows the top five sessions, pressing ArrowUp from the first result jumps to the last result, and the dialog can grow to near the full app height.

## [0.6.36] - 2026-12-23

### Added

- Command palette (`⌘K`, `⌃R`) replaces the session switcher and file search: search sessions, all session messages, files, tasks and projects from one centered panel. Sessions open on their last-run order, show running/error state, and message matches display surrounding text with the match highlighted.

### Changed

- `⌘P` opens the command palette on its Files tab, while `Ctrl+Tab` reuses it to switch back to the previous session.
- Session message search now uses a persistent on-disk SQLite full-text index, so repeated searches stay fast across app restarts and much larger session histories.

## [0.6.35] - 2026-12-22

### Added

- Side chats are marked in their session file as attached to their parent session; clicking one in the sidebar opens it in the right panel as a tab titled after the session.
- While the active session has attached side chats that are not all open, the right tab bar offers `open previous sidechats` to open (or focus) all of them; the button hides once every side chat is open.

### Changed

- The right panel snaps to an equal split over a much wider band and holds the snapped width more firmly until the pointer pulls clearly away.

### Fixed

- A side chat's composer now shows the git branch of its parent session's directory and lets you switch or refresh it instead of showing `Not git repo`, and refreshes it while any chat is running.
- Side chat tabs left open after their idle process is cleaned up reconnect when reopened from the sidebar or `open previous sidechats` instead of sitting empty.
- A failed session rename no longer changes the displayed title.
- Side chats now share the main chat's surface: streaming shows the Working and queued bars (with Edit restoring queued messages), the `$` directory picker lists workspace projects, Escape aborts only the focused side chat, and main-session message actions no longer leak into them.
- Creating a side chat no longer pre-fills its composer with the forked message, and side chats are named `<parent>-sidechat1`, `-sidechat2`, … without auto-title overwriting the suffix.

## [0.6.34] - 2026-12-22

### Fixed

- Minimal view no longer leaves short transition sentences as permanent transcript rows: single-block narration before a tool call stays only in the temporary live slot until replaced, while multi-line text, code blocks, lists, headings and tables are always kept.
- Minimal view no longer blanks the running command line when an older activity row is hidden; running tools appear immediately while a visible row still holds for its minimum display interval.

## [0.6.33] - 2026-12-22

### Fixed

- Side chat tabs now open on an empty transcript while still forking the session (the copied history remains model context), and their transcript scrolls through new messages again.
- Quoting a message no longer switches to the Quotes tab: the current tab stays active, the right sidebar starts empty with no default Quotes tab, and quoting only ensures a Quotes tab exists without opening a closed sidebar.

### Changed

- Files and Git tab sidebars can be resized from their left edge, keeping at least 220px for the viewer and the narrow top action bar below 520px.
- The Chat tab drops its keyboard shortcut label and allows a wider title.
- A fresh side chat replaces its blank transcript with a concise hint that the forked history is still in context and ready for a follow-up.

## [0.6.32] - 2026-12-21

### Fixed

- The website's copied app classes follow the new tab bar and sidebar row truncation, and the bundled DOMPurify is updated past a sanitizer bypass advisory.

## [0.6.31] - 2026-12-21

### Added

- Both side panels now hold freely arranged tabs — terminal, files, git, side chat and quotes — with new tabs on either side, dragging between sides, and per-tab closing. The right panel opens with Quotes by default; Files and Git keep their directory sidebar inside the tab on the right and collapse it into a top action bar when narrow.
- Side chat tabs fork the latest forkable message into a separate session shown alongside the main chat.
- The right panel can be resized to any width. Dragging its edge to an equal split of the workspace (excluding the left sidebar) snaps to a theme-colour guide and holds until dragged 50px away.

### Changed

- pigi is now licensed under MITNC-1.0 (MIT + NO CLAUDE): MIT-style terms for everyone except Anthropic, PBC. The website's licence label, footer link and licence notice follow the swap, and robots.txt turns away the Anthropic crawlers.

## [0.6.30] - 2026-12-17

### Fixed

- The sidebar's subagent group no longer draws a stray vertical line down its left when expanded: the group's indent line now continues only when a fork follows the group.

### Changed

- Minimal view: expanding a turn's details now groups read-only tool runs the same way the Compact view does, instead of listing every entry.
- The minimal transcript now keeps substantive middle text: a short line that immediately introduces a tool call ("Let me check the file") still collapses into the activity feed, but anything longer — analysis, a plan, a debug finding — stays as a static row in transcript order instead of vanishing when the next tool starts.

## [0.6.29] - 2026-12-17

### Fixed

- The sidebar's pinned section headers no longer vibrate while a session streams. The pin trigger compared element positions, which change when a header pins, so the two fed back into each other and the list jumped one header height every frame.

## [0.6.28] - 2026-12-17

### Added

- Subagent notice cards (and other custom messages) now take only the width their content needs instead of spanning the full transcript.

### Changed

- The sidebar now pins section headers (Tasks, Projects) under the action buttons: the first section's header is always visible, and the next section's header pins there too when the previous section is collapsed or when the list is scrolled into it. A pinned header hides its in-list copy, so each title shows exactly once.
- `pigi subagent` is asynchronous by default: it returns as soon as the child starts and posts the outcome back to the parent session when the child finishes — `--notify` is gone, that behaviour is now the default. `--wait` blocks and prints the reply, for a reply the current turn cannot proceed without (`--timeout` goes only with `--wait`), and `--detach` returns without notifying.
- A notified subagent that is continued — aborted and prompted again — now notifies after its final turn instead of its first idle.
- The bundled pigi skill now tells the agent when to keep using a subagent it already started (follow-up work in the same area, via `pigi session prompt`) versus starting one fresh (an independent review, so its judgement is not anchored).

- A task's AGENTS.md now tells sessions to treat each added directory as if the session were opened directly in it: follow that directory's AGENTS.md, skills, and project instructions. Existing tasks are updated in place when their file still has the template wording.

## [0.6.27] - 2026-12-17

### Fixed

- The integrated terminal now supports Chinese and other non-ASCII input and output: typing CJK text at the shell prompt no longer mangles it, and programs that print non-ASCII text render it correctly. The terminal inherits the locale from the login shell, and falls back to a UTF-8 locale matching the system language when the shell does not set one.

### Changed

- In a directory that is not a git repository, the branch indicator under the composer no longer shows `--`: it reads "Not git repo", greyed out and without the switcher. The branch name and its dropdown chevron also sit closer together.

## [0.6.26] - 2026-12-16

### Added

- The context window under the composer is now a capsule: the percentage and the window size share one line inside a rounded track whose fill advances with usage. Hovering it explains the window, the tokens used and whether auto-compact is on, without dimming itself.

### Changed

- Context usage no longer turns amber or red near the limit. The fill says how full the window is, and the numbers stay the same weight and colour at every level.
- With nothing measured yet the capsule reads "No usage yet" instead of two dashes, on a neutral track. Switching sessions keeps the capsule empty for a second first, so the words no longer flash on every switch.

### Fixed

- In minimal view, a closing message from an earlier pass of the run no longer disappears when the agent keeps working afterwards: each pass that ended with the model stopping leaves its text on screen above the final reply.
- A turn in minimal view no longer ends up as a bare "Worked for 16s" line with nothing under it. When a turn is interrupted after the model wrote a message, that last message stays visible; when it never wrote one — a new message steered it away, or the run was stopped while a tool was running — the last tool it was running stays as a quiet line. A message that is only blank lines does not count as having written one.
- An error that is the whole message no longer sits under an extra gap: it lines up with the other messages.

## [0.6.25] - 2026-12-08

### Added

- A **New one-off chat** row under New chat (⌘⇧N) starts a chat in `~/.pigi/one-off-chat`, a scratch directory that joins the bottom of Projects and stays there however many projects are opened afterwards. It is created the first time the row or the shortcut is used.
- **New task** has a shortcut of its own (⌘T) and shows it in the sidebar, like New chat and Open project. It opens the inline name row even when the Tasks group is collapsed, and works from the Files and Git tabs, where the row lives.

### Fixed

- A sidebar row that ends in a shortcut keycap no longer wraps its label onto a second line when the keycap appears on hover: "New one-off chat" now stays one line and shortens with an ellipsis instead.

## [0.6.24] - 2026-12-08

### Changed

- The sidebar's collapse chevron has a 20px hit box again instead of 16px, so the arrow a fork or a subagent group draws is as easy to hit as it was before 0.6.23. The connector still stops exactly where the title starts.

### Fixed

- Renaming a task from its right-click menu puts the caret in the name instead of leaving the row focused nowhere. The menu unmounts before the name becomes editable now, so nothing takes the caret back; typing, Enter, Escape and clicking away behave as before.
- The session rows in the sidebar are lighter than their project or task row but no longer as light as `/70`: they sit at `/85`, which keeps the folder darker than both its label and its sessions.

## [0.6.23] - 2026-12-07

### Changed

- A sidebar tree now reads as three levels instead of one. The `Tasks` and `Projects` labels are no longer faded, a project or task row is at full strength, and the sessions under it are lighter, so a long Chinese or lowercase task name no longer looks like the session below it. Bolding the folder was tried and dropped: at that weight every folder looked like a second section label.
- Hovering, pressing or selecting a session no longer darkens its text — the row keeps the session level's own colour, and the background tint alone says what the pointer or the selection is on. The tint used to lift the current session to its folder's colour, which flattened the level it sits under.

### Fixed

- Scrolling with the trackpad over a code block or a table scrolls the transcript instead of stretching the block. Chrome makes a nested scroll container bounce on the axis it cannot scroll, and a markdown block used to scroll vertically as well as sideways; code blocks, tables and tool output are sideways-only now. The block also no longer takes the whole gesture when a flick carries a sideways component, which is why the second attempt used to work.

## [0.6.22] - 2026-12-04

### Fixed

- In the sidebar, a subagent group's label and the sessions inside an expanded group no longer carry the width of a collapse chevron they do not draw: a row's own column holds the chevron's box only when that row has forks or subagents, and a row without one follows its connector tick directly, so a plain level steps 0.6.18's 12px instead of 28px. Rows with forks or subagents keep their chevron on their own branch, just past the tick, instead of in the list's left gutter, and the chevron now ends exactly where the title starts — no margin between the icon and the text.
- A session could go silent at the very start of the first turn and never answer: the automatic session-title call raced the turn onto the same model session and cut its stream, and the title it produced was often a chunk of the answer instead of a title. Sessions on the Cursor provider no longer auto-rename, which removes the race; renaming a session by hand still works.

## [0.6.21] - 2026-12-03

### Added

- Every composer has one directory picker: a `directory` button in the bottom row beside the attachment button lists your recent projects, and typing `$` opens the same list with the caret in its filter, so the next keystrokes filter it and Enter picks a directory instead of sending. The list opens above the prompt in the same inline style as the file list, and its last row always opens the system directory dialog. A pick replaces the `$` with a directory chip the prompt can keep growing after. Escape closes the list, puts the caret back in the prompt and leaves the `$` behind as ordinary text, so it stays possible to write one. A `$` glued to a word (`5$`) is never a trigger, and the `¥` a Chinese IME types for the same key opens the list too (half- and full-width). A `command` button first types the `/` that opens the command list at the prompt's first character, then `directory` and `file` open the directory and file pickers. The three sit in one monospaced row, split from the attach button by a hairline; each tints its `$`/`@`/`/` in the accent while its picker is open, and pressing it again closes the picker it opened.
- A task no longer keeps a list of working directories. Sessions run in the task directory and reach another repository through a directory chip, exactly like any other chat — one picker in every composer instead of a task-only one. Existing tasks lose the stale list and the instructions that pointed at it from their `AGENTS.md`, and the working-directory keys from their `task.json`, the first time the app reads them; a task whose `AGENTS.md` was reworded by hand keeps its own wording. Sidebar rows no longer show directory chips.

### Changed

- The composer's placeholder is `Ask anything` instead of a sentence listing every trigger character, pasted images and files, and path autocomplete. The bottom row now spells `$`, `@` and `/` on its own buttons, so the prompt does not have to teach them; dropping the rest of the sentence accepts that those three are what a placeholder can usefully say.

### Fixed

- In the sidebar, a session's collapse chevron now sits in its row's own connector box, just before the title, instead of the list's left edge: a forked session's chevron and its connector line now line up with its own branch, so a fork that also has a subagent group still reads as the branch point. Nested rows step one box per level, and a row's title starts in the same place whether or not it has a chevron.

## [0.6.20] - 2026-11-27

### Added

- The repository now checks what it refuses to break: the renderer's sandbox flags and content security policy, `local-file`'s size and file-type limits, the layering between renderer, preload, main and utility processes, a gzip budget for the renderer bundle, a line-count ratchet for the files that already grew past 800 lines, and an allowlist for the APIs that bypass the app's own boundaries (`docs/invariants.md`). `npm run report` prints the numbers they guard.
- `npm audit` and Dependabot run with CI, so a known CVE in a shipped dependency or a stale Electron is a red check rather than a surprise.

### Changed

- A long answer no longer makes the window stutter while it streams: the markdown is parsed on an interval sized from its length instead of on every batch (41ms per parse at 148KB, against a 16ms render interval), and a batch that does not change the drawn text costs no parse at all. The text still appears as it arrives; only the re-parse is throttled.
- Tool output and the `write` preview send only the text that grew since the last batch. A command printing 50KB and a file being written used to re-send the whole thing tens of times a second.
- Changing a pi setting no longer forks a new warm session process per click: the stale process is dropped at once, and the replacement is forked once the changes settle.
- The packages page reuses its health check (updates, load errors) for ten minutes, and re-checks after an install, a removal or an explicit refresh, instead of asking every registry and loading every extension on every visit.

### Fixed

- `local-file://` serves only regular files of at most 64MB: a model-named path or a symlink in a cloned repository could name a device or a multi-gigabyte file and stall the main process while it read it. On Windows it still serves a drive path, which the first version refused.
- A package's `pi.image` can no longer point the main process at a private address: loopback, link-local, unique-local and `.local` hosts are refused, including an IPv4 address mapped onto IPv6, and the final URL is checked again after a redirect.
- The page asks for no web permission it does not need (notifications, geolocation, media, USB): only the clipboard's sanitized write is granted, which is what the copy buttons use.
- The content security policy forbids objects, frames, form posts and a rewritten base URL, so a markdown or Mermaid bug has less to stand on.
- pi's settings file is written readable by its owner only; the rename used to publish it with whatever the umask allowed, and a temp file left by a killed write kept its old permissions.
- The CLI socket refuses a caller that parks unbounded work: at most 64 requests wait for a window and 256 are in flight, past which the request is answered instead of held.
- In a task's composer, only the first line starts to the right of the Add directory button; lines typed after it start under the button instead of staying indented for the whole prompt
- On macOS, the composer's line and paragraph motions (Ctrl+A/E, Cmd+←/→, Option+↑/↓) move the caret to the start and end of the current line instead of the whole prompt
- Arrow-key history recall puts the caret on the first line when going up and on the last line when going down, so a multi-line prompt can be stepped through

## [0.6.19] - 2026-11-27

### Fixed

- A long session list's "Show less" button pins to the bottom of the sidebar while scrolling again — Tasks section included — instead of sinking to the end of the list

## [0.6.18] - 2026-11-27

### Added

- Tasks: a New task button (under New chat) creates a git-initialised directory in ~/.pigi/tasks whose sessions coordinate work across several working directories. Naming happens inline in the sidebar with free-form names (spaces, CJK and emoji welcome), not in a dialog. An expanded task tucks its directories into its own row as small accent chips right under the task's name; clicking them opens an editor the size of a small textarea — chips with a hover X, Backspace deletes from the end — where typing fuzzy-searches recent projects and every directory any task uses, with a native directory picker pinned above the matches. Paths display shortened to ~ and long ones ellipsise in the middle, so the end of a path is always visible. Directories typed into the prompt join outright, appearing within a couple of seconds of the message that mentions them instead of when the run ends. A managed block in the task's AGENTS.md tells sessions to treat each working directory as their cwd and to write task documents into the task directory — pigi rewrites only that block, and only when the directories change, so the rest of the file (or its deletion) survives renames and emoji edits; Files/Git open the task's active working directory, and their project picker lists the task's directories ahead of projects.
- Working directories now promote themselves: as a task's session runs, every ten directories it touches (in tool calls, assistant messages and attached files, each kept with the sentence that mentioned it) go through one batched model call on the session's own worker — the provider path already warm from the run, so no cold start — with a final pass on whatever remains when the run ends. The ones the model scores at 0.8 or higher join the working directories outright; the rest stay invisible rather than piling up as suggestions. The call sees the task's name, its current and historical (cross-task) working directories, and the task's edit history: every add, removal and dismissal is logged in the task's state file and feeds the next verdict. A failed classification changes nothing, and the editor explains that directories collect on their own.
- A task's composer grows an inline Add directory button pinned to its front — typed text always lands after it (also in a new chat pointed at a task). It opens an upward picker — the task's own directories on top, every other directory (other tasks', then recent projects) merged below, each listed once, and a directory removed from the task stays out of its list — and the pick lands as a directory chip you can keep typing after; an Open button inside the filter input opens the system directory dialog. The button stays for the next one.
- Tasks can be renamed (right-click → Rename; the directory itself keeps its birth name), given an emoji icon from a picker whose palette is yours to edit (add, remove, drag to reorder), dragged into your own order in the sidebar, and hidden — hidden tasks leave the sidebar list until the eye toggle in the Tasks header shows them dimmed, and right-click → Unhide brings one back. The session switcher (Ctrl+R) searches tasks too, hidden ones included and marked; picking one resumes its latest chat or starts a new one. The new-chat composer can also start a session inside a task: its project picker lists tasks ahead of projects.

### Changed

- The sidebar's Tasks and Projects sections each collapse from a chevron on their header bar (the whole bar toggles, the state persists), and the sidebar scrolls as one plain list — both sections take their natural height instead of splitting the column in half
- The header is 36px, and its Chat / Files / Git tabs, and the right sidebar's Quotes tab, are full-height square tabs split by a single hairline — the active one marked by its label at full strength while the rest sit at the muted text colour, instead of a fill
- A new session is auto-titled as soon as its first prompt is sent instead of after three messages, so the name shows up right away
- Auto-titles are written in the language of the user's messages instead of whatever the titling model defaults to

### Fixed

- A session created or addressed with a differently-cased path spelling (typing `~/work/...` when the disk has `~/Work/...`) no longer gets a second identity: the session list shows its real running state, prompting it continues the running session instead of starting a parallel agent on the same transcript, and abort reaches it

## [0.6.17] - 2026-11-23

### Changed

- Both branch pickers list branches newest commit first, local and remote, instead of the current branch on top and the rest by name: the branch picked next is usually the one last worked on

## [0.6.16] - 2026-11-23

### Changed

- The header's Chat / Files / Git tabs, and the right sidebar's Quotes tab, are full-height square tabs split by a single hairline, on a 40px header — the active one on a light fill with the same text colour as the rest

## [0.6.15] - 2026-11-23

### Added

- Files tab: open several files as tabs (up to eight, remembered per project), step back and forward through the files you have read with ⌘[ and ⌘], and ⌘-click an identifier to jump to its definition — a language server answers first, and a tree-sitter search of the project answers when there is none
- ⌘-hover underlines the identifier a click would follow
- Opening a file no longer flickers: the file on screen stays until the next one is read and coloured

## [0.6.14] - 2026-11-18

### Added

- A Cursor code block titled with its source (`200:222:src/app.ts`) is drawn as a snippet of that file: the language comes from the file's name, the gutter numbers the file's lines, and the title or a gutter number opens that line in the Files tab

### Changed

- A file or diff quote carries the selected text under its reference, so the agent reads the lines the comment is about instead of having to open the file
- A quote taken from the Git tab names the branch it was read on, as a field of the quote: a message of quotes from one branch states it once (`On branch feat/x.` above the list) instead of repeating it on every item, since two branches can compare against the same base with the same line numbers

### Fixed

- A quoted line of code keeps its indentation: the first line used to be trimmed, so a quoted Python block arrived as a syntax error
- A quote dragged across a file or diff line no longer picks up the line numbers, which the quote now sends to the agent as text
- A Cursor snippet's gutter numbers stay in order while the block streams: a tail of several lines was drawn as one row numbered with the block's last line
- A commit's quote no longer names the checked-out branch, which need not be the branch the commit is on

## [0.6.13] - 2026-11-18

### Changed

- Forking a message no longer stops the reply that is still running: the fork copies the conversation as it stands, and the original chat keeps working in the background, finishing its turn and sending the messages already queued for it

## [0.6.12] - 2026-11-15

### Changed

- The session list no longer re-reads every session file in a project after each message: the worker caches the parsed list until a file changes, so switching projects and sending messages stay responsive on a project with years of history (a list of 338 sessions took 1.4s and now takes 11ms when nothing changed). A project's list also arrives progressively when it does have to be read
- The window's title is `pigi` rather than `Electron`
- The window that shows an update downloading is its own small page instead of the whole chat app, so it opens without loading a 6MB bundle first
- The composer's placeholder names what the input takes — `@` for a file, `/` for a skill or command, a path that auto completes, and pasting an image or a file — in a new chat and after a turn alike, so the shortcuts no longer have to be known in advance

### Fixed

- A remote-control result that spans several lines answers with an error instead of leaving the caller waiting for a reply that never comes
- Package icons stop growing the app's memory without bound: the cache holds a fixed budget instead of up to 100 full-size images, and a failed download no longer leaves a rejection behind

## [0.6.11] - 2026-11-14

### Added

- A markdown link to a folder opens the Files tree at that folder, expanded, instead of showing a file-read error

### Changed

- A source file up to 250k characters keeps its syntax highlighting (it used to stop at 90k and fall back to plain while the line count stayed the same); a single line past 400 characters is left plain, because tokenizing one is what actually cost seconds
- Find in a file or a diff also scrolls the code block the match sits in, so a match inside a horizontally scrolling block is brought into view, and no longer counts a match hidden under the line-number gutter as visible
- The window opens before the login-shell environment finishes resolving, so a slow shell setup no longer holds the launch on a white screen; every process pigi spawns (agent, terminal, session and package workers) waits for the resolved environment instead, so tools from the shell config are still found

### Fixed

- A markdown link with a line anchor (`other.md#L10`) opens the file at that line in the Files viewer instead of dropping the anchor
- The Git tab degrades instead of failing on huge changes: a summary read that times out or overflows (say, thousands of untracked files) shows the lists that were read with a notice, and a file's diff past the buffer limit truncates with the existing notice instead of erroring
- A right sidebar dragged wide no longer squeezes the main area to nothing at the smallest windows: the sidebar stops where the main area would fall below 240px (and at the minimum window its own 260px floor is what keeps the main area reachable)
- A package operation that times out now kills the npm and git processes it started; they kept running after the worker died and went on writing the install folder while the next operation ran
- The catalog reload that follows a package install can no longer be swallowed by an older in-flight reload, which left a newly added provider out of the model list until the next reload or restart

## [0.6.10] - 2026-11-14

### Added

- The git branch under the composer and the branch at the top of the Git tab are one picker: choosing a local branch there switches the working tree (`git switch`) instead of only naming it, and both the composer's label and the tab's diff follow the new branch. A refused switch says what to do about it — commit or stash, or finish the merge Git is still in the middle of — instead of dumping Git's file list or its advice about `--quit`
- While a session is running the branch under the composer is reread every 10 seconds, so a checkout the agent or a terminal makes shows up without waiting for the run to end; a project or session switch reads it once, from the new directory

### Changed

- The model picker's list keeps one height while a query narrows the results, so typing no longer resizes the popover or moves the search box
- The thinking level is a rail of the model's own levels instead of a menu that opened on hover, and it can be dragged: the white pill follows the pointer across the cells, the level is written on release, and the arrows step one level from the keyboard. It stays open while the level applies, so a level can be compared without reopening the picker

### Fixed

- In Minimal view, expanding the turn that is still running lands at its newest
  output and keeps following it, even when the reader had scrolled up to reach
  its header or another turn's expansion had released the follow

## [0.6.9] - 2026-11-13

### Added

- `pigi` can be put on the `PATH` of terminals outside pigi (macOS): Settings → Command line, or the app menu's **Install 'pigi' Command in PATH**, writes a `/usr/local/bin/pigi` symlink with one administrator prompt, and removes it the same way. The command runs on pigi's own Electron, so no Node install is needed. A link left behind by a copy that has since moved is recognized and replaced, a build macOS may relocate refuses to install, and a file another program owns is only replaced after asking

### Changed

- The app's bundle identifier is `pink.pigi` instead of the template `com.electron.app`, which every Electron app that never changed it shares. The AppUserModelID matches it, and the Windows installer's `guid` is pinned so a Windows build upgrades over the old install. An installed macOS copy cannot update across this one switch — Squirrel checks the update against the identity the app was installed under — so its first install fails once at Restart, and the error's Download action installs the DMG by hand. macOS asks again for folder and notification access afterwards
- Auto-update checks every hour instead of every two hours, and a downloaded update no longer stops the checking: a release published afterwards is downloaded too, so leaving pigi running still restarts into the newest version
- The update window puts its action under the status instead of beside it, labels it "Install and Restart", and uses the system's neutral white or dark surface instead of the app's theme colours; that button no longer changes colour on hover

### Fixed

- A long error in the update window wraps instead of being cut off mid-word

## [0.6.8] - 2026-11-13

### Added

- `pigi subagent --notify` starts a subagent and returns at once; when the child finishes, pigi writes a `pigi.subagent` message into the session that started it (a notice card, not a turn the user appears to have typed), resuming that session if it had stopped, so it can read the reply with `pigi session wait <session>` instead of holding a bash call open for minutes. The bundled `pigi-cli` skill now recommends this way of running a subagent

### Fixed

- A Mermaid diagram opens in the zoom overlay with the whole drawing in view, fitted to the window, instead of at the size it was drawn: a diagram larger than the window used to open as a cropped slice. Pinch, ctrl+wheel or `+` zooms in from there, and dragging pans what no longer fits. Closing a zoomed diagram returns to the whole drawing first, so it lands on the preview the message shows instead of a zoomed slice

## [0.6.7] - 2026-11-13

### Changed

- Long sessions stay smooth in Minimal view while the agent writes: only the message being streamed is redrawn, not every message above it, and the minimap updates only when the session actually changes
- Typing in the composer while a reply streams no longer stutters: the input is left alone as text arrives
- Sessions with many tool calls no longer slow down as the count grows, and a very long session reopens faster
- The packages catalog keeps the icons of the 100 most recently shown packages instead of every one seen in the run

### Fixed

- A terminal keeps the output that arrives while the window is reloading instead of dropping it
- A theme with a malformed `rgb()` or `oklch()` value is rejected instead of writing `NaN` into every color token and breaking the whole color scheme
- Pasting a truncated package link, such as an npmjs.com URL that ends in `%`, no longer throws
- `pigi` rejects a `--timeout` outside 1 to 86400 seconds instead of reporting a timeout immediately

## [0.6.6] - 2026-11-12

### Fixed

- A timeline whose descriptions are long — Chinese ones especially — no longer draws the text of one column over the next: each description is broken into lines that fit the column it is centred in
- Clicking a Mermaid diagram that the message had shrunk to fit now opens it at no less than the size it was drawn at, up to the overlay's zoom limit, so the text inside a box is readable; the part that no longer fits is panned to instead of being scaled back down to the size the message already showed, and it keeps that size when the window changes

## [0.6.5] - 2026-11-12

### Changed

- A quote or file comment you have started typing stays open where it is when you click elsewhere, instead of being saved; Enter or Save saves it, Escape discards it. Switching session or file saves it to the session and file it was written for, and Send in the quote panel includes it
- The Git tab remembers whether you last chose Split or Unified diffs, across projects and restarts

## [0.6.4] - 2026-11-12

### Fixed

- Perl files ending in `.pm`, `.t` or `.psgi` are now syntax-highlighted in the Files and Git tabs and in read/write tool output, not just `.pl`
- Bazel files (`BUILD`, `WORKSPACE`, `*.bazel`, `*.bzl`) are highlighted, with Python colors since there is no Starlark grammar
- A script with no extension (or one that does not name a language, like `.cgi`) is highlighted by its `#!` line, e.g. `#!/usr/bin/perl` or `#!/usr/bin/env python3`
- The Files and Git tabs highlight every language the chat already did, such as Terraform, Protobuf and log files; `.el` files are highlighted as Emacs Lisp instead of Elixir

## [0.6.3] - 2026-11-12

### Changed

- Accent colors stay close to the color you picked, custom colors included: every color is darkened by the same small proportion instead of being pushed dark until white text passes, so Pink buttons are no longer raspberry. On a light theme the lighter colors are lower contrast than before
- In dark mode, accent buttons are a little darker so they no longer glare, and the tint behind your messages and the Working bar is strong enough to see
- Orange, Green and Graphite buttons have white text again instead of dark text, like every other accent color; Yellow buttons, and custom accents as light as Yellow, keep dark text, since white is unreadable on them
- With Yellow or a similarly light accent, links, icons and focus rings on a light theme use a deeper shade than the buttons so they stay readable on white; Yellow links are gold rather than brown
- On a custom mid-grey or tinted background, accent buttons and links stay visible instead of blending into the page or turning black
- Link buttons and the package icons and Update button use the accent's text color, as links do, instead of the button fill

## [0.6.2] - 2026-11-12

### Changed

- A larger or smaller UI text size now resizes what holds the text along with it — sidebar, file and Git rows, message bubbles, the composer, menus, buttons and form fields — so icons, row heights and padding keep their proportions instead of the text crowding a fixed box. The header tabs follow up to a 17px text size, so they always fit the title bar

### Fixed

- `PI_CURSOR_SETTING_SOURCES` set in your shell config now takes effect when pigi is launched from Finder or the Dock, as it does in the pi CLI
- A long error under an assistant reply now wraps inside its box and keeps its line breaks instead of running off the side; the box matches your message bubbles in width and shape, and folds past seven lines behind Show more
- A long URL or path in _Install a package_ no longer stretches the dialog past its edge; the preview truncates it instead
- A long toast shows its first three lines; hover it to read the rest

## [0.6.1] - 2026-11-10

### Fixed

- MCP servers configured in `mcp.json` now load in every session, as 0.6.0 promised; 0.6.0 never connected them. `-builtin:mcp` in pi's `extensions` setting turns MCP off, as in the pi CLI

## [0.6.0] - 2026-11-10

### Added

- In Files and Git, click the project name to search and switch the project those tabs browse without leaving the session. Each session remembers its own choice, and quotes taken there still go to the session, naming the full file path when it is outside the session's project.
- codemode: the agent can run one JavaScript script that calls several tools at once, or filters a large result before it reaches the model. The card shows the script, the calls it made and what it printed. It is on by default: added to whatever tools the settings select, even a list that never names it, and written into pi's `defaultTools` as `+codemode` the first time the app loads the settings so the Tools row shows it. It adds up to about 3000 tokens of tool declarations to every request; to turn it off, list `-codemode` in _Default tools_ under Settings → Advanced.
- Prompt cache: when pi refreshes the prompt cache in the background during a long tool run, the transcript shows a small `Cache warmed` notice where it happened, with a `?` that explains what the refresh bought — the notices are stored in the session, so they come back when the session is reopened

### Changed

- Upgraded pi SDK from v0.80.10 to v1.5.0, bringing the current model catalog (GPT-6.1 Terra included; Realtime and image-only models no longer appear as chat models), MCP servers configured in `mcp.json`, and prompt cache warming for Anthropic models during long tool runs. The Azure provider is now `azure` instead of `azure-openai-responses` — sign in again if you use Azure, and the default OpenAI model is now `gpt-6.1-sol`

## [0.5.9] - 2026-11-08

### Fixed

- The sidebar remembers which sessions are collapsed and which subagent groups
  are open across restarts.

## [0.5.8] - 2026-11-08

### Added

- Right-click a file or folder in the Files tab sidebar to copy its name or
  relative path. The path in the file viewer's title bar can be selected, and a
  copy button appears next to it on hover.
- A Comment on file button in the Git tab's diff header adds a quote comment
  on the whole file's diff to the quote panel.

## [0.5.7] - 2026-11-08

### Changed

- A collapsed project no longer shows an unread dot for subagents that
  finished; only your own sessions mark it.

## [0.5.6] - 2026-11-08

### Added

- A Packages page, below Open project in the sidebar, for pi packages. The
  Installed tab shows each package as a card with its preview image, author and
  how old the installed version is; open one to see its extensions, skills,
  prompts and themes, and update or remove it in place, or update them all at
  once. The Marketplace tab browses and searches the pi package catalog, with
  each package's README before installing. Install from… installs any npm, git or
  folder source for every project (`pi install …` lines included, or pick the
  folder). Changes apply to open sessions without restarting, and a failed
  install shows npm's or git's reason with the full output.

- `pigi session status` shows whether a session is running, its message count
  and its latest tool call and text; `pigi session abort` stops it.
- `pigi session list` filters by `--running`, `--subagent` and `--parent`, lists
  every project with `--all`, and prints short ids. Every command takes a
  session id or a unique prefix of one in place of the file path.
- `pigi subagent --timeout <s>` stops the child when the time runs out, and
  `pigi session wait --stop` stops the session when the wait times out or is
  cancelled.

- A session with forks or subagents has a chevron in the sidebar that
  collapses them.

- pigi sends usage data and crash reports, under a random install id, to its
  own endpoint: launches, prompts sent (not their text), tabs and shortcuts
  used, and errors with paths, hosts and keys removed. Never prompts, replies,
  code or project names; turn it off in Settings → Privacy or with
  `DO_NOT_TRACK=1`. Details at [pigi.pink/privacy](https://pigi.pink/privacy)

### Changed

- Skills in the chat and the message box show a wand instead of a cube, the
  same icon the Packages page uses for skills.
- The sidebar's "show more" limit counts five top-level sessions; their forks
  and subagents no longer use up the rows.
- The subagent group row no longer spins while subagents run; its label says
  how many are running.
- Forks and subagents in the sidebar indent less, with a shorter connector,
  leaving more room for their titles.
- `pigi subagent` prints the child's id and path as it starts, also with
  `--json`.

### Fixed

- `pigi subagent` and `pigi session wait` keep waiting when the pigi window
  reloads, instead of failing while the session runs on; a child aborted by its
  caller or timeout is still stopped after a reload.
- `pigi session wait` on a session the window had not opened returned at once
  with an empty reply while it was still running.

## [0.5.5] - 2026-11-07

### Added

- A file path in chat with a line suffix (`src/app.ts:55-56`, `:L55`, `#L55-L56`)
  opens the file at those lines and highlights them

### Changed

- File paths in replies are drawn as the same chips as in sent messages, in
  prose and in code spans alike
- Quoted file lines read `@src/app.ts:55-56` instead of `@src/app.ts:L55-L56`,
  and a sent message's chip includes the line range

### Fixed

- Stopping a response that an extension then follows with a context compaction keeps the working bar visible until the compaction ends, instead of showing the session as idle

## [0.5.4] - 2026-11-07

### Added

- A `pigi` command for agents and terminals inside pigi. `pigi subagent "<task>"`
  runs the task in a fresh child session of the calling one, with the same
  model and thinking level unless `--model` or `--thinking` says otherwise, and
  prints its final reply, for example to have a second session review the
  first one's changes. `pigi session list|create|prompt|wait` drive other
  sessions; a bundled `pigi-cli` skill tells agents how to use it
- Subagent sessions gather in one collapsed row, first under their parent in
  the sidebar, with their count and running state
- A failed update offers "Download pigi" to install the latest release by hand

## [0.5.3] - 2026-11-07

### Added

- Number fields in Settings have up/down steppers (arrow keys work too) that
  apply each step at once; text and code font sizes also apply as you type
- The Files tab shows images, fitted to the pane and refreshed when the file
  changes on disk; SVG files get a Preview/Source toggle
- Clicking an image in chat, attachments, tool output or the Files tab opens it
  enlarged, with trackpad pinch to zoom and two-finger scroll to pan
- Settings → Chat → "Pin minimal view sent message" (shown in Minimal view),
  off by default: the view follows the reply at the bottom, with a few lines of
  room under your message for the reply to start in; on, it holds your message
  at the top
- pigi reopens the session that was open when it last closed
- File paths in chat replies link to the file when it exists, led by its file
  icon, and open it in the Files tab, including files outside the project. A
  path in prose needs a `/`; a bare file name links from inline code
- Sent messages show `@file` references and completed paths that exist as the
  same chips the composer showed; a file chip opens it in the Files tab
- Hovering the last message of a finished run shows when it ended and how long
  the run took, next to the message actions, in every chat view

### Changed

- The chat column and composer are wider, 920px instead of 820px
- Accent colors are the macOS set: Blue, Purple, Pink, Red, Orange, Yellow,
  Green and Graphite; a saved retired color switches to the nearest one.
  Orange, Yellow and Green buttons keep their color with dark text instead of
  turning muddy under white text
- With a light accent such as Yellow, your message bubbles, the Working bar and
  its icon use the bright accent instead of a dark, beige-looking one
- The window opens at 1440×900 instead of 1200×800, capped at 90% of the
  screen
- Settings controls share a few consistent widths: short numbers, long
  numbers, dropdowns and text fields each line up with their kind
- Settings descriptions are cut down to the ones that tell you something the
  label does not
- Sidebar rows in the main, Settings, Files and Diff sidebars tint with the
  theme accent on hover, and the main and Settings sidebars on selection too
- Switching the chat view (Show All, Compact, Minimal) from the session toolbar
  lands at the end of the conversation
- The update window puts its buttons beside the status instead of under it;
  a finished download offers only "Restart", and closing the window leaves
  the update in Settings
- Terminal selection is a fixed light blue instead of following the theme
  accent

### Fixed

- An `@file` reference followed by CJK punctuation (`@a.md，`) ends at the
  punctuation instead of taking it into the path
- A code block or table that was part of a selection no longer stays
  highlighted after a click elsewhere in the chat clears the selection
- Hovering the message minimap no longer lifts the chat column and composer
- Image thumbnails in sent messages no longer show through the Files and Git
  tabs
- Clicking outside the selected text (margins, header, sidebar) clears the
  selection and its Quote button
- Hovering the message minimap no longer shifts the window up, cutting off the
  header and revealing half of the closed terminal
- The right sidebar on the new chat screen dims its content over a solid
  background instead of turning see-through
- A streaming reply followed in show-all or compact view no longer jolts up
  and down when a tool call or a code block arrives
- The update window uses your theme instead of the default one
- The right sidebar button shows its dot for a pending global comment, not only
  for quotes
- A collapsed project keeps its running sessions listed after a visit to the
  Files, Git or Settings view
- Clicking a project folder only expands or collapses it; it no longer switches
  the Files and Git tabs to that project

- Arrow-key history recall places the cursor on the first line instead of the last
- Two-finger scroll in an enlarged Mermaid diagram pans instead of zooming
- An image inside a link opens the link instead of also enlarging

## [0.5.2] - 2026-11-05

### Added

- Cmd+F finds text in the minimal chat view, the open file in the Files tab and
  the open diff in the Git tab

### Changed

- An open right sidebar stays open, dimmed, on the new chat screen instead of
  hiding, and comes back to life in the next session
- Switching away from the Files or Git tab and back keeps the open file or diff
  where it was scrolled, along with Preview/Source and the whole-file view
- The right sidebar's Quotes tab matches the header tabs, and the header tabs
  use a slightly smaller type size, with the chat title kept at its size
- Quotes from the Files and Git tabs send the file reference on its own line,
  with only the quoted text marked by `>`

### Fixed

- Sending quotes from the Files tab switches to the Chat tab, as it does from
  the Git tab
- Chat search no longer opens over the Files or Git tab when Cmd+F is pressed
  there
- Switching sessions quickly, while one is still loading, opens the session
  clicked last, and the Files and Git tabs show that session's project

## [0.5.1] - 2026-11-04

### Added

- A collapsed project shows a dot when one of its hidden sessions has
  finished unread

### Changed

- The welcome page shows the pigi icon and Open project / New chat buttons
  with their shortcuts
- Projects remember whether they are expanded or collapsed across restarts

## [0.5.0] - 2026-11-04

### Added

- The Git tab, replacing the Diff placeholder, has three views: Git status
  (staged and unstaged changes, with stage all / unstage all), Diff (against
  the main branch or any ref, the uncommitted changes, or the last commit)
  and Commits. Diffs are syntax highlighted with the changed words marked,
  unified or side by side, can show the whole file, and quote selected lines
  into the chat like Files does. The tab refreshes as the agent changes files
- While Files or Git is open, the Chat tab shows a spinner while the agent
  runs and a dot once it finishes
- The Files tree shows a directory holding only one directory as one row
  (`main/java/com/example`)

### Changed

- The Diff tab is now the Git tab; a custom shortcut for it resets to ⌘3
- The right sidebar is open or closed for all sessions alike, and starts
  closed
- The Chat, Files and Git tabs are taller with larger text
- Sending quotes keeps the quote sidebar open, and a global comment can be
  sent without any quote

### Fixed

- The Files tab moves up with the terminal instead of being covered by it
- The sidebar can be dragged wider, and its resize handle works along its
  whole height

## [0.4.30] - 2026-11-01

### Added

- The main window has fixed Chat, Files and Diff tabs (⌘1/⌘2/⌘3, shown on
  hover). Files puts the project tree in the sidebar with file icons and a
  ⌘P file search, shows source with line numbers or rendered markdown, quotes
  a selected line range (`@src/app.ts:L10-L20`) or a rendered markdown passage
  (`@docs/readme.md > passage`), and remembers each project's last opened
  file. Relative markdown links open their target in Files and relative images
  load from the project. Double-clicking the Chat tab renames the session. Diff
  is a placeholder for now

### Changed

- The Chat tab is wider (240px) and the Files tab uses the same closed-folder
  icon as the sidebar's project rows
- The file palette and session switcher sit near the top of the window,
  inside the title-bar padding, and the palette's search field and rows are
  more compact
- The Files sidebar uses the Chat sidebar's folder icons and shows a larger
  project name with an info icon that reveals the ⌘P hint on hover

### Fixed

- The Files tree and the open file follow filesystem changes automatically:
  new, renamed and deleted entries reload their folder, edits reread the
  active file, and the refresh button is gone
- Markdown previews use the same body and code-block type sizes as messages
  and the source viewer
- At narrow main widths the workspace tabs shrink and keep their labels before
  becoming icons, instead of being clipped; when the header is tight the
  toolbar's secondary actions move into a `...` menu so the session tree,
  terminal and view mode stay reachable
- Very large source files (over 2,500 lines or 90k characters) open as plain
  text instead of spending a long frame highlighting them
- Re-opening a file refreshes its contents, file quotes for paths with spaces
  keep the path intact, and the ⌘P file palette leaves the sidebar usable
- The terminal no longer shows a faint horizontal line along its top and
  bottom edges when the window's zoom is not 100%
- The message list's scrollbar no longer appears on its own: not when a
  session opens, and not while messages stream in (compact and show-all views
  included). It appears while you scroll the list yourself — wheel, touch, or
  keyboard — and stays available on hover and drag

## [0.4.29] - 2026-10-30

### Added

- Messages an extension injects appear in the transcript as a card labelled
  with the customType, its text rendered as markdown and its images as
  thumbnails, instead of being invisible. A letter from another pi session is
  one of them

### Changed

- A code block whose language is not one with a fixed spelling now shows it
  with a capital first letter (`rust` as `Rust`), and a block with no language
  is labelled Text instead of plain text
- The message minimap's rail is shorter: its widest line is 32px (was 48),
  and the shortest stays 8px
- A minimap of six messages or fewer draws its lines at a third of the
  column's width, where it used to draw them at a quarter

### Fixed

- The minimal view no longer starts a working timer for a slash command or
  skill before the agent has produced any work, so an extension command that
  runs on its own is not shown as an endlessly working turn

## [0.4.28] - 2026-10-30

### Changed

- The sidebar's project rows sit at 80% foreground instead of full strength,
  so New chat and the hover actions keep the strong colour
- The toolbar's View menu keeps its compact 13px rows, accent-tinted checked
  item and inline check, now without the extra gap between rows
- Menus and searchable lists share one selected-row treatment: a tint of the
  theme accent, the label in the accent, secondary text muted, and the check
  beside the label
- The thinking-level flyout keeps the model list's body size on tighter rows
  and enters with a soft fade, so it no longer pops in
- A minimap of six messages or fewer draws its lines at a quarter of the
  column's width, and the rail only takes the width its lines need, so its
  hover area no longer reaches past the lines
- The message list draws its own scrollbar: no track, an 8px capsule thumb
  with tapered tips that widens to 12px while hovered or dragged instead of
  Chrome's platform rail widening with a track, shown while the list scrolls,
  is hovered or is dragged, and measured by the square root of the visible
  fraction so a long transcript keeps a thumb worth grabbing

## [0.4.27] - 2026-10-30

### Changed

- Markdown tables sit one step below prose, so a dense grid no longer reads as a
  larger paragraph
- Task lists show a single checkbox instead of a checkbox and a bullet, and the
  checkbox follows the message's text size
- The user's message bubbles and the working, steer and follow-up bars carry a
  faint tint of the accent instead of the grey surface
- The sidebar reads as a hierarchy: "Projects" is a small semibold label and a
  project name keeps the full foreground colour at regular weight, while its
  sessions are quieter
- The View menu uses the app's translucent popup and shadcn's item spacing, and
  its edge is a hairline instead of a faint ring
- The minimal view's divider is a hairline border, so it keeps one thickness

## [0.4.26] - 2026-10-29

### Changed

- The minimap's lines are a little heavier — 1.5 CSS px instead of 1, always at full strength instead of fading until you hover it, and one length up to six messages, where a three-line session used to draw three different lengths that read as a mistake rather than a shape
- Their colour now follows the contrast slider instead of being a fixed 50% of the muted text colour, so the rail goes from a faint grey at the slider's bottom to nearly the secondary text at the top

### Fixed

- Message minimap lines keep one weight down the whole column: they are drawn into one SVG measured in device pixels, so a scaled display or a page zoom no longer makes some lines thicker than their neighbours

## [0.4.25] - 2026-10-27

### Changed

- Headings are a six-step ladder that ends at body size: the fourth, fifth and sixth levels used to render as plain text, and every level now has its own line height, with the break above a heading that opens a section twice the paragraph gap
- A table's rows sit on a tighter line, a quote is indented further with its rule ending at the last line, and the padding inside inline code and around a horizontal rule follows the text size instead of staying at fixed pixels

## [0.4.24] - 2026-10-27

### Changed

- Corners are a little rounder across the window: buttons, inputs and rows sit at the app's 14px control tier and menus, dialogs and cards at 20px
- Small text keeps its size on the body's roomier line spacing, and three 17px titles (dialog and sheet titles, the session tree's search field) render at 15px
- The message minimap fades out instead of vanishing in one frame, and a list that is fading takes neither a click nor a tab stop
- Settings are written the moment you change them, one setting at a time: a change survives quitting the app, and one control can no longer overwrite a value it never touched

### Fixed

- In dark mode the composer is one colour: the model row no longer sits on a lighter band than the input above it
- The thinking label's sweep is a highlight again; on light themes it looked like a dark bar travelling across the text
- Ordered list items sit at twice the prose step, so a numbered list of short steps reads as separate actions

## [0.4.23] - 2026-10-27

### Added

- A full-page settings view (⌘ ,): Appearance, Chat and Shortcuts for pigi, and Models & Thinking, Message Delivery, Compaction, Retry, Resources and Advanced for pi, with a Global / This project switch
- Appearance settings: mode with a live preview, accent, background and foreground colours, contrast, text and code fonts and sizes
- Named themes (pigi, GitHub, Catppuccin, Nord, Gruvbox, Everforest, Notion, Linear), and copying the current look out as a theme file or pasting one back in
- 18 code themes and 12 diagram themes, each drawn under its picker as you choose
- Mermaid diagrams in messages: drawn as they stream, with a source switch, a zoom overlay and text that stays selectable

### Changed

- pigi's settings live in `settings.json` in the app data folder, migrated from localStorage on first launch
- The accent colours the app: solid buttons, the checked switch, links and sidebar actions
- Corners are continuous superellipses, sized by role, and the composer sits one tier above the transcript's cards
- Two type families, one for text and one for code; markdown headings and tables follow the text size
- Message spacing follows the text size, and a change of kind of block sits wider than two blocks of the same kind
- The Chat settings page is one row: a Default view switch instead of three described options
- The minimal view's shimmer runs inside the glyphs instead of revealing a second, brighter copy through a moving window
- Sidebar and menu rows show their shortcut as a keycap on hover
- A sent quote opens with its number on the quoted line

### Fixed

- The pi settings pages load in an unfocused or occluded window
- Opening a pigi settings page no longer reads pi's settings files, and a pi value outside its declared range is refused instead of written
- A settings file that cannot be parsed is left alone instead of being replaced
- Popover, dialog and context-menu surfaces keep a visible hairline around their corners
- Tool status, diff, toast and warning colours follow the theme, so they stay readable in dark mode
- The terminal follows the code font and size, and the native window chrome and menus follow the chosen appearance
- Code blocks use a dark palette in dark mode, every token clearing 3:1
- A streaming code block is highlighted on a throttle instead of on every chunk, so long output no longer stutters
- Update checks no longer pull the window mid-countdown, and the update window closes itself when a background check finds nothing
- Message minimap lines are one device pixel thick on every display
- The minimap's hover list opens flush against the side edge and covers the lines
- The minimap list works from the keyboard: Tab reaches its rows, Enter opens it, Escape closes it and returns to the lines
- The live state label's letters no longer look doubled
- With reduced motion the live state label pulses at a fixed pace

## [0.4.22] - 2026-10-24

### Fixed

- The update window sizes itself to its content, so a download's Cancel and Install buttons are no longer clipped off the bottom
- "Check for Updates" opens the window when a background check is already running instead of appearing to do nothing
- "Install and Restart" says "Restarting to install…" while the bundle is swapped in, and "Later" only closes the window

## [0.4.21] - 2026-10-24

### Changed

- The update window sits higher over the main window, and "pigi is up to date" counts down the two seconds it stays on screen

## [0.4.20] - 2026-10-24

### Changed

- The update window is a normal titled window that sizes itself to what it has to show: one line for a check, a progress bar and its buttons while a download runs
- It reads like a system update dialog, with the app icon, a bold status, a progress bar and a byte count
- "Check for Updates" opens its window immediately, and "pigi is up to date" is shown there instead of as a notification in the main window
- Settings menu rows match the size of the sidebar row they belong to

## [0.4.19] - 2026-10-24

### Added

- "Check for Updates…" in the macOS app menu, following the update status

### Fixed

- The update dot and the download progress bar use the theme accent instead of a hard-coded blue
- Background update checks are spread by ±10 minutes instead of landing on a fixed cadence

## [0.4.18] - 2026-10-23

### Added

- pigi updates itself: a downloaded update lights a dot on Settings, which offers "Update to <version>" and restarts into it
- "Check for Updates" in the Settings menu, with a progress window that can cancel the download

## [0.4.17] - 2026-10-23

### Fixed

- Cmd+Enter sends the quotes again after quoting a passage in a session whose quotes panel was already open

## [0.4.16] - 2026-10-23

### Added

- Dragging either sidebar past its minimum width collapses it, with the same animation as the toggle; dragging back out reopens it
- A plus under the quotes adds a global comment on all of them, sent after the quotes and labelled as such
- Cmd+Enter sends the quotes while the right sidebar is open, and the shortcut is shown on the Send button

### Changed

- The right sidebar can be dragged much wider on a large window, and narrows again when the window does
- Sent quotes form a more compact message, without blank lines between them

### Fixed

- Sending the first message of a new session no longer opens the right sidebar just because another session had it open; each session remembers its own sidebar

## [0.4.15] - 2026-10-23

### Added

- Quote passages from the conversation: select text in a message and a Quote button appears (or press Q); add a comment, and the quotes collect in a right sidebar where they can be edited, deleted and sent as one message. Unsent quotes are kept across restarts

### Changed

- Unsent text in the chat input is kept across restarts, for each session and for the new-chat screen

### Fixed

- When an extension compacts the context right after a response, the working bar stays visible and messages sent during compaction show in the queue
- Editing a message whose response was stopped mid tool call goes back to before it instead of reporting that there is no reply to leave
- Moving the session to the message it is already at keeps a model or thinking level change made after it
- After going back to before the first message, the session tree opens the newest version
- Buttons and other controls show a focus ring only while navigating with Tab or the arrow keys

## [0.4.14] - 2026-10-22

### Added

- A session that finishes while you are in another one shows an accent dot in the sidebar in place of its time, until you open it
- Edit any message you sent: the conversation goes back to before it, without a summary, and the message returns to the chat input

### Changed

- The branch summary prompt's two answers are styled alike, with no highlighted default
- The path completion list opens above the path you are typing, and folders no longer end with `/`

### Fixed

- Extension commands such as `/plannotator-review` show a terminal icon in the chat input, matching the sent message
- Spinners keep turning while the app is busy, for example while a long tool output streams in
- A message taken back to the chat input keeps its images and files instead of showing them as text

## [0.4.13] - 2026-10-21

### Added

- Attach files and images with the `+` button, by pasting, or by dropping them on the chat input; messages sent while the agent is working keep their attachments
- Images and files you send appear inside your message; click one to see it larger or to preview it
- Type `@` to reference a project file: recent files show first, then results narrow as you type
- Type a path to complete files and folders with fuzzy matching; a completed path becomes a chip, and Backspace goes up a level
- Skills, slash commands and `@` references show as labels with icons, in the chat input and in sent messages
- A button at the top of the sidebar, or Cmd+B, hides and shows it

### Changed

- Choosing a project with `#` returns focus to the chat input
- New sidebar icons, and the session title in the toolbar no longer has one in front of it
- Send and stop buttons use the accent colour, and the chat input's lines are taller

### Fixed

- Stopping the agent puts queued steer and follow-up messages back in the input in the order you sent them
- Sending the same steer message twice shows both instead of hiding the second

## [0.4.12] - 2026-10-17

### Changed

- The session list and the chat area meet in a straight line, with the hairline between them running the full height of the window
- The macOS download is named `pigi-arm64.dmg`, so the site can link to the newest release as soon as it is published

## [0.4.11] - 2026-10-12

### Added

- Session tree: the tree button in the session toolbar (or `/tree`) shows every branch of the session — search it, filter by User, Assistant, Tools or Summaries, hover a row to preview the message, and pick one to continue from there
- A move that would leave messages behind can summarize them first, and a running summary can be cancelled
- Fork any message into a new chat, with the same model and thinking level; forking before one of your messages puts it back in the input
- Forked chats are listed under the chat they came from
- Every message shows `tree` and `fork` actions on hover, with a `?` that explains the session tree
- The new-chat input keeps its draft across restarts

### Changed

- Tooltips use the app's surface colour instead of black, and icons are drawn slightly bolder

### Fixed

- Draft text is no longer lost when switching between a session and the new-chat screen
- Narrowing the window keeps the chat input and the streaming queue aligned with the messages

## [0.4.10] - 2026-09-11

### Changed

- Auto-follow keeps the message list glued to the exact bottom, and every auto-scroll lands fully at the end
- Scrolling up more than a few lines stops the follow, and scrolling back down resumes it; small wheel nudges no longer stop it
- The Working bar and queued messages reserve their own space below the list instead of covering the transcript
- Less empty space below the last message

### Fixed

- Content that grows after it appears no longer leaves the list stuck short of the bottom

## [0.4.9] - 2026-09-11

### Added

- The session toolbar is a title bar region: drag anywhere on it to move the window

### Changed

- Picking a model keeps the picker open and asks for a thinking level, so a new model can be confirmed in one go
- Tool cards shift less while a tool runs: edit and write cards reserve their height up front, and command output is capped sooner
- Long lines in tool output scroll horizontally instead of wrapping
- The chat input's maximum height before scrolling is halved
- The login dialog has OAuth and API key tabs side by side, with the API key form always visible
- Terminal tabs are slightly taller

### Fixed

- New sessions no longer start without gateway or OAuth models after another process refreshes a login token; logging in or out is picked up by every session
- A collapsed project no longer makes the sidebar wobble sideways
- Queued steer and follow-up messages no longer cover the transcript
- Selected text in the terminal is clearly visible in both themes
- Resizing the window no longer stutters or makes messages jump at 768, 1024, 1280 or 1536px
- Opening or resizing the terminal no longer covers messages
- Dragging the sidebar edge or the terminal handle follows the pointer and no longer re-renders the app on every move
- The git branch in the chat input refreshes when you create a session, switch sessions or switch project
- Code blocks, tables, tool output and the login dialog no longer rubber-band when scrolled past their edge on macOS
- Tab bars lay out horizontally and highlight the active tab, and the active terminal tab shows its grey background again

## [0.4.8] - 2026-09-07

### Added

- Cmd+Shift+[ and Cmd+Shift+] cycle through threads in the current project, wrapping at the ends
- `/reload` reloads extensions, skills, prompts, settings and context files without restarting the session

### Fixed

- Switching back to a session restores the position you left it at
- Auto-follow no longer stalls or vibrates while output streams in
- Arrow-up/down history recall respects soft-wrapped lines

## [0.4.7] - 2026-09-06

### Fixed

- Streaming message lists no longer freeze mid-turn or jolt when a turn finishes
- Auto-follow keeps following while the latest message is fully visible, instead of stopping at random
- Switching sessions restores your exact scroll position
- Opening the terminal no longer shifts the message list
- Read groups no longer freeze while the model thinks between file reads

## [0.4.6] - 2026-09-01

### Added

- Extension commands appear in the slash command menu, and extension notifications arrive as toasts
- Slash commands render as a styled pill instead of a plain text bubble

### Changed

- Read groups say "Explored N files", collapse git read-only commands separately, and show the thinking count while streaming
- More commands are recognised as read-only and collapsed into those groups

### Fixed

- Compact and Show All lists no longer jump away from the bottom while many messages stream in
- Code blocks with long lines scroll horizontally instead of clipping
- The copy button no longer scrolls away when scrolling code sideways
- Editing a queued message during compaction no longer fails silently

## [0.4.5] - 2026-08-17

### Fixed

- Sending a message scrolls to the bottom and follows the reply again, without the chat input's collapse tripping auto-follow

## [0.4.4] - 2026-08-17

### Added

- Code blocks have a copy button in the top-right corner

### Fixed

- Scrolling up locks the message list so streaming output cannot drag it back to the bottom
- The arrow keys in the chat input move the cursor between lines first, and recall history only at the first or last line
- The message list no longer shifts a few pixels when it settles at the bottom
- The model list can no longer get stuck after a bad start; loading it is time-boxed and retried

## [0.4.3] - 2026-08-13

### Added

- A Minimal view for following agent work and final responses

### Changed

- User messages are more compact, so long prompts take less screen space
- Subagents run through the standalone pi CLI instead of opening another window

### Fixed

- The chat input recovers after prompt or session startup errors
- Closing the terminal no longer disturbs the chat layout

## [0.4.2] - 2026-08-07

### Added

- Arrow-up recalls your previous messages and arrow-down walks forward again, keeping whatever you had started typing

### Fixed

- "Show less" sticks, instead of flickering and springing back open when the selected chat is hidden
- Clicking a chat in the sidebar no longer refreshes or jumps the list
- A new chat's thinking levels match the model you are on

## [0.4.1] - 2026-08-05

### Changed

- The view mode menu highlights the selected option with the accent colour and a check mark

### Fixed

- The model picker reliably shows the full model list, including gateway models that load over the network
- A new chat's thinking levels follow your most recently used model

## [0.4.0] - 2026-07-31

### Fixed

- The message list no longer bounces while pinned to the bottom during fast streaming

## [0.3.20] - 2026-07-29

### Changed

- Tool blocks are cleaner: no internal border lines, tighter spacing, and a status bar with coloured text instead of a background
- The conversation header is slightly taller and shows the title without the old spacing
- Tool block status bars show a success or failure icon and the elapsed time only
- Links, search highlights, the minimap and the working indicator use a refined indigo accent
- Large edit diffs and large highlighted output render faster

### Fixed

- The message list no longer vibrates shortly after opening a conversation
- The working indicator and the sidebar's running spinner stay smooth while the app renders
- Syntax highlighting in write previews and command output no longer flickers as it streams

## [0.3.19] - 2026-07-27

### Added

- A terminal panel that slides up from the bottom, toggled with Cmd+J or the title-bar icon, resizable by its top edge and coloured by the theme
- Terminal tabs per project: the shells, their scrollback and their order are kept when you switch away and back, macOS line-editing shortcuts work inside, and closing the last tab returns focus to the chat input

### Changed

- An over-long command in a collapsed read group ellipsizes in the middle, keeping the filename and line range visible

### Fixed

- Sessions are auto-named again after the first exchange

## [0.3.18] - 2026-07-23

### Added

- Edit, write and bash tool cards show a placeholder skeleton while they run

### Changed

- The title bar's bottom border is a hairline matching the sidebar divider
- A successful edit no longer fills its status footer with green, so it no longer blends into the diff above it

## [0.3.17] - 2026-07-23

### Changed

- Paragraphs and lists share one tighter line height
- Thinking blocks and long tool output stay anchored to their latest lines when collapsed

### Fixed

- New sessions no longer open with an incomplete model list; the picker keeps refreshing until the full list is available
- Auto-scroll lands exactly at the bottom instead of a few pixels short

## [0.3.16] - 2026-07-22

### Added

- Long content (tool output, thinking, user messages) collapses at 300px with Show more / Show less
- Consecutive read-only calls group into one compact row such as "Looked into 3 files", with search highlights inside
- Thinking blocks show their duration, ticking live while streaming
- Message search with Cmd+F: fuzzy search across messages and tool output, with keyboard navigation and a highlight for each match

### Changed

- Tool block command timeouts show in the status bar, and the Show more chevron points the right way
- Thinking blocks collapse at 120px, and sub-second durations read `0.xs`
- Markdown has a more comfortable line height, headings group with their content, and code blocks have better spacing
- The pi SDK upgrade adds Kimi K3 and keeps API key and OAuth credentials across launches

### Fixed

- Thinking blocks between read tools no longer break the group apart
- Thinking durations are no longer missing or zero when deltas arrive in bursts
- A search match hidden in clamped content expands the block to reveal it
- Search highlights stay visible while paging between matches, and a match below the fold expands its block
- Scroll-to-bottom reaches the last message, and the sidebar scrolls to the selected session

## [0.3.14] - 2026-07-10

### Added

- The minimap highlights the bar closest to your scroll position, and hovering the popover scrolls the active item into view
- OAuth device code flow, with a toast that copies the code and opens the verification page

### Changed

- Assistant messages use the app's default line height instead of a fixed 24px
- The message toolbar's spacing moved below the buttons, and the bottom fade is shorter
- The pi SDK upgrade brings 30+ providers and models

### Fixed

- The list no longer jitters when long content streams in

## [0.3.13] - 2026-07-01

### Fixed

- Switching sessions no longer triggers the typewriter animation on the toolbar title

## [0.3.12] - 2026-07-01

### Added

- Double-click the session name in the toolbar to rename it inline, with the same typewriter effect as the sidebar

### Changed

- An expanded compact read group shows its tool cards inside one bordered container

## [0.3.11] - 2026-06-30

### Added

- A session toolbar with the session title and a view mode toggle between compact and full tool blocks

## [0.3.10] - 2026-06-30

### Added

- A compact read view: consecutive read-only calls collapse into one line, with the commands listed underneath

### Fixed

- Pressing Enter while selecting text with an input method no longer renames a session
- Escape aborts a running session only when the chat input or the message list is focused
- New chats recover from failed startup attempts without resending old failed messages
- The session switcher shows accurate relative times, and clicking a session or project refreshes the list

## [0.3.9] - 2026-06-28

### Fixed

- New sessions appear in the sidebar and switcher after the first response completes
- Navigation forward and back no longer skips sessions that are still loading
- Session titles are no longer truncated to 48 characters
- Switching sessions restores the scroll-to-bottom position

## [0.3.8] - 2026-06-14

### Fixed

- Clicking a session switches the active project to that session's project
- Opening a new session no longer loses the previous one from navigation history

## [0.3.7] - 2026-06-14

### Added

- A new session view with a centred heading, a centred input box and a clean footer
- `#` in the input opens a project picker with fuzzy search

### Changed

- Thinking level options are per model, and the model is chosen on the first send
- Markdown tables have rounded corners, and the transcript is more compact

### Fixed

- Switching to a model that does not support the current thinking level resets it instead of sending it
- The copy button sits flush below thinking blocks, and the session switcher shows accurate relative times

## [0.3.6] - 2026-06-08

### Changed

- Auto-rename triggers after 3 text messages instead of after the first full turn

## [0.3.5] - 2026-06-08

### Added

- Auto-rename: after 3 text messages a lightweight call generates a title, with a typewriter animation in the sidebar

### Fixed

- The session switcher no longer lags when searching 1000+ sessions, and always selects the first result
- Manual rename refreshes the right project's list

## [0.3.4] - 2026-06-07

### Fixed

- The Ctrl+R session switcher works in production builds

## [0.3.3] - 2026-06-07

### Added

- Each session remembers its scroll position
- A user message minimap on the right of the chat: hover for the list, click to jump
- A session switcher (Ctrl+R) across all projects, with Ctrl+Tab to toggle to the previous one
- Cmd+[ and Cmd+] navigate session history, browser-style
- Switching sessions expands the project and scrolls to the session in the sidebar

### Fixed

- Cmd+R no longer breaks session resume
- Renamed sessions show their new name in the switcher

## [0.3.2] - 2026-06-03

### Changed

- Edit diffs render from the server-computed diff, so custom edit tools show a diff too

### Fixed

- Compaction errors show as their own message below the failure marker
- Clicking a recently created session no longer opens a different one

## [0.3.1] - 2026-06-03

### Fixed

- New chat no longer appears twice in the sidebar

## [0.3.0] - 2026-06-03

### Added

- New chat opens instantly, from a warm background process that already has model info and settings

### Changed

- Switching to a previous session is near-instant
- A new chat starts on the last-used model and thinking level

### Fixed

- Alt+Enter follow-up messages work during streaming

## [0.2.8] - 2026-05-31

### Added

- Slash command autocomplete includes skills

### Changed

- Enter sends and Shift+Enter inserts a newline
- New sessions inherit the last-used model and thinking level
- Long messages fade out at the edge instead of being cut off
- Refined tool blocks, icons, menus and dialogs

### Fixed

- The accent follows the macOS accent colour setting

## [0.2.7] - 2026-05-29

### Changed

- The window border is hairline-thin, aligned with the native look
- Bash output is plain text, while code keeps full syntax highlighting
- Session labels sit slightly darker than folder labels

### Fixed

- No more macOS Keychain prompt on launch
- Escape and the send button abort a running compaction, and steer messages sent during compaction are replayed after it
- Compacted sessions show "Compacted N times" when reopened

## [0.2.6] - 2026-05-26

### Changed

- Markdown links use the accent colour
- Code highlighting uses the `one-light` theme
- Thinking blocks are tighter and more legible
- Text is antialiased, and the light theme's foreground is softer
- Settings popovers and context menus are frosted glass, as is the sidebar

### Fixed

- The bash block's "more" button sits right-aligned below the timeout instead of stranded mid-line

## [0.2.5] - 2026-05-23

### Added

- Double-click a session name in the sidebar to rename it inline

### Changed

- A project's add button appears on hover

### Fixed

- No more duplicate empty sessions when creating new chats quickly

## [0.2.4] - 2026-05-23

### Changed

- The font weight scale follows the macOS feel, so text renders lighter

## [0.2.3] - 2026-05-23

### Changed

- Font weights tuned per role: UI controls, dialog titles and markdown bold each sit at their own weight
- Toasts moved to the bottom-right with transparent borders

## [0.2.2]

### Added

- A settings popover in the sidebar footer with Login and Settings
- Reusable frosted-glass menus
- The chat input grows to 35vh and scrolls at its maximum
- The system accent colour for focus rings and sidebar highlights
- Customisable keyboard shortcuts

### Changed

- A 0.5px hairline between the sidebar and the main content
- Empty states share one welcome screen
- The app uses the system font stack instead of a web font
- Text on UI chrome is not selectable, while messages stay selectable
- Dialogs open without taking focus

## [0.2.1] - 2026-05-15

### Added

- An empty state when no session is open, with a shortcut hint for first-time users
- Cmd+O opens a project directory

### Changed

- The chat input, message list and streaming queue hide when no session is open

## [0.2.0] - 2026-05-11

### Added

- App icon

### Fixed

- A running session stays visible when its project is collapsed

## [0.1.0] - 2026-05-10

### Added

- Initial release: a desktop GUI for pi with project management, a session sidebar and a fast transcript
