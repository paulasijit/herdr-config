# seats

A sidebar board for OpenRig agent seats. It lists every seat under what it is doing: needs you, finished, working, down, idle or off. Click a seat to go to its terminal, press one key to jump to the next one waiting for you, and get a notification when a seat starts waiting, goes down or finishes.

![seats](preview.png)

## What you see

- A header: "seats N" in small muted text and, when any seat needs you, "N need you" in the blocked color at the right.
- Groups in this order, each with a small header "name N": **blocked**, **done**, **working**, **down**, **idle**, **off**, **unknown**. Idle, off and unknown start folded, with a chevron at the right of their header.
- One row per seat: its name (the rig name is added only when two rigs have a seat of that name), a small `+` when no terminal is attached to it yet, how long it has been in that state (`<1m`, `13m`, `2h`), and a status mark:
  - blocked: a boxed `!` in the blocked color
  - done: a square in the done color
  - working: a square in the working color
  - down: a flat 7 by 2 bar
- A "hidden N" group at the bottom, folded, for seats you hid.
- When the sidebar is narrower than 160px, rows shrink to their marks only.

Colors come from the theme: `muted`, `dim`, `foreground`, `hover`, `blocked`, `working`, `done`.

## How it behaves

- It runs `rig ps --nodes -A --json` every 5 seconds, every 15 while the window is hidden, and redraws only when something changed. Times tick once a minute.
- States:
  - **off**: the seat was stopped on purpose.
  - **down**: its session is not running, or it needs attention.
  - **blocked**: the agent is waiting for your input.
  - **working**: the agent is running.
  - **done**: it went from working to idle while you were not looking at its terminal. Visiting it clears that to idle.
  - **idle**: nothing to do.
- Clicking a seat focuses the pane attached to it. With no pane, it opens a new space named after the seat running `rig terminal attach <seat>`.
- Hovering a row shows a `×` at its right; clicking it hides the seat (it moves to "hidden" and stops notifying). Hovering a hidden row shows "show".
- Clicking a group header folds or unfolds it; the choice is remembered.
- A notification and a sound when a seat becomes blocked, goes down, or is done. More than three at once become one summary. Clicking a notification goes to the seat. Nothing is announced on the first poll.
- `seats.next` (bound to `alt-n`) goes to the next seat that needs you: blocked first, then done, then down, among seats that have a terminal and are not hidden. `seats.refresh` polls now. Both are in the command palette.

## Built from

`mods/seats/`: `main.js` (one `View`), `mod.json` (`place: "none"`, two palette entries), three icons (`x.svg`, `plus.svg`, `chevron-right.svg`).

- From `herdr`: `exec`, `spaces` / terminals (their argv), `run`, `notify`, `playSound`, `theme`, `window`, `nextCommand`, `props`. From `gpui-kit`: `View`, `div`, `svg`; `cx.timer.every`, `cx.spawn`.
- Program: `rig ps --nodes -A --json --fields …`, reading per seat `agentActivity.state`, `lifecycleState`, `activityState.display`, `sessionStatus`, `intentionallyStopped`, `nodeKind` (only `agent`), `rigName`, `canonicalSessionName`.
- A seat's pane is found by matching `rig terminal attach <seat>@<rig>` in each terminal's argv.
- App commands: `pane.focus {terminal}`, `space.new {name, argv, focus: true}`.
- `localStorage`: `track` (state and since-when per seat), `bin` (paths of `node` and `rig`), `hidden`, `folded`.
- Props: `rigs`, a list of rig names to show; all rigs when absent.

Block, in a sidebar column: `{ "id": "seats", "type": "block", "content": { "mod": "seats" }, "size": { "weight": 1 }, "min": 90 }`.

`keys.json` binds `alt-n` to `seats.next`.

## Watch out

- A mod's `exec` gets the desktop's PATH, where `rig` and `node` (nvm) are missing. Find both once with a login shell (`$SHELL -lic 'command -v node; command -v rig'`), cache the paths, run `node <rig> …`, and look again once if that fails.
- Read status from `rig ps`, not from the terminals' screens.
- Put "down" after "working" in the order, or a row of stopped seats pushes the live ones off screen.
- A status mark must not look like a button: an `×` for "down" was taken for a close button. The real `×` shows only on hover.
- Skip the polling in `init` while `herdr-app check` runs.
- Needs OpenRig's `rig` command. Without it the board stays empty.
- Hidden seats are remembered by name; a renamed seat shows again.

## Done when

- `herdr-app check mods/seats` passes.
- The seats and states shown match `rig ps --nodes -A`.
- Clicking a seat that has a terminal focuses that pane.
- `herdr-app do seats.next` focuses the pane of a blocked seat when there is one.
- Hiding a seat moves it to "hidden", and "show" brings it back.
