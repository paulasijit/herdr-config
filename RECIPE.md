# vim-dark

A true-black workspace for running coding agents in terminals. A narrow sidebar on the left lists your spaces, your OpenRig seats and your agents by status. The middle is a flat tab strip over the terminals, each pane with its header at the bottom like a vim statusline. On the right, a panel you can show or hide holds a file tree with a built-in code editor, or the git changes. Everything is JetBrains Mono, 1px grey lines, no rounded corners and no colored frames.

![vim-dark](preview.png)

## What you see

Top to bottom the window is one work area and a 24px status bar. There is no title bar; the window buttons sit at 12, 16 inside the sidebar's brand row.

Left to right in the work area:

- **Sidebar**, 250px (44 to 480), background `#0a0a0a`.
  - Brand row, 46px: the Herdr mark and name, a search button, a sidebar toggle. It drags the window.
  - Three lists stacked, split 1 : 1 : 0.5, each at least 90px, 1px `#2a2a2a` lines between them:
    - **spaces**: a small header "spaces N" and a `+`. One row per space: its number in a box, its name, its git branch in dim text, a small square in the status color.
    - **seats**: a header "seats N" and, when any need you, "N need you". Seats are grouped under small headers: blocked, done, working, down, idle, off, unknown. Each row: the seat name, a `+` when it has no terminal yet, how long it has been in that state, a status mark. A folded "hidden N" group sits at the bottom.
    - **agents**: a header "agents N" and a history button. Agents grouped by status with a colored group name ("working 1"). Each row: the agent's icon, name, time in state, a status square.
  - Footer, 69px: Settings and Add machine.
- **Work column**.
  - Tab strip, 34px, background `#0a0a0a`. Tabs are 84 to 190px wide, 12px text. The shown tab is pure black like the terminal under it, with a 2px `#918f8c` line along its top and brighter text; the others are a faint grey with `#918f8c` text. Each tab: program icon, name, a spinner or status square, a close `×` on the shown or hovered tab. Then a `+` cell. At the far right two cells: Files and Changes; the one whose panel is open is lit.
  - Terminals: background `#000000`, text `#b9b7b3`, 14px, padding 8 by 6. Each pane has a 1px `#2a2a2a` border, 1px gaps, square corners. The pane with the keyboard has a 1px `#797775` border instead. Each pane has a 24px header at its bottom: icon, name, folder.
  - Panel, 420px (280 and up), hidden at first, background `#0a0a0a`. Two views:
    - **Files**: a 42px header (FILES, the folder name, a square button that hides the terminals) over a file tree with 28px rows, file-type icons, and git marks (`M`, `A`…) colored at the right. With a file open: a back arrow and a tree toggle on the left of the header, the file name and Revert / Save buttons on the right; below, the tree 210px wide with the open file highlighted `#242424`, then the editor (13px, line numbers) with a one-line suggestion bar under it.
    - **Changes**: the changed files and diffs, with a git graph view behind a button.
- **Status bar**, 24px: machine, branch, agent count on the left; the palette hint on the right.

Colors (theme `true-dark`): background and canvas `#000000`, chrome `#0a0a0a`, surfaces `#141414`, hover `#1d1d1d`, selected `#242424`, border `#2a2a2a`, text `#b9b7b3`, muted `#918f8c`, dim `#797775`, accent `#77a8cd`, working `#c1a45f`, blocked `#d77f7c`, done `#7ead79`. Terminal colors are muted and of even brightness: red `#cd7673`, green `#78a773`, yellow `#b99e5d`, blue `#6b9fc6`, magenta `#ad89b9`, cyan `#64a9ab`.

## How it behaves

**Agent status.** Working is yellow `#c1a45f`: a spinner in the tab, a square in the lists. Blocked (waiting for you) is red `#d77f7c` and done is green `#7ead79`: a 6px square in the tab and the lists. Idle has no mark in the tab and sits in a folded group in the lists.

