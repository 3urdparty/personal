import { fromMarkdown } from "mdast-util-from-markdown"
import type { Link, RootContent, Nodes } from "mdast"
import { posix } from "node:path"
import type { MovementDocument } from "./types"
import { durationOf } from "./motion"

export type GameRole = "neutral" | "top" | "bottom"
export interface PoseReference {
  document: string
  time: number
  view?: "perspective" | "front" | "side" | "top"
  actor?: "red" | "blue"
}
export interface GameNote {
  path: string
  title: string
  description: string
  role?: GameRole
  entry?: boolean
  preview?: { start: PoseReference; end?: PoseReference }
  move?: string
}
export interface GamePosition {
  id: string
  title: string
  description: string
  notePath: string
  noteUrl: string
  role: GameRole
  entry: boolean
  preview: PoseReference
  line: number
}
export interface GameTransition {
  id: string
  from: string
  to: string
  title: string
  notePath: string
  noteUrl: string
  start: PoseReference
  end: PoseReference
  move?: string
  line: number
}
export interface GamePlan {
  version: 1
  positions: GamePosition[]
  transitions: GameTransition[]
  entryId: string
}

export function noteUrl(path: string, base = "/") {
  const slug = path.replace(/\.mdx?$/, "").replace(/\/index$/, "")
  return `${base.replace(/\/$/, "")}/subjects/bjj/${slug}/`
}
const textOf = (node: Nodes): string =>
  "value" in node
    ? String(node.value)
    : "children" in node
      ? node.children.map(textOf).join("")
      : ""
const linksOf = (node: Nodes): Link[] =>
  node.type === "link"
    ? [node]
    : "children" in node
      ? node.children.flatMap(linksOf)
      : []

/** Headings declare positions; each list item links a move note to a destination. */
export function parseGamePlan(
  source: string,
  notes: GameNote[],
  documents: Record<string, MovementDocument>,
  options: { sourcePath?: string; base?: string } = {},
): GamePlan {
  const sourcePath = options.sourcePath ?? "_game-plan.md"
  const fail = (line: number, message: string): never => {
    throw new Error(`${sourcePath}:${line}: ${message}`)
  }
  const noteMap = new Map(notes.map((note) => [note.path, note]))
  const resolve = (link: Link, line: number) => {
    if (!/^(?!\/|[a-z]+:)[^?#]+\.mdx?$/.test(link.url))
      fail(line, `Expected a relative Markdown note link: ${link.url}`)
    const path = posix.normalize(link.url)
    if (path.startsWith("../"))
      fail(line, `Note link leaves the BJJ subject: ${link.url}`)
    const exact = noteMap.get(path)
    if (exact) return exact

    const basenameMatches = notes.filter(
      (note) => posix.basename(note.path) === path,
    )
    if (basenameMatches.length > 1)
      fail(line, `Ambiguous note link: ${link.url}`)
    if (basenameMatches.length === 0)
      fail(line, `Broken note link: ${link.url}`)
    return basenameMatches[0]!
  }
  const preview = (
    ref: PoseReference | undefined,
    line: number,
  ): PoseReference => {
    if (!ref) fail(line, "Position note needs bjjPreview.start")
    const doc = documents[ref!.document]
    if (!doc) fail(line, `Unknown preview document: ${ref!.document}`)
    if (
      !Number.isFinite(ref!.time) ||
      ref!.time < 0 ||
      ref!.time > durationOf(doc)
    )
      fail(line, `Preview time outside ${ref!.document}: ${ref!.time}`)
    if (
      ref!.view &&
      !["perspective", "front", "side", "top"].includes(ref!.view)
    )
      fail(line, `Unsupported preview view: ${ref!.view}`)
    if (ref!.actor && !["red", "blue"].includes(ref!.actor))
      fail(line, `Unsupported preview actor: ${ref!.actor}`)
    return ref!
  }
  const positions: GamePosition[] = []
  const pending: { from: string; links: Link[]; line: number }[] = []
  let current: GamePosition | undefined
  for (const node of fromMarkdown(source).children as RootContent[]) {
    const line = node.position?.start.line ?? 1
    if (node.type === "heading" && node.depth === 2) {
      const links = linksOf(node)
      if (links.length !== 1)
        fail(line, "Each level-two heading must link exactly one position note")
      const note = resolve(links[0], line)
      if (positions.some((p) => p.id === note.path))
        fail(line, `Duplicate position declaration: ${note.path}`)
      if (!note.role) fail(line, `Position note needs bjjRole: ${note.path}`)
      current = {
        id: note.path,
        title: textOf(links[0]),
        description: note.description,
        notePath: note.path,
        noteUrl: noteUrl(note.path, options.base),
        role: note.role!,
        entry: !!note.entry,
        preview: preview(note.preview?.start, line),
        line,
      }
      positions.push(current)
    } else if (node.type === "list") {
      for (const item of node.children) {
        const itemLine = item.position?.start.line ?? line
        if (!current)
          fail(itemLine, "Transition appears before a position heading")
        const links = linksOf(item)
        if (links.length !== 2)
          fail(
            itemLine,
            "Each transition needs a move-note link and a destination-note link",
          )
        pending.push({ from: current!.id, links, line: itemLine })
      }
    }
  }
  if (!positions.length) fail(1, "The game plan needs at least one position")
  const transitions: GameTransition[] = []
  for (const { from, links, line } of pending) {
    const move = resolve(links[0], line)
    const destination = resolve(links[1], line)
    const to = positions.find((p) => p.id === destination.path)
    if (!to) fail(line, `Missing destination declaration: ${destination.path}`)
    const origin = positions.find((p) => p.id === from)!
    const id = `${from}::${move.path}::${to!.id}`
    if (transitions.some((edge) => edge.id === id))
      fail(line, `Duplicate transition: ${move.path}`)
    if (move.move && !documents[`moves/${move.move}`])
      fail(line, `Unknown walkthrough: ${move.move}`)
    transitions.push({
      id,
      from,
      to: to!.id,
      title: textOf(links[0]),
      notePath: move.path,
      noteUrl: noteUrl(move.path, options.base),
      move: move.move,
      line,
      start: preview(move.preview?.start ?? origin.preview, line),
      end: preview(move.preview?.end ?? to!.preview, line),
    })
  }
  return {
    version: 1,
    positions,
    transitions,
    entryId:
      positions.find((p) => p.id === "positions/standing.md")?.id ??
      positions.find((p) => p.entry)?.id ??
      positions[0].id,
  }
}
