import { Container } from './ui'

export function Footer() {
  return (
    <footer className="mt-12 border-t-2 border-stark bg-stark py-8 text-cream">
      <Container className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="font-display text-[18px] font-bold text-white">
            Aqua<span className="text-skyblue">Trace</span> | Satellite &amp; AIS Correlation System
          </p>
          <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 font-sans text-[13px] text-cream/70">
            Built with
            {[
              ['Cream', '#F6F4EE'],
              ['Stark Black', '#111111'],
              ['Dark Navy', '#0F2537'],
              ['Sky Blue', '#00A8E8'],
            ].map(([n, c]) => (
              <span key={c} className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 border border-cream/60" style={{ background: c }} />
                {n} ({c})
              </span>
            ))}
            Architecture
          </p>
        </div>
        <p className="max-w-sm font-mono text-[10px] leading-relaxed text-[#6B7280]">
          Prototype / demonstration interface. Candidate rankings are analytical outputs and not legal determinations.
        </p>
      </Container>
    </footer>
  )
}
