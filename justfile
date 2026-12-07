set positional-arguments := true
set shell := ["zsh", "-cu"]

default:
    @just --list

# Create or open today's private journal entry in your editor.
log *title:
    @bun run scripts/new-journal-entry.mjs --open "$@"

alias journal := log

# Create today's journal entry and print its path without opening an editor.
log-path *title:
    @bun run scripts/new-journal-entry.mjs "$@"

# Run Astro's content and type checks with Bun.
check:
    @bunx astro check

# Build the production site with Bun.
build:
    @bun run build

# Build a local draft preview (includes `draft: true` entries; do not deploy).
build-preview:
    @bun run build:preview

# Start the local site with Bun.
dev:
    @bun run dev
