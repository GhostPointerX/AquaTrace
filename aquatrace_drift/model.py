"""
aquatrace_drift.model
~~~~~~~~~~~~~~~~~~~~~
Stochastic oil slick horizontal movement, dispersion, spill-age inversion,
backward hindcast, and +48h forward forecast implementing Dąbrowska (2024,
Water 16, 1088) with hourly step Δt = 1 h.
"""

from __future__ import annotations

import json
import math
import os
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Sequence, Tuple, Union

import numpy as np

METERS_PER_DEG_LAT = 111_320.0
DEFAULT_CONFIDENCE = 0.95
RHO_XY_REF = 0.8
SIGMA_SLOPE = 0.2
SIGMA_INTERCEPT = 0.1
RADIUS_SLOPE = 0.5
RADIUS_INTERCEPT = 0.5
# Physical spatial scaling factor (meters per model dispersion unit) for open-sea
# slick dispersion when coupled with hourly Open-Meteo drift forcing.
DISPERSION_UNIT_METERS = 50.0


def _parse_utc_timestamp(ts: Union[str, datetime]) -> datetime:
    if isinstance(ts, datetime):
        dt = ts
    else:
        dt = datetime.fromisoformat(str(ts).replace("Z", "+00:00"))
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _meters_to_latlon_offset(lat: float, dx_m: float, dy_m: float) -> Tuple[float, float]:
    """Convert local (East, North) meter offsets to (dlat, dlon) degrees."""
    dlat = dy_m / METERS_PER_DEG_LAT
    cos_lat = max(math.cos(math.radians(lat)), 1e-6)
    dlon = dx_m / (METERS_PER_DEG_LAT * cos_lat)
    return dlat, dlon


def _latlon_to_meters_offset(
    origin_lat: float, origin_lon: float, target_lat: float, target_lon: float
) -> Tuple[float, float]:
    """Convert (target_lat, target_lon) relative to origin into local (East, North) meters."""
    dy_m = (target_lat - origin_lat) * METERS_PER_DEG_LAT
    cos_lat = max(math.cos(math.radians(origin_lat)), 1e-6)
    dx_m = (target_lon - origin_lon) * (METERS_PER_DEG_LAT * cos_lat)
    return dx_m, dy_m


def oil_thickness_mm(t_hours: float, sea_state_k: int = 1) -> float:
    """
    Time-varying oil slick layer thickness τ^k(t) in (0, 1] mm.
    Starts at τ(1 h) = 1.0 mm and decays monotonically toward ~0.2 mm by t = 9 h
    in mild conditions (k=1), thinning faster in higher sea states k in {2..6}.
    """
    t = max(float(t_hours), 0.0)
    if t <= 1.0:
        return 1.0
    k = max(1, min(6, int(sea_state_k)))
    # Base decay rate anchored so τ(1 h) = 1.0 mm and τ(9 h) = 0.20 mm for k = 1
    lambda_base = math.log(5.0) / 8.0
    sea_state_accel = 1.0 + 0.15 * (k - 1)
    tau = math.exp(-lambda_base * sea_state_accel * (t - 1.0))
    return float(max(min(tau, 1.0), 1e-4))


