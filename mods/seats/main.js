// OpenRig's agent seats by what they need from you. The seats run in tmux, so they
// report nothing to Herdr and its agents list stays empty; OpenRig knows their state,
// and `rig ps` says it. A seat with a terminal here (`rig terminal attach <seat>`)
// is gone to on click; one without gets a space of its own.
//
// Props (all optional): { rigs: ["name"] } shows only those rigs.
// Commands: seats.next (the next seat that needs you), seats.refresh.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { exec, terminals, panes, spaces, focused, run, theme, notify, playSound, props, window, layout, settings, nextCommand, checking } from "herdr";

const FIELDS = [
  "canonicalSessionName", "rigName", "nodeKind", "lifecycleState", "sessionStatus", "intentionallyStopped",
  "agentActivity", "activityState", "arbitratedNeedsInput", "pendingWorkCount", "assignedWorkCount",
].join(",");

// Shown in this order. "done" is ours: a seat that stopped working while you were elsewhere.
// Down comes after working: a whole rig going down would push everything live off the panel.
const ORDER = ["blocked", "done", "working", "down", "idle", "off", "unknown"];
const LABEL = { blocked: "needs you", down: "down", done: "done", working: "working", idle: "idle", off: "stopped", unknown: "unknown" };
const ABOUT = {
  blocked: "Waiting for your answer",
  down: "The agent is not running in this seat",
  done: "Finished while you were elsewhere",
  working: "Working",
  idle: "At its prompt",
  off: "Stopped on purpose",
  unknown: "OpenRig cannot tell",
};
const FOLDED_AT_FIRST = ["idle", "off", "unknown"];
const POLL_MS = 5000;

// What OpenRig says about a seat, as one of ours.
function stateOf(n) {
  const act = n.agentActivity?.state;
  if (n.intentionallyStopped) return "off";
  if (n.sessionStatus && n.sessionStatus !== "running") return "down";
  if (act === "needs_input" || n.arbitratedNeedsInput || (n.activityState?.needsInput?.count ?? 0) > 0) return "blocked";
  if (n.lifecycleState === "attention_required") return "down";
  if (act === "running") return "working";
  if (act === "idle") return "idle";
  // No fresh report from the seat's own hooks: OpenRig's settled word, if it has one.
  const shown = n.activityState?.display;
  return shown === "working" || shown === "idle" ? shown : "unknown";
}

