/**
 * Draft preview mode (#25).
 *
 * Drafts (`draft: true` in frontmatter) are hidden from production builds
 * so they are never published by the GitHub Pages deploy, which always
 * builds without `PREVIEW` set.
 *
 * Previewing a draft in a production-like build is opt-in at build time:
 *
 *   PREVIEW=1 bun run build   # or: bun run build:preview
 *   bun run preview           # serve the resulting dist/ locally
 *
 * The dev server (`bun run dev`) keeps its existing behaviour and always
 * includes drafts, so `?preview=` query parameters have nothing to add:
 * this site is fully prerendered, so a query parameter on a request cannot
 * change which pages were generated at build time.
 */

const TRUTHY_VALUES = new Set(["1", "true", "yes", "on"])

/** Whether a raw env-var value should enable preview mode. */
export function parsePreviewFlag(value: string | undefined | null): boolean {
  return value != null && TRUTHY_VALUES.has(value.trim().toLowerCase())
}

/** Whether this process was asked to build a draft preview (`PREVIEW=…`). */
export function isPreviewBuild(
  env: Record<string, string | undefined> = serverEnv(),
): boolean {
  return parsePreviewFlag(env.PREVIEW)
}

/**
 * Whether drafts should be included for a build.
 *
 * Dev builds (`prod: false`) always include drafts, preserving the existing
 * local-editing workflow. Production builds include them only in preview.
 */
export function shouldIncludeDrafts(opts: {
  prod: boolean
  preview: boolean
}): boolean {
  return !opts.prod || opts.preview
}

/**
 * Visibility predicate shared by every draft-aware collection. `ignore`
 * always wins; a draft is visible only when drafts are included.
 */
export function isEntryVisible(
  data: { draft?: boolean | null; ignore?: boolean | null },
  includeDrafts: boolean,
): boolean {
  return !data.ignore && (!data.draft || includeDrafts)
}

/**
 * Visibility predicate for projects.
 *
 * Project notes in the vault mark visibility with either `private` (local
 * vault) or `draft` (CI vault checkout), and the two copies have diverged:
 * Arach9 is `private: false` locally but only `draft: false` in CI, where
 * every other project is `draft: true`. A project is therefore shown only
 * when it is explicitly public — `private: false` or `draft: false` — and
 * neither flag hides it. Entries with neither flag stay hidden, preserving
 * the previous safe default.
 */
export function isProjectVisible(data: {
  title?: string | null
  ignore?: boolean | null
  private?: boolean | null
  draft?: boolean | null
}): boolean {
  if (!data.title?.trim() || data.ignore) return false
  if (data.private === true || data.draft === true) return false
  return data.private === false || data.draft === false
}

function serverEnv(): Record<string, string | undefined> {
  return typeof process !== "undefined" ? process.env : {}
}

/** True when the current build was explicitly started as a draft preview. */
export const isDraftPreviewBuild: boolean = isPreviewBuild()

function isProductionBuild(): boolean {
  const prod = (import.meta.env as { PROD?: boolean } | undefined)?.PROD
  if (typeof prod === "boolean") return prod
  return serverEnv().NODE_ENV === "production"
}

const isProdBuild: boolean = isProductionBuild()

/** Snapshot, at build time, of whether draft entries are included. */
export const includeDraftsInBuild: boolean = shouldIncludeDrafts({
  prod: isProdBuild,
  preview: isDraftPreviewBuild,
})

/** Convenience wrapper for filtering `getCollection` results. */
export function isVisibleInBuild(data: {
  draft?: boolean | null
  ignore?: boolean | null
}): boolean {
  return isEntryVisible(data, includeDraftsInBuild)
}
