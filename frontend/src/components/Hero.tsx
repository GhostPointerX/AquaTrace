import { useRef, type MouseEvent, type ReactNode } from 'react'
import { ShipScene } from './ShipScene'
import { Container, MonoLabel } from './ui'

function Kpi({ label, value, unit, sub, valueColor, subClass }: {
  label: string
  value: string
  unit?: string
  sub: ReactNode
  valueColor: string
  subClass: string
}) {
  return (
    <div tabIndex={0} className="card-3d bg-white p-5 outline-none">
      <MonoLabel>{label}</MonoLabel>
      <div className="mt-3 flex items-baseline gap-1.5">
        <span className="font-display text-[36px] font-extrabold leading-none tracking-[-0.02em] tabular-nums" style={{ color: valueColor }}>
          {value}
        </span>
        {unit && <span className={`font-mono text-[18px] ${unit === 'km²' ? 'text-skyblue' : 'text-stark'}`}>{unit}</span>}
      </div>
      <div className={`mt-3 border-t border-stark/15 pt-2.5 font-mono text-[11px] ${subClass}`}>{sub}</div>
    </div>
  )
}

export function Hero() {
  const tiltRef = useRef<HTMLDivElement>(null)
  const rafRef = useRef(0)

  const onMove = (e: MouseEvent<HTMLElement>) => {
    if (window.matchMedia('(pointer: coarse)').matches) return
    const r = e.currentTarget.getBoundingClientRect()
    const x = (e.clientX - r.left) / r.width - 0.5
    const y = (e.clientY - r.top) / r.height - 0.5
    cancelAnimationFrame(rafRef.current)
    rafRef.current = requestAnimationFrame(() => {
      if (tiltRef.current) {
        tiltRef.current.style.transform = `rotateX(${y * -2.5}deg) rotateY(${x * 3}deg)`
      }
    })
  }

  const onLeave = () => {
    cancelAnimationFrame(rafRef.current)
    if (tiltRef.current) {
      tiltRef.current.style.transform = 'rotateX(0deg) rotateY(0deg)'
    }
  }

  return (
    <section
      id="top"
      className="relative overflow-hidden border-b-2 border-stark bg-cream pt-12 pb-9"
      style={{ perspective: '1200px' }}
      onMouseMove={onMove}
      onMouseLeave={onLeave}
    >
      <div
        ref={tiltRef}
        style={{
          transformStyle: 'preserve-3d',
          transform: 'rotateX(0deg) rotateY(0deg)',
          transition: 'transform 500ms cubic-bezier(0.2,0.8,0.2,1)',
        }}
      >
        {/* Background plane: Z -100 */}
        <svg
          aria-hidden
          className="pointer-events-none absolute -inset-[15%] h-[130%] w-[130%] text-darknavy opacity-[0.12]"
          style={{ transform: 'translateZ(-100px)' }}
        >
          <defs>
            <pattern id="hero-grid" width="64" height="64" patternUnits="userSpaceOnUse">
              <path d="M64 0H0V64" fill="none" stroke="currentColor" strokeWidth="1" />
              <path d="M32 28v8M28 32h8" stroke="currentColor" strokeWidth="1.5" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#hero-grid)" />
          <g fill="none" stroke="currentColor" strokeWidth="1.5">
            {[1, 2, 3, 4, 5, 6, 7].map((i) => (
              <path
                key={i}
                d={`M-50 ${120 + i * 70} C 300 ${40 + i * 80}, 600 ${260 + i * 50}, 900 ${140 + i * 70} S 1500 ${60 + i * 80}, 2200 ${200 + i * 60}`}
              />
            ))}
          </g>
          <g fill="currentColor" fontFamily="Space Mono" fontSize="11" fontWeight="700">
            {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
              <text key={i} x={40 + i * 256} y="40">{`${(40 + i * 1.5).toFixed(1)}°E`}</text>
            ))}
          </g>
        </svg>

        <Container className="relative">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1.15fr_1fr] lg:items-stretch">
          <div>
          {/* Midground: Z 0 */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-darknavy">
            <span className="bg-darknavy px-2 py-[3px] text-skyblue">High-Confidence Algorithm</span>
            <span>— Satellite Radar Multi-Temporal Analysis</span>
          </div>

          <h1 className="mt-6 font-display text-[40px] font-extrabold uppercase leading-[1.05] tracking-[-0.03em] text-stark sm:text-[56px] lg:text-[72px]">
            <span className="extrude">The Ocean Is </span>
            <span className="relative inline-block font-serif text-[44px] font-normal italic normal-case tracking-[-0.01em] text-darknavy sm:text-[62px] lg:text-[78px]">
              WATCHING.
              <span className="absolute inset-x-0 bottom-[0.06em] h-1 bg-skyblue" />
            </span>
          </h1>

          <p className="mt-5 max-w-[780px] font-sans text-[16px] leading-[1.6] text-slate">
            Leveraging Sentinel-1 Synthetic Aperture Radar (SAR) imagery to automatically detect marine oil slicks,
            combined with spatio-temporal AIS trajectory tracking to surface ranked investigation candidates for review.
          </p>
          </div>
          <div className="h-[380px] lg:h-auto lg:min-h-[400px]" style={{ transform: 'translateZ(20px)' }}>
            <ShipScene />
          </div>
          </div>

          {/* Foreground: Z +40 */}
          <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4" style={{ transform: 'translateZ(40px)', transformStyle: 'preserve-3d' }}>
            <Kpi label="Active Slick Plumes" value="07" valueColor="#111111" sub="↑ 2 new in Red Sea" subClass="font-bold text-[#059669]" />
            <Kpi label="Monitored Area" value="1,450" unit="km²" valueColor="#0F2537" sub="24/7 Radar Surveillance" subClass="text-[#4B5563]" />
            <Kpi label="Correlated Vessels" value="32+" valueColor="#00A8E8" sub="AIS Trajectory Matched" subClass="text-[#4B5563]" />
            <Kpi label="Attribution Confidence" value="99.8" unit="%" valueColor="#111111" sub="Validated by ML Engine" subClass="font-bold text-[#059669]" />
          </div>
        </Container>
      </div>
    </section>
  )
}
