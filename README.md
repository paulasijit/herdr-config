# herdr-config

My Herdr app setup: the `vim-dark` layout, its theme, and the mods it uses.

## What is here

| Path | What it is |
|---|---|
| `layouts/vim-dark.json` | The layout: dark gruvbox-style look, JetBrains Mono, 1px borders, each pane's header at the bottom like a vim statusline |
| `themes/vim-dark.json` | The colors for it |
| `mods/vim-files/` | Files panel that can also edit and save text files (cloned from `omarchy-files`) |
| `mods/omarchy-*/` | Panels `vim-dark` is built on: spaces, agents, tabs, pane header, changes with git graph, and their helpers |
| `keys.json` | Key bindings, with a `layout:vim-dark` section (alt-h/j/k/l focus, alt-v / alt-s split, ...) |
| `settings.json` | App settings |

Everything else in `~/.config/herdr-app` is written by Herdr itself (shipped mods and layouts, icons, type files,
state) and is ignored. `.gitignore` is a list of what to keep, so a new mod, layout or theme needs a line there.

## Using it

Copy `layouts/`, `themes/` and `mods/` into `~/.config/herdr-app/`, merge the `layout:vim-dark` and `mod:vim-files`
sections of `keys.json` into your own, then switch layout with `cmd-shift-l`. The layout also uses the
`workspace-chrome` and `workspace-status` mods, which ship with Herdr.

## Credits

The `omarchy-*` mods come from [shafiqimtiaz/herdr-omarchy](https://github.com/shafiqimtiaz/herdr-omarchy)
(commit `257e21b`, MIT) and keep their own license files; `LICENSE-omarchy` is that project's license for the parts
taken from Omarchy. `mods/vim-files` is a modified copy of its `omarchy-files`.