def generate_state_sequence(
    initial_state_k: int,
    P: np.ndarray,
    M: np.ndarray,
    horizon_hours: int = 48,
    dt_hours: float = 1.0,
    mode: str = "deterministic",
    fixed_sequence: Optional[Sequence[int]] = None,
    rng: Optional[np.random.Generator] = None,
) -> dict:
    """
    Semi-Markov hydro-meteorological state sequence generator (Dąbrowska 2024,
    Section 3.4 & Figures 9, 15).

    Modes:
      - 'deterministic': Uses mean conditional sojourn times M_{k_i, k_{i+1}}
        and selects either `fixed_sequence` (for exact benchmark reproduction)
        or the highest-probability next state from P.
      - 'monte_carlo': Samples next states from P and sojourn durations from
        Exponential(scale=M_{k_i, k_{i+1}}) for stochastic ensemble/ML generation.
    """
    n_steps = int(math.ceil(horizon_hours / dt_hours))
    P_arr = np.asarray(P, dtype=float)
    M_arr = np.asarray(M, dtype=float)

    if mode not in ("deterministic", "monte_carlo"):
        raise ValueError(f"Unsupported mode: {mode!r}. Use 'deterministic' or 'monte_carlo'.")

    if rng is None:
        rng = np.random.default_rng()

    intervals: List[dict] = []
    hourly_states: List[int] = []
    step_boundaries: List[int] = []

    s_prev = 0
    cum_sojourn = 0.0
    seq_idx = 0
    curr_k = int(fixed_sequence[0]) if fixed_sequence else int(initial_state_k)

    while s_prev < n_steps:
        # Determine next state k_{i+1}
        if mode == "deterministic":
            if fixed_sequence is not None and (seq_idx + 1) < len(fixed_sequence):
                next_k = int(fixed_sequence[seq_idx + 1])
            else:
                row = P_arr[curr_k - 1].copy()
                row[curr_k - 1] = 0.0
                if row.sum() <= 0.0:
                    next_k = 2 if curr_k == 1 else 1
                else:
                    next_k = int(np.argmax(row)) + 1
            sojourn_h = float(M_arr[curr_k - 1, next_k - 1])
            if sojourn_h <= 0.0:
                # Fallback if specific (curr_k, next_k) pair has 0 mean sojourn
                positive_m = M_arr[curr_k - 1][M_arr[curr_k - 1] > 0.0]
                sojourn_h = float(np.mean(positive_m)) if len(positive_m) else float(horizon_hours)
        else:
            row = P_arr[curr_k - 1].copy()
            row[curr_k - 1] = 0.0
            row_sum = row.sum()
            if row_sum <= 0.0:
                next_k = 2 if curr_k == 1 else 1
            else:
                probs = row / row_sum
                next_k = int(rng.choice(np.arange(1, 7), p=probs))
            mean_h = float(M_arr[curr_k - 1, next_k - 1])
            if mean_h <= 0.0:
                positive_m = M_arr[curr_k - 1][M_arr[curr_k - 1] > 0.0]
                mean_h = float(np.mean(positive_m)) if len(positive_m) else 6.0
            sojourn_h = float(max(dt_hours, rng.exponential(scale=mean_h)))

        cum_sojourn += sojourn_h
        # Find s_i such that cum_sojourn in ((s_i - 1)*dt, s_i*dt], capped at n_steps
        s_i = min(int(math.ceil(cum_sojourn / dt_hours)), n_steps)
        if s_i <= s_prev:
            s_i = min(s_prev + 1, n_steps)

        domain_count = s_i - s_prev
        intervals.append(
            {
                "interval_index": len(intervals) + 1,
                "state_k": curr_k,
                "next_state_k": next_k,
                "mean_sojourn_hours": round(sojourn_h, 4),
                "cumulative_sojourn_hours": round(cum_sojourn, 4),
                "s_prev": s_prev,
                "s_i": s_i,
                "domain_count": domain_count,
                "steps": list(range(s_prev + 1, s_i + 1)),
            }
        )
        hourly_states.extend([curr_k] * domain_count)
        step_boundaries.append(s_i)

        s_prev = s_i
        curr_k = next_k
        seq_idx += 1

    return {
        "mode": mode,
        "dt_hours": dt_hours,
        "horizon_hours": horizon_hours,
        "intervals": intervals,
        "step_boundaries": step_boundaries,
        "hourly_states": hourly_states,
    }


