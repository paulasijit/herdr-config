// Word completion for the editor: the words of the open file (nearest the cursor first), the
// language's keywords, and words found elsewhere in the repository. No language server: it knows
// spellings, not meanings. Plain functions, no Herdr calls, so `node` can test them.

const WORD_CHAR = /[\p{L}\p{N}_$]/u;
const WORDS = /[\p{L}_$][\p{L}\p{N}_$]*/gu;

const KEYWORDS = {
  js: "async await break case catch class const continue debugger default delete do else export extends false finally for from function if implements import in instanceof interface let new null of return static super switch this throw true try typeof undefined var void while yield console document window require module exports constructor prototype length Promise Object Array String Number Boolean Map Set JSON Math Date Error",
  py: "False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield self print len range list dict set tuple str int float bool isinstance enumerate zip open super property staticmethod classmethod Exception ValueError TypeError KeyError RuntimeError NotImplementedError __init__ __name__ __main__ __repr__ dataclass typing Optional append extend items keys values format join split strip sorted reversed",
  go: "break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var nil true false error string int int32 int64 uint64 float64 bool byte rune any make new len cap append copy delete close panic recover fmt errors strings strconv context time sync Println Printf Sprintf Errorf",
  rs: "as async await break const continue crate dyn else enum extern false fn for if impl in let loop match mod move mut pub ref return self Self static struct super trait true type unsafe use where while Some None Ok Err Option Result String Vec Box HashMap Rc Arc usize isize u8 u32 u64 i32 i64 f64 bool char str derive Debug Clone Default println eprintln format unwrap expect iter collect",
  sh: "if then else elif fi for while until do done case esac function in return exit local export readonly echo printf read shift source unset true false",
  rb: "alias and begin break case class def defined do else elsif end ensure false for if in module next nil not or redo rescue retry return self super then true undef unless until when while yield puts require attr_accessor attr_reader initialize",
  java: "abstract boolean break byte case catch char class const continue default do double else enum extends final finally float for if implements import instanceof int interface long native new null package private protected public return short static super switch synchronized this throw throws transient try void volatile while true false String Integer List Map System",
  css: "align-items background background-color border border-radius bottom box-shadow color cursor display flex flex-direction font-family font-size font-weight gap grid height justify-content left line-height margin max-width min-width opacity overflow padding position relative absolute right text-align top transform transition visibility width z-index important",
  sql: "select from where and or not insert into values update set delete create table alter drop index join left right inner outer on group by order having limit offset as distinct count sum avg min max null is in like between union all primary key foreign references default",
};
const SAME = { ts: "js", tsx: "js", jsx: "js", mjs: "js", cjs: "js", mts: "js", cts: "js", svelte: "js", vue: "js", pyi: "py", pyw: "py", bash: "sh", zsh: "sh", scss: "css", less: "css", kt: "java", rake: "rb" };
// On top of the language's own: Node's globals, TypeScript's words, React's hooks and props.
const NODE = "process Buffer __dirname __filename globalThis setTimeout setInterval clearTimeout clearInterval fetch URL";
const TYPESCRIPT = "interface type enum implements readonly private protected public abstract declare namespace keyof infer satisfies unknown never any string number boolean object Record Partial Pick Omit Readonly ReturnType";
const REACT = "React useState useEffect useRef useMemo useCallback useContext useReducer useLayoutEffect createContext forwardRef memo Fragment Suspense children props className onClick onChange onSubmit onKeyDown htmlFor dangerouslySetInnerHTML";
const ALSO = { js: [NODE], mjs: [NODE], cjs: [NODE], ts: [NODE, TYPESCRIPT], mts: [NODE, TYPESCRIPT], cts: [NODE, TYPESCRIPT], jsx: [NODE, REACT], tsx: [NODE, TYPESCRIPT, REACT] };

export function keywords(ext) {
  const list = KEYWORDS[SAME[ext] ?? ext];
  return [list, ...(ALSO[ext] ?? [])].filter(Boolean).flatMap((words) => words.split(" "));
}

// How this file indents: what its own lines do, else what its language usually does.
// { size, hard }: columns per level, and whether a level is a tab character.
const USUAL = { go: [4, true], mk: [4, true], py: [4, false], pyi: [4, false], rs: [4, false], java: [4, false], kt: [4, false], c: [4, false], h: [4, false], cpp: [4, false], cs: [4, false], php: [4, false], swift: [4, false] };
export function indentOf(text, ext) {
  const [size, hard] = USUAL[ext] ?? [2, false];
  let tabs = 0, spaces = 0, narrowest = 0;
  // The first few hundred lines say enough, and keep a huge file quick.
  for (const line of text.split("\n", 400)) {
    if (line[0] === "\t") tabs += 1;
    else if (line[0] === " ") {
      const n = line.length - line.trimStart().length;
      // A lone space is a continuation or a comment's star, not a level.
      if (n < 2 || n === line.length) continue;
      spaces += 1;
      if (!narrowest || n < narrowest) narrowest = n;
    }
  }
  if (tabs > spaces) return { size, hard: true };
  if (spaces > 0) return { size: Math.min(narrowest, 8), hard: false };
  return { size, hard };
}

// The word being typed: the word characters that end at the cursor. Null in the middle of a
// word (finishing it there would leave its tail behind) and when nothing is being typed.
export function prefixAt(text, cursor) {
  if (cursor < 0 || cursor > text.length) return null;
  if (cursor < text.length && WORD_CHAR.test(text[cursor])) return null;
  let start = cursor;
  while (start > 0 && WORD_CHAR.test(text[start - 1])) start -= 1;
  // A word starts with a letter, _ or $: "12" is a number being typed, not a word.
  while (start < cursor && /[\p{N}]/u.test(text[start])) start += 1;
  if (start === cursor) return null;
  return { start, prefix: text.slice(start, cursor) };
}

// Completions for the word at the cursor, best first. `more` are words from elsewhere (the
// repository); `known` the language's keywords.
export function candidates(text, cursor, { known = [], more = [], limit = 8, min = 1 } = {}) {
  const at = prefixAt(text, cursor);
  if (!at || at.prefix.length < min) return { at, list: [] };
  const { start, prefix } = at;
  const lower = prefix.toLowerCase();
  // Exact case beats ignored case; in the file, the nearest use to the cursor comes first.
  const near = new Map();
  for (const m of text.matchAll(WORDS)) {
    const w = m[0];
    if (w.length <= prefix.length || m.index === start) continue;
    if (!w.toLowerCase().startsWith(lower)) continue;
    const d = Math.abs(m.index - start);
    if (!near.has(w) || d < near.get(w)) near.set(w, d);
  }
  const exact = (w) => (w.startsWith(prefix) ? 0 : 1);
  const mine = [...near.entries()].sort((a, b) => exact(a[0]) - exact(b[0]) || a[1] - b[1]).map(([w]) => w);
  const rest = [...known, ...more].filter((w) => w.length > prefix.length && w.toLowerCase().startsWith(lower)).sort((a, b) => exact(a) - exact(b));
  const list = [];
  for (const w of [...mine, ...rest]) {
    if (list.length >= limit) break;
    if (!list.includes(w)) list.push(w);
  }
  return { at, list };
}
