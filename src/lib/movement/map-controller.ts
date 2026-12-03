import type { GameLayout } from "./game-layout"
export interface MapViewport {
  x: number
  y: number
  scale: number
}
export const boundZoom = (scale: number) => Math.max(0.04, Math.min(2.5, scale))
export function zoomAround(
  state: MapViewport,
  scale: number,
  point: { x: number; y: number },
): MapViewport {
  scale = boundZoom(scale)
  const ratio = scale / state.scale
  return {
    x: point.x - (point.x - state.x) * ratio,
    y: point.y - (point.y - state.y) * ratio,
    scale,
  }
}

export function initGameMap(host: HTMLElement) {
  if (host.dataset.initialized) return
  host.dataset.initialized = "true"
  const layout = JSON.parse(host.dataset.layout!) as GameLayout & {
    entryId: string
    signature: string
  }
  const viewport = host.querySelector<HTMLElement>("[data-map-viewport]")!
  const stage = host.querySelector<HTMLElement>("[data-map-stage]")!
  const zoom = host.querySelector<HTMLOutputElement>("[data-map-zoom]")!
  const status = host.querySelector<HTMLElement>("[data-map-status]")!
  const search = host.querySelector<HTMLInputElement>("[data-map-search]")!
  const results = host.querySelector<HTMLElement>("[data-map-results]")!
  const fullscreen = host.querySelector<HTMLButtonElement>(
    "[data-map-fullscreen]",
  )!
  const items = Array.from(
    stage.querySelectorAll<HTMLAnchorElement>("[data-map-item]"),
  )
  const byId = new Map(items.map((item) => [item.dataset.mapItem!, item]))
  const storageKey = "bjj.game-map.viewport.v1"
  let state: MapViewport = { x: 0, y: 0, scale: 1 }
  let focused = ""
  let saveTimer: ReturnType<typeof setTimeout>
  const save = () => {
    try {
      sessionStorage.setItem(
        storageKey,
        JSON.stringify({ ...state, focused, signature: layout.signature }),
      )
    } catch {}
  }
  const paint = () => {
    stage.style.transform = `translate(${state.x}px,${state.y}px) scale(${state.scale})`
    zoom.textContent = `${Math.round(state.scale * 100)}%`
    viewport.dataset.x = String(state.x)
    viewport.dataset.y = String(state.y)
    viewport.dataset.scale = String(state.scale)
    clearTimeout(saveTimer)
    saveTimer = setTimeout(save, 120)
  }
  const highlight = (id: string) => {
    focused = id
    const item = byId.get(id)
    for (const other of items)
      other.classList.toggle("is-selected", other === item)
    for (const arrow of stage.querySelectorAll<SVGPathElement>(
      "[data-map-arrow]",
    )) {
      const edge = byId.get(arrow.dataset.mapArrow!)
      arrow.classList.toggle(
        "is-highlighted",
        edge === item || edge?.dataset.from === id || edge?.dataset.to === id,
      )
    }
  }
  const center = (id: string, home = false) => {
    const item = byId.get(id)
    if (!item) return
    const rect = viewport.getBoundingClientRect()
    const scale = home ? 1 : Math.max(0.85, Math.min(1.25, state.scale))
    state = {
      x:
        rect.width * (home && rect.width > 600 ? 0.23 : 0.5) -
        Number(item.dataset.x) * scale,
      y: rect.height * 0.45 - Number(item.dataset.y) * scale,
      scale,
    }
    highlight(id)
    paint()
  }
  const home = () => center(layout.entryId, true)
  const fit = () => {
    const rect = viewport.getBoundingClientRect()
    const scale = Math.min(
      1,
      Math.max(
        0.04,
        Math.min(
          (rect.width - 48) / layout.width,
          (rect.height - 110) / layout.height,
        ),
      ),
    )
    state = {
      x: (rect.width - layout.width * scale) / 2,
      y: (rect.height - layout.height * scale) / 2 - 20,
      scale,
    }
    paint()
  }
  const adjustZoom = (factor: number, point?: { x: number; y: number }) => {
    const rect = viewport.getBoundingClientRect()
    state = zoomAround(
      state,
      state.scale * factor,
      point ?? { x: rect.width / 2, y: rect.height / 2 },
    )
    paint()
  }
  let restored = false
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? "null")
    if (
      saved?.signature === layout.signature &&
      [saved.x, saved.y, saved.scale].every(Number.isFinite) &&
      saved.scale >= 0.04 &&
      saved.scale <= 2.5
    ) {
      state = { x: saved.x, y: saved.y, scale: saved.scale }
      highlight(saved.focused ?? "")
      restored = true
    }
  } catch {}
  if (restored) paint()
  else home()
  host.querySelector("[data-map-home]")!.addEventListener("click", home)
  host.querySelector("[data-map-fit]")!.addEventListener("click", fit)
  host
    .querySelector("[data-map-zoom-in]")!
    .addEventListener("click", () => adjustZoom(1.25))
  host
    .querySelector("[data-map-zoom-out]")!
    .addEventListener("click", () => adjustZoom(0.8))

  viewport.addEventListener(
    "wheel",
    (event) => {
      if ((event.target as Element).closest("button")) return
      event.preventDefault()
      const rect = viewport.getBoundingClientRect()
      const multiplier =
        event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rect.height : 1
      if (event.ctrlKey || event.metaKey)
        adjustZoom(Math.exp(-event.deltaY * multiplier * 0.01), {
          x: event.clientX - rect.left,
          y: event.clientY - rect.top,
        })
      else {
        state.x -= event.deltaX * multiplier
        state.y -= event.deltaY * multiplier
        paint()
      }
    },
    { passive: false },
  )
  const pointers = new Map<number, { x: number; y: number }>()
  let drag: { point: { x: number; y: number }; state: MapViewport } | undefined
  let pinch:
    | {
        midpoint: { x: number; y: number }
        distance: number
        state: MapViewport
      }
    | undefined
  let moved = false,
    suppressClick = false
  const local = (event: PointerEvent) => {
    const r = viewport.getBoundingClientRect()
    return { x: event.clientX - r.left, y: event.clientY - r.top }
  }
  const pinchValues = () => {
    const [a, b] = [...pointers.values()]
    return {
      midpoint: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
    }
  }
  viewport.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || (event.target as Element).closest("button,input"))
      return
    pointers.set(event.pointerId, local(event))
    moved = false
    if (pointers.size === 1) drag = { point: local(event), state: { ...state } }
    if (pointers.size === 2) {
      pinch = { ...pinchValues(), state: { ...state } }
      moved = true
    }
  })
  viewport.addEventListener("pointermove", (event) => {
    if (!pointers.has(event.pointerId)) return
    pointers.set(event.pointerId, local(event))
    if (pointers.size >= 2 && pinch) {
      const now = pinchValues()
      state = zoomAround(
        pinch.state,
        (pinch.state.scale * now.distance) / pinch.distance,
        pinch.midpoint,
      )
      state.x += now.midpoint.x - pinch.midpoint.x
      state.y += now.midpoint.y - pinch.midpoint.y
      moved = true
    } else if (drag) {
      const point = local(event),
        dx = point.x - drag.point.x,
        dy = point.y - drag.point.y
      if (Math.hypot(dx, dy) > 4) moved = true
      if (!moved) return
      state = { ...drag.state, x: drag.state.x + dx, y: drag.state.y + dy }
    }
    if (moved) {
      viewport.setPointerCapture(event.pointerId)
      viewport.classList.add("is-dragging")
      paint()
    }
  })
  const release = (event: PointerEvent) => {
    if (!pointers.has(event.pointerId)) return
    pointers.delete(event.pointerId)
    if (moved) suppressClick = true
    if (viewport.hasPointerCapture(event.pointerId))
      viewport.releasePointerCapture(event.pointerId)
    pinch = undefined
    drag =
      pointers.size === 1
        ? { point: [...pointers.values()][0], state: { ...state } }
        : undefined
    if (!pointers.size) {
      viewport.classList.remove("is-dragging")
      save()
      setTimeout(() => {
        suppressClick = false
      }, 0)
    }
  }
  viewport.addEventListener("pointerup", release)
  viewport.addEventListener("pointercancel", release)
  viewport.addEventListener(
    "click",
    (event) => {
      if (suppressClick) {
        event.preventDefault()
        event.stopPropagation()
        return
      }
      const item = (event.target as Element).closest<HTMLElement>(
        "[data-map-item]",
      )
      if (item) {
        highlight(item.dataset.mapItem!)
        save()
      }
    },
    true,
  )
  viewport.addEventListener("keydown", (event) => {
    if (
      (event.target as Element).closest("input,button") ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey
    )
      return
    const amount = event.shiftKey ? 180 : 70
    if (event.key === "ArrowLeft") state.x += amount
    else if (event.key === "ArrowRight") state.x -= amount
    else if (event.key === "ArrowUp") state.y += amount
    else if (event.key === "ArrowDown") state.y -= amount
    else if (event.key === "+" || event.key === "=") adjustZoom(1.25)
    else if (event.key === "-") adjustZoom(0.8)
    else if (event.key === "Home") home()
    else return
    event.preventDefault()
    paint()
  })
  // Tabbing to a card brings it into the viewport without scrolling the page.
  let keyboard = false
  host.addEventListener("keydown", (e) => {
    if (e.key === "Tab") keyboard = true
  })
  host.addEventListener("pointerdown", () => {
    keyboard = false
  })
  stage.addEventListener("focusin", (event) => {
    const item = (event.target as Element).closest<HTMLElement>(
      "[data-map-item]",
    )
    if (keyboard && item) center(item.dataset.mapItem!)
  })
  const clearResults = () => {
    results.hidden = true
    results.replaceChildren()
  }
  search.addEventListener("input", () => {
    clearResults()
    const query = search.value.trim().toLocaleLowerCase()
    if (!query) {
      status.textContent = ""
      return
    }
    const matches = items
      .filter((item) => item.dataset.title!.toLocaleLowerCase().includes(query))
      .slice(0, 12)
    results.hidden = false
    for (const item of matches) {
      const li = document.createElement("li"),
        button = document.createElement("button")
      button.type = "button"
      button.textContent = `${item.dataset.kind}: ${item.dataset.title}`
      button.addEventListener("click", () => {
        center(item.dataset.mapItem!)
        clearResults()
        search.value = ""
        viewport.focus({ preventScroll: true })
        status.textContent = `Showing ${item.dataset.title}. Open the card to read its note.`
      })
      li.append(button)
      results.append(li)
    }
    if (!matches.length) {
      const li = document.createElement("li")
      li.textContent = "No matching positions or moves"
      results.append(li)
    }
    status.textContent = `${matches.length} matching cards`
  })
  search.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      clearResults()
      search.value = ""
    }
    if (event.key === "Enter") {
      event.preventDefault()
      results.querySelector<HTMLButtonElement>("button")?.click()
    }
    if (event.key === "ArrowDown") {
      event.preventDefault()
      results.querySelector<HTMLButtonElement>("button")?.focus()
    }
  })
  document.addEventListener("pointerdown", (event) => {
    if (!host.querySelector(".bjj-map-search")!.contains(event.target as Node))
      clearResults()
  })
  let oldOverflow = ""
  const syncFullscreen = () => {
    const expanded =
      document.fullscreenElement === host ||
      host.classList.contains("is-expanded")
    fullscreen.textContent = expanded ? "Exit fullscreen" : "Fullscreen"
    fullscreen.setAttribute("aria-pressed", String(expanded))
  }
  const fallbackFullscreen = () => {
    if (host.classList.contains("is-expanded")) {
      host.classList.remove("is-expanded")
      document.documentElement.style.overflow = oldOverflow
    } else {
      oldOverflow = document.documentElement.style.overflow
      host.classList.add("is-expanded")
      document.documentElement.style.overflow = "hidden"
    }
    syncFullscreen()
  }
  fullscreen.addEventListener("click", async () => {
    if (host.classList.contains("is-expanded")) fallbackFullscreen()
    else if (document.fullscreenElement) await document.exitFullscreen()
    else {
      try {
        if (!host.requestFullscreen) throw new Error("Use expanded view")
        await host.requestFullscreen()
      } catch {
        fallbackFullscreen()
      }
    }
  })
  document.addEventListener("fullscreenchange", syncFullscreen)
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && host.classList.contains("is-expanded"))
      fallbackFullscreen()
  })
  let size = { width: viewport.clientWidth, height: viewport.clientHeight }
  new ResizeObserver(() => {
    const next = { width: viewport.clientWidth, height: viewport.clientHeight }
    state.x += (next.width - size.width) / 2
    state.y += (next.height - size.height) / 2
    size = next
    paint()
  }).observe(viewport)
  window.addEventListener("pagehide", save)
  status.textContent = "Start at Standing, or find a position or move."
}
