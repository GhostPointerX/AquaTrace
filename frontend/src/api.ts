import type { ShapReason, Vessel } from './data'
import type { Level } from './components/ui'

// Same-origin by default: Vercel rewrites /api/* to the FastAPI service, and the
// Vite dev server proxies /api/v1 to http://localhost:8000 (see vite.config.ts).
export const FASTAPI_BASE_URL = import.meta.env.VITE_FASTAPI_URL || '/api/v1'

export type BackendHealth = {
  status: string
  ais_db_exists: boolean
  model_exists: boolean
}

export type AnalyzeRequest = {
  bbox?: [number, number, number, number]
  lat?: number
  lon?: number
  start_date?: string
  end_date?: string
  ais_csv?: string
  forecast_hours?: number
}

export type ApiCandidate = {
  rank?: number
  mmsi: string
  vessel_name: string
  vessel_type?: string
  culprit_probability_pct: number
  status: 'SUSPECT' | 'CLEARED'
  min_mahalanobis_to_origin?: number
  min_dist_to_current_slick_km?: number
  shap_reasons?: ShapReason[]
  features?: Record<string, number>
}

export type AnalyzeResponse = {
  is_oil_slick: boolean
  message?: string
  sar_metadata?: {
    acquisition_time?: string
    scene_id?: string
    platform?: string
    [key: string]: unknown
  }
  sar_detection?: {
    is_oil_slick: boolean
    area_km2?: number
    elongation_ratio?: number
    centroid?: { lat: number; lon: number }
    reason?: string
    [key: string]: unknown
  }
  spill_age?: {
    estimated_age_hours?: number
    sea_state_k?: number
    [key: string]: unknown
  }
  hindcast?: {
    probable_discharge_time?: string
    origin_ellipse?: {
      center_lat?: number
      center_lon?: number
      semi_major_km?: number
      semi_minor_km?: number
      sea_state_k?: number
      [key: string]: unknown
    }
    ais_search_window?: {
      center_lat?: number
      center_lon?: number
      radius_km?: number
      time_start?: string
      time_end?: string
    }
    backtrack_path?: Array<{
      lat: number
      lon: number
      thickness_mm?: number
      timestamp?: string
    }>
  }
  candidate_count?: number
  candidates?: ApiCandidate[]
}

export async function fetchBackendHealth(): Promise<BackendHealth> {
  const res = await fetch(`${FASTAPI_BASE_URL}/health`)
  if (!res.ok) throw new Error(`Health check failed: HTTP ${res.status}`)
  return res.json()
}

export async function analyzeROI(params: AnalyzeRequest): Promise<AnalyzeResponse> {
  const res = await fetch(`${FASTAPI_BASE_URL}/analyze`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  })
  if (!res.ok) {
    let detail = `HTTP ${res.status}`
    try {
      const json = await res.json()
      if (json?.detail) detail = String(json.detail)
    } catch {
      const text = await res.text().catch(() => '')
      if (text) detail = text
    }
    throw new Error(detail)
  }
  return res.json()
}

function scoreToLevel(probPct: number): Level {
  if (probPct >= 70) return 'high'
  if (probPct >= 40) return 'med'
  return 'low'
}

export function mapCandidateToVessel(c: ApiCandidate, idx: number, dischargeTime?: string): Vessel {
  const prob = Math.round(c.culprit_probability_pct ?? 0)
  const rankNum = c.rank ?? idx + 1
  const distKm = c.min_dist_to_current_slick_km
  const distNm = distKm != null ? `${(distKm / 1.852).toFixed(1)} NM` : '—'
  const mahalanobis = c.min_mahalanobis_to_origin
  const speedDrop = c.features?.speed_drop_ratio
  const timeOffset = c.features?.time_offset_from_discharge_hrs

  return {
    rank: `#${String(rankNum).padStart(2, '0')}`,
    name: c.vessel_name || `MMSI-${c.mmsi}`,
    imo: 'AIS-ONLY',
    mmsi: String(c.mmsi),
    flag: 'AIS Track',
    pos: distKm != null ? `${distKm.toFixed(1)} km to slick` : 'Origin Corridor',
    speed: speedDrop != null ? `${(speedDrop * 12).toFixed(1)}` : '—',
    confidence: prob,
    level: scoreToLevel(prob),
    type: c.vessel_type || 'Unknown Vessel',
    cpa: mahalanobis != null ? `d_M ${mahalanobis.toFixed(2)} (${distNm})` : distNm,
    tcpa:
      timeOffset != null
        ? `${timeOffset >= 0 ? '+' : ''}${timeOffset.toFixed(1)}h vs origin`
        : dischargeTime
        ? dischargeTime.slice(11, 16) + ' UTC'
        : '—',
    windAlignment: Math.max(0, Math.min(100, prob)),
    ballastStatus: c.status === 'SUSPECT' ? 'Flagged Suspect' : 'Cleared Nearby',
    status: c.status,
    mahalanobisOrigin: mahalanobis,
    slickDistKm: distKm,
    shapReasons: c.shap_reasons ?? [],
  }
}

export type InspectImageResponse = {
  case_name: string
  is_oil_slick: boolean
  false_alarm_rejected: boolean
  verdict: string
  message: string
  detect_time: string
  bbox: [number, number, number, number]
  detection: {
    is_oil_slick: boolean
    area_km2: number
    confidence: number
    elongation_ratio: number
    centroid?: { lat: number; lon: number } | null
    reason?: string
  }
  prob_max: number
  positions?: {
    previous?: {
      lat: number
      lon: number
      timestamp: string
      age_hours: number
      sea_state_k: number
    }
    current?: {
      lat: number
      lon: number
      timestamp: string
      area_km2: number
    }
    future?: {
      lat: number
      lon: number
      horizon_hours: number
      wind_speed_ms?: number
    }
  } | null
  triptych_png_b64: string
  trajectory_map_png_b64?: string | null
}

function buildInspectFormData(params: {
  preset?: string
  file?: File | null
  lat?: string
  lon?: string
  detect_time?: string
  forecast_hours?: number
}): FormData {
  const fd = new FormData()
  if (params.preset) fd.append('preset', params.preset)
  if (params.file) fd.append('file', params.file)
  if (params.lat) fd.append('lat', params.lat)
  if (params.lon) fd.append('lon', params.lon)
  if (params.detect_time) fd.append('detect_time', params.detect_time)
  if (params.forecast_hours != null) fd.append('forecast_hours', String(params.forecast_hours))
  return fd
}

export async function inspectSarImage(params: {
  preset?: string
  file?: File | null
  lat?: string
  lon?: string
  detect_time?: string
  forecast_hours?: number
}): Promise<InspectImageResponse> {
  const res = await fetch(`${FASTAPI_BASE_URL}/inspect-image`, {
    method: 'POST',
    body: buildInspectFormData(params),
  })
  if (!res.ok) {
    let detail = `HTTP ${res.status}`
    try {
      const json = await res.json()
      if (json?.detail) detail = String(json.detail)
    } catch {
      // ignore
    }
    throw new Error(detail)
  }
  return res.json()
}

export async function downloadForensicPdf(params: {
  preset?: string
  file?: File | null
  lat?: string
  lon?: string
  detect_time?: string
  forecast_hours?: number
}): Promise<Blob> {
  const res = await fetch(`${FASTAPI_BASE_URL}/inspect-image/pdf`, {
    method: 'POST',
    body: buildInspectFormData(params),
  })
  if (!res.ok) {
    throw new Error(`PDF generation failed: HTTP ${res.status}`)
  }
  return res.blob()
}
