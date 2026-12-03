import {
  editorInfoField,
  editorLivePreviewField,
  type MarkdownFileInfo,
} from "obsidian"
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
} from "@codemirror/view"
import { RangeSetBuilder } from "@codemirror/state"
import { MovementEmbedController } from "./embed.ts"
import type { MovementStudioHost } from "./host.ts"

const embedPattern = /!\[\[([^\]|\n]+\.movement)(?:\|[^\]\n]*)?\]\]/gi

class MovementWidget extends WidgetType {
  private controller?: MovementEmbedController

  constructor(
    private host: MovementStudioHost,
    private target: string,
    private sourcePath: string,
  ) {
    super()
  }

  eq(other: MovementWidget) {
    return this.target === other.target && this.sourcePath === other.sourcePath
  }

  toDOM() {
    const container = document.createElement("div")
    container.className = "movement-studio-live-widget"
    this.controller = new MovementEmbedController(
      this.host,
      container,
      this.target,
      this.sourcePath,
    )
    return container
  }

  destroy() {
    this.controller?.dispose()
    this.controller = undefined
  }

  ignoreEvent() {
    return false
  }
}

function sourcePath(view: EditorView) {
  const info = view.state.field(
    editorInfoField,
    false,
  ) as MarkdownFileInfo | null
  return info?.file?.path ?? ""
}

function buildDecorations(
  view: EditorView,
  host: MovementStudioHost,
): DecorationSet {
  if (!view.state.field(editorLivePreviewField, false)) return Decoration.none
  const builder = new RangeSetBuilder<Decoration>()
  const path = sourcePath(view)
  const selection = view.state.selection.ranges
  for (const range of view.visibleRanges) {
    const text = view.state.doc.sliceString(range.from, range.to)
    embedPattern.lastIndex = 0
    for (
      let match = embedPattern.exec(text);
      match;
      match = embedPattern.exec(text)
    ) {
      const from = range.from + match.index
      const to = from + match[0].length
      if (
        selection.some((selected) => selected.from <= to && selected.to >= from)
      )
        continue
      builder.add(
        from,
        to,
        Decoration.replace({
          block: true,
          widget: new MovementWidget(host, match[1], path),
        }),
      )
    }
  }
  return builder.finish()
}

export function createLivePreviewExtension(host: MovementStudioHost) {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet

      constructor(view: EditorView) {
        this.decorations = buildDecorations(view, host)
      }

      update(update: ViewUpdate) {
        if (
          update.docChanged ||
          update.viewportChanged ||
          update.selectionSet ||
          update.transactions.some((transaction) => transaction.reconfigured)
        )
          this.decorations = buildDecorations(update.view, host)
      }
    },
    { decorations: (value) => value.decorations },
  )
}
