import { createViewer } from "./viewer.ts"
import { createPlayer } from "./player.ts"
import { EditorHistory } from "./history.ts"
import {
  anchorPosition,
  durationOf,
  fromAngles,
  sampleMovement,
  toAngles,
} from "./motion.ts"
import {
  parseMovement,
  validateMovement,
  serializeMovement,
} from "./validation.ts"
import { actors, jointNames, movementActors } from "./types.ts"
import type {
  ActorID,
  Contact,
  Effector,
  JointName,
  MovementDocument,
  Vec3,
} from "./types.ts"
import { rig } from "./rig.ts"
import type { ValidationResult } from "./validation.ts"

const draftKey = "movement.editor.v2"
const effectors: Effector[] = [
  "leftWrist",
  "rightWrist",
  "leftAnkle",
  "rightAnkle",
]
const identifier = (prefix: string) => `${prefix}-${crypto.randomUUID()}`

export interface MovementEditorOptions {
  /** Omit for the website's localStorage draft; use false for a host-owned file. */
  draftStore?:
    | false
    | {
        read(): string | null
        write(value: string): void
      }
  /** Receives every committed editor snapshot, including temporarily invalid ones. */
  onChange?: (movement: MovementDocument, validation: ValidationResult) => void
  /** Browser import/export controls are useful on the website but not in a file view. */
  fileActions?: boolean
  /** File-backed hosts can make the filename the canonical identifier. */
  lockedId?: string
  draftMessage?: string
}

