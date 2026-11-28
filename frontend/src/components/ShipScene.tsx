import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { buildOcean, buildTanker, skyTexture } from './tankerModel'
import { LiveDot } from './ui'

export function ShipScene() {
  const mount = useRef<HTMLDivElement>(null)
  const [hud, setHud] = useState({ hdg: 42, sog: 12.4 })

  useEffect(() => {
    const el = mount.current
    if (!el) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.05
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFShadowMap
    el.appendChild(renderer.domElement)
    renderer.domElement.style.display = 'block'

    const scene = new THREE.Scene()
    const horizon = new THREE.Color('#8fb3c4')
    const skyTop = new THREE.Color('#2f6487')
    scene.background = skyTexture('#163d5c', '#8fb3c4', '#e8d3b0')
    const pmrem = new THREE.PMREMGenerator(renderer)
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    scene.environment = env
    scene.environmentIntensity = 0.55

    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 200)
    camera.position.set(10, 4.2, 10)

    const sunDir = new THREE.Vector3(-6, 4, -5).normalize()
    scene.add(new THREE.HemisphereLight('#cfe3ee', '#0b2233', 0.9))
    const sun = new THREE.DirectionalLight('#ffe7c4', 3.2)
    sun.position.copy(sunDir).multiplyScalar(20)
    sun.castShadow = true
    sun.shadow.mapSize.set(1024, 1024)
    sun.shadow.camera.left = -7
    sun.shadow.camera.right = 7
    sun.shadow.camera.top = 7
    sun.shadow.camera.bottom = -7
    sun.shadow.bias = -0.0005
    sun.shadow.normalBias = 0.02
    scene.add(sun)
    const fill = new THREE.DirectionalLight('#9fc8e0', 0.8)
    fill.position.set(8, 3, 6)
    scene.add(fill)

    const ocean = buildOcean(sunDir, horizon, skyTop)
    scene.add(ocean)
    const oceanMat = ocean.material as THREE.ShaderMaterial

    const { ship, radars, pin } = buildTanker()
    const shipBaseY = -0.34
    ship.position.y = shipBaseY
    scene.add(ship)

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.enablePan = false
    controls.enableZoom = false
    controls.autoRotate = !reduced
    controls.autoRotateSpeed = 0.45
    controls.minPolarAngle = 0.9
    controls.maxPolarAngle = 1.45
    controls.target.set(-0.6, 0.55, 0)

    const resize = () => {
      const { clientWidth: w, clientHeight: h } = el
      renderer.setSize(w, h)
      camera.aspect = w / h
      const len = w / h < 1.1 ? 19 : 14.5
      camera.position.sub(controls.target).setLength(len).add(controls.target)
      camera.updateProjectionMatrix()
    }
    const ro = new ResizeObserver(resize)
    ro.observe(el)
    resize()

    let visible = true
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting))
    io.observe(el)

    const start = performance.now()
    let raf = 0
    let hudTick = 0

    const frame = () => {
      raf = requestAnimationFrame(frame)
      if (!visible) return
      const t = reduced ? 2 : (performance.now() - start) / 1000

      oceanMat.uniforms.uTime.value = t
      ship.position.y = shipBaseY + Math.sin(t * 0.9) * 0.025
      ship.rotation.x = Math.sin(t * 0.7) * 0.012
      ship.rotation.z = Math.sin(t * 0.55 + 1) * 0.006
      radars[0].rotation.y = t * 2.4
      radars[1].rotation.y = -t * 1.8
      pin.scale.setScalar(1 + Math.sin(t * 5) * 0.3)

      controls.update()
      renderer.render(scene, camera)

      if (++hudTick % 30 === 0) {
        const az = THREE.MathUtils.radToDeg(controls.getAzimuthalAngle())
        setHud({ hdg: Math.round((az + 360) % 360), sog: +(12.4 + Math.sin(t * 0.6) * 0.3).toFixed(1) })
      }
    }
    frame()

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      io.disconnect()
      controls.dispose()
      scene.traverse((o) => {
        const m = o as THREE.Mesh
        m.geometry?.dispose()
        const mat = m.material as THREE.Material | THREE.Material[] | undefined
        const list = Array.isArray(mat) ? mat : mat ? [mat] : []
        list.forEach((x) => {
          ;(x as THREE.MeshStandardMaterial).map?.dispose()
          x.dispose()
        })
      })
      ;(scene.background as THREE.Texture).dispose()
      env.dispose()
      pmrem.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [])

  return (
    <div className="flex h-full flex-col border-2 border-stark bg-darknavy shadow-brut-lg">
      <div className="flex items-center justify-between gap-2 border-b-2 border-stark bg-stark px-3 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-cream">
        <span className="flex items-center gap-2">
          <LiveDot /> Vessel Twin · MV SEAMARINER
        </span>
        <span className="text-skyblue">3D</span>
      </div>
      <div className="relative min-h-[300px] flex-1 cursor-grab active:cursor-grabbing">
        <div ref={mount} className="absolute inset-0" aria-label="Interactive 3D model of crude oil tanker MV SEAMARINER. Drag to orbit." role="img" />
        <div className="pointer-events-none absolute left-3 top-3 border border-crimson bg-abyss/80 px-2 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.06em] text-crimson">
          ● Stern manifold discharge
        </div>
        <div className="pointer-events-none absolute right-3 top-3 border border-skyblue/40 bg-abyss/80 px-2 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.06em] text-cream/80">
          Drag to orbit
        </div>
      </div>
      <div className="grid grid-cols-3 border-t-2 border-stark bg-cream font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-stark">
        {[
          ['View', `${String(hud.hdg).padStart(3, '0')}°`],
          ['SOG', `${hud.sog.toFixed(1)} kts`],
          ['Slick', '14.5 km²'],
        ].map(([k, v], i) => (
          <div key={k} className={`px-3 py-2 ${i > 0 ? 'border-l-2 border-stark' : ''}`}>
            <div className="text-[9px] text-[#6B7280]">{k}</div>
            <div className="tabular-nums">{v}</div>
          </div>
        ))}
      </div>
    </div>
  )
}
