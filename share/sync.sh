#!/bin/sh
# Copies the two standalone mods from the live config (../mods) into their gallery folders.
# Run after changing mods/vim-files or mods/seats, before committing.
cd "$(dirname "$0")" || exit 1
for m in vim-files seats; do
  rm -rf "$m/mods/$m"
  mkdir -p "$m/mods"
  cp -R "../mods/$m" "$m/mods/$m"
  rm -f "$m/mods/$m/gpui-kit.d.ts"
done
