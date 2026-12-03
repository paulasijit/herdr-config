// A lazy file browser for the focused pane's folder. A local text file opens in an editor: edit, then Save (cmd-s).
// Cloned from omarchy-files for the vim-dark layout; saving refuses if the file changed on disk meanwhile.
// The file list stays beside an open file (alt-b, or the button by the back arrow, hides and shows it).
// Saving formats the file with its language's formatter when that is installed (gofmt, rustfmt, ruff or
// black, the project's own prettier); `"props": { "format": false }` on the layout's block turns it off.
// An open file widens the panel (back to its width when you return to the list). With the terminals
// hidden (alt-m, or the button in the header) the panel takes the whole work area. Words complete:
// suggestions under the editor as you type; Tab takes the first one (or keeps the one ctrl-n / ctrl-p
// stepped to, as in vim), and indents as usual when nothing is offered.
import { View, div, svg, image } from "gpui-kit";
import { fileAppearance, folderAppearance, gitStatus, statusColor } from "./appearance.js";
import { v_flex, h_flex, Editor, EditorState } from "gpui-base";
import { spaces, panes, focused, exec, readTextFile, writeTextFile, watchFolder, theme, settings, window, nextCommand, run, layout, props } from "herdr";
import { candidates, keywords, indentOf } from "./complete.js";
import { formatters, complaint, cursorAfter } from "./format.js";

function location() {
  const space = spaces().find(s => s.active), f = focused();
  const pane = f?.pane ? panes().find(p => p.pane === f.pane) : null;
  const on = f?.pane === null ? (f.terminal?.includes("/") ? f.terminal.split("/")[0] : null) : space?.machine ?? null;
  return { cwd: pane?.cwd || f?.cwd || space?.folder, on };
}
const key = () => JSON.stringify(location());
// The editor colors go, rs, py, js, sh, json, yaml, html, css and markdown by those names. It has no
// TypeScript or TOML grammar: those go by their nearest (TypeScript's own syntax then stays uncolored).
const LANG = { ts: "js", tsx: "js", mts: "js", cts: "js", jsx: "js", mjs: "js", cjs: "js", pyi: "py", pyw: "py", zsh: "sh", bash: "sh", yml: "yaml", toml: "yaml", jsonc: "json", svelte: "html", vue: "html", htm: "html" };
const PER_FOLDER = 500, TOTAL = 5000;
// The panel's width while a file is open, when it is narrower than this.
const OPEN_WIDTH = 640, PANEL = "panel", MAIN = "main";
// The file list's width beside an open file.
const TREE_WIDTH = 210;
const NO_SUGGESTIONS = { at: null, list: [] };

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

async function directory(path, on) {
  if (!on && window()?.platform === "windows") {
    const r = await exec("powershell", ["-NoProfile", "-Command", "& { param($p) @(Get-ChildItem -LiteralPath $p -Force -ErrorAction Stop | Where-Object Name -ne '.git' | Select-Object -First 501 | ForEach-Object { @{ name=$_.Name; dir=($_.PSIsContainer -and -not ($_.Attributes -band [IO.FileAttributes]::ReparsePoint)) } }) | ConvertTo-Json -Compress }", path]);
    if (r.code !== 0) throw new Error(r.stderr || "Cannot list this folder");
    const result = JSON.parse(r.stdout || "[]");
    return Array.isArray(result) ? result : [result];
  }
  const script = 'n=0; for p in "$1"/* "$1"/.[!.]* "$1"/..?*; do [ -e "$p" ] || [ -L "$p" ] || continue; name=${p##*/}; [ "$name" = .git ] && continue; if [ -d "$p" ] && [ ! -L "$p" ]; then kind=d; else kind=f; fi; printf "%s\\0%s\\0" "$kind" "$name"; n=$((n+1)); [ "$n" -gt 500 ] && break; done; test -d "$1"';
  const r = await exec("sh", ["-c", script, "files", path], { on });
  if (r.code !== 0) throw new Error(r.stderr || "Cannot list this folder");
  const fields = r.stdout.split("\0"), out = [];
  for (let i = 0; i + 1 < fields.length; i += 2) out.push({ name: fields[i + 1], dir: fields[i] === "d" });
  return out;
}

