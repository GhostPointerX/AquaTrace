import { useCallback, useEffect, useState } from 'react'
import { ArrowLeft, RefreshCw } from 'lucide-react'
import { navigate } from '../router'

// Same-origin by default: Vercel rewrites /live/* to the live_track_ship service,
// and the Vite dev server proxies /live to http://localhost:3001 (see vite.config.ts).
const LIVE_TRACK_ORIGIN = (
  (import.meta.env.VITE_SHIPTRACK_ORIGIN as string | undefined) || '/live'
).replace(/\/+$/, '')

export default function Tracker() {
  const [status, setStatus] = useState<'checking' | 'online' | 'offline'>('checking')
  const [reloadKey, setReloadKey] = useState(0)

  const checkServer = useCallback(async () => {
    setStatus('checking')
    try {
      const res = await fetch(`${LIVE_TRACK_ORIGIN}/api/v1/health`, { cache: 'no-store' })
      if (res.ok) {
        setStatus('online')
        return
      }
      setStatus('offline')
    } catch {
      setStatus('offline')
    }
  }, [])

  useEffect(() => {
    checkServer()
  }, [checkServer])

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.data === 'go-dashboard') {
        navigate('/')
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  return (
    <div className="fixed inset-0 overflow-hidden bg-white">
      <button
        type="button"
        onClick={() => navigate('/')}
        className="btn-brut fixed left-[72px] top-4 z-[9999] hidden items-center gap-1.5 bg-white px-3 py-2 font-mono text-[11px] font-bold uppercase tracking-wider text-stark md:flex"
      >
        <ArrowLeft size={14} strokeWidth={2.5} /> Dashboard
      </button>

      {status === 'offline' ? (
        <div className="flex h-screen w-screen flex-col items-center justify-center bg-cream p-6 text-center">
          <div className="card-3d max-w-md bg-white p-6">
            <h1 className="font-display text-xl font-extrabold uppercase text-stark">
              Live AIS Server Offline
            </h1>
            <p className="mt-2 font-sans text-sm text-slate">
              Could not connect to <code className="font-mono font-bold">{LIVE_TRACK_ORIGIN}</code>.
              Start <code className="font-mono font-bold">live_track_ship</code> (or run{' '}
              <code className="font-mono font-bold">start.bat</code>) and retry.
            </p>
            <div className="mt-5 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setReloadKey((k) => k + 1)
                  checkServer()
                }}
                className="btn-brut flex items-center gap-2 bg-skyblue px-4 py-2 font-mono text-xs font-bold uppercase text-stark"
              >
                <RefreshCw size={14} /> Retry Connection
              </button>
              <button
                type="button"
                onClick={() => navigate('/')}
                className="btn-brut flex items-center gap-2 bg-white px-4 py-2 font-mono text-xs font-bold uppercase text-stark"
              >
                <ArrowLeft size={14} /> Dashboard
              </button>
            </div>
          </div>
        </div>
      ) : (
        <iframe
          key={reloadKey}
          src={`${LIVE_TRACK_ORIGIN}/`}
          title="ShipTrack — Live AIS Vessel Tracker"
          allow="fullscreen"
          allowFullScreen
          className="block h-screen w-screen border-none"
        />
      )}
    </div>
  )
}
