import { mkdir, readdir } from "node:fs/promises"
import { basename, dirname, extname, join } from "node:path"
import { journalConfig } from "./journal.config.mjs"

const args = Bun.argv.slice(2)
const openInEditor = args[0] === "--open"
if (openInEditor) args.shift()
const title = args.join(" ").trim()
const parts = new Intl.DateTimeFormat("en-CA", {
  timeZone: journalConfig.timeZone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
}).formatToParts(new Date())
const value = (type) => parts.find((part) => part.type === type)?.value ?? ""
const date = `${value("year")}-${value("month")}-${value("day")}`
const path = join(journalConfig.directory, value("year"), `${date}.md`)
const file = Bun.file(path)

function frontmatterValue(markdown, field) {
  const match = markdown.match(new RegExp(`^${field}:\\s*(.+)$`, "m"))
  return match?.[1]?.trim().replace(/^['"]|['"]$/g, "")
}

async function sourceSections() {
  const sections = []
  for (const source of journalConfig.sources) {
    const sourceFile = Bun.file(source)
    if (!(await sourceFile.exists())) continue
    const content = (await sourceFile.text()).trim()
    if (!content) continue
    const label = basename(source, extname(source)).replaceAll("-", " ")
    const heading = label.replace(/\b\w/g, (letter) => letter.toUpperCase())
    sections.push(`## ${heading}\n\n${content}`)
  }
  return sections
}

async function activeProjectSections() {
  const entries = await readdir(journalConfig.projectsDirectory, {
    withFileTypes: true,
  })
  const inactive = new Set(journalConfig.inactiveProjectStatuses)
  const projects = []

  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith("_")) continue
    const directory = join(journalConfig.projectsDirectory, entry.name)
    const candidates = [
      join(directory, "index.md"),
      join(directory, "index.mdx"),
      join(directory, `${entry.name}.md`),
      join(directory, `${entry.name}.mdx`),
      join(directory, "plan.md"),
    ]
    let index
    for (const candidate of candidates) {
      if (await Bun.file(candidate).exists()) {
        index = candidate
        break
      }
    }
    if (!index) continue
    const markdown = await Bun.file(index).text()
    if (frontmatterValue(markdown, "ignore") === "true") continue
    const status = frontmatterValue(markdown, "status")?.toLowerCase()
    if (status && inactive.has(status)) continue
    const projectTitle = frontmatterValue(markdown, "title") || entry.name
    projects.push(projectTitle)
  }

  return projects
    .sort((a, b) => a.localeCompare(b))
    .map((project) => `## ${project}`)
}

async function createEntry() {
  const sections = await sourceSections()
  const projects = await activeProjectSections()
  const heading = title || date
  const content = [
    [
      "---",
      "type: daily-log",
      `date: ${date}`,
      `year: ${value("year")}`,
      `month: ${date.slice(0, 7)}`,
      "tags:",
      "  - log/daily",
      "---",
    ].join("\n"),
    `# ${heading}`,
    [
      "## Tasks",
      "",
      "### Today",
      "",
      "### Overdue",
      "",
      "```dataviewjs",
      'await dv.view("Attachments/Templates/views/previous-log-tasks")',
      "```",
    ].join("\n"),
    ...sections,
    ...(projects.length > 0 ? ["# Projects", ...projects] : []),
  ]
    .join("\n\n")
    .concat("\n")

  await mkdir(dirname(path), { recursive: true })
  await Bun.write(path, content)
}

if (!(await file.exists())) await createEntry()

if (openInEditor) {
  const editor = process.env.VISUAL || process.env.EDITOR || "nvim"
  const command = [...editor.split(/\s+/), path]
  const child = Bun.spawn(command, {
    stdin: "inherit",
    stdout: "inherit",
    stderr: "inherit",
  })
  process.exitCode = await child.exited
} else {
  console.log(path)
}
