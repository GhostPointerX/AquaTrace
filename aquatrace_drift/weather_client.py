"""
aquatrace_drift.weather_client
~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
Dynamic Open-Meteo Historical Weather, Forecast Weather, and Marine API client.
Calibrates Dąbrowska's (2024) 6-state semi-Markov hydro-meteorological matrices
(P and M) empirically from local 90-day hourly history, falling back to Bornholm
Basin reference priors ONLY for unobserved rare storm states (k in {3, 4, 5, 6}).
"""

from __future__ import annotations

import math
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional, Sequence, Tuple, Union

import numpy as np
import requests

# ---------------------------------------------------------------------------
# Bornholm Basin Reference Priors (Dąbrowska 2024, Figure 14 & Eq. 48)
# Used STRICTLY as storm-state fallback priors and unit-test benchmarks.
# ---------------------------------------------------------------------------

P_REF = np.array(
    [
        [0.00, 0.98, 0.00, 0.00, 0.02, 0.00],  # Row 1 (k=1)
        [0.70, 0.00, 0.00, 0.00, 0.30, 0.00],  # Row 2 (k=2)
        [0.00, 0.92, 0.00, 0.00, 0.08, 0.00],  # Row 3 (k=3)
        [0.00, 0.00, 0.00, 0.00, 1.00, 0.00],  # Row 4 (k=4)
        [0.00, 0.76, 0.01, 0.00, 0.00, 0.23],  # Row 5 (k=5)
        [0.00, 0.41, 0.15, 0.00, 0.44, 0.00],  # Row 6 (k=6)
    ],
    dtype=float,
)

M_REF_HOURS = np.array(
    [
        [0.00, 162.97, 0.00, 6.00, 16.24, 0.00],  # Row 1 (k=1)
        [32.39, 0.00, 0.00, 0.00, 26.96, 0.00],   # Row 2 (k=2)
        [0.00, 3.00, 0.00, 0.00, 3.00, 0.00],     # Row 3 (k=3)
        [0.00, 0.00, 0.00, 0.00, 3.00, 0.00],     # Row 4 (k=4)
        [0.00, 12.34, 6.00, 0.00, 0.00, 9.20],    # Row 5 (k=5)
        [0.00, 13.33, 14.25, 0.00, 15.28, 0.00],  # Row 6 (k=6)
    ],
    dtype=float,
)

OPEN_METEO_ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive"
OPEN_METEO_FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
OPEN_METEO_MARINE_URL = "https://marine-api.open-meteo.com/v1/marine"

DEFAULT_TIMEOUT_S = 30
WIND_DRIFT_FACTOR = 0.03
CORIOLIS_DEFLECTION_DEG = 15.0


def _parse_utc_timestamp(ts: Union[str, datetime]) -> datetime:
    """Parse an ISO-8601 string or datetime into a timezone-aware UTC datetime."""
    if isinstance(ts, datetime):
        dt = ts
    else:
        dt = datetime.fromisoformat(str(ts).replace("Z", "+00:00"))
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _floor_hour(dt: datetime) -> datetime:
    return dt.replace(minute=0, second=0, microsecond=0)


def classify_sea_state(wind_speed_ms: float, wave_height_m: float) -> int:
    """
    Discretize hourly wind speed (m/s) and wave height (m) into Dąbrowska's
    m = 6 hydro-meteorological states (Figure 12):
      - wind < 17 m/s:  wave < 2 -> 1,  2 <= wave < 5 -> 2,  wave >= 5 -> 3
      - wind >= 17 m/s: wave < 2 -> 4,  2 <= wave < 5 -> 5,  wave >= 5 -> 6
    """
    w = 0.0 if wind_speed_ms is None or math.isnan(wind_speed_ms) else float(wind_speed_ms)
    h = 0.0 if wave_height_m is None or math.isnan(wave_height_m) else float(wave_height_m)

    if w < 17.0:
        if h < 2.0:
            return 1
        if h < 5.0:
            return 2
        return 3
    else:
        if h < 2.0:
            return 4
        if h < 5.0:
            return 5
        return 6