def _build_covariance_m2(
    sigma_bar_x_m: float, sigma_bar_y_m: float, rho_xy: float, bearing_deg: float
) -> np.ndarray:
    """
    Construct the rotated 2x2 covariance matrix Σ_t in local (East, North) meters^2.
    Local x-axis is aligned along the drift bearing (clockwise from North),
    and local y-axis is perpendicular to it.
    """
    sx = max(float(sigma_bar_x_m), 1e-3)
    sy = max(float(sigma_bar_y_m), 1e-3)
    rho = max(min(float(rho_xy), 0.999), -0.999)

    cov_local = np.array(
        [
            [sx * sx, rho * sx * sy],
            [rho * sx * sy, sy * sy],
        ],
        dtype=float,
    )

    # Unit vector along drift bearing in (East, North): (sin(b), cos(b))
    # Perpendicular unit vector (90 deg CCW from bearing): (-cos(b), sin(b))
    b_rad = math.radians(bearing_deg)
    R = np.array(
        [
            [math.sin(b_rad), -math.cos(b_rad)],
            [math.cos(b_rad), math.sin(b_rad)],
        ],
        dtype=float,
    )
    return R @ cov_local @ R.T


def _ellipse_ring_geojson(
    center_lat: float,
    center_lon: float,
    cov_m2: np.ndarray,
    c2: float,
    num_points: int = 64,
) -> List[List[float]]:
    """
    Generate a closed GeoJSON LinearRing [[lon, lat], ...] for the confidence
    ellipse Δp^T Σ^{-1} Δp = c^2.
    """
    eigvals, eigvecs = np.linalg.eigh(cov_m2)
    eigvals = np.maximum(eigvals, 1e-6)
    scale = math.sqrt(c2)

    angles = np.linspace(0.0, 2.0 * math.pi, num_points, endpoint=False)
    ring: List[List[float]] = []
    for ang in angles:
        # Point on unit circle scaled by sqrt(c^2 * lambda) in eigenbasis
        local_pt = np.array(
            [
                scale * math.sqrt(eigvals[0]) * math.cos(ang),
                scale * math.sqrt(eigvals[1]) * math.sin(ang),
            ]
        )
        en_m = eigvecs @ local_pt
        dlat, dlon = _meters_to_latlon_offset(center_lat, float(en_m[0]), float(en_m[1]))
        ring.append([round(center_lon + dlon, 6), round(center_lat + dlat, 6)])

    ring.append(ring[0])  # Close GeoJSON polygon ring
    return ring


def mahalanobis_distance(vessel_lat: float, vessel_lon: float, ellipse_params: dict) -> float:
    """
    Compute the Mahalanobis distance sqrt(ξ_3(t, k)) for a vessel position
    (vessel_lat, vessel_lon) against a hindcast/forecast ellipse.

    A vessel lies inside the confidence ellipse iff:
        mahalanobis_distance(lat, lon, ellipse_params) <= sqrt(-2 * ln(1 - p))
    """
    center_lat = float(ellipse_params["center_lat"])
    center_lon = float(ellipse_params["center_lon"])
    cov_m2 = np.asarray(ellipse_params["covariance_m2"], dtype=float)

    dx_m, dy_m = _latlon_to_meters_offset(center_lat, center_lon, float(vessel_lat), float(vessel_lon))
    delta = np.array([dx_m, dy_m], dtype=float)

    inv_cov = np.linalg.inv(cov_m2)
    xi3 = float(delta.T @ inv_cov @ delta)
    return math.sqrt(max(xi3, 0.0))


