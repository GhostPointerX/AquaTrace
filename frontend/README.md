# AquaTrace

**Satellite Radar (SAR) + Spatio-Temporal AIS Correlation & Marine Oil Spill Attribution System**

AquaTrace is a maritime intelligence web application designed to detect marine oil slicks from Sentinel-1 Synthetic Aperture Radar (SAR) imagery and correlate them with Automatic Identification System (AIS) vessel trajectories to identify and rank suspected polluters.

---

## Key Features & Pages

### 1. Command Dashboard (`/`)
- **Interactive 3D Hero & Telemetry (`src/components/Hero.tsx`, `src/components/ShipScene.tsx`)**: Real-time Three.js 3D tanker visualization with animated ocean shaders, rotating radar sweeps, and key operational KPIs (Active Slick Plumes, Monitored Area, Correlated Vessels, and Attribution Confidence).
- **Tactical SAR + AIS Ocean Map (`src/components/OceanMap.tsx`)**: 3D tilted tactical radar plane displaying extruded SAR slick geometry, vessel positions, drift vectors, and toggleable `SAR`, `AIS`, and `DRIFT` layers with fullscreen expansion.
- **Detection Pipeline & Sea State (`src/components/Pipeline.tsx`, `src/components/SeaState.tsx`, `src/components/Ticker.tsx`)**: Visualizes the multi-stage SAR-to-AIS correlation pipeline alongside live metocean conditions and a scrolling telemetry ticker.
- **Suspect Intelligence & Alert Stream (`src/components/Intel.tsx`, `src/components/ShipBlueprint.tsx`)**: Highlights the highest-ranked candidate (`MV SEAMARINER` at 94% attribution confidence) with an SVG vessel blueprint and a realtime incident alert stream.
- **Correlation Matrix & Dossier Modal (`src/components/Matrix.tsx`, `src/components/DossierModal.tsx`, `src/components/Reports.tsx`)**: Searchable and filterable suspect table with instant access to an incident dossier modal containing SAR backscatter metrics, trajectory logs, and exportable compliance reports.

### 2. Who Discharged? — Forensic Attribution Suite (`/who-discharged`)
A dedicated, mobile-responsive investigation workspace (`src/pages/WhoDischarged.tsx`) built for deep-dive spill attribution:
- **Primary Suspect Spotlight**: Displays CPA (Closest Point of Approach), transit time (TCPA), plume heading alignment, and ballast status for the top-ranked vessel.
- **Suspect Trajectory Matrix**: Filterable by confidence level (`All`, `High`, `Med`, `Low`) and searchable by vessel name, IMO, MMSI, flag, or ship type—automatically switching between a full data table on desktop and touch-friendly interactive cards on mobile.
- **Plume Drift & Hydrodynamic Model**: Back-projection timeline (`03:45 UTC` origin to `04:32 UTC` SAR acquisition) with metocean variables (surface current vector, wind drift forcing, and significant wave height).
- **MARPOL Compliance & Enforcement**: MARPOL 73/78 Annex I Regulation 15 breach summary, coastal state EEZ jurisdiction audit, and Flag State notification dossier.

### 3. Live AIS Vessel Tracker (`/tracker`)
A full-screen live vessel tracking interface (`src/pages/Tracker.tsx`, `public/tracker.html`) powered by **MapLibre GL**:
- **Basemap Switcher**: Supports Esri World Imagery (Satellite), CARTO Positron (Light), and CARTO Dark Matter without requiring API keys.
- **Real-Time WebSocket Streaming**: Connects to `ws://localhost:3001/ws` for viewport-based live vessel snapshots, directional ship icons color-coded by vessel category, and vessel movement trails.
- **Search, Filters & Vessel Inspector**: Filter by vessel type (`Cargo`, `Tanker`, `Passenger`, `Fishing`, `Tug`, `Military`, `Pleasure`, `Other`) or minimum speed, toggle vessel labels and trails, and inspect live vessel telemetry across `Overview`, `Voyage`, `Technical`, and `Raw AIS` tabs.

---

## Architecture

### Application & Routing Architecture

AquaTrace is structured as a lightweight React 19 single-page application using a custom `popstate`-based client router (`src/router.ts`) with lazy-loaded route pages (`src/App.tsx`):

```mermaid
flowchart TD
    User["User Browser (Desktop / Mobile)"] --> Router["Client Router (src/router.ts)"]
    Router -->|"/ "| Dashboard["Command Dashboard (src/App.tsx)"]
    Router -->|"/who-discharged"| Attribution["Who Discharged Suite (src/pages/WhoDischarged.tsx)"]
    Router -->|"/tracker"| TrackerWrapper["Tracker Wrapper (src/pages/Tracker.tsx)"]

    Dashboard --> Hero3D["Three.js 3D Tanker & Ocean Shader (ShipScene.tsx)"]
    Dashboard --> TacticalMap["3D Tilted SAR + AIS Map (OceanMap.tsx)"]
    Dashboard --> Matrix["Correlation Matrix & Dossier (Matrix.tsx / DossierModal.tsx)"]

    Attribution --> Data["Correlated Vessel Dataset (src/data.ts)"]
    Attribution --> Dossier["MARPOL Legal Evidence Dossier (DossierModal.tsx)"]

    TrackerWrapper -->|"iframe / postMessage"| TrackerHTML["Standalone MapLibre Tracker (public/tracker.html)"]
    TrackerHTML -->|"Raster / Vector Tiles"| Tiles["Esri World Imagery / CARTO Positron & Dark Matter"]
    TrackerHTML <-->|"ws://localhost:3001/ws"| AISBackend["Live AIS WebSocket Feed (Port 3001)"]
```

