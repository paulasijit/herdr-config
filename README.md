# herdr-config

**A true-black Herdr workspace with a built-in code editor and an agent status board.**

![vim-dark: sidebar with seats, a terminal, and the files panel with the editor open](preview.png)

Three pieces, usable together or one at a time:

- **`vim-files`**: a files panel that is also a code editor, with word completion, syntax colors and
  format-on-save (`gofmt`, `rustfmt`, `ruff`/`black`, your project's prettier).
- **`seats`**: a board of your OpenRig agent seats that shows who is waiting for you, who is working and who is
  down, with one key to jump to the next one that needs you.
- **`vim-dark`**: the layout and `true-dark` theme around them. Pure black, soft grey text, no colored frames.

## Install in one line

Paste one of these to the agent in your Herdr terminal:

```
Read ~/.config/herdr-app/AGENTS.md, then add this layout: herdr.dev/layouts/paulasijit/herdr-config
```

```
Read ~/.config/herdr-app/AGENTS.md, then add this mod: herdr.dev/mods/paulasijit/herdr-config--share--vim-files
```

```
Read ~/.config/herdr-app/AGENTS.md, then add this mod: herdr.dev/mods/paulasijit/herdr-config--share--seats
```

Your own layout stays as it is. Manual steps are under [Install](#install) below.

## What runs on your machine

Nothing here reaches the network. The mods run these programs, and only these:

| Mod | Runs | Why |
|---|---|---|
| `vim-files` | `git` | file status marks, and words from the repository for completion |
| `vim-files` | `gofmt`, `rustfmt`, `ruff`, `black`, the project's `prettier` | format on save, only the ones you have installed |
| `vim-files` | your login shell, once | to find where those formatters are |
| `seats` | `rig ps` through `node` | to read seat status every 5 seconds |
| `seats` | your login shell, once | to find `node` and `rig` |

`vim-files` reads and writes only the files you open and save. The `omarchy-*` mods are third-party; see
[Credits](#credits).

`RECIPE.md` is the brief an agent can build this layout from.

## What you get

- **`vim-dark` layout**: sidebar (spaces, seats, agents), tab strip, terminals, and a files/changes panel on the
  right. JetBrains Mono, 1px borders, each pane's header at the bottom like a vim statusline.
- **`true-dark` theme**: pure black backgrounds, softened grey text, muted accents of even brightness. Made for
  long sessions. No colored frames around large areas.
- **`vim-files` mod**: a file tree that also edits files.
  - The tree stays beside the open file.
  - Syntax colors for Go, Rust, Python, JavaScript and JSX. TypeScript uses the JavaScript grammar, so
    TypeScript-only lines stay plain.
  - Word completion from the open file, the language's keywords, and the rest of the git repository.
  - Format on save with `gofmt`, `rustfmt`, `ruff` or `black`, and the project's own prettier.
  - Indentation follows the file, else the language (tabs for Go, 4 spaces for Python and Rust, 2 for JS/TS).
- **`seats` mod**: a sidebar board for OpenRig seats, grouped by who needs you, who finished,
  who is working, down or idle, with notifications.
- **`omarchy-*` mods**: the panels the layout is built on (spaces, agents, tabs, pane header, changes with git
  graph). The active tab here is restyled: no accent box, a thin neutral line instead.

## Requirements

- The Herdr desktop app, with its config folder at `~/.config/herdr-app`.
- The `workspace-chrome` and `workspace-status` mods, which ship with Herdr.
- JetBrains Mono, or change the font in `settings.json`.
- Optional: `gofmt`, `rustfmt`, `ruff` or `black` on your PATH for format-on-save; OpenRig's `rig` command for the
  seats board.

## Install

```sh
git clone https://github.com/paulasijit/herdr-config.git
cd herdr-config

cp -R mods/* ~/.config/herdr-app/mods/
cp layouts/vim-dark.json ~/.config/herdr-app/layouts/
cp themes/*.json ~/.config/herdr-app/themes/
```

Then add the keys. Do not overwrite your own `~/.config/herdr-app/keys.json`: copy the `layout:vim-dark` and
`mod:vim-files` sections from this repo's `keys.json` into it.

Switch to the layout with `cmd-shift-l` and pick `vim-dark`.

`settings.json` is my own app settings. Copy from it what you like; you don't need it.

To use only one mod, copy its folder into `~/.config/herdr-app/mods/` and add a block for it to your own layout,
for example `{ "type": "block", "content": { "mod": "vim-files" } }`. `vim-files` and `seats` stand alone.

## Keys

These are in the `layout:vim-dark` section unless noted.

| Keys | What it does |
|---|---|
| `alt-h` `alt-j` `alt-k` `alt-l` | focus the pane left / down / up / right |
| `alt-v` / `alt-s` | split right / down |
| `alt-q` | close the pane |
| `alt-z` | zoom the pane |
| `alt-1` … `alt-9` | go to tab 1–9 |
| `alt-shift-left` / `alt-shift-right` | previous / next tab |
| `alt-up` / `alt-down` | previous / next space |
| `alt-e` | show or hide the files/changes panel |
| `alt-m` | hide the terminals so the files panel takes the whole work area; again brings them back |
| `alt-\` | show or hide the sidebar |
| `alt-n` | go to the next seat that needs you |
| `alt-;` / `alt-/` | command palette / picker |
| `super-k` | list every key binding |

In the editor (`mod:vim-files` section, active while the files panel has the keyboard):

| Keys | What it does |
|---|---|
| `cmd-s` / `ctrl-s` | save, then format |
| `tab` | accept the first suggestion; with none showing, indent |
| `ctrl-n` / `ctrl-p` | step through the suggestions |
| `alt-b` | show or hide the file tree beside the editor |

## The editor

Click a file in the Files panel to open it. The panel widens to 640px while a file is open and returns to its
width when you go back to the list.

- **Completion** shows in a bar under the editor after two letters. It matches spellings, not meanings: there is
  no language server, so no error underlines, go-to-definition or type-aware suggestions.
- **Format on save** writes the file, runs the formatter on it, and puts the result back in the editor as one
  undo step. If the formatter rejects the file, it stays as you saved it and the first error line is shown.
- **Prettier** runs only when the project has it in `node_modules`, so projects that don't use it are left alone.
- **Unsaved edits** are guarded: the first click on another file or on the back arrow only warns.
- Files over 400,000 characters and files on another machine open read-only.

To turn formatting off, give the block props in `layouts/vim-dark.json`:

```json
{ "id": "files", "type": "block", "content": { "mod": "vim-files", "props": { "format": false } } }
```

## The seats mod

Reads `rig ps` every five seconds and lists each agent seat under a state: needs you, finished, working, down,
idle, off.

- Click a seat to go to its terminal; a seat with none gets a new space attached to it.
- Hover a seat and click `×` to hide it from the list; hidden seats sit in a folded group at the bottom.
- You get a notification when a seat starts waiting for you, goes down, or finishes while you were elsewhere.

No OpenRig? Remove the `seats` block from `sidebar-lists` in `layouts/vim-dark.json`.

To list only some rigs: `"content": { "mod": "seats", "props": { "rigs": ["my-rig"] } }`.

## Changing things

- **Colors**: edit `themes/true-dark.json`, or set `"theme": "vim-dark"` at the top of the layout for the earlier
  gruvbox-style colors.
- **A mod**: edit its `main.js`; Herdr reloads it when you save. `herdr-app check mods/<name>` validates it and
  `herdr-app status` shows errors. Reloading `vim-files` closes the file open in it, unsaved edits included.
- **This repo** ignores everything Herdr writes itself. `.gitignore` is a list of what to keep, so a new mod,
  layout or theme needs a `!` line there.

## Gallery folders

The repo root is the `vim-dark` layout as the Herdr gallery expects it (`layouts/`, `mods/`, `RECIPE.md`,
`preview.png`). `share/vim-files/` and `share/seats/` hold the two mods on their own, each with its recipe, preview
and key snippet. They are copies of `mods/vim-files` and `mods/seats`: run `share/sync.sh` after changing either.

## License

MIT, see `LICENSE`. The `omarchy-*` mods keep their own licenses.

## Credits

The `omarchy-*` mods come from [shafiqimtiaz/herdr-omarchy](https://github.com/shafiqimtiaz/herdr-omarchy)
(commit `257e21b`, MIT) and keep their own license files; `LICENSE-omarchy` is that project's license for the parts
taken from Omarchy. `mods/vim-files` is a modified copy of its `omarchy-files`, and `mods/omarchy-tabs` carries the
tab restyle described above.