def estimate_spill_age(
    area_km2: float,
    elongation_ratio: float = 1.0,
    sea_state_k: int = 1,
) -> dict:
    """
    Invert Dąbrowska's slick spreading/radius curve using the SAR-measured slick
    area A_obs (equivalent radius R_obs = sqrt(A_obs / pi)) and live sea state k.

    Returns:
      {
        'estimated_age_hours': float,
        'min_age_hours': float,
        'max_age_hours': float,
        'equivalent_radius_km': float,
        'sea_state_k': int,
      }
    """
    area = max(float(area_km2), 1e-4)
    elong = max(float(elongation_ratio), 1.0)
    k = max(1, min(6, int(sea_state_k)))

    eq_radius_km = math.sqrt(area / math.pi)
    eq_radius_m = eq_radius_km * 1000.0

    # Sea-state spreading acceleration (harsher wind/waves accelerate dispersion)
    sea_state_factor = 1.0 + 0.25 * (k - 1)
    # Elongated windrows spread slightly faster along the wind axis
    elong_factor = 1.0 + 0.08 * math.log(elong)

    # Invert R(t) = DISPERSION_UNIT_METERS * sea_state_factor * elong_factor * (0.5*t + 0.5)
    effective_scale = DISPERSION_UNIT_METERS * sea_state_factor * elong_factor
    raw_age_h = ((eq_radius_m / effective_scale) - RADIUS_INTERCEPT) / RADIUS_SLOPE
    est_age = float(np.clip(raw_age_h, 1.0, 48.0))

    # ±25% uncertainty window (at least ±1.0 h)
    half_window = max(1.0, 0.25 * est_age)
    min_age = max(0.5, est_age - half_window)
    max_age = min(48.0, est_age + half_window)

    return {
        "estimated_age_hours": round(est_age, 2),
        "min_age_hours": round(min_age, 2),
        "max_age_hours": round(max_age, 2),
        "equivalent_radius_km": round(eq_radius_km, 3),
        "sea_state_k": k,
    }


def _get_forcing_at_offset(weather_data: dict, offset_h: int) -> dict:
    forcing_map = weather_data.get("hourly_forcing") or {}
    if offset_h in forcing_map:
        return forcing_map[offset_h]
    if str(offset_h) in forcing_map:
        return forcing_map[str(offset_h)]
    # Fallback to nearest available offset
    if forcing_map:
        numeric_keys = sorted(int(k) for k in forcing_map.keys())
        nearest = min(numeric_keys, key=lambda k: abs(k - offset_h))
        return forcing_map.get(nearest) or forcing_map[str(nearest)]
    return {
        "vx_ms": 0.0,
        "vy_ms": 0.0,
        "drift_bearing_deg": 0.0,
        "sea_state_k": int(weather_data.get("initial_state_k", 1)),
    }


