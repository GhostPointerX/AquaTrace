import { useEffect, useRef, useState } from 'react'
import { Check, Download, X } from 'lucide-react'
import type { Vessel } from '../data'
import { MonoLabel } from './ui'

type DossierModalProps = {
  vessel: Vessel
  onClose: () => void
  sarAreaKm2?: number
  dischargeTime?: string
  isLive?: boolean
}

export function DossierModal({
  vessel,
  onClose,
  sarAreaKm2,
  dischargeTime,
  isLive = false,
}: DossierModalProps) {
  const closeRef = useRef<HTMLButtonElement>(null)
  const [exported, setExported] = useState(false)

  useEffect(() => {
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [onClose])

  const handleExport = () => {
    const payload = {
      generated_at: new Date().toISOString(),
      mode: isLive ? 'live-fastapi' : 'demo',
      sar_area_km2: sarAreaKm2 ?? 14.5,
      probable_discharge_time: dischargeTime ?? '03:45 UTC',
      vessel,
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `aquatrace-dossier-${vessel.mmsi || vessel.imo}.json`
    a.click()
    URL.revokeObjectURL(url)
    setExported(true)
  }

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-[rgba(17,17,17,0.84)]" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="dossier-title"
        className="animate-pop relative max-h-[90vh] w-full max-w-[760px] overflow-y-auto border-2 border-stark bg-cream p-6 shadow-brut-lg"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <span className="inline-block bg-darknavy px-2 py-[3px] font-mono text-[10px] font-bold uppercase tracking-[0.06em] text-skyblue">
              {isLive ? 'Live Forensic Dossier' : 'Demo Dossier'}
            </span>
            <h2 id="dossier-title" className="mt-2 font-display text-[24px] font-extrabold tracking-[-0.02em] text-stark">
              Incident Analysis Report {isLive ? `· MMSI ${vessel.mmsi}` : '#1734A'}
            </h2>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close dossier"
            className="flex h-9 w-9 shrink-0 items-center justify-center border-2 border-stark bg-stark text-cream transition-colors hover:bg-crimson"
          >
            <X size={18} />
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 border-2 border-stark bg-white sm:grid-cols-2">
          <div className="border-b-2 border-stark p-4 sm:border-r-2 sm:border-b-0">
            <MonoLabel>SAR Radar Extent</MonoLabel>
            <div className="mt-1.5 font-display text-[28px] font-extrabold text-stark">
              {(sarAreaKm2 ?? 14.5).toFixed(1)} <span className="font-mono text-[14px] text-skyblue">sq. km</span>
            </div>
            <p className="mt-1 font-mono text-[11px] text-[#4B5563]">
              {isLive
                ? 'Sentinel-1 GRD · Neeraksh U-Net Verified'
                : 'Sentinel-1A · VV backscatter dampening −8.2 dB'}
            </p>
          </div>
          <div className="p-4">
            <MonoLabel>Attributed Vessel</MonoLabel>
            <div className="mt-1.5 font-display text-[22px] font-bold text-darknavy">{vessel.name}</div>
            <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[11px] text-[#4B5563]">
              <span>MMSI {vessel.mmsi}</span>
              <span className={`border border-stark px-1.5 font-bold ${vessel.level === 'high' ? 'bg-crimson text-white' : vessel.level === 'med' ? 'bg-amber text-stark' : 'bg-muted text-stark'}`}>
                {vessel.confidence}% {vessel.status ?? 'Confidence'}
              </span>
            </div>
          </div>
        </div>

        {vessel.shapReasons && vessel.shapReasons.length > 0 && (
          <div className="mt-4 border-2 border-stark bg-white p-4">
            <MonoLabel>XGBoost + TreeSHAP Attribution Factors</MonoLabel>
            <div className="mt-3 space-y-2.5 font-mono text-[12px]">
              {vessel.shapReasons.map((r) => {
                const pos = r.shap_contrib >= 0
                const widthPct = Math.min(100, Math.max(6, Math.round(Math.abs(r.shap_contrib) * 22)))
                return (
                  <div key={r.feature}>
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-stark">{r.explanation}</span>
                      <span className={`font-bold ${pos ? 'text-crimson' : 'text-[#059669]'}`}>
                        {pos ? '+' : ''}
                        {r.shap_contrib.toFixed(3)}
                      </span>
                    </div>
                    <div className="mt-1 h-2 w-full border border-stark/30 bg-cream">
                      <div
                        className={`h-full ${pos ? 'bg-crimson' : 'bg-[#10B981]'}`}
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        <div className="mt-4 border-2 border-stark bg-white p-4">
          <MonoLabel>Trajectory Log</MonoLabel>
          <p className="mt-2 font-sans text-[14px] leading-[1.6] text-slate">
            Spatio-temporal back-projection of the slick drift model places the discharge origin at{' '}
            <b className="text-stark">{dischargeTime ?? '03:45 UTC'}</b>. AIS records show{' '}
            <b className="text-stark">{vessel.name}</b> ({vessel.type.toLowerCase()}) transiting the origin
            corridor
            {vessel.mahalanobisOrigin != null
              ? ` at Mahalanobis distance d_M = ${vessel.mahalanobisOrigin.toFixed(2)} (${vessel.slickDistKm?.toFixed(1) ?? '—'} km from current slick).`
              : ` at ${vessel.speed} kts, with ${vessel.windAlignment ?? 98}% wind drift alignment between the observed slick axis and the vessel's reported heading.`}
          </p>
          <ol className="mt-3 grid grid-cols-1 gap-1 border-t border-stark/20 pt-3 font-mono text-[11px] text-[#4B5563] sm:grid-cols-3">
            <li><b className="text-stark">{dischargeTime ? dischargeTime.slice(11, 16) : '03:45'}</b> · Origin back-projected</li>
            <li><b className="text-stark">SAR Pass</b> · Slick verified</li>
            <li><b className="text-stark">Ranked {vessel.rank}</b> · {vessel.confidence}% probability</li>
          </ol>
        </div>

        <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} className="btn-brut bg-white px-4 py-2.5 font-mono text-[12px] font-bold uppercase tracking-[0.06em] text-stark">
            Close Window
          </button>
          <button
            type="button"
            onClick={handleExport}
            className="btn-brut flex items-center justify-center gap-2 bg-skyblue px-4 py-2.5 font-mono text-[12px] font-bold uppercase tracking-[0.06em] text-stark"
          >
            {exported ? <Check size={15} /> : <Download size={15} />}
            {exported ? 'Dossier JSON Downloaded' : 'Export Dossier JSON'}
          </button>
        </div>
      </div>
    </div>
  )
}
