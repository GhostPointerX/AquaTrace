import { useEffect, useRef, useState } from 'react'
import { ArrowRight, ArrowUpRight, ChevronDown, Gauge, SatelliteDish } from 'lucide-react'
import { Container, LiveDot } from './ui'
import { navigate, usePath } from '../router'
import { fetchBackendHealth, type BackendHealth } from '../api'

export function Nav() {
  const [open, setOpen] = useState(false)
  const [health, setHealth] = useState<BackendHealth | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  const path = usePath()
  const isTracker = path.startsWith('/tracker')

  useEffect(() => {
    let active = true
    fetchBackendHealth()
      .then((h) => {
        if (active) setHealth(h)
      })
      .catch(() => {
        if (active) setHealth(null)
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open])

  const isWhoDischarged = path.startsWith('/who-discharged')

  const items = isWhoDischarged
    ? [
        { label: 'Overview Dashboard', href: '/', Icon: ArrowRight },
        { label: 'Who Discharged (Active)', href: '/who-discharged', Icon: ArrowRight },
        { label: 'Live AIS Tracker', href: '/tracker', Icon: ArrowUpRight },
      ]
    : isTracker
    ? [
        { label: 'Overview Dashboard', href: '/', Icon: ArrowRight },
        { label: 'Who Discharged (Attribution)', href: '/who-discharged', Icon: ArrowRight },
        { label: 'Live AIS Tracker (Active)', href: '/tracker', Icon: ArrowUpRight },
      ]
    : [
        { label: 'Who Discharged (Attribution)', href: '/who-discharged', Icon: ArrowRight },
        { label: 'Live AIS Tracker', href: '/tracker', Icon: ArrowUpRight },
      ]

  const statusText = health?.status === 'ok'
    ? health.model_exists
      ? 'API Online · ML Ready'
      : 'API Online'
    : 'Sentinel-1 Online'

  return (
    <header className="sticky top-0 z-[100] h-20 border-b-2 border-stark bg-cream">
      <Container className="flex h-full items-center justify-between gap-4">
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault()
            navigate('/')
          }}
          className="flex items-center gap-3 transition-transform hover:-translate-y-0.5"
        >
          <span className="flex h-10 w-10 items-center justify-center border-2 border-stark bg-darknavy shadow-brut">
            <SatelliteDish size={20} className="text-skyblue" />
          </span>
          <span className="leading-none">
            <span className="block font-display text-[24px] font-extrabold uppercase tracking-[-0.02em]">
              <span className="text-stark">Aqua</span>
              <span className="text-skyblue">Trace</span>
            </span>
            <span className="mt-1 block font-mono text-[10px] font-bold uppercase tracking-[0.06em] text-[#4B5563]">
              SAR + AIS Tracker
            </span>
          </span>
        </a>

        <div className="flex items-center gap-3 sm:gap-4">
          <span
            title={
              health
                ? `FastAPI connected · AIS DB: ${health.ais_db_exists ? 'Yes' : 'No'} · XGBoost Model: ${health.model_exists ? 'Loaded' : 'Missing'}`
                : 'Start api_server.py on port 8000 for live SAR/ML analysis'
            }
            className="hidden items-center gap-2 border-2 border-stark bg-white px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-darknavy shadow-brut md:flex"
          >
            <LiveDot color={health?.status === 'ok' ? '#10B981' : '#00A8E8'} /> {statusText}
          </span>
          <div ref={ref} className="relative">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={open}
              onClick={() => setOpen((o) => !o)}
              className="btn-brut flex items-center gap-2 bg-skyblue px-3 py-2 font-mono text-[12px] font-bold uppercase tracking-[0.06em] text-stark sm:px-4"
            >
              <Gauge size={15} />
              <span className="hidden sm:inline">{isTracker ? 'Tracker Menu' : 'Dashboard'}</span>
              <ChevronDown size={15} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>
            {open && (
              <div role="menu" className="animate-pop absolute right-0 top-[calc(100%+10px)] z-50 w-60 border-2 border-stark bg-cream shadow-brut-lg">
                {items.map(({ label, href, Icon }, i) => (
                  <a
                    key={label}
                    role="menuitem"
                    href={href}
                    onClick={(e) => {
                      setOpen(false)
                      if (href === '/' || href.startsWith('/tracker') || href.startsWith('/who-discharged')) {
                        e.preventDefault()
                        navigate(href)
                      } else if (href.startsWith('/#')) {
                        e.preventDefault()
                        navigate('/')
                        setTimeout(() => {
                          const target = document.getElementById(href.replace('/#', ''))
                          target?.scrollIntoView({ behavior: 'smooth' })
                        }, 100)
                      }
                    }}
                    className={`flex items-center justify-between px-4 py-3 font-mono text-[12px] font-bold uppercase tracking-[0.06em] text-stark transition-colors hover:bg-skyblue ${
                      i > 0 ? 'border-t-2 border-stark' : ''
                    }`}
                  >
                    {label} <Icon size={15} />
                  </a>
                ))}
              </div>
            )}
          </div>
        </div>
      </Container>
    </header>
  )
}
