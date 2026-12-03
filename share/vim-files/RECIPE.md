# vim-files

A files panel that is also a code editor. You see the folder of the terminal you are working in as a tree with file-type icons and git marks. Click a file and it opens beside the tree in an editor with syntax colors, word completion in a bar underneath, and format-on-save.

![vim-files](preview.png)

## What you see

- A 42px header with a 1px line under it: "FILES" in 11px muted text, the folder name (or the open file's name) right-aligned in 12px dim text, and a 24px square button at the far right that hides the terminals.
- **The list**: one 28px row per file or folder, indented 18px per level. Folders have a chevron and a folder icon, files a file-type icon. Changed files are colored by git status and carry its letter (`M`, `A`, `D`, `?`) at the right in 11px.
- **With a file open**:
  - The header gains a back arrow `←` and a tree toggle at the left, and Revert and Save buttons before the square button. An unsaved file shows `●` before its name in the working color; Save's border turns accent.
  - The tree stays at the left, 210px wide, with the open file's row on the `selected` color.
  - The editor fills the rest: 13px, the app's font, line numbers.
  - Under the editor, a one-line bar: up to 8 suggested words (the first on a raised chip), and at the right a dim hint, "tab accepts · ctrl-n next" or "type a word for suggestions".
  - Notes ("Saved · formatted with gofmt", "Unsaved changes: …") show in an 11px line under the header.

Colors come from the theme: `background`, `border`, `muted`, `dim`, `hover`, `selected`, `accent`, `working`. Syntax uses the terminal colors: keywords `ansi5`, strings `ansi2`, functions `ansi4`, types `ansi3`, numbers `ansi1`, constants `ansi6`, comments `dim`.

## How it behaves

- Clicking a folder opens or closes it. Clicking a file opens it. The list follows the focused terminal's folder and refreshes when files change on disk.
- Opening a file widens the layout's panel to 640px if it was narrower; going back to the list returns it to its earlier width.
- Syntax colors: Go, Rust, Python, JavaScript, JSX, shell, JSON, YAML, HTML, CSS, Markdown. TypeScript files use the JavaScript grammar, so TypeScript-only lines stay plain.
- **Completion**: after two typed letters the bar offers words that start with them: words of the file first (nearest the cursor first, exact case before ignored case), then the language's keywords (with Node, TypeScript and React extras for `js`/`ts`/`jsx`/`tsx`), then words from the rest of the git repository. `tab` takes the first; `ctrl-n` / `ctrl-p` step through them in place, and `tab` then keeps the one shown; a click takes that word. No offers in the middle of a word.
- **Tab** with no offers indents: to the next stop, or the selected lines by one level. The level is what the file already uses, else tabs for Go, 4 spaces for Python, Rust, Java, C and C#, 2 spaces otherwise.
- **Save** (`cmd-s`, `ctrl-s`, or the button) writes the file, then formats it: `gofmt -w`, `rustfmt --edition <from the nearest Cargo.toml, else 2021>`, `ruff format` or else `black`, and for JS, TS, JSON, CSS, HTML, Markdown and YAML the project's own `node_modules/.bin/prettier --write`. The result replaces the editor's text as one undo step with the cursor behind the same character. If the formatter fails, the file stays as saved and the note shows its first error line. No formatter found: plain save.
- Revert reloads the file from disk.
- With unsaved edits, the first click on the back arrow or on another file only warns; the second discards them.
- `alt-b` or the tree toggle hides and shows the tree beside the editor; the choice is remembered.
- The square button runs `layout.toggle {id: "main"}`. While `main` is hidden the mod gives the panel the whole work area and the button turns accent; when `main` returns, the panel gets its width back.
- Files over 400,000 characters, and files on another machine, open read-only. Binary files show "Binary file · no text preview".

## Built from

`mods/vim-files/`, a clone of `omarchy-files` (herdr-omarchy, MIT):

- `main.js`: one `View`. Uses `Editor` / `EditorState` from `gpui-base` (`value`, `selected_range`, `set_selected_range`, `replace`, `set_value`, `set_tab_size`, `on("change")`; options `language`, `readonly`, `tab_size`, `hard_tabs`, `font_family`, `font_size`, `syntax`). From `herdr`: `spaces`, `panes`, `focused`, `exec`, `readTextFile`, `writeTextFile`, `watchFolder`, `theme`, `settings`, `nextCommand`, `run`, `layout`, `props`. Keeps `tree`, `base` in `localStorage`.
- `complete.js`: `keywords(ext)`, `prefixAt(text, cursor)`, `candidates(text, cursor, {known, more, limit, min})`, `indentOf(text, ext)`. Plain functions, testable with `node`.
- `format.js`: `formatters(ext)`, `complaint(result, dir)`, `cursorAfter(before, cursor, after)`. Plain functions.
- `appearance.js` and `icons/`: file-type icons (see `CHARMED-LICENSE.md`). `tree.svg`, `zoom.svg`, `unzoom.svg`, two chevrons.
- Commands read from `nextCommand()`: `save`, `complete-next`, `complete-prev`, `tab`, `toggle-tree`.
- Props: `format: false` turns formatting off.
- Programs it runs: `git` (status, and `git grep -ohIiw -E` for repository words), a login shell once to find `gofmt`, `rustfmt`, `ruff`, `black`, `node`, then those by absolute path.
- App commands it calls: `layout.resize {id: "panel", px | weight}`, `layout.show {id}`, `layout.toggle {id: "main"}`.

`keys.json` has the `mod:vim-files` section. For the hide-terminals key add `"alt-m": "layout.toggle:main"` to your layout's section.

Block: `{ "id": "files", "type": "block", "content": { "mod": "vim-files" } }`.

## Watch out

- It assumes the layout calls its side panel node `panel` and the terminal block `main`. With other ids the editor works, but the widening and the square button do nothing; change `PANEL` and `MAIN` at the top of `main.js`. The panel's `max` must be large (4000) for it to fill the work area.
- Keys bound in `keys.json` never reach the editor, so `tab` is a mod command that both accepts an offer and does the indenting.
- The editor has no completion popup and gives no cursor position in pixels: offers go in the bar.
- No TypeScript or TOML grammar in the editor: map `ts`, `tsx`, `jsx` to `js`, `toml` to `yaml`.
- `exec` has no stdin and the desktop's PATH: format in place after writing, and find tools through a login shell.
- Only the project's own prettier is used, never a global one, so projects without it are not reformatted.
- Saving any file of the mod reloads it and closes the open file, unsaved edits included.
- The tree lists at most 500 entries per folder and 5,000 in all.
- Not built: language server features (errors, go-to-definition, type-aware completion), vim keys, search in file.

## Done when

- `herdr-app check mods/vim-files` passes.
- Clicking a file shows the tree at the left with that row highlighted and the editor at the right.
- Typing the first two letters of a word that is elsewhere in the file shows it first in the bar, and `tab` completes it.
- Saving a badly spaced `.go` file rewrites it as `gofmt` does and shows "Saved · formatted with gofmt"; a `.go` file with a syntax error stays as typed and shows the error line.
- `tab` in an empty `.go` file inserts a tab character; in an empty `.py` file, 4 spaces.
- `herdr-app do layout.toggle --id main` makes the panel fill the work area, and again restores its width.
