import { describe, expect, test } from "bun:test"
import { readFile } from "node:fs/promises"
import { resolve } from "node:path"
import { pathToFileURL } from "node:url"
import { mdxToJs } from "satteri"
import { contentRoot } from "../../src/lib/content-root"
import { remarkObsidianAttachments } from "../../src/plugins/remark-obsidian-attachments"

const fixturePath = resolve(
  contentRoot,
  "Projects/Arach9/logs/V1 of the actuated Joint.mdx",
)

async function compile(source: string, file = fixturePath) {
  return mdxToJs(source, {
    fileURL: pathToFileURL(file),
    mdastPlugins: [remarkObsidianAttachments],
    jsx: true,
  })
}

describe("Obsidian content", () => {
  test("renders wiki images, widths, videos, and note links", async () => {
    const { code } = await compile(`
![[actuated-joint-top-down.svg|542]]

![[manual_turning 1.mov]]

See [[Actuated Joint|the joint]].
`)

    expect(code).toContain("actuated-joint-top-down.svg")
    expect(code).toContain('width="542"')
    expect(code).toContain('name={"manual_turning 1.mov"}')
    expect(code).toContain("/subjects/mecheng/actuated-joint/")
    expect(code).not.toContain("[[")
  })

  test("resolves standard Markdown attachment and note paths", async () => {
    const { code } = await compile(`
![Joint diagram|320](actuated-joint-top-down.svg)

[Reducer](Reducers.md)
`)

    expect(code).toContain("actuated-joint-top-down.svg")
    expect(code).toContain('alt="Joint diagram"')
    expect(code).toContain('width="320"')
    expect(code).toContain("/subjects/mecheng/reducers/")
  })

  test("turns note embeds into working website links", async () => {
    const { code } = await compile(`
![[BLDC]]

![Actuated joint](Actuated%20Joint.md)
`)

    expect(code).toContain("/subjects/mecheng/bldc/")
    expect(code).toContain("/subjects/mecheng/actuated-joint/")
    expect(code).not.toContain('src="BLDC.md"')
  })

  test("the actuated-joint post needs no local component import", async () => {
    const source = await readFile(fixturePath, "utf8")
    const { code } = await compile(source)

    expect(source).not.toContain("import AttachmentVideo")
    expect(code).toContain("AttachmentVideo")
    expect(code).not.toContain("[[")
  })
})
