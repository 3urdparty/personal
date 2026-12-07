/**
 * Pure slug logic for Wiki subjects (#wiki restructure), shared by
 * `src/data/subject.ts` and unit tests (which cannot import
 * `astro:content`). Entry ids and slugs are slash-joined, already
 * slugified path segments.
 */

/** A folder note: `<folder>/index` or `<folder>/<folder>` at any depth. */
export function isFolderNoteId(id: string): boolean {
  const parts = id.split("/")
  if (parts.length < 2) return false
  const name = parts.at(-1)
  return name === "index" || name === parts.at(-2)
}

/** Route slug for an entry id: strips `/index` and a duplicated folder segment. */
export function subjectEntrySlugFromId(id: string): string {
  const parts = id.replace(/\/index$/, "").split("/")
  if (parts.length > 1 && parts.at(-1) === parts.at(-2)) parts.pop()
  return parts.join("/")
}

/**
 * Deepest subject slug containing `slug` (itself when equal), or
 * undefined when it lives only under organizational folders.
 */
export function containingSubjectSlug(
  slug: string,
  subjectSlugs: string[],
): string | undefined {
  let best: string | undefined
  for (const subjectSlug of subjectSlugs) {
    if (
      (slug === subjectSlug || slug.startsWith(`${subjectSlug}/`)) &&
      (!best || subjectSlug.length > best.length)
    ) {
      best = subjectSlug
    }
  }
  return best
}
