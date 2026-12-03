# Movement Studio

Movement Studio makes `.movement` files native to Obsidian. A movement file is portable JSON using the versioned MovementDocument schema shared with the 3urdparty movement website and API.

Open a `.movement` file to edit its metadata, instructional steps, timeline, 3D poses, contacts, sources, and documentation. The editor autosaves valid changes and retains a recovery draft while a document is invalid. Mobile opens the same file as an interactive, read-only player.

Embed a movement in any Markdown note with:

```markdown
![[Movements/push-up.movement]]
```

The compact player works in Reading view and Live Preview. Use the command palette to create a movement, insert an embed, validate, rename, or open the active movement in a larger player.

To use a movement in Canvas, drag a `.movement` file from the file explorer onto the canvas or add it with Canvas's file picker. Movement Studio replaces the generic file card with the compact interactive player. The Open and Expand actions remain available on the card.

The BJJ `gameplan.canvas` uses a focused map mode: position and move notes become circular static pose thumbnails with their names available on hover. Double-click a circle to open its source note.

## Development

From the repository root, use `bun run plugin:dev` for a watched local build, `bun run plugin:build` for a production build, `bun run plugin:check` for type checking, and `bun run plugin:package` for release assets. The built plugin is installed into `content/.obsidian/plugins/movement-studio`.

Movement Studio is offline-first. It has no account, telemetry, advertisements, or network dependency.
