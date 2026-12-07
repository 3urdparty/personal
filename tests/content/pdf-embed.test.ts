import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { mkdir, rm, writeFile } from "node:fs/promises"
import { resolve } from "node:path"
import { pathToFileURL } from "node:url"
import { mdxToJs } from "satteri"
import { contentRoot } from "../../src/lib/content-root"
import { remarkObsidianAttachments } from "../../src/plugins/remark-obsidian-attachments"

const fixtureName = "pdf-embed-fixture.pdf"
const fixturePath = resolve(
  contentRoot,
  "Projects/Arach9/logs/V1 of the actuated Joint.mdx",
)
const pdfPath = resolve(contentRoot, "Attachments/Media", fixtureName)

async function compile(source: string) {
  return mdxToJs(source, {
    fileURL: pathToFileURL(fixturePath),
    mdastPlugins: [remarkObsidianAttachments],
    jsx: true,
  })
}

beforeAll(async () => {
  await mkdir(resolve(contentRoot, "Attachments/Media"), {
    recursive: true,
  })
  await writeFile(pdfPath, "%PDF-1.4\n%%EOF\n")
})

afterAll(async () => {
  await rm(pdfPath, { force: true })
})

describe("PDF embeds (#23)", () => {
  test("renders a wiki PDF embed as an AttachmentPdf component", async () => {
    const { code } = await compile(`![[${fixtureName}]]`)
    expect(code).toContain("AttachmentPdf")
    expect(code).toContain(fixtureName)
    expect(code).not.toContain("![[")
  })

  test("carries the wiki embed label as the component title", async () => {
    const { code } = await compile(`![[${fixtureName}|Spec sheet]]`)
    expect(code).toContain("AttachmentPdf")
    expect(code).toContain("Spec sheet")
  })

  test("renders a markdown image-syntax PDF as an AttachmentPdf component", async () => {
    const { code } = await compile(`![Spec sheet](${fixtureName})`)
    expect(code).toContain("AttachmentPdf")
    expect(code).toContain("Spec sheet")
    expect(code).not.toContain("![Spec sheet](")
  })

  test("renders an inline wiki PDF embed within a paragraph", async () => {
    const { code } = await compile(`Before ![[${fixtureName}]] after`)
    expect(code).toContain("AttachmentPdf")
    expect(code).not.toContain("![[")
  })
})
