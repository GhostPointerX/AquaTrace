"""
aquatrace_ml.predictor
~~~~~~~~~~~~~~~~~~~~~~
CPU-portable XGBoost + native TreeSHAP culprit predictor.
Loads aquatrace_ml/models/culprit_xgb.json, extracts the 12 physics + AIS
kinematic features for each candidate vessel against the Dąbrowska 95% origin
ellipse, and returns culprit probability (0-100%), status (SUSPECT / CLEARED),
and human-readable TreeSHAP forensic reasons.
"""

from __future__ import annotations

import json
import math
import os
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

import numpy as np
import pandas as pd
import xgboost as xgb

from aquatrace_drift.model import mahalanobis_distance

DEFAULT_MODEL_PATH = os.path.join(os.path.dirname(__file__), "models", "culprit_xgb.json")
DEFAULT_SCHEMA_PATH = os.path.join(os.path.dirname(__file__), "models", "feature_schema.json")
THRESHOLD_95 = math.sqrt(-2.0 * math.log(0.05))  # ~2.4477

FEATURE_NAMES: List[str] = [
    "min_mahalanobis_to_origin",
    "mahalanobis_at_discharge",
    "time_offset_from_discharge_hrs",
    "min_dist_to_current_slick_km",
    "time_inside_origin_ellipse_hrs",
    "ais_gap_near_origin_hrs",
    "speed_drop_ratio",
    "heading_change_deg",
    "sea_state_k",
    "oil_thickness_mm",
    "spill_age_hrs",
    "vessel_type_risk",
]


def _haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2.0) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2.0) ** 2
    return 2.0 * r * math.asin(min(1.0, math.sqrt(a)))


def _vessel_type_risk(vessel_type: Optional[str]) -> float:
    t = str(vessel_type or "").lower()
    if any(k in t for k in ("tanker", "oil", "chemical", "lng", "lpg")):
        return 1.0
    if any(k in t for k in ("cargo", "bulk", "container", "freight")):
        return 0.6
    if any(k in t for k in ("tug", "supply", "service", "dredg", "offshore")):
        return 0.4
    return 0.2


def _parse_ts(val: Any) -> pd.Timestamp:
    ts = pd.Timestamp(val)
    if ts.tzinfo is None:
        ts = ts.tz_localize("UTC")
    return ts.tz_convert("UTC")


def _format_shap_reason(feature: str, value: float, shap_val: float) -> str:
    direction = "supports culprit" if shap_val > 0 else "clears vessel"
    if feature == "min_mahalanobis_to_origin":
        rel = "inside 95% origin ellipse" if value <= THRESHOLD_95 else "outside 95% origin ellipse"
        return f"Min origin Mahalanobis d={value:.2f} ({rel}) [{direction}]"
    if feature == "mahalanobis_at_discharge":
        return f"Mahalanobis d={value:.2f} at discharge time t0 [{direction}]"
    if feature == "time_offset_from_discharge_hrs":
        timing = f"{abs(value):.1f}h {'after' if value > 0 else 'before'} discharge"
        return f"Closest approach {timing} [{direction}]"
    if feature == "min_dist_to_current_slick_km":
        return f"Distance to current SAR slick {value:.1f} km [{direction}]"
    if feature == "time_inside_origin_ellipse_hrs":
        return f"Spent {value:.2f}h inside 95% origin ellipse [{direction}]"
    if feature == "ais_gap_near_origin_hrs":
        return f"AIS gap near origin {value:.2f}h [{direction}]"
    if feature == "speed_drop_ratio":
        return f"Speed ratio near origin {value:.2f}x cruise [{direction}]"
    if feature == "heading_change_deg":
        return f"Course change {value:.1f} deg near origin [{direction}]"
    return f"{feature}={value:.2f} [{direction}]"


