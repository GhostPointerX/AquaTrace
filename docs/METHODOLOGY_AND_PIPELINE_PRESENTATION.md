# AquaTrace: Methodology and Pipeline (PPT Presentation Guide)
**Project Title:** AquaTrace — Satellite Oil Spill Detection & AIS Vessel Correlation Engine  
**Hackathon Reference:** AquaTrace — Open Source Marine Pollution Detection

---

## 🎯 Slide 1: End-to-End System Methodology Overview

### Slide Title: **Methodology & Operational Pipeline**
### Slide Subtitle: *From Satellite Orbit to Culprit Attribution in Real Time*

```mermaid
flowchart TD
    subgraph S1["Phase 1: Multi-Modal Data Ingestion"]
        SAR["🛰️ Sentinel-1 SAR Radar Imagery<br/>(C-Band Synthetic Aperture Radar)"]
        AIS_STREAM["📡 Real-Time AIS Stream<br/>(WebSocket from AISStream.io)"]
        AIS_HIST["📂 Historical AIS Archives<br/>(MMSI, SOG, COG, Lat/Lon)"]
    end

    subgraph S2["Phase 2: Detection & Spatio-Temporal Filtering"]
        SAR_PROC["🌊 SAR Oil Slick Segmentation<br/>• Low Backscatter Dark Patch Extraction<br/>• Polygon & Area (km²) Estimation"]
        GEO_FILTER["🎯 Dynamic Spatio-Temporal Windowing<br/>• Origin: Spill Centroid (Lat, Lon)<br/>• Radius: 38–50 km | Time: ±6 Hours"]
    end

    subgraph S3["Phase 3: Hydrodynamic Drift & Back-Tracking"]
        DRIFT["🌀 Ocean Hydrodynamic Back-Tracking<br/>• Wind & Surface Current Vectors<br/>• Probable Discharge Time & Origin Path"]
    end

    subgraph S4["Phase 4: Multi-Factor Attribution Engine (Python)"]
        SCORE["⚖️ 5-Factor Weighted Scoring Engine<br/>Composite Score = Σ (wᵢ × Sᵢ)"]
        S_SPATIAL["1. Spatial Proximity (25%)<br/>Min Haversine distance to origin"]
        S_TEMPO["2. Temporal Proximity (25%)<br/>Time delta at discharge moment"]
        S_TRAJ["3. Trajectory Alignment (20%)<br/>Path intersection through zone"]
        S_DRIFT["4. Drift Backtrack Fit (20%)<br/>Proximity to drift trajectory"]
        S_BEHAV["5. Behaviour Anomaly (10%)<br/>AIS gap detection (>30 min blackout)"]
    end

    subgraph S5["Phase 5: Decision Intelligence & Web Dashboard"]
        RANK["📊 Ranked Candidate Matrix<br/>(Sorted by Attribution Confidence)"]
        UI_DASH["🖥️ Interactive Investigator Dashboard<br/>• Live Leaflet Radar Map & Oil Slick Polygon<br/>• Real-Time Alert Stream & Incident Dossier"]
    end

    SAR --> SAR_PROC
    SAR_PROC --> GEO_FILTER
    SAR_PROC --> DRIFT
    AIS_STREAM --> GEO_FILTER
    AIS_HIST --> GEO_FILTER

    GEO_FILTER --> SCORE
    DRIFT --> SCORE

    SCORE --> S_SPATIAL
    SCORE --> S_TEMPO
    SCORE --> S_TRAJ
    SCORE --> S_DRIFT
    SCORE --> S_BEHAV

    S_SPATIAL & S_TEMPO & S_TRAJ & S_DRIFT & S_BEHAV --> RANK
    RANK --> UI_DASH
```

---

## 🔬 Slide 2: Detailed Technical Pipeline Breakdown

### 1. Multi-Modal Data Ingestion Layer
* **Sentinel-1 SAR Satellite Imagery:** Operates in C-band Synthetic Aperture Radar (SAR), which penetrates cloud cover, monsoons, and works 24/7 (day and night). Oil slicks dampen surface capillary waves, resulting in reduced radar backscatter and distinct dark patches on the sea surface.
* **Real-Time AIS Stream:** Ingests live maritime Automatic Identification System (AIS) broadcast messages via a Node.js WebSocket engine connecting to global feeds (`AISStream.io`), capturing MMSI, SOG (speed over ground), COG (course over ground), heading, and vessel type.
* **Historical AIS Database:** Queries historical position records in CSV/Parquet formats to reconstruct historical ship tracks during the spill timeframe.

### 2. Spatio-Temporal Geo-Fencing & Filtering
* **Dynamic Search Window:** Using the centroid $(Lat_0, Lon_0)$ of the detected oil slick, a bounding radius (typically 38 km – 50 km) is established.
* **Temporal Window:** Trajectory points are filtered within a $\pm 6\text{-hour}$ window around the estimated spill event time.
* **Haversine Distance Computation:** High-performance vectorized spherical trigonometry calculates the exact nautical distance between each vessel ping and the spill ground-zero:
  $$d = 2R \arcsin\left(\sqrt{\sin^2\left(\frac{\Delta \phi}{2}\right) + \cos(\phi_1)\cos(\phi_2)\sin^2\left(\frac{\Delta \lambda}{2}\right)}\right)$$

### 3. Hydrodynamic Drift Modeling (Back-Tracking)
* Slicks drift and spread due to ocean currents and wind leeway (typically 3% of 10m wind velocity + 100% surface current vector).
* The backtrack model rewinds time from satellite image acquisition to pinpoint the **probable discharge origin and time**, producing a backtrack trajectory coordinate list.