export default class Files extends View {
  init(_props, cx) {
    this.entries = new Map(); this.folders = new Set(); this.pending = new Set(); this.marks = {};
    this.dirty = false; this.original = null; this.editable = false; this.note = null; this.saving = false;
    this.sugg = NO_SUGGESTIONS; this.cycle = null; this.repo = new Map(); this.asking = false;
    // A reload while a file was open leaves the panel wide: put it back.
    // The file list beside an open file: shown unless you hid it.
    this.tree = localStorage.getItem("tree") !== "0";
    this.base = Number(localStorage.getItem("base")) || null;
    this.applied = null;
    localStorage.removeItem("narrow");
    this.fit();
    // The key that hides the terminals is the app's (layout.toggle), so it works with this panel
    // hidden too: this notices, shown or not, and gives the panel the room (or the panel back).
    cx.timer.every(1000, () => this.fit());
    this.refresh(cx);
    cx.timer.every(10000, cx => this.refresh(cx));
    // Each step touches cx, so a reloaded panel's old loop ends instead of eating the key.
    cx.spawn(async (cx) => {
      for (;;) {
        const c = await nextCommand();
        if (c === "save") this.save(cx);
        if (c === "revert") this.revert(cx);
        if (c === "complete-next") this.complete(1);
        if (c === "complete-prev") this.complete(-1);
        if (c === "tab") this.tab();
        if (c === "toggle-tree") this.toggleTree();
        cx.notify();
      }
    });
  }

  watch(root, cx) {
    if (this.on || this.watched === root) return;
    this.watched = root;
    cx.spawn(async cx => {
      try { while (this.watched === root) { await watchFolder(root); if (this.watched === root) this.refresh(cx); } }
      catch { if (this.watched === root) this.watched = null; }
    });
  }

