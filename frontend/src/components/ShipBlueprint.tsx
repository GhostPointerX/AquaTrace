import { useEffect, useMemo, useState } from 'react'

type P3 = [number, number, number]

// Crude tanker model in ship coordinates: x = length (stern -5 → bow +5), y = beam, z = height.
function buildModel() {
  const deckZ = 1.2
  const sections: { x: number; deck: number; keel: number }[] = [
    { x: -5, deck: 0.7, keel: 0.45 },
    { x: -4.3, deck: 0.8, keel: 0.6 },
    { x: -2.6, deck: 0.8, keel: 0.62 },
    { x: -1.2, deck: 0.8, keel: 0.62 },
    { x: 0.2, deck: 0.8, keel: 0.62 },
    { x: 1.6, deck: 0.8, keel: 0.62 },
    { x: 3.0, deck: 0.8, keel: 0.6 },
    { x: 4.1, deck: 0.62, keel: 0.35 },
    { x: 5, deck: 0.05, keel: 0.02 },
  ]
  const edges: [P3, P3][] = []
  const rings: P3[][] = []
  sections.forEach((s, i) => {
    const keelZ = s.x > 4.5 ? 0.25 : 0
    const ring: P3[] = [
      [s.x, -s.deck, deckZ],
      [s.x, s.deck, deckZ],
      [s.x, s.keel, keelZ],
      [s.x, -s.keel, keelZ],
    ]
    rings.push(ring)
    for (let k = 0; k < 4; k++) edges.push([ring[k], ring[(k + 1) % 4]])
    if (i > 0) {
      const prev = rings[i - 1]
      for (let k = 0; k < 4; k++) edges.push([prev[k], ring[k]])
    }
  })

  // Cargo tanks: deck hatches between bulkheads 2..6
  const tanks: P3[][] = []
  for (let i = 2; i < 6; i++) {
    const a = sections[i].x + 0.15
    const b = sections[i + 1].x - 0.15
    for (const side of [-1, 1]) {
      const y0 = side * 0.08
      const y1 = side * 0.66
      tanks.push([
        [a, y0, deckZ + 0.02],
        [b, y0, deckZ + 0.02],
        [b, y1, deckZ + 0.02],
        [a, y1, deckZ + 0.02],
      ])
    }
  }

  // Superstructure + funnel
  const box = (x0: number, x1: number, w: number, z0: number, z1: number) => {
    const v: P3[] = [
      [x0, -w, z0],
      [x1, -w, z0],
      [x1, w, z0],
      [x0, w, z0],
      [x0, -w, z1],
      [x1, -w, z1],
      [x1, w, z1],
      [x0, w, z1],
    ]
    const idx = [
      [0, 1], [1, 2], [2, 3], [3, 0],
      [4, 5], [5, 6], [6, 7], [7, 4],
      [0, 4], [1, 5], [2, 6], [3, 7],
    ]
    idx.forEach(([p, q]) => edges.push([v[p], v[q]]))
  }
  box(-4.7, -3.5, 0.72, deckZ, 2.3)
  box(-4.6, -3.6, 0.6, 2.3, 2.7)
  box(-4.55, -4.15, 0.22, 2.7, 3.3)

  // Centreline pipe rack
  edges.push([[-3.4, 0, deckZ + 0.12], [4.0, 0, deckZ + 0.12]])

  return { edges, rings, tanks }
}

