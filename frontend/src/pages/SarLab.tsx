import { useState, type FormEvent } from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Compass,
  FileDown,
  Loader2,
  Play,
  ShieldCheck,
  Upload,
} from 'lucide-react'
import { Nav } from '../components/Nav'
import { Footer } from '../components/Footer'
import { Container } from '../components/ui'
import { downloadForensicPdf, inspectSarImage, type InspectImageResponse } from '../api'
import { navigate } from '../router'

export default function SarLab() {
  const [file, setFile] = useState<File | null>(null)
  const [lat, setLat] = useState('43.20')
  const [lon, setLon] = useState('9.30')
  const [loading, setLoading] = useState(false)
  const [pdfLoading, setPdfLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<InspectImageResponse | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!file) {
      setError('Please select a satellite SAR image (.tif, .tiff, .png, .jpg, or .npy) first.')
      return
    }
    setError(null)
    setLoading(true)
    try {
      const res = await inspectSarImage({
        file,
        lat,
        lon,
        forecast_hours: 48,
      })
      setResult(res)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reach FastAPI backend on port 8000.')
    } finally {
      setLoading(false)
    }
  }

  const handleDownloadPdf = async () => {
    if (!file) return
    setPdfLoading(true)
    setError(null)
    try {
      const blob = await downloadForensicPdf({
        file,
        lat,
        lon,
        forecast_hours: 48,
      })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `AquaTrace_Forensic_${file.name.replace(/\W+/g, '_')}.pdf`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF download failed.')
    } finally {
      setPdfLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-cream font-sans text-stark flex flex-col">
      <Nav />

      <div className="border-b-2 border-stark bg-white px-4 py-3 shadow-[0_2px_0_#111111]">
        <Container className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="btn-brut flex items-center gap-1.5 bg-cream px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.06em] text-stark"
            >
              <ArrowLeft size={14} /> Dashboard
            </button>
            <span className="font-mono text-[12px] font-bold uppercase text-darknavy">
              SAR Image Lab · 3-Position Forensic PDF &amp; Look-Alike Test
            </span>
          </div>

          {result && (
            <button
              type="button"
              disabled={pdfLoading}
              onClick={handleDownloadPdf}
              className="btn-brut flex items-center gap-2 bg-skyblue px-4 py-1.5 font-mono text-[11px] font-bold uppercase text-stark disabled:opacity-60"
            >
              {pdfLoading ? <Loader2 size={14} className="animate-spin" /> : <FileDown size={14} />}
              {pdfLoading ? 'Generating PDF…' : 'Download Forensic PDF'}
            </button>
          )}
        </Container>
      </div>

      <main className="flex-1 py-8">
        <Container className="space-y-6">
          {/* Satellite Image Upload & Inspection Form */}
          <section className="card-3d bg-white p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h1 className="font-display text-[22px] font-extrabold text-stark">
                Satellite SAR Oil Slick Inspection &amp; 3-Position Forensic Report
              </h1>
              <span className="border border-stark bg-cream px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-darknavy">
                Neeraksh U-Net + Dąbrowska Drift
              </span>
            </div>

            <form onSubmit={handleSubmit}>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-end">
                <label className="block sm:col-span-5">
                  <span className="font-mono text-[10px] font-bold uppercase text-slate">
                    Upload Satellite SAR Image (.tif / .tiff / .png / .jpg / .npy)
                  </span>
                  <div className="mt-1 flex items-center gap-2 border-2 border-stark bg-cream px-3 py-1.5">
                    <Upload size={14} className="shrink-0 text-darknavy" />
                    <input
                      type="file"
                      accept=".png,.jpg,.jpeg,.tif,.tiff,.npy"
                      onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                      className="w-full font-mono text-[11px] text-stark"
                    />
                  </div>
                </label>

                <label className="block sm:col-span-2">
                  <span className="font-mono text-[10px] font-bold uppercase text-slate">Lat (°N)</span>
                  <input
                    value={lat}
                    onChange={(e) => setLat(e.target.value)}
                    className="mt-1 w-full border-2 border-stark bg-cream px-2.5 py-1.5 font-mono text-[12px]"
                  />
                </label>

                <label className="block sm:col-span-2">
                  <span className="font-mono text-[10px] font-bold uppercase text-slate">Lon (°E)</span>
                  <input
                    value={lon}
                    onChange={(e) => setLon(e.target.value)}
                    className="mt-1 w-full border-2 border-stark bg-cream px-2.5 py-1.5 font-mono text-[12px]"
                  />
                </label>

                <div className="sm:col-span-3">
                  <button
                    type="submit"
                    disabled={loading}
                    className="btn-brut flex w-full items-center justify-center gap-2 bg-skyblue px-4 py-2 font-mono text-[11px] font-bold uppercase text-stark disabled:opacity-60"
                  >
                    {loading ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
                    {loading ? 'Running Model…' : 'Inspect & Map'}
                  </button>
                </div>
              </div>
            </form>

            {error && (
              <div className="mt-4 flex items-center gap-2 border-2 border-stark bg-crimson/10 px-3 py-2 font-mono text-[12px] text-crimson">
                <AlertTriangle size={15} />
                <span>{error}</span>
              </div>
            )}
          </section>

          {/* 3. Results Section */}
          {result && (
            <>
              {/* Verdict Banner */}
              <section
                className={`card-3d flex flex-wrap items-center justify-between gap-4 p-5 ${
                  result.is_oil_slick ? 'bg-[#FEF2F2]' : 'bg-[#F0FDF4]'
                }`}
              >
                <div className="flex items-start gap-3">
                  {result.is_oil_slick ? (
                    <AlertTriangle size={26} className="mt-0.5 shrink-0 text-crimson" />
                  ) : (
                    <ShieldCheck size={26} className="mt-0.5 shrink-0 text-[#15803D]" />
                  )}
                  <div>
                    <div
                      className={`font-mono text-[13px] font-extrabold uppercase ${
                        result.is_oil_slick ? 'text-crimson' : 'text-[#15803D]'
                      }`}
                    >
                      {result.verdict}
                    </div>
                    <p className="mt-1 text-[13px] text-stark">{result.message}</p>
                    <p className="mt-1 font-mono text-[11px] text-slate">
                      Max Pixel Probability: <b>{result.prob_max.toFixed(4)}</b> (Threshold ≥ 0.5000) · Case:{' '}
                      {result.case_name}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={pdfLoading}
                  onClick={handleDownloadPdf}
                  className="btn-brut flex items-center gap-2 bg-darknavy px-4 py-2 font-mono text-[11px] font-bold uppercase text-cream disabled:opacity-60"
                >
                  {pdfLoading ? <Loader2 size={14} className="animate-spin" /> : <FileDown size={14} />}
                  {pdfLoading ? 'Building PDF…' : 'Download 2-Page Forensic PDF'}
                </button>
              </section>

              {/* 3-Position Cards (Previous / Current [RED] / Future) */}
              {result.is_oil_slick && result.positions && (
                <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <div className="card-3d border-l-8 border-l-[#D97706] bg-white p-4">
                    <div className="flex items-center justify-between font-mono text-[10px] font-bold uppercase text-[#B45309]">
                      <span>1. Previous Position (Origin t0)</span>
                      <Compass size={14} />
                    </div>
                    <div className="mt-2 font-mono text-[16px] font-extrabold text-stark">
                      {result.positions.previous?.lat.toFixed(4)}°N, {result.positions.previous?.lon.toFixed(4)}°E
                    </div>
                    <p className="mt-1 font-mono text-[11px] text-slate">
                      Est. −{result.positions.previous?.age_hours}h earlier · Sea State k=
                      {result.positions.previous?.sea_state_k}
                    </p>
                    <p className="mt-1 font-mono text-[10px] font-bold text-[#B45309]">
                      Amber Dashed 95% Origin Ellipse
                    </p>
                  </div>

                  <div className="card-3d border-l-8 border-l-crimson bg-[#FEF2F2] p-4">
                    <div className="flex items-center justify-between font-mono text-[10px] font-bold uppercase text-crimson">
                      <span>2. Current Position (SAR Slick)</span>
                      <CheckCircle2 size={14} />
                    </div>
                    <div className="mt-2 font-mono text-[16px] font-extrabold text-stark">
                      {result.positions.current?.lat.toFixed(4)}°N, {result.positions.current?.lon.toFixed(4)}°E
                    </div>
                    <p className="mt-1 font-mono text-[11px] text-slate">
                      Area: <b>{result.detection.area_km2.toFixed(2)} km²</b> · Conf:{' '}
                      <b>{(result.detection.confidence * 100).toFixed(1)}%</b>
                    </p>
                    <p className="mt-1 font-mono text-[10px] font-bold text-crimson">
                      BOLD SOLID RED BOUNDARY
                    </p>
                  </div>

                  <div className="card-3d border-l-8 border-l-[#0284C7] bg-white p-4">
                    <div className="flex items-center justify-between font-mono text-[10px] font-bold uppercase text-[#0284C7]">
                      <span>3. Future Position (+{result.positions.future?.horizon_hours}h)</span>
                      <Compass size={14} />
                    </div>
                    <div className="mt-2 font-mono text-[16px] font-extrabold text-stark">
                      {result.positions.future?.lat.toFixed(4)}°N, {result.positions.future?.lon.toFixed(4)}°E
                    </div>
                    <p className="mt-1 font-mono text-[11px] text-slate">
                      Dąbrowska Semi-Markov Forecast · Wind {result.positions.future?.wind_speed_ms ?? '—'} m/s
                    </p>
                    <p className="mt-1 font-mono text-[10px] font-bold text-[#0284C7]">
                      Blue Dash-Dot Forecast Boundary
                    </p>
                  </div>
                </section>
              )}

              {/* 3-Position Annotated Map */}
              {result.trajectory_map_png_b64 && (
                <section className="card-3d bg-white p-4">
                  <h2 className="mb-3 font-mono text-[12px] font-bold uppercase text-darknavy">
                    3-Position Forensic Map (Previous → Current Red Boundary → Future +48h)
                  </h2>
                  <img
                    src={`data:image/png;base64,${result.trajectory_map_png_b64}`}
                    alt="3-position oil slick map"
                    className="w-full border-2 border-stark"
                  />
                </section>
              )}

              {/* SAR Triptych */}
              <section className="card-3d bg-white p-4">
                <h2 className="mb-3 font-mono text-[12px] font-bold uppercase text-darknavy">
                  SAR Input → Neeraksh U-Net Probability → Red-Boundary Decision
                </h2>
                <img
                  src={`data:image/png;base64,${result.triptych_png_b64}`}
                  alt="SAR inspection triptych"
                  className="w-full border-2 border-stark"
                />
              </section>
            </>
          )}
        </Container>
      </main>
      <Footer />
    </div>
  )
}
