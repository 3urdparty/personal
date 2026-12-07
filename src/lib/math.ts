import { defineMdastPlugin } from "satteri"
import temml from "temml"

const err = (e: unknown) => (e instanceof Error ? e.message : String(e))

export function renderInlineMath(value: string): string {
  return temml.renderToString(value, { throwOnError: false })
}

export function renderDisplayMath(value: string): string {
  return temml.renderToString(value, {
    displayMode: true,
    throwOnError: false,
  })
}

export const temmlMath = defineMdastPlugin({
  name: "temml-math",
  inlineMath(node, ctx) {
    try {
      return { type: "html", value: renderInlineMath(node.value) }
    } catch (error) {
      ctx.report({
        message: `temml-math: failed on \`${node.value}\`: ${err(error)}`,
        node,
        severity: "warning",
      })
    }
  },
  math(node, ctx) {
    try {
      const value = renderDisplayMath(node.value)
      return { type: "html", value: `<math-display>${value}</math-display>` }
    } catch (error) {
      ctx.report({
        message: `temml-math: failed on \`${node.value}\`: ${err(error)}`,
        node,
        severity: "warning",
      })
    }
  },
})