### SAR + AIS Attribution Pipeline

The forensic attribution workflow correlates Sentinel-1 radar detections with vessel AIS trajectories:

```mermaid
flowchart LR
    SAR["Sentinel-1A SAR Imagery (-8.2 dB VV)"] --> Slick["Slick Morphology & Area Extraction (14.5 km²)"]
    Slick --> Drift["Eulerian Drift Back-Projection (Wind & Current Vectors)"]
    AIS["AIS Vessel Trajectories (IMO / MMSI / Heading)"] --> Intersect["Spatio-Temporal Proximity & CPA/TCPA Matching"]
    Drift --> Intersect
    Intersect --> Score["Multi-Factor Confidence Ranking (0–100%)"]
    Score --> Output["MARPOL Annex I Evidence Dossier"]
```

---

## Tech Stack

- **Framework**: React 19, TypeScript 5.7, Vite 8
- **Styling**: Tailwind CSS v4 (`@tailwindcss/vite`)
- **3D & Mapping**: Three.js (`three`), MapLibre GL (`maplibre-gl`), Lucide Icons (`lucide-react`)
- **Formatting**: `oxfmt`

### Design System
AquaTrace uses a Neo-Brutalist technical aesthetic defined in `src/index.css`:
- **Palette**: Cream (`#F6F4EE`), Stark Black (`#111111`), Dark Navy (`#0F2537`), Sky Blue (`#00A8E8`), Crimson (`#EF4444`), Amber (`#FBBF24`)
- **Typography**: `Syne`, `Instrument Serif`, `Space Mono`, `Plus Jakarta Sans`

---

## Project Structure

```text
Aquatrace/
├── index.html                  # Vite HTML entry shell
├── package.json                # Dependencies and npm scripts
├── vite.config.ts              # Vite + React + Tailwind CSS v4 configuration
├── public/
│   ├── favicon.png
│   └── tracker.html            # Standalone MapLibre GL Live AIS Tracker
└── src/
    ├── App.tsx                 # Client-side route dispatcher (/, /who-discharged, /tracker)
    ├── data.ts                 # Vessel attribution dataset and types
    ├── index.css               # Tailwind CSS v4 theme tokens and brutalist utilities
    ├── main.tsx                # React entrypoint
    ├── router.ts               # Lightweight history/popstate router
    ├── components/
    │   ├── DossierModal.tsx    # Incident analysis & legal dossier modal
    │   ├── Footer.tsx          # Global footer
    │   ├── Hero.tsx            # Hero banner and KPI grid
    │   ├── Intel.tsx           # Top candidate card and alert stream
    │   ├── Matrix.tsx          # Vessel trajectory correlation matrix
    │   ├── Nav.tsx             # Sticky navigation header
    │   ├── OceanMap.tsx        # 3D tilted SAR/AIS tactical map
    │   ├── Pipeline.tsx        # SAR-to-AIS detection pipeline
    │   ├── Reports.tsx         # Exportable intelligence reports
    │   ├── SeaState.tsx        # Metocean sea state telemetry
    │   ├── ShipBlueprint.tsx   # SVG vessel schematic
    │   ├── ShipScene.tsx       # Three.js 3D tanker scene
    │   ├── Ticker.tsx          # Realtime telemetry marquee
    │   ├── tankerModel.ts      # Three.js ocean shader & tanker geometry
    │   └── ui.tsx              # Shared UI primitives (Container, LiveDot, Badge, MonoLabel)
    └── pages/
        ├── Tracker.tsx         # Live AIS Tracker wrapper
        └── WhoDischarged.tsx   # Forensic attribution investigation page
```

---

## Getting Started

### Prerequisites
- Node.js (v20+ recommended)
- npm or pnpm

### Installation & Development

```bash
# Install dependencies
npm install

# Start the Vite development server (http://localhost:8443)
npm run dev
```

### Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Starts the Vite development server on port `8443` |
| `npm run build` | Builds the production bundle into `dist/` |
| `npm run preview` | Previews the production build locally |
| `npm run format` | Formats source files using `oxfmt` |

---

## Disclaimer

This interface is a prototype/demonstration system. Vessel attribution rankings and confidence scores are analytical outputs derived from spatio-temporal modeling and are not legal determinations.

---

## License

Licensed under the [MIT License](LICENSE).