def run_hindcast(
    lat: float,
    lon: float,
    detect_time: Union[str, datetime],
    age_hours: float,
    weather_data: dict,
    confidence: float = DEFAULT_CONFIDENCE,
) -> dict:
    """
    Backward hindcast: step backward hour-by-hour by `age_hours` from the SAR
    detection point (lat, lon, detect_time) using historical hourly Open-Meteo
    wind/current vectors, chaining Dąbrowska's elliptical dispersion uncertainty
    to produce the 95% Origin Probability Ellipse.
    """
    t_detect = _parse_utc_timestamp(detect_time)
    steps = max(1, int(round(float(age_hours))))
    c2 = -2.0 * math.log(1.0 - confidence)

    curr_lat = float(lat)
    curr_lon = float(lon)
    centroids: List[dict] = []

    cum_radius_units = 0.0
    prev_state_k: Optional[int] = None
    steps_in_curr_state = 0

    for step in range(1, steps + 1):
        offset_h = -(step - 1)
        f = _get_forcing_at_offset(weather_data, offset_h)
        vx_ms = float(f.get("vx_ms", 0.0))
        vy_ms = float(f.get("vy_ms", 0.0))
        state_k = int(f.get("sea_state_k", weather_data.get("initial_state_k", 1)))
        bearing_deg = float(f.get("drift_bearing_deg", 0.0))

        # Invert drift vector by 1 hour (3600 s)
        dlat, dlon = _meters_to_latlon_offset(curr_lat, -vx_ms * 3600.0, -vy_ms * 3600.0)
        curr_lat += dlat
        curr_lon += dlon

        # Chained radius accumulation across hydro-meteorological states (Eqs. 46-47)
        if prev_state_k is not None and state_k != prev_state_k:
            cum_radius_units += RADIUS_SLOPE * steps_in_curr_state + RADIUS_INTERCEPT
            steps_in_curr_state = 1
        else:
            steps_in_curr_state += 1
        prev_state_k = state_k

        t_step = float(step)
        tau_mm = oil_thickness_mm(t_step, state_k)
        sigma_t = SIGMA_SLOPE * t_step + SIGMA_INTERCEPT
        r_curr = RADIUS_SLOPE * steps_in_curr_state + RADIUS_INTERCEPT
        sigma_bar_units = sigma_t + cum_radius_units + r_curr

        sea_state_scale = 1.0 + 0.15 * (state_k - 1)
        sigma_bar_x_m = sigma_bar_units * DISPERSION_UNIT_METERS * sea_state_scale
        sigma_bar_y_m = sigma_bar_units * DISPERSION_UNIT_METERS * sea_state_scale * max(0.35, tau_mm)
        cov_m2 = _build_covariance_m2(sigma_bar_x_m, sigma_bar_y_m, RHO_XY_REF, bearing_deg)

        step_dt = t_detect - timedelta(hours=step)
        centroids.append(
            {
                "step_hours_back": step,
                "lat": round(curr_lat, 6),
                "lon": round(curr_lon, 6),
                "time": step_dt.isoformat(),
                "sea_state_k": state_k,
                "thickness_mm": round(tau_mm, 4),
                "drift_bearing_deg": round(bearing_deg, 2),
                "mu": [round(curr_lon, 6), round(curr_lat, 6)],
                "sigma_bar_x_m": round(sigma_bar_x_m, 2),
                "sigma_bar_y_m": round(sigma_bar_y_m, 2),
                "rho_xy": RHO_XY_REF,
                "covariance_m2": cov_m2.tolist(),
                "c2": round(c2, 6),
            }
        )

    origin = centroids[-1]
    origin_cov = np.asarray(origin["covariance_m2"], dtype=float)
    ring = _ellipse_ring_geojson(origin["lat"], origin["lon"], origin_cov, c2)

    # Equivalent search radius in km covering the major semi-axis of the 95% ellipse
    max_eigval = float(np.max(np.linalg.eigvalsh(origin_cov)))
    major_axis_km = math.sqrt(max_eigval * c2) / 1000.0
    search_radius_km = round(max(major_axis_km * 1.25, 5.0), 2)

    origin_ellipse_params = {
        "center_lat": origin["lat"],
        "center_lon": origin["lon"],
        "mu": origin["mu"],
        "covariance_m2": origin["covariance_m2"],
        "sigma_bar_x_m": origin["sigma_bar_x_m"],
        "sigma_bar_y_m": origin["sigma_bar_y_m"],
        "rho_xy": RHO_XY_REF,
        "bearing_deg": origin["drift_bearing_deg"],
        "confidence": confidence,
        "c2": c2,
        "sea_state_k": origin["sea_state_k"],
        "probable_discharge_time": origin["time"],
    }

    origin_ellipse_geojson = {
        "type": "Feature",
        "properties": {
            "kind": "origin_probability_ellipse",
            "confidence": confidence,
            "probable_discharge_time": origin["time"],
            "age_hours": steps,
            "sea_state_k": origin["sea_state_k"],
            "c2": round(c2, 6),
        },
        "geometry": {
            "type": "Polygon",
            "coordinates": [ring],
        },
    }

    return {
        "detect_lat": float(lat),
        "detect_lon": float(lon),
        "detect_time": t_detect.isoformat(),
        "age_hours": steps,
        "probable_discharge_time": origin["time"],
        "centroids": centroids,
        "origin_ellipse_params": origin_ellipse_params,
        "origin_ellipse_geojson": origin_ellipse_geojson,
        "ais_search_window": {
            "center_lat": origin["lat"],
            "center_lon": origin["lon"],
            "radius_km": search_radius_km,
            "time_start": (t_detect - timedelta(hours=steps + 2)).isoformat(),
            "time_end": t_detect.isoformat(),
        },
    }


