import { readdir, readFile, writeFile } from "node:fs/promises"
import { join, relative } from "node:path"
import { journalConfig } from "../journal.config.mjs"

const logsRoot = journalConfig.directory
const dailyLogPath = /^(\d{4})\/\1-(\d{2})-(\d{2})\.md$/

async function* walk(directory: string): AsyncGenerator<string> {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) yield* walk(path)
    else yield path
  }
}

function dailyFrontmatter(year: string, month: string, day: string) {
  return [
    "---",
    "type: daily-log",
    `date: ${year}-${month}-${day}`,
    `year: ${year}`,
    `month: ${year}-${month}`,
    "tags:",
    "  - log/daily",
    "---",
    "",
  ].join("\n")
}

function addMissingFields(
  source: string,
  year: string,
  month: string,
  day: string,
) {
  if (!source.startsWith("---\n")) {
    return dailyFrontmatter(year, month, day) + source
  }

  const end = source.indexOf("\n---", 4)
  if (end === -1) return source

  let frontmatter = source.slice(4, end)
  const additions: string[] = []
  if (!/^type:/m.test(frontmatter)) additions.push("type: daily-log")
  if (!/^date:/m.test(frontmatter)) additions.push(`date: ${year}-${month}-${day}`)
  if (!/^year:/m.test(frontmatter)) additions.push(`year: ${year}`)
  if (!/^month:/m.test(frontmatter)) additions.push(`month: ${year}-${month}`)
  if (!/^tags:/m.test(frontmatter)) additions.push("tags:\n  - log/daily")
  if (!additions.length) return source

  frontmatter = `${frontmatter.trimEnd()}\n${additions.join("\n")}`
  return `---\n${frontmatter}\n---${source.slice(end + 4)}`
}

let changed = 0

for await (const path of walk(logsRoot)) {
  const match = relative(logsRoot, path).match(dailyLogPath)
  if (!match) continue

  const [, year, month, day] = match
  const source = await readFile(path, "utf8")
  const updated = addMissingFields(source, year, month, day)
  if (updated === source) continue

  await writeFile(path, updated)
  changed += 1
}

console.log(`Updated ${changed} daily log${changed === 1 ? "" : "s"}.`)
