"""Unit tests for Step 4: CDSEClient, Neeraksh SAR detector helpers, and CulpritPredictor."""

from __future__ import annotations

import os
import numpy as np
import pandas as pd
import pytest

from aquatrace_sar.cdse_client import CDSEClient
from aquatrace_sar.detector import preprocess_sar_db, extract_slick_features


def test_cdse_client_reads_env_credentials():
    client = CDSEClient()
    assert bool(client.client_id)
    assert bool(client.client_secret)


def test_preprocess_sar_db_clips_and_normalizes():
    arr = np.array([[[-40.0, -30.0], [-15.0, 5.0]]], dtype=np.float32)
    norm = preprocess_sar_db(arr)
    assert norm.shape == (1, 2, 2)
    assert np.isclose(norm[0, 0, 0], 0.0)
    assert np.isclose(norm[0, 0, 1], 0.0)
    assert np.isclose(norm[0, 1, 0], 0.5)
    assert np.isclose(norm[0, 1, 1], 1.0)


def test_extract_slick_features_clean_vs_slick():
    pytest.importorskip("skimage")
    bbox = [68.0, 18.0, 69.0, 19.0]

    # Clean ocean -> is_oil_slick=False
    clean = np.full((64, 64), 0.05, dtype=np.float32)
    res_clean = extract_slick_features(clean, bbox=bbox, threshold=0.5)
    assert res_clean["is_oil_slick"] is False

    # Synthetic slick patch -> is_oil_slick=True
    slick = np.full((64, 64), 0.05, dtype=np.float32)
    slick[20:40, 22:38] = 0.88
    res_slick = extract_slick_features(slick, bbox=bbox, threshold=0.5)
    assert res_slick["is_oil_slick"] is True
    assert res_slick["area_km2"] > 0.05
    assert res_slick["geojson"]["geometry"]["type"] == "Polygon"


def test_culprit_predictor_ranks_culprit_above_innocent_nearby():
    pytest.importorskip("xgboost")
    from aquatrace_ml.predictor import CulpritPredictor

    model_path = os.path.join("aquatrace_ml", "models", "culprit_xgb.json")
    if not os.path.exists(model_path):
        pytest.skip("culprit_xgb.json not present")

    predictor = CulpritPredictor(model_path=model_path)

    # Synthetic origin ellipse centered at (18.50, 68.50) at t0 = 2026-11-26T06:00:00Z
    cov_m2 = [[1_200_000.0, 200_000.0], [200_000.0, 900_000.0]]
    origin_params = {
        "center_lat": 18.50,
        "center_lon": 68.50,
        "covariance_m2": cov_m2,
        "probable_discharge_time": "2026-11-26T06:00:00+00:00",
    }

    # Ship A (True Culprit): inside origin at t0 with speed drop, sailed 45 km away by t_detect (12:00Z)
    # Ship B (Innocent Nearby): far from origin at t0, arrived near current slick (18.60, 68.85) at 12:00Z
    rows = [
        # Ship A
        {"mmsi": "111000111", "vessel_name": "MT CULPRIT", "vessel_type": "Oil Tanker", "lat": 18.502, "lon": 68.501, "timestamp": "2026-11-26T05:30:00Z", "sog": 12.0, "cog": 80.0},
        {"mmsi": "111000111", "vessel_name": "MT CULPRIT", "vessel_type": "Oil Tanker", "lat": 18.501, "lon": 68.502, "timestamp": "2026-11-26T06:00:00Z", "sog": 3.2, "cog": 145.0},
        {"mmsi": "111000111", "vessel_name": "MT CULPRIT", "vessel_type": "Oil Tanker", "lat": 18.505, "lon": 68.510, "timestamp": "2026-11-26T07:30:00Z", "sog": 12.5, "cog": 90.0},
        {"mmsi": "111000111", "vessel_name": "MT CULPRIT", "vessel_type": "Oil Tanker", "lat": 18.900, "lon": 69.200, "timestamp": "2026-11-26T12:00:00Z", "sog": 13.0, "cog": 85.0},
        # Ship B
        {"mmsi": "222000222", "vessel_name": "MV INNOCENT", "vessel_type": "Cargo", "lat": 18.200, "lon": 68.900, "timestamp": "2026-11-26T06:00:00Z", "sog": 14.0, "cog": 0.0},
        {"mmsi": "222000222", "vessel_name": "MV INNOCENT", "vessel_type": "Cargo", "lat": 18.602, "lon": 68.852, "timestamp": "2026-11-26T12:00:00Z", "sog": 13.8, "cog": 2.0},
    ]
    ais_df = pd.DataFrame(rows)

    ranked = predictor.predict_candidates(
        ais_df=ais_df,
        origin_ellipse_params=origin_params,
        detect_lat=18.60,
        detect_lon=68.85,
        detect_time="2026-11-26T12:00:00+00:00",
        spill_age_hrs=6.0,
        sea_state_k=2,
        oil_thickness_mm=0.45,
    )

    assert len(ranked) == 2
    assert ranked[0]["mmsi"] == "111000111"
    assert ranked[0]["status"] == "SUSPECT"
    assert ranked[1]["mmsi"] == "222000222"
    assert ranked[1]["status"] == "CLEARED"
    assert len(ranked[0]["shap_reasons"]) == 4
