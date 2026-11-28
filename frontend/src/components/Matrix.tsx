import { useMemo, useState } from 'react'
import { ArrowRight, Search, SlidersHorizontal } from 'lucide-react'
import { vessels, levelWord, type Vessel } from '../data'
import { Badge, type Level } from './ui'
import { navigate } from '../router'

const filters: (Level | 'all')[] = ['all', 'high', 'med', 'low']
const cols = ['Rank', 'Vessel Name', 'IMO / MMSI', 'Flag', 'Last AIS Pos', 'Speed (kts)', 'Attribution Confidence', 'Action']

export function Matrix({ onDetails }: { onDetails: (v: Vessel) => void }) {
  const [q, setQ] = useState('')
  const [f, setF] = useState(0)
  const [selected, setSelected] = useState<string | null>(null)

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return vessels.filter(
      (v) =>
        (filters[f] === 'all' || v.level === filters[f]) &&
        (!s || v.name.toLowerCase().includes(s) || v.imo.includes(s) || v.mmsi.includes(s)),
    )
  }, [q, f])

  return (
    <section id="matrix" className="card-3d mt-8 scroll-mt-24 bg-white p-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-[24px] font-bold tracking-[-0.02em] text-stark">Vessel Trajectory Correlation Matrix</h2>
            <button
              type="button"
              onClick={() => navigate('/who-discharged')}
              className="btn-brut flex items-center gap-1.5 bg-skyblue px-2.5 py-1 font-mono text-[10px] font-bold uppercase text-stark"
            >
              Who Discharged Page <ArrowRight size={12} />
            </button>
          </div>
          <p className="mt-1 font-mono text-[12px] text-[#4B5563]">
            Spatio-temporal alignment between oil slick drift models and AIS historical coordinates.
          </p>
        </div>
        <div className="flex gap-2">
          <label className="flex flex-1 items-center gap-2 border-2 border-stark bg-cream px-3 focus-within:shadow-brut-accent lg:w-72">
            <Search size={14} className="shrink-0 text-stark" />
            <span className="sr-only">Search vessels</span>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search IMO / Vessel..."
              className="w-full bg-transparent py-2 font-mono text-[12px] text-stark outline-none placeholder:text-[#6B7280]"
            />
          </label>
          <button
            type="button"
            onClick={() => setF((x) => (x + 1) % filters.length)}
            className="flex items-center gap-2 border-2 border-stark bg-stark px-3 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-cream transition-colors hover:bg-darknavy"
            aria-label={`Filter by confidence: ${filters[f]}`}
          >
            <SlidersHorizontal size={15} />
            <span className="w-8 text-left">{filters[f] === 'all' ? 'All' : levelWord[filters[f] as Level]}</span>
          </button>
        </div>
      </div>

      <div className="mt-5 overflow-x-auto">
        <table className="w-full min-w-[860px] border-collapse font-mono text-[12px] text-slate">
          <thead>
            <tr className="bg-darknavy text-cream">
              {cols.map((c) => (
                <th key={c} className="border-2 border-stark px-2.5 py-2.5 text-left text-[11px] font-bold uppercase leading-tight tracking-[0.06em]">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((v) => {
              const active = selected === v.rank
              return (
                <tr
                  key={v.rank}
                  className={`border-2 border-stark transition-colors ${active ? 'bg-skyblue/10' : 'hover:bg-cream'}`}
                  style={active ? { boxShadow: 'inset 4px 0 0 #00A8E8' } : undefined}
                >
                  <td className="px-3 py-3 font-bold text-stark">{v.rank}</td>
                  <td className={`px-3 py-3 whitespace-nowrap text-darknavy ${v.rank === '#01' ? 'font-bold' : ''}`}>{v.name}</td>
                  <td className="px-3 py-3 whitespace-nowrap tabular-nums">{v.imo} / {v.mmsi}</td>
                  <td className="px-3 py-3 whitespace-nowrap">{v.flag}</td>
                  <td className="px-3 py-3 whitespace-nowrap tabular-nums">{v.pos}</td>
                  <td className="px-3 py-3 tabular-nums">{v.speed}</td>
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-3">
                      <Badge level={v.level} className="text-[11px]">{v.confidence}% {levelWord[v.level]}</Badge>
                      <span className="hidden h-2 w-20 border border-stark bg-cream xl:block">
                        <span className="block h-full bg-stark" style={{ width: `${v.confidence}%` }} />
                      </span>
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <button
                      type="button"
                      onClick={() => {
                        setSelected(v.rank)
                        onDetails(v)
                      }}
                      className={`border border-stark px-3 py-1 text-[11px] font-bold uppercase tracking-[0.06em] text-stark shadow-[2px_2px_0_#111] transition-all hover:-translate-x-px hover:-translate-y-px hover:shadow-[3px_3px_0_#111] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none ${
                        v.level === 'high' ? 'bg-skyblue' : 'bg-cream hover:bg-skyblue'
                      }`}
                    >
                      Details
                    </button>
                  </td>
                </tr>
              )
            })}
            {rows.length === 0 && (
              <tr className="border-2 border-stark">
                <td colSpan={cols.length} className="px-3 py-8 text-center text-[#6B7280]">
                  No correlated vessels match “{q}”.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}
