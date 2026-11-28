"""
AquaTrace — Unified FastAPI Orchestrator (api_server.py)
=========================================================
Chains the live zero-hardcoding pipeline:
  1. CDSE Sentinel-1 GRD (VV + VH in dB)
  2. Neeraksh U-Net Verification (Oil Slick vs. No-Oil / Look-Alike)
  3. Open-Meteo Marine/Weather + Dąbrowska (2024) Semi-Markov Elliptical Model
     (Spill Age Estimation, Backward Hindcast Origin Ellipse, +48h Forecast)
  4. SQLite AIS Track Query (data/ais_tracks.db) or optional uploaded AIS CSV
  5. Custom-Trained XGBoost + TreeSHAP Culprit Attribution
"""

from __future__ import annotations

import math
import os
import sqlite3
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

import pandas as pd
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from aquatrace_drift.model import (
    estimate_spill_age,
    run_forecast,
    run_hindcast,
    write_drift_output,
)
from aquatrace_drift.weather_client import fetch_weather_and_calibrate
from aquatrace_ml.predictor import CulpritPredictor
from aquatrace_sar.cdse_client import CDSEClient
from aquatrace_sar.detector import NeerakshDetector

load_dotenv()

AIS_DB_PATH = os.getenv("AIS_DB_PATH", os.path.join("data", "ais_tracks.db"))