**Seats.** The board asks `rig ps` every 5 seconds (every 15 while the window is hidden). Blocked shows a boxed `!`, down a flat bar, working and done a square. "Done" means a seat went from working to idle while you were not looking at it; visiting it clears that. Clicking a seat focuses its terminal, or opens a new space attached to it. Hovering a row shows a `×` that hides the seat; hidden seats show "show" on hover. Group headers fold. You get a notification, with a sound, when a seat becomes blocked, goes down or finishes; more than three at once become one summary. `alt-n` goes to the next seat that needs you: blocked first, then done, then down.

**Tabs.** Click selects, double-click renames, drag reorders, right-click opens a menu, the scroll wheel steps through tabs. Clicking Files or Changes opens the panel on that view; clicking the lit one hides the panel.

**Files and editor.**
- Clicking a file opens it beside the tree and widens the panel to 640px; the back arrow returns to the list and to the old width.
- Go, Rust, Python, JavaScript and JSX are colored. TypeScript uses the JavaScript grammar.
- After two typed letters the bar under the editor offers up to 8 words: from the file (nearest first), the language's keywords, and the rest of the git repository. `tab` takes the first, `ctrl-n` / `ctrl-p` step through them, a click takes that one. With no offers, `tab` indents: tabs for Go, 4 spaces for Python and Rust, 2 for JS and TS, or whatever the file already uses.
- `cmd-s` or `ctrl-s` saves, then formats: `gofmt`, `rustfmt` (edition from the nearest `Cargo.toml`), `ruff format` or `black`, and prettier only from the project's own `node_modules`. The formatted text replaces the buffer as one undo step. If the formatter fails the file stays as saved and its first error line is shown.
- With unsaved edits, the first click on another file or on the back arrow only warns; the second discards.
- `alt-b` shows or hides the tree beside the editor.

**Keys** (section `layout:vim-dark`): `alt-h/j/k/l` focus a pane, `alt-v` / `alt-s` split right / down, `alt-q` close, `alt-z` zoom, `alt-1`…`alt-9` tabs, `alt-shift-left/right` previous / next tab, `alt-up/down` spaces, `alt-e` panel, `alt-m` hide the terminals so the panel fills the work area (again brings them back), `alt-\` sidebar, `alt-n` next seat, `alt-;` palette, `alt-/` picker, `super-k` key list.

## Built from

`layouts/vim-dark.json`, root column: `theme: "true-dark"`, `font` and `ui_font` JetBrains Mono, `font_size` 14, `terminal_padding` [8, 6], `titlebar: "none"`, `traffic_lights` [12, 16], 1px `border` dividers.

```
root column
  omarchy-dialog-controller  block omarchy-dialog   0px
  omarchy-close-controller   block omarchy-close    0px
  desk row
    sidebar column 250px (min 44, max 480) chrome
      brand           block workspace-chrome 46px, window_drag
      sidebar-lists   column
        spaces        block omarchy-spaces   weight 1, min 90
        seats         block seats            weight 1, min 90
        agents        block omarchy-agents   weight 0.5, min 90
      sidebar-footer  block workspace-chrome props {footer: true} 69px
    work column
      tabs            block omarchy-tabs 34px
      work-body row, gap 1
        main          block {tab: "active", pane: {...}}
        panel column 420px (min 280, max 4000) hidden, chrome
          panel-body stack
            files         block vim-files
            changes stack
              changes-view  block omarchy-changes props {graph: "git-graph"}
              git-graph     block omarchy-changes props {view: "graph", back: "changes-view"}
  status              block workspace-status 24px
