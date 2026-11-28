import { Navigation, Waves, Wind, Crosshair } from 'lucide-react'
import { MonoLabel } from './ui'

/** Environmental drift inputs shown beneath the map. */
export function SeaState() {
  const bars = [3, 5, 4, 6, 7, 5, 8, 6, 9, 7, 8, 10]
  return (
    <section aria-label="Sea state and drift inputs" className="card-3d mt-6 grid grid-cols-2 bg-white md:grid-cols-4">
      <div className="border-b-2 border-r-2 border-stark p-4 md:border-b-0">
        <MonoLabel className="flex items-center gap-1.5"><Wind size={13} className="text-sand" /> Wind</MonoLabel>
        <div className="mt-2 flex items-center gap-2">
          <span className="font-display text-[28px] font-extrabold leading-none text-stark">14</span>
          <span className="font-mono text-[12px] font-bold text-skyblue">KN</span>
          <span className="ml-auto flex h-8 w-8 items-center justify-center border-2 border-stark bg-cream">
            <Navigation size={14} className="rotate-[22deg] fill-stark text-stark" />
          </span>
        </div>
        <p className="mt-2 font-mono text-[11px] text-[#4B5563]">NNE · gusting 19</p>
      </div>
      <div className="border-b-2 border-stark p-4 md:border-b-0 md:border-r-2">
        <MonoLabel className="flex items-center gap-1.5"><Waves size={13} className="text-sand" /> Surface Current</MonoLabel>
        <div className="mt-2 flex items-baseline gap-1.5">
          <span className="font-display text-[28px] font-extrabold leading-none text-stark">0.6</span>
          <span className="font-mono text-[12px] font-bold text-skyblue">KN</span>
          <span className="ml-auto font-mono text-[11px] text-[#4B5563]">118° ESE</span>
        </div>
        <div className="mt-3 flex h-3 items-end gap-[3px]">
          {bars.map((h, i) => (
            <span key={i} className="w-full bg-darknavy" style={{ height: `${h * 10}%` }} />
          ))}
        </div>
      </div>
      <div className="border-r-2 border-stark p-4">
        <MonoLabel>Sea State</MonoLabel>
        <div className="mt-2 flex items-baseline gap-1.5">
          <span className="font-display text-[28px] font-extrabold leading-none text-stark">3</span>
          <span className="font-mono text-[12px] font-bold text-skyblue">/ 9 · SLIGHT</span>
        </div>
        <div className="mt-3 grid grid-cols-9 gap-[3px]">
          {Array.from({ length: 9 }).map((_, i) => (
            <span key={i} className={`h-3 border border-stark ${i < 3 ? 'bg-sand' : 'bg-cream'}`} />
          ))}
        </div>
      </div>
      <div className="bg-darknavy p-4 text-cream">
        <MonoLabel className="flex items-center gap-1.5 !text-skyblue"><Crosshair size={13} /> Drift Alignment</MonoLabel>
        <div className="mt-2 flex items-baseline gap-1">
          <span className="font-display text-[28px] font-extrabold leading-none">98</span>
          <span className="font-mono text-[14px] text-skyblue">%</span>
        </div>
        <div className="mt-3 h-3 border border-cream/60">
          <div className="h-full w-[98%] bg-[repeating-linear-gradient(135deg,#00A8E8_0_6px,#0F2537_6px_9px)]" />
        </div>
      </div>
    </section>
  )
}
