import { describe, expect, test } from "bun:test"
import { resolve } from "node:path"
import { pathToFileURL } from "node:url"
import { mdxToJs } from "satteri"
import { contentRoot } from "../../src/lib/content-root"
import { remarkPrism } from "../../src/plugins/remark-prism"

const fixturePath = resolve(
  contentRoot,
  "Projects/Arach9/logs/V1 of the actuated Joint.mdx",
)

async function compile(source: string) {
  return mdxToJs(source, {
    fileURL: pathToFileURL(fixturePath),
    mdastPlugins: [remarkPrism],
    jsx: true,
  })
}

describe("remarkPrism (#2)", () => {
  test("highlights a prism:<lang> fence with Prism tokens", async () => {
    const { code } = await compile(
      ["```prism:python", "def hello():", "    return 'world'", "```"].join(
        "\n",
      ),
    )
    expect(code).toContain("prism-block")
    expect(code).toContain("language-python")
    expect(code).toContain("token keyword")
    expect(code).not.toContain("prism:python")
  })

  test("renders a bare prism fence as plaintext", async () => {
    const { code } = await compile(["```prism", "plain code", "```"].join("\n"))
    expect(code).toContain("prism-block")
    expect(code).toContain("language-plaintext")
    expect(code).toContain("plain code")
  })

  test("leaves normal fences to the default highlighter", async () => {
    const { code } = await compile(
      ["```python", "def hello():", "    return 'world'", "```"].join("\n"),
    )
    expect(code).not.toContain("prism-block")
  })
})
