"""
Step 7 — End-to-End QA Verification Suite (tests/test_e2e_qa.py)
  - Test A: Active ocean ROI with SAR slick -> Dąbrowska age, hindcast, +48h forecast, SQLite AIS query
  - Test B: Clean ocean / look-alike scene -> Neeraksh rejects with is_oil_slick=False (no false alarm)
  - Test C: Innocent ship near current slick vs. backtracked culprit -> TreeSHAP explains clearance
"""

from __future__ import annotations

import os
import sqlite3
import tempfile
import time

import numpy as np
import pandas as pd
import pytest

from aquatrace_drift.model import (
    estimate_spill_age,
    run_forecast,
    run_hindcast,
)
from aquatrace_drift.weather_client import M_REF_HOURS, P_REF
from aquatrace_sar.detector import extract_slick_features


def _synthetic_weather() -> dict:
    return {
        "initial_state_k": 2,
        "P": P_REF,
        "M": M_REF_HOURS,
        "hourly_forcing": {
            h: {
                "vx_ms": 0.25,
                "vy_ms": 0.15,
                "drift_bearing_deg": 59.04,
                "sea_state_k": 2,
            }
            for h in range(-48, 49)
        },
    }


def test_a_active_roi_full_drift_and_sqlite_query():
    """Test A: Active ocean ROI with SAR slick -> age, hindcast, +48h forecast, and SQLite AIS query."""
    t0 = time.perf_counter()
    weather = _synthetic_weather()
    detect_lat, detect_lon = 18.60, 68.85
    detect_time = "2026-11-26T12:00:00+00:00"

    age = estimate_spill_age(
        area_km2=2.4,
        elongation_ratio=2.8,
        sea_state_k=int(weather["initial_state_k"]),
    )
    assert age["estimated_age_hours"] > 0

    hindcast = run_hindcast(
        lat=detect_lat,
        lon=detect_lon,
        detect_time=detect_time,
        age_hours=age["estimated_age_hours"],
        weather_data=weather,
    )
    forecast = run_forecast(
        lat=detect_lat,
        lon=detect_lon,
        detect_time=detect_time,
        weather_data=weather,
        horizon_hours=48,
    )

    assert hindcast["origin_ellipse_geojson"]["geometry"]["type"] == "Polygon"
    assert len(forecast["geojson"]["features"]) == 48

    # Verify SQLite AIS query against ais_search_window
    sw = hindcast["ais_search_window"]
    with tempfile.NamedTemporaryFile(suffix=".db", delete=False) as tf:
        db_path = tf.name

    try:
        conn = sqlite3.connect(db_path)
        conn.execute(
            """
            CREATE TABLE ais_positions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                mmsi TEXT NOT NULL,
                vessel_name TEXT,
                vessel_type TEXT,
                imo TEXT,
                lat REAL NOT NULL,
                lon REAL NOT NULL,
                sog REAL,
                cog REAL,
                heading REAL,
                timestamp TEXT NOT NULL
            )
            """
        )
        conn.execute(
            "INSERT INTO ais_positions (mmsi, vessel_name, vessel_type, lat, lon, sog, cog, timestamp) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            ("111000111", "MT CULPRIT", "Oil Tanker", sw["center_lat"], sw["center_lon"], 4.0, 120.0, hindcast["probable_discharge_time"]),
        )
        conn.commit()
        conn.close()

        # Direct SQL query matching api_server.query_ais_tracks logic
        conn2 = sqlite3.connect(db_path)
        df = pd.read_sql_query(
            "SELECT * FROM ais_positions WHERE timestamp BETWEEN ? AND ?",
            conn2,
            params=(sw["time_start"], sw["time_end"]),
        )
        conn2.close()
        assert len(df) == 1
        assert df.iloc[0]["mmsi"] == "111000111"
    finally:
        if os.path.exists(db_path):
            os.remove(db_path)

    elapsed = time.perf_counter() - t0
    assert elapsed < 5.0


