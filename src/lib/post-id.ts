import { slug as githubSlug } from "github-slugger"

/**
 * ID generation for the `post` collection (#30).
 *
 * Obsidian folder notes are files named just `.md` (or `.mdx`) inside a
 * folder, e.g. `Blog/learning-framework/.md`. Astro's default slugger
 * treats the leading-dot basename as a filename with no extension and
 * slugs it to `md`, producing the id `learning-framework/md`. That id
 * contains a slash without ending in `/index`, so the helpers in
 * `src/lib/content.ts` drop the post from `/posts`, route it at
 * `/posts/learning-framework/md/`, and misfile it as a subpost.
 *
 * A folder note is semantically its folder's index post, so it is
 * normalized to `<folder>/index`: listed once by `getPosts()`, routed at
 * `/posts/<folder>/` by `getPostSlug()`, and usable as a series parent.
 *
 * Every other file replicates Astro's default slug exactly — frontmatter
 * `slug` wins, each path segment is github-slugged, and a trailing
 * `/index` is stripped — so existing post URLs never change.
 */
export function generatePostId(opts: {
  entry: string
  data?: Record<string, unknown>
}): string {
  if (opts.data?.slug) return String(opts.data.slug)

  const segments = opts.entry.split(/[\\/]/).filter(Boolean)
  const basename = segments.at(-1) ?? ""

  // Note: slug explicitly rather than passing `githubSlug` to `.map()`,
  // which would leak the element index into its `maintainCase` parameter.
  const slug = (segment: string) => githubSlug(segment)

  if (/^\.mdx?$/i.test(basename)) {
    return [...segments.slice(0, -1).map(slug), "index"].join("/")
  }

  const withoutExtension = basename.replace(/\.[^.]*$/, "")
  return [...segments.slice(0, -1), withoutExtension]
    .map(slug)
    .join("/")
    .replace(/\/index$/, "")
}