```

Pane style: `header` `{content: {mod: "omarchy-pane"}, reveal: "always", height: 24, position: "bottom"}`, `background: "background"`, `border` 1px `border`, `focus` 1px `dim`, `radius` 0, `gap` 1, `lone: true`.

Mods:
- `workspace-chrome`, `workspace-status`: shipped with Herdr.
- `omarchy-*`: from github.com/shafiqimtiaz/herdr-omarchy (MIT). The layout shows `omarchy-spaces`, `omarchy-agents`, `omarchy-tabs`, `omarchy-pane`, `omarchy-changes`, and opens `omarchy-dialog`, `omarchy-close`, `omarchy-menu`, `omarchy-palette`, `omarchy-picker`, `omarchy-keys` and their helpers as overlays. One change here: in `omarchy-tabs` the shown tab has no accent box, only `bg(background)` and an absolute 2px `muted` bar at its top.
- `seats`: `exec` runs `rig ps --nodes -A --json --fields …` through `node`, both found once with a login shell and cached in `localStorage`. Reads `terminals` argv for `rig terminal attach <seat>@<rig>` to match seats to panes. Calls `pane.focus`, `space.new {name, argv, focus}`, `notify`, `playSound`. Props: `rigs` (list of rig names to show). Commands `seats.next`, `seats.refresh`. Uses three icons from `omarchy-chrome`.
- `vim-files`: a clone of `omarchy-files` with `Editor` / `EditorState`. `complete.js` (word candidates, keyword lists, indent detection) and `format.js` (formatter choice, cursor placement) are plain functions. Calls `readTextFile`, `writeTextFile`, `watchFolder`, `exec` (`git`, the formatters, a login shell to find them), `layout()`, `layout.resize`, `layout.show`, `layout.toggle`. Commands `save`, `complete-next`, `complete-prev`, `tab`, `toggle-tree`. Props: `format: false` turns formatting off.

`keys.json` carries the `layout:vim-dark` and `mod:vim-files` sections. `alt-m` is `layout.toggle:main` and `alt-e` is `layout.toggle:panel`.

`themes/true-dark.json` sets `background`, `foreground`, `selection`, `cursor`, 16 `ansi` colors and `colors` (including `colors.foreground`).

## Watch out

- Set `colors.foreground` in the theme, or panel text falls back to Herdr's near-white.
- Keep accent color for small marks. A 2px accent box around the shown tab and an accent focus frame around a lone pane were removed as too loud.
- A mod's `exec` gets the desktop's PATH: no nvm, no cargo. Find `node`, `rig` and the formatters through a login shell once and run them by absolute path.
- The editor has no completion popup and no cursor position in pixels, so offers go in a bar under it. Keys bound in `keys.json` never reach the editor, so `tab` must both accept an offer and do the indenting itself.
- The editor has no TypeScript or TOML grammar. Open `ts`, `tsx`, `jsx` as `js`.
- `exec` has no stdin: format by writing the file, running the formatter in place, and reading it back.
- `alt-m` must be an app command, not a mod command, or it does nothing while the panel is hidden. The files mod watches `layout()` and sizes the panel to `weight: 1` while `main` is hidden. The panel's `max` must be large (4000) or it stops short and leaves an empty strip. If the panel is hidden while it fills the area, show `main` again instead.
- `panel` is `hidden: true` in the layout, so saved state without a `hidden` key means hidden.
- A status mark must not look like a button: an `×` for "down" was taken for a close button.
- Saving any file of `vim-files` reloads it and closes the open file, unsaved edits included.
- Mods cannot import from another mod's folder.
- Assumes JetBrains Mono is installed. The seats board needs OpenRig's `rig`; without it, remove the `seats` block. Python formatting needs `ruff` or `black`. Files over 400,000 characters and files on another machine are read-only. The tree lists at most 500 entries per folder and 5,000 in all.
- Not built: a language server (no diagnostics, go-to-definition or type-aware completion), vim keys in the editor.

## Done when

- `herdr-app check` passes for `mods/seats`, `mods/vim-files` and `mods/omarchy-tabs`, and `herdr-app status` lists no errors after `layout.switch {name: "vim-dark"}`.
- The window background is `#000000` and no accent-colored frame surrounds the shown tab or a pane.
- `herdr-app do layout.toggle --id main` makes the panel fill the work area; the same again restores the terminals and the panel's earlier width.
- Opening a `.go` file and saving it with broken spacing rewrites it as `gofmt` would and shows "Saved · formatted with gofmt"; a file with a syntax error stays as typed and shows the formatter's error line.
- Typing two letters of a word used elsewhere in the file shows it in the bar, and `tab` completes it.
- With `rig` installed, the seats list matches `rig ps --nodes -A`, and `herdr-app do seats.next` focuses a blocked seat's pane.