def calibrate_semi_markov(states: Sequence[int]) -> Tuple[np.ndarray, np.ndarray]:
    """
    Empirically calibrate the 6x6 transition probability matrix P and mean
    conditional sojourn time matrix M (hours) from an hourly sequence of
    states k in {1..6}.

    Falls back to Bornholm Basin reference priors (P_REF, M_REF_HOURS) for any
    rare storm state (k in {3, 4, 5, 6}) with zero observed outgoing transitions
    (and for any state with zero observed outgoing transitions so P remains valid).
    """
    n_states = 6
    counts = np.zeros((n_states, n_states), dtype=float)
    sojourn_sums = np.zeros((n_states, n_states), dtype=float)

    if len(states) >= 2:
        # Collapse consecutive identical hourly states into runs (state, duration_hours)
        runs: List[Tuple[int, int]] = []
        curr_state = int(states[0])
        curr_len = 1
        for s in states[1:]:
            s_int = int(s)
            if s_int == curr_state:
                curr_len += 1
            else:
                runs.append((curr_state, curr_len))
                curr_state = s_int
                curr_len = 1
        runs.append((curr_state, curr_len))

        for (s_from, dur_h), (s_to, _) in zip(runs[:-1], runs[1:]):
            if s_from != s_to and 1 <= s_from <= n_states and 1 <= s_to <= n_states:
                i, j = s_from - 1, s_to - 1
                counts[i, j] += 1.0
                sojourn_sums[i, j] += float(dur_h)

    P = np.zeros((n_states, n_states), dtype=float)
    M = np.zeros((n_states, n_states), dtype=float)

    for i in range(n_states):
        row_total = counts[i].sum()
        if row_total > 0.0:
            P[i] = counts[i] / row_total
            for j in range(n_states):
                if counts[i, j] > 0.0:
                    M[i, j] = sojourn_sums[i, j] / counts[i, j]
        else:
            # No observed outgoing transitions (e.g., rare storm states k in {3,4,5,6}):
            # fall back to Bornholm Basin reference priors.
            P[i] = P_REF[i].copy()
            M[i] = M_REF_HOURS[i].copy()

    np.fill_diagonal(P, 0.0)
    np.fill_diagonal(M, 0.0)
    return P, M


def compute_surface_drift_vector(
    lat: float,
    wind_speed_ms: float,
    wind_direction_from_deg: float,
    current_velocity_ms: float,
    current_direction_to_deg: float,
) -> Tuple[float, float]:
    """
    Compute net hourly surface drift vector (vx, vy) in m/s (East, North):
      net_drift = ocean_current + 0.03 * wind_vector_rotated_by_coriolis

    Conventions (Open-Meteo):
      - wind_direction_10m is meteorological FROM direction (deg clockwise from N),
        so wind blows TOWARD (wind_dir + 180) % 360.
      - Coriolis deflection: +15 deg (right) in Northern Hemisphere (lat >= 0),
        -15 deg (left) in Southern Hemisphere (lat < 0).
      - ocean_current_direction is the direction the current flows TOWARD (deg CW from N).
    """
    w_spd = 0.0 if wind_speed_ms is None or math.isnan(wind_speed_ms) else float(wind_speed_ms)
    w_from = 0.0 if wind_direction_from_deg is None or math.isnan(wind_direction_from_deg) else float(wind_direction_from_deg)
    c_spd = 0.0 if current_velocity_ms is None or math.isnan(current_velocity_ms) else float(current_velocity_ms)
    c_to = 0.0 if current_direction_to_deg is None or math.isnan(current_direction_to_deg) else float(current_direction_to_deg)

    coriolis_sign = 1.0 if lat >= 0.0 else -1.0
    wind_to_deg = (w_from + 180.0 + coriolis_sign * CORIOLIS_DEFLECTION_DEG) % 360.0
    wind_drift_spd = WIND_DRIFT_FACTOR * w_spd

    wind_rad = math.radians(wind_to_deg)
    curr_rad = math.radians(c_to % 360.0)

    vx = c_spd * math.sin(curr_rad) + wind_drift_spd * math.sin(wind_rad)
    vy = c_spd * math.cos(curr_rad) + wind_drift_spd * math.cos(wind_rad)
    return vx, vy


def _http_get_json(url: str, params: dict, timeout: int = DEFAULT_TIMEOUT_S) -> dict:
    resp = requests.get(url, params=params, timeout=timeout)
    resp.raise_for_status()
    return resp.json()


def _merge_hourly_series(
    target: Dict[str, Dict[str, Optional[float]]],
    payload: dict,
    fields: Sequence[str],
) -> None:
    hourly = payload.get("hourly") or {}
    times = hourly.get("time") or []
    for idx, t_str in enumerate(times):
        # Normalize Open-Meteo 'YYYY-MM-DDTHH:MM' to UTC ISO string
        key = t_str[:16]
        row = target.setdefault(key, {})
        for field in fields:
            vals = hourly.get(field)
            if vals is not None and idx < len(vals) and vals[idx] is not None:
                row[field] = float(vals[idx])