def run_forecast(
    lat: float,
    lon: float,
    detect_time: Union[str, datetime],
    weather_data: dict,
    horizon_hours: int = 48,
    confidence: float = DEFAULT_CONFIDENCE,
    mode: str = "deterministic",
    fixed_sequence: Optional[Sequence[int]] = None,
    rng: Optional[np.random.Generator] = None,
) -> dict:
    """
    Forward forecast: step forward +horizon_hours (default +48 h) using
    Dąbrowska's semi-Markov state sequence and chained elliptical dispersion
    domains (Eqs. 28-31, 44-47), exporting an hourly GeoJSON FeatureCollection.
    """
    t_detect = _parse_utc_timestamp(detect_time)
    c2 = -2.0 * math.log(1.0 - confidence)

    P = np.asarray(weather_data["P"], dtype=float)
    M = np.asarray(weather_data["M"], dtype=float)
    init_k = int(weather_data.get("initial_state_k", 1))

    seq = generate_state_sequence(
        initial_state_k=init_k,
        P=P,
        M=M,
        horizon_hours=horizon_hours,
        dt_hours=1.0,
        mode=mode,
        fixed_sequence=fixed_sequence,
        rng=rng,
    )

    curr_lat = float(lat)
    curr_lon = float(lon)
    cum_mx = 0.0
    cum_my = 0.0
    completed_radii_sum = 0.0

    features: List[dict] = []
    hourly_domains: List[dict] = []

    for interval in seq["intervals"]:
        k_i = interval["state_k"]
        s_prev = interval["s_prev"]
        b_i = interval["domain_count"]
        last_mx_in_interval = 0.0
        last_my_in_interval = 0.0

        for a_i in range(1, b_i + 1):
            step = s_prev + a_i
            t_total = float(step)
            t_local = float(a_i)
            tau_mm = oil_thickness_mm(t_total, k_i)

            # Dąbrowska Eqs. 44-45: local drift trend m_X(a_i) = a_i, m_Y(a_i) = a_i * τ^k(t)
            mx_local = t_local
            my_local = t_local * tau_mm
            mx_cum = cum_mx + mx_local
            my_cum = cum_my + my_local
            last_mx_in_interval = mx_local
            last_my_in_interval = my_local

            # Dąbrowska Eqs. 46-47: chained standard deviations including slick radii
            sigma_t = SIGMA_SLOPE * t_total + SIGMA_INTERCEPT
            r_curr = RADIUS_SLOPE * t_local + RADIUS_INTERCEPT
            sigma_bar_units = sigma_t + completed_radii_sum + r_curr

            # Advance geographic centroid using live/forecast Open-Meteo hourly drift
            f = _get_forcing_at_offset(weather_data, step)
            vx_ms = float(f.get("vx_ms", 0.0))
            vy_ms = float(f.get("vy_ms", 0.0))
            bearing_deg = float(f.get("drift_bearing_deg", 0.0))

            dlat, dlon = _meters_to_latlon_offset(curr_lat, vx_ms * 3600.0, vy_ms * 3600.0)
            curr_lat += dlat
            curr_lon += dlon

            sea_state_scale = 1.0 + 0.15 * (k_i - 1)
            sigma_bar_x_m = sigma_bar_units * DISPERSION_UNIT_METERS * sea_state_scale
            sigma_bar_y_m = sigma_bar_units * DISPERSION_UNIT_METERS * sea_state_scale * max(0.35, tau_mm)
            cov_m2 = _build_covariance_m2(sigma_bar_x_m, sigma_bar_y_m, RHO_XY_REF, bearing_deg)
            ring = _ellipse_ring_geojson(curr_lat, curr_lon, cov_m2, c2)

            step_dt = t_detect + timedelta(hours=step)
            domain_meta = {
                "hour": step,
                "timestamp": step_dt.isoformat(),
                "sea_state_k": k_i,
                "center_lat": round(curr_lat, 6),
                "center_lon": round(curr_lon, 6),
                "thickness_mm": round(tau_mm, 4),
                "m_x_model": round(mx_cum, 4),
                "m_y_model": round(my_cum, 4),
                "sigma_bar_x_m": round(sigma_bar_x_m, 2),
                "sigma_bar_y_m": round(sigma_bar_y_m, 2),
                "rho_xy": RHO_XY_REF,
                "bearing_deg": round(bearing_deg, 2),
                "covariance_m2": cov_m2.tolist(),
                "confidence": confidence,
                "c2": round(c2, 6),
            }
            hourly_domains.append(domain_meta)

            features.append(
                {
                    "type": "Feature",
                    "properties": {
                        "hour": step,
                        "timestamp": step_dt.isoformat(),
                        "sea_state_k": k_i,
                        "thickness_mm": round(tau_mm, 4),
                        "confidence": confidence,
                        "center_lat": round(curr_lat, 6),
                        "center_lon": round(curr_lon, 6),
                        "drift_bearing_deg": round(bearing_deg, 2),
                    },
                    "geometry": {
                        "type": "Polygon",
                        "coordinates": [ring],
                    },
                }
            )

        cum_mx += last_mx_in_interval
        cum_my += last_my_in_interval
        completed_radii_sum += RADIUS_SLOPE * float(b_i) + RADIUS_INTERCEPT

    return {
        "detect_lat": float(lat),
        "detect_lon": float(lon),
        "detect_time": t_detect.isoformat(),
        "horizon_hours": horizon_hours,
        "confidence": confidence,
        "state_sequence": seq,
        "hourly_domains": hourly_domains,
        "geojson": {
            "type": "FeatureCollection",
            "features": features,
        },
    }


