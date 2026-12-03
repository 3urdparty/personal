# Movement visualizer

Reusable TypeScript pose encoding, sampling, contact solving, rendering, playback, and editing for individual exercises and partner movements. Push-up is the first single-person exercise; the existing BJJ studies remain a supported category.

MovementDocument v2 uses `humanoid-v1` and an explicit `actors` list with one or two performers. `parseMovement` accepts v2 and legacy BJJ v1 documents. The in-memory model has a pose slot per color; `serializeMovement` exports only active performers. The renderer, diagnostics, and editor use the declared performers.

Use `validateMovement`, `parseMovement`, `serializeMovement`, `sampleMovement`, `createViewer`, and `createEditor`. Legacy parseMove/validateMove/sampleMove aliases remain available at the main entry point.

Reusable API-only exercise files and Markdown guides live in `content/Movements/`. BJJ notes and the game map live in `content/Wiki/BJJ/`. Movement Studio edits the JSON-backed `.movement` files directly in Obsidian. Astro publishes a combined catalogue at `/movements/api/v1/catalog.json` and movement documents at `/movements/api/v1/movements/{id}.json`. Markdown guides are compiled into each exercise document's `documentation.markdown`, so a downloaded JSON file also carries its written instructions. Existing BJJ pages and JSON endpoints keep working.

Run `bun run test:movement`, `bun run build`, and `bun run test:movement:browser`. Workouts bundles the same movement renderer and an offline push-up example; only published content requires a library download.

## Delivering content to Workouts

Use the blog's existing commit-and-deploy workflow: Markdown and `.movement` JSON source → Astro validation/build → GitHub Pages static JSON → Workouts cache. A separate API server is unnecessary for this read-only library. Configure Workouts with `https://3urdparty.github.io/personal/movements/` (or the equivalent library root on a custom deployment). The app resolves `api/v1/catalog.json`, checks document versions and hashes, and retains its last valid downloads when refresh fails. The viewer itself is bundled and has no network dependencies.

Keep private exercise drafts, annotations, routines, and workout history outside the public Pages library. A future private workflow can import selected movement documents directly into Workouts on the Mac and sync their actual contents with the app's storage. This folder-import/source-sync adapter is not implemented. Journal may edit Markdown, but it need not be an intermediary in delivering exercise content to the phone. A Mac-only path or a movement identifier alone cannot supply an unpublished document on iPhone.
