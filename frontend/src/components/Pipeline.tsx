import { useEffect, useState } from 'react'
import { ArrowRight, Radar, ScanSearch, Route, Ship, Trophy } from 'lucide-react'

const steps = [
  { Icon: Radar, title: 'SAR Acquisition', body: 'Sentinel-1 C-band pass ingested, calibrated to σ⁰ backscatter.', meta: '04:32 UTC' },
  { Icon: ScanSearch, title: 'Slick Segmentation', body: 'Dark-spot CNN isolates low-backscatter oil signatures from look-alikes.', meta: '14.5 km²' },
  { Icon: Route, title: 'Drift Hindcast', body: 'Wind + current model back-projects the slick to its release window.', meta: '−47 min' },
  { Icon: Ship, title: 'AIS Correlation', body: 'Vessel tracks intersected with the origin polygon in space and time.', meta: '32 tracks' },
  { Icon: Trophy, title: 'Candidate Ranking', body: 'Confidence-scored suspects queued for investigator review.', meta: '#01 · 94%' },
]

export function Pipeline() {
  const [active, setActive] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setActive((a) => (a + 1) % steps.length), 2400)
    return () => clearInterval(id)
  }, [])

  return (
    <section aria-label="Detection pipeline" className="mb-8">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <h2 className="font-display text-[24px] font-bold tracking-[-0.02em] text-stark sm:text-[28px]">
          From radar echo to <span className="font-serif text-[1.1em] font-normal italic text-darknavy">suspect.</span>
        </h2>
        <span className="font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-[#6B7280]">
          Detection pipeline · stage {String(active + 1).padStart(2, '0')}/05
        </span>
      </div>
      <ol className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {steps.map(({ Icon, title, body, meta }, i) => {
          const done = i < active
          const on = i === active
          return (
            <li key={title} className="relative">
              <button
                type="button"
                onClick={() => setActive(i)}
                className={`flex h-full w-full flex-col border-2 border-stark p-4 text-left transition-all duration-300 ${
                  on
                    ? '-translate-y-1.5 bg-darknavy text-cream shadow-[6px_6px_0_#00A8E8]'
                    : 'bg-white text-stark shadow-brut hover:-translate-y-1'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className={`font-display text-[32px] font-extrabold leading-none ${on ? 'text-skyblue' : done ? 'text-stark' : 'text-stark/25'}`}>
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <span className={`flex h-9 w-9 items-center justify-center border-2 border-stark ${on ? 'bg-skyblue text-stark' : done ? 'bg-sand text-stark' : 'bg-cream text-stark'}`}>
                    <Icon size={17} />
                  </span>
                </div>
                <h3 className="mt-4 font-mono text-[12px] font-bold uppercase tracking-[0.06em]">{title}</h3>
                <p className={`mt-1.5 flex-1 font-sans text-[13px] leading-[1.55] ${on ? 'text-cream/75' : 'text-slate'}`}>{body}</p>
                <div className={`mt-3 flex items-center justify-between border-t pt-2 font-mono text-[11px] font-bold ${on ? 'border-cream/20 text-skyblue' : 'border-stark/15 text-[#6B7280]'}`}>
                  {meta}
                  <span>{done ? 'DONE' : on ? 'RUNNING' : 'QUEUED'}</span>
                </div>
                <span className="absolute inset-x-0 bottom-0 h-1 overflow-hidden">
                  {on && <span key={active} className="block h-full origin-left animate-[grow_2.4s_linear] bg-skyblue" />}
                </span>
              </button>
              {i < steps.length - 1 && (
                <ArrowRight size={16} className="absolute -right-[14px] top-1/2 z-10 hidden -translate-y-1/2 text-stark lg:block" />
              )}
            </li>
          )
        })}
      </ol>
    </section>
  )
}