def test_b_clean_ocean_lookalike_rejected():
    """Test B: Clean ocean / look-alike scene -> Neeraksh rejects with is_oil_slick=False."""
    pytest.importorskip("skimage")
    bbox = [68.0, 18.0, 69.0, 19.0]

    # Low-probability clean ocean scene
    clean_prob = np.random.default_rng(7).uniform(0.0, 0.25, size=(64, 64)).astype(np.float32)
    res_clean = extract_slick_features(clean_prob, bbox=bbox, threshold=0.5)
    assert res_clean["is_oil_slick"] is False
    assert res_clean["geojson"] is None

    # Tiny 1-pixel speckle below minimum slick area
    speckle = np.zeros((128, 128), dtype=np.float32)
    speckle[64, 64] = 0.95
    res_speckle = extract_slick_features(speckle, bbox=[68.0, 18.0, 68.05, 18.05], threshold=0.5)
    assert res_speckle["is_oil_slick"] is False


def test_c_innocent_nearby_cleared_and_shap_explained():
    """Test C: Innocent ship near current slick vs. backtracked culprit with TreeSHAP explanations."""
    pytest.importorskip("xgboost")
    from aquatrace_ml.predictor import CulpritPredictor

    model_path = os.path.join("aquatrace_ml", "models", "culprit_xgb.json")
    if not os.path.exists(model_path):
        pytest.skip("culprit_xgb.json missing")

    weather = _synthetic_weather()
    hindcast = run_hindcast(
        lat=18.60,
        lon=68.85,
        detect_time="2026-11-26T12:00:00+00:00",
        age_hours=6.0,
        weather_data=weather,
    )
    origin = hindcast["origin_ellipse_params"]
    o_lat, o_lon = origin["center_lat"], origin["center_lon"]

    ais_df = pd.DataFrame([
        # True Culprit: crossed origin ellipse at t0 with speed drop, sailed far away by 12:00Z
        {"mmsi": "999111222", "vessel_name": "MT TRUE CULPRIT", "vessel_type": "Oil Tanker", "lat": o_lat, "lon": o_lon, "timestamp": "2026-11-26T05:30:00Z", "sog": 12.0, "cog": 60.0},
        {"mmsi": "999111222", "vessel_name": "MT TRUE CULPRIT", "vessel_type": "Oil Tanker", "lat": o_lat + 0.002, "lon": o_lon + 0.002, "timestamp": origin["probable_discharge_time"], "sog": 3.0, "cog": 135.0},
        {"mmsi": "999111222", "vessel_name": "MT TRUE CULPRIT", "vessel_type": "Oil Tanker", "lat": o_lat + 0.005, "lon": o_lon + 0.008, "timestamp": "2026-11-26T07:30:00Z", "sog": 12.5, "cog": 65.0},
        {"mmsi": "999111222", "vessel_name": "MT TRUE CULPRIT", "vessel_type": "Oil Tanker", "lat": 19.10, "lon": 69.40, "timestamp": "2026-11-26T12:00:00Z", "sog": 13.0, "cog": 62.0},
        # Innocent Nearby Ship: 0.3 km from current slick at 12:00Z, but far from origin at t0
        {"mmsi": "888333444", "vessel_name": "MV INNOCENT NEARBY", "vessel_type": "Cargo", "lat": 18.10, "lon": 69.20, "timestamp": origin["probable_discharge_time"], "sog": 14.0, "cog": 355.0},
        {"mmsi": "888333444", "vessel_name": "MV INNOCENT NEARBY", "vessel_type": "Cargo", "lat": 18.602, "lon": 68.852, "timestamp": "2026-11-26T12:00:00Z", "sog": 13.8, "cog": 358.0},
    ])

    predictor = CulpritPredictor(model_path=model_path)
    ranked = predictor.predict_candidates(
        ais_df=ais_df,
        origin_ellipse_params=origin,
        detect_lat=18.60,
        detect_lon=68.85,
        detect_time="2026-11-26T12:00:00+00:00",
        spill_age_hrs=6.0,
        sea_state_k=2,
        oil_thickness_mm=0.45,
    )

    assert ranked[0]["mmsi"] == "999111222"
    assert ranked[0]["status"] == "SUSPECT"
    assert ranked[1]["mmsi"] == "888333444"
    assert ranked[1]["status"] == "CLEARED"
    assert any(r["shap_contrib"] < 0 for r in ranked[1]["shap_reasons"])
