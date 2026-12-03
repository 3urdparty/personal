import * as THREE from "three"
import { OrbitControls } from "three/addons/controls/OrbitControls.js"
import { TransformControls } from "three/addons/controls/TransformControls.js"
import { rig } from "./rig.ts"
import { actors, jointNames } from "./types.ts"
import type {
  ActorID,
  Effector,
  JointName,
  MovementDocument,
  Pose,
  Sample,
} from "./types.ts"
import {
  anchorPosition,
  contactTarget,
  durationOf,
  sampleMovement,
  solveLimb,
} from "./motion.ts"
import { parseMovement } from "./validation.ts"

export interface ViewerOptions {
  solveContacts?: boolean
  onFrame?: (sample: Sample) => void
  onPlayingChange?: (playing: boolean) => void
}
export type CameraView = "perspective" | "front" | "side" | "top"
export interface MovementViewer {
  load(document: unknown): MovementDocument
  play(): void
  pause(): void
  seek(time: number): Sample
  setSpeed(speed: number): void
  setLoop(loop: boolean): void
  setView(view: CameraView): void
  setTransparency(value: number): void
  setEditTarget(
    actor: ActorID,
    joint: JointName | "root",
    mode: "rotate" | "translate" | "target",
    commit: (pose: Pose) => void,
  ): void
  clearEditTarget(): void
  dispose(): void
  readonly sample: Sample | undefined
  readonly playing: boolean
  readonly canvas: HTMLCanvasElement
}

function mesh(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  scale?: number[],
) {
  const m = new THREE.Mesh(geometry, material)
  if (scale) m.scale.set(...(scale as [number, number, number]))
  m.castShadow = true
  m.receiveShadow = true
  return m
}
function createMannequin(color: number) {
  const root = new THREE.Group()
  const material = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.67,
    metalness: 0.08,
  })
  const jointMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color(color).multiplyScalar(0.62),
    roughness: 0.8,
  })
  const groups = {} as Record<JointName, THREE.Group>
  const sphere = new THREE.SphereGeometry(1, 20, 14)
  const hands = {} as Record<
    "left" | "right",
    { open: THREE.Group; closed: THREE.Mesh }
  >
  for (const name of jointNames) {
    const def = rig.joints[name]
    const group = new THREE.Group()
    group.name = name
    group.position.fromArray(def.offset)
    ;(def.parent ? groups[def.parent] : root).add(group)
    groups[name] = group
    const ball = mesh(sphere, jointMaterial, [
      def.radius,
      def.radius,
      def.radius,
    ])
    group.add(ball)
    if (
      def.parent &&
      ![
        "spine",
        "chest",
        "neck",
        "head",
        "leftShoulder",
        "rightShoulder",
        "leftHip",
        "rightHip",
      ].includes(name)
    ) {
      const direction = new THREE.Vector3(...def.offset)
      const length = direction.length()
      const radius = def.radius * (name.endsWith("Knee") ? 1.15 : 1.04)
      const bone = mesh(
        new THREE.CapsuleGeometry(
          radius,
          Math.max(0.01, length - 2 * radius),
          5,
          12,
        ),
        material,
      )
      bone.position.copy(direction).multiplyScalar(0.5)
      bone.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        direction.normalize(),
      )
      groups[def.parent].add(bone)
    }
  }
  groups.pelvis.add(mesh(sphere, material, [0.17, 0.13, 0.115]))
  groups.spine.add(mesh(sphere, material, [0.145, 0.19, 0.105]))
  groups.chest.add(mesh(sphere, material, [0.22, 0.17, 0.115]))
  groups.head.add(mesh(sphere, material, [0.092, 0.12, 0.095]))
  // A nose and pale face strip make facing direction readable from all angles.
  const face = mesh(
    sphere,
    new THREE.MeshStandardMaterial({ color: 0xf4eee4 }),
    [0.045, 0.028, 0.025],
  )
  face.position.set(0, 0.012, 0.087)
  groups.head.add(face)
  for (const side of ["left", "right"] as const) {
    const wrist = groups[`${side}Wrist`]
    const palm = mesh(sphere, material, [0.043, 0.065, 0.025])
    palm.position.y = -0.045
    wrist.add(palm)
    const open = new THREE.Group()
    for (let finger = 0; finger < 4; finger++) {
      const f = mesh(new THREE.CapsuleGeometry(0.009, 0.035, 3, 6), material)
      f.position.set((finger - 1.5) * 0.018, -0.105, 0.002)
      open.add(f)
    }
    const thumb = mesh(new THREE.CapsuleGeometry(0.012, 0.022, 3, 6), material)
    thumb.position.set(side === "left" ? -0.045 : 0.045, -0.047, 0.015)
    thumb.rotation.z = side === "left" ? -0.5 : 0.5
    open.add(thumb)
    wrist.add(open)
    const closed = mesh(sphere, material, [0.049, 0.041, 0.039])
    closed.position.set(0, -0.082, 0.015)
    wrist.add(closed)
    hands[side] = { open, closed }
    const foot = mesh(sphere, material, [0.055, 0.045, 0.12])
    foot.position.set(0, -0.02, 0.065)
    groups[`${side}Ankle`].add(foot)
  }
  return { root, groups, hands, materials: [material, jointMaterial] }
}

