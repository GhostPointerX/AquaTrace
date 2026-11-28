import type { ReactNode } from 'react'

export function Container({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`mx-auto w-full max-w-[1280px] px-4 sm:px-6 lg:px-8 ${className}`}>{children}</div>
}

export function LiveDot({ color = '#10B981', size = 8 }: { color?: string; size?: number }) {
  return (
    <span className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
      <span className="absolute inset-0 animate-ping rounded-full opacity-70" style={{ background: color }} />
      <span className="relative inline-flex rounded-full" style={{ width: size, height: size, background: color }} />
    </span>
  )
}

export type Level = 'high' | 'med' | 'low'

const levelStyles: Record<Level, string> = {
  high: 'bg-crimson text-white',
  med: 'bg-amber text-stark',
  low: 'bg-muted text-stark',
}

export function Badge({ level, children, className = '' }: { level: Level; children: ReactNode; className?: string }) {
  return (
    <span
      className={`inline-flex items-center border border-stark px-2 py-[3px] font-mono text-[10px] font-bold uppercase tracking-[0.06em] whitespace-nowrap ${levelStyles[level]} ${className}`}
    >
      {children}
    </span>
  )
}

export function MonoLabel({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <span className={`font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-[#6B7280] ${className}`}>
      {children}
    </span>
  )
}
