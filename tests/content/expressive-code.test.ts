import { describe, expect, test } from "bun:test"
import { markdownToHtml } from "satteri"
import { remarkExpressiveCode } from "../../src/plugins/remark-expressive-code"

async function compile(source: string): Promise<string> {
  const result = await markdownToHtml(source, {
    mdastPlugins: [remarkExpressiveCode],
  })
  return (result as { html: string }).html
}

describe("remarkExpressiveCode (#9)", () => {
  test("syntax-highlights with the fence language and title intact", async () => {
    const html = await compile(
      [
        '```ts title="example.ts"',
        'export const greeting = "hello"',
        "```",
      ].join("\n"),
    )
    expect(html).toContain("example.ts")
    expect(html).toContain("--0:#BF3441")
    expect(html).toContain('class="copy"')
  })

  test("processes diff blocks into insert/delete lines", async () => {
    const html = await compile(
      ["```diff", "- old line", "+ new line", "```"].join("\n"),
    )
    expect(html).toContain("ec-line highlight del")
    expect(html).toContain("ec-line highlight ins")
    expect(html).not.toContain("- old line")
  })

  test("processes useDiffSyntax in other languages", async () => {
    const html = await compile(
      ["```ts useDiffSyntax", "-const gone = 1", "+const kept = 2", "```"].join(
        "\n",
      ),
    )
    expect(html).toContain("ec-line highlight del")
    expect(html).toContain("ec-line highlight ins")
  })
})