export function createViewer(
  container: HTMLElement,
  options: ViewerOptions = {},
): MovementViewer {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color("#e8e9e4")
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: "low-power",
  })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.95
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.setClearColor("#e8e9e4")
  renderer.domElement.setAttribute(
    "aria-label",
    "Interactive movement mannequins. Drag to orbit; pinch or scroll to zoom.",
  )
  renderer.domElement.style.touchAction = "none"
  container.append(renderer.domElement)
  const camera = new THREE.PerspectiveCamera(38, 1, 0.01, 50)
  const orbit = new OrbitControls(camera, renderer.domElement)
  orbit.target.set(0, 0.3, 0)
  orbit.enableDamping = false
  orbit.minDistance = 0.9
  orbit.maxDistance = 10
  orbit.maxPolarAngle = Math.PI / 2 - 0.025
  scene.add(new THREE.HemisphereLight(0xffffff, 0x6c7467, 1.8))
  const light = new THREE.DirectionalLight(0xffffff, 2.5)
  light.position.set(2, 5, 3)
  light.castShadow = true
  light.shadow.mapSize.set(1024, 1024)
  Object.assign(light.shadow.camera, {
    left: -3,
    right: 3,
    top: 3,
    bottom: -3,
    near: 0.1,
    far: 12,
  })
  light.shadow.bias = -0.001
  scene.add(light)
  const floor = mesh(
    new THREE.PlaneGeometry(12, 12),
    new THREE.MeshStandardMaterial({ color: 0xe0e3db, roughness: 1 }),
  )
  floor.rotation.x = -Math.PI / 2
  floor.position.y = -0.012
  floor.receiveShadow = true
  floor.castShadow = false
  scene.add(floor)
  const grid = new THREE.GridHelper(6, 12, 0xb2b9ac, 0xcdd3c8)
  grid.position.y = -0.009
  scene.add(grid)
  const figures = {
    red: createMannequin(0xd14a47),
    blue: createMannequin(0x357ac1),
  }
  actors.forEach((actor) => scene.add(figures[actor].root))
  const markers = new THREE.Group()
  scene.add(markers)
  const controls = new TransformControls(camera, renderer.domElement)
  controls.setSize(0.75)
  scene.add(controls.getHelper())
  const handle = new THREE.Object3D()
  scene.add(handle)
  let edit:
    | {
        actor: ActorID
        joint: JointName | "root"
        mode: "rotate" | "translate" | "target"
        commit: (pose: Pose) => void
      }
    | undefined
  let document: MovementDocument | undefined
  let sample: Sample | undefined
  let playing = false,
    disposed = false,
    loop = true,
    speed = 1
  let lastTime = 0,
    request = 0
  const render = () => {
    if (!disposed) renderer.render(scene, camera)
  }
  function applyPose(actor: ActorID, pose: Pose) {
    const figure = figures[actor]
    figure.root.position.fromArray(pose.root.position)
    figure.root.quaternion.fromArray(pose.root.rotation)
    jointNames.forEach((name) =>
      figure.groups[name].quaternion.fromArray(pose.joints[name]),
    )
    for (const side of ["left", "right"] as const) {
      figure.hands[side].open.visible = pose.grips[side] === "open"
      figure.hands[side].closed.visible = pose.grips[side] === "closed"
    }
  }
  function clearMarkers() {
    markers.traverse((object) => {
      if (object instanceof THREE.Mesh || object instanceof THREE.Line) {
        object.geometry.dispose()
        const materials = Array.isArray(object.material)
          ? object.material
          : [object.material]
        materials.forEach((m) => m.dispose())
      }
    })
    markers.clear()
  }
  function drawSample() {
    if (!sample) return
    renderer.domElement.dataset.actorCount = String(sample.activeActors.length)
    actors.forEach((actor) => {
      figures[actor].root.visible = sample!.activeActors.includes(actor)
      applyPose(actor, sample!.actors[actor])
    })
    clearMarkers()
    sample.contacts.forEach((contact) => {
      const a = new THREE.Vector3(
        ...anchorPosition(sample!.actors[contact.source.actor], contact.source),
      )
      const b = new THREE.Vector3(...contactTarget(sample!.actors, contact))
      const material = new THREE.MeshBasicMaterial({
        color: 0xf4b544,
        depthTest: false,
      })
      const marker = mesh(new THREE.SphereGeometry(0.023, 10, 8), material)
      marker.position.copy(b)
      marker.renderOrder = 3
      markers.add(marker)
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([a, b]),
        new THREE.LineBasicMaterial({ color: 0xb48025, depthTest: false }),
      )
      line.renderOrder = 3
      markers.add(line)
    })
    render()
  }
  function positionHandle() {
    if (!edit || !sample) return
    const figure = figures[edit.actor]
    scene.updateMatrixWorld(true)
    if (edit.mode === "target" && edit.joint !== "root") {
      handle.position.fromArray(
        anchorPosition(sample.actors[edit.actor], {
          joint: edit.joint,
          offset: [0, 0, 0],
        }),
      )
      handle.quaternion.identity()
      controls.attach(handle)
      controls.setMode("translate")
      controls.setSpace("world")
    } else if (edit.joint === "root") {
      controls.attach(figure.root)
      controls.setMode(edit.mode === "rotate" ? "rotate" : "translate")
      controls.setSpace("world")
    } else {
      controls.attach(figure.groups[edit.joint])
      controls.setMode("rotate")
      controls.setSpace("local")
    }
    render()
  }
  controls.addEventListener("dragging-changed", (event) => {
    orbit.enabled = !event.value
  })
  controls.addEventListener("objectChange", () => {
    if (!edit || !sample || !controls.dragging) return
    const pose = sample.actors[edit.actor]
    const figure = figures[edit.actor]
    if (edit.mode === "target" && edit.joint !== "root")
      solveLimb(pose, edit.joint as Effector, handle.position.toArray())
    else if (edit.joint === "root") {
      pose.root.position = figure.root.position.toArray()
      pose.root.rotation = figure.root.quaternion.toArray()
    } else
      pose.joints[edit.joint] = figure.groups[edit.joint].quaternion.toArray()
    drawSample()
  })
  controls.addEventListener("mouseUp", () => {
    if (edit && sample) edit.commit(structuredClone(sample.actors[edit.actor]))
  })
  orbit.addEventListener("change", render)
  const resize = () => {
    const w = Math.max(1, container.clientWidth),
      h = Math.max(1, container.clientHeight)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    renderer.setSize(w, h)
    render()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(container)
  const visibility = () => {
    if (globalThis.document.hidden) api.pause()
  }
  globalThis.document.addEventListener("visibilitychange", visibility)
  function tick(now: number) {
    if (!playing || disposed || !document || !sample) return
    const next = sample.time + Math.min(0.1, (now - lastTime) / 1000) * speed
    lastTime = now
    const duration = durationOf(document)
    api.seek(
      next > duration && loop ? next % duration : Math.min(next, duration),
    )
    if (next >= duration && !loop) api.pause()
    else request = requestAnimationFrame(tick)
  }
  const api: MovementViewer = {
    canvas: renderer.domElement,
    get sample() {
      return sample
    },
    get playing() {
      return playing
    },
    load(value) {
      api.pause()
      api.clearEditTarget()
      document = parseMovement(value)
      api.seek(0)
      return document
    },
    play() {
      if (disposed || !document || playing) return
      api.clearEditTarget()
      if (sample && sample.time >= durationOf(document)) api.seek(0)
      playing = true
      lastTime = performance.now()
      options.onPlayingChange?.(true)
      request = requestAnimationFrame(tick)
    },
    pause() {
      playing = false
      cancelAnimationFrame(request)
      options.onPlayingChange?.(false)
    },
    seek(time) {
      if (!document) throw new Error("Load a move before seeking.")
      sample = sampleMovement(document, time, {
        solveContacts: options.solveContacts,
      })
      drawSample()
      positionHandle()
      options.onFrame?.(sample)
      return sample
    },
    setSpeed(value) {
      speed = THREE.MathUtils.clamp(value, 0.1, 3)
    },
    setLoop(value) {
      loop = value
    },
    setView(view) {
      orbit.target.set(0, 0.3, 0)
      const positions: Record<CameraView, THREE.Vector3Tuple> = {
        perspective: [1.5, 1.9, 2.3],
        front: [0, 0.95, 2.6],
        side: [2.6, 0.95, 0],
        top: [0, 3.4, 0.001],
      }
      camera.position.fromArray(positions[view])
      orbit.update()
      render()
    },
    setTransparency(value) {
      actors.forEach((actor) =>
        figures[actor].materials.forEach((material) => {
          material.opacity = THREE.MathUtils.clamp(value, 0.15, 1)
          material.transparent = value < 1
          material.depthWrite = value >= 1
          material.needsUpdate = true
        }),
      )
      render()
    },
    setEditTarget(actor, joint, mode, commit) {
      api.pause()
      edit = { actor, joint, mode, commit }
      controls.enabled = true
      positionHandle()
    },
    clearEditTarget() {
      edit = undefined
      controls.detach()
      render()
    },
    dispose() {
      if (disposed) return
      api.pause()
      disposed = true
      observer.disconnect()
      globalThis.document.removeEventListener("visibilitychange", visibility)
      orbit.dispose()
      controls.dispose()
      clearMarkers()
      const geometries = new Set<THREE.BufferGeometry>(),
        materials = new Set<THREE.Material>()
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Line) {
          geometries.add(object.geometry)
          ;(Array.isArray(object.material)
            ? object.material
            : [object.material]
          ).forEach((m) => materials.add(m))
        }
      })
      geometries.forEach((g) => g.dispose())
      materials.forEach((m) => m.dispose())
      renderer.dispose()
      renderer.forceContextLoss()
      renderer.domElement.remove()
    },
  }
  api.setView("perspective")
  resize()
  return api
}
