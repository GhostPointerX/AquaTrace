import { ShieldCheck, TriangleAlert } from 'lucide-react'

const items = [
  { icon: <span className="h-2 w-2 rounded-full bg-skyblue" />, text: 'Satellite SAR pass complete: Persia Gulf 04:32 UTC', color: '#00A8E8' },
  { icon: <TriangleAlert size={13} />, text: 'High probability spill detected (Lat 14.3 N, Long 42.1 E)', color: '#FBBF24' },
  { icon: <span className="h-2 w-2 rounded-full bg-skyblue" />, text: 'AIS trajectory correlation match: MV SEAMARINER (IMO 9876543)', color: '#00A8E8' },
  { icon: <ShieldCheck size={13} />, text: 'Demo alert simulated — investigator review queued', color: '#34D399' },
]

export function Ticker() {
  const row = (hidden: boolean) => (
    <div className="flex shrink-0 items-center" aria-hidden={hidden}>
      {items.map((it) => (
        <span key={it.text} className="flex items-center gap-2 px-8" style={{ color: it.color }}>
          {it.icon}
          {it.text}
          <span className="ml-8 text-cream/30">///</span>
        </span>
      ))}
    </div>
  )
  return (
    <div className="overflow-hidden border-b-2 border-stark bg-stark py-2.5 font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-cream">
      <div className="flex w-max animate-marquee hover:[animation-play-state:paused]">
        {row(false)}
        {row(true)}
      </div>
    </div>
  )
}
