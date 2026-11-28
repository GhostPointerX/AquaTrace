import { useRef, useState, type CSSProperties, type MouseEvent } from 'react'
import { Expand, Minimize2, SatelliteDish } from 'lucide-react'
import { LiveDot } from './ui'

const W = 1000
const H = 700

const SLICK =
  'M430,330 C452,288 520,278 572,298 C632,318 684,328 694,368 C704,410 642,432 592,422 C542,416 522,452 472,442 C420,432 402,372 430,330Z'

const VESSEL = { x: 330, y: 250 }
const OTHERS = [
  { x: 720, y: 210, id: '355987000' },
  { x: 770, y: 590, id: '538001122' },
  { x: 230, y: 530, id: '636019874' },
  { x: 900, y: 330, id: '477120300' },
]

/** A vertical ribbon standing on the ocean plane, arcing from (x1,y1) to (x2,y2). */
function Ribbon({
  x1, y1, x2, y2, h, color, dashed, id,
}: { x1: number; y1: number; x2: number; y2: number; h: number; color: string; dashed?: boolean; id: string }) {
  const len = Math.hypot(x2 - x1, y2 - y1)
  const ang = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI
  const style: CSSProperties = {
    left: x1,
    top: y1 - h,
    width: len,
    height: h,
    transformOrigin: 'left bottom',
    transform: `rotateZ(${ang}deg) rotateX(-90deg)`,
  }
  const d = `M0,${h} Q${len / 2},${-h * 0.85} ${len},${h}`
  return (
    <div className="pointer-events-none absolute" style={style}>
      <svg width={len} height={h} className="overflow-visible">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={color} stopOpacity="0.35" />
            <stop offset="1" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={`${d} Z`} fill={`url(#${id})`} />
        <path d={d} fill="none" stroke={color} strokeWidth="6" strokeOpacity="0.25" />
        <path
          d={d}
          fill="none"
          stroke={color}
          strokeWidth="2.5"
          strokeDasharray={dashed ? '10 10' : undefined}
          className={dashed ? 'animate-dash' : undefined}
        />
      </svg>
    </div>
  )
}

type Layers = { sar: boolean; ais: boolean; drift: boolean }

