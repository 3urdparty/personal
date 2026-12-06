import { resolve } from "node:path"

/**
 * Root of the Obsidian vault that provides the site's content.
 * `CONTENT_ROOT` lets scripts and tests point at a different checkout.
 */
export const contentRoot = resolve(
  process.env.CONTENT_ROOT ?? resolve(process.cwd(), ".vault-content"),
)