def extract_vessel_features(
    track_df: pd.DataFrame,
    origin_ellipse_params: Dict[str, Any],
    detect_lat: float,
    detect_lon: float,
    detect_time: str,
    spill_age_hrs: float,
    sea_state_k: int,
    oil_thickness_mm: float,
) -> Dict[str, float]:
    """Extract the 12 physics + AIS kinematic features for a single vessel track."""
    df = track_df.copy()
    df["ts"] = df["timestamp"].apply(_parse_ts)
    df = df.sort_values("ts").reset_index(drop=True)

    t_discharge = _parse_ts(origin_ellipse_params["probable_discharge_time"])
    t_detect = _parse_ts(detect_time)

    mahas = [
        mahalanobis_distance(float(r["lat"]), float(r["lon"]), origin_ellipse_params)
        for _, r in df.iterrows()
    ]
    df["maha"] = mahas
    df["dt_t0_hrs"] = (df["ts"] - t_discharge).dt.total_seconds() / 3600.0
    df["dist_slick_km"] = df.apply(
        lambda r: _haversine_km(float(r["lat"]), float(r["lon"]), float(detect_lat), float(detect_lon)),
        axis=1,
    )

    min_idx = int(df["maha"].idxmin())
    min_mahalanobis_to_origin = float(df.loc[min_idx, "maha"])
    time_offset_from_discharge_hrs = float(df.loc[min_idx, "dt_t0_hrs"])

    t0_idx = int(df["dt_t0_hrs"].abs().idxmin())
    mahalanobis_at_discharge = float(df.loc[t0_idx, "maha"])

    # Distance to current slick near detection time (or closest overall if vessel left earlier)
    near_det = df[(df["ts"] - t_detect).abs().dt.total_seconds() <= 3600.0]
    min_dist_to_current_slick_km = float(near_det["dist_slick_km"].min() if len(near_det) else df["dist_slick_km"].min())

    # Time spent inside 95% origin ellipse
    inside = df[df["maha"] <= THRESHOLD_95]
    if len(inside) >= 2:
        time_inside_hrs = float((inside["ts"].max() - inside["ts"].min()).total_seconds() / 3600.0)
    elif len(inside) == 1:
        time_inside_hrs = 0.25
    else:
        time_inside_hrs = 0.0

    # AIS gap near origin (+/- 6h of t0)
    origin_win = df[df["dt_t0_hrs"].abs() <= 6.0]
    if len(origin_win) >= 2:
        gaps_hrs = origin_win["ts"].diff().dt.total_seconds().dropna() / 3600.0
        ais_gap_near_origin_hrs = float(gaps_hrs.max()) if len(gaps_hrs) else 0.0
    else:
        ais_gap_near_origin_hrs = 0.0

    # Speed drop ratio & heading change near origin
    sog_col = "sog" if "sog" in df.columns else ("speed" if "speed" in df.columns else None)
    if sog_col and len(df) > 0:
        median_sog = max(float(df[sog_col].median()), 0.5)
        win_sog = origin_win[sog_col] if len(origin_win) else df[sog_col]
        speed_drop_ratio = float(np.clip(win_sog.min() / median_sog, 0.0, 1.5))
    else:
        speed_drop_ratio = 1.0

    cog_col = "cog" if "cog" in df.columns else ("course" if "course" in df.columns else None)
    if cog_col and len(origin_win) >= 2:
        cogs = origin_win[cog_col].to_numpy(dtype=float)
        diffs = np.abs(np.diff(cogs))
        diffs = np.minimum(diffs, 360.0 - diffs)
        heading_change_deg = float(diffs.max()) if len(diffs) else 0.0
    else:
        heading_change_deg = 0.0

    vtype = df["vessel_type"].iloc[0] if "vessel_type" in df.columns else None

    return {
        "min_mahalanobis_to_origin": round(min_mahalanobis_to_origin, 4),
        "mahalanobis_at_discharge": round(mahalanobis_at_discharge, 4),
        "time_offset_from_discharge_hrs": round(time_offset_from_discharge_hrs, 3),
        "min_dist_to_current_slick_km": round(min_dist_to_current_slick_km, 3),
        "time_inside_origin_ellipse_hrs": round(time_inside_hrs, 3),
        "ais_gap_near_origin_hrs": round(ais_gap_near_origin_hrs, 3),
        "speed_drop_ratio": round(speed_drop_ratio, 3),
        "heading_change_deg": round(heading_change_deg, 2),
        "sea_state_k": float(sea_state_k),
        "oil_thickness_mm": round(float(oil_thickness_mm), 4),
        "spill_age_hrs": round(float(spill_age_hrs), 3),
        "vessel_type_risk": _vessel_type_risk(vtype),
    }