export function OceanMap() {
  const planeRef = useRef<HTMLDivElement>(null)
  const rafRef = useRef(0)
  const [full, setFull] = useState(false)
  const [layers, setLayers] = useState<Layers>({ sar: true, ais: true, drift: true })

  const onMove = (e: MouseEvent<HTMLDivElement>) => {
    if (window.matchMedia('(pointer: coarse)').matches) return
    const r = e.currentTarget.getBoundingClientRect()
    const x = ((e.clientX - r.left) / r.width - 0.5) * 8
    const y = ((e.clientY - r.top) / r.height - 0.5) * -6
    cancelAnimationFrame(rafRef.current)
    rafRef.current = requestAnimationFrame(() => {
      if (planeRef.current) {
        planeRef.current.style.transform = `translate(-50%, -46%) rotateX(${48 + y}deg) rotateZ(${-22 + x}deg)`
      }
    })
  }

  const onLeave = () => {
    cancelAnimationFrame(rafRef.current)
    if (planeRef.current) {
      planeRef.current.style.transform = 'translate(-50%, -46%) rotateX(48deg) rotateZ(-22deg)'
    }
  }

  const toggle = (k: keyof Layers) => setLayers((l) => ({ ...l, [k]: !l[k] }))

  return (
    <div id="map" className={full ? 'fixed inset-3 z-[150] flex flex-col sm:inset-6' : 'scroll-mt-24'}>
      {full && <div className="fixed inset-0 -z-10 bg-stark/85" onClick={() => setFull(false)} />}
      <div className={`flex flex-col border-2 border-stark bg-darknavy shadow-brut ${full ? 'h-full' : ''}`}>
        <div className="flex items-center justify-between gap-3 border-b-2 border-stark bg-stark px-4 py-3 text-cream">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="h-3 w-3 shrink-0 border border-white bg-skyblue" />
            <h2 className="truncate font-mono text-[12px] font-bold uppercase tracking-[0.06em]">
              Live Satellite Radar &amp; AIS Map
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setFull((f) => !f)}
            className="flex items-center gap-1.5 border border-cream/40 px-2 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.06em] transition-colors hover:border-stark hover:bg-skyblue hover:text-stark"
            aria-label={full ? 'Exit fullscreen map' : 'Expand map to fullscreen'}
          >
            {full ? <Minimize2 size={13} /> : <Expand size={13} />}
            <span className="hidden sm:inline">{full ? 'Exit' : 'Expand'}</span>
          </button>
        </div>

        <div
          className={`relative overflow-hidden bg-abyss ${full ? 'flex-1' : 'h-[460px]'}`}
          style={{ perspective: '1000px' }}
          onMouseMove={onMove}
          onMouseLeave={onLeave}
        >
          {/* radial glow + vignette */}
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_55%_55%,rgba(0,168,232,0.16),transparent_60%)]" />

          {/* ===== Tilted ocean plane ===== */}
          <div
            ref={planeRef}
            className="absolute left-1/2 top-1/2"
            style={{
              width: W,
              height: H,
              transformStyle: 'preserve-3d',
              transform: 'translate(-50%, -46%) rotateX(48deg) rotateZ(-22deg)',
              transition: 'transform 500ms cubic-bezier(0.2,0.8,0.2,1)',
            }}
          >
            <svg width={W} height={H} className="absolute inset-0">
              <defs>
                <pattern id="grid-s" width="25" height="25" patternUnits="userSpaceOnUse">
                  <path d="M25 0H0V25" fill="none" stroke="#00A8E8" strokeOpacity="0.08" />
                </pattern>
                <pattern id="grid-l" width="100" height="100" patternUnits="userSpaceOnUse">
                  <rect width="100" height="100" fill="url(#grid-s)" />
                  <path d="M100 0H0V100" fill="none" stroke="#00A8E8" strokeOpacity="0.28" />
                  <path d="M-4 0h8M0-4v8" stroke="#7DD3FC" strokeWidth="1.5" />
                </pattern>
                <radialGradient id="abyss" cx="50%" cy="50%" r="60%">
                  <stop offset="0" stopColor="#0F2537" />
                  <stop offset="1" stopColor="#091522" />
                </radialGradient>
                <linearGradient id="plume" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stopColor="#00A8E8" stopOpacity="0.55" />
                  <stop offset="1" stopColor="#00A8E8" stopOpacity="0" />
                </linearGradient>
                <linearGradient id="slick-sheen" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stopColor="#0b1b2a" />
                  <stop offset="0.35" className="sheen-stop" stopColor="#00A8E8" stopOpacity="0.55" />
                  <stop offset="0.6" stopColor="#1a1030" />
                  <stop offset="0.85" stopColor="#D4A373" stopOpacity="0.45" />
                  <stop offset="1" stopColor="#0b1b2a" />
                </linearGradient>
                <clipPath id="slick-clip">
                  <path d={SLICK} />
                </clipPath>
              </defs>
              <rect width={W} height={H} fill="url(#abyss)" />
              {/* bathymetric contours */}
              <g fill="none" stroke="#00A8E8" strokeOpacity="0.14">
                {[80, 150, 220, 290, 360].map((r, i) => (
                  <ellipse key={r} cx={540 - i * 10} cy={360 + i * 6} rx={r * 1.5} ry={r} transform={`rotate(${-12 + i * 3} 540 360)`} />
                ))}
              </g>
              <rect width={W} height={H} fill="url(#grid-l)" />
              <rect x="1" y="1" width={W - 2} height={H - 2} fill="none" stroke="#00A8E8" strokeOpacity="0.6" strokeWidth="2" />
              {/* lat/long labels */}
              <g fill="#7DD3FC" fillOpacity="0.6" fontFamily="Space Mono" fontSize="12" fontWeight="700">
                {[0, 1, 2, 3, 4, 5, 6].map((i) => (
                  <text key={`la${i}`} x="8" y={i * 100 + 18}>{(15.2 - i * 0.3).toFixed(1)}°N</text>
                ))}
                {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => (
                  <text key={`lo${i}`} x={i * 100 + 6} y={H - 8}>{(41.4 + i * 0.15).toFixed(2)}°E</text>
                ))}
              </g>

              {/* forecast plume envelope (flat) */}
              {layers.drift && (
                <path d="M610,372 C700,380 800,420 880,470 L830,600 C760,540 680,470 600,420 Z" fill="url(#plume)" className="animate-plume" />
              )}

              {/* AIS historical track */}
              {layers.ais && (
                <>
                  <polyline points="80,110 160,150 250,205 330,250" fill="none" stroke="#EF4444" strokeWidth="2" strokeDasharray="3 7" strokeOpacity="0.8" />
                  {[
                    [80, 110],
                    [160, 150],
                    [250, 205],
                  ].map(([x, y]) => (
                    <rect key={x} x={x - 3} y={y - 3} width="6" height="6" fill="#091522" stroke="#EF4444" strokeWidth="1.5" />
                  ))}
                  {/* compass ring under main vessel */}
                  <g transform={`translate(${VESSEL.x} ${VESSEL.y})`}>
                    <circle r="34" fill="none" stroke="#00A8E8" strokeWidth="1.5" />
                    <circle r="26" fill="none" stroke="#00A8E8" strokeOpacity="0.4" strokeDasharray="2 4" />
                    {Array.from({ length: 24 }).map((_, i) => (
                      <line key={i} x1="0" y1="-34" x2="0" y2={i % 6 === 0 ? -42 : -38} stroke="#00A8E8" strokeWidth={i % 6 === 0 ? 2 : 1} transform={`rotate(${i * 15})`} />
                    ))}
                    <circle r="20" fill="none" stroke="#EF4444" className="animate-ping-ring" />
                    <circle r="4" fill="#EF4444" />
                  </g>
                  {/* other AIS contacts */}
                  {OTHERS.map((o) => (
                    <g key={o.id} transform={`translate(${o.x} ${o.y})`}>
                      <circle r="14" fill="none" stroke="#00A8E8" className="animate-ping-ring" />
                      <path d="M0,-9 L6,7 L0,3 L-6,7 Z" fill="#F6F4EE" stroke="#111" strokeWidth="1" />
                      <text x="12" y="4" fill="#F6F4EE" fillOpacity="0.75" fontFamily="Space Mono" fontSize="11" fontWeight="700">{o.id}</text>
                    </g>
                  ))}
                </>
              )}
            </svg>

            {/* ===== Extruded oil slick (+8px volume) ===== */}
            {layers.sar && (
              <>
                {[0, 2, 4, 6].map((z) => (
                  <svg key={z} width={W} height={H} className="pointer-events-none absolute inset-0" style={{ transform: `translateZ(${z}px)` }}>
                    <path d={SLICK} fill="#050d16" stroke="#00A8E8" strokeOpacity={0.2 + z * 0.04} strokeWidth="2" />
                  </svg>
                ))}
                <svg width={W} height={H} className="pointer-events-none absolute inset-0" style={{ transform: 'translateZ(8px)' }}>
                  <path d={SLICK} fill="url(#slick-sheen)" />
                  <g clipPath="url(#slick-clip)" fill="none" stroke="#F6F4EE" strokeOpacity="0.18">
                    {[30, 60, 90, 120, 150].map((r) => (
                      <ellipse key={r} cx="555" cy="365" rx={r * 1.6} ry={r} className="animate-ping-ring" style={{ animationDelay: `${r * 12}ms`, animationDuration: '4s' }} />
                    ))}
                  </g>
                  <path d={SLICK} fill="none" stroke="#00A8E8" strokeOpacity="0.45" strokeWidth="5" />
                  <path d={SLICK} fill="none" stroke="#7DD3FC" strokeWidth="1.5" />
                  <g fontFamily="Space Mono" fontWeight="700" fontSize="13">
                    <rect x="600" y="262" width="150" height="24" fill="#EF4444" stroke="#111" strokeWidth="2" />
                    <text x="609" y="279" fill="#fff">SLICK #1734A</text>
                    <line x1="600" y1="286" x2="580" y2="305" stroke="#EF4444" strokeWidth="2" />
                  </g>
                </svg>
              </>
            )}

            {/* ===== 3D trajectory ribbons ===== */}
            {layers.ais && <Ribbon id="hind" x1={VESSEL.x} y1={VESSEL.y} x2={450} y2={340} h={90} color="#EF4444" dashed />}
            {layers.drift && <Ribbon id="fore" x1={640} y1={395} x2={860} y2={530} h={70} color="#00A8E8" />}

            {/* ===== Floating vessel marker with laser drop-line ===== */}
            {layers.ais && (
              <div
                className="pointer-events-none absolute"
                style={{
                  left: VESSEL.x - 40,
                  top: VESSEL.y - 130,
                  width: 80,
                  height: 130,
                  transformOrigin: '50% 100%',
                  transform: 'rotateZ(22deg) rotateX(-90deg)',
                }}
              >
                <div className="absolute bottom-0 left-1/2 h-[92px] w-[2px] -translate-x-1/2 bg-gradient-to-b from-skyblue to-skyblue/0 shadow-[0_0_10px_#00A8E8]" />
                <div className="absolute left-1/2 top-0 -translate-x-1/2 animate-float">
                  <svg width="64" height="40" viewBox="0 0 64 40" className="drop-shadow-[0_0_6px_#00A8E8]">
                    <path d="M4 22 L56 22 L62 16 L60 28 L10 30 Z" fill="#0F2537" stroke="#00A8E8" strokeWidth="1.5" />
                    <path d="M4 22 L4 14 L14 14 L14 22" fill="#0F2537" stroke="#00A8E8" strokeWidth="1.5" />
                    <rect x="7" y="8" width="4" height="6" fill="#EF4444" />
                    {[20, 28, 36, 44].map((x) => (
                      <rect key={x} x={x} y="18" width="6" height="4" fill="#00A8E8" fillOpacity="0.6" />
                    ))}
                  </svg>
                  <div className="mt-0.5 whitespace-nowrap border border-stark bg-crimson px-1 text-center font-mono text-[9px] font-bold text-white">
                    MV SEAMARINER
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* ===== HUD overlay ===== */}
          <div className="pointer-events-none absolute inset-x-0 top-0 h-24 animate-scan bg-gradient-to-b from-transparent via-skyblue/10 to-transparent" />
          <div className="pointer-events-none absolute left-1/2 top-1/2 h-10 w-10 -translate-x-1/2 -translate-y-1/2">
            <span className="absolute left-1/2 top-0 h-full w-px bg-skyblue/50" />
            <span className="absolute left-0 top-1/2 h-px w-full bg-skyblue/50" />
          </div>
          <div className="absolute left-3 top-3 flex flex-col gap-2">
            <div className="border border-skyblue/40 bg-abyss/80 px-2 py-1.5 font-mono text-[10px] font-bold uppercase leading-relaxed tracking-[0.06em] text-skyblue">
              S1A · IW GRD · VV/VH
              <br />
              <span className="text-cream/70">PASS 04:32:11 UTC · 10M RES</span>
            </div>
            <div className="flex gap-1.5">
              {(
                [
                  ['sar', 'SAR'],
                  ['ais', 'AIS'],
                  ['drift', 'DRIFT'],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={layers[k]}
                  onClick={() => toggle(k)}
                  className={`border px-2 py-1 font-mono text-[10px] font-bold tracking-[0.06em] transition-colors ${
                    layers[k] ? 'border-stark bg-skyblue text-stark' : 'border-cream/40 bg-abyss/80 text-cream/60 hover:text-cream'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="pointer-events-none absolute right-3 top-3 flex h-14 w-14 items-center justify-center rounded-full border border-skyblue/50 bg-abyss/70">
            <div className="font-mono text-[11px] font-bold text-skyblue" style={{ transform: 'rotate(-22deg)' }}>
              <div className="h-4 w-0 border-x-[4px] border-b-[14px] border-x-transparent border-b-crimson" />
            </div>
            <span className="absolute top-0.5 font-mono text-[8px] font-bold text-cream">N</span>
          </div>
          <div className="pointer-events-none absolute bottom-3 left-3 font-mono text-[10px] font-bold text-cream/80">
            <div className="mb-1 flex h-1.5 w-24 border border-cream/60">
              <span className="w-1/2 bg-cream/60" />
            </div>
            0 ——— 5 NM
          </div>
          <div className="pointer-events-none absolute bottom-3 right-3 hidden flex-col gap-1 border border-skyblue/30 bg-abyss/80 px-2.5 py-2 font-mono text-[10px] font-bold uppercase tracking-[0.06em] text-cream sm:flex">
            <span className="flex items-center gap-2"><span className="h-2.5 w-2.5 border border-skyblue bg-gradient-to-br from-skyblue/60 to-sand/60" />SAR slick (extruded)</span>
            <span className="flex items-center gap-2"><span className="w-4 border-t-2 border-dashed border-crimson" />Hindcast drift</span>
            <span className="flex items-center gap-2"><span className="h-2 w-4 bg-skyblue/50" />Forecast envelope</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t-2 border-stark bg-cream px-4 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-stark">
          <span className="flex items-center gap-2">
            <LiveDot /> SAR + AIS Layers Synced
          </span>
          <span className="tabular-nums">Coordinates: 14.300° N, 42.180° E</span>
        </div>
      </div>
      {!full && (
        <button
          type="button"
          onClick={() => setFull(true)}
          className="btn-brut mt-1.5 flex w-full items-center justify-center gap-2 bg-skyblue p-2.5 font-mono text-[12px] font-bold uppercase tracking-[0.06em] text-stark"
        >
          <SatelliteDish size={16} /> Live AIS Radar
        </button>
      )}
    </div>
  )
}