export function ShipBlueprint() {
  const model = useMemo(buildModel, [])
  const [theta, setTheta] = useState(0.6)

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let raf = 0
    let last = performance.now()
    const tick = (t: number) => {
      setTheta((th) => th + (t - last) * 0.00035)
      last = t
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])

  const W = 300
  const H = 130
  const elev = (30 * Math.PI) / 180
  const s = 13
  const cos = Math.cos(theta)
  const sin = Math.sin(theta)
  const proj = ([x, y, z]: P3): [number, number, number] => {
    const xr = x * cos - y * sin
    const yr = x * sin + y * cos
    return [W / 2 + xr * s, H / 2 + 14 + (yr * Math.sin(elev) - z * Math.cos(elev)) * s, yr]
  }
  const pts = (poly: P3[]) => poly.map((p) => proj(p).slice(0, 2).join(',')).join(' ')

  const pin = proj([-4.95, 0.55, 1.2])
  const pinTop = proj([-4.95, 0.55, 2.6])
  const phase = Math.floor((theta * 6) % model.tanks.length)

  return (
    <div className="relative h-[130px] w-full overflow-hidden border-2 border-stark bg-darknavy">
      {/* isometric grid */}
      <svg className="absolute inset-0 h-full w-full opacity-30" aria-hidden>
        <defs>
          <pattern id="iso" width="24" height="14" patternUnits="userSpaceOnUse">
            <path d="M0 7 L12 0 L24 7 L12 14 Z" fill="none" stroke="#00A8E8" strokeWidth="0.5" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#iso)" />
      </svg>
      <svg viewBox={`0 0 ${W} ${H}`} className="relative h-full w-full" role="img" aria-label="Rotating holographic wireframe of MV SEAMARINER">
        <defs>
          <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="1.4" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        {/* crosshairs */}
        <g stroke="#00A8E8" strokeOpacity="0.35" strokeWidth="0.6">
          <line x1={W / 2} y1="6" x2={W / 2} y2={H - 6} strokeDasharray="2 3" />
          <line x1="6" y1={H / 2 + 14} x2={W - 6} y2={H / 2 + 14} strokeDasharray="2 3" />
          <circle cx={W / 2} cy={H / 2 + 14} r="48" fill="none" />
        </g>
        {/* bulkheads */}
        {model.rings.map((r, i) => (
          <polygon key={`r${i}`} points={pts(r)} fill="#00A8E8" fillOpacity="0.06" stroke="none" />
        ))}
        {/* cargo tanks, illuminated in sequence */}
        {model.tanks.map((t, i) => (
          <polygon
            key={`t${i}`}
            points={pts(t)}
            fill="#00A8E8"
            fillOpacity={i === phase ? 0.55 : 0.16}
            stroke="#7DD3FC"
            strokeWidth="0.6"
          />
        ))}
        <g filter="url(#glow)" stroke="#00A8E8" strokeWidth="0.9" strokeLinecap="round">
          {model.edges.map(([a, b], i) => {
            const pa = proj(a)
            const pb = proj(b)
            const back = (pa[2] + pb[2]) / 2 < -0.2
            return <line key={i} x1={pa[0]} y1={pa[1]} x2={pb[0]} y2={pb[1]} strokeOpacity={back ? 0.35 : 1} />
          })}
        </g>
        {/* stern discharge manifold pin */}
        <line x1={pin[0]} y1={pin[1]} x2={pinTop[0]} y2={pinTop[1]} stroke="#EF4444" strokeWidth="1" />
        <circle cx={pin[0]} cy={pin[1]} r="5" fill="none" stroke="#EF4444" className="animate-ping-ring" />
        <circle cx={pinTop[0]} cy={pinTop[1]} r="3.2" fill="#EF4444" stroke="#fff" strokeWidth="0.8" />
      </svg>
      <div className="pointer-events-none absolute inset-x-2 top-1.5 flex justify-between font-mono text-[9px] font-bold uppercase tracking-[0.08em] text-skyblue">
        <span>HOLO · LOA 274M</span>
        <span>YAW {String(Math.round(((theta * 180) / Math.PI) % 360)).padStart(3, '0')}°</span>
      </div>
      <div className="pointer-events-none absolute bottom-1.5 left-2 flex items-center gap-1.5 font-mono text-[9px] font-bold uppercase tracking-[0.08em] text-crimson">
        <span className="h-1.5 w-1.5 rounded-full bg-crimson" /> Stern manifold · discharge point
      </div>
    </div>
  )
}