  async loadFolder(path, context) {
    const on = this.on, root = this.root;
    const entries = await directory(path ? `${root}/${path}` : root, on);
    if (key() !== context || (path && !this.folders.has(path))) return;
    const used = [...this.entries.entries()].filter(([p]) => p !== path).reduce((n, [, e]) => n + e.length, 0);
    this.entries.set(path, entries.slice(0, Math.max(0, Math.min(PER_FOLDER, TOTAL - used))).sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name)));
    if (entries.length > PER_FOLDER || used + entries.length > TOTAL) this.limited = true;
  }

  refresh(cx) {
    if (this.loading || this.dirty) return;
    const { cwd, on } = location(), context = key();
    if (context !== this.context) {
      this.context = context; this.root = cwd; this.on = on; this.entries = new Map(); this.folders = new Set();
      this.pending = new Set(); this.marks = {}; this.show(null); this.watched = null; this.error = null; this.limited = false;
      this.repo = new Map(); this.repoRoot = null;
    }
    if (!cwd) return;
    this.loading = true;
    this.limited = false;
    cx.spawn(async cx => {
      try {
        for (const path of ["", ...this.folders]) await this.loadFolder(path, context);
        const top = await exec("git", ["rev-parse", "--show-toplevel"], { cwd, on }).catch(() => null);
        const marks = {};
        this.repoRoot = top?.code === 0 ? top.stdout.trim() : null;
        if (top?.code === 0) {
          // Writes nothing under .git (index lock, fsmonitor cookie): the folder watch would refresh again.
          const status = await exec("git", ["--no-optional-locks", "-c", "core.fsmonitor=false", "status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=normal"], { cwd, on }).catch(() => null);
          if (status?.code === 0) for (const entry of status.stdout.split("\0").filter(Boolean).slice(0, TOTAL)) {
            const xy = entry.slice(0, 2);
            marks[`${top.stdout.trim()}/${entry.slice(3)}`] = gitStatus(xy);
          }
        }
        if (key() !== context) return;
        this.marks = marks; this.error = null; this.watch(cwd, cx);
      } catch (e) { if (key() === context) this.error = String(e); }
      finally { this.loading = false; cx.notify(); }
    });
  }

  toggle(path, cx) {
    if (this.folders.has(path)) {
      for (const folder of [...this.folders]) if (folder === path || folder.startsWith(path + "/")) {
        this.folders.delete(folder);
        this.entries.delete(folder);
      }
    } else {
      this.folders.add(path);
      if (!this.entries.has(path) && !this.pending.has(path)) {
        const context = this.context;
        this.pending.add(path);
        cx.spawn(async cx => {
          try { await this.loadFolder(path, context); }
          catch (e) { if (key() === context) this.error = String(e); }
          finally { this.pending.delete(path); cx.notify(); }
        });
      }
    }
    cx.notify();
  }

  // The panel's width follows what it shows: its own for the list, wider for a file, and the whole
  // work area while the terminals are hidden. `base` is the width it had before we touched it.
  fit() {
    const root = layout(), panel = find(root, PANEL), main = find(root, MAIN);
    if (!panel || !main) return;
    const full = Boolean(main.hidden), size = panel.size ?? {};
    // Terminals hidden and this panel too would leave nothing to look at. Hidden while it had the whole
    // area (alt-e): the terminals come back. Terminals hidden while it was hidden: it is shown.
    if (full && panel.hidden && Date.now() > (this.settle ?? 0)) {
      run("layout.show", { id: this.seen?.full && !this.seen.hidden ? MAIN : PANEL });
      // The layout answers a moment later: don't judge the half-way state.
      this.settle = Date.now() + 700;
      this.seen = null;
      return;
    }
    if (Date.now() > (this.settle ?? 0)) this.seen = { full, hidden: Boolean(panel.hidden) };
    if ((full || this.file) && this.base == null) {
      if (size.px == null) return;
      this.base = size.px;
      localStorage.setItem("base", String(size.px));
    }
    if (this.base == null) return;
    if (full) {
      if (size.weight == null) run("layout.resize", { id: PANEL, weight: 1 });
      this.applied = null;
      return;
    }
    const want = this.file ? Math.max(this.base, OPEN_WIDTH) : this.base;
    // Only when it has to change: a width you drag to while a file is open is left alone.
    if (size.weight != null || this.applied !== want) run("layout.resize", { id: PANEL, px: want });
    this.applied = want;
    if (!this.file) {
      this.base = null;
      this.applied = null;
      localStorage.removeItem("base");
    }
  }

  // Where the formatters and node are: asked of your login shell once (the desktop's PATH lacks nvm, cargo…).
  async tools() {
    if (this.found) return this.found;
    const found = {};
    try {
      const r = await exec("/bin/sh", ["-c", `"\${SHELL:-/bin/zsh}" -lic 'for b in gofmt rustfmt ruff black node; do echo "tool:$b=$(command -v $b)"; done' 2>/dev/null`], { timeout: 15000 });
      for (const m of r.stdout.matchAll(/^tool:(\w+)=(\/.*)$/gm)) found[m[1]] = m[2].trim();
    } catch { /* none found: saving still works */ }
    this.found = found;
    return found;
  }

  // The nearest of `name` in the file's folder or above it, up to the repository: its path, else "".
  async above(dir, name) {
    const key = `${dir}\n${name}`;
    this.nearest ??= new Map();
    if (this.nearest.has(key)) return this.nearest.get(key);
    let at = "";
    try {
      const r = await exec("/bin/sh", ["-c", 'd="$1"; while :; do [ -e "$d/$3" ] && { printf %s "$d/$3"; exit 0; }; { [ "$d" = "$2" ] || [ "$d" = "/" ] || [ -z "$d" ]; } && exit 0; d=$(dirname "$d"); done', "sh", dir, this.root, name], { timeout: 5000 });
      at = r.stdout.trim();
    } catch { /* not found */ }
    this.nearest.set(key, at);
    return at;
  }

  // After a save: the language's formatter over the saved file, and its result back into the editor.
  // A formatter that refuses (a syntax error, usually) leaves the file as you saved it and says why.
  async tidy(full, path, text) {
    const ext = path.includes(".") ? path.split(".").pop().toLowerCase() : "";
    const dir = full.slice(0, full.lastIndexOf("/"));
    let command = null, by = null;
    for (const f of formatters(ext)) {
      if (f.tool === "prettier") {
        const bin = await this.above(dir, "node_modules/.bin/prettier"), node = (await this.tools()).node;
        if (bin && node) { command = [node, [bin, ...f.args(full)]]; by = "prettier"; }
      } else {
        const bin = (await this.tools())[f.tool];
        if (!bin) continue;
        let edition = null;
        if (f.tool === "rustfmt") {
          const cargo = await this.above(dir, "Cargo.toml");
          edition = cargo ? (await readTextFile(cargo))?.match(/^edition\s*=\s*"(\d{4})"/m)?.[1] : null;
        }
        command = [bin, f.args(full, { edition })]; by = f.tool;
      }
      if (command) break;
    }
    if (!command) return;
    let result;
    try { result = await exec(command[0], command[1], { cwd: dir, timeout: 20000 }); }
    catch (e) { if (this.file === path) this.note = `Saved, not formatted: ${by} did not run (${String(e).slice(0, 100)})`; return; }
    if (result.code !== 0) { if (this.file === path) this.note = `Saved, not formatted: ${complaint(result, dir)}`; return; }
    const tidy = await readTextFile(full);
    if (tidy == null || tidy === text || this.file !== path || !this.code) return;
    this.original = tidy;
    // Typed on while it ran: your text stays, and the next save formats it.
    if (this.code.value() !== text) { this.dirty = true; return; }
    const at = cursorAfter(text, this.code.selected_range().end, tidy);
    this.tidied = true;
    // As one edit, so undo steps back over it.
    this.code.set_selected_range({ start: 0, end: text.length });
    this.code.replace(tidy);
    if (this.code.value() !== tidy) this.code.set_value(tidy);
    this.code.set_selected_range({ start: at, end: at });
    this.indent = indentOf(tidy, ext);
    this.code.set_tab_size(this.indent.size, this.indent.hard);
    this.sugg = NO_SUGGESTIONS; this.cycle = null;
    this.dirty = false;
    this.note = `Saved · formatted with ${by}`;
  }

  toggleTree() {
    this.tree = !this.tree;
    localStorage.setItem("tree", this.tree ? "1" : "0");
  }

  // A click on a file in the list. With unsaved edits in the open one, the first click only warns.
  open(path, cx) {
    if (path === this.file) return;
    if (this.dirty && this.leaving !== path) {
      this.leaving = path;
      this.note = `Unsaved changes: Save, Revert, or click ${path.split("/").pop()} again to discard them.`;
      return;
    }
    this.leaving = null;
    this.dirty = false;
    this.show(path, cx);
  }

  show(path, cx) {
    this.code?.release(); this.code = null; this.file = path; this.fileError = null;
    this.dirty = false; this.original = null; this.editable = false; this.note = null;
    this.sugg = NO_SUGGESTIONS; this.cycle = null; this.leave = false; this.leaving = null;
    this.fit();
    if (!path || !cx) return;
    this.ext = path.includes(".") ? path.split(".").pop().toLowerCase() : "txt";
    const context = this.context, root = this.root, on = this.on;
    cx.spawn(async cx => {
      try {
        const text = await readTextFile(`${root}/${path}`, { on });
        if (this.file !== path || key() !== context) return;
        if (text === null) { this.fileError = "This file is no longer available"; return; }
        if (text.includes("\0")) { this.fileError = "Binary file · no text preview"; return; }
        const t = theme(), ext = path.includes(".") ? path.split(".").pop() : "txt";
        // Editable only when the whole file is shown and it is on this machine (writeTextFile is local).
        this.editable = text.length <= 400000 && !on;
        this.original = text;
        // Tabs or spaces, and how many: as the file already does, else as its language usually does.
        this.indent = indentOf(text, this.ext);
        this.code = EditorState.new({ language: LANG[this.ext] ?? this.ext, readonly: !this.editable, tab_size: this.indent.size, hard_tabs: this.indent.hard,
          value: text.length > 400000 ? text.slice(0, 400000) + "\n… (file truncated)" : text,
          font_family: settings().font_family, font_size: 13,
          syntax: { keyword: t.ansi5, string: t.ansi2, comment: t.dim, function: t.ansi4, type: t.ansi3, number: t.ansi1, constant: t.ansi6 } });
        if (this.editable) this.code.on("change", (_e, cx) => {
          const dirty = this.code?.value() !== this.original;
          // Our own reformat after a save is a change too: its "Saved" note stays until you type.
          if (dirty) this.tidied = false;
          if (dirty !== this.dirty || (this.note && !this.tidied)) { this.dirty = dirty; if (!this.tidied) this.note = null; cx.notify(); }
          if (this.suggest(cx)) cx.notify();
        });
      } catch { if (this.file === path && key() === context) this.fileError = "Cannot preview this file (binary, too large, or unreadable)"; }
      finally { cx.notify(); }
    });
  }

  // Works out what to offer for the word at the cursor. True when what the bar shows changed.
  suggest(cx) {
    if (!this.code || !this.editable) return false;
    const text = this.code.value();
    // Our own ctrl-n put that text there: the offers stay as they were while you step through them.
    if (this.cycle) {
      if (text === this.cycle.expected) return false;
      this.cycle = null;
    }
    const range = this.code.selected_range();
    const before = this.sugg;
    if (range.start !== range.end) this.sugg = NO_SUGGESTIONS;
    else {
      const prefix = candidates(text, range.end, { min: 2 }).at?.prefix;
      this.sugg = candidates(text, range.end, { known: keywords(this.ext), more: this.elsewhere(prefix, cx), min: 2 });
    }
    return before.list.join("\n") !== this.sugg.list.join("\n");
  }

  // Words from the rest of the repository that start like this one. Asked of git once per
  // three-letter start and kept; the answer arrives later and the bar catches up then.
  elsewhere(prefix, cx) {
    if (!prefix || prefix.length < 3 || this.on || !this.repoRoot) return [];
    const start = prefix.slice(0, 3).toLowerCase();
    if (!/^[a-z_][a-z0-9_]*$/.test(start)) return [];
    const found = this.repo.get(start);
    if (found) return found;
    if (this.asking || !cx) return [];
    this.asking = true;
    const root = this.root, context = this.context;
    cx.spawn(async (cx) => {
      let words = [];
      try {
        const script = 'git grep -ohIiw -E "$1[A-Za-z0-9_]*" -- . 2>/dev/null | sort | uniq -c | sort -rn | head -300';
        const r = await exec("sh", ["-c", script, "complete", start], { cwd: root, timeout: 5000 });
        words = r.stdout.split("\n").map((line) => line.trim().split(/\s+/)[1]).filter(Boolean);
      } catch { /* a slow or missing git: the file's own words still complete */ }
      this.asking = false;
      if (this.context !== context) return;
      if (this.repo.size > 200) this.repo.clear();
      this.repo.set(start, words);
      if (this.suggest(cx)) cx.notify();
    });
    return [];
  }

  // ctrl-n / ctrl-p: put the next or previous offer in place of the word being typed. One more
  // step past the last offer gives back what was typed.
  complete(step) {
    if (!this.code || !this.editable) return;
    const text = this.code.value(), range = this.code.selected_range();
    let c = this.cycle;
    if (c && (text !== c.expected || range.start !== range.end || range.end !== c.start + c.current.length)) c = this.cycle = null;
    if (!c) {
      if (range.start !== range.end) return;
      const { at, list } = candidates(text, range.end, { known: keywords(this.ext), more: this.elsewhere(candidates(text, range.end).at?.prefix, null), min: 1, limit: 12 });
      if (!at || !list.length) { this.note = at ? `No completion for "${at.prefix}"` : "Nothing to complete here: type the start of a word first"; return; }
      c = this.cycle = { start: at.start, prefix: at.prefix, current: at.prefix, list, index: -1, before: text.slice(0, at.start), after: text.slice(range.end) };
      this.sugg = { at, list };
    }
    const stops = c.list.length + 1;
    c.index = (((c.index + step) % stops) + stops) % stops;
    const word = c.index === c.list.length ? c.prefix : c.list[c.index];
    c.expected = c.before + word + c.after;
    this.code.set_selected_range({ start: c.start, end: c.start + c.current.length });
    this.code.replace(word);
    c.current = word;
    this.note = null;
  }

  // Tab: keeps the offer ctrl-n stepped to, else takes the first offer the bar shows, else indents.
  // The key is ours (keys.json, mod:vim-files) so the editor never sees it: the indent is done here.
  tab() {
    if (!this.code || !this.editable) return;
    const text = this.code.value(), range = this.code.selected_range();
    if (this.cycle && text === this.cycle.expected && this.cycle.index < this.cycle.list.length) {
      this.cycle = null;
      this.sugg = NO_SUGGESTIONS;
      return;
    }
    this.cycle = null;
    if (range.start === range.end && this.sugg.list.length) {
      // Only what the bar is showing for the word the cursor is on now (the cursor may have moved since).
      const now = candidates(text, range.end, { known: keywords(this.ext), more: this.elsewhere(candidates(text, range.end).at?.prefix, null), min: 2 });
      if (now.at?.start === this.sugg.at?.start && now.list[0] === this.sugg.list[0]) {
        this.pick(now.list[0]);
        this.sugg = NO_SUGGESTIONS;
        return;
      }
    }
    const { size, hard } = this.indent ?? { size: 2, hard: false };
    const level = hard ? "\t" : " ".repeat(size);
    const lineStart = text.lastIndexOf("\n", range.start - 1) + 1;
    if (range.start === range.end) {
      // Spaces go to the next stop, as the editor's own Tab does; a tab character is one level.
      this.code.replace(hard ? "\t" : " ".repeat(size - ((range.start - lineStart) % size)));
      return;
    }
    // A selection: indent its lines. One ending at the start of a line doesn't take that line.
    const last = text[range.end - 1] === "\n" ? range.end - 1 : range.end;
    let end = text.indexOf("\n", last);
    if (end < 0) end = text.length;
    const block = text.slice(lineStart, end).split("\n").map((line) => (line.length ? level + line : line)).join("\n");
    this.code.set_selected_range({ start: lineStart, end });
    this.code.replace(block);
    this.code.set_selected_range({ start: lineStart, end: lineStart + block.length });
  }

  // A click on an offer.
  pick(word) {
    if (!this.code || !this.sugg.at) return;
    const start = this.sugg.at.start, typed = this.cycle?.current ?? this.sugg.at.prefix;
    this.cycle = null;
    this.code.set_selected_range({ start, end: start + typed.length });
    this.code.replace(word);
    this.code.focus();
  }

  // The offers, under the editor like a status line.
  bar(t) {
    const list = this.sugg.list, stepping = this.cycle?.index ?? -1;
    return h_flex().id("files-complete").h(26).flex_none().px(8).gap(4).items_center().border_t(1).border_color(t.border).bg(t.chrome).text_size(12).overflow_hidden()
      .children(list.map((word, i) => div().id(`offer-${i}`).flex_none().px(6).h(20).flex().items_center().cursor_pointer()
        .when(i === stepping, el => el.bg(t.accent).text_color(t.accent_foreground))
        .when(i !== stepping, el => el.text_color(i === 0 && stepping < 0 ? t.foreground : t.muted).when(i === 0 && stepping < 0, e => e.bg(t.selected)).hover(h => h.bg(t.hover).text_color(t.foreground)))
        .on_click((_e, cx) => { this.pick(word); cx.notify(); })
        .child(word)))
      .child(div().flex_1().min_w(8))
      // The hint gives way first when the editor is narrow.
      .child(div().flex_shrink(1).min_w(0).truncate().text_size(11).text_color(t.dim).child(list.length ? (stepping >= 0 && stepping < list.length ? "tab keeps it \u00b7 ctrl-n next" : "tab accepts \u00b7 ctrl-n next") : "type a word for suggestions"));
  }

  // Writes the editor's text back, only if the file on disk is still the one that was opened.
  save(cx) {
    if (!this.code || !this.file || !this.editable || !this.dirty || this.saving) return;
    const path = this.file, full = `${this.root}/${path}`, text = this.code.value(), expected = this.original;
    this.saving = true; this.note = "Saving…";
    cx.spawn(async cx => {
      try {
        await writeTextFile(full, text, expected);
        if (this.file === path) { this.original = text; this.dirty = this.code?.value() !== text; this.note = "Saved"; }
        cx.notify();
        if (props()?.format !== false) await this.tidy(full, path, text);
      } catch (e) {
        if (this.file === path) this.note = `Not saved: the file changed on disk or cannot be written (${String(e).slice(0, 120)}). Revert to reload it.`;
      } finally { this.saving = false; cx.notify(); }
    });
  }

  // Drops the edits and loads the file from disk again.
  revert(cx) {
    if (!this.file) return;
    const path = this.file;
    this.dirty = false; this.show(path, cx);
  }

  rows(prefix, depth, out, t) {
    if (out.length >= TOTAL || depth > 40) return out;
    for (const entry of this.entries.get(prefix) ?? []) {
      if (out.length >= TOTAL) break;
      const path = prefix ? `${prefix}/${entry.name}` : entry.name, open = this.folders.has(path), mark = this.marks[`${this.root}/${path}`];
      out.push(h_flex().id(`file-${path}`).h(28).flex_none().pl(8 + depth * 18).pr(8).gap(7).items_center().rounded(0).cursor_pointer().hover(s => s.bg(t.foreground + "14"))
        .when(path === this.file, el => el.bg(t.selected))
        .on_click((_e, cx) => { entry.dir ? this.toggle(path, cx) : this.open(path, cx); cx.notify(); })
        .child(entry.dir ? svg(`mods/vim-files/chevron-${open ? "down" : "right"}.svg`).size(12).flex_none().text_color(t.dim) : div().w(12).flex_none())
        .child(image(`mods/vim-files/icons/${entry.dir ? folderAppearance(entry.name, open) : fileAppearance(entry.name).icon}.svg`).size(16).flex_none())
        .child(div().flex_1().min_w(0).truncate().text_color(statusColor(mark, t)).child(entry.name))
        .when(Boolean(mark), el => el.child(div().text_size(11).text_color(statusColor(mark, t)).child(mark))));
      if (entry.dir && open) this.rows(path, depth + 1, out, t);
    }
    return out;
  }

  render(cx) {
    if (key() !== this.context) this.refresh(cx);
    this.fit();
    const t = theme(), full = Boolean(find(layout(), MAIN)?.hidden);
    const tree = () => v_flex().id("files-tree").overflow_y_scrollbar().p(6).children(this.rows("", 0, [], t))
      .when(Boolean(this.error) || !this.entries.get("")?.length, el => el.child(div().p(8).text_size(12).text_color(t.dim).child(this.error || (this.loading ? "Loading files…" : this.root ? "No files" : "No folder"))))
      .when(this.limited, el => el.child(div().p(8).text_size(11).text_color(t.dim).child("File list limited to 500 entries per folder and 5,000 total")));
    return v_flex().id("files").size_full().min_h(0).rounded(0).overflow_hidden().bg(t.background).text_color(t.foreground).text_size(13)
      .child(h_flex().h(42).flex_none().px(14).gap(8).items_center().border_b(1).border_color(t.border)
        .when(Boolean(this.file), el => el.child(div().id("files-back").w(20).cursor_pointer().text_color(t.muted).on_click((_e, cx) => { if (this.dirty && !this.leave) { this.leave = true; this.note = "Unsaved changes: Save, Revert, or click ← again to discard."; } else { this.leave = false; this.dirty = false; this.show(null); } cx.notify(); }).child("←")))
        .when(Boolean(this.file), el => el.child(div().id("files-tree-toggle").flex_none().size(24).flex().items_center().justify_center().text_color(this.tree ? t.foreground : t.dim).cursor_pointer()
          .hover(s => s.bg(t.hover).text_color(t.foreground))
          .tooltip(this.tree ? "Hide the file list (alt-b)" : "Show the file list (alt-b)")
          .on_click((_e, cx) => { this.toggleTree(); cx.notify(); })
          .child(svg("mods/vim-files/tree.svg").size(14))))
        .child(div().text_size(11).text_color(t.muted).child("FILES"))
        .child(div().flex_1().min_w(0).truncate().text_right().text_size(12).text_color(this.dirty ? t.working : t.dim).child((this.dirty ? "● " : "") + (this.file ?? this.root?.split(/[\\/]/).pop() ?? "")))
        .when(Boolean(this.file) && this.editable, el => el
          .child(div().id("files-revert").flex_none().px(8).h(24).flex().items_center().border_1().border_color(t.border).text_size(11).text_color(this.dirty ? t.foreground : t.dim).cursor_pointer().hover(s => s.bg(t.hover)).on_click((_e, cx) => { this.revert(cx); cx.notify(); }).child("Revert"))
          .child(div().id("files-save").flex_none().px(8).h(24).flex().items_center().border_1().border_color(this.dirty ? t.accent : t.border).text_size(11).text_color(this.dirty ? t.accent : t.dim).cursor_pointer().hover(s => s.bg(t.hover)).on_click((_e, cx) => { this.save(cx); cx.notify(); }).child("Save")))
        .when(Boolean(this.file) && !this.editable && Boolean(this.code), el => el.child(div().flex_none().text_size(11).text_color(t.dim).child("read-only")))
        .child(div().id("files-full").flex_none().size(24).flex().items_center().justify_center().border_1().border_color(full ? t.accent : t.border).text_color(full ? t.accent : t.muted).cursor_pointer()
          .hover(s => s.bg(t.hover).text_color(t.foreground))
          .tooltip(full ? "Show the terminals again (alt-m)" : "Hide the terminals so this panel takes the space (alt-m)")
          .on_click((_e, cx) => { run("layout.toggle", { id: MAIN }); cx.notify(); })
          .child(svg(`mods/vim-files/${full ? "unzoom" : "zoom"}.svg`).size(13))))
      .when(Boolean(this.file) && Boolean(this.note), el => el.child(div().flex_none().px(14).py(6).border_b(1).border_color(t.border).text_size(11).text_color(t.muted).child(this.note)))
      .when(!this.file, el => el.child(tree().flex_1().min_h(0)))
      // A file: the list beside it (unless hidden), then the editor with its offers under it.
      .when(Boolean(this.file), el => el.child(div().flex().flex_1().min_h(0)
        .when(this.tree, row => row.child(tree().w(TREE_WIDTH).flex_none().h_full().border_r(1).border_color(t.border)))
        .child(v_flex().flex_1().min_w(0).h_full()
          .child(this.code ? Editor.new(this.code).flex_1().min_h(0) : div().p(12).text_color(t.dim).child(this.fileError || "Loading file…"))
          .when(Boolean(this.code) && this.editable, col => col.child(this.bar(t))))));
  }
}
