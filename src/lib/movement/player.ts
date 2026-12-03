import { createViewer } from "./viewer.ts"
import type { MovementViewer, CameraView } from "./viewer.ts"
import type { MovementDocument } from "./types.ts"
import { durationOf } from "./motion.ts"

/** DOM player used unchanged by the static site and the offline native embed. */
export function createPlayer(container: HTMLElement) {
  container.classList.add("movement-player")
  container.innerHTML = `<div class="movement-stage"></div>
    <div class="movement-camera" aria-label="Camera controls">
      <button data-view="perspective" title="Perspective camera">3D</button><button data-view="front">Front</button>
      <button data-view="side">Side</button><button data-view="top">Top</button>
      <label><input type="checkbox" data-transparent> See through</label>
    </div>
    <div class="movement-transport"><button data-play aria-label="Play animation">Play</button>
      <button data-previous aria-label="Previous step">←</button>
      <input data-timeline type="range" min="0" max="1" step="0.01" value="0" aria-label="Animation timeline">
      <button data-next aria-label="Next step">→</button><output data-clock>0.0s</output>
      <select data-speed aria-label="Playback speed"><option value="0.25">¼×</option><option value="0.5">½×</option><option value="1" selected>1×</option><option value="1.5">1½×</option></select>
      <label><input type="checkbox" data-loop checked> Loop</label>
    </div><div class="movement-step-tabs" aria-label="Instructional steps"></div>
    <div class="movement-instruction"><span class="movement-eyebrow" data-step-number></span><h3 data-step-title></h3><p data-instruction></p><div data-contacts class="movement-contact-labels"></div></div>`
  const find = <T extends HTMLElement>(s: string) =>
    container.querySelector<T>(s)!
  const play = find<HTMLButtonElement>("[data-play]"),
    timeline = find<HTMLInputElement>("[data-timeline]")
  let move: MovementDocument | undefined
  let viewer: MovementViewer
  const controller = new AbortController()
  const signal = controller.signal
  try {
    viewer = createViewer(find(".movement-stage"), {
      onPlayingChange: (playing) => {
        play.textContent = playing ? "Pause" : "Play"
        play.setAttribute(
          "aria-label",
          playing ? "Pause animation" : "Play animation",
        )
      },
      onFrame: (sample) => {
        timeline.value = String(sample.time)
        find("[data-clock]").textContent = `${sample.time.toFixed(1)}s`
        find("[data-step-number]").textContent =
          `STEP ${(move?.steps.findIndex((s) => s.id === sample.step.id) ?? 0) + 1}`
        find("[data-step-title]").textContent = sample.step.title
        find("[data-instruction]").textContent = sample.step.instruction
        find("[data-contacts]").textContent = sample.contacts
          .map((c) => c.label)
          .join(" · ")
        container
          .querySelectorAll<HTMLButtonElement>("[data-step]")
          .forEach((button) => {
            const active = button.dataset.step === sample.step.id
            button.setAttribute("aria-pressed", String(active))
            button.classList.toggle("active", active)
          })
      },
    })
  } catch (error) {
    find(".movement-stage").textContent =
      `The 3D viewer could not start. ${error instanceof Error ? error.message : "WebGL is unavailable."}`
    throw error
  }
  play.addEventListener(
    "click",
    () => (viewer.playing ? viewer.pause() : viewer.play()),
    { signal },
  )
  timeline.addEventListener(
    "input",
    () => {
      viewer.pause()
      viewer.seek(Number(timeline.value))
    },
    { signal },
  )
  find<HTMLSelectElement>("[data-speed]").addEventListener(
    "change",
    (event) =>
      viewer.setSpeed(Number((event.target as HTMLSelectElement).value)),
    { signal },
  )
  find<HTMLInputElement>("[data-loop]").addEventListener(
    "change",
    (event) => viewer.setLoop((event.target as HTMLInputElement).checked),
    { signal },
  )
  find<HTMLInputElement>("[data-transparent]").addEventListener(
    "change",
    (event) =>
      viewer.setTransparency(
        (event.target as HTMLInputElement).checked ? 0.36 : 1,
      ),
    { signal },
  )
  container
    .querySelectorAll<HTMLButtonElement>("[data-view]")
    .forEach((button) =>
      button.addEventListener(
        "click",
        () => viewer.setView(button.dataset.view as CameraView),
        { signal },
      ),
    )
  function changeStep(delta: number) {
    if (!move || !viewer.sample) return
    const current = move.steps.findIndex((s) => s.id === viewer.sample!.step.id)
    viewer.pause()
    viewer.seek(
      move.steps[Math.max(0, Math.min(move.steps.length - 1, current + delta))]
        .start,
    )
  }
  find("[data-previous]").addEventListener("click", () => changeStep(-1), {
    signal,
  })
  find("[data-next]").addEventListener("click", () => changeStep(1), {
    signal,
  })
  return {
    viewer,
    load(document: unknown) {
      // load() invokes the first onFrame synchronously; refresh once metadata exists.
      move = viewer.load(document)
      timeline.max = String(durationOf(move))
      const tabs = find(".movement-step-tabs")
      tabs.replaceChildren()
      move.steps.forEach((step, index) => {
        const button = globalThis.document.createElement("button")
        button.dataset.step = step.id
        button.textContent = `${index + 1}. ${step.title}`
        button.addEventListener(
          "click",
          () => {
            viewer.pause()
            viewer.seek(step.start)
          },
          { signal },
        )
        tabs.append(button)
      })
      viewer.seek(0)
      return move
    },
    dispose() {
      controller.abort()
      viewer.dispose()
      container.replaceChildren()
    },
  }
}