def write_drift_output(
    hindcast_result: dict,
    forecast_result: dict,
    age_estimate: Optional[dict] = None,
    output_path: str = "outputs/drift_output.json",
) -> str:
    """
    Serialize hindcast & forecast results to `outputs/drift_output.json`
    matching the contract expected by `aquatrace_ais/src/attribution.py`:
      - ais_search_window: {center_lat, center_lon, radius_km, time_start, time_end}
      - backtrack: {path: [{lat, lon, time, ...}], probable_discharge_time, origin_ellipse, ...}
      - forecast_geojson: GeoJSON FeatureCollection
    """
    out_dir = os.path.dirname(os.path.abspath(output_path))
    os.makedirs(out_dir, exist_ok=True)

    payload: Dict[str, Any] = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "model": "Dabrowska-2024-SemiMarkov-Elliptical",
        "ais_search_window": hindcast_result["ais_search_window"],
        "backtrack": {
            "probable_discharge_time": hindcast_result["probable_discharge_time"],
            "path": [
                {
                    "lat": c["lat"],
                    "lon": c["lon"],
                    "time": c["time"],
                    "step_hours_back": c["step_hours_back"],
                    "sea_state_k": c["sea_state_k"],
                    "thickness_mm": c["thickness_mm"],
                }
                for c in hindcast_result["centroids"]
            ],
            "origin_ellipse": hindcast_result["origin_ellipse_params"],
            "origin_ellipse_geojson": hindcast_result["origin_ellipse_geojson"],
        },
        "spill_age_estimate": age_estimate,
        "forecast_summary": {
            "horizon_hours": forecast_result["horizon_hours"],
            "confidence": forecast_result["confidence"],
            "intervals": forecast_result["state_sequence"]["intervals"],
        },
        "forecast_geojson": forecast_result["geojson"],
    }

    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2)

    return output_path
