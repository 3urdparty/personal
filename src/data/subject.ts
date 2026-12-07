import { isVisibleInBuild } from "@/lib/preview"
import { withBase } from "@/utils/path"
import { getCollection, type CollectionEntry } from "astro:content"

export type SubjectEntry = CollectionEntry<"subject">

export function isSubjectIndex(entry: SubjectEntry): boolean {
  const parts = entry.id.split("/")
  const [subject] = parts
  const name = parts.at(-1)
  return parts.length === 2 && (name === "index" || name === subject)
}

export function getSubjectSlug(entry: SubjectEntry): string {
  return entry.id.split("/")[0] ?? entry.id
}

export function getSubjectEntrySlug(entry: SubjectEntry): string {
  const parts = entry.id.replace(/\/index$/, "").split("/")
  if (parts.length > 1 && parts.at(-1) === parts.at(-2)) parts.pop()
  return parts.join("/")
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
        a.data.order - b.data.order || a.data.title.localeCompare(b.data.title),
    )
}

export async function getSubjectBySlug(
  slug: string,
): Promise<SubjectEntry | undefined> {
  const subjects = await getAllSubjects()
  return subjects.find((entry) => getSubjectSlug(entry) === slug)
}

export async function getSubjectNotes(slug: string): Promise<SubjectEntry[]> {
  const entries = await getAllSubjectEntries()
  return entries
    .filter((entry) => !isSubjectIndex(entry) && getSubjectSlug(entry) === slug)
    .sort(
      (a, b) =>
        a.data.order - b.data.order || a.data.title.localeCompare(b.data.title),
    )
}
