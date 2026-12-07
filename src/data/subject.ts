import { isVisibleInBuild } from "@/lib/preview"
import { withBase } from "@/utils/path"
import { getCollection, type CollectionEntry } from "astro:content"
import {
  containingSubjectSlug,
  isFolderNoteId,
  subjectEntrySlugFromId,
} from "@/lib/subject-slugs"

export type SubjectEntry = CollectionEntry<"subject">

/**
 * A folder note: `<folder>/index` or `<folder>/<folder>` at any depth.
 * Organizational top-level folders (Mathematics, MechEng) have empty
 * folder notes of this shape too — they are not subjects unless marked.
 */
export function isFolderNote(entry: SubjectEntry): boolean {
  return isFolderNoteId(entry.id)
}

/**
 * A Wiki subject: a folder note whose frontmatter carries
 * `type: subject` (e.g. Mathematics/Linear Algebra). Only subjects are
 * listed on /subjects; organizational folders stay mere groupings.
 */
export function isSubjectIndex(entry: SubjectEntry): boolean {
  return isFolderNote(entry) && entry.data.type === "subject"
}

export function getSubjectSlug(entry: SubjectEntry): string {
  return entry.id.split("/")[0] ?? entry.id
}

export function getSubjectEntrySlug(entry: SubjectEntry): string {
  return subjectEntrySlugFromId(entry.id)
}

function humanize(value: string): string {
  return value
    .split("-")
    .filter(Boolean)
    .map((part) => part[0]?.toUpperCase() + part.slice(1))
    .join(" ")
}

export function getSubjectTitle(entry: SubjectEntry): string {
  if (entry.data.title.trim()) return entry.data.title
  const parts = getSubjectEntrySlug(entry).split("/")
  return humanize(parts.at(-1) ?? entry.id)
}

export function getSubjectDescription(entry: SubjectEntry): string {
  return entry.data.description.trim()
}

export function getSubjectPath(entry: SubjectEntry): string {
  return `/subjects/${getSubjectEntrySlug(entry)}/`
}

export function getSubjectHref(entry: SubjectEntry): string {
  return withBase(getSubjectPath(entry))
}

export async function getAllSubjectEntries(): Promise<SubjectEntry[]> {
  return getCollection("subject", ({ data }) => isVisibleInBuild(data))
}

export async function getAllSubjects(): Promise<SubjectEntry[]> {
  const entries = await getAllSubjectEntries()
  return entries
    .filter(isSubjectIndex)
    .sort(
      (a, b) =>
        a.data.order - b.data.order ||
        getSubjectTitle(a).localeCompare(getSubjectTitle(b)),
    )
}

/** The subject (folder-note entry) with exactly this entry slug path. */
export async function getSubjectBySlug(
  slug: string,
): Promise<SubjectEntry | undefined> {
  const subjects = await getAllSubjects()
  return subjects.find((entry) => getSubjectEntrySlug(entry) === slug)
}

/**
 * Slug path of the deepest subject containing an entry (itself when the
 * entry is a subject), or undefined when it lives under purely
 * organizational folders.
 */
export function getContainingSubjectSlug(
  entry: SubjectEntry,
  subjects: SubjectEntry[],
): string | undefined {
  return containingSubjectSlug(
    getSubjectEntrySlug(entry),
    subjects.map(getSubjectEntrySlug),
  )
}

export async function getSubjectForEntry(
  entry: SubjectEntry,
): Promise<SubjectEntry | undefined> {
  const subjects = await getAllSubjects()
  const slug = getContainingSubjectSlug(entry, subjects)
  return subjects.find((subject) => getSubjectEntrySlug(subject) === slug)
}

/**
 * Direct-child notes of a subject: entries immediately inside the
 * subject's folder (not deeper descendants, which belong to nested
 * subjects or organizational subfolders), excluding folder notes.
 */
export async function getSubjectNotes(
  subjectSlug: string,
): Promise<SubjectEntry[]> {
  const [entries, subjects] = await Promise.all([
    getAllSubjectEntries(),
    getAllSubjects(),
  ])
  return entries
    .filter((entry) => {
      if (isFolderNote(entry)) return false
      const parent = getSubjectEntrySlug(entry).split("/").slice(0, -1).join("/")
      return (
        parent === subjectSlug &&
        getContainingSubjectSlug(entry, subjects) === subjectSlug
      )
    })
    .sort(
      (a, b) =>
        a.data.order - b.data.order ||
        getSubjectTitle(a).localeCompare(getSubjectTitle(b)),
    )
}
