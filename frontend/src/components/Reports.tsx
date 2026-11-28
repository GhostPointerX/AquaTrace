import { Satellite } from 'lucide-react'
import { Badge, LiveDot, type Level } from './ui'

const reports: { id: string; area: string; conf: string; level: Level; region: string; sensor: string; date: string; reported: string }[] = [
  { id: '#OS-260901', area: '2.19', conf: 'High', level: 'high', region: 'Gulf of America', sensor: 'Sentinel-2C', date: '8 Sep 2026', reported: 'Reported 08 Sep 2026 · 14:06 UTC' },
  { id: '#OS-260902', area: '0.33', conf: 'Medium-High', level: 'med', region: 'Gulf of America', sensor: 'Landsat 8', date: '9 Sep 2026', reported: 'Reported 09 Sep 2026 · 09:41 UTC' },
]

export function Reports() {
  return (
    <section className="card-3d mt-8 bg-white p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-[24px] font-bold tracking-[-0.02em] text-stark">Latest Oil Spill Report</h2>
        <span className="flex items-center gap-2 border border-stark bg-[#064E3B] px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.06em] text-skyblue">
          <LiveDot size={6} /> System Log · Auto-ingest
        </span>
      </div>
      <div className="mt-5 flex flex-col gap-4">
        {reports.map((r) => (
          <div key={r.id} className="grid grid-cols-1 border-2 border-stark bg-white transition-shadow hover:shadow-brut-accent sm:grid-cols-2 lg:grid-cols-[1.2fr_1fr_1fr_1.4fr]">
            <div className="border-b-2 border-stark bg-darknavy p-4 text-cream sm:border-r-2 lg:border-b-0">
              <div className="flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.06em] text-skyblue">
                <Satellite size={14} /> Report ID
              </div>
              <div className="mt-1.5 whitespace-nowrap font-display text-[20px] font-extrabold tracking-[-0.02em] xl:text-[22px]">{r.id}</div>
              <div className="mt-1 font-mono text-[11px] text-cream/70">Automated Detection</div>
            </div>
            <div className="border-b-2 border-stark p-4 lg:border-r-2 lg:border-b-0">
              <div className="font-mono text-[10px] font-bold uppercase tracking-[0.06em] text-[#6B7280]">Est. Slick Area</div>
              <div className="mt-1.5 font-display text-[20px] font-bold text-stark">{r.area} km²</div>
              <div className="mt-1 font-mono text-[11px] text-[#4B5563]">SAR Model Est.</div>
            </div>
            <div className="border-b-2 border-stark p-4 sm:border-r-2 sm:border-b-0">
              <div className="font-mono text-[10px] font-bold uppercase tracking-[0.06em] text-[#6B7280]">Detection Confidence</div>
              <Badge level={r.level} className="mt-2 !text-[12px] normal-case">{r.conf}</Badge>
              <div className="mt-1.5 font-mono text-[11px] text-[#4B5563]">{r.region}</div>
            </div>
            <div className="p-4 font-mono text-[12px] text-slate">
              <div className="font-mono text-[10px] font-bold uppercase tracking-[0.06em] text-[#6B7280]">Satellite Telemetry</div>
              <p className="mt-1.5">
                Sensor: <b className="text-stark">{r.sensor}</b> | Image Date: <b className="text-stark">{r.date}</b>
              </p>
              <p className="mt-1 text-[11px] text-[#6B7280]">{r.reported}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
