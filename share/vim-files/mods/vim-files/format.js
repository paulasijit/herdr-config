// Format on save: which program tidies which file, and where the cursor lands afterwards.
// Plain functions, no Herdr calls, so `node` can test them.

const PRETTIER = "js mjs cjs jsx ts mts cts tsx json jsonc css scss less html vue svelte md mdx yaml yml graphql".split(" ");

// The formatters to try for a file, first found wins. `tool` is a program on the PATH, except
// "prettier": only the project's own (node_modules/.bin), so a project that doesn't use it is left alone.
export function formatters(ext) {
  if (ext === "go") return [{ tool: "gofmt", args: (file) => ["-w", file] }];
  if (ext === "rs") return [{ tool: "rustfmt", args: (file, o) => ["--edition", o?.edition || "2021", file] }];
  if (ext === "py" || ext === "pyi") return [{ tool: "ruff", args: (file) => ["format", "--quiet", file] }, { tool: "black", args: (file) => ["--quiet", file] }];
  if (PRETTIER.includes(ext)) return [{ tool: "prettier", args: (file) => ["--write", file] }];
  return [];
}

// What a formatter said went wrong, short enough for one line (its first line, without the folder).
export function complaint(result, dir) {
  const line = `${result.stderr || ""}\n${result.stdout || ""}`.split("\n").map((l) => l.trim()).find(Boolean) || `exit ${result.code}`;
  return line.split(`${dir}/`).join("").replace(/^\[error\]\s*/, "").slice(0, 160);
}

// The cursor after a reformat: behind the same character as before (counting what isn't white space,
// which formatting leaves alone). In a line's indent, it goes to that line's first character.
export function cursorAfter(before, cursor, after) {
  const blank = (c) => c === " " || c === "\t" || c === "\n" || c === "\r";
  let count = 0;
  for (let i = 0; i < cursor && i < before.length; i += 1) if (!blank(before[i])) count += 1;
  const lineStart = before.lastIndexOf("\n", cursor - 1) + 1;
  let lineEnd = before.indexOf("\n", cursor);
  if (lineEnd < 0) lineEnd = before.length;
  const inIndent = before.slice(lineStart, cursor).trim() === "" && before.slice(cursor, lineEnd).trim() !== "";
  let at = 0;
  for (let seen = 0; at < after.length && seen < count; at += 1) if (!blank(after[at])) seen += 1;
  if (inIndent || count === 0) while (at < after.length && blank(after[at])) at += 1;
  return count === 0 && !inIndent ? 0 : at;
}
