import { useMemo, useState, type FormEvent } from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  Download,
  FileCheck,
  FileText,
  Loader2,
  Play,
  RotateCcw,
  Scale,
  Search,
  ShieldAlert,
  Ship,
  Waves,
  X,
} from 'lucide-react'
import { Nav } from '../components/Nav'
import { Footer } from '../components/Footer'
import { DossierModal } from '../components/DossierModal'
import { Container, LiveDot, Badge, MonoLabel, type Level } from '../components/ui'
import { vessels as demoVessels, levelWord, type Vessel } from '../data'
import { analyzeROI, mapCandidateToVessel, type AnalyzeResponse } from '../api'
import { navigate } from '../router'

const cols = [
  'Rank',
  'Vessel / Flag',
  'IMO / MMSI',
  'Ship Type & Status',
  'Proximity (CPA / d_M)',
  'Transit Time',
  'Drift / SHAP',
  'Attribution Confidence',
  'Legal Dossier',
]

export default function WhoDischarged() {
  const [q, setQ] = useState('')
  const [filterLevel, setFilterLevel] = useState<Level | 'all'>('all')
  const [selectedVessel, setSelectedVessel] = useState<Vessel | null>(null)
  const [activeTab, setActiveTab] = useState<'matrix' | 'physics' | 'legal'>('matrix')

  // Live FastAPI ROI analysis state
  const [lat, setLat] = useState('14.30')
  const [lon, setLon] = useState('42.18')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [aisCsv, setAisCsv] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [liveResult, setLiveResult] = useState<AnalyzeResponse | null>(null)

  const activeVessels = useMemo<Vessel[]>(() => {
    if (!liveResult) return demoVessels
    if (!liveResult.is_oil_slick || !liveResult.candidates?.length) return []
    const dischargeTime = liveResult.hindcast?.probable_discharge_time
    return liveResult.candidates.map((c, i) => mapCandidateToVessel(c, i, dischargeTime))
  }, [liveResult])

  const filteredRows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return activeVessels.filter(
      (v) =>
        (filterLevel === 'all' || v.level === filterLevel) &&
        (!s ||
          v.name.toLowerCase().includes(s) ||
          v.imo.toLowerCase().includes(s) ||
          v.mmsi.includes(s) ||
          v.flag.toLowerCase().includes(s) ||
          v.type.toLowerCase().includes(s)),
    )
  }, [q, filterLevel, activeVessels])

  const topSuspect = activeVessels[0] ?? demoVessels[0]
  const isLive = liveResult !== null
  const sarAreaKm2 = liveResult?.sar_detection?.area_km2
  const dischargeTime = liveResult?.hindcast?.probable_discharge_time
  const spillAgeHrs = liveResult?.spill_age?.estimated_age_hours
  const centroid = liveResult?.sar_detection?.centroid

  const handleAnalyze = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    const parsedLat = Number(lat)
    const parsedLon = Number(lon)
    if (Number.isNaN(parsedLat) || Number.isNaN(parsedLon)) {
      setError('Enter valid numeric latitude and longitude coordinates.')
      return
    }

    setLoading(true)
    try {
      const res = await analyzeROI({
        lat: parsedLat,
        lon: parsedLon,
        start_date: startDate || undefined,
        end_date: endDate || undefined,
        ais_csv: aisCsv.trim() || undefined,
      })
      setLiveResult(res)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to connect to FastAPI backend on port 8000.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-cream font-sans text-stark flex flex-col">
      <Nav />

      {/* Breadcrumb & Case Ribbon */}
      <div className="border-b-2 border-stark bg-white px-4 py-3 shadow-[0_2px_0_#111111]">
        <Container className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="btn-brut flex items-center gap-1.5 bg-cream px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-stark"
            >
              <ArrowLeft size={14} /> Back to Dashboard
            </button>
            <div className="h-5 w-0.5 bg-stark/20 hidden sm:block" />
            <div className="flex items-center gap-2">
              <span className="font-mono text-[11px] font-bold uppercase text-darknavy">
                {isLive ? 'LIVE SAR + AIS PIPELINE' : 'INVESTIGATION CASE #1734A (DEMO)'}
              </span>
              <span className={`border border-stark px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-white ${isLive ? 'bg-[#059669]' : 'bg-crimson'}`}>
                {isLive ? 'FastAPI Connected' : 'MARPOL Annex I Violation'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="flex items-center gap-2 border-2 border-stark bg-cream px-3 py-1 font-mono text-[11px] font-bold uppercase tracking-[0.04em] text-darknavy shadow-brut">
              <LiveDot color={isLive && !liveResult.is_oil_slick ? '#10B981' : '#EF4444'} size={8} />
              {isLive
                ? liveResult.is_oil_slick
                  ? `${activeVessels.length} Candidate${activeVessels.length === 1 ? '' : 's'} Ranked`
                  : 'No Oil Slick Confirmed'
                : 'Attributed Suspect Identified'}
            </span>
            <button
              type="button"
              onClick={() => setSelectedVessel(topSuspect)}
              className="btn-brut flex items-center gap-1.5 bg-skyblue px-3 py-1 font-mono text-[11px] font-bold uppercase text-stark"
            >
              <Download size={13} /> Export Case Packet
            </button>
          </div>
        </Container>
      </div>

      <main className="flex-1 py-8">
        <Container className="space-y-8">
          {/* Live FastAPI Pipeline Trigger Bar */}
          <section className="card-3d bg-white p-4 sm:p-5">
            <form onSubmit={handleAnalyze} className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-darknavy">
                  <span className="bg-darknavy px-2 py-0.5 text-skyblue">POST /api/v1/analyze</span>
                  <span>Run Live CDSE Sentinel-1 → Neeraksh → Drift → XGBoost + TreeSHAP</span>
                </div>
                {isLive && (
                  <button
                    type="button"
                    onClick={() => {
                      setLiveResult(null)
                      setError(null)
                    }}
                    className="flex items-center gap-1 font-mono text-[11px] font-bold uppercase text-slate hover:text-stark"
                  >
                    <RotateCcw size={12} /> Reset to Demo
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
                <label className="block">
                  <span className="font-mono text-[10px] font-bold uppercase text-slate">Lat</span>
                  <input
                    value={lat}
                    onChange={(e) => setLat(e.target.value)}
                    placeholder="14.30"
                    className="mt-1 w-full border-2 border-stark bg-cream px-2.5 py-1.5 font-mono text-[12px] text-stark focus:bg-white focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="font-mono text-[10px] font-bold uppercase text-slate">Lon</span>
                  <input
                    value={lon}
                    onChange={(e) => setLon(e.target.value)}
                    placeholder="42.18"
                    className="mt-1 w-full border-2 border-stark bg-cream px-2.5 py-1.5 font-mono text-[12px] text-stark focus:bg-white focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="font-mono text-[10px] font-bold uppercase text-slate">Start (Optional)</span>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="mt-1 w-full border-2 border-stark bg-cream px-2 py-1.5 font-mono text-[12px] text-stark focus:bg-white focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="font-mono text-[10px] font-bold uppercase text-slate">End (Optional)</span>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="mt-1 w-full border-2 border-stark bg-cream px-2 py-1.5 font-mono text-[12px] text-stark focus:bg-white focus:outline-none"
                  />
                </label>
                <label className="block">
                  <span className="font-mono text-[10px] font-bold uppercase text-slate">AIS CSV (Optional)</span>
                  <input
                    value={aisCsv}
                    onChange={(e) => setAisCsv(e.target.value)}
                    placeholder="data/ais.csv"
                    className="mt-1 w-full border-2 border-stark bg-cream px-2.5 py-1.5 font-mono text-[12px] text-stark focus:bg-white focus:outline-none"
                  />
                </label>
                <div className="flex items-end">
                  <button
                    type="submit"
                    disabled={loading}
                    className="btn-brut flex w-full items-center justify-center gap-1.5 bg-skyblue px-3 py-2 font-mono text-[11px] font-bold uppercase text-stark disabled:opacity-60"
                  >
                    {loading ? <Loader2 size={14} className="animate-spin" /> : <Play size={13} />}
                    {loading ? 'Analyzing…' : 'Run Analysis'}
                  </button>
                </div>
              </div>

              {error && (
                <div className="flex items-center gap-2 border-2 border-stark bg-crimson/10 px-3 py-2 font-mono text-[12px] text-crimson">
                  <AlertTriangle size={15} className="shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {liveResult && !liveResult.is_oil_slick && (
                <div className="border-2 border-stark bg-[#10B981]/15 px-3 py-2 font-mono text-[12px] text-darknavy">
                  <b>Neeraksh U-Net Result:</b> {liveResult.message || 'No oil slick confirmed in the requested ROI.'}
                </div>
              )}
            </form>
          </section>

          {/* Hero Section */}
          <section className="card-3d bg-white p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-stark pb-4">
              <div className="flex items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-darknavy">
                <span className="bg-darknavy px-2.5 py-1 text-skyblue">Automated Attribution Engine</span>
                <span>— Spatio-Temporal Trajectory Back-Projection</span>
              </div>
              <span className="font-mono text-[12px] font-bold text-slate">
                Acquisition: {liveResult?.sar_metadata?.acquisition_time || '28 Nov 2026 · 04:32 UTC'}
              </span>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-[1.3fr_1fr] lg:items-center">
              <div>
                <h1 className="font-display text-[32px] font-extrabold uppercase leading-[1.1] tracking-tight text-stark sm:text-[44px]">
                  Who <span className="text-skyblue">Discharged</span>?
                </h1>
                <p className="mt-3 font-sans text-[15px] leading-[1.6] text-slate">
                  By matching Sentinel-1 Synthetic Aperture Radar (SAR) slick morphology against AIS trajectory interpolation,
                  AquaTrace calculates the precise discharge origin point and ranks vessels that transited the corridor.
                </p>

                <div className="mt-4 flex flex-wrap gap-2 font-mono text-[11px] font-bold text-darknavy">
                  <span className="border border-stark bg-cream px-2.5 py-1">
                    📍 Sector:{' '}
                    {centroid
                      ? `${centroid.lat.toFixed(3)}° N, ${centroid.lon.toFixed(3)}° E`
                      : 'Red Sea (14.3° N, 42.1° E)'}
                  </span>
                  <span className="border border-stark bg-cream px-2.5 py-1">
                    🛰️ {String(liveResult?.sar_metadata?.platform || 'Sentinel-1A C-band SAR')}
                  </span>
                  <span className="border border-stark bg-cream px-2.5 py-1">
                    🌊 Slick Area: {sarAreaKm2 != null ? `${sarAreaKm2.toFixed(2)} km²` : '14.5 km² (~42,000 L)'}
                  </span>
                  {spillAgeHrs != null && (
                    <span className="border border-stark bg-cream px-2.5 py-1">
                      ⏱️ Est. Spill Age: {spillAgeHrs.toFixed(1)} hrs
                    </span>
                  )}
                </div>
              </div>

              {/* Primary Suspect Card Spotlight */}
              <div className="border-2 border-stark bg-cream p-5 shadow-brut">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <MonoLabel>Primary Suspect Identified</MonoLabel>
                  <span className="border-2 border-stark bg-crimson px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-white">
                    {topSuspect.confidence}% Match Probability
                  </span>
                </div>
                <div className="mt-2 font-display text-[24px] sm:text-[26px] font-extrabold tracking-tight text-stark">
                  {topSuspect.name}
                </div>
                <div className="font-mono text-[12px] text-slate/90">
                  {topSuspect.flag} · IMO {topSuspect.imo} · MMSI {topSuspect.mmsi}
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2 border-t-2 border-stark pt-3 font-mono text-[11px]">
                  <div>
                    <span className="text-slate/70 block text-[10px]">CPA / ORIGIN d_M</span>
                    <b className="text-crimson text-[13px]">{topSuspect.cpa}</b>
                  </div>
                  <div>
                    <span className="text-slate/70 block text-[10px]">TIME OF TRANSIT</span>
                    <b className="text-stark text-[13px]">{topSuspect.tcpa}</b>
                  </div>
                  <div>
                    <span className="text-slate/70 block text-[10px]">PLUME ALIGNMENT</span>
                    <b className="text-skyblue text-[13px]">{topSuspect.windAlignment}%</b>
                  </div>
                  <div>
                    <span className="text-slate/70 block text-[10px]">STATUS</span>
                    <b className="text-stark text-[11px]">{topSuspect.ballastStatus}</b>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedVessel(topSuspect)}
                  className="btn-brut mt-4 flex w-full items-center justify-center gap-2 bg-darknavy py-2.5 font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-skyblue"
                >
                  <FileText size={15} /> View Full Legal Evidence Dossier
                </button>
              </div>
            </div>
          </section>

          {/* Interactive Navigation Tabs */}
          <div className="flex flex-col sm:flex-row border-2 border-stark bg-white shadow-brut">
            <button
              type="button"
              onClick={() => setActiveTab('matrix')}
              className={`flex-1 py-3.5 px-4 font-mono text-[12px] font-bold uppercase tracking-[0.06em] transition-colors border-b-2 sm:border-b-0 sm:border-r-2 border-stark flex items-center justify-center gap-2 ${
                activeTab === 'matrix' ? 'bg-skyblue text-stark' : 'bg-white text-slate hover:bg-cream'
              }`}
            >
              <Ship size={16} /> 1. Suspect Trajectory Matrix
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('physics')}
              className={`flex-1 py-3.5 px-4 font-mono text-[12px] font-bold uppercase tracking-[0.06em] transition-colors border-b-2 sm:border-b-0 sm:border-r-2 border-stark flex items-center justify-center gap-2 ${
                activeTab === 'physics' ? 'bg-skyblue text-stark' : 'bg-white text-slate hover:bg-cream'
              }`}
            >
              <Waves size={16} /> 2. Plume Drift &amp; Hydrodynamic Model
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('legal')}
              className={`flex-1 py-3.5 px-4 font-mono text-[12px] font-bold uppercase tracking-[0.06em] transition-colors flex items-center justify-center gap-2 ${
                activeTab === 'legal' ? 'bg-skyblue text-stark' : 'bg-white text-slate hover:bg-cream'
              }`}
            >
              <Scale size={16} /> 3. MARPOL Compliance &amp; Enforcement
            </button>
          </div>

          {/* TAB 1: Correlated Vessel Matrix */}
          {activeTab === 'matrix' && (
            <section className="card-3d bg-white p-4 sm:p-6">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between border-b-2 border-stark pb-4">
                <div>
                  <h2 className="font-display text-[20px] sm:text-[22px] font-bold uppercase tracking-tight text-stark">
                    Correlated Vessel Attribution Rankings
                  </h2>
                  <p className="mt-1 font-mono text-[12px] text-slate">
                    {isLive
                      ? 'Live XGBoost + TreeSHAP vessel scores from the Dąbrowska back-projected origin window.'
                      : 'All vessels transiting within 15 NM of the discharge polygon during the 2-hour back-projection window.'}
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row gap-2 w-full lg:w-auto">
                  <div className="flex items-center gap-2 border-2 border-stark bg-cream px-3 py-2 focus-within:bg-white shadow-[2px_2px_0_#111111] w-full sm:w-64">
                    <Search size={14} className="shrink-0 text-stark" />
                    <input
                      value={q}
                      onChange={(e) => setQ(e.target.value)}
                      placeholder="Search Vessel, IMO, MMSI..."
                      className="bg-transparent font-mono text-[12px] text-stark outline-none placeholder:text-slate/60 w-full"
                    />
                    {q && (
                      <button type="button" onClick={() => setQ('')} className="text-stark/60 hover:text-stark">
                        <X size={14} />
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-4 sm:flex border-2 border-stark bg-white font-mono text-[11px] font-bold shadow-[2px_2px_0_#111111]">
                    {(['all', 'high', 'med', 'low'] as const).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setFilterLevel(lvl)}
                        className={`px-3 py-2 uppercase transition-colors ${
                          filterLevel === lvl ? 'bg-darknavy text-skyblue' : 'text-slate hover:bg-cream'
                        }`}
                      >
                        {lvl}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Mobile Interactive Cards (< md) */}
              <div className="mt-5 space-y-3 md:hidden">
                {filteredRows.map((v) => {
                  const isTop = v.rank === '#01'
                  return (
                    <div
                      key={`${v.mmsi}-${v.rank}`}
                      onClick={() => setSelectedVessel(v)}
                      className={`border-2 border-stark p-4 shadow-brut active:translate-y-0.5 transition-transform cursor-pointer ${
                        isTop ? 'bg-crimson/5' : 'bg-cream'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[12px] font-bold text-stark">{v.rank}</span>
                            <b className="font-display text-[16px] text-darknavy">{v.name}</b>
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] text-slate">
                            {v.flag} · MMSI {v.mmsi}
                          </div>
                        </div>
                        <Badge level={v.level}>{v.confidence}% {v.status ?? levelWord[v.level]}</Badge>
                      </div>

                      <div className="mt-2 h-2 w-full border border-stark bg-white">
                        <div
                          className={`h-full ${
                            v.level === 'high' ? 'bg-crimson' : v.level === 'med' ? 'bg-amber' : 'bg-stark'
                          }`}
                          style={{ width: `${v.confidence}%` }}
                        />
                      </div>

                      <div className="mt-3 grid grid-cols-2 gap-2 border-t border-stark/20 pt-2.5 font-mono text-[11px]">
                        <div>
                          <span className="text-slate/70 block text-[9px]">SHIP TYPE</span>
                          <span className="text-stark font-bold">{v.type}</span>
                        </div>
                        <div>
                          <span className="text-slate/70 block text-[9px]">PROXIMITY (CPA)</span>
                          <span className="text-darknavy font-bold">{v.cpa}</span>
                        </div>
                        <div>
                          <span className="text-slate/70 block text-[9px]">TRANSIT TIME</span>
                          <span className="text-skyblue font-bold">{v.tcpa}</span>
                        </div>
                        <div>
                          <span className="text-slate/70 block text-[9px]">STATUS</span>
                          <span className="text-stark">{v.ballastStatus}</span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          setSelectedVessel(v)
                        }}
                        className={`btn-brut mt-3 flex w-full items-center justify-center gap-2 py-2 font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-stark ${
                          isTop ? 'bg-skyblue' : 'bg-white'
                        }`}
                      >
                        <FileText size={14} /> Inspect Legal Dossier
                      </button>
                    </div>
                  )
                })}
                {filteredRows.length === 0 && (
                  <div className="border-2 border-stark bg-cream p-6 text-center font-mono text-[12px] text-slate">
                    {q ? `No correlated vessels match “${q}”` : 'No candidate vessels found in the backtracked origin window.'}
                  </div>
                )}
              </div>

              {/* Desktop Matrix Table (>= md) */}
              <div className="mt-6 hidden overflow-x-auto md:block">
                <table className="w-full min-w-[960px] border-collapse font-mono text-[12px] text-slate">
                  <thead>
                    <tr className="bg-darknavy text-cream">
                      {cols.map((c) => (
                        <th
                          key={c}
                          className="border-2 border-stark px-3 py-3 text-left text-[11px] font-bold uppercase tracking-[0.06em]"
                        >
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRows.map((v) => {
                      const isTop = v.rank === '#01'
                      return (
                        <tr
                          key={`${v.mmsi}-${v.rank}`}
                          className={`border-2 border-stark transition-colors ${
                            isTop ? 'bg-crimson/5 hover:bg-crimson/10 font-medium' : 'hover:bg-cream'
                          }`}
                        >
                          <td className="px-3 py-3.5 font-bold text-stark">{v.rank}</td>
                          <td className="px-3 py-3.5 whitespace-nowrap">
                            <b className="font-display text-[14px] text-darknavy block leading-tight">
                              {v.name}
                            </b>
                            <span className="text-[11px] text-slate/80">{v.flag}</span>
                          </td>
                          <td className="px-3 py-3.5 whitespace-nowrap tabular-nums">
                            {v.imo} / {v.mmsi}
                          </td>
                          <td className="px-3 py-3.5 whitespace-nowrap">
                            <span className="text-stark block">{v.type}</span>
                            <span className="text-[10px] text-slate/80">{v.ballastStatus}</span>
                          </td>
                          <td className="px-3 py-3.5 whitespace-nowrap font-bold text-darknavy tabular-nums">
                            {v.cpa}
                          </td>
                          <td className="px-3 py-3.5 whitespace-nowrap tabular-nums text-stark">
                            {v.tcpa}
                          </td>
                          <td className="px-3 py-3.5 tabular-nums">
                            {v.shapReasons && v.shapReasons.length > 0 ? (
                              <div className="max-w-[210px] space-y-1 text-[10px]">
                                {v.shapReasons.slice(0, 2).map((r) => (
                                  <div key={r.feature} className="flex items-center justify-between gap-2">
                                    <span className="truncate text-stark" title={r.explanation}>
                                      {r.explanation}
                                    </span>
                                    <span className={`font-bold ${r.shap_contrib >= 0 ? 'text-crimson' : 'text-[#059669]'}`}>
                                      {r.shap_contrib >= 0 ? '+' : ''}
                                      {r.shap_contrib.toFixed(2)}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <span className="font-bold text-skyblue">{v.windAlignment}%</span>
                            )}
                          </td>
                          <td className="px-3 py-3.5 whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              <Badge level={v.level}>{v.confidence}% {v.status ?? levelWord[v.level]}</Badge>
                              <div className="w-16 h-2 border border-stark bg-cream hidden sm:block">
                                <div
                                  className={`h-full ${
                                    v.level === 'high' ? 'bg-crimson' : v.level === 'med' ? 'bg-amber' : 'bg-stark'
                                  }`}
                                  style={{ width: `${v.confidence}%` }}
                                />
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-3.5 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setSelectedVessel(v)}
                              className={`btn-brut px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.06em] text-stark flex items-center gap-1.5 ${
                                isTop ? 'bg-skyblue' : 'bg-cream hover:bg-white'
                              }`}
                            >
                              <FileText size={12} /> Dossier
                            </button>
                          </td>
                        </tr>
                      )
                    })}

                    {filteredRows.length === 0 && (
                      <tr>
                        <td colSpan={cols.length} className="px-4 py-8 text-center font-mono text-slate">
                          {q ? `No correlated vessels match “${q}”` : 'No candidate vessels found in the backtracked origin window.'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* TAB 2: Hydrodynamic Plume Modeling */}
          {activeTab === 'physics' && (
            <section className="space-y-6">
              <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                <div className="card-3d bg-white p-6 lg:col-span-2">
                  <div className="flex items-center justify-between border-b-2 border-stark pb-3">
                    <h3 className="font-display text-[20px] font-bold uppercase text-stark">
                      Plume Drift Back-Projection Timeline
                    </h3>
                    <span className="border border-stark bg-darknavy px-2 py-0.5 font-mono text-[10px] font-bold text-skyblue">
                      Dąbrowska Semi-Markov Model
                    </span>
                  </div>

                  <div className="mt-5 space-y-4 font-mono text-[12px]">
                    <div className="border-l-4 border-l-crimson bg-cream p-3 shadow-sm">
                      <div className="flex justify-between items-center text-stark font-bold">
                        <span>{dischargeTime || '03:45 UTC'} — DISCHARGE ORIGIN TIMESTAMP</span>
                        <span className="text-crimson">
                          {spillAgeHrs != null ? `T - ${spillAgeHrs.toFixed(1)} HRS` : 'T - 47 MIN'}
                        </span>
                      </div>
                      <p className="mt-1 font-sans text-slate text-[13px]">
                        Hydrodynamic back-projection of wind and surface currents places the discharge origin at{' '}
                        <b>
                          {liveResult?.hindcast?.origin_ellipse?.center_lat != null
                            ? `${liveResult.hindcast.origin_ellipse.center_lat.toFixed(3)}° N, ${liveResult.hindcast.origin_ellipse.center_lon?.toFixed(3)}° E`
                            : '14.32° N, 42.14° E'}
                        </b>
                        . <b>{topSuspect.name}</b> is the highest-ranked vessel in the origin corridor.
                      </p>
                    </div>

                    <div className="border-l-4 border-l-amber bg-cream p-3 shadow-sm">
                      <div className="flex justify-between items-center text-stark font-bold">
                        <span>AIS CORRIDOR SEARCH WINDOW</span>
                        <span className="text-amber">
                          {liveResult?.hindcast?.ais_search_window?.radius_km != null
                            ? `R = ${liveResult.hindcast.ais_search_window.radius_km.toFixed(1)} KM`
                            : '15 NM RADIUS'}
                        </span>
                      </div>
                      <p className="mt-1 font-sans text-slate text-[13px]">
                        SQLite / CSV AIS tracks intersecting the 95% confidence origin ellipse are extracted and scored across 12 kinematic &amp; hydrodynamic features.
                      </p>
                    </div>

                    <div className="border-l-4 border-l-[#059669] bg-cream p-3 shadow-sm">
                      <div className="flex justify-between items-center text-stark font-bold">
                        <span>{liveResult?.sar_metadata?.acquisition_time || '04:32 UTC'} — SENTINEL-1 SAR ACQUISITION</span>
                        <span className="text-[#059669]">ACQUISITION PASS</span>
                      </div>
                      <p className="mt-1 font-sans text-slate text-[13px]">
                        Neeraksh U-Net verified mineral oil surface film covering{' '}
                        <b>{sarAreaKm2 != null ? `${sarAreaKm2.toFixed(2)} sq. km` : '14.5 sq. km'}</b>.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="card-3d bg-white p-6 space-y-4">
                  <div className="border-b-2 border-stark pb-2 font-display text-[18px] font-bold uppercase text-stark">
                    Metocean Variables
                  </div>
                  <div className="space-y-3 font-mono text-[12px]">
                    <div className="border border-stark p-3 bg-cream">
                      <span className="text-slate/70 block text-[10px] uppercase font-bold">Surface Current Vector</span>
                      <b className="text-stark text-[14px]">1.8 kts @ 142° SE</b>
                      <p className="mt-1 text-[11px] text-slate">Open-Meteo Marine calibration</p>
                    </div>
                    <div className="border border-stark p-3 bg-cream">
                      <span className="text-slate/70 block text-[10px] uppercase font-bold">Wind Drift Forcing</span>
                      <b className="text-stark text-[14px]">14 kts @ 320° NW</b>
                      <p className="mt-1 text-[11px] text-slate">Leeway coefficient: 3.2%</p>
                    </div>
                    <div className="border border-stark p-3 bg-cream">
                      <span className="text-slate/70 block text-[10px] uppercase font-bold">Hydro-Meteorological State</span>
                      <b className="text-stark text-[14px]">
                        Sea State {liveResult?.hindcast?.origin_ellipse?.sea_state_k ?? 3}
                      </b>
                      <p className="mt-1 text-[11px] text-slate">Optimal SAR slick detection window</p>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* TAB 3: MARPOL Regulatory Compliance & Legal Case */}
          {activeTab === 'legal' && (
            <section className="card-3d bg-white p-6 sm:p-8 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-stark pb-4">
                <div>
                  <h3 className="font-display text-[22px] font-bold uppercase text-stark">
                    MARPOL 73/78 Annex I Compliance Audit
                  </h3>
                  <p className="mt-1 font-mono text-[12px] text-slate">
                    International Maritime Organization (IMO) Environmental Enforcement Dossier
                  </p>
                </div>
                <span className="border-2 border-stark bg-crimson px-3 py-1 font-mono text-[11px] font-bold uppercase text-white shadow-brut">
                  Actionable Evidence Packet
                </span>
              </div>

              <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
                <div className="border-2 border-stark bg-cream p-4 shadow-brut">
                  <div className="flex items-center gap-2 font-display text-[16px] font-bold text-darknavy">
                    <ShieldAlert size={18} className="text-crimson" /> Regulation 15 Breach
                  </div>
                  <p className="mt-2 font-sans text-[13px] text-slate leading-[1.6]">
                    Discharge of oil or oily mixtures into the sea from any oil tanker within 50 nautical miles from land is strictly prohibited. Observed slick extent exceeds permissible effluent limits.
                  </p>
                </div>

                <div className="border-2 border-stark bg-cream p-4 shadow-brut">
                  <div className="flex items-center gap-2 font-display text-[16px] font-bold text-darknavy">
                    <Scale size={18} className="text-skyblue" /> Coastal State Jurisdiction
                  </div>
                  <p className="mt-2 font-sans text-[13px] text-slate leading-[1.6]">
                    Evidence dossier formatted for submission to regional port state control inspectors with calibrated SAR detection geometry and AIS trajectory logs.
                  </p>
                </div>

                <div className="border-2 border-stark bg-cream p-4 shadow-brut">
                  <div className="flex items-center gap-2 font-display text-[16px] font-bold text-darknavy">
                    <FileCheck size={18} className="text-[#059669]" /> Flag State Notification
                  </div>
                  <p className="mt-2 font-sans text-[13px] text-slate leading-[1.6]">
                    Primary target <b>{topSuspect.name}</b> (MMSI {topSuspect.mmsi}). Certified SAR attribution logs and TreeSHAP forensic evidence ready for export.
                  </p>
                </div>
              </div>

              <div className="border-2 border-stark bg-darknavy p-5 text-cream flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="font-display text-[18px] font-bold text-white">
                    Official Evidentiary Audit Package
                  </div>
                  <p className="mt-1 font-mono text-[12px] text-cream/70">
                    Includes Sentinel-1 calibrated radar metadata, spatio-temporal back-projection outputs, and XGBoost + TreeSHAP vessel scores.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedVessel(topSuspect)}
                  className="btn-brut flex items-center gap-2 bg-skyblue px-4 py-2 font-mono text-[12px] font-bold uppercase text-stark"
                >
                  <Download size={15} /> Download Signed Legal Packet
                </button>
              </div>
            </section>
          )}
        </Container>
      </main>

      <Footer />

      {/* Legal Dossier Modal */}
      {selectedVessel && (
        <DossierModal
          vessel={selectedVessel}
          onClose={() => setSelectedVessel(null)}
          sarAreaKm2={sarAreaKm2}
          dischargeTime={dischargeTime}
          isLive={isLive}
        />
      )}
    </div>
  )
}
