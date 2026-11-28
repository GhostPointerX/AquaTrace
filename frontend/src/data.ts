import type { Level } from './components/ui'

export type ShapReason = {
  feature: string
  value: number
  shap_contrib: number
  explanation: string
}

export type Vessel = {
  rank: string
  name: string
  imo: string
  mmsi: string
  flag: string
  pos: string
  speed: string
  confidence: number
  level: Level
  type: string
  cpa?: string
  tcpa?: string
  heading?: number
  windAlignment?: number
  ballastStatus?: string
  dwt?: string
  builtYear?: number
  destination?: string
  owner?: string
  // Live FastAPI XGBoost + TreeSHAP attribution fields
  status?: 'SUSPECT' | 'CLEARED'
  mahalanobisOrigin?: number
  slickDistKm?: number
  shapReasons?: ShapReason[]
}

export const vessels: Vessel[] = [
  {
    rank: '#01',
    name: 'MV SEAMARINER',
    imo: '9876543',
    mmsi: '211345000',
    flag: 'Liberia 🇱🇷',
    pos: '14.3° N, 42.1° E',
    speed: '12.4',
    confidence: 94,
    level: 'high',
    type: 'Crude Oil Tanker',
    cpa: '0.4 NM',
    tcpa: '03:45 UTC',
    heading: 145,
    windAlignment: 98,
    ballastStatus: 'In Ballast (Unladen)',
    dwt: '115,000 DWT',
    builtYear: 2018,
    destination: 'Ras Tanura (SA)',
    owner: 'Oceanic Marine Ltd.',
  },
  {
    rank: '#02',
    name: 'MT ORION PACIFIC',
    imo: '9123456',
    mmsi: '355987000',
    flag: 'Panama 🇵🇦',
    pos: '14.8° N, 42.0° E',
    speed: '14.1',
    confidence: 68,
    level: 'med',
    type: 'Product Tanker',
    cpa: '3.8 NM',
    tcpa: '04:10 UTC',
    heading: 160,
    windAlignment: 64,
    ballastStatus: 'Laden (Clean Refined)',
    dwt: '49,999 DWT',
    builtYear: 2015,
    destination: 'Singapore (SG)',
    owner: 'Pacific Tankers Corp',
  },
  {
    rank: '#03',
    name: 'MV SADARINAN',
    imo: '9456789',
    mmsi: '538001122',
    flag: 'Marshall Is. 🇲🇭',
    pos: '14.3° N, 42.0° E',
    speed: '08.2',
    confidence: 53,
    level: 'low',
    type: 'Bulk Carrier',
    cpa: '4.1 NM',
    tcpa: '02:50 UTC',
    heading: 135,
    windAlignment: 42,
    ballastStatus: 'Laden (Iron Ore)',
    dwt: '82,000 DWT',
    builtYear: 2012,
    destination: 'Suez (EG)',
    owner: 'Sadarina Bulk Lines',
  },
  {
    rank: '#04',
    name: 'MV NORDIC WAVE',
    imo: '9234811',
    mmsi: '257002490',
    flag: 'Norway 🇳🇴',
    pos: '14.9° N, 41.8° E',
    speed: '11.8',
    confidence: 38,
    level: 'low',
    type: 'Chemical Tanker',
    cpa: '6.4 NM',
    tcpa: '04:22 UTC',
    heading: 170,
    windAlignment: 35,
    ballastStatus: 'In Ballast',
    dwt: '37,500 DWT',
    builtYear: 2019,
    destination: 'Jeddah (SA)',
    owner: 'Nordic Chemical AS',
  },
  {
    rank: '#05',
    name: 'MT CASPIAN STAR',
    imo: '9345129',
    mmsi: '636019874',
    flag: 'Liberia 🇱🇷',
    pos: '14.1° N, 42.4° E',
    speed: '13.2',
    confidence: 24,
    level: 'low',
    type: 'Crude Oil Tanker',
    cpa: '8.2 NM',
    tcpa: '01:30 UTC',
    heading: 140,
    windAlignment: 28,
    ballastStatus: 'Laden',
    dwt: '158,000 DWT',
    builtYear: 2014,
    destination: 'Rotterdam (NL)',
    owner: 'Caspian Shipping Co',
  },
]

export const levelWord: Record<Level, string> = { high: 'HIGH', med: 'MED', low: 'LOW' }
