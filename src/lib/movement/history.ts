import type { MovementDocument } from "./types.ts"

/** Complete document snapshots keep undo, import and export semantics identical. */
export class EditorHistory {
  private past: MovementDocument[] = []
  private future: MovementDocument[] = []
  private value: MovementDocument
  constructor(initial: MovementDocument) {
    this.value = structuredClone(initial)
  }
  get current() {
    return structuredClone(this.value)
  }
  get canUndo() {
    return this.past.length > 0
  }
  get canRedo() {
    return this.future.length > 0
  }
  commit(next: MovementDocument) {
    if (JSON.stringify(next) === JSON.stringify(this.value)) return
    this.past.push(this.value)
    if (this.past.length > 80) this.past.shift()
    this.value = structuredClone(next)
    this.future = []
  }
  undo() {
    const previous = this.past.pop()
    if (previous) {
      this.future.push(this.value)
      this.value = previous
    }
    return this.current
  }
  redo() {
    const next = this.future.pop()
    if (next) {
      this.past.push(this.value)
      this.value = next
    }
    return this.current
  }
}