class CulpritPredictor:
    """CPU-portable XGBoost + TreeSHAP vessel culprit attribution predictor."""

    def __init__(self, model_path: str = DEFAULT_MODEL_PATH) -> None:
        if not os.path.exists(model_path):
            raise FileNotFoundError(f"Trained model not found at {model_path}")
        self.booster = xgb.Booster()
        self.booster.load_model(model_path)
        self.booster.set_param({"device": "cpu"})

    def predict_candidates(
        self,
        ais_df: pd.DataFrame,
        origin_ellipse_params: Dict[str, Any],
        detect_lat: float,
        detect_lon: float,
        detect_time: str,
        spill_age_hrs: float,
        sea_state_k: int,
        oil_thickness_mm: float,
    ) -> List[Dict[str, Any]]:
        """Score and rank all candidate vessels in `ais_df` using XGBoost + TreeSHAP."""
        if ais_df.empty:
            return []

        vessel_rows: List[Dict[str, Any]] = []
        feature_matrix: List[List[float]] = []

        for mmsi, group in ais_df.groupby("mmsi"):
            feats = extract_vessel_features(
                group,
                origin_ellipse_params=origin_ellipse_params,
                detect_lat=detect_lat,
                detect_lon=detect_lon,
                detect_time=detect_time,
                spill_age_hrs=spill_age_hrs,
                sea_state_k=sea_state_k,
                oil_thickness_mm=oil_thickness_mm,
            )
            vessel_name = str(group["vessel_name"].iloc[0]) if "vessel_name" in group.columns else f"MMSI-{mmsi}"
            vessel_type = str(group["vessel_type"].iloc[0]) if "vessel_type" in group.columns else "Unknown"
            vessel_rows.append({
                "mmsi": str(mmsi),
                "vessel_name": vessel_name,
                "vessel_type": vessel_type,
                "features": feats,
            })
            feature_matrix.append([feats[f] for f in FEATURE_NAMES])

        X = np.asarray(feature_matrix, dtype=np.float32)
        dmat = xgb.DMatrix(X, feature_names=FEATURE_NAMES)
        probs = self.booster.predict(dmat)
        shap_vals = self.booster.predict(dmat, pred_contribs=True)[:, :-1]

        results: List[Dict[str, Any]] = []
        for idx, row in enumerate(vessel_rows):
            prob_pct = round(float(probs[idx]) * 100.0, 2)
            status = "SUSPECT" if prob_pct >= 50.0 else "CLEARED"
            sv = shap_vals[idx]
            top_indices = np.argsort(np.abs(sv))[::-1][:4]
            reasons = [
                {
                    "feature": FEATURE_NAMES[j],
                    "value": row["features"][FEATURE_NAMES[j]],
                    "shap_contrib": round(float(sv[j]), 4),
                    "explanation": _format_shap_reason(FEATURE_NAMES[j], row["features"][FEATURE_NAMES[j]], float(sv[j])),
                }
                for j in top_indices
            ]
            results.append({
                "mmsi": row["mmsi"],
                "vessel_name": row["vessel_name"],
                "vessel_type": row["vessel_type"],
                "culprit_probability_pct": prob_pct,
                "status": status,
                "min_mahalanobis_to_origin": row["features"]["min_mahalanobis_to_origin"],
                "min_dist_to_current_slick_km": row["features"]["min_dist_to_current_slick_km"],
                "features": row["features"],
                "shap_reasons": reasons,
            })

        results.sort(key=lambda r: r["culprit_probability_pct"], reverse=True)
        for rank, item in enumerate(results, start=1):
            item["rank"] = rank
        return results
