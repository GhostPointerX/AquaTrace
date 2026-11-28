import { Bell, FileText } from 'lucide-react'
import { ShipBlueprint } from './ShipBlueprint'
import { LiveDot, MonoLabel } from './ui'

export function CandidateCard({ onDossier }: { onDossier: () => void }) {
  return (
    <article className="card-3d bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <MonoLabel>Highest-Ranked Candidate</MonoLabel>
        <span className="border border-stark bg-crimson px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.06em] text-white">
          Attribution Confidence 94%
        </span>
      </div>
      <div className="mt-4">
        <ShipBlueprint />
      </div>
      <h3 className="mt-4 font-display text-[22px] font-bold tracking-[-0.02em] text-stark">MV SEAMARINER</h3>
      <p className="mt-1 font-mono text-[12px] text-slate">IMO: 9876543 | Flag: Liberia 🇱🇷</p>
      <p className="font-mono text-[12px] font-bold text-darknavy">Type: Crude Oil Tanker</p>
      <dl className="mt-4 space-y-1.5 border-t-2 border-stark pt-3 font-mono text-[12px] text-slate">
        {[
          ['Slick Origin Time:', '04:32 UTC', 'text-stark'],
          ['AIS Vessel Proximity:', '0.4 Nautical Miles', 'text-[#059669]'],
          ['Estimated Spill Extent:', '14.5 sq. km', 'text-stark'],
        ].map(([k, v, c]) => (
          <div key={k} className="flex flex-wrap justify-between gap-x-3">
            <dt className="whitespace-nowrap">{k}</dt>
            <dd className={`ml-auto whitespace-nowrap text-right font-bold tabular-nums ${c}`}>{v}</dd>
          </div>
        ))}
      </dl>
      <button
        type="button"
        onClick={onDossier}
        className="btn-brut mt-4 flex w-full items-center justify-center gap-2 bg-skyblue p-2.5 font-mono text-[12px] font-bold uppercase tracking-[0.06em] text-stark"
      >
        <FileText size={16} /> View Full Incident Dossier
      </button>
    </article>
  )
}

const alerts = [
  { title: 'Spill #1734A - Red Sea', time: '04:32 UTC', border: '#EF4444', timeColor: '#DC2626', detail: 'High confidence SAR slick match. Vessel AIS trajectory correlation ongoing.' },
  { title: 'Spill #1733B - Persian Gulf', time: '01:15 UTC', border: '#F59E0B', timeColor: '#D97706', detail: 'Possible bilge dumping detected. 2 vessels flagged in proximity.' },
  { title: 'Spill #1732C - North Sea', time: 'Yesterday', border: '#10B981', timeColor: '#047857', detail: 'Resolved. Vessel identified, maritime warning letter issued.' },
]

export function AlertStream() {
  return (
    <section className="card-3d mt-6 bg-white p-5" aria-label="Incident alert stream">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-mono text-[12px] font-bold uppercase tracking-[0.06em] text-stark">
          <Bell size={15} className="text-[#F59E0B]" /> Incident Alert Stream
        </h3>
        <span className="flex items-center gap-1.5 border border-stark bg-stark px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-[0.06em] text-cream">
          <LiveDot size={6} /> Realtime
        </span>
      </div>
      <ul className="mt-4 flex flex-col gap-2.5">
        {alerts.map((a) => (
          <li key={a.title} className="border-l-4 bg-cream px-3 py-2 transition-transform hover:translate-x-1" style={{ borderColor: a.border }}>
            <div className="flex items-center justify-between gap-2 font-mono text-[11px] font-bold uppercase tracking-[0.04em]">
              <span className="text-stark">{a.title}</span>
              <span className="shrink-0" style={{ color: a.timeColor }}>{a.time}</span>
            </div>
            <p className="mt-1 font-sans text-[13px] leading-[1.5] text-slate">{a.detail}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}