export function createEditor(
  container: HTMLElement,
  initial: MovementDocument,
  hostOptions: MovementEditorOptions = {},
) {
  let starting = parseMovement(initial),
    restored = false
  if (hostOptions.lockedId) starting.id = hostOptions.lockedId
  const draftStore =
    hostOptions.draftStore === undefined
      ? {
          read: () => localStorage.getItem(draftKey),
          write: (value: string) => localStorage.setItem(draftKey, value),
        }
      : hostOptions.draftStore
  try {
    const saved =
      draftStore &&
      (draftStore.read() ??
        (hostOptions.draftStore === undefined
          ? localStorage.getItem("bjj.editor.v1")
          : null))
    if (saved) {
      starting = parseMovement(JSON.parse(saved))
      if (hostOptions.lockedId) starting.id = hostOptions.lockedId
      restored = true
    }
  } catch {}
  const history = new EditorHistory(starting)
  let actor: ActorID = "red",
    joint: JointName | "root" = "root",
    mode: "rotate" | "translate" | "target" = "rotate"
  let frameID = starting.keyframes[0].id,
    stepID = starting.steps[0].id,
    contactID = starting.contacts[0]?.id
  const abort = new AbortController()
  const signal = abort.signal
  let preview: ReturnType<typeof createPlayer> | undefined
  const fileActions = hostOptions.fileActions ?? true
  container.classList.add("movement-editor")
  container.innerHTML = `<div><div class="movement-editor-toolbar">
    <button data-action="undo">Undo</button><button data-action="redo">Redo</button>
    ${fileActions ? '<button data-action="import">Import JSON</button><button data-action="export" class="movement-primary">Export JSON</button>' : ""}
    <button data-action="preview">Preview</button><span data-draft-state></span>
    ${fileActions ? '<input type="file" data-import accept="application/json,.json,.movement" hidden>' : ""}
    </div><div class="movement-stage" data-stage></div><div class="movement-camera">
    <button data-view="perspective">3D</button><button data-view="front">Front</button><button data-view="side">Side</button><button data-view="top">Top</button>
    </div><div data-timeline class="movement-editor-timeline"></div><div data-preview hidden></div>
    <div class="movement-editor-status" data-status role="status"></div></div><aside class="movement-editor-pane" data-inspector></aside>`
  const find = <T extends HTMLElement>(s: string) =>
    container.querySelector<T>(s)!
  const viewer = createViewer(find("[data-stage]"), { solveContacts: false })
  function status(message: string) {
    find("[data-status]").textContent = message
  }
  function saveDraft() {
    const current = history.current
    hostOptions.onChange?.(current, validateMovement(current))
    try {
      if (draftStore) draftStore.write(serializeMovement(current))
      find("[data-draft-state]").textContent =
        hostOptions.draftMessage ??
        (draftStore
          ? "Draft saved in this browser"
          : "Changes save to this file")
    } catch {
      find("[data-draft-state]").textContent =
        "Draft storage unavailable — fix validation errors before closing"
    }
  }
  function change(update: (move: MovementDocument) => void) {
    const move = history.current
    update(move)
    history.commit(move)
    saveDraft()
    render()
  }
  const selectedFrame = (move: MovementDocument) =>
    move.keyframes.find((f) => f.id === frameID) ?? move.keyframes[0]
  const selectedStep = (move: MovementDocument) =>
    move.steps.find((s) => s.id === stepID) ?? move.steps[0]
  function button(parent: HTMLElement, label: string, click: () => void) {
    const node = document.createElement("button")
    node.type = "button"
    node.textContent = label
    node.addEventListener("click", click, { signal })
    parent.append(node)
    return node
  }
  function heading(parent: HTMLElement, title: string) {
    const h = document.createElement("h3")
    h.textContent = title
    parent.append(h)
  }
  function field(
    parent: HTMLElement,
    label: string,
    value: string | number,
    changed: (value: string) => void,
    type = "text",
  ) {
    const wrapper = document.createElement("label")
    wrapper.textContent = label
    const input =
      type === "textarea"
        ? document.createElement("textarea")
        : document.createElement("input")
    if (input instanceof HTMLInputElement) {
      input.type = type
      if (type === "number") input.step = "any"
    }
    input.setAttribute("aria-label", label)
    input.value = String(value)
    input.addEventListener("change", () => changed(input.value), { signal })
    wrapper.append(input)
    parent.append(wrapper)
    return input
  }
  function select(
    parent: HTMLElement,
    label: string,
    value: string,
    values: { value: string; title: string }[],
    changed: (value: string) => void,
  ) {
    const wrapper = document.createElement("label")
    wrapper.textContent = label
    const input = document.createElement("select")
    values.forEach((option) => {
      const node = document.createElement("option")
      node.value = option.value
      node.textContent = option.title
      input.append(node)
    })
    input.setAttribute("aria-label", label)
    input.value = value
    input.addEventListener("change", () => changed(input.value), { signal })
    wrapper.append(input)
    parent.append(wrapper)
    return input
  }
  const options = (values: readonly string[]) =>
    values.map((value) => ({
      value,
      title: value.replace(/([a-z])([A-Z])/g, "$1 $2"),
    }))
  function axes(
    parent: HTMLElement,
    title: string,
    values: Vec3,
    changed: (v: Vec3) => void,
  ) {
    const row = document.createElement("div")
    row.className = "movement-editor-axis"
    parent.append(row)
    ;["X", "Y", "Z"].forEach((axis, i) =>
      field(
        row,
        `${title} ${axis}`,
        Number(values[i].toFixed(2)),
        (value) => {
          const next = [...values] as Vec3
          next[i] = Number(value)
          if (Number.isFinite(next[i])) changed(next)
        },
        "number",
      ),
    )
  }
  function refreshTarget() {
    const move = history.current
    if (!validateMovement(move).valid) return
    const chosenMode =
      joint === "root"
        ? mode === "target"
          ? "translate"
          : mode
        : mode === "target" && effectors.includes(joint as Effector)
          ? "target"
          : "rotate"
    viewer.setEditTarget(actor, joint, chosenMode, (pose) =>
      change((move) => {
        selectedFrame(move).actors[actor] = pose
      }),
    )
  }
  function render() {
    const move = history.current,
      frame = selectedFrame(move),
      step = selectedStep(move)
    frameID = frame.id
    stepID = step.id
    const validation = validateMovement(move)
    find<HTMLButtonElement>('[data-action="undo"]').disabled = !history.canUndo
    find<HTMLButtonElement>('[data-action="redo"]').disabled = !history.canRedo
    const exportButton = container.querySelector<HTMLButtonElement>(
      '[data-action="export"]',
    )
    if (exportButton) exportButton.disabled = !validation.valid
    find<HTMLButtonElement>('[data-action="preview"]').disabled =
      !validation.valid
    if (validation.valid) {
      viewer.load(move)
      const sample = viewer.seek(frame.time)
      refreshTarget()
      status(
        sample.diagnostics.length
          ? sample.diagnostics.map((d) => d.message).join("\n")
          : "Valid document. Drag a rotation ring or select an end-effector target.",
      )
    } else status(`Fix before preview/export:\n${validation.errors.join("\n")}`)
    const pane = find("[data-inspector]")
    pane.replaceChildren()
    if (!movementActors(move).includes(actor)) actor = movementActors(move)[0]
    select(
      pane,
      "People",
      String(movementActors(move).length),
      [
        { value: "1", title: "One person" },
        { value: "2", title: "Two people" },
      ],
      (value) =>
        change((m) => {
          m.schemaVersion = 2
          m.rigId = "humanoid-v1"
          m.actors = value === "1" ? ["red"] : ["red", "blue"]
          m.contacts = m.contacts.filter(
            (c) =>
              m.actors!.includes(c.source.actor) &&
              (!("actor" in c.target) || m.actors!.includes(c.target.actor)),
          )
        }),
    )
    heading(pane, "Pose")
    select(pane, "Actor", actor, options(movementActors(move)), (value) => {
      actor = value as ActorID
      render()
    })
    select(pane, "Joint", joint, options(["root", ...jointNames]), (value) => {
      joint = value as typeof joint
      render()
    })
    select(
      pane,
      "Handle",
      mode,
      options(
        joint === "root"
          ? ["rotate", "translate"]
          : effectors.includes(joint as Effector)
            ? ["rotate", "target"]
            : ["rotate"],
      ),
      (value) => {
        mode = value as typeof mode
        refreshTarget()
      },
    )
    const pose = frame.actors[actor]
    if (joint === "root")
      axes(pane, "Position (m)", pose.root.position, (value) =>
        change((m) => {
          selectedFrame(m).actors[actor].root.position = value
        }),
      )
    axes(
      pane,
      "Angle (°)",
      toAngles(joint === "root" ? pose.root.rotation : pose.joints[joint]),
      (value) =>
        change((m) => {
          const p = selectedFrame(m).actors[actor]
          if (joint === "root") p.root.rotation = fromAngles(value)
          else p.joints[joint] = fromAngles(value)
        }),
    )
    for (const side of ["left", "right"] as const)
      select(
        pane,
        `${side} hand`,
        pose.grips[side],
        options(["open", "closed"]),
        (value) =>
          change((m) => {
            selectedFrame(m).actors[actor].grips[side] = value as
              | "open"
              | "closed"
          }),
      )
    button(pane, "Bake active contact targets", () =>
      change((m) => {
        selectedFrame(m).actors = sampleMovement(
          m,
          selectedFrame(m).time,
        ).actors
      }),
    )
    heading(pane, "Movement")
    const identifierField = field(pane, "Identifier", move.id, (value) =>
      change((m) => {
        m.id = value
      }),
    )
    identifierField.disabled = Boolean(hostOptions.lockedId)
    field(pane, "Title", move.title, (value) =>
      change((m) => {
        m.title = value
      }),
    )
    field(
      pane,
      "Description",
      move.description,
      (value) =>
        change((m) => {
          m.description = value
        }),
      "textarea",
    )
    select(
      pane,
      "Kind",
      move.kind,
      options(["position", "technique", "exercise"]),
      (value) =>
        change((m) => {
          m.kind = value as MovementDocument["kind"]
          if (value === "exercise") {
            m.schemaVersion = 2
            m.rigId = "humanoid-v1"
            m.actors ??= ["red", "blue"]
          }
        }),
    )
    field(pane, "Tags (comma separated)", move.tags.join(", "), (value) =>
      change((m) => {
        m.tags = value
          .split(",")
          .map((v) => v.trim())
          .filter(Boolean)
      }),
    )
    field(
      pane,
      "Documentation (Markdown)",
      move.documentation?.markdown ?? "",
      (value) =>
        change((m) => {
          const markdown = value.trim()
          if (markdown) m.documentation = { markdown: value }
          else delete m.documentation
        }),
      "textarea",
    )
    field(
      pane,
      "Sources (JSON array)",
      JSON.stringify(move.sources, null, 2),
      (value) => {
        try {
          const sources = JSON.parse(value)
          if (!Array.isArray(sources)) throw new Error()
          change((m) => {
            m.sources = sources
          })
        } catch {
          status("Sources must be a JSON array of {title, url} objects.")
        }
      },
      "textarea",
    )
    renderContacts(pane, move)
    const timeline = find("[data-timeline]")
    timeline.replaceChildren()
    heading(timeline, "Keyframes")
    select(
      timeline,
      "Selected frame",
      frame.id,
      move.keyframes.map((f) => ({
        value: f.id,
        title: `${f.time.toFixed(2)}s · ${f.id}`,
      })),
      (value) => {
        frameID = value
        render()
      },
    )
    const timing = field(
      timeline,
      "Frame time (seconds)",
      frame.time,
      (value) =>
        change((m) => {
          const current = selectedFrame(m),
            time = Number(value)
          if (!Number.isFinite(time) || time <= 0) return
          const wasLast = current.id === m.keyframes.at(-1)!.id
          current.time = time
          m.keyframes.sort((a, b) => a.time - b.time)
          if (wasLast) {
            m.steps.at(-1)!.end = durationOf(m)
            m.contacts.forEach((c) => {
              c.end = Math.min(c.end, durationOf(m))
            })
          }
        }),
      "number",
    )
    timing.disabled = frame.time === 0
    const frameActions = document.createElement("div")
    frameActions.className = "movement-editor-toolbar"
    timeline.append(frameActions)
    button(frameActions, "Add keyframe", () =>
      change((m) => {
        const current = selectedFrame(m),
          i = m.keyframes.indexOf(current),
          next = m.keyframes[i + 1]
        const time = next ? (current.time + next.time) / 2 : current.time + 2
        const copy = structuredClone(current)
        copy.id = identifier("frame")
        copy.time = time
        m.keyframes.push(copy)
        m.keyframes.sort((a, b) => a.time - b.time)
        frameID = copy.id
        if (!next) m.steps.at(-1)!.end = time
      }),
    )
    button(frameActions, "Delete frame", () =>
      change((m) => {
        if (m.keyframes.length <= 2 || selectedFrame(m).time === 0) return
        m.keyframes = m.keyframes.filter((f) => f.id !== frameID)
        frameID = m.keyframes[0].id
        const duration = durationOf(m)
        m.steps = m.steps.filter((s) => s.start < duration)
        m.steps.at(-1)!.end = duration
        m.contacts = m.contacts
          .filter((c) => c.start <= duration)
          .map((c) => ({ ...c, end: Math.min(c.end, duration) }))
      }),
    ).disabled = frame.time === 0 || move.keyframes.length <= 2
    heading(timeline, "Instructional steps")
    select(
      timeline,
      "Selected step",
      step.id,
      move.steps.map((s) => ({
        value: s.id,
        title: `${s.start}–${s.end}s · ${s.title}`,
      })),
      (value) => {
        stepID = value
        frameID =
          move.keyframes.find((f) => f.time >= selectedStep(move).start)?.id ??
          frameID
        render()
      },
    )
    field(timeline, "Step title", step.title, (value) =>
      change((m) => {
        selectedStep(m).title = value
      }),
    )
    field(
      timeline,
      "Instruction",
      step.instruction,
      (value) =>
        change((m) => {
          selectedStep(m).instruction = value
        }),
      "textarea",
    )
    const index = move.steps.indexOf(step)
    if (index > 0)
      field(
        timeline,
        "Step begins (seconds)",
        step.start,
        (value) =>
          change((m) => {
            const i = m.steps.findIndex((s) => s.id === stepID)
            m.steps[i].start = Number(value)
            m.steps[i - 1].end = Number(value)
          }),
        "number",
      )
    const stepActions = document.createElement("div")
    stepActions.className = "movement-editor-toolbar"
    timeline.append(stepActions)
    button(stepActions, "Split into two steps", () =>
      change((m) => {
        const s = selectedStep(m),
          i = m.steps.indexOf(s),
          end = s.end
        s.end = (s.start + s.end) / 2
        const next = {
          id: identifier("step"),
          title: "Next action",
          instruction: "Describe what changes and why.",
          start: s.end,
          end,
        }
        m.steps.splice(i + 1, 0, next)
        stepID = next.id
      }),
    )
    button(stepActions, "Delete step", () =>
      change((m) => {
        if (m.steps.length === 1) return
        const s = selectedStep(m),
          i = m.steps.indexOf(s)
        if (i > 0) m.steps[i - 1].end = s.end
        else m.steps[1].start = 0
        m.steps.splice(i, 1)
        stepID = m.steps[Math.max(0, i - 1)].id
      }),
    ).disabled = move.steps.length === 1
    for (const [label, delta] of [
      ["Move earlier", -1],
      ["Move later", 1],
    ] as const)
      button(stepActions, label, () =>
        change((m) => {
          const i = m.steps.findIndex((s) => s.id === stepID),
            j = i + delta
          if (j < 0 || j >= m.steps.length) return
          const a = m.steps[i],
            b = m.steps[j]
          m.steps[i] = { ...b, start: a.start, end: a.end }
          m.steps[j] = { ...a, start: b.start, end: b.end }
        }),
      ).disabled = index + delta < 0 || index + delta >= move.steps.length
  }
  function renderContacts(pane: HTMLElement, move: MovementDocument) {
    heading(pane, "Contacts & grips")
    if (move.contacts.length)
      select(
        pane,
        "Contact",
        contactID ?? move.contacts[0].id,
        move.contacts.map((c) => ({ value: c.id, title: c.label })),
        (value) => {
          contactID = value
          render()
        },
      )
    button(pane, "Add contact", () =>
      change((m) => {
        const sourceJoint = joint !== "root" ? joint : "leftWrist"
        const contact: Contact = {
          id: identifier("contact"),
          label: "New contact",
          start: 0,
          end: durationOf(m),
          source: { actor, joint: sourceJoint, offset: [0, 0, 0] },
          target: {
            point: anchorPosition(selectedFrame(m).actors[actor], {
              joint: sourceJoint,
              offset: [0, 0, 0],
            }),
          },
          solve: effectors.includes(sourceJoint as Effector),
        }
        m.contacts.push(contact)
        contactID = contact.id
      }),
    )
    const contact =
      move.contacts.find((c) => c.id === contactID) ?? move.contacts[0]
    if (!contact) return
    contactID = contact.id
    const edit = (fn: (c: Contact) => void) =>
      change((m) => fn(m.contacts.find((c) => c.id === contactID)!))
    field(pane, "Contact label", contact.label, (value) =>
      edit((c) => {
        c.label = value
      }),
    )
    field(
      pane,
      "Active from (s)",
      contact.start,
      (value) =>
        edit((c) => {
          c.start = Number(value)
        }),
      "number",
    )
    field(
      pane,
      "Active until (s)",
      contact.end,
      (value) =>
        edit((c) => {
          c.end = Number(value)
        }),
      "number",
    )
    select(
      pane,
      "Source actor",
      contact.source.actor,
      options(movementActors(move)),
      (value) =>
        edit((c) => {
          c.source.actor = value as ActorID
        }),
    )
    select(
      pane,
      "Source joint",
      contact.source.joint,
      options(jointNames),
      (value) =>
        edit((c) => {
          c.source.joint = value as JointName
          if (!effectors.includes(value as Effector)) c.solve = false
        }),
    )
    axes(pane, "Source offset", contact.source.offset, (value) =>
      edit((c) => {
        c.source.offset = value
      }),
    )
    const targetActor = "point" in contact.target ? "mat" : contact.target.actor
    select(pane, "Target", targetActor, options(["mat", ...actors]), (value) =>
      edit((c) => {
        c.target =
          value === "mat"
            ? { point: [0, 0, 0] }
            : { actor: value as ActorID, joint: "chest", offset: [0, 0, 0.12] }
      }),
    )
    if ("point" in contact.target)
      axes(pane, "World target", contact.target.point, (value) =>
        edit((c) => {
          c.target = { point: value }
        }),
      )
    else {
      const target = contact.target
      select(
        pane,
        "Target anchor",
        target.joint,
        options([...jointNames, ...Object.keys(rig.anchors)]),
        (value) =>
          edit((c) => {
            if ("point" in c.target) return
            const preset = rig.anchors[value as keyof typeof rig.anchors]
            c.target.joint = preset
              ? (preset.joint as JointName)
              : (value as JointName)
            c.target.offset = preset ? ([...preset.offset] as Vec3) : [0, 0, 0]
          }),
      )
      axes(pane, "Target offset", target.offset, (value) =>
        edit((c) => {
          if (!("point" in c.target)) c.target.offset = value
        }),
      )
    }
    select(
      pane,
      "Contact behavior",
      String(contact.solve),
      [
        { value: "true", title: "Solve hand/foot position" },
        { value: "false", title: "Instructional marker" },
      ],
      (value) =>
        edit((c) => {
          c.solve = value === "true"
        }),
    )
    button(pane, "Remove contact", () =>
      change((m) => {
        m.contacts = m.contacts.filter((c) => c.id !== contactID)
        contactID = m.contacts[0]?.id
      }),
    )
  }
  find('[data-action="undo"]').addEventListener(
    "click",
    () => {
      history.undo()
      saveDraft()
      render()
    },
    { signal },
  )
  find('[data-action="redo"]').addEventListener(
    "click",
    () => {
      history.redo()
      saveDraft()
      render()
    },
    { signal },
  )
  if (fileActions) {
    find('[data-action="import"]').addEventListener(
      "click",
      () => find<HTMLInputElement>("[data-import]").click(),
      { signal },
    )
    find<HTMLInputElement>("[data-import]").addEventListener(
      "change",
      async (event) => {
        const input = event.target as HTMLInputElement,
          file = input.files?.[0]
        if (!file) return
        try {
          if (file.size > 5_000_000) throw new Error("JSON file exceeds 5 MB.")
          const imported = parseMovement(JSON.parse(await file.text()))
          if (hostOptions.lockedId) imported.id = hostOptions.lockedId
          history.commit(imported)
          frameID = imported.keyframes[0].id
          stepID = imported.steps[0].id
          saveDraft()
          render()
        } catch (error) {
          status(
            `Import failed: ${error instanceof Error ? error.message : String(error)}`,
          )
        } finally {
          input.value = ""
        }
      },
      { signal },
    )
    find('[data-action="export"]').addEventListener(
      "click",
      () => {
        try {
          const move = parseMovement(history.current),
            url = URL.createObjectURL(
              new Blob(
                [
                  JSON.stringify(JSON.parse(serializeMovement(move)), null, 2) +
                    "\n",
                ],
                {
                  type: "application/json",
                },
              ),
            )
          const link = document.createElement("a")
          link.href = url
          link.download = `${move.id}.movement`
          link.click()
          setTimeout(() => URL.revokeObjectURL(url), 1000)
          status("Exported movement file.")
        } catch (error) {
          status(String(error))
        }
      },
      { signal },
    )
  }
  find('[data-action="preview"]').addEventListener(
    "click",
    () => {
      const host = find("[data-preview]")
      preview?.dispose()
      preview = undefined
      if (!host.hidden) {
        host.hidden = true
        return
      }
      host.hidden = false
      preview = createPlayer(host)
      preview.load(history.current)
      host.scrollIntoView({ behavior: "smooth", block: "nearest" })
    },
    { signal },
  )
  container
    .querySelectorAll<HTMLButtonElement>("[data-view]")
    .forEach((button) =>
      button.addEventListener(
        "click",
        () => viewer.setView(button.dataset.view as "front"),
        { signal },
      ),
    )
  render()
  find("[data-draft-state]").textContent = restored
    ? "Restored your browser draft"
    : (hostOptions.draftMessage ??
      (draftStore
        ? "Start from this example; export to publish"
        : "Changes save to this file"))
  return {
    get document() {
      return history.current
    },
    dispose() {
      abort.abort()
      preview?.dispose()
      viewer.dispose()
      container.replaceChildren()
    },
  }
}