### 4. 5-Factor Attribution Engine (Python Core)
The Python scoring engine evaluates each vessel against 5 objective evidential criteria:

| Metric | Factor | Weight | Evaluation Method & Formula |
| :--- | :--- | :---: | :--- |
| **Spatial Proximity** | $S_{\text{spatial}}$ | **25%** | $S = \max(0, 100 \times [1 - \frac{d_{\min}}{R_{\text{search}}}])$ — reward for closest approach to slick origin. |
| **Temporal Proximity** | $S_{\text{temporal}}$ | **25%** | $S = \max(0, 100 \times [1 - \frac{\Delta t_{\min}}{T_{\text{window}}}])$ — reward for vessel presence at the exact discharge time. |
| **Trajectory Alignment** | $S_{\text{trajectory}}$ | **20%** | Path geometry scoring evaluating trajectory vector passing through the origin zone (reference: 50 km). |
| **Drift Backtrack Fit** | $S_{\text{drift}}$ | **20%** | Minimum distance between vessel coordinates and any backtrack waypoint on the drift path. |
| **Behavioral Anomalies** | $S_{\text{behaviour}}$ | **10%** | Detects suspicious maneuvers or intentional AIS transponder shutdown (AIS gaps $> 30\text{ min}$ near origin). |

**Composite Attribution Score:**
$$\text{Score}_{\text{final}} = \sum_{i=1}^5 (w_i \times S_i)$$

---

## 📸 Slide Visuals & Screenshots Guide (Ready for Slides)

All high-resolution prototype screenshots are stored in the local directory:
`presentation_screenshots/`

### 🖼️ Screenshot 1: Main Incident Surveillance Dashboard
* **File:** `01_Main_Dashboard_Overview.png`
* **Features Highlighted:**
  * Live Sentinel-1 SAR & AIS synchronized map view.
  * Real-time detected oil slick polygon in the Red Sea shipping corridor.
  * Prime suspect summary card: **MV SEAMARINER** (Confidence: 94%, Proximity: 0.4 NM).
  * Real-time Incident Alert Stream.
* **Slide Caption:** *Figure 1: AquaTrace Mission Control Dashboard displaying satellite SAR slick footprint, correlated ship trajectory, and instant alert notification.*

### 🖼️ Screenshot 2: Vessel Trajectory Correlation Matrix
* **File:** `02_Vessel_Correlation_Matrix.png`
* **Features Highlighted:**
  * Tabular alignment of all vessels traversing the zone.
  * IMO/MMSI identifiers, vessel class, and calculated match confidence scores.
  * Filter and query tools for coast guard and port authority officers.
* **Slide Caption:** *Figure 2: Spatio-temporal correlation matrix ranking commercial ships passing through the oil plume corridor.*

### 🖼️ Screenshot 3: Attribution Engine & Suspect Evidence Card
* **File:** `03_Attribution_Engine_Suspect_Analysis.png`
* **Features Highlighted:**
  * Top culprit attribution: **MV TROPIC WIND** (Oil/Chemical Tanker, MMSI 6577489091).
  * High confidence score: **88.7 / 100**.
  * Critical evidence: Minimum distance of 1.67 km, temporal offset 0.3 hrs, and **5 detected AIS blackout gaps**.
* **Slide Caption:** *Figure 3: Detailed attribution analysis with automated evidence card demonstrating vessel proximity and AIS tampering anomalies.*

### 🖼️ Screenshot 4: 5-Factor Score Breakdown & Ranked Matrix
* **File:** `04_5Factor_Score_Breakdown_Ranking.png`
* **Features Highlighted:**
  * Multi-dimensional scoring bars (Spatial: 95.6, Temporal: 95.0, Trajectory: 96.7, Drift: 88.5, Behaviour: 40.0).
  * Candidate ranking comparison across 7 concurrent vessels.
* **Slide Caption:** *Figure 4: Algorithmic score breakdown across five evidential dimensions used to substantiate legal investigations.*

### 🖼️ Screenshot 5: Global Real-Time AIS Fleet Tracking
* **File:** `05_Global_Live_AIS_Fleet_Tracker.png`
* **Features Highlighted:**
  * Global WebSocket feed rendering **21,240+ live vessels**.
  * High-frequency maritime lane coverage over key maritime choke points.
* **Slide Caption:** *Figure 5: Scalable real-time vessel surveillance engine ingesting live global AIS pings via WebSockets.*

---

## 🎤 Presentation Talking Points & Script (For Presenters)

1. **The Problem:** Marine oil dumping often happens in the dead of night or far offshore where patrol boats cannot reach. Slicks drift with currents, allowing polluters to escape before detection.
2. **Our Innovation:** AquaTrace merges **spaceborne SAR radar surveillance** (which sees through darkness and clouds) with **real-time AIS ship kinematics** and **backtrack drift physics**.
3. **The Prototype Working:**
   - When a satellite SAR pass detects a slick, AquaTrace extracts the slick perimeter and calculates the origin time using hydrodynamic drift back-tracking.
   - The engine establishes a search cylinder (space + time) and extracts all passing vessels.
   - Our proprietary 5-factor attribution engine evaluates each vessel on spatial distance, temporal timing, trajectory intersection, drift consistency, and suspicious AIS transponder blackouts.
   - The dashboard generates an actionable investigation dossier, enabling maritime authorities to hold polluters accountable with scientific evidence.