app = FastAPI(
    title="AquaTrace Maritime Oil-Spill Attribution API",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

_sar_detector: Optional[NeerakshDetector] = None
_culprit_predictor: Optional[CulpritPredictor] = None


def _get_detector() -> NeerakshDetector:
    global _sar_detector
    if _sar_detector is None:
        _sar_detector = NeerakshDetector()
    return _sar_detector


def _get_predictor() -> CulpritPredictor:
    global _culprit_predictor
    if _culprit_predictor is None:
        _culprit_predictor = CulpritPredictor()
    return _culprit_predictor


class AnalyzeRequest(BaseModel):
    bbox: Optional[List[float]] = Field(
        default=None,
        description="[min_lon, min_lat, max_lon, max_lat]",
    )
    lat: Optional[float] = None
    lon: Optional[float] = None
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    ais_csv: Optional[str] = None
    forecast_hours: int = 48


def _resolve_bbox_and_dates(req: AnalyzeRequest) -> tuple[List[float], str, str]:
    if req.bbox and len(req.bbox) == 4:
        bbox = [float(x) for x in req.bbox]
    elif req.lat is not None and req.lon is not None:
        d = 0.25
        bbox = [req.lon - d, req.lat - d, req.lon + d, req.lat + d]
    else:
        raise HTTPException(
            status_code=400,
            detail="Provide either bbox=[min_lon, min_lat, max_lon, max_lat] or (lat, lon).",
        )

    now = datetime.now(timezone.utc)
    end_dt = req.end_date or now.isoformat()
    start_dt = req.start_date or (now - timedelta(days=5)).isoformat()
    return bbox, start_dt, end_dt


def query_ais_tracks(
    search_window: Dict[str, Any],
    ais_csv: Optional[str] = None,
    db_path: str = AIS_DB_PATH,
) -> pd.DataFrame:
    """Query historical AIS tracks from SQLite (data/ais_tracks.db) or optional CSV."""
    cols = ["mmsi", "vessel_name", "vessel_type", "lat", "lon", "sog", "cog", "heading", "timestamp"]

    if ais_csv and os.path.exists(ais_csv):
        df = pd.read_csv(ais_csv)
        return df

    if not os.path.exists(db_path):
        return pd.DataFrame(columns=cols)

    c_lat = float(search_window["center_lat"])
    c_lon = float(search_window["center_lon"])
    radius_km = float(search_window["radius_km"])
    t_start = str(search_window["time_start"])
    t_end = str(search_window["time_end"])

    dlat = radius_km / 111.32
    dlon = radius_km / (111.32 * max(math.cos(math.radians(c_lat)), 1e-6))

    conn = sqlite3.connect(db_path)
    try:
        query = """
            SELECT mmsi, vessel_name, vessel_type, lat, lon, sog, cog, heading, timestamp
            FROM ais_positions
            WHERE lat BETWEEN ? AND ?
              AND lon BETWEEN ? AND ?
              AND timestamp BETWEEN ? AND ?
            ORDER BY mmsi, timestamp ASC
        """
        df = pd.read_sql_query(
            query,
            conn,
            params=(c_lat - dlat, c_lat + dlat, c_lon - dlon, c_lon + dlon, t_start, t_end),
        )
        return df
    finally:
        conn.close()


@app.get("/api/v1/health")
def health() -> Dict[str, Any]:
    return {
        "status": "ok",
        "ais_db_exists": os.path.exists(AIS_DB_PATH),
        "model_exists": os.path.exists(os.path.join("aquatrace_ml", "models", "culprit_xgb.json")),
    }


@app.post("/api/v1/analyze")
def analyze_roi(req: AnalyzeRequest) -> Dict[str, Any]:
    """Run full live SAR -> Neeraksh -> Dąbrowska Drift -> AIS SQLite -> XGBoost + SHAP pipeline."""
    bbox, start_date, end_date = _resolve_bbox_and_dates(req)

    # 1. CDSE Sentinel-1 GRD + Neeraksh Verification
    try:
        cdse = CDSEClient()
        sar_db, sar_meta = cdse.fetch_sentinel1_grd_db(bbox=bbox, start_date=start_date, end_date=end_date)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"CDSE Sentinel-1 fetch failed: {exc}")

    detection = _get_detector().predict_from_sar_db(sar_db, bbox=bbox)
    if not detection.get("is_oil_slick"):
        return {
            "is_oil_slick": False,
            "sar_metadata": sar_meta,
            "sar_detection": detection,
            "message": detection.get("reason", "No oil slick confirmed by Neeraksh U-Net."),
        }

    # 2. Live Open-Meteo + Dąbrowska (2024) Age, Hindcast, and +48h Forecast
    centroid = detection["centroid"]
    detect_lat = float(centroid["lat"])
    detect_lon = float(centroid["lon"])
    detect_time = str(sar_meta.get("acquisition_time") or end_date)

    weather = fetch_weather_and_calibrate(
        lat=detect_lat,
        lon=detect_lon,
        detect_time=detect_time,
    )
    age_est = estimate_spill_age(
        area_km2=float(detection["area_km2"]),
        elongation_ratio=float(detection.get("elongation_ratio", 1.5)),
        sea_state_k=int(weather.get("initial_state_k", 1)),
    )
    age_hours = float(age_est["estimated_age_hours"])

    hindcast = run_hindcast(
        lat=detect_lat,
        lon=detect_lon,
        detect_time=detect_time,
        age_hours=age_hours,
        weather_data=weather,
    )
    forecast = run_forecast(
        lat=detect_lat,
        lon=detect_lon,
        detect_time=detect_time,
        weather_data=weather,
        horizon_hours=req.forecast_hours,
    )
    write_drift_output(hindcast, forecast, age_estimate=age_est, output_path="outputs/drift_output.json")

    # 3. Query AIS Tracks (SQLite or CSV) & Score with XGBoost + TreeSHAP
    ais_df = query_ais_tracks(hindcast["ais_search_window"], ais_csv=req.ais_csv)
    origin_params = hindcast["origin_ellipse_params"]
    sea_state_k = int(origin_params.get("sea_state_k", weather.get("initial_state_k", 1)))
    thickness_mm = float(hindcast["centroids"][0]["thickness_mm"]) if hindcast.get("centroids") else 0.5

    candidates = _get_predictor().predict_candidates(
        ais_df=ais_df,
        origin_ellipse_params=origin_params,
        detect_lat=detect_lat,
        detect_lon=detect_lon,
        detect_time=detect_time,
        spill_age_hrs=age_hours,
        sea_state_k=sea_state_k,
        oil_thickness_mm=thickness_mm,
    )

    return {
        "is_oil_slick": True,
        "sar_metadata": sar_meta,
        "sar_detection": detection,
        "spill_age": age_est,
        "hindcast": {
            "probable_discharge_time": hindcast["probable_discharge_time"],
            "origin_ellipse": origin_params,
            "origin_ellipse_geojson": hindcast["origin_ellipse_geojson"],
            "ais_search_window": hindcast["ais_search_window"],
            "backtrack_path": hindcast["centroids"],
        },
        "forecast_geojson": forecast["geojson"],
        "candidate_count": len(candidates),
        "candidates": candidates,
    }