function duration(ms) {
  const m = Math.floor(ms / 60000);
  if (m < 1) return "<1m";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`;
}

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}
const sidebarWidth = () => find(layout(), "sidebar")?.size?.px ?? 250;

// Seat -> the terminal here that is attached to it.
function attached() {
  const map = new Map();
  for (const t of terminals()) {
    if (t.state && t.state !== "live") continue;
    const line = [...(t.argv ?? []), ...(t.foreground?.argv ?? [])].join(" ");
    const m = /\bterminal attach ["']?([^\s"']+@[^\s"']+)/.exec(line);
    if (m && !map.has(m[1])) map.set(m[1], t.address);
  }
  return map;
}

export default class Seats extends View {
  init(_props, cx) {
    this.nodes = [];
    this.error = null;
    this.loaded = false;
    this.busy = false;
    this.ticks = 0;
    this.sig = "";
    // Each seat's last state, when it changed, the last one that was known, and whether it finished unseen.
    this.track = JSON.parse(localStorage.getItem("track") ?? "{}");
    this.bin = JSON.parse(localStorage.getItem("bin") ?? "null");
    // Seats you put away with a row's cross: out of the list, the notifications and seats.next.
    this.hidden = new Set(JSON.parse(localStorage.getItem("hidden") ?? "[]"));
    this.showHidden = false;
    this.hovered = null;
    this.folded = new Set(JSON.parse(localStorage.getItem("folded") ?? JSON.stringify(FOLDED_AT_FIRST)));
    if (checking()) return;
    cx.timer.every(POLL_MS, (cx) => {
      this.ticks += 1;
      // Hidden, it still polls (that is when a notification matters most), only less often.
      if (window()?.visible === false && this.ticks % 3) return;
      this.poll(cx);
    });
    // The times beside the rows.
    cx.timer.every(60000, (cx) => { if (window()?.visible !== false) cx.notify(); });
    this.poll(cx);
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        if (command === "next") this.next();
        else if (command === "refresh") this.poll(cx);
        cx.notify();
      }
    });
  }

  poll(cx) {
    if (this.busy) return;
    this.busy = true;
    cx.spawn(async (cx) => {
      let error = null;
      try {
        const r = await this.rig(["ps", "--nodes", "-A", "--json", "--fields", FIELDS]);
        if (r.code !== 0) throw new Error((r.stderr || r.stdout || "").trim().split("\n")[0] || `rig ps exited with ${r.code}`);
        const data = JSON.parse(r.stdout);
        const only = props()?.rigs;
        this.nodes = (Array.isArray(data) ? data : data.entries ?? [])
          .filter((n) => n.nodeKind === "agent" && n.canonicalSessionName && (!Array.isArray(only) || only.includes(n.rigName)));
        this.changes();
      } catch (e) {
        error = String(e?.message ?? e);
      }
      this.busy = false;
      const sig = JSON.stringify([error, this.nodes.map((n) => [n.canonicalSessionName, this.track[n.canonicalSessionName]?.s, this.track[n.canonicalSessionName]?.done, n.pendingWorkCount])]);
      const first = !this.loaded;
      this.loaded = true;
      this.error = error;
      // A redraw of a mod redraws the window: only when something it shows changed.
      if (first || sig !== this.sig) {
        this.sig = sig;
        cx.notify();
      }
    });
  }

  // Herdr's PATH is the desktop's, which rarely has a node installed by nvm or the like, and `rig`
  // is a node script. So: ask the person's login shell once where both are, and run them by path.
  async rig(args) {
    for (const again of [false, true]) {
      if (!this.bin || again) {
        const r = await exec("/bin/sh", ["-c", '"${SHELL:-/bin/zsh}" -lic "command -v node; command -v rig" 2>/dev/null'], { timeout: 20000 });
        const paths = r.stdout.split("\n").map((l) => l.trim()).filter((l) => l.startsWith("/"));
        const rig = paths.findLast((l) => /\/rig$/.test(l));
        const node = paths.findLast((l) => /\/node$/.test(l));
        if (!rig || !node) throw new Error("`rig` is not on your shell's PATH. Is OpenRig installed?");
        this.bin = { node, rig };
        localStorage.setItem("bin", JSON.stringify(this.bin));
      }
      try {
        return await exec(this.bin.node, [this.bin.rig, ...args], { timeout: 20000 });
      } catch (e) {
        // Moved since (a new node version): look once more.
        if (again) throw e;
      }
    }
  }

  // Stamps the seats whose state changed and tells you about the ones that now need you.
  changes() {
    const now = Date.now();
    const here = attached();
    const looking = window()?.active ? focused()?.terminal : null;
    const news = [];
    let dirty = false;
    for (const n of this.nodes) {
      const name = n.canonicalSessionName;
      const s = stateOf(n);
      const was = this.track[name];
      if (!was) {
        // First sight: nothing changed that you'd want to hear about.
        this.track[name] = { s, at: now, known: s === "unknown" ? null : s };
        dirty = true;
        continue;
      }
      const watching = looking && here.get(name) === looking;
      if (was.done && (watching || s !== "idle")) { was.done = false; dirty = true; }
      if (was.s === s) continue;
      const finished = s === "idle" && was.known === "working" && !watching;
      if (finished) was.done = true;
      if (!watching && !this.hidden.has(name) && (s === "blocked" || s === "down" || finished)) news.push({ n, kind: finished ? "done" : s });
      was.s = s;
      was.at = now;
      if (s !== "unknown") was.known = s;
      dirty = true;
    }
    // Seats that left their rig.
    const listed = new Set(this.nodes.map((n) => n.canonicalSessionName));
    for (const name of Object.keys(this.track)) if (!listed.has(name)) { delete this.track[name]; dirty = true; }
    if (dirty) localStorage.setItem("track", JSON.stringify(this.track));
    this.tell(news, here);
  }

  tell(news, here) {
    if (!news.length) return;
    const names = this.names(here);
    const urgent = news.some((x) => x.kind !== "done");
    if (news.length > 3) {
      // A rig going down at once is one piece of news, not sixteen.
      const count = (kind) => news.filter((x) => x.kind === kind).length;
      const parts = [[count("blocked"), "need you"], [count("down"), "went down"], [count("done"), "finished"]].filter(([c]) => c).map(([c, w]) => `${c} ${w}`);
      notify({ title: `Seats: ${parts.join(", ")}`, level: urgent ? "warning" : "success" });
    } else {
      for (const { n, kind } of news) {
        const name = n.canonicalSessionName;
        const pane = this.paneOf(here.get(name));
        const title = `${names.get(name)} ${kind === "blocked" ? "needs you" : kind === "down" ? "is down" : "finished"}`;
        const body = kind === "blocked" ? (n.agentActivity?.evidence ?? "").trim() || ABOUT.blocked : kind === "down" ? ABOUT.down : undefined;
        notify({ title, body, level: kind === "done" ? "success" : "warning", ...(pane ? { action: { name: "pane.focus", args: { pane } } } : {}) });
      }
    }
    if (settings()?.sounds?.enabled !== false) playSound(urgent ? "blocked" : "done");
  }

  paneOf(terminal) {
    return terminal ? panes().find((p) => p.terminal === terminal)?.pane ?? null : null;
  }

  // What to call each seat: its space here if it has one (that is the name you gave it), else its own.
  names(here) {
    const rigs = new Set(this.nodes.map((n) => n.rigName));
    const tabSpace = new Map(spaces().flatMap((sp) => sp.tabs.map((tab) => [tab.id, sp.name])));
    const tabOf = new Map(panes().filter((p) => p.terminal).map((p) => [p.terminal, p.tab]));
    const names = new Map();
    for (const n of this.nodes) {
      const seat = n.canonicalSessionName;
      const own = rigs.size > 1 ? seat : seat.split("@")[0];
      names.set(seat, tabSpace.get(tabOf.get(here.get(seat))) ?? own);
    }
    return names;
  }

  go(seat, terminal) {
    const t = this.track[seat];
    if (t?.done) {
      t.done = false;
      localStorage.setItem("track", JSON.stringify(this.track));
    }
    const pane = this.paneOf(terminal);
    if (pane) run("pane.focus", { pane });
    else if (terminal) run("pane.focus", { terminal });
    else run("space.new", { name: seat.split("@")[0], argv: ["rig", "terminal", "attach", seat], focus: true });
  }

  shown(n) {
    const t = this.track[n.canonicalSessionName];
    const s = t?.s ?? stateOf(n);
    return s === "idle" && t?.done ? "done" : s;
  }

  // The next seat that needs you, after the one you are in: answers first, then finished ones, then down ones.
  next() {
    const here = attached();
    const want = ["blocked", "done", "down"];
    const waiting = this.nodes.filter((n) => !this.hidden.has(n.canonicalSessionName) && want.includes(this.shown(n)));
    const reachable = waiting.filter((n) => here.has(n.canonicalSessionName))
      .sort((a, b) => want.indexOf(this.shown(a)) - want.indexOf(this.shown(b)));
    if (!reachable.length) {
      const names = this.names(here);
      notify(waiting.length
        ? { title: "No seat with a terminal here needs you", body: `Without one: ${waiting.map((n) => names.get(n.canonicalSessionName)).join(", ")}. Click it in Seats to open it.`, level: "info" }
        : { title: "No seat needs you", level: "info" });
      return;
    }
    const at = reachable.findIndex((n) => here.get(n.canonicalSessionName) === focused()?.terminal);
    const pick = reachable[(at + 1) % reachable.length];
    this.go(pick.canonicalSessionName, here.get(pick.canonicalSessionName));
  }

  mark(t, s, compact = false) {
    if (s === "working") return div().size(7).mx(3).flex_none().bg(t.working).loop("opacity", { from: 0.35, to: 1, period: 1200 });
    if (s === "blocked") {
      if (compact) return div().size(14).flex_none().bg(t.blocked + "26").text_size(10.5).font_bold().text_color(t.blocked).flex().items_center().justify_center().child("!");
      return div().flex_none().px(6).h(18).bg(t.blocked + "26").text_size(10.5).font_semibold().text_color(t.blocked).flex().items_center().child("Needs you");
    }
    // Down: a flat bar. Not a cross: in a box at a row's end that reads as a close button.
    if (s === "down") return div().w(7).h(2).mx(3).flex_none().bg(t.dim);
    if (s === "done") return div().size(7).mx(3).flex_none().bg(t.done);
    if (s === "idle") return div().size(7).mx(3).flex_none().border(1).border_color(t.idle ?? t.dim);
    return div().size(7).mx(3).flex_none();
  }

  // Out of the list or back in it. The seat itself is untouched: this is only what the panel shows.
  hide(seat, hidden, cx) {
    hidden ? this.hidden.add(seat) : this.hidden.delete(seat);
    localStorage.setItem("hidden", JSON.stringify([...this.hidden]));
    this.hovered = null;
    if (!this.hidden.size) this.showHidden = false;
    cx.notify();
  }

  fold(id, cx) {
    this.folded.has(id) ? this.folded.delete(id) : this.folded.add(id);
    localStorage.setItem("folded", JSON.stringify([...this.folded]));
    cx.notify();
  }

  render(_cx) {
    const t = theme();
    const now = Date.now();
    const width = sidebarWidth();
    const rail = width < 160;
    const here = attached();
    const names = this.names(here);
    const looking = focused()?.terminal;
    // About how many characters fit beside the time and the status (12px mono is ~7px a character).
    const room = Math.floor((width - 130) / 7);

    const listed = this.nodes.filter((n) => !this.hidden.has(n.canonicalSessionName));
    const away = this.nodes.filter((n) => this.hidden.has(n.canonicalSessionName));
    const groups = ORDER.map((s) => ({ s, members: listed.filter((n) => this.shown(n) === s) })).filter((g) => g.members.length);

    const row = (n, s, put_away = false) => {
      const seat = n.canonicalSessionName;
      const terminal = here.get(seat);
      const name = names.get(seat);
      const on = terminal && terminal === looking;
      const queued = n.pendingWorkCount ?? 0;
      const also = queued > 0 ? `${queued} queued` : name !== seat.split("@")[0] ? seat.split("@")[0] : null;
      const fits = also && name.length + also.length + 3 <= room;
      const since = this.track[seat]?.at;
      const tip = [seat, ABOUT[s], s === "blocked" ? (n.agentActivity?.evidence ?? "").trim() : null, queued ? `${queued} queued for it` : null,
        terminal ? null : "No terminal here: click to open it in a new space"].filter(Boolean).join(" · ");
      if (rail) {
        const short = (name[0] + (/\d+$/.exec(name)?.[0] ?? name[1] ?? "")).toLowerCase();
        const corner = s === "blocked" ? div().absolute().top(1).right(1).size(11).bg(t.blocked).text_size(8.5).font_bold().text_color(t.background).flex().items_center().justify_center().child("!")
          : s === "working" ? div().absolute().top(2).right(2).size(5).bg(t.working).loop("opacity", { from: 0.35, to: 1, period: 1200 })
          : s === "done" ? div().absolute().top(2).right(2).size(5).bg(t.done) : null;
        return div().id(`seat-${seat}`).relative().size(30).flex_none().flex().items_center().justify_center().border(1).text_size(11).font_bold()
          .tooltip(`${name} · ${tip}`)
          .text_color(s === "down" || s === "off" || !terminal ? t.dim : t.muted)
          .when(Boolean(on), (el) => el.bg(t.foreground + "2e").border_color(t.foreground + "40"))
          .when(!on, (el) => el.border_color(t.border).hover((h) => h.bg(t.foreground + "14").border_color(t.foreground + "40")))
          .cursor_pointer()
          .on_click((_e, cx) => { this.go(seat, terminal); cx.notify(); })
          .child(short)
          .when(Boolean(corner), (el) => el.child(corner));
      }
      const quiet = put_away || s === "idle" || s === "off" || s === "unknown" || s === "down";
      const hovered = this.hovered === seat;
      // The row's one control: the cross hides the seat from this list, "show" brings a hidden one back.
      const control = div().id(`hide-${seat}`).flex_none().px(3).h(18).flex().items_center().text_color(t.dim).cursor_pointer()
        .hover((h) => h.bg(t.foreground + "14").text_color(t.foreground))
        .tooltip(put_away ? "Show in the list again" : "Hide from this list (the seat keeps running)")
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => { cx.stop_propagation(); this.hide(seat, !put_away, cx); })
        .child(put_away ? div().text_size(10.5).child("show") : svg("mods/omarchy-chrome/x.svg").size(13));
      return h_flex().id(`seat-${seat}`).tooltip(tip).relative().px(8).h(26).flex_none().border(1).border_color(t.foreground + "00").items_center().gap(8)
        .when(Boolean(on), (el) => el.bg(t.foreground + "2e").child(div().absolute().left(-1).top(-1).bottom(-1).w(2).bg(t.accent)))
        .cursor_pointer()
        .when(!on, (el) => el.hover((h) => h.bg(t.foreground + "14").border_color(t.foreground + "40")))
        .on_hover((over, cx) => {
          if (over) this.hovered = seat;
          else if (this.hovered === seat) this.hovered = null;
          cx.notify();
        })
        .on_click((_e, cx) => { this.go(seat, terminal); cx.notify(); })
        .child(h_flex().flex_1().min_w(0).gap(5).items_center()
          .child(div().min_w(0).truncate().text_color(quiet && !on ? t.muted : t.foreground).child(name))
          .when(Boolean(fits), (el) => el.child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(`· ${also}`))))
        .when(!terminal, (el) => el.child(svg("mods/omarchy-chrome/plus.svg").size(11).flex_none().text_color(t.dim)))
        .when(hovered, (el) => el.child(control))
        .when(!hovered && Boolean(since), (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child(duration(now - since))))
        .child(this.mark(t, s, true));
    };

    const header = (g) => {
      const open = !this.folded.has(g.s);
      const color = g.s === "blocked" ? t.blocked : g.s === "done" ? t.done : g.s === "working" ? t.working : t.dim;
      return h_flex().id(`sec-${g.s}`).px(8).pt(6).h(26).flex_none().gap(6).items_center().text_size(11).cursor_pointer()
        .tooltip(ABOUT[g.s])
        .hover((h) => h.text_color(t.foreground))
        .on_click((_e, cx) => this.fold(g.s, cx))
        .child(div().truncate().text_color(color).child(LABEL[g.s]))
        .child(div().text_color(t.dim).child(String(g.members.length)))
        .child(div().flex_1())
        .when(!open, (el) => el.child(svg("mods/omarchy-chrome/chevron-right.svg").size(11).flex_none().text_color(t.dim)));
    };

    // The hidden seats, folded at the foot of the list; it says so when one of them needs you.
    const awayNeeds = away.filter((n) => this.shown(n) === "blocked").length;
    const awayHeader = () => h_flex().id("sec-hidden").px(8).pt(6).h(26).flex_none().gap(6).items_center().text_size(11).cursor_pointer()
      .tooltip("Seats you hid from this list. They keep running; click to see them.")
      .hover((h) => h.text_color(t.foreground))
      .on_click((_e, cx) => { this.showHidden = !this.showHidden; cx.notify(); })
      .child(div().text_color(t.dim).child("hidden"))
      .child(div().text_color(t.dim).child(String(away.length)))
      .when(awayNeeds > 0, (el) => el.child(div().text_color(t.blocked).child(`\u00b7 ${awayNeeds} need${awayNeeds === 1 ? "s" : ""} you`)))
      .child(div().flex_1())
      .when(!this.showHidden, (el) => el.child(svg("mods/omarchy-chrome/chevron-right.svg").size(11).flex_none().text_color(t.dim)));

    const rows = rail
      ? groups.flatMap((g) => g.members.map((n) => row(n, g.s)))
      : [
        ...groups.flatMap((g) => [header(g), ...(this.folded.has(g.s) ? [] : g.members.map((n) => row(n, g.s)))]),
        ...(away.length ? [awayHeader(), ...(this.showHidden ? away.map((n) => row(n, this.shown(n), true)) : [])] : []),
      ];

    const needs = groups.find((g) => g.s === "blocked")?.members.length ?? 0;
    const note = (text) => div().px(12).pt(4).text_size(12).line_height("17px").text_color(t.dim).child(text);

    return v_flex().size_full().min_h(0).bg(t.chrome).pt(rail ? 6 : 10).text_size(12)
      .when(!rail, (el) => el.child(
        h_flex().pl(18).pr(14).h(26).flex_none().items_center().justify_between()
          .child(div().text_size(11).text_color(t.dim).child(`seats ${listed.length}`))
          .when(needs > 0, (e) => e.child(div().text_size(11).text_color(t.blocked).child(`${needs} need${needs === 1 ? "s" : ""} you`)))))
      .when(Boolean(this.error) && !rail, (el) => el.child(note(`OpenRig did not answer: ${this.error}`)))
      .when(!this.error && !this.loaded && !rail, (el) => el.child(note("Asking OpenRig…")))
      .when(!this.error && this.loaded && this.nodes.length === 0 && !rail, (el) => el.child(note("No seats. A rig started with `rig up` shows its agents here.")))
      .child(rail
        ? v_flex().id("seats-rail").flex_1().min_h(0).items_center().gap(6).pb(10).overflow_y_scroll().children(rows)
        : v_flex().id("seats-list").flex_1().min_h(0).px(10).pb(10).overflow_y_scrollbar().children(rows));
  }
}
