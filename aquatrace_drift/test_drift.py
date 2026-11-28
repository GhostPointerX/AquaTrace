"""
aquatrace_drift.test_drift
~~~~~~~~~~~~~~~~~~~~~~~~~~
Unit & live integration tests for aquatrace_drift:
  1. Benchmark (Dąbrowska 2024 Figure 15): Bornholm Basin k1=2 -> k2=1 -> k3=2
  2. Geometry: Mahalanobis distance inside vs outside the 95% confidence ellipse
  3. Live Smoke Test: Real Open-Meteo API fetch + age estimate + hindcast +
     forecast + outputs/drift_output.json contract verification
"""

from __future__ import annotations

import json
import math
import os
from datetime import datetime, timedelta, timezone

import numpy as np
import pytest

from aquatrace_drift.model import (
    estimate_spill_age,
    generate_state_sequence,
    mahalanobis_distance,
    run_forecast,
    run_hindcast,
    write_drift_output,
)
from aquatrace_drift.weather_client import (
    M_REF_HOURS,
    P_REF,
    fetch_weather_and_calibrate,
)


def test_dabrowska_figure15_benchmark():
    """
    Unit Test 1 (Benchmark):
    Verify Dąbrowska (2024) Figure 15 Bornholm Basin case:
      k1 = 2 -> k2 = 1 -> k3 = 2, Δt = 1 h, T = 48 h
    Expected:
      - Interval 1: M_21 = 32.39 -> s_1 = 33 (33 domains, t = 1..33)
      - Interval 2: M_21 + M_12 = 195.36 > 48 -> s_2 = 48 (15 domains, t = 34..48)
    """
    seq = generate_state_sequence(
        initial_state_k=2,
        P=P_REF,
        M=M_REF_HOURS,
        horizon_hours=48,
        dt_hours=1.0,
        mode="deterministic",
        fixed_sequence=[2, 1, 2],
    )

    intervals = seq["intervals"]
    assert len(intervals) == 2

    # Interval 1: state k1 = 2 -> k2 = 1
    assert intervals[0]["state_k"] == 2
    assert intervals[0]["next_state_k"] == 1
    assert intervals[0]["s_i"] == 33
    assert intervals[0]["domain_count"] == 33
    assert math.isclose(intervals[0]["mean_sojourn_hours"], 32.39, rel_tol=1e-4)

    # Interval 2: state k2 = 1 -> k3 = 2
    assert intervals[1]["state_k"] == 1
    assert intervals[1]["next_state_k"] == 2
    assert intervals[1]["s_i"] == 48
    assert intervals[1]["domain_count"] == 15
    assert math.isclose(intervals[1]["cumulative_sojourn_hours"], 195.36, rel_tol=1e-4)

    assert seq["step_boundaries"] == [33, 48]
    assert len(seq["hourly_states"]) == 48


def test_mahalanobis_distance_ellipse_geometry():
    """
    Unit Test 2 (Geometry):
    Verify mahalanobis_distance() returns <= sqrt(-2 * ln(0.05)) for points
    inside the 95% confidence ellipse and > sqrt(-2 * ln(0.05)) for points outside.
    """
    threshold_95 = math.sqrt(-2.0 * math.log(0.05))

    # Build a synthetic weather_data dict and run a 6-hour hindcast
    synthetic_weather = {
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
            for h in range(-12, 13)
        },
    }

    hindcast = run_hindcast(
        lat=14.3389,
        lon=42.1287,
        detect_time="2024-03-15T04:32:00+00:00",
        age_hours=6.0,
        weather_data=synthetic_weather,
        confidence=0.95,
    )

    ellipse_params = hindcast["origin_ellipse_params"]
    center_lat = ellipse_params["center_lat"]
    center_lon = ellipse_params["center_lon"]

    # Center itself must have Mahalanobis distance == 0.0 <= threshold
    d_center = mahalanobis_distance(center_lat, center_lon, ellipse_params)
    assert math.isclose(d_center, 0.0, abs_tol=1e-9)
    assert d_center <= threshold_95

    # Points pulled slightly inward from the 95% GeoJSON boundary must be <= threshold
    ring = hindcast["origin_ellipse_geojson"]["geometry"]["coordinates"][0]
    for lon_b, lat_b in ring[:-1:8]:
        # 80% of the way from center to boundary -> strictly inside
        lat_in = center_lat + 0.80 * (lat_b - center_lat)
        lon_in = center_lon + 0.80 * (lon_b - center_lon)
        assert mahalanobis_distance(lat_in, lon_in, ellipse_params) <= threshold_95

        # 120% of the way from center to boundary -> strictly outside
        lat_out = center_lat + 1.20 * (lat_b - center_lat)
        lon_out = center_lon + 1.20 * (lon_b - center_lon)
        assert mahalanobis_distance(lat_out, lon_out, ellipse_params) > threshold_95