def _fetch_weather_window(
    lat: float,
    lon: float,
    start_dt: datetime,
    end_dt: datetime,
    fields: Sequence[str],
    timeout: int = DEFAULT_TIMEOUT_S,
) -> Dict[str, Dict[str, Optional[float]]]:
    """
    Fetch hourly atmospheric variables from Open-Meteo, seamlessly bridging
    the Forecast API (covers up to 92 past days + 16 forecast days in ~1s)
    and the Historical Archive API (for older multi-year historical dates).
    """
    now_utc = datetime.now(timezone.utc)
    forecast_earliest = (now_utc - timedelta(days=92)).date()
    archive_cutoff = (now_utc - timedelta(days=5)).date()
    max_fc_date = (now_utc + timedelta(days=15)).date()
    start_date = start_dt.date()
    end_date = end_dt.date()

    merged: Dict[str, Dict[str, Optional[float]]] = {}
    hourly_csv = ",".join(fields)

    # Fast path: entire window lies within the Forecast API's [now-92d, now+15d] range
    if start_date >= forecast_earliest:
        fc_end = min(end_date, max_fc_date)
        if start_date <= fc_end:
            fc_params = {
                "latitude": round(lat, 5),
                "longitude": round(lon, 5),
                "start_date": start_date.isoformat(),
                "end_date": fc_end.isoformat(),
                "hourly": hourly_csv,
                "wind_speed_unit": "ms",
                "timezone": "UTC",
            }
            data = _http_get_json(OPEN_METEO_FORECAST_URL, fc_params, timeout=timeout)
            _merge_hourly_series(merged, data, fields)
        return merged

    # Historical path: fetch older dates from Archive API, and recent/future from Forecast API
    arch_end = min(end_date, archive_cutoff)
    if start_date <= arch_end:
        arch_params = {
            "latitude": round(lat, 5),
            "longitude": round(lon, 5),
            "start_date": start_date.isoformat(),
            "end_date": arch_end.isoformat(),
            "hourly": hourly_csv,
            "wind_speed_unit": "ms",
            "timezone": "UTC",
        }
        data = _http_get_json(OPEN_METEO_ARCHIVE_URL, arch_params, timeout=max(timeout, 45))
        _merge_hourly_series(merged, data, fields)

    if end_date > archive_cutoff:
        fc_start = max(start_date, archive_cutoff + timedelta(days=1))
        fc_end = min(end_date, max_fc_date)
        if fc_start <= fc_end:
            fc_params = {
                "latitude": round(lat, 5),
                "longitude": round(lon, 5),
                "start_date": fc_start.isoformat(),
                "end_date": fc_end.isoformat(),
                "hourly": hourly_csv,
                "wind_speed_unit": "ms",
                "timezone": "UTC",
            }
            data = _http_get_json(OPEN_METEO_FORECAST_URL, fc_params, timeout=timeout)
            _merge_hourly_series(merged, data, fields)

    return merged


def _fetch_marine_window(
    lat: float,
    lon: float,
    start_dt: datetime,
    end_dt: datetime,
    fields: Sequence[str],
    timeout: int = DEFAULT_TIMEOUT_S,
) -> Dict[str, Dict[str, Optional[float]]]:
    """Fetch hourly marine variables (waves & ocean currents) from Open-Meteo Marine API."""
    now_utc = datetime.now(timezone.utc)
    max_marine_date = (now_utc + timedelta(days=7)).date()
    start_date = start_dt.date()
    end_date = min(end_dt.date(), max_marine_date)

    merged: Dict[str, Dict[str, Optional[float]]] = {}
    if start_date > end_date:
        return merged

    params = {
        "latitude": round(lat, 5),
        "longitude": round(lon, 5),
        "start_date": start_date.isoformat(),
        "end_date": end_date.isoformat(),
        "hourly": ",".join(fields),
        "timezone": "UTC",
    }
    data = _http_get_json(OPEN_METEO_MARINE_URL, params, timeout=timeout)
    _merge_hourly_series(merged, data, fields)
    return merged


def fetch_weather_and_calibrate(
    lat: float,
    lon: float,
    timestamp: Union[str, datetime],
    lookback_days: int = 90,
    window_hours: int = 48,
    timeout: int = DEFAULT_TIMEOUT_S,
) -> dict:
    """
    Fetch live/historical Open-Meteo atmospheric & marine forcing for any
    (lat, lon, timestamp) and calibrate the local 6x6 semi-Markov matrices.

    1. Queries past `lookback_days` (default 90) of hourly `wind_speed_10m` and
       `wave_height` to calibrate P and M (with storm-state fallback to P_REF/M_REF_HOURS).
    2. Queries `[-window_hours, +window_hours]` (default [-48h, +48h]) of hourly
       wind, wave height, and ocean currents around `timestamp`.
    3. Computes net hourly surface drift vectors (vx, vy) in m/s with Coriolis deflection.
    """
    t0 = _floor_hour(_parse_utc_timestamp(timestamp))
    cal_start = t0 - timedelta(days=lookback_days)
    win_start = t0 - timedelta(hours=window_hours)
    win_end = t0 + timedelta(hours=window_hours)

    # Fetch atmospheric data covering both 90-day calibration and [-48h, +48h]
    weather_series = _fetch_weather_window(
        lat,
        lon,
        cal_start,
        win_end,
        fields=["wind_speed_10m", "wind_direction_10m"],
        timeout=timeout,
    )

    # Fetch marine data covering both 90-day calibration and [-48h, +48h]
    marine_series = _fetch_marine_window(
        lat,
        lon,
        cal_start,
        win_end,
        fields=["wave_height", "ocean_current_velocity", "ocean_current_direction"],
        timeout=timeout,
    )

    # 1. Build 90-day hourly state sequence for empirical semi-Markov calibration
    cal_states: List[int] = []
    cursor = cal_start
    while cursor <= t0:
        key = cursor.strftime("%Y-%m-%dT%H:%M")
        w_row = weather_series.get(key, {})
        m_row = marine_series.get(key, {})
        w_spd = w_row.get("wind_speed_10m")
        w_hgt = m_row.get("wave_height")
        if w_spd is not None and w_hgt is not None:
            cal_states.append(classify_sea_state(w_spd, w_hgt))
        cursor += timedelta(hours=1)

    P, M = calibrate_semi_markov(cal_states)

    # 2. Build [-window_hours, +window_hours] hourly forcing table
    hourly_forcing: Dict[int, dict] = {}
    last_valid = {
        "wind_speed_10m": 0.0,
        "wind_direction_10m": 0.0,
        "wave_height": 0.5,
        "ocean_current_velocity": 0.0,
        "ocean_current_direction": 0.0,
    }

    for offset_h in range(-window_hours, window_hours + 1):
        dt_h = t0 + timedelta(hours=offset_h)
        key = dt_h.strftime("%Y-%m-%dT%H:%M")
        w_row = weather_series.get(key, {})
        m_row = marine_series.get(key, {})

        wind_spd = w_row.get("wind_speed_10m", last_valid["wind_speed_10m"])
        wind_dir = w_row.get("wind_direction_10m", last_valid["wind_direction_10m"])
        wave_h = m_row.get("wave_height", last_valid["wave_height"])
        curr_v = m_row.get("ocean_current_velocity", last_valid["ocean_current_velocity"])
        curr_d = m_row.get("ocean_current_direction", last_valid["ocean_current_direction"])

        last_valid = {
            "wind_speed_10m": wind_spd,
            "wind_direction_10m": wind_dir,
            "wave_height": wave_h,
            "ocean_current_velocity": curr_v,
            "ocean_current_direction": curr_d,
        }

        state_k = classify_sea_state(wind_spd, wave_h)
        vx, vy = compute_surface_drift_vector(lat, wind_spd, wind_dir, curr_v, curr_d)
        drift_spd = math.hypot(vx, vy)
        drift_bearing_deg = (math.degrees(math.atan2(vx, vy)) + 360.0) % 360.0

        hourly_forcing[offset_h] = {
            "offset_hours": offset_h,
            "timestamp": dt_h.isoformat(),
            "wind_speed_10m": round(float(wind_spd), 3),
            "wind_direction_10m": round(float(wind_dir), 2),
            "wave_height": round(float(wave_h), 3),
            "ocean_current_velocity": round(float(curr_v), 4),
            "ocean_current_direction": round(float(curr_d), 2),
            "sea_state_k": state_k,
            "vx_ms": round(vx, 5),
            "vy_ms": round(vy, 5),
            "drift_speed_ms": round(drift_spd, 5),
            "drift_bearing_deg": round(drift_bearing_deg, 2),
        }

    initial_state_k = hourly_forcing[0]["sea_state_k"]

    return {
        "lat": float(lat),
        "lon": float(lon),
        "timestamp": t0.isoformat(),
        "lookback_days": int(lookback_days),
        "calibration_hours_used": len(cal_states),
        "initial_state_k": initial_state_k,
        "P": P,
        "M": M,
        "hourly_forcing": hourly_forcing,
    }