def test_live_open_meteo_smoke_and_output_contract():
    """
    Unit Test 3 (Live Smoke Test):
    Call live Open-Meteo APIs for a real open-ocean coordinate, run
    estimate_spill_age(), run_hindcast(), and run_forecast(), and verify
    outputs/drift_output.json is written cleanly and matches the contract
    expected by aquatrace_ais/src/attribution.py.
    """
    # Real open-ocean coordinate (Arabian Sea) at a recent UTC timestamp
    test_lat = 18.50
    test_lon = 68.50
    detect_time = (datetime.now(timezone.utc) - timedelta(days=2)).replace(
        minute=0, second=0, microsecond=0
    )

    weather = fetch_weather_and_calibrate(
        lat=test_lat,
        lon=test_lon,
        timestamp=detect_time,
        lookback_days=90,
        window_hours=48,
    )

    assert weather["calibration_hours_used"] > 0
    assert weather["P"].shape == (6, 6)
    assert weather["M"].shape == (6, 6)
    assert 1 <= weather["initial_state_k"] <= 6
    assert 0 in weather["hourly_forcing"]

    age_est = estimate_spill_age(
        area_km2=2.5,
        elongation_ratio=1.8,
        sea_state_k=weather["initial_state_k"],
    )
    assert age_est["min_age_hours"] <= age_est["estimated_age_hours"] <= age_est["max_age_hours"]

    hindcast = run_hindcast(
        lat=test_lat,
        lon=test_lon,
        detect_time=detect_time,
        age_hours=age_est["estimated_age_hours"],
        weather_data=weather,
    )
    assert len(hindcast["centroids"]) >= 1
    assert hindcast["origin_ellipse_geojson"]["geometry"]["type"] == "Polygon"

    forecast = run_forecast(
        lat=test_lat,
        lon=test_lon,
        detect_time=detect_time,
        weather_data=weather,
        horizon_hours=48,
    )
    assert forecast["geojson"]["type"] == "FeatureCollection"
    assert len(forecast["geojson"]["features"]) == 48

    repo_root = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
    output_path = os.path.join(repo_root, "outputs", "drift_output.json")
    written = write_drift_output(hindcast, forecast, age_estimate=age_est, output_path=output_path)

    assert os.path.exists(written)
    with open(written, "r", encoding="utf-8") as f:
        data = json.load(f)

    # Verify contract expected by aquatrace_ais/src/attribution.py
    assert "ais_search_window" in data
    for key in ("center_lat", "center_lon", "radius_km", "time_start", "time_end"):
        assert key in data["ais_search_window"]

    assert "backtrack" in data
    assert "path" in data["backtrack"] and len(data["backtrack"]["path"]) >= 1
    assert "probable_discharge_time" in data["backtrack"]
    assert data["forecast_geojson"]["type"] == "FeatureCollection"
    assert len(data["forecast_geojson"]["features"]) == 48
